import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { MarketplaceStateService } from '../../core/marketplace-state.service';
import { CONDITION_LABELS, FraudEvaluation, PRESET_CITIES } from '../../core/models';

interface PreviewPhoto {
  file: File;
  previewUrl: string;
}

@Component({
  selector: 'app-create-listing',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    @if (!auth.isLoggedIn()) {
      <div class="create-gate fb-card">
        <span class="ms-icon cg-ico">add_business</span>
        <h2>Inicia sesión para crear una publicación</h2>
        <p>Necesitas una cuenta (con correo, Google/Gmail, Outlook o Facebook) para subir fotos, publicar artículos y recibir mensajes de compradores.</p>
        <div class="cg-actions">
          <button class="fb-btn fb-btn-primary" (click)="auth.openAuthModal('login')">Iniciar sesión</button>
          <button class="fb-btn fb-btn-soft" (click)="auth.openAuthModal('register')">Crear cuenta gratis</button>
        </div>
      </div>
    } @else {
    <div class="create-shell">
      <!-- Panel izquierdo: Formulario completo estilo Facebook Marketplace -->
      <div class="form-col">
        <div class="form-head">
          <a routerLink="/" class="fb-btn-icon" title="Cancelar">
            <span class="ms-icon">close</span>
          </a>
          <div>
            <div class="fh-sub">Storeplace</div>
            <h1>{{ typeLabel() }}</h1>
          </div>
        </div>

        <div class="form-scroll">
          <!-- Selector de tipo de publicación -->
          <div class="type-selector">
            <button type="button" [class.active]="listingType === 'item'" (click)="setType('item')">
              <span class="ms-icon">sell</span> Artículo
            </button>
            <button type="button" [class.active]="listingType === 'service'" (click)="setType('service')">
              <span class="ms-icon">design_services</span> Servicio
            </button>
            <button type="button" [class.active]="listingType === 'vehicle'" (click)="setType('vehicle')">
              <span class="ms-icon">directions_car</span> Vehículo
            </button>
            <button type="button" [class.active]="listingType === 'property'" (click)="setType('property')">
              <span class="ms-icon">home_work</span> Propiedad
            </button>
            <button type="button" [class.active]="listingType === 'job'" (click)="setType('job')">
              <span class="ms-icon">work</span> Empleo
            </button>
          </div>

          <!-- Subida múltiple de fotos (hasta 10) -->
          <div class="section-block">
            <div class="sb-label">
              Fotos · {{ photos().length }} / 10
              <span>Puedes subir hasta 10 fotos. Haz clic en una foto para marcarla como portada.</span>
            </div>

            <div
              class="dropzone"
              [class.dragging]="isDragging()"
              (dragover)="onDragOver($event)"
              (dragleave)="isDragging.set(false)"
              (drop)="onDrop($event)"
              (click)="fileInput.click()"
            >
              <input
                #fileInput
                type="file"
                accept="image/*"
                multiple
                hidden
                (change)="onFilesSelected($event)"
              />
              <div class="dz-ico"><span class="ms-icon">add_photo_alternate</span></div>
              <div class="dz-title">Agregar fotos</div>
              <div class="dz-sub">o arrastra y suelta aquí (JPG, PNG, WEBP)</div>
            </div>

            @if (photos().length > 0) {
              <div class="photos-grid">
                @for (p of photos(); track p.previewUrl; let i = $index) {
                  <div class="photo-item" [class.cover]="i === coverIndex()" (click)="coverIndex.set(i)">
                    <img [src]="p.previewUrl" alt="" />
                    @if (i === coverIndex()) {
                      <span class="cover-pill">Portada</span>
                    }
                    <button type="button" class="remove-photo" (click)="removePhoto($event, i)">
                      <span class="ms-icon">close</span>
                    </button>
                  </div>
                }
              </div>
            }
          </div>

          <!-- Campos principales -->
          <div class="section-block">
            <div class="field">
              <label>{{ listingType === 'job' ? 'Título de la vacante *' : 'Título *' }}</label>
              <input
                class="fb-input"
                [(ngModel)]="title"
                maxlength="160"
                [placeholder]="listingType === 'job' ? 'Ej. Auxiliar administrativo, Chofer repartidor, Vendedor...' : 'Nombre del artículo'"
              />
            </div>

            <div class="two-col">
              <div class="field">
                <label>{{ listingType === 'job' ? 'Sueldo (' + currency + ')' : 'Precio (' + currency + ') *' }}</label>
                <input
                  class="fb-input"
                  type="number"
                  min="0"
                  [(ngModel)]="price"
                  [placeholder]="listingType === 'job' ? 'Ej. 12000 (o 0 si es a convenir)' : '0'"
                />
              </div>
              <div class="field">
                <label>Moneda</label>
                <select class="fb-select" [(ngModel)]="currency">
                  <option value="MXN">MXN ($)</option>
                  <option value="USD">USD ($)</option>
                  <option value="COP">COP ($)</option>
                  <option value="ARS">ARS ($)</option>
                </select>
              </div>
            </div>

            @if (listingType === 'job') {
              <label class="checkbox-row">
                <input type="checkbox" [(ngModel)]="isFree" (ngModelChange)="onFreeToggle($event)" />
                <span>Sueldo a convenir / a tratar en entrevista</span>
              </label>
            }

            <div class="field">
              <label>Categoría *</label>
              <select class="fb-select" [(ngModel)]="categoryId">
                @for (cat of state.categories(); track cat.id) {
                  <option [ngValue]="cat.id">{{ cat.name }}</option>
                }
              </select>
            </div>

            @if (listingType !== 'job' && listingType !== 'service') {
              <div class="field">
                <label>Estado del artículo *</label>
                <select class="fb-select" [(ngModel)]="condition">
                  <option value="new">Nuevo</option>
                  <option value="used_like_new">Usado - Como nuevo</option>
                  <option value="used_good">Usado - Buen estado</option>
                  <option value="used_fair">Usado - Aceptable</option>
                </select>
              </div>
            }

            <!-- Campos dinámicos para Servicio -->
            @if (listingType === 'service') {
              <div class="extra-box">
                <div class="eb-title">Detalles del servicio (abierto a médicos, albañiles y todos los oficios)</div>
                <div class="two-col">
                  <div class="field">
                    <label>Especialidad / Oficio</label>
                    <select class="fb-select" [(ngModel)]="serviceSpecialty">
                      <option value="Albañilería y construcción">Albañilería y construcción</option>
                      <option value="Plomería y electricidad">Plomería y electricidad</option>
                      <option value="Aire acondicionado y refrigeración">Aire acondicionado y refrigeración</option>
                      <option value="Salud y medicina (médicos, dentistas, psicólogos)">Salud y medicina (médicos, dentistas, psicólogos)</option>
                      <option value="Enfermería y cuidados a domicilio">Enfermería y cuidados a domicilio</option>
                      <option value="Mecánica y automotriz">Mecánica y automotriz</option>
                      <option value="Herrería, carpintería y pintura">Herrería, carpintería y pintura</option>
                      <option value="Limpieza y jardinería">Limpieza y jardinería</option>
                      <option value="Fletes y mudanzas">Fletes y mudanzas</option>
                      <option value="Asesoría profesional (contadores, abogados)">Asesoría profesional (contadores, abogados)</option>
                      <option value="Belleza y bienestar">Belleza y bienestar</option>
                      <option value="Clases, tutorías y tecnología">Clases, tutorías y tecnología</option>
                      <option value="Otro oficio o servicio">Otro oficio o servicio</option>
                    </select>
                  </div>
                  <div class="field">
                    <label>Modalidad</label>
                    <select class="fb-select" [(ngModel)]="serviceMode">
                      <option value="A domicilio">A domicilio</option>
                      <option value="En consultorio / local">En consultorio / local</option>
                      <option value="En línea / remoto">En línea / remoto</option>
                      <option value="A domicilio o consultorio">A domicilio o consultorio</option>
                    </select>
                  </div>
                </div>
                <div class="two-col">
                  <div class="field">
                    <label>Horario / Disponibilidad</label>
                    <input class="fb-input" [(ngModel)]="serviceSchedule" placeholder="Ej. Lun a Sáb 8am - 7pm" />
                  </div>
                  <div class="field">
                    <label>Cédula profesional / Certificación (opcional)</label>
                    <input class="fb-input" [(ngModel)]="professionalLicense" placeholder="Para médicos, especialistas o técnicos" />
                  </div>
                </div>
              </div>
            }

            <!-- Campos dinámicos para Vehículo -->
            @if (listingType === 'vehicle') {
              <div class="extra-box">
                <div class="eb-title">Detalles del vehículo</div>
                <div class="two-col">
                  <div class="field">
                    <label>Año</label>
                    <input class="fb-input" type="number" [(ngModel)]="vehicleYear" placeholder="2022" />
                  </div>
                  <div class="field">
                    <label>Kilometraje</label>
                    <input class="fb-input" type="number" [(ngModel)]="vehicleMileage" placeholder="35000" />
                  </div>
                </div>
                <div class="two-col">
                  <div class="field">
                    <label>Transmisión</label>
                    <select class="fb-select" [(ngModel)]="vehicleTransmission">
                      <option value="Automática">Automática</option>
                      <option value="Manual">Manual</option>
                    </select>
                  </div>
                  <div class="field">
                    <label>Combustible</label>
                    <select class="fb-select" [(ngModel)]="vehicleFuel">
                      <option value="Gasolina">Gasolina</option>
                      <option value="Híbrido">Híbrido</option>
                      <option value="Eléctrico">Eléctrico</option>
                      <option value="Diésel">Diésel</option>
                    </select>
                  </div>
                </div>
              </div>
            }

            <!-- Campos dinámicos para Propiedad -->
            @if (listingType === 'property') {
              <div class="extra-box">
                <div class="eb-title">Detalles de la propiedad</div>
                <div class="two-col">
                  <div class="field">
                    <label>Operación</label>
                    <select class="fb-select" [(ngModel)]="propOperation">
                      <option value="Alquiler mensual">Alquiler mensual</option>
                      <option value="En venta">En venta</option>
                    </select>
                  </div>
                  <div class="field">
                    <label>Superficie (m²)</label>
                    <input class="fb-input" type="number" [(ngModel)]="propSqm" placeholder="90" />
                  </div>
                </div>
                <div class="two-col">
                  <div class="field">
                    <label>Recámaras</label>
                    <input class="fb-input" type="number" [(ngModel)]="propBedrooms" min="0" />
                  </div>
                  <div class="field">
                    <label>Baños</label>
                    <input class="fb-input" type="number" [(ngModel)]="propBathrooms" min="0" />
                  </div>
                </div>
              </div>
            }

            <!-- Campos dinámicos para Empleo -->
            @if (listingType === 'job') {
              <div class="extra-box">
                <div class="eb-title">Detalles de la vacante</div>
                <div class="two-col">
                  <div class="field">
                    <label>Jornada / Modalidad</label>
                    <select class="fb-select" [(ngModel)]="jobType">
                      <option value="Tiempo completo">Tiempo completo</option>
                      <option value="Medio tiempo">Medio tiempo</option>
                      <option value="Home Office / Remoto">Home Office / Remoto</option>
                      <option value="Por proyecto / Freelance">Por proyecto / Freelance</option>
                      <option value="Prácticas / Becario">Prácticas / Becario</option>
                    </select>
                  </div>
                  <div class="field">
                    <label>Periodo de sueldo</label>
                    <select class="fb-select" [(ngModel)]="jobSalaryPeriod">
                      <option value="Mensual">Mensual</option>
                      <option value="Quincenal">Quincenal</option>
                      <option value="Semanal">Semanal</option>
                      <option value="Por hora">Por hora</option>
                      <option value="Por proyecto">Por proyecto</option>
                    </select>
                  </div>
                </div>
                <div class="two-col">
                  <div class="field">
                    <label>Empresa o negocio (opcional)</label>
                    <input class="fb-input" [(ngModel)]="jobCompany" placeholder="Ej. Ferretería del Norte" />
                  </div>
                  <div class="field">
                    <label>Horario y prestaciones (opcional)</label>
                    <input class="fb-input" [(ngModel)]="jobSchedule" placeholder="Ej. Lun-Vie 9-6 · Prestaciones de ley" />
                  </div>
                </div>
              </div>
            }

            <div class="field">
              <label>{{ listingType === 'job' ? 'Requisitos y actividades' : 'Descripción' }}</label>
              <textarea
                class="fb-textarea"
                [(ngModel)]="description"
                rows="4"
                [placeholder]="listingType === 'job'
                  ? 'Describe el puesto, experiencia requerida, horario, prestaciones y cómo postularse por chat...'
                  : 'Describe detalles, medidas, tiempo de uso, accesorios incluidos o detalles de entrega...'"
              ></textarea>
            </div>

            @if (listingType !== 'job') {
              <div class="two-col">
                <div class="field">
                  <label>Marca (opcional)</label>
                  <input class="fb-input" [(ngModel)]="brand" placeholder="Nombre de la marca" />
                </div>
                <div class="field">
                  <label>Disponibilidad</label>
                  <select class="fb-select" [(ngModel)]="availability">
                    <option value="single">Artículo único</option>
                    <option value="in_stock">Disponible en inventario</option>
                  </select>
                </div>
              </div>

              @if (availability === 'in_stock') {
                <div class="field">
                  <label>Cantidad en inventario</label>
                  <input class="fb-input" type="number" min="1" [(ngModel)]="stockQty" />
                </div>
              }
            }

            <!-- Etiquetas -->
            <div class="field">
              <label>Etiquetas de producto (máx. 10)</label>
              <div class="tag-input-row">
                <input
                  class="fb-input"
                  [(ngModel)]="tagDraft"
                  (keydown.enter)="$event.preventDefault(); addTag()"
                  placeholder="Escribe una etiqueta y presiona Enter"
                />
                <button type="button" class="fb-btn fb-btn-secondary" (click)="addTag()">Añadir</button>
              </div>
              @if (tags.length > 0) {
                <div class="tags-list">
                  @for (t of tags; track t; let i = $index) {
                    <span class="tag-pill">
                      #{{ t }}
                      <button type="button" (click)="tags.splice(i, 1)">×</button>
                    </span>
                  }
                </div>
              }
            </div>

            <!-- Solo Ciudad (por seguridad del vendedor, sin dirección ni colonia) -->
            <div class="field">
              <div class="loc-header-row">
                <label class="loc-lbl">{{ listingType === 'job' ? 'Ciudad de la vacante *' : 'Ciudad donde vendes *' }}</label>
                <button
                  type="button"
                  class="gps-mini-btn"
                  [disabled]="state.locatingGps()"
                  (click)="detectSellerGps()"
                >
                  <span class="ms-icon">my_location</span>
                  {{ state.locatingGps() ? 'Detectando...' : 'Detectar ciudad' }}
                </button>
              </div>
              <input
                class="fb-input"
                [(ngModel)]="city"
                list="createCitiesList"
                (ngModelChange)="onCityChange($event)"
                placeholder="Ej. Hermosillo, Guadalajara, Monterrey..."
              />
              <datalist id="createCitiesList">
                @for (c of cities; track c.name) {
                  <option [value]="c.name"></option>
                }
              </datalist>
              <div class="privacy-hint">
                <span class="ms-icon">shield</span>
                Por tu seguridad nunca pedimos ni mostramos tu dirección, calle ni colonia exacta.
              </div>
            </div>

            @if (listingType !== 'job') {
              <!-- Opciones de entrega -->
              <div class="field">
                <label>Preferencias de entrega</label>
                <div class="checks-grid">
                  <label class="checkbox-row">
                    <input type="checkbox" [(ngModel)]="delivery.public_meetup" />
                    <span>Encuentro en lugar público</span>
                  </label>
                  <label class="checkbox-row">
                    <input type="checkbox" [(ngModel)]="delivery.door_pickup" />
                    <span>Retiro en puerta</span>
                  </label>
                  <label class="checkbox-row">
                    <input type="checkbox" [(ngModel)]="delivery.door_dropoff" />
                    <span>Entrega a domicilio</span>
                  </label>
                  <label class="checkbox-row">
                    <input type="checkbox" [(ngModel)]="delivery.shipping" />
                    <span>Envío nacional</span>
                  </label>
                </div>
              </div>
            }

            @if (state.boostsEnabled) {
              <label class="checkbox-row boost-after-row">
                <input type="checkbox" [(ngModel)]="boostAfterPublish" />
                <span>
                  <strong>Impulsar publicación al terminar</strong> (aumenta el alcance de personas desde el primer minuto)
                </span>
              </label>
            }
          </div>
        </div>

        <div class="form-footer">
          @if (guardResult(); as gr) {
            <div class="guard-box" [ngClass]="'guard-' + gr.status">
              <div class="gb-head">
                <span class="ms-icon">
                  {{ gr.status === 'approved' ? 'verified_user' : gr.status === 'under_review' ? 'policy' : 'gpp_bad' }}
                </span>
                <div>
                  <strong>
                    PublicStore Guard ·
                    {{ gr.status === 'approved' ? 'Aprobada' : gr.status === 'under_review' ? 'Posible fraude (irá a revisión)' : 'Bloqueada por políticas' }}
                  </strong>
                  <span class="gb-score">Riesgo: {{ gr.score }}/100</span>
                </div>
              </div>
              <p class="gb-sum">{{ gr.summary }}</p>
              @if (gr.flags.length > 0) {
                <ul class="gb-flags">
                  @for (f of gr.flags; track f.code) {
                    <li><strong>{{ f.policy }}:</strong> {{ f.message }}</li>
                  }
                </ul>
              }
            </div>
          }

          @if (errorMsg()) {
            <div class="err-txt">{{ errorMsg() }}</div>
          }
          <div class="footer-btn-row">
            <button
              type="button"
              class="fb-btn fb-btn-secondary guard-btn"
              [disabled]="checkingGuard() || !title.trim()"
              (click)="runGuardPrecheck()"
              title="Revisar con el bot antifraude antes de publicar"
            >
              <span class="ms-icon">shield</span>
              {{ checkingGuard() ? 'Revisando...' : 'Revisar con bot' }}
            </button>
            <button class="fb-btn fb-btn-primary publish-btn" [disabled]="submitting()" (click)="publish()">
              <span class="ms-icon">publish</span>
              {{ submitting() ? 'Revisando y publicando...' : 'Publicar en Storeplace' }}
            </button>
          </div>
        </div>
      </div>

      <!-- Panel derecho: Vista Previa en Vivo (idéntica a Facebook Marketplace) -->
      <div class="preview-col">
        <div class="preview-card fb-card">
          <div class="preview-topbar">
            <span>Vista previa</span>
            <span class="preview-badge">Así verán tu publicación los compradores</span>
          </div>

          <div class="preview-body">
            <div class="preview-media">
              @if (photos().length > 0) {
                <img [src]="coverPreviewUrl()" alt="Vista previa" />
                @if (photos().length > 1) {
                  <span class="pm-count">{{ photos().length }} fotos</span>
                }
              } @else {
                <div class="pm-placeholder">
                  <span class="ms-icon">photo_camera</span>
                  <p>Vista previa de tu publicación</p>
                  <span>Conforme llenes el formulario verás cómo lucirá aquí.</span>
                </div>
              }
            </div>

            <div class="preview-details">
              <h2 [class.placeholder]="!title">{{ title || (listingType === 'job' ? 'Título de la vacante' : 'Título del artículo') }}</h2>
              <div class="pv-price">
                @if (isFree || (listingType === 'job' && !(price && price > 0))) {
                  <span class="free">{{ listingType === 'job' ? 'Sueldo a convenir' : 'Gratis' }}</span>
                } @else {
                  \${{ (price || 0) | number:'1.0-0' }} {{ currency }}
                  @if (listingType === 'job' && jobSalaryPeriod) {
                    · {{ jobSalaryPeriod }}
                  }
                }
              </div>
              <div class="pv-loc">
                Publicado hace un momento en {{ city }}
              </div>

              <hr />

              <div class="pv-sec-title">Detalles</div>
              @if (listingType === 'job') {
                <div class="pv-meta">
                  <span>Jornada</span>
                  <strong>{{ jobType }}</strong>
                </div>
                @if (jobCompany) {
                  <div class="pv-meta">
                    <span>Empresa</span>
                    <strong>{{ jobCompany }}</strong>
                  </div>
                }
              } @else if (listingType !== 'service') {
                <div class="pv-meta">
                  <span>Estado</span>
                  <strong>{{ conditionLabels[condition] }}</strong>
                </div>
              }
              @if (brand) {
                <div class="pv-meta">
                  <span>Marca</span>
                  <strong>{{ brand }}</strong>
                </div>
              }
              <p class="pv-desc" [class.placeholder]="!description">
                {{ description || 'La descripción aparecerá aquí.' }}
              </p>

              @if (tags.length > 0) {
                <div class="pv-tags">
                  @for (t of tags; track t) {
                    <span>#{{ t }}</span>
                  }
                </div>
              }

              <hr />

              <div class="pv-seller">
                <img [src]="auth.user()?.avatar_url || 'https://ui-avatars.com/api/?name=V'" alt="" />
                <div>
                  <div class="pv-sname">{{ auth.user()?.name || 'Tu nombre de vendedor' }}</div>
                  <div class="pv-smeta">{{ city }} · Responde rápido</div>
                </div>
              </div>

              <button type="button" class="fb-btn fb-btn-secondary pv-fake-msg" disabled>
                Enviar mensaje
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
    }
  `,
  styles: [`
    .create-gate {
      max-width: 460px; margin: 72px auto; padding: 36px 26px; text-align: center;
      .cg-ico { font-size: 52px; color: var(--fb-blue); margin-bottom: 10px; }
      h2 { margin: 0 0 8px; font-size: 21px; }
      p { margin: 0 0 20px; font-size: 14px; color: var(--fb-text-secondary); line-height: 1.5; }
      .cg-actions { display: flex; justify-content: center; gap: 10px; flex-wrap: wrap; }
    }
    .create-shell {
      display: grid; grid-template-columns: 400px 1fr;
      height: calc(100vh - var(--topbar-height));
      background: var(--fb-bg);
    }
    .form-col {
      background: var(--fb-surface); border-right: 1px solid var(--fb-border);
      display: flex; flex-direction: column; overflow: hidden;
    }
    .form-head {
      display: flex; align-items: center; gap: 12px;
      padding: 12px 16px; border-bottom: 1px solid var(--fb-border);
      .fh-sub { font-size: 12px; color: var(--fb-text-secondary); font-weight: 600; }
      h1 { margin: 0; font-size: 20px; font-weight: 800; }
    }
    .form-scroll { flex: 1; overflow-y: auto; padding: 14px 16px 24px; }
    .type-selector {
      display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; margin-bottom: 16px;
      button {
        display: flex; flex-direction: column; align-items: center; gap: 4px;
        padding: 9px 4px; border-radius: 10px; border: 1px solid var(--fb-border);
        background: var(--fb-bg); color: var(--fb-text); font-size: 11.5px; font-weight: 600; cursor: pointer;
        &.active { background: var(--fb-blue-soft); border-color: var(--fb-blue); color: var(--fb-blue); }
      }
    }
    @media (max-width: 480px) {
      .type-selector { grid-template-columns: repeat(3, 1fr); }
    }
    .section-block { display: flex; flex-direction: column; gap: 12px; margin-bottom: 16px; }
    .sb-label {
      font-size: 13px; font-weight: 700;
      span { display: block; font-size: 12px; font-weight: 400; color: var(--fb-text-secondary); margin-top: 2px; }
    }
    .dropzone {
      border: 2px dashed var(--fb-border); border-radius: 10px; padding: 20px;
      text-align: center; cursor: pointer; background: var(--fb-bg); transition: all 0.15s ease;
      &:hover, &.dragging { border-color: var(--fb-blue); background: var(--fb-blue-soft); }
      .dz-ico {
        width: 44px; height: 44px; border-radius: 50%; background: var(--fb-surface-alt);
        margin: 0 auto 8px; display: flex; align-items: center; justify-content: center;
      }
      .dz-title { font-weight: 700; font-size: 14px; }
      .dz-sub { font-size: 12px; color: var(--fb-text-secondary); margin-top: 2px; }
    }
    .photos-grid {
      display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px;
    }
    .photo-item {
      position: relative; aspect-ratio: 1 / 1; border-radius: 8px; overflow: hidden;
      border: 2px solid transparent; cursor: pointer;
      &.cover { border-color: var(--fb-blue); }
      img { width: 100%; height: 100%; object-fit: cover; }
      .cover-pill {
        position: absolute; bottom: 4px; left: 4px; background: var(--fb-blue);
        color: #fff; font-size: 10px; font-weight: 700; padding: 2px 5px; border-radius: 4px;
      }
      .remove-photo {
        position: absolute; top: 3px; right: 3px; width: 22px; height: 22px;
        border-radius: 50%; border: none; background: rgba(0,0,0,0.7); color: #fff;
        display: flex; align-items: center; justify-content: center; cursor: pointer;
        .ms-icon { font-size: 14px; }
      }
    }
    .field label { display: block; font-size: 13px; font-weight: 600; margin-bottom: 5px; }
    .loc-header-row {
      display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px;
      .loc-lbl { font-size: 13px; font-weight: 600; margin: 0; }
    }
    .privacy-hint {
      display: flex; align-items: center; gap: 6px; margin-top: 6px;
      font-size: 11.5px; color: var(--fb-blue); font-weight: 500;
      .ms-icon { font-size: 15px; }
    }
    .gps-mini-btn {
      display: inline-flex; align-items: center; gap: 4px; border: none;
      background: var(--fb-blue-soft); color: var(--fb-blue); font-size: 12px; font-weight: 600;
      padding: 5px 10px; border-radius: 999px; cursor: pointer;
      .ms-icon { font-size: 15px; }
      &:disabled { opacity: 0.6; cursor: wait; }
    }
    .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .checkbox-row {
      display: flex; align-items: center; gap: 8px; font-size: 13px; cursor: pointer;
      input { width: 16px; height: 16px; accent-color: var(--fb-blue); }
    }
    .checks-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .extra-box {
      background: var(--fb-bg); border: 1px solid var(--fb-border); border-radius: 10px;
      padding: 12px; display: flex; flex-direction: column; gap: 10px;
      .eb-title { font-size: 13px; font-weight: 700; color: var(--fb-blue); }
    }
    .tag-input-row { display: flex; gap: 6px; }
    .tags-list { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
    .tag-pill {
      display: inline-flex; align-items: center; gap: 5px; background: var(--fb-blue-soft);
      color: var(--fb-blue); font-size: 12px; font-weight: 600; padding: 4px 8px; border-radius: 999px;
      button { border: none; background: none; color: inherit; cursor: pointer; font-weight: 700; padding: 0; }
    }
    .boost-after-row {
      background: var(--fb-purple-soft); padding: 10px 12px; border-radius: 10px;
      border: 1px solid rgba(124, 58, 237, 0.25);
    }
    .form-footer {
      padding: 12px 16px; border-top: 1px solid var(--fb-border); background: var(--fb-surface);
      .err-txt { color: var(--fb-red); font-size: 12px; font-weight: 600; margin-bottom: 8px; }
      .publish-btn { width: 100%; padding: 11px; font-size: 15px; }
    }

    /* Vista previa derecha */
    .preview-col {
      padding: 24px; overflow-y: auto; display: flex; align-items: flex-start; justify-content: center;
    }
    .preview-card { width: 100%; max-width: 900px; overflow: hidden; }
    .preview-topbar {
      padding: 14px 18px; border-bottom: 1px solid var(--fb-border);
      display: flex; justify-content: space-between; align-items: center; font-weight: 700;
      .preview-badge { font-size: 12px; font-weight: 500; color: var(--fb-text-secondary); }
    }
    .preview-body { display: grid; grid-template-columns: 1.15fr 1fr; min-height: 520px; }
    .preview-media {
      background: #141517; position: relative; display: flex; align-items: center; justify-content: center;
      min-height: 440px;
      img { width: 100%; height: 100%; max-height: 560px; object-fit: contain; }
      .pm-count {
        position: absolute; bottom: 12px; right: 12px; background: rgba(0,0,0,0.72);
        color: #fff; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 600;
      }
      .pm-placeholder {
        text-align: center; color: #b0b3b8; padding: 24px;
        .ms-icon { font-size: 48px; margin-bottom: 8px; }
        p { margin: 0 0 6px; font-size: 17px; font-weight: 700; color: #e4e6eb; }
        span { font-size: 13px; }
      }
    }
    .preview-details {
      padding: 20px; display: flex; flex-direction: column;
      h2 { margin: 0 0 6px; font-size: 21px; font-weight: 800; &.placeholder { color: var(--fb-text-muted); } }
      .pv-price { font-size: 19px; font-weight: 800; .free { color: var(--fb-green); } }
      .pv-loc { font-size: 12px; color: var(--fb-text-secondary); margin-top: 4px; }
      hr { border: none; border-top: 1px solid var(--fb-border); margin: 14px 0; }
      .pv-sec-title { font-weight: 700; font-size: 15px; margin-bottom: 8px; }
      .pv-meta { display: flex; justify-content: space-between; font-size: 14px; margin-bottom: 6px; span { color: var(--fb-text-secondary); } }
      .pv-desc { font-size: 14px; line-height: 1.5; white-space: pre-line; &.placeholder { color: var(--fb-text-muted); } }
      .pv-tags { display: flex; flex-wrap: wrap; gap: 6px; span { background: var(--fb-bg); padding: 3px 8px; border-radius: 999px; font-size: 12px; } }
      .pv-seller {
        display: flex; align-items: center; gap: 10px; margin-bottom: 16px;
        img { width: 42px; height: 42px; border-radius: 50%; object-fit: cover; }
        .pv-sname { font-weight: 700; font-size: 14px; }
        .pv-smeta { font-size: 12px; color: var(--fb-text-secondary); }
      }
      .pv-fake-msg { width: 100%; margin-top: auto; }
    }

    .footer-btn-row { display: flex; gap: 8px; align-items: center; }
    .guard-btn { flex-shrink: 0; }
    .guard-box {
      padding: 10px 12px; border-radius: 10px; margin-bottom: 10px; font-size: 12.5px;
      border: 1px solid var(--fb-border); background: var(--fb-bg);
      &.guard-approved { background: var(--fb-green-soft); border-color: rgba(22, 163, 74, 0.35); color: #166534; }
      &.guard-under_review { background: var(--fb-amber-soft); border-color: rgba(217, 119, 6, 0.4); color: #92400e; }
      &.guard-rejected { background: var(--fb-red-soft); border-color: rgba(225, 29, 72, 0.4); color: #9f1239; }
      .gb-head {
        display: flex; align-items: center; gap: 8px; margin-bottom: 4px;
        .ms-icon { font-size: 20px; }
        strong { display: block; font-size: 13px; }
        .gb-score { font-size: 11px; opacity: 0.85; font-weight: 700; }
      }
      .gb-sum { margin: 0 0 6px; line-height: 1.4; }
      .gb-flags { margin: 0; padding-left: 16px; display: flex; flex-direction: column; gap: 3px; line-height: 1.38; }
    }

    @media (max-width: 1024px) {
      .create-shell { grid-template-columns: 1fr; height: auto; }
      .preview-col { display: none; }
    }
  `]
})
export class CreateListingComponent {
  listingType: 'item' | 'service' | 'vehicle' | 'property' | 'job' = 'item';
  serviceSpecialty = 'Albañilería y construcción';
  serviceMode = 'A domicilio';
  serviceSchedule = '';
  professionalLicense = '';

  // Atributos de empleo
  jobType = 'Tiempo completo';
  jobSalaryPeriod = 'Mensual';
  jobCompany = '';
  jobSchedule = '';
  title = '';
  price: number | null = null;
  isFree = false;
  currency = 'MXN';
  categoryId = 4;
  condition: 'new' | 'used_like_new' | 'used_good' | 'used_fair' = 'used_like_new';
  description = '';
  brand = '';
  availability: 'single' | 'in_stock' = 'single';
  stockQty = 1;
  tagDraft = '';
  tags: string[] = [];
  city = 'Ciudad de México';
  neighborhood = '';
  lat = 19.4326;
  lng = -99.1332;
  delivery = {
    public_meetup: true,
    door_pickup: false,
    door_dropoff: false,
    shipping: false,
  };
  boostAfterPublish = false;

  // Atributos de vehículo
  vehicleYear = 2022;
  vehicleMileage = 30000;
  vehicleTransmission = 'Automática';
  vehicleFuel = 'Gasolina';

  // Atributos de propiedad
  propOperation = 'Alquiler mensual';
  propBedrooms = 2;
  propBathrooms = 1;
  propSqm = 80;

  photos = signal<PreviewPhoto[]>([]);
  coverIndex = signal(0);
  isDragging = signal(false);
  submitting = signal(false);
  checkingGuard = signal(false);
  guardResult = signal<FraudEvaluation | null>(null);
  errorMsg = signal('');

  cities = PRESET_CITIES;
  conditionLabels = CONDITION_LABELS;

  constructor(
    public state: MarketplaceStateService,
    public auth: AuthService,
    private api: ApiService,
    private router: Router
  ) {
    if (!this.auth.isLoggedIn()) {
      this.auth.openAuthModal();
    }
    if (this.state.locationSource() !== 'default') {
      this.city = this.state.city();
      this.neighborhood = this.state.neighborhood();
      this.lat = this.state.lat();
      this.lng = this.state.lng();
    } else {
      const userCity = this.auth.user()?.city;
      if (userCity) {
        this.city = userCity;
        this.onCityChange(userCity);
      }
    }
  }

  onFreeToggle(free: boolean) {
    if (free) this.price = 0;
  }

  coverPreviewUrl(): string {
    const list = this.photos();
    return (list[this.coverIndex()] || list[0])?.previewUrl || '';
  }

  typeLabel(): string {
    if (this.listingType === 'service') return 'Ofrecer un servicio';
    if (this.listingType === 'vehicle') return 'Vehículo en venta';
    if (this.listingType === 'property') return 'Propiedad en venta o alquiler';
    if (this.listingType === 'job') return 'Publicar empleo o vacante';
    return 'Artículo en venta';
  }

  setType(type: 'item' | 'service' | 'vehicle' | 'property' | 'job') {
    this.listingType = type;
    if (type !== 'job' && this.price !== 0) {
      this.isFree = false;
    }
    const match = this.state.categories().find((c) => c.listing_type === type);
    if (match) this.categoryId = match.id;
  }

  onCityChange(cityName: string) {
    const found = this.cities.find((c) => c.name === cityName);
    if (found) {
      this.lat = found.lat;
      this.lng = found.lng;
    }
  }

  async detectSellerGps() {
    const loc = await this.state.detectCurrentLocation(false);
    if (!loc) return;
    this.city = loc.city;
    this.neighborhood = '';
    // Redondear a 2 decimales (~1.5 km) por privacidad del vendedor
    this.lat = Number(loc.lat.toFixed(2));
    this.lng = Number(loc.lng.toFixed(2));
    this.state.showToast(`Ciudad detectada: ${loc.city} (sin guardar dirección exacta)`, 'success');
  }

  onDragOver(e: DragEvent) {
    e.preventDefault();
    this.isDragging.set(true);
  }

  onDrop(e: DragEvent) {
    e.preventDefault();
    this.isDragging.set(false);
    if (e.dataTransfer?.files) {
      this.addFiles(Array.from(e.dataTransfer.files));
    }
  }

  onFilesSelected(e: Event) {
    const input = e.target as HTMLInputElement;
    if (input.files) {
      this.addFiles(Array.from(input.files));
      input.value = '';
    }
  }

  private addFiles(files: File[]) {
    const imageFiles = files.filter((f) => f.type.startsWith('image/'));
    const current = this.photos();
    const remaining = Math.max(0, 10 - current.length);
    const toAdd = imageFiles.slice(0, remaining).map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    this.photos.set([...current, ...toAdd]);
  }

  removePhoto(e: Event, index: number) {
    e.stopPropagation();
    const list = [...this.photos()];
    URL.revokeObjectURL(list[index].previewUrl);
    list.splice(index, 1);
    this.photos.set(list);
    if (this.coverIndex() >= list.length) {
      this.coverIndex.set(Math.max(0, list.length - 1));
    }
  }

  addTag() {
    const clean = this.tagDraft.trim().toLowerCase().replace(/^#/, '');
    if (clean && !this.tags.includes(clean) && this.tags.length < 10) {
      this.tags.push(clean);
    }
    this.tagDraft = '';
  }

  runGuardPrecheck() {
    if (!this.auth.isLoggedIn()) {
      this.auth.openAuthModal();
      return;
    }
    this.checkingGuard.set(true);
    this.api
      .checkListingFraud({
        title: this.title.trim(),
        description: this.description.trim(),
        price: this.isFree ? 0 : Number(this.price || 0),
        is_free: this.isFree,
        listing_type: this.listingType,
        brand: this.brand.trim(),
        imageCount: this.photos().length,
      })
      .subscribe({
        next: (res) => {
          this.checkingGuard.set(false);
          this.guardResult.set(res.moderation);
        },
        error: () => {
          this.checkingGuard.set(false);
        },
      });
  }

  publish() {
    if (!this.auth.isLoggedIn()) {
      this.auth.openAuthModal();
      return;
    }
    this.errorMsg.set('');
    if (!this.title.trim() || this.title.trim().length < 3) {
      this.errorMsg.set('Escribe un título de al menos 3 caracteres.');
      return;
    }
    if (!this.isFree && (this.price === null || this.price < 0)) {
      this.errorMsg.set('Ingresa un precio válido o marca el artículo como gratuito.');
      return;
    }

    const fd = new FormData();
    fd.append('title', this.title.trim());
    fd.append('price', String(this.isFree ? 0 : this.price || 0));
    fd.append('is_free', String(this.isFree));
    fd.append('currency', this.currency);
    fd.append('category_id', String(this.categoryId));
    fd.append('listing_type', this.listingType);
    fd.append('condition', this.condition);
    fd.append('description', this.description.trim());
    fd.append('brand', this.brand.trim());
    fd.append('availability', this.availability);
    fd.append('stock_qty', String(this.stockQty));
    fd.append('tags', JSON.stringify(this.tags));
    fd.append('delivery_options', JSON.stringify(this.delivery));
    fd.append('city', this.city);
    fd.append('neighborhood', '');
    fd.append('lat', String(Number(this.lat.toFixed(2))));
    fd.append('lng', String(Number(this.lng.toFixed(2))));
    fd.append('cover_index', String(this.coverIndex()));

    let extra: Record<string, any> = {};
    if (this.listingType === 'service') {
      extra = {
        service_specialty: this.serviceSpecialty,
        mode: this.serviceMode,
        schedule: this.serviceSchedule.trim(),
        professional_license: this.professionalLicense.trim(),
      };
    } else if (this.listingType === 'vehicle') {
      extra = {
        year: this.vehicleYear,
        mileage: this.vehicleMileage,
        transmission: this.vehicleTransmission,
        fuel: this.vehicleFuel,
      };
    } else if (this.listingType === 'property') {
      extra = {
        rental_or_sale: this.propOperation,
        bedrooms: this.propBedrooms,
        bathrooms: this.propBathrooms,
        sqm: this.propSqm,
      };
    } else if (this.listingType === 'job') {
      extra = {
        job_type: this.jobType,
        salary_period: this.jobSalaryPeriod,
        company: this.jobCompany.trim(),
        job_schedule: this.jobSchedule.trim(),
      };
    }
    fd.append('extra_attributes', JSON.stringify(extra));

    for (const p of this.photos()) {
      fd.append('images', p.file);
    }

    this.submitting.set(true);
    this.api.createListing(fd).subscribe({
      next: (res) => {
        this.submitting.set(false);
        const mod = res.moderation;
        if (mod && mod.status !== 'approved') {
          this.guardResult.set(mod);
          this.state.showToast(
            mod.status === 'rejected'
              ? 'PublicStore Guard bloqueó la publicación por políticas antifraude. Revisa los detalles en Tus publicaciones.'
              : 'PublicStore Guard envió tu publicación a revisión por posible fraude. Corrige lo señalado en Tus publicaciones.',
            'error'
          );
          this.router.navigateByUrl('/seller/listings');
          return;
        }
        this.state.showToast('¡PublicStore Guard aprobó tu publicación! Ya es visible en Storeplace.', 'success');
        if (this.boostAfterPublish && this.state.boostsEnabled) {
          this.state.openBoostModal(res.listing);
          this.router.navigateByUrl('/seller/listings');
        } else {
          this.router.navigate(['/item', res.listing.id]);
        }
      },
      error: (err) => {
        this.submitting.set(false);
        this.errorMsg.set(err.error?.error || 'Error al publicar el artículo.');
      },
    });
  }
}
