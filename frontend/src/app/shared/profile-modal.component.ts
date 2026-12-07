import { Component, effect, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../core/auth.service';
import { MarketplaceStateService } from '../core/marketplace-state.service';
import { PRESET_CITIES } from '../core/models';

@Component({
  selector: 'app-profile-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    @if (auth.profileModalOpen() && auth.isLoggedIn()) {
      <div class="fb-modal-backdrop" (click)="onBackdropClick($event)">
        <div class="fb-modal profile-box" role="dialog" aria-modal="true" aria-label="Mis datos generales" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <div>
              <h2>Mis datos generales</h2>
              <p>Edita tu información como cliente o vendedor en PublicStore.</p>
            </div>
            <button type="button" class="fb-btn-icon" aria-label="Cerrar ventana" (click)="close()">
              <span class="ms-icon" aria-hidden="true">close</span>
            </button>
          </div>

          @if (error()) {
            <div class="error-banner">{{ error() }}</div>
          }

          <form (ngSubmit)="save()" class="profile-form">
            <div class="avatar-row">
              <label class="avatar-picker-wrap" title="Toca para subir foto de perfil">
                @if (effectivePhotoSrc(); as photoUrl) {
                  <img class="avatar-preview" [src]="photoUrl" [alt]="name" />
                } @else {
                  <div class="avatar-initials-preview" [style.background]="initialsBg()">
                    {{ liveInitials() }}
                  </div>
                }
                <span class="avatar-cam-badge">
                  <span class="ms-icon">photo_camera</span>
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,image/*"
                  hidden
                  (change)="onAvatarPicked($event)"
                />
              </label>

              <div class="avatar-actions">
                <div class="avatar-title">Foto de perfil</div>
                <div class="avatar-sub">
                  @if (effectivePhotoSrc()) {
                    Se muestra a tus compradores y vendedores
                  } @else {
                    Sin foto: se usan tus iniciales ({{ liveInitials() }}) automáticamente
                  }
                </div>
                <div class="avatar-btn-row">
                  <label class="photo-btn">
                    <span class="ms-icon">add_a_photo</span>
                    <span>{{ effectivePhotoSrc() ? 'Cambiar foto' : 'Subir foto' }}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif,image/*"
                      hidden
                      (change)="onAvatarPicked($event)"
                    />
                  </label>
                  @if (effectivePhotoSrc()) {
                    <button type="button" class="photo-btn photo-btn-ghost" (click)="useInitials()">
                      <span class="ms-icon">text_fields</span>
                      <span>Usar iniciales</span>
                    </button>
                  }
                </div>
              </div>
            </div>

            <div class="field">
              <label>Nombre completo (cliente o vendedor) *</label>
              <input
                class="fb-input"
                type="text"
                [(ngModel)]="name"
                name="name"
                required
                minlength="2"
                maxlength="120"
                placeholder="Ej. Juan Pérez o Tienda Central"
              />
            </div>

            <div class="field-grid">
              <div class="field">
                <label>Celular / Teléfono</label>
                <div class="input-with-ico">
                  <span class="ms-icon">call</span>
                  <input
                    class="fb-input"
                    type="tel"
                    inputmode="tel"
                    [(ngModel)]="phone"
                    name="phone"
                    maxlength="30"
                    placeholder="Ej. 662 123 4567"
                  />
                </div>
              </div>

              <div class="field">
                <label>Ciudad</label>
                <div class="input-with-ico">
                  <span class="ms-icon">location_city</span>
                  <input
                    class="fb-input"
                    type="text"
                    [(ngModel)]="city"
                    name="city"
                    list="ps-profile-cities"
                    maxlength="120"
                    placeholder="Ej. Hermosillo"
                  />
                  <datalist id="ps-profile-cities">
                    @for (c of cities; track c.name) {
                      <option [value]="c.name"></option>
                    }
                  </datalist>
                </div>
              </div>
            </div>

            <div class="field">
              <label>Correo electrónico *</label>
              <div class="input-with-ico">
                <span class="ms-icon">mail</span>
                <input
                  class="fb-input"
                  type="email"
                  inputmode="email"
                  autocapitalize="none"
                  [(ngModel)]="email"
                  name="email"
                  required
                  placeholder="tu@correo.com"
                />
              </div>
            </div>

            <div class="field">
              <label>Dirección</label>
              <div class="input-with-ico">
                <span class="ms-icon">home_pin</span>
                <input
                  class="fb-input"
                  type="text"
                  [(ngModel)]="address"
                  name="address"
                  maxlength="300"
                  placeholder="Calle, número exterior/interior y colonia"
                />
              </div>
            </div>

            <div class="field">
              <label>Acerca de mí (opcional)</label>
              <textarea
                class="fb-input bio-input"
                rows="2"
                [(ngModel)]="bio"
                name="bio"
                maxlength="500"
                placeholder="Horario de atención, zona de entregas o qué productos ofreces..."
              ></textarea>
            </div>

            <div class="modal-foot">
              <button type="button" class="fb-btn fb-btn-secondary" (click)="close()">
                Cancelar
              </button>
              <button type="submit" class="fb-btn fb-btn-primary" [disabled]="saving()">
                <span class="ms-icon">save</span>
                {{ saving() ? 'Guardando...' : 'Guardar cambios' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    }
  `,
  styles: [`
    .profile-box {
      max-width: 480px; width: 100%; padding: 20px;
      max-height: 90vh; overflow-y: auto;
    }
    .modal-header {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;
      margin-bottom: 14px; padding-bottom: 12px; border-bottom: 1px solid var(--fb-border);
      h2 { margin: 0 0 3px; font-size: 19px; font-weight: 800; }
      p { margin: 0; font-size: 12.5px; color: var(--fb-text-secondary); }
    }
    .error-banner {
      background: var(--fb-red-soft); color: var(--fb-red);
      padding: 10px 12px; border-radius: 9px; font-size: 13px; font-weight: 600;
      margin-bottom: 12px;
    }
    .profile-form { display: flex; flex-direction: column; gap: 12px; }
    .avatar-row {
      display: flex; align-items: center; gap: 14px;
      padding: 12px; border-radius: 12px;
      background: var(--fb-bg); border: 1px solid var(--fb-border);
    }
    .avatar-picker-wrap {
      position: relative; display: inline-flex; flex-shrink: 0; cursor: pointer;
    }
    .avatar-preview {
      width: 68px; height: 68px; border-radius: 16px; object-fit: cover; flex-shrink: 0;
      border: 2px solid var(--fb-border); background: var(--fb-surface-alt); display: block;
    }
    .avatar-initials-preview {
      width: 68px; height: 68px; border-radius: 16px; flex-shrink: 0;
      border: 2px solid rgba(255, 255, 255, 0.18);
      color: #fff; font-size: 24px; font-weight: 800; letter-spacing: 0.5px;
      display: flex; align-items: center; justify-content: center;
      user-select: none;
    }
    .avatar-cam-badge {
      position: absolute; right: -4px; bottom: -4px;
      width: 26px; height: 26px; border-radius: 50%;
      background: var(--fb-blue); color: #fff; border: 2px solid var(--fb-surface);
      display: flex; align-items: center; justify-content: center;
      box-shadow: var(--fb-shadow-sm);
      .ms-icon { font-size: 14px; }
    }
    .avatar-actions { min-width: 0; flex: 1; }
    .avatar-title { font-size: 14px; font-weight: 700; color: var(--fb-text); }
    .avatar-sub { font-size: 11.5px; color: var(--fb-text-secondary); margin: 2px 0 8px; }
    .avatar-btn-row { display: flex; flex-wrap: wrap; gap: 6px; }
    .photo-btn {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 6px 12px; border-radius: 8px;
      background: var(--fb-surface); border: 1px solid var(--fb-border);
      color: var(--fb-blue); font-size: 12.5px; font-weight: 700; cursor: pointer;
      .ms-icon { font-size: 16px; }
      &:hover { background: var(--fb-blue-soft); border-color: rgba(13, 148, 136, 0.35); }
      &.photo-btn-ghost {
        color: var(--fb-text-secondary);
        &:hover { color: var(--fb-text); background: var(--fb-surface-hover); border-color: var(--fb-border); }
      }
    }
    .field-grid {
      display: grid; grid-template-columns: 1fr 1fr; gap: 10px;
    }
    .field label {
      display: block; font-size: 12.5px; font-weight: 700; margin-bottom: 5px;
      color: var(--fb-text);
    }
    .input-with-ico {
      position: relative; display: flex; align-items: center;
      .ms-icon {
        position: absolute; left: 11px; font-size: 18px;
        color: var(--fb-text-muted); pointer-events: none;
      }
      .fb-input { padding-left: 36px; }
    }
    .bio-input { resize: vertical; min-height: 64px; font-family: inherit; }
    .modal-foot {
      display: flex; justify-content: flex-end; gap: 8px;
      margin-top: 6px; padding-top: 12px; border-top: 1px solid var(--fb-border);
    }
    @media (max-width: 520px) {
      .profile-box { padding: 16px; }
      .field-grid { grid-template-columns: 1fr; }
      .modal-foot {
        flex-direction: column-reverse;
        button { width: 100%; justify-content: center; }
      }
    }
  `]
})
export class ProfileModalComponent {
  name = '';
  email = '';
  phone = '';
  address = '';
  city = '';
  bio = '';
  cities = PRESET_CITIES;

  saving = signal(false);
  error = signal('');
  avatarPreview = signal<string | null>(null);
  removeAvatarRequested = signal(false);
  private selectedAvatarFile: File | null = null;

  constructor(
    public auth: AuthService,
    private state: MarketplaceStateService
  ) {
    effect(() => {
      if (this.auth.profileModalOpen()) {
        const u = this.auth.user();
        this.name = u?.name || '';
        this.email = u?.email || '';
        this.phone = u?.phone || '';
        this.address = u?.address || '';
        this.city = u?.city || this.state.city() || '';
        this.bio = u?.bio || '';
        this.selectedAvatarFile = null;
        this.avatarPreview.set(null);
        this.removeAvatarRequested.set(false);
        this.error.set('');
      }
    });
  }

  liveInitials(): string {
    const cleaned = (this.name || this.auth.user()?.name || '').trim().replace(/\s+/g, ' ');
    if (!cleaned) return 'PS';
    const parts = cleaned.split(' ').filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return cleaned.slice(0, 2).toUpperCase();
  }

  initialsBg(): string {
    const existing = this.auth.user()?.avatar_url || '';
    const match = existing.match(/[?&]background=([0-9a-fA-F]{3,6})/);
    return match?.[1] ? `#${match[1]}` : '#0d9488';
  }

  effectivePhotoSrc(): string | null {
    if (this.avatarPreview()) return this.avatarPreview();
    if (this.removeAvatarRequested()) return null;
    const current = this.auth.user()?.avatar_url || '';
    if (!current || current.includes('ui-avatars.com')) return null;
    return current;
  }

  useInitials() {
    this.selectedAvatarFile = null;
    this.avatarPreview.set(null);
    this.removeAvatarRequested.set(true);
  }

  onBackdropClick(event: MouseEvent) {
    if (event.target === event.currentTarget) {
      this.close();
    }
  }

  close() {
    this.auth.closeProfileModal();
  }

  onAvatarPicked(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.error.set('');
    this.removeAvatarRequested.set(false);

    // Comprimir y normalizar a JPEG (máx 512px) para que fotos de cámara móvil suban al instante
    this.compressAvatarToJpeg(file)
      .then(({ blob, dataUrl }) => {
        this.selectedAvatarFile = new File([blob], 'avatar.jpg', { type: 'image/jpeg' });
        this.avatarPreview.set(dataUrl);
      })
      .catch(() => {
        // Fallback directo si el navegador no soporta decodificación en canvas
        this.selectedAvatarFile = file;
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            this.avatarPreview.set(reader.result);
          }
        };
        reader.readAsDataURL(file);
      });

    input.value = '';
  }

  private compressAvatarToJpeg(file: File): Promise<{ blob: Blob; dataUrl: string }> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('read_failed'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('img_failed'));
        img.onload = () => {
          const maxSize = 512;
          let w = img.width;
          let h = img.height;
          if (w > h && w > maxSize) {
            h = Math.round((h * maxSize) / w);
            w = maxSize;
          } else if (h >= w && h > maxSize) {
            w = Math.round((w * maxSize) / h);
            h = maxSize;
          }
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, w);
          canvas.height = Math.max(1, h);
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('ctx_failed'));
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
          canvas.toBlob(
            (blob) => {
              if (blob) resolve({ blob, dataUrl });
              else reject(new Error('blob_failed'));
            },
            'image/jpeg',
            0.88
          );
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  }

  save() {
    this.error.set('');
    const cleanName = this.name.trim();
    const cleanEmail = this.email.trim().toLowerCase();

    if (cleanName.length < 2) {
      this.error.set('Ingresa tu nombre completo (mínimo 2 caracteres).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      this.error.set('Ingresa un correo electrónico válido.');
      return;
    }

    this.saving.set(true);

    let payload: FormData | {
      name: string;
      email: string;
      phone: string;
      address: string;
      city: string;
      bio: string;
      remove_avatar?: boolean;
    };

    if (this.selectedAvatarFile) {
      const fd = new FormData();
      fd.append('name', cleanName);
      fd.append('email', cleanEmail);
      fd.append('phone', this.phone.trim());
      fd.append('address', this.address.trim());
      fd.append('city', this.city.trim() || this.state.city() || 'Ciudad de México');
      fd.append('bio', this.bio.trim());
      fd.append('avatar', this.selectedAvatarFile);
      payload = fd;
    } else {
      payload = {
        name: cleanName,
        email: cleanEmail,
        phone: this.phone.trim(),
        address: this.address.trim(),
        city: this.city.trim() || this.state.city() || 'Ciudad de México',
        bio: this.bio.trim(),
        remove_avatar: this.removeAvatarRequested(),
      };
    }

    this.auth.updateProfile(payload).subscribe({
      next: () => {
        this.saving.set(false);
        this.close();
        this.state.showToast('Tus datos generales se guardaron correctamente.', 'success');
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err.error?.error || 'No se pudieron guardar tus datos.');
      },
    });
  }
}
