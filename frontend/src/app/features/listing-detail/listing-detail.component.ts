import { Component, ElementRef, OnDestroy, OnInit, ViewChild, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Meta, Title } from '@angular/platform-browser';
import * as L from 'leaflet';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { MarketplaceStateService } from '../../core/marketplace-state.service';
import { CONDITION_LABELS, Listing, STATUS_LABELS } from '../../core/models';

@Component({
  selector: 'app-listing-detail',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="detail-shell">
      @if (loading()) {
        <div class="detail-loading">Cargando publicación...</div>
      } @else if (!listing()) {
        <div class="detail-loading">
          <h3>Publicación no encontrada</h3>
          <a routerLink="/" class="fb-btn fb-btn-primary">Volver a Storeplace</a>
        </div>
      } @else {
        @let item = listing()!;
        <div class="detail-layout">
          <!-- Columna izquierda: Galería de fotos -->
          <div class="gallery-col">
            <button type="button" class="back-btn" (click)="goBack()" aria-label="Volver al catálogo">
              <span class="ms-icon" aria-hidden="true">arrow_back</span> Volver
            </button>

            <div class="main-stage">
              <img [src]="activeImageUrl()" [alt]="item.title" class="stage-img" />

              @if ((item.images?.length || 0) > 1) {
                <button type="button" class="nav-arrow left" aria-label="Foto anterior" (click)="prevImage()">
                  <span class="ms-icon" aria-hidden="true">chevron_left</span>
                </button>
                <button type="button" class="nav-arrow right" aria-label="Foto siguiente" (click)="nextImage()">
                  <span class="ms-icon" aria-hidden="true">chevron_right</span>
                </button>
              }
            </div>

            @if ((item.images?.length || 0) > 1) {
              <div class="thumb-strip">
                @for (img of item.images; track img.id; let i = $index) {
                  <button class="thumb" [class.active]="i === activeIndex()" (click)="activeIndex.set(i)">
                    <img [src]="img.url" alt="" />
                  </button>
                }
              </div>
            }
          </div>

          <!-- Columna derecha: Información + Chat rápido + Mapa + Vendedor -->
          <div class="info-col">
            <div class="info-scroll">
              <div class="top-badges">
                <span class="fb-badge" [ngClass]="'fb-badge-' + item.status">
                  {{ statusLabels[item.status] || item.status }}
                </span>
                @if (item.is_boosted) {
                  <span class="fb-badge fb-badge-boost" title="Destacado">
                    <span class="ms-icon" style="font-size:15px">trending_up</span>
                  </span>
                }
                <span class="cat-pill">{{ item.category_name }}</span>
              </div>

              <h1 class="detail-title">{{ item.title }}</h1>

              @if (item.moderation_status && item.moderation_status !== 'approved') {
                <div class="mod-alert" [ngClass]="'mod-' + item.moderation_status">
                  <span class="ms-icon">{{ item.moderation_status === 'rejected' ? 'gpp_bad' : 'policy' }}</span>
                  <div>
                    <strong>
                      PublicStore Guard ·
                      {{ item.moderation_status === 'rejected' ? 'Bloqueada por políticas' : 'En revisión por posible fraude' }}
                      (Riesgo {{ item.fraud_score || 0 }}/100)
                    </strong>
                    <p>{{ item.moderation_summary }}</p>
                    @if (item.moderation_flags?.length) {
                      <ul>
                        @for (fl of item.moderation_flags; track fl.code) {
                          <li><strong>{{ fl.policy }}:</strong> {{ fl.message }}</li>
                        }
                      </ul>
                    }
                  </div>
                </div>
              }

              <div class="detail-price">
                @if (item.is_free || item.price === 0) {
                  <span class="free">{{ item.listing_type === 'job' ? 'Sueldo a convenir' : 'Gratis' }}</span>
                } @else {
                  \${{ item.price | number:'1.0-0' }} <span>{{ item.currency }}</span>
                  @if (item.listing_type === 'job' && item.extra_attributes?.['salary_period']) {
                    <span> · {{ item.extra_attributes?.['salary_period'] }}</span>
                  }
                }
              </div>

              <div class="detail-sub">
                Publicado en {{ item.city }}
                @if (item.distance_km !== undefined && item.distance_km < 9000) {
                  · a {{ item.distance_km | number:'1.0-0' }} km de ti
                }
                · {{ item.views_count || 0 }} vistas
              </div>

              <!-- Acciones principales (consolidadas sin duplicar el formulario de mensaje) -->
              <div class="action-bar">
                @if (isOwnListing()) {
                  @if (state.boostsEnabled) {
                    <button type="button" class="fb-btn fb-btn-boost flex-1" (click)="state.openBoostModal(item)">
                      <span class="ms-icon" aria-hidden="true">rocket_launch</span> Impulsar publicación
                    </button>
                  } @else {
                    <button type="button" class="fb-btn fb-btn-primary flex-1" (click)="shareItem()">
                      <span class="ms-icon" aria-hidden="true">share</span> Compartir publicación
                    </button>
                  }
                  <a routerLink="/seller/listings" class="fb-btn fb-btn-secondary">
                    <span class="ms-icon" aria-hidden="true">edit</span> Administrar
                  </a>
                } @else {
                  <button
                    type="button"
                    class="fb-btn fb-btn-secondary flex-1"
                    [attr.aria-label]="item.is_saved ? 'Quitar de guardados' : 'Guardar publicación'"
                    (click)="toggleSave()"
                  >
                    <span class="ms-icon" aria-hidden="true" [class.ms-filled]="item.is_saved">bookmark</span>
                    <span>{{ item.is_saved ? 'Guardado' : 'Guardar' }}</span>
                  </button>
                  <button
                    type="button"
                    class="fb-btn fb-btn-secondary flex-1"
                    aria-label="Compartir publicación"
                    (click)="shareItem()"
                  >
                    <span class="ms-icon" aria-hidden="true">share</span>
                    <span>Compartir</span>
                  </button>
                }
                @if (isOwnListing() && state.boostsEnabled) {
                  <button
                    type="button"
                    class="fb-btn fb-btn-secondary"
                    aria-label="Compartir publicación"
                    (click)="shareItem()"
                  >
                    <span class="ms-icon" aria-hidden="true">share</span>
                  </button>
                }
              </div>

              <!-- Caja de mensaje directo -->
              @if (!isOwnListing() && item.status !== 'sold') {
                <div class="quick-chat-box">
                  <label>{{ item.listing_type === 'job' ? 'Postularme o enviar mensaje' : 'Enviar mensaje al vendedor' }}</label>
                  <div class="qc-presets">
                    @if (item.listing_type === 'job') {
                      <button type="button" (click)="quickMessage = 'Hola, me interesa la vacante. ¿Sigue disponible?'">Me interesa la vacante</button>
                      <button type="button" (click)="quickMessage = '¿Cuáles son los requisitos y horario?'">¿Requisitos y horario?</button>
                      <button type="button" (click)="quickMessage = '¿Cómo me puedo postular o dónde acudo?'">¿Cómo me postulo?</button>
                    } @else {
                      <button type="button" (click)="quickMessage = 'Hola, ¿sigue disponible?'">¿Sigue disponible?</button>
                      <button type="button" (click)="quickMessage = '¿En qué zona entregas?'">¿Dónde entregas?</button>
                      <button type="button" (click)="quickMessage = '¿Aceptas ofertas?'">¿Aceptas ofertas?</button>
                    }
                  </div>
                  <div class="qc-input-row">
                    <input
                      class="fb-input"
                      [(ngModel)]="quickMessage"
                      (keydown.enter)="sendQuickMessage()"
                      placeholder="Escribe un mensaje..."
                    />
                    <button class="fb-btn fb-btn-primary" (click)="sendQuickMessage()" [disabled]="sendingMsg()">
                      {{ sendingMsg() ? '...' : 'Enviar' }}
                    </button>
                  </div>
                  <div class="qc-legal-note">
                    <span class="ms-icon">lock</span>
                    <span>
                      <strong>Chat cifrado.</strong> PublicStore no es intermediario; solo impulsamos ventas y servicios.
                      <button type="button" class="inline-legal-btn" (click)="state.legalModalOpen.set(true)">Ver aviso legal</button>
                    </span>
                  </div>
                </div>
              }

              <hr />

              <!-- Detalles del producto -->
              <section class="detail-section">
                <h3>Detalles</h3>
                <div class="spec-grid">
                  @if (item.listing_type !== 'job' && item.listing_type !== 'service') {
                    <div class="spec-row">
                      <span>Estado</span>
                      <strong>{{ conditionLabels[item.condition] || item.condition }}</strong>
                    </div>
                  }
                  @if (item.brand) {
                    <div class="spec-row">
                      <span>Marca</span>
                      <strong>{{ item.brand }}</strong>
                    </div>
                  }
                  @if (item.listing_type !== 'job') {
                    <div class="spec-row">
                      <span>Disponibilidad</span>
                      <strong>{{ item.availability === 'in_stock' ? ('En inventario (' + item.stock_qty + ')') : 'Artículo único' }}</strong>
                    </div>
                  }

                  @if (item.extra_attributes) {
                    @for (kv of extraEntries(item.extra_attributes); track kv.key) {
                      <div class="spec-row">
                        <span>{{ kv.label }}</span>
                        <strong>{{ kv.value }}</strong>
                      </div>
                    }
                  }
                </div>

                @if (item.description) {
                  <p class="desc-text">{{ item.description }}</p>
                }

                @if (item.tags && item.tags.length > 0) {
                  <div class="tags-wrap">
                    @for (tag of item.tags; track tag) {
                      <span class="tag-chip">#{{ tag }}</span>
                    }
                  </div>
                }
              </section>

              @if (item.listing_type !== 'job') {
                <!-- Opciones de entrega -->
                <section class="detail-section">
                  <h3>Opciones de entrega</h3>
                  <div class="delivery-chips">
                    @if (item.delivery_options.public_meetup) {
                      <span class="del-chip"><span class="ms-icon">handshake</span> Encuentro en lugar público</span>
                    }
                    @if (item.delivery_options.door_pickup) {
                      <span class="del-chip"><span class="ms-icon">home</span> Retiro en puerta</span>
                    }
                    @if (item.delivery_options.door_dropoff) {
                      <span class="del-chip"><span class="ms-icon">directions_car</span> Entrega a domicilio</span>
                    }
                    @if (item.delivery_options.shipping) {
                      <span class="del-chip"><span class="ms-icon">local_shipping</span> Envío disponible</span>
                    }
                  </div>
                </section>
              }

              <!-- Mapa calibrado de ubicación aproximada (zona real anclada geográficamente) -->
              <section class="detail-section">
                <div class="map-head">
                  <h3>Ubicación aproximada</h3>
                  <span class="zone-shield-chip">
                    <span class="ms-icon">shield</span> Privacidad activa
                  </span>
                </div>

                <div class="approx-map-stage">
                  <div class="approx-leaflet-map" #approxMapContainer></div>

                  <div class="approx-layer-toggle">
                    <button type="button" [class.active]="mapType() === 'clean'" (click)="setMapType('clean')">Mapa</button>
                    <button type="button" [class.active]="mapType() === 'satellite'" (click)="setMapType('satellite')">Satélite</button>
                  </div>

                  <button type="button" class="approx-recenter-btn" (click)="recenterApproxMap()" title="Centrar en zona aproximada">
                    <span class="ms-icon">center_focus_strong</span>
                  </button>

                  <div class="approx-pill">
                    <span class="ap-dot"></span>
                    <span>
                      <strong>{{ item.city }}</strong>
                      @if (item.distance_km !== undefined && item.distance_km < 9000) {
                        · a {{ item.distance_km | number:'1.0-0' }} km de ti
                      }
                    </span>
                  </div>
                </div>

                <div class="map-footer-row">
                  <p class="map-caption">Zona aproximada (~2 km). Nunca se muestra la dirección exacta del vendedor.</p>
                  <a
                    [href]="'https://www.google.com/maps/search/?api=1&query=' + encodeCity(item.city)"
                    target="_blank"
                    rel="noopener"
                    class="open-gmaps-link"
                  >
                    <span class="ms-icon">open_in_new</span> Abrir en Google Maps
                  </a>
                </div>
              </section>

              <hr />

              <!-- Información del vendedor -->
              <section class="detail-section">
                <h3>Información del vendedor</h3>
                <div class="seller-card">
                  <img [src]="item.seller_avatar || 'https://ui-avatars.com/api/?name=V'" alt="" />
                  <div class="seller-info">
                    <div class="seller-name">
                      {{ item.seller_name }}
                      @if (item.seller_verified) {
                        <span class="ms-icon verified" title="Vendedor verificado">verified</span>
                      }
                    </div>
                    <div class="seller-stats">
                      ★ {{ item.seller_rating || 5.0 }} ({{ item.seller_reviews_count || 0 }} {{ (item.seller_reviews_count || 0) === 1 ? 'opinión' : 'opiniones' }}) · Responde en ~{{ item.seller_avg_response_minutes || 15 }} min
                    </div>
                    <div class="seller-joined">
                      Tasa de respuesta: {{ item.seller_response_rate || 95 }}%
                    </div>
                  </div>
                </div>

                @if (!isOwnListing() && auth.isLoggedIn()) {
                  <div class="review-box">
                    <div class="rv-title">Calificar a este vendedor</div>
                    <div class="stars-row">
                      @for (s of [1,2,3,4,5]; track s) {
                        <button type="button" class="star-btn" [class.filled]="s <= reviewRating" (click)="reviewRating = s">★</button>
                      }
                    </div>
                    <div class="rv-input">
                      <input class="fb-input" [(ngModel)]="reviewComment" placeholder="Cuenta tu experiencia (opcional)..." />
                      <button class="fb-btn fb-btn-secondary" (click)="submitReview()">Enviar</button>
                    </div>
                  </div>
                }

                @if (!isOwnListing()) {
                  <button type="button" class="report-fraud-btn" (click)="openReportModal()">
                    <span class="ms-icon">flag</span>
                    <span>Reportar posible fraude a PublicStore Guard</span>
                  </button>
                }
              </section>
            </div>
          </div>
        </div>
      }

      @if (reportOpen()) {
        <div class="fb-modal-backdrop" (click)="reportOpen.set(false)">
          <div class="fb-modal report-modal" role="dialog" aria-modal="true" aria-label="Reportar posible fraude" (click)="$event.stopPropagation()">
            <div class="rm-head">
              <div class="rm-title">
                <span class="ms-icon" aria-hidden="true">shield</span>
                <div>
                  <h3>Reportar posible fraude</h3>
                  <p>PublicStore Guard revisará esta publicación con nuestras políticas.</p>
                </div>
              </div>
              <button type="button" class="fb-btn-icon" aria-label="Cerrar reporte" (click)="reportOpen.set(false)">
                <span class="ms-icon" aria-hidden="true">close</span>
              </button>
            </div>
            <div class="rm-body">
              <label class="rm-label">¿Qué problema detectaste?</label>
              <div class="rm-reasons">
                @for (r of reportReasons; track r) {
                  <label class="rm-opt" [class.selected]="reportReason === r">
                    <input type="radio" name="repReason" [value]="r" [(ngModel)]="reportReason" />
                    <span>{{ r }}</span>
                  </label>
                }
              </div>
              <label class="rm-label mt-10">Detalles adicionales (opcional)</label>
              <textarea
                class="fb-textarea"
                rows="3"
                [(ngModel)]="reportDetails"
                placeholder="Ej. Me pidió depósito en OXXO antes de mostrar el producto..."
              ></textarea>
            </div>
            <div class="rm-foot">
              <button class="fb-btn fb-btn-secondary" (click)="reportOpen.set(false)">Cancelar</button>
              <button class="fb-btn fb-btn-danger" [disabled]="reporting()" (click)="submitReport()">
                <span class="ms-icon">flag</span>
                {{ reporting() ? 'Enviando...' : 'Enviar reporte al bot' }}
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    .detail-shell {
      height: calc(100vh - var(--topbar-height));
      background: var(--fb-surface);
    }
    .detail-loading {
      height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px;
    }
    .detail-layout {
      display: grid; grid-template-columns: 1fr 420px; height: 100%;
    }
    .gallery-col {
      background: #0d0e10; position: relative; display: flex; flex-direction: column;
      align-items: center; justify-content: center; overflow: hidden;
    }
    .back-btn {
      position: absolute; top: 16px; left: 16px; z-index: 20;
      display: inline-flex; align-items: center; gap: 6px;
      border: 1px solid rgba(255, 255, 255, 0.24); border-radius: 999px; padding: 8px 14px;
      background: rgba(15, 23, 42, 0.82); color: #fff; font-weight: 700; cursor: pointer;
      backdrop-filter: blur(8px); box-shadow: 0 4px 12px rgba(0, 0, 0, 0.28);
      &:hover { background: rgba(15, 23, 42, 0.94); }
    }
    .main-stage {
      flex: 1; width: 100%; display: flex; align-items: center; justify-content: center;
      position: relative; padding: 24px 60px; overflow: hidden;
    }
    .stage-img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 8px; }
    .nav-arrow {
      position: absolute; top: 50%; transform: translateY(-50%);
      width: 44px; height: 44px; border-radius: 50%; border: none;
      background: rgba(255, 255, 255, 0.9); color: #050505; cursor: pointer;
      display: flex; align-items: center; justify-content: center;
      &.left { left: 16px; }
      &.right { right: 16px; }
      &:hover { background: #fff; }
    }
    .thumb-strip {
      display: flex; gap: 8px; padding: 12px 16px; overflow-x: auto; max-width: 100%;
      background: rgba(0, 0, 0, 0.55); width: 100%; justify-content: center;
    }
    .thumb {
      width: 58px; height: 58px; border-radius: 8px; overflow: hidden; padding: 0;
      border: 2px solid transparent; cursor: pointer; opacity: 0.65; flex-shrink: 0;
      &.active { border-color: var(--fb-blue); opacity: 1; }
      img { width: 100%; height: 100%; object-fit: cover; }
    }
    .info-col {
      border-left: 1px solid var(--fb-border); background: var(--fb-surface);
      display: flex; flex-direction: column; overflow: hidden;
    }
    .info-scroll { flex: 1; overflow-y: auto; padding: 20px; }
    .top-badges { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
    .cat-pill { font-size: 12px; color: var(--fb-text-secondary); background: var(--fb-bg); padding: 3px 9px; border-radius: 999px; font-weight: 600; }
    .detail-title { margin: 0 0 8px; font-size: 22px; font-weight: 800; line-height: 1.25; }
    .detail-price {
      font-size: 22px; font-weight: 800; margin-bottom: 4px;
      span { font-size: 14px; font-weight: 600; color: var(--fb-text-secondary); }
      .free { color: var(--fb-green); font-size: 22px; }
    }
    .detail-sub { font-size: 13px; color: var(--fb-text-secondary); margin-bottom: 16px; }
    .action-bar { display: flex; gap: 8px; margin-bottom: 14px; .flex-1 { flex: 1; } }
    .offer-box {
      padding: 12px; margin-bottom: 14px; background: var(--fb-bg);
      .ob-title { font-size: 13px; font-weight: 700; margin-bottom: 8px; }
      .ob-row { display: flex; gap: 8px; }
    }
    .quick-chat-box {
      background: var(--fb-bg); border-radius: 12px; padding: 12px; margin-bottom: 16px;
      label { display: block; font-size: 13px; font-weight: 700; margin-bottom: 8px; }
      .qc-presets {
        display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px;
        button {
          border: 1px solid var(--fb-border); background: var(--fb-surface); color: var(--fb-text);
          font-size: 12px; font-weight: 500; padding: 5px 10px; border-radius: 999px; cursor: pointer;
          &:hover { background: var(--fb-blue-soft); color: var(--fb-blue); border-color: var(--fb-blue); }
        }
      }
      .qc-input-row { display: flex; gap: 8px; }
      .qc-legal-note {
        display: flex; align-items: flex-start; gap: 6px; margin-top: 9px;
        font-size: 11.5px; color: var(--fb-text-secondary); line-height: 1.4;
        .ms-icon { font-size: 15px; color: var(--fb-blue); margin-top: 1px; }
      }
      .inline-legal-btn {
        border: none; background: none; color: var(--fb-blue); font-weight: 700;
        cursor: pointer; padding: 0; font-size: 11.5px; &:hover { text-decoration: underline; }
      }
    }
    hr { border: none; border-top: 1px solid var(--fb-border); margin: 16px 0; }
    .detail-section {
      margin-bottom: 18px;
      h3 { margin: 0 0 10px; font-size: 16px; font-weight: 700; }
    }
    .spec-grid { display: flex; flex-direction: column; gap: 8px; margin-bottom: 12px; }
    .spec-row { display: flex; justify-content: space-between; font-size: 14px; span { color: var(--fb-text-secondary); } }
    .desc-text { font-size: 14px; line-height: 1.55; white-space: pre-line; margin: 12px 0; }
    .tags-wrap { display: flex; flex-wrap: wrap; gap: 6px; }
    .tag-chip { background: var(--fb-bg); color: var(--fb-text-secondary); font-size: 12px; font-weight: 600; padding: 4px 9px; border-radius: 999px; }
    .delivery-chips { display: flex; flex-wrap: wrap; gap: 8px; }
    .del-chip {
      display: inline-flex; align-items: center; gap: 6px; font-size: 13px;
      background: var(--fb-bg); padding: 6px 10px; border-radius: 8px; font-weight: 500;
      .ms-icon { font-size: 17px; color: var(--fb-blue); }
    }
    .map-head {
      display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px;
      h3 { margin: 0; }
    }
    .zone-shield-chip {
      display: inline-flex; align-items: center; gap: 4px;
      padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 700;
      background: var(--fb-blue-soft); color: var(--fb-blue);
      .ms-icon { font-size: 14px; }
    }
    .approx-map-stage {
      position: relative; height: 245px; border-radius: 14px;
      border: 1px solid var(--fb-border); overflow: hidden; background: var(--fb-bg);
      box-shadow: var(--fb-shadow-sm);
    }
    .approx-leaflet-map { width: 100%; height: 100%; }
    .approx-layer-toggle {
      position: absolute; top: 10px; right: 10px; z-index: 500;
      display: inline-flex; gap: 2px; padding: 3px; border-radius: 9px;
      background: rgba(255, 255, 255, 0.9); backdrop-filter: blur(8px);
      border: 1px solid rgba(15, 23, 42, 0.1); box-shadow: 0 3px 10px rgba(15, 23, 42, 0.12);
      button {
        border: none; background: transparent; color: #475569;
        font-size: 11px; font-weight: 700; padding: 4px 9px; border-radius: 6px; cursor: pointer;
        &.active { background: #101b2d; color: #ffffff; }
      }
    }
    .approx-recenter-btn {
      position: absolute; bottom: 40px; right: 10px; z-index: 500;
      width: 32px; height: 32px; border-radius: 9px; border: 1px solid rgba(15, 23, 42, 0.12);
      background: rgba(255, 255, 255, 0.92); backdrop-filter: blur(8px); color: #0f172a;
      display: flex; align-items: center; justify-content: center; cursor: pointer;
      box-shadow: 0 3px 10px rgba(15, 23, 42, 0.14);
      .ms-icon { font-size: 18px; }
      &:hover { color: #0d9488; }
    }
    .approx-pill {
      position: absolute; bottom: 10px; left: 10px; z-index: 500;
      display: inline-flex; align-items: center; gap: 7px;
      padding: 5px 11px; border-radius: 999px;
      background: rgba(16, 27, 45, 0.88); backdrop-filter: blur(8px); color: #f8fafc;
      font-size: 11.5px; box-shadow: 0 4px 12px rgba(15, 23, 42, 0.25);
      .ap-dot { width: 7px; height: 7px; border-radius: 50%; background: #14b8a6; }
    }
    .map-footer-row {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      flex-wrap: wrap; margin-top: 8px;
    }
    .map-caption { font-size: 12px; color: var(--fb-text-secondary); margin: 0; }
    .open-gmaps-link {
      display: inline-flex; align-items: center; gap: 4px;
      font-size: 12px; font-weight: 600; color: var(--fb-blue);
      &:hover { text-decoration: underline; }
      .ms-icon { font-size: 15px; }
    }
    .seller-card {
      display: flex; align-items: center; gap: 12px; padding: 12px;
      border-radius: 10px; background: var(--fb-bg);
      img { width: 52px; height: 52px; border-radius: 50%; object-fit: cover; }
      .seller-name { font-weight: 700; font-size: 15px; display: flex; align-items: center; gap: 4px; }
      .verified { font-size: 17px; color: var(--fb-blue); }
      .seller-stats, .seller-joined { font-size: 12px; color: var(--fb-text-secondary); margin-top: 2px; }
    }
    .review-box {
      margin-top: 12px; padding: 12px; border-radius: 10px; border: 1px solid var(--fb-border);
      .rv-title { font-size: 13px; font-weight: 700; margin-bottom: 6px; }
      .stars-row { display: flex; gap: 4px; margin-bottom: 8px; }
      .star-btn { border: none; background: none; font-size: 22px; color: var(--fb-divider); cursor: pointer; padding: 0; &.filled { color: #f59e0b; } }
      .rv-input { display: flex; gap: 8px; }
    }
    @media (max-width: 960px) {
      .detail-shell { height: auto; min-height: calc(100vh - var(--topbar-height)); }
      .detail-layout { grid-template-columns: 1fr; }
      .gallery-col { height: 420px; }
      .info-col { border-left: none; border-top: 1px solid var(--fb-border); }
    }
    .mod-alert {
      display: flex; gap: 10px; padding: 12px; border-radius: 10px; margin: 10px 0 12px; font-size: 12.5px;
      border: 1px solid var(--fb-border);
      .ms-icon { font-size: 22px; flex-shrink: 0; }
      strong { display: block; margin-bottom: 3px; font-size: 13px; }
      p { margin: 0 0 6px; line-height: 1.4; }
      ul { margin: 0; padding-left: 16px; display: flex; flex-direction: column; gap: 3px; }
      &.mod-under_review { background: var(--fb-amber-soft); border-color: rgba(217, 119, 6, 0.4); color: #92400e; }
      &.mod-rejected { background: var(--fb-red-soft); border-color: rgba(225, 29, 72, 0.4); color: #9f1239; }
    }
    .report-fraud-btn {
      margin-top: 14px; width: 100%; display: flex; align-items: center; justify-content: center; gap: 6px;
      padding: 9px 12px; border-radius: 10px; border: 1px solid var(--fb-border);
      background: transparent; color: var(--fb-text-secondary); font-size: 13px; font-weight: 600; cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
      .ms-icon { font-size: 18px; }
      &:hover { background: var(--fb-red-soft); color: var(--fb-red); border-color: transparent; }
    }
    .report-modal { max-width: 460px; overflow: hidden; }
    .rm-head {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 10px;
      padding: 16px 18px; border-bottom: 1px solid var(--fb-border);
      .rm-title {
        display: flex; align-items: center; gap: 10px;
        .ms-icon { color: var(--fb-red); font-size: 24px; }
        h3 { margin: 0 0 2px; font-size: 17px; }
        p { margin: 0; font-size: 12px; color: var(--fb-text-secondary); }
      }
    }
    .rm-body { padding: 16px 18px; }
    .rm-label { display: block; font-size: 13px; font-weight: 700; margin-bottom: 8px; }
    .mt-10 { margin-top: 12px; }
    .rm-reasons { display: flex; flex-direction: column; gap: 6px; }
    .rm-opt {
      display: flex; align-items: center; gap: 8px; padding: 9px 11px; border-radius: 9px;
      border: 1px solid var(--fb-border); cursor: pointer; font-size: 13px;
      &.selected { border-color: var(--fb-red); background: var(--fb-red-soft); color: #9f1239; font-weight: 600; }
    }
    .rm-foot {
      display: flex; justify-content: flex-end; gap: 8px;
      padding: 12px 18px; border-top: 1px solid var(--fb-border);
    }
  `]
})
export class ListingDetailComponent implements OnInit, OnDestroy {
  @ViewChild('approxMapContainer') approxMapContainer?: ElementRef<HTMLDivElement>;

  listing = signal<Listing | null>(null);
  loading = signal(true);
  activeIndex = signal(0);
  offerOpen = signal(false);
  reportOpen = signal(false);
  reporting = signal(false);
  sendingMsg = signal(false);
  mapType = signal<'clean' | 'satellite'>('clean');

  private approxMap: L.Map | null = null;
  private approxTile: L.TileLayer | null = null;
  private approxCircle: L.Circle | null = null;

  quickMessage = 'Hola, ¿sigue disponible?';
  offerAmount = 0;
  reviewRating = 5;
  reviewComment = '';
  reportReason = 'Posible estafa / pide depósito previo';
  reportDetails = '';
  reportReasons = [
    'Posible estafa / pide depósito previo',
    'Precio falso o demasiado bueno para ser verdad',
    'Artículo o servicio prohibido por políticas',
    'Enlace sospechoso o intento de phishing',
    'Pide salir del chat cifrado (WhatsApp / transferencia)',
  ];

  conditionLabels = CONDITION_LABELS;
  statusLabels = STATUS_LABELS;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private api: ApiService,
    public auth: AuthService,
    public state: MarketplaceStateService,
    private titleSvc: Title,
    private metaSvc: Meta
  ) {}

  ngOnInit() {
    this.route.paramMap.subscribe((params) => {
      const id = params.get('id');
      if (id) this.loadListing(id);
    });
  }

  private updateSeoMeta(item: Listing) {
    const priceText = item.is_free || item.price === 0 ? 'Gratis' : `$${Number(item.price).toLocaleString('es-MX')} ${item.currency || 'MXN'}`;
    const pageTitle = `${item.title} (${priceText}) · PublicStore`;
    const desc = (item.description || `${item.title} en ${item.city} — PublicStore · Storeplace`).slice(0, 155);
    const firstImg = item.images?.[0]?.url || item.cover_image || 'https://publicstore.com.mx/brand/store-icons/playstore-512.png';
    const fullImg = firstImg.startsWith('http') ? firstImg : `https://publicstore.com.mx${firstImg}`;
    const pageUrl = `https://publicstore.com.mx/item/${item.id}`;

    this.titleSvc.setTitle(pageTitle);
    this.metaSvc.updateTag({ name: 'description', content: desc });
    this.metaSvc.updateTag({ property: 'og:title', content: pageTitle });
    this.metaSvc.updateTag({ property: 'og:description', content: desc });
    this.metaSvc.updateTag({ property: 'og:image', content: fullImg });
    this.metaSvc.updateTag({ property: 'og:url', content: pageUrl });
  }

  private resetSeoMeta() {
    const defTitle = 'PublicStore · Storeplace — Compra, vende y anuncia cerca de ti';
    const defDesc = 'PublicStore · Storeplace: compra, vende y anuncia productos, vehículos, propiedades y servicios locales cerca de ti en México.';
    this.titleSvc.setTitle(defTitle);
    this.metaSvc.updateTag({ name: 'description', content: defDesc });
    this.metaSvc.updateTag({ property: 'og:title', content: defTitle });
    this.metaSvc.updateTag({ property: 'og:description', content: defDesc });
    this.metaSvc.updateTag({ property: 'og:image', content: 'https://publicstore.com.mx/brand/store-icons/playstore-512.png' });
    this.metaSvc.updateTag({ property: 'og:url', content: 'https://publicstore.com.mx/' });
  }

  private loadListing(id: string) {
    this.loading.set(true);
    this.destroyApproxMap();
    this.api.getListingDetail(id, this.state.lat(), this.state.lng()).subscribe({
      next: (res) => {
        this.listing.set(res.listing);
        this.updateSeoMeta(res.listing);
        this.offerAmount = Math.round((res.listing.price || 0) * 0.9);
        this.activeIndex.set(0);
        this.loading.set(false);
        setTimeout(() => this.initApproxMap(res.listing), 60);
      },
      error: () => {
        this.listing.set(null);
        this.loading.set(false);
      },
    });
  }

  setMapType(type: 'clean' | 'satellite') {
    this.mapType.set(type);
    this.applyApproxTiles();
  }

  recenterApproxMap() {
    if (this.approxMap && this.approxCircle) {
      this.approxMap.fitBounds(this.approxCircle.getBounds(), { padding: [26, 26], animate: true });
    }
  }

  private initApproxMap(item: Listing) {
    if (!this.approxMapContainer) return;
    this.destroyApproxMap();

    // Redondear a 2 decimales (~1.5 km) para garantizar que jamás se señale una casa exacta
    const approxLat = Number((Number(item.lat) || 29.0729).toFixed(2));
    const approxLng = Number((Number(item.lng) || -110.9559).toFixed(2));

    this.approxMap = L.map(this.approxMapContainer.nativeElement, {
      zoomControl: true,
      scrollWheelZoom: false,
    }).setView([approxLat, approxLng], 12);

    this.applyApproxTiles();

    this.approxCircle = L.circle([approxLat, approxLng], {
      radius: 2200,
      color: '#0d9488',
      fillColor: '#14b8a6',
      fillOpacity: 0.18,
      weight: 2,
      dashArray: '5 4',
    }).addTo(this.approxMap);

    const centerBadge = L.divIcon({
      className: 'ps-map-pin-wrap',
      html: `<div class="ps-approx-badge"><span class="ms-icon" style="font-size:18px">location_on</span></div>`,
      iconSize: [34, 34],
      iconAnchor: [17, 17],
    });
    L.marker([approxLat, approxLng], { icon: centerBadge, interactive: false }).addTo(this.approxMap);

    this.approxMap.fitBounds(this.approxCircle.getBounds(), { padding: [26, 26] });
    setTimeout(() => this.approxMap?.invalidateSize(), 150);
  }

  private applyApproxTiles() {
    if (!this.approxMap) return;
    if (this.approxTile) this.approxTile.remove();

    if (this.mapType() === 'satellite') {
      this.approxTile = L.tileLayer(
        'https://mt{s}.google.com/vt/lyrs=y&hl=es&x={x}&y={y}&z={z}',
        {
          subdomains: ['0', '1', '2', '3'],
          maxZoom: 19,
          attribution: '&copy; Google Maps',
        }
      ).addTo(this.approxMap);
    } else {
      const variant = this.state.darkMode() ? 'dark_all' : 'rastertiles/voyager';
      this.approxTile = L.tileLayer(
        `https://{s}.basemaps.cartocdn.com/${variant}/{z}/{x}/{y}{r}.png`,
        {
          subdomains: 'abcd',
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap &copy; CARTO',
        }
      ).addTo(this.approxMap);
    }
  }

  private destroyApproxMap() {
    if (this.approxMap) {
      this.approxMap.remove();
      this.approxMap = null;
      this.approxTile = null;
      this.approxCircle = null;
    }
  }

  ngOnDestroy() {
    this.destroyApproxMap();
    this.resetSeoMeta();
  }

  encodeCity(city: string): string {
    return encodeURIComponent(city || '');
  }

  activeImageUrl(): string {
    const item = this.listing();
    if (!item) return '';
    if (item.images && item.images.length > 0) {
      return item.images[this.activeIndex()]?.url || item.images[0].url;
    }
    return item.cover_image || 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=900';
  }

  prevImage() {
    const total = this.listing()?.images?.length || 1;
    this.activeIndex.update((i) => (i - 1 + total) % total);
  }

  nextImage() {
    const total = this.listing()?.images?.length || 1;
    this.activeIndex.update((i) => (i + 1) % total);
  }

  isOwnListing(): boolean {
    return Boolean(this.auth.user()?.id && this.listing()?.seller_id === this.auth.user()?.id);
  }

  sendQuickMessage() {
    if (!this.auth.isLoggedIn()) {
      this.auth.openAuthModal();
      return;
    }
    const item = this.listing();
    if (!item) return;
    this.sendingMsg.set(true);
    this.api
      .startConversation({
        listing_id: item.id,
        initial_message: this.quickMessage.trim() || 'Hola, ¿sigue disponible?',
      })
      .subscribe({
        next: (res) => {
          this.sendingMsg.set(false);
          this.state.showToast('Mensaje enviado al vendedor.', 'success');
          this.router.navigate(['/inbox'], { queryParams: { conv: res.conversation.id } });
        },
        error: (err) => {
          this.sendingMsg.set(false);
          this.state.showToast(err.error?.error || 'No se pudo enviar el mensaje.', 'error');
        },
      });
  }

  sendOffer() {
    if (!this.auth.isLoggedIn()) {
      this.auth.openAuthModal();
      return;
    }
    const item = this.listing();
    if (!item || !this.offerAmount || this.offerAmount <= 0) return;
    this.sendingMsg.set(true);
    this.api
      .startConversation({
        listing_id: item.id,
        offer_amount: this.offerAmount,
        initial_message: `Hola, te ofrezco $${this.offerAmount.toLocaleString('es-MX')} por "${item.title}"`,
      })
      .subscribe({
        next: (res) => {
          this.sendingMsg.set(false);
          this.offerOpen.set(false);
          this.state.showToast('¡Oferta enviada!', 'success');
          this.router.navigate(['/inbox'], { queryParams: { conv: res.conversation.id } });
        },
        error: (err) => {
          this.sendingMsg.set(false);
          this.state.showToast(err.error?.error || 'Error al enviar oferta.', 'error');
        },
      });
  }

  toggleSave() {
    if (!this.auth.isLoggedIn()) {
      this.auth.openAuthModal();
      return;
    }
    const item = this.listing();
    if (!item) return;
    this.api.toggleSaveListing(item.id).subscribe({
      next: (res) => {
        this.listing.set({ ...item, is_saved: res.saved });
        this.state.showToast(res.saved ? 'Artículo guardado.' : 'Quitado de guardados.', 'info');
      },
    });
  }

  shareItem() {
    const item = this.listing();
    if (!item) return;
    this.api.trackShare(item.id).subscribe({ error: () => {} });
    this.state.shareListing(item);
  }

  submitReview() {
    const item = this.listing();
    if (!item) return;
    this.api.addReview(item.id, this.reviewRating, this.reviewComment).subscribe({
      next: () => {
        this.reviewComment = '';
        this.state.showToast('¡Gracias por calificar al vendedor!', 'success');
      },
      error: (err) => this.state.showToast(err.error?.error || 'Error al calificar.', 'error'),
    });
  }

  openReportModal() {
    if (!this.auth.isLoggedIn()) {
      this.auth.openAuthModal();
      return;
    }
    this.reportDetails = '';
    this.reportOpen.set(true);
  }

  submitReport() {
    const item = this.listing();
    if (!item) return;
    this.reporting.set(true);
    this.api.reportListing(item.id, { reason: this.reportReason, details: this.reportDetails }).subscribe({
      next: (res) => {
        this.reporting.set(false);
        this.reportOpen.set(false);
        this.state.showToast(res.message, 'info');
      },
      error: (err) => {
        this.reporting.set(false);
        this.state.showToast(err.error?.error || 'No se pudo enviar el reporte.', 'error');
      },
    });
  }

  extraEntries(attrs: Record<string, any>) {
    const labels: Record<string, string> = {
      year: 'Año',
      make: 'Marca',
      model: 'Modelo',
      mileage: 'Kilometraje (km)',
      transmission: 'Transmisión',
      fuel: 'Combustible',
      bedrooms: 'Recámaras',
      bathrooms: 'Baños',
      sqm: 'Superficie (m²)',
      rental_or_sale: 'Operación',
      pets_allowed: 'Acepta mascotas',
      service_specialty: 'Especialidad / Oficio',
      mode: 'Modalidad del servicio',
      schedule: 'Horario / Disponibilidad',
      professional_license: 'Cédula profesional / Certificación',
      job_type: 'Jornada / Modalidad',
      salary_period: 'Periodo de pago',
      company: 'Empresa o negocio',
      job_schedule: 'Horario y prestaciones',
    };
    return Object.entries(attrs)
      .filter(([, v]) => v !== '' && v !== null && v !== undefined)
      .map(([k, v]) => ({
        key: k,
        label: labels[k] || k,
        value: typeof v === 'boolean' ? (v ? 'Sí' : 'No') : String(v),
      }));
  }

  goBack() {
    this.router.navigateByUrl('/');
  }
}
