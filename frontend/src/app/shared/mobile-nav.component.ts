import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { MarketplaceStateService } from '../core/marketplace-state.service';
import { ApiService } from '../core/api.service';
import { PwaInstallService } from '../core/pwa-install.service';
import { PushNotificationsService } from '../core/push-notifications.service';
import { NotificationItem } from '../core/models';

@Component({
  selector: 'app-mobile-nav',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive],
  template: `
    <!-- Barra inferior nativa para móviles (Android & iOS con soporte safe-area) -->
    <nav class="mobile-tabbar" [class.guest-mode]="!auth.isLoggedIn()" aria-label="Navegación móvil">
      <a
        routerLink="/"
        routerLinkActive="active"
        [routerLinkActiveOptions]="{ exact: true }"
        class="tab-btn"
        (click)="onExplore()"
      >
        <span class="ms-icon">explore</span>
        <span>Explorar</span>
      </a>

      @if (auth.isLoggedIn()) {
        <button type="button" class="tab-btn" [class.active]="isRoute('/inbox')" (click)="goAuthed('/inbox')">
          <span class="tab-ico-wrap">
            <span class="ms-icon">mail</span>
            @if (state.unreadMessagesCount() > 0) {
              <span class="tab-badge">{{ state.unreadMessagesCount() > 99 ? '99+' : state.unreadMessagesCount() }}</span>
            }
          </span>
          <span>Chats</span>
        </button>

        <button type="button" class="tab-btn tab-create" (click)="goAuthed('/create')">
          <span class="create-pill">
            <span class="ms-icon">add</span>
          </span>
          <span>Publicar</span>
        </button>

        <button
          type="button"
          class="tab-btn"
          [class.active]="activeSheet() === 'profile' || activeSheet() === 'notifications'"
          (click)="toggleSheet('profile')"
        >
          <span class="tab-ico-wrap">
            <img
              class="tab-avatar"
              [src]="auth.user()?.avatar_url || 'https://ui-avatars.com/api/?name=U'"
              [alt]="auth.user()?.name || 'Perfil'"
            />
            @if (state.unreadNotificationsCount() > 0) {
              <span class="tab-badge">{{ state.unreadNotificationsCount() > 99 ? '99+' : state.unreadNotificationsCount() }}</span>
            }
          </span>
          <span>Perfil</span>
        </button>

        <button
          type="button"
          class="tab-btn"
          [class.active]="activeSheet() === 'menu'"
          (click)="toggleSheet('menu')"
        >
          <span class="ms-icon">menu</span>
          <span>Menú</span>
        </button>
      } @else {
        <button type="button" class="tab-btn tab-create" (click)="openAuth()">
          <span class="create-pill">
            <span class="ms-icon">login</span>
          </span>
          <span>Entrar</span>
        </button>
      }
    </nav>

    <!-- Hoja deslizable inferior: Menú -->
    @if (auth.isLoggedIn() && activeSheet() === 'menu') {
      <div class="sheet-backdrop" (click)="closeSheet()">
        <div class="mobile-sheet" (click)="$event.stopPropagation()">
          <div class="sheet-handle"></div>

          <div class="sheet-section-title">Tu actividad</div>
          <div class="sheet-list mb-12">
            <button type="button" class="sheet-row row-between" (click)="navTo('/saved')">
              <span class="sheet-row-left">
                <span class="ms-icon">bookmarks</span>
                <span>Guardados</span>
              </span>
              <span class="ms-icon row-chevron">chevron_right</span>
            </button>
          </div>

          <div class="sheet-section-title">Mis publicaciones y ventas</div>
          <div class="sheet-grid">
            <button type="button" class="sg-tile" (click)="navTo('/seller/listings')">
              <span class="ms-icon">grid_view</span>
              <span>Tus publicaciones</span>
            </button>
            <button type="button" class="sg-tile" (click)="navTo('/seller/insights')">
              <span class="ms-icon">analytics</span>
              <span>Estadísticas</span>
            </button>
            <button type="button" class="sg-tile" (click)="navTo('/seller/boosts')">
              <span class="ms-icon">trending_up</span>
              <span>Impulsadas</span>
            </button>
            <button type="button" class="sg-tile" (click)="navTo('/seller/finances')">
              <span class="ms-icon">account_balance_wallet</span>
              <span>Finanzas</span>
            </button>
          </div>

          @if (auth.user()?.role === 'super_admin') {
            <button type="button" class="sheet-row admin-row" (click)="navTo('/admin')">
              <span class="ms-icon">admin_panel_settings</span>
              <span>Panel Super Admin (Mercado)</span>
            </button>
          }

          <div class="sheet-section-title">Apariencia y App</div>
          <div class="sheet-list">
            @if (pwa.showInstallButton()) {
              <button type="button" class="sheet-row row-between" (click)="installApp()">
                <span class="sheet-row-left">
                  <span class="ms-icon">install_mobile</span>
                  <span>Instalar App en tu celular</span>
                </span>
                <span class="theme-pill">Gratis</span>
              </button>
            }
            <button type="button" class="sheet-row row-between" (click)="state.toggleDarkMode()">
              <span class="sheet-row-left">
                <span class="ms-icon">{{ state.darkMode() ? 'light_mode' : 'dark_mode' }}</span>
                <span>{{ state.darkMode() ? 'Modo claro' : 'Modo oscuro' }}</span>
              </span>
              <span class="theme-pill">{{ state.darkMode() ? 'Oscuro' : 'Claro' }}</span>
            </button>
          </div>
        </div>
      </div>
    }

    <!-- Hoja deslizable inferior: Perfil -->
    @if (auth.isLoggedIn() && activeSheet() === 'profile') {
      <div class="sheet-backdrop" (click)="closeSheet()">
        <div class="mobile-sheet" (click)="$event.stopPropagation()">
          <div class="sheet-handle"></div>

          <button type="button" class="profile-user-card" (click)="openEditProfile()">
            <div class="puc-top">
              <div class="puc-avatar-wrap">
                <img [src]="auth.user()?.avatar_url || 'https://ui-avatars.com/api/?name=PS&length=2'" alt="" />
                <span class="puc-cam-dot"><span class="ms-icon">photo_camera</span></span>
              </div>
              <div class="puc-info">
                <div class="puc-name">{{ auth.user()?.name }}</div>
                <div class="puc-email">{{ auth.user()?.email }}</div>
                <div class="puc-ratings">
                  <span class="puc-rating-pill" title="Tu calificación como vendedor">
                    <span class="ms-icon">star</span>
                    Vendedor {{ (auth.user()?.seller_rating ?? auth.user()?.avg_rating ?? 5) | number:'1.1-1' }}
                    ({{ auth.user()?.seller_reviews_count ?? 0 }})
                  </span>
                  <span class="puc-rating-pill buyer" title="Tu calificación como comprador">
                    <span class="ms-icon">star</span>
                    Comprador {{ (auth.user()?.buyer_rating ?? 5) | number:'1.1-1' }}
                    ({{ auth.user()?.buyer_reviews_count ?? 0 }})
                  </span>
                </div>
              </div>
              <span class="puc-edit-ico" title="Cambiar foto o datos generales">
                <span class="ms-icon">edit</span>
              </span>
            </div>
            <div class="puc-meta">
              <div class="puc-meta-row" [class.empty]="!auth.user()?.phone">
                <span class="ms-icon">call</span>
                <span>{{ auth.user()?.phone || 'Agregar celular' }}</span>
              </div>
              <div class="puc-meta-row" [class.empty]="!auth.user()?.address">
                <span class="ms-icon">home_pin</span>
                <span>{{ auth.user()?.address || (auth.user()?.city ? auth.user()?.city + ' · Agregar dirección' : 'Agregar dirección') }}</span>
              </div>
            </div>
            <div class="puc-edit-cta">
              <span class="ms-icon">add_a_photo</span>
              <span>Cambiar foto de perfil o editar datos</span>
            </div>
          </button>

          <div class="profile-wallet">
            <span>Balance:</span>
            <strong>\${{ auth.user()?.wallet_balance | number:'1.0-2' }} MXN</strong>
          </div>

          <div class="sheet-list">
            <button type="button" class="sheet-row row-between" (click)="openNotifications()">
              <span class="sheet-row-left">
                <span class="ms-icon">{{ state.unreadNotificationsCount() > 0 ? 'notifications_active' : 'notifications' }}</span>
                <span>Notificaciones</span>
              </span>
              @if (state.unreadNotificationsCount() > 0) {
                <span class="notif-pill">{{ state.unreadNotificationsCount() > 99 ? '99+' : state.unreadNotificationsCount() }}</span>
              } @else {
                <span class="ms-icon row-chevron">chevron_right</span>
              }
            </button>

            @if (push.supported() || push.needsIosHomeScreen()) {
              <button
                type="button"
                class="sheet-row row-between"
                [disabled]="push.busy()"
                (click)="togglePush()"
              >
                <span class="sheet-row-left">
                  <span class="ms-icon" aria-hidden="true">{{ push.subscribed() ? 'notifications_on' : 'notification_add' }}</span>
                  <span>Notificaciones Push en celular</span>
                </span>
                <span class="theme-pill" [class.push-on]="push.subscribed()">
                  {{ push.busy() ? '...' : (push.subscribed() ? 'Activas ✓' : 'Activar') }}
                </span>
              </button>
              @if (push.subscribed()) {
                <button type="button" class="sheet-row row-between" (click)="testPush()">
                  <span class="sheet-row-left">
                    <span class="ms-icon" aria-hidden="true">send_to_mobile</span>
                    <span>Enviar notificación de prueba</span>
                  </span>
                  <span class="ms-icon row-chevron" aria-hidden="true">chevron_right</span>
                </button>
              }
            }

            <button type="button" class="sheet-row" (click)="openLegal()">
              <span class="ms-icon">gavel</span>
              <span>Aviso legal, privacidad y políticas</span>
            </button>

            <hr class="sheet-divider" />

            <button type="button" class="sheet-row" (click)="logout()">
              <span class="ms-icon">logout</span>
              <span>Cerrar sesión</span>
            </button>

            @if (auth.user()?.role !== 'super_admin') {
              <button type="button" class="sheet-row danger-row" (click)="openDeleteAccount()">
                <span class="ms-icon">delete_forever</span>
                <span>Eliminar mi cuenta</span>
              </button>
            }
          </div>
        </div>
      </div>
    }

    <!-- Hoja deslizable inferior: Notificaciones (dentro de Perfil) -->
    @if (auth.isLoggedIn() && activeSheet() === 'notifications') {
      <div class="sheet-backdrop" (click)="closeSheet()">
        <div class="mobile-sheet" (click)="$event.stopPropagation()">
          <div class="sheet-handle"></div>

          <div class="ns-head">
            <div class="ns-title-row">
              <button type="button" class="ns-back-btn" (click)="activeSheet.set('profile')" title="Volver al perfil">
                <span class="ms-icon">arrow_back</span>
              </button>
              <strong>Notificaciones</strong>
            </div>
            @if (state.notifications().length > 0) {
              <button type="button" class="ns-clear-btn" (click)="clearAllNotifications()">
                <span class="ms-icon">delete_sweep</span>
                <span>Limpiar</span>
              </button>
            }
          </div>

          <div class="ns-body">
            @if (state.notifications().length === 0) {
              <div class="ns-empty">
                <span class="ms-icon">notifications_off</span>
                <div class="ns-empty-title">Todo está al día</div>
                <p>Cuando recibas mensajes, ofertas o actualizaciones aparecerán aquí al instante.</p>
              </div>
            } @else {
              @for (n of state.notifications(); track n.id) {
                <div class="ns-card" (click)="openNotif(n)">
                  <div class="ns-ico" [ngClass]="'type-' + n.type">
                    <span class="ms-icon">{{ notifIcon(n.type) }}</span>
                  </div>
                  <div class="ns-content">
                    <div class="ns-top">
                      <span class="ns-title">{{ n.title }}</span>
                      <span class="ns-time">{{ formatRelativeTime(n.created_at) }}</span>
                    </div>
                    <div class="ns-desc">{{ n.body }}</div>
                  </div>
                  <button
                    type="button"
                    class="ns-dismiss"
                    title="Eliminar notificación"
                    (click)="dismissNotification($event, n.id)"
                  >
                    <span class="ms-icon">close</span>
                  </button>
                </div>
              }
            }
          </div>
        </div>
      </div>
    }

    <!-- Confirmación de eliminación de cuenta -->
    @if (confirmDeleteOpen()) {
      <div class="fb-modal-backdrop" (click)="confirmDeleteOpen.set(false)">
        <div class="fb-modal del-modal" (click)="$event.stopPropagation()">
          <h3>¿Eliminar tu cuenta permanentemente?</h3>
          <p>
            Esta acción borrará tu perfil, cerrará tus publicaciones activas y eliminará tus datos personales de forma irreversible.
          </p>
          <div class="del-foot">
            <button type="button" class="fb-btn fb-btn-secondary" (click)="confirmDeleteOpen.set(false)">Cancelar</button>
            <button type="button" class="fb-btn fb-btn-danger" [disabled]="deleting()" (click)="confirmDeleteAccount()">
              {{ deleting() ? 'Eliminando...' : 'Sí, eliminar mi cuenta' }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    .mobile-tabbar {
      display: none;
    }
    @media (max-width: 1024px) {
      .mobile-tabbar {
        display: grid;
        grid-template-columns: repeat(5, 1fr);
        align-items: center;
        position: fixed;
        left: 0;
        right: 0;
        bottom: 0;
        z-index: 1050;
        background: var(--fb-surface);
        border-top: 1px solid var(--fb-border);
        padding: 6px 4px calc(6px + env(safe-area-inset-bottom, 0px));
        box-shadow: 0 -4px 18px rgba(15, 23, 42, 0.08);
        &.guest-mode {
          grid-template-columns: repeat(2, 1fr);
        }
      }
      .tab-btn {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 2px;
        border: none;
        background: transparent;
        color: var(--fb-text-secondary);
        font-size: 10.5px;
        font-weight: 600;
        padding: 4px 2px;
        cursor: pointer;
        text-decoration: none;
        min-height: 46px;
        .ms-icon { font-size: 22px; }
        &.active {
          color: var(--fb-blue);
          font-weight: 700;
          .tab-avatar { border-color: var(--fb-blue); }
        }
      }
      .tab-avatar {
        width: 24px; height: 24px; border-radius: 7px; object-fit: cover;
        border: 1.5px solid var(--fb-border); display: block;
      }
      .tab-ico-wrap { position: relative; display: inline-flex; }
      .tab-badge {
        position: absolute; top: -4px; right: -8px;
        min-width: 16px; height: 16px; padding: 0 4px; border-radius: 999px;
        background: var(--fb-red); color: #fff; font-size: 10px; font-weight: 700;
        display: flex; align-items: center; justify-content: center;
      }
      .tab-create {
        .create-pill {
          width: 36px; height: 28px; border-radius: 9px;
          background: linear-gradient(135deg, #0d9488, #0f766e);
          color: #fff; display: flex; align-items: center; justify-content: center;
          box-shadow: 0 3px 10px rgba(13, 148, 136, 0.35);
          .ms-icon { font-size: 20px; color: #fff; }
        }
        > span:last-child { color: var(--fb-blue); font-weight: 700; }
      }
    }

    .sheet-backdrop {
      position: fixed; inset: 0; background: rgba(15, 23, 42, 0.55);
      backdrop-filter: blur(2px); z-index: 1600;
      display: flex; align-items: flex-end; justify-content: center;
    }
    .mobile-sheet {
      width: 100%; max-width: 540px; max-height: 85vh; overflow-y: auto;
      background: var(--fb-surface); color: var(--fb-text);
      border-radius: 20px 20px 0 0;
      padding: 10px 16px calc(22px + env(safe-area-inset-bottom, 0px));
      box-shadow: 0 -10px 30px rgba(15, 23, 42, 0.25);
      animation: sheetUp 0.18s ease-out;
    }
    @keyframes sheetUp {
      from { transform: translateY(30px); opacity: 0.6; }
      to { transform: translateY(0); opacity: 1; }
    }
    .sheet-handle {
      width: 40px; height: 4px; border-radius: 999px;
      background: var(--fb-divider); margin: 0 auto 14px;
    }
    .mb-12 { margin-bottom: 12px; }
    .sheet-section-title {
      font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px;
      color: var(--fb-text-muted); margin: 4px 2px 8px;
    }
    .sheet-grid {
      display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 14px;
    }
    .sg-tile {
      display: flex; align-items: center; gap: 9px; padding: 12px;
      border-radius: 12px; border: 1px solid var(--fb-border);
      background: var(--fb-surface); color: var(--fb-text);
      font-size: 13px; font-weight: 700; cursor: pointer; text-align: left;
      .ms-icon { color: var(--fb-blue); font-size: 20px; }
      &:active { background: var(--fb-blue-soft); }
    }
    .sheet-list { display: flex; flex-direction: column; gap: 6px; }
    .sheet-row {
      width: 100%; display: flex; align-items: center; gap: 11px;
      padding: 12px; border-radius: 12px; border: 1px solid var(--fb-border);
      background: var(--fb-surface); color: var(--fb-text);
      font-size: 14px; font-weight: 600; cursor: pointer; text-align: left;
      .ms-icon { color: var(--fb-blue); font-size: 20px; }
      &:active { background: var(--fb-surface-hover); }
      &.row-between { justify-content: space-between; }
      &.danger-row {
        color: var(--fb-red);
        .ms-icon { color: var(--fb-red); }
      }
      &.admin-row {
        background: var(--fb-purple-soft); border-color: transparent;
        color: var(--fb-purple); margin-bottom: 12px;
        .ms-icon { color: var(--fb-purple); }
      }
    }
    .sheet-row-left { display: inline-flex; align-items: center; gap: 10px; }
    .row-chevron { color: var(--fb-text-muted) !important; font-size: 19px !important; }
    .sheet-divider { border: none; border-top: 1px solid var(--fb-border); margin: 4px 0; }
    .theme-pill {
      font-size: 11.5px; font-weight: 700; color: var(--fb-blue);
      background: var(--fb-blue-soft); padding: 3px 10px; border-radius: 999px;
      &.push-on { background: var(--fb-green-soft); color: var(--fb-green); }
    }
    .notif-pill {
      min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px;
      background: var(--fb-red); color: #fff; font-size: 11px; font-weight: 700;
      display: inline-flex; align-items: center; justify-content: center;
    }

    /* Tarjeta editable de datos generales en hoja de Perfil */
    .profile-user-card {
      width: 100%; text-align: left; cursor: pointer;
      display: flex; flex-direction: column; gap: 8px;
      padding: 12px; margin-bottom: 10px; border-radius: 14px;
      background: var(--fb-bg); border: 1px solid var(--fb-border);
      color: var(--fb-text);
      &:active { border-color: var(--fb-blue); }
    }
    .puc-top {
      display: flex; align-items: center; gap: 10px;
      .puc-avatar-wrap {
        position: relative; flex-shrink: 0;
        img { width: 50px; height: 50px; border-radius: 13px; object-fit: cover; display: block; }
      }
      .puc-cam-dot {
        position: absolute; right: -3px; bottom: -3px;
        width: 20px; height: 20px; border-radius: 50%;
        background: var(--fb-blue); color: #fff; border: 2px solid var(--fb-bg);
        display: flex; align-items: center; justify-content: center;
        .ms-icon { font-size: 11px; }
      }
      .puc-info { flex: 1; min-width: 0; }
      .puc-name {
        font-weight: 800; font-size: 15px; color: var(--fb-text);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .puc-email {
        font-size: 12px; color: var(--fb-text-secondary);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .puc-ratings {
        display: flex; flex-wrap: wrap; gap: 5px; margin-top: 5px;
      }
      .puc-rating-pill {
        display: inline-flex; align-items: center; gap: 3px;
        padding: 2px 7px; border-radius: 999px; font-size: 10.5px; font-weight: 700;
        background: rgba(245, 158, 11, 0.14); color: #d97706;
        .ms-icon { font-size: 12px; font-variation-settings: 'FILL' 1; }
        &.buyer { background: var(--fb-blue-soft); color: var(--fb-blue); }
      }
    }
    .puc-edit-ico {
      width: 32px; height: 32px; border-radius: 9px; flex-shrink: 0;
      background: var(--fb-blue-soft); color: var(--fb-blue);
      display: inline-flex; align-items: center; justify-content: center;
      .ms-icon { font-size: 17px; }
    }
    .puc-meta {
      display: flex; flex-direction: column; gap: 4px;
      padding-top: 7px; border-top: 1px dashed var(--fb-border);
    }
    .puc-meta-row {
      display: flex; align-items: center; gap: 6px;
      font-size: 12.5px; color: var(--fb-text-secondary);
      .ms-icon { font-size: 15px; color: var(--fb-blue); flex-shrink: 0; }
      span:last-child { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      &.empty {
        color: var(--fb-text-muted); font-style: italic;
        .ms-icon { color: var(--fb-text-muted); }
      }
    }
    .puc-edit-cta {
      display: inline-flex; align-items: center; gap: 5px;
      font-size: 12.5px; font-weight: 700; color: var(--fb-blue);
      .ms-icon { font-size: 16px; }
    }
    .profile-wallet {
      display: flex; justify-content: space-between; align-items: center;
      background: var(--fb-blue-soft); color: var(--fb-blue);
      padding: 10px 14px; border-radius: 10px; font-size: 13.5px; margin-bottom: 10px;
    }

    /* Hoja de notificaciones */
    .ns-head {
      display: flex; justify-content: space-between; align-items: center; gap: 10px;
      padding-bottom: 12px; margin-bottom: 10px; border-bottom: 1px solid var(--fb-border);
    }
    .ns-title-row {
      display: flex; align-items: center; gap: 8px;
      strong { font-size: 16px; font-weight: 800; }
    }
    .ns-back-btn {
      width: 32px; height: 32px; border-radius: 9px; border: none;
      background: var(--fb-surface-alt); color: var(--fb-text);
      display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
      .ms-icon { font-size: 19px; }
    }
    .ns-clear-btn {
      display: inline-flex; align-items: center; gap: 4px;
      padding: 6px 10px; border-radius: 8px; border: 1px solid var(--fb-border);
      background: transparent; color: var(--fb-text-secondary);
      font-size: 12px; font-weight: 600; cursor: pointer;
      .ms-icon { font-size: 16px; }
    }
    .ns-body { display: flex; flex-direction: column; gap: 6px; max-height: 60vh; overflow-y: auto; }
    .ns-empty {
      padding: 28px 16px; text-align: center;
      .ms-icon { font-size: 32px; color: var(--fb-text-muted); margin-bottom: 8px; }
      .ns-empty-title { font-size: 14.5px; font-weight: 700; margin-bottom: 4px; }
      p { margin: 0; font-size: 12.5px; color: var(--fb-text-secondary); }
    }
    .ns-card {
      display: flex; align-items: flex-start; gap: 10px;
      padding: 10px; border-radius: 12px; background: var(--fb-bg);
      border: 1px solid var(--fb-border); cursor: pointer;
    }
    .ns-ico {
      width: 36px; height: 36px; border-radius: 10px; flex-shrink: 0;
      display: flex; align-items: center; justify-content: center;
      background: var(--fb-blue-soft); color: var(--fb-blue);
      .ms-icon { font-size: 19px; }
      &.type-boost_active { background: var(--fb-purple-soft); color: var(--fb-purple); }
      &.type-offer { background: var(--fb-amber-soft); color: var(--fb-amber); }
      &.type-review { background: var(--fb-green-soft); color: var(--fb-green); }
      &.type-system { background: var(--fb-surface-alt); color: var(--fb-text-secondary); }
    }
    .ns-content { flex: 1; min-width: 0; }
    .ns-top { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 2px; }
    .ns-title { font-size: 13px; font-weight: 700; }
    .ns-time { font-size: 11px; color: var(--fb-text-muted); white-space: nowrap; }
    .ns-desc { font-size: 12px; color: var(--fb-text-secondary); line-height: 1.4; }
    .ns-dismiss {
      width: 26px; height: 26px; border-radius: 7px; border: none;
      background: transparent; color: var(--fb-text-muted);
      display: flex; align-items: center; justify-content: center; cursor: pointer;
      .ms-icon { font-size: 16px; }
    }
    .del-modal {
      max-width: 420px; padding: 20px;
      h3 { margin: 0 0 8px; font-size: 17px; }
      p { margin: 0 0 16px; font-size: 13.5px; color: var(--fb-text-secondary); line-height: 1.45; }
      .del-foot { display: flex; justify-content: flex-end; gap: 8px; }
    }
  `]
})
export class MobileNavComponent {
  activeSheet = signal<'menu' | 'profile' | 'notifications' | null>(null);
  confirmDeleteOpen = signal(false);
  deleting = signal(false);

  constructor(
    public auth: AuthService,
    public state: MarketplaceStateService,
    public pwa: PwaInstallService,
    public push: PushNotificationsService,
    private api: ApiService,
    private router: Router
  ) {}

  installApp() {
    this.closeSheet();
    this.pwa.triggerInstall();
  }

  async togglePush() {
    if (this.push.needsIosHomeScreen()) {
      this.closeSheet();
      this.pwa.triggerInstall();
      this.state.showToast('En iPhone primero agrega PublicStore a inicio y luego activa las notificaciones.', 'info');
      return;
    }
    if (this.push.subscribed()) {
      await this.push.disablePush();
      this.state.showToast('Notificaciones Push desactivadas en este dispositivo.', 'info');
    } else {
      const res = await this.push.enablePush();
      this.state.showToast(res.message, res.ok ? 'success' : 'info');
    }
  }

  async testPush() {
    const ok = await this.push.sendTestPush();
    this.state.showToast(
      ok ? 'Notificación de prueba enviada a tu dispositivo.' : 'No se pudo enviar la prueba. Revisa los permisos.',
      ok ? 'success' : 'error'
    );
  }

  isRoute(path: string): boolean {
    return this.router.url.startsWith(path);
  }

  toggleSheet(sheet: 'menu' | 'profile') {
    if (sheet === 'profile' && (this.activeSheet() === 'profile' || this.activeSheet() === 'notifications')) {
      this.activeSheet.set(null);
      return;
    }
    this.activeSheet.set(this.activeSheet() === sheet ? null : sheet);
  }

  closeSheet() {
    this.activeSheet.set(null);
  }

  onExplore() {
    this.closeSheet();
    this.state.resetFilters();
  }

  goAuthed(path: string) {
    this.closeSheet();
    if (!this.auth.isLoggedIn()) {
      this.auth.openAuthModal('login');
      return;
    }
    this.router.navigateByUrl(path);
  }

  navTo(path: string) {
    this.closeSheet();
    this.router.navigateByUrl(path);
  }

  openAuth() {
    this.closeSheet();
    this.auth.openAuthModal('login');
  }

  openEditProfile() {
    this.closeSheet();
    this.auth.openProfileModal();
  }

  openNotifications() {
    this.activeSheet.set('notifications');
    const hadUnread = this.state.unreadNotificationsCount() > 0;
    this.state.unreadNotificationsCount.set(0);
    this.state.notifications.update((list) => list.map((n) => ({ ...n, is_read: true })));

    this.api.getNotifications().subscribe({
      next: (res) => {
        this.state.notifications.set(res.notifications.map((n) => ({ ...n, is_read: true })));
        this.state.unreadNotificationsCount.set(0);
        if (hadUnread || res.unread_count > 0) {
          this.api.markNotificationsRead().subscribe();
        }
      },
    });
  }

  dismissNotification(event: MouseEvent, id: string) {
    event.stopPropagation();
    this.state.notifications.update((list) => list.filter((n) => n.id !== id));
    this.api.deleteNotification(id).subscribe();
  }

  clearAllNotifications() {
    this.state.notifications.set([]);
    this.state.unreadNotificationsCount.set(0);
    this.api.clearAllNotifications().subscribe();
  }

  openNotif(n: NotificationItem) {
    this.closeSheet();
    this.state.notifications.update((list) => list.filter((item) => item.id !== n.id));
    this.api.deleteNotification(n.id).subscribe();
    if (n.link) this.router.navigateByUrl(n.link);
  }

  notifIcon(type: string): string {
    switch (type) {
      case 'offer': return 'local_offer';
      case 'boost_active': return 'trending_up';
      case 'message': return 'mail';
      case 'review': return 'star';
      default: return 'notifications_active';
    }
  }

  formatRelativeTime(iso: string): string {
    if (!iso) return '';
    const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (diffSec < 60) return 'Ahora';
    const min = Math.floor(diffSec / 60);
    if (min < 60) return `Hace ${min} min`;
    const hrs = Math.floor(min / 60);
    if (hrs < 24) return `Hace ${hrs} h`;
    const days = Math.floor(hrs / 24);
    if (days === 1) return 'Ayer';
    if (days < 7) return `Hace ${days} días`;
    return new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
  }

  openLegal() {
    this.closeSheet();
    this.state.legalModalOpen.set(true);
  }

  logout() {
    this.closeSheet();
    this.push.disablePush();
    this.auth.logout();
    this.state.unreadMessagesCount.set(0);
    this.state.unreadNotificationsCount.set(0);
    this.state.notifications.set([]);
    this.state.showToast('Has cerrado sesión.', 'info');
    this.router.navigateByUrl('/');
  }

  openDeleteAccount() {
    this.closeSheet();
    this.confirmDeleteOpen.set(true);
  }

  confirmDeleteAccount() {
    this.deleting.set(true);
    this.auth.deleteMyAccount().subscribe({
      next: (res) => {
        this.deleting.set(false);
        this.confirmDeleteOpen.set(false);
        this.state.showToast(res.message, 'info');
        this.router.navigateByUrl('/');
      },
      error: (err) => {
        this.deleting.set(false);
        this.state.showToast(err.error?.error || 'No se pudo eliminar la cuenta.', 'error');
      },
    });
  }
}
