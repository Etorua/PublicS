import { Component, ElementRef, HostListener, OnDestroy, signal } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';
import { AuthService } from '../core/auth.service';
import { MarketplaceStateService } from '../core/marketplace-state.service';
import { ApiService } from '../core/api.service';
import { SocketService } from '../core/socket.service';
import { PwaInstallService } from '../core/pwa-install.service';
import { PushNotificationsService } from '../core/push-notifications.service';
import { NotificationItem } from '../core/models';

@Component({
  selector: 'app-topbar',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule],
  template: `
    <header class="topbar" [class.compact-mode]="!isFeedRoute()">
      <!-- Izquierda: Botón Volver en módulos internos + Logo oficial PublicStore -->
      <div class="topbar-left">
        @if (!isFeedRoute()) {
          <button
            type="button"
            class="topbar-back-btn"
            (click)="goBack()"
            aria-label="Volver"
            title="Volver"
          >
            <span class="ms-icon" aria-hidden="true">arrow_back</span>
            <span>Volver</span>
          </button>
        }

        <a routerLink="/" class="brand" (click)="state.resetFilters()" title="Ir a Explorar">
          <img
            src="/brand/publicstore-cerro-emblem.png"
            alt="PublicStore"
            class="brand-cerro-img"
          />
          <div class="brand-text">
            <span class="brand-name">PublicStore</span>
            <span class="brand-sub">STOREPLACE</span>
          </div>
        </a>
      </div>

      <!-- Centro: Barra de búsqueda (solo en Explorar) o título del módulo activo -->
      <div class="topbar-center">
        @if (isFeedRoute()) {
          <div class="global-search">
            <span class="ms-icon search-ico" aria-hidden="true">search</span>
            <input
              type="search"
              aria-label="Buscar artículos, vehículos, propiedades y servicios"
              placeholder="Buscar artículos, vehículos, propiedades en PublicStore..."
              [ngModel]="state.searchQuery()"
              (ngModelChange)="onSearchInput($event)"
              (keydown.enter)="goHome()"
            />
            @if (state.searchQuery()) {
              <button type="button" class="clear-btn" aria-label="Limpiar búsqueda" (click)="state.searchQuery.set('')">
                <span class="ms-icon" aria-hidden="true">close</span>
              </button>
            }
            <button
              type="button"
              class="search-filter-btn"
              [class.has-active]="state.activeFiltersCount() > 0"
              (click)="openFilters()"
              title="Filtros y categorías"
              aria-label="Filtros y categorías"
            >
              <span class="ms-icon" aria-hidden="true">tune</span>
              @if (state.activeFiltersCount() > 0) {
                <span class="sf-badge">{{ state.activeFiltersCount() }}</span>
              }
            </button>
          </div>
        } @else {
          <div class="topbar-module-pill">
            <span class="ms-icon" aria-hidden="true">{{ currentModule().icon }}</span>
            <span>{{ currentModule().label }}</span>
          </div>
        }
      </div>

      <!-- Derecha: Compartir + Instalar App + Ubicación móvil + Perfil -->
      <div class="topbar-right">
        <button
          type="button"
          class="share-app-btn"
          [class.hide-narrow-mobile]="pwa.showInstallButton()"
          (click)="state.shareApp()"
          title="Compartir PublicStore con amigos"
          aria-label="Compartir PublicStore"
        >
          <span class="ms-icon" aria-hidden="true">share</span>
          <span class="sa-full">Compartir</span>
        </button>

        @if (pwa.showInstallButton()) {
          <button
            type="button"
            class="install-app-btn"
            (click)="pwa.triggerInstall()"
            title="Instalar PublicStore en tu celular o PC"
          >
            <span class="ms-icon" aria-hidden="true">install_mobile</span>
            <span class="ia-full">Instalar App</span>
            <span class="ia-short">App</span>
          </button>
        }

        <button
          type="button"
          class="loc-mobile-btn"
          (click)="state.locationModalOpen.set(true)"
          title="Cambiar ubicación"
          [attr.aria-label]="'Cambiar ubicación actual: ' + (state.city() || 'Ubicación')"
        >
          <span class="ms-icon" aria-hidden="true">location_on</span>
          <span class="loc-city-lbl">{{ state.city() || 'Ubicación' }}</span>
        </button>

        @if (auth.isLoggedIn()) {
          <div class="dropdown-wrap hide-sm">
            <button class="avatar-btn" (click)="toggleProfile($event)" title="Mi perfil">
              <img [src]="auth.user()?.avatar_url || 'https://ui-avatars.com/api/?name=U'" [alt]="auth.user()?.name" />
            </button>
            @if (state.unreadNotificationsCount() > 0) {
              <span class="badge-dot notif-badge avatar-badge">
                {{ state.unreadNotificationsCount() > 99 ? '99+' : state.unreadNotificationsCount() }}
              </span>
            }

            @if (profileOpen()) {
              <div class="dropdown-panel fb-card profile-menu" (click)="$event.stopPropagation()">
                <button type="button" class="pm-user-card" (click)="openEditProfile($event)">
                  <div class="pm-user-top">
                    <img [src]="auth.user()?.avatar_url || 'https://ui-avatars.com/api/?name=U'" alt="" />
                    <div class="pm-user-info">
                      <div class="pm-name">{{ auth.user()?.name }}</div>
                      <div class="pm-email">{{ auth.user()?.email }}</div>
                      <div class="pm-ratings">
                        <span class="pm-r-pill">
                          <span class="ms-icon">star</span>
                          Vendedor {{ (auth.user()?.seller_rating ?? auth.user()?.avg_rating ?? 5) | number:'1.1-1' }}
                        </span>
                        <span class="pm-r-pill buyer">
                          <span class="ms-icon">star</span>
                          Comprador {{ (auth.user()?.buyer_rating ?? 5) | number:'1.1-1' }}
                        </span>
                      </div>
                    </div>
                    <span class="pm-edit-ico" title="Editar datos generales">
                      <span class="ms-icon">edit</span>
                    </span>
                  </div>
                  <div class="pm-user-meta">
                    <div class="pm-meta-row" [class.empty]="!auth.user()?.phone">
                      <span class="ms-icon">call</span>
                      <span>{{ auth.user()?.phone || 'Agregar celular' }}</span>
                    </div>
                    <div class="pm-meta-row" [class.empty]="!auth.user()?.address">
                      <span class="ms-icon">home_pin</span>
                      <span>{{ auth.user()?.address || (auth.user()?.city ? auth.user()?.city + ' · Agregar dirección' : 'Agregar dirección') }}</span>
                    </div>
                  </div>
                  <div class="pm-edit-cta">
                    <span class="ms-icon">manage_accounts</span>
                    <span>Editar datos generales</span>
                  </div>
                </button>
                @if (state.boostsEnabled || (auth.user()?.wallet_balance || 0) > 0) {
                  <div class="pm-wallet">
                    <span>Balance:</span>
                    <strong>\${{ auth.user()?.wallet_balance | number:'1.0-2' }} MXN</strong>
                  </div>
                }

                <button type="button" class="pm-item pm-between" (click)="openNotificationsFromProfile($event)">
                  <span class="pm-left">
                    <span class="ms-icon">{{ state.unreadNotificationsCount() > 0 ? 'notifications_active' : 'notifications' }}</span>
                    <span>Notificaciones</span>
                  </span>
                  @if (state.unreadNotificationsCount() > 0) {
                    <span class="pm-pill">{{ state.unreadNotificationsCount() > 99 ? '99+' : state.unreadNotificationsCount() }}</span>
                  }
                </button>

                <button type="button" class="pm-item" (click)="openShareApp($event)">
                  <span class="ms-icon" aria-hidden="true">share</span> Compartir PublicStore
                </button>

                <button type="button" class="pm-item" (click)="openSettings($event)">
                  <span class="ms-icon" aria-hidden="true">settings</span> Configuración
                </button>

                <hr />

                <button type="button" class="pm-item" (click)="logout()">
                  <span class="ms-icon">logout</span> Cerrar sesión
                </button>
              </div>
            }

            @if (notifOpen()) {
              <div class="dropdown-panel notif-panel fb-card" (click)="$event.stopPropagation()">
                <div class="np-head">
                  <div class="np-title-row">
                    <button type="button" class="np-back-btn" (click)="backToProfile($event)" title="Volver al perfil">
                      <span class="ms-icon">arrow_back</span>
                    </button>
                    <strong>Notificaciones</strong>
                  </div>
                  @if (state.notifications().length > 0) {
                    <button type="button" class="clear-all-btn" (click)="clearAllNotifications()">
                      <span class="ms-icon">delete_sweep</span>
                      <span>Limpiar</span>
                    </button>
                  }
                </div>

                <div class="np-body">
                  @if (state.notifications().length === 0) {
                    <div class="np-empty">
                      <div class="np-empty-ico">
                        <span class="ms-icon">notifications_off</span>
                      </div>
                      <div class="np-empty-title">Todo está al día</div>
                      <p>Cuando recibas mensajes, ofertas o actualizaciones aparecerán aquí al instante.</p>
                    </div>
                  } @else {
                    @for (n of state.notifications(); track n.id) {
                      <div
                        class="notif-card"
                        [class.just-arrived]="recentlyArrivedIds().has(n.id)"
                        (click)="openNotif(n)"
                      >
                        <div class="notif-ico" [ngClass]="'type-' + n.type">
                          <span class="ms-icon">{{ notifIcon(n.type) }}</span>
                        </div>
                        <div class="notif-body">
                          <div class="notif-top">
                            <span class="notif-title">{{ n.title }}</span>
                            <span class="notif-time">{{ formatRelativeTime(n.created_at) }}</span>
                          </div>
                          <div class="notif-desc">{{ n.body }}</div>
                          @if (recentlyArrivedIds().has(n.id)) {
                            <span class="new-tag">Nueva</span>
                          }
                        </div>
                        <button
                          type="button"
                          class="notif-dismiss"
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
            }
          </div>
        } @else {
          <button class="fb-btn fb-btn-secondary hide-sm" (click)="auth.openAuthModal('login')">Iniciar sesión</button>
          <button class="fb-btn fb-btn-primary hide-sm" (click)="auth.openAuthModal('register')">Crear cuenta</button>
        }
      </div>
    </header>

    <!-- Confirmación de eliminación de cuenta (exigida por App Store y Google Play) -->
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
    .topbar {
      position: fixed; top: 0; left: 0; right: 0; height: var(--topbar-height);
      background: var(--fb-surface); border-bottom: 1px solid var(--fb-border);
      box-shadow: var(--fb-shadow-sm); z-index: 1000;
      display: grid; grid-template-columns: 1fr minmax(260px, 540px) 1fr; align-items: center;
      padding: 0 18px; gap: 14px;
    }
    .topbar-left { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .topbar-back-btn {
      display: inline-flex; align-items: center; gap: 5px; flex-shrink: 0;
      height: 36px; padding: 0 12px 0 9px; border-radius: 999px;
      border: 1px solid var(--fb-border); background: var(--fb-bg); color: var(--fb-text);
      font-size: 13px; font-weight: 700; cursor: pointer;
      transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
      .ms-icon { font-size: 19px; color: var(--fb-blue); }
      &:hover {
        background: var(--fb-blue-soft); border-color: rgba(15, 118, 110, 0.35); color: var(--fb-blue);
      }
      &:active { transform: scale(0.97); }
    }
    .topbar-module-pill {
      display: inline-flex; align-items: center; gap: 6px; max-width: 100%;
      padding: 6px 14px; border-radius: 999px;
      background: var(--fb-bg); border: 1px solid var(--fb-border);
      color: var(--fb-text); font-size: 13.5px; font-weight: 700;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      .ms-icon { font-size: 17px; color: var(--fb-blue); flex-shrink: 0; }
    }
    .topbar.compact-mode {
      grid-template-columns: 1fr auto 1fr;
    }
    .brand { display: flex; align-items: center; gap: 9px; flex-shrink: 0; }
    .brand-cerro-img {
      height: 44px; width: auto; object-fit: contain; display: block;
      filter: drop-shadow(0 1px 2px rgba(15, 23, 42, 0.08));
    }
    .brand-text {
      display: flex; flex-direction: column; line-height: 1.05;
    }
    .brand-name { font-weight: 800; font-size: 18px; letter-spacing: -0.4px; color: var(--fb-text); }
    .brand-sub {
      font-size: 9px; font-weight: 700; letter-spacing: 2.6px;
      color: var(--fb-blue); margin-top: 2px;
    }
    .topbar-center {
      display: flex; align-items: center; justify-content: center; width: 100%;
    }
    .global-search {
      display: flex; align-items: center; gap: 8px;
      background: var(--fb-bg); border: 1px solid var(--fb-border);
      border-radius: 999px; padding: 0 16px; height: 40px;
      width: 100%; transition: border-color 0.15s ease, box-shadow 0.15s ease;
      &:focus-within {
        border-color: var(--fb-blue);
        box-shadow: 0 0 0 3px rgba(13, 148, 136, 0.14);
        background: var(--fb-surface);
      }
      input {
        border: none; background: transparent; color: var(--fb-text); outline: none;
        width: 100%; font-size: 14px;
      }
      .search-ico { font-size: 20px; color: var(--fb-text-secondary); }
      .clear-btn {
        border: none; background: none; color: var(--fb-text-secondary); cursor: pointer;
        padding: 0; display: flex; .ms-icon { font-size: 17px; }
      }
      .search-filter-btn {
        display: none; position: relative; flex-shrink: 0;
        align-items: center; justify-content: center;
        width: 30px; height: 30px; border-radius: 50%;
        border: none; background: transparent; color: var(--fb-text-secondary);
        cursor: pointer; padding: 0; margin-right: -4px;
        border-left: 1px solid var(--fb-border); border-radius: 0 999px 999px 0;
        padding-left: 6px; width: 34px;
        .ms-icon { font-size: 19px; color: var(--fb-blue); }
        &.has-active .ms-icon { color: var(--fb-blue); }
      }
      .sf-badge {
        position: absolute; top: 0; right: 0;
        min-width: 15px; height: 15px; padding: 0 3px; border-radius: 999px;
        background: var(--fb-blue); color: #fff; font-size: 9.5px; font-weight: 800;
        display: inline-flex; align-items: center; justify-content: center;
      }
    }
    .icon-active {
      background: var(--fb-blue-soft) !important;
      border-color: rgba(13, 148, 136, 0.35) !important;
      color: var(--fb-blue) !important;
    }
    .bell-btn.ringing .ms-icon {
      animation: bellShake 0.65s ease;
      color: var(--fb-blue);
    }
    @keyframes bellShake {
      0%, 100% { transform: rotate(0deg); }
      20% { transform: rotate(16deg); }
      40% { transform: rotate(-14deg); }
      60% { transform: rotate(10deg); }
      80% { transform: rotate(-6deg); }
    }
    .badge-dot {
      position: absolute; top: -4px; right: -4px; min-width: 18px; height: 18px;
      padding: 0 5px; border-radius: 999px; background: var(--fb-red); color: #fff;
      font-size: 10.5px; font-weight: 700; display: flex; align-items: center; justify-content: center;
      box-shadow: 0 0 0 2px var(--fb-surface);
    }
    .notif-badge {
      animation: badgePop 0.25s cubic-bezier(0.34, 1.56, 0.64, 1);
    }
    @keyframes badgePop {
      from { transform: scale(0.4); opacity: 0; }
      to { transform: scale(1); opacity: 1; }
    }
    .topbar-right { display: flex; align-items: center; justify-content: flex-end; gap: 8px; }
    .avatar-btn {
      width: 38px; height: 38px; border-radius: 10px; border: 2px solid var(--fb-border);
      padding: 0; overflow: hidden; cursor: pointer; background: var(--fb-surface-alt);
      transition: border-color 0.15s ease;
      &:hover { border-color: var(--fb-blue); }
      img { width: 100%; height: 100%; object-fit: cover; }
    }
    .dropdown-wrap { position: relative; }
    .dropdown-panel {
      position: absolute; top: 48px; right: 0; width: 340px; padding: 10px;
      z-index: 1100; box-shadow: var(--fb-shadow-lg);
      animation: panelDrop 0.16s ease-out;
    }
    @keyframes panelDrop {
      from { opacity: 0; transform: translateY(-6px) scale(0.98); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }

    /* Bandeja de notificaciones rediseñada */
    .notif-panel {
      width: 400px; max-width: calc(100vw - 24px); padding: 0; overflow: hidden;
      border-radius: 16px; border: 1px solid var(--fb-border);
    }
    .np-head {
      display: flex; justify-content: space-between; align-items: center; gap: 10px;
      padding: 14px 16px; border-bottom: 1px solid var(--fb-border);
      background: var(--fb-surface);
    }
    .np-title-row {
      display: flex; align-items: center; gap: 8px;
      strong { font-size: 16px; font-weight: 800; letter-spacing: -0.2px; }
    }
    .live-chip {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 2px 8px; border-radius: 999px;
      background: var(--fb-blue-soft); color: var(--fb-blue);
      font-size: 11px; font-weight: 700;
    }
    .live-dot {
      width: 6px; height: 6px; border-radius: 50%; background: var(--fb-blue);
      animation: pulseLive 1.8s infinite;
    }
    @keyframes pulseLive {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.35; transform: scale(0.8); }
    }
    .clear-all-btn {
      display: inline-flex; align-items: center; gap: 4px;
      padding: 5px 10px; border-radius: 8px; border: 1px solid var(--fb-border);
      background: transparent; color: var(--fb-text-secondary);
      font-size: 12px; font-weight: 600; cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
      .ms-icon { font-size: 16px; }
      &:hover {
        background: var(--fb-red-soft); color: var(--fb-red); border-color: transparent;
      }
    }
    .np-body {
      max-height: 430px; overflow-y: auto; padding: 8px;
      display: flex; flex-direction: column; gap: 4px;
    }
    .np-empty {
      padding: 36px 24px; text-align: center;
      .np-empty-ico {
        width: 52px; height: 52px; margin: 0 auto 12px; border-radius: 14px;
        background: var(--fb-bg); border: 1px solid var(--fb-border);
        color: var(--fb-text-muted); display: flex; align-items: center; justify-content: center;
        .ms-icon { font-size: 26px; }
      }
      .np-empty-title { font-size: 14.5px; font-weight: 700; margin-bottom: 4px; }
      p { margin: 0; font-size: 12.5px; color: var(--fb-text-secondary); line-height: 1.45; }
    }
    .notif-card {
      display: flex; align-items: flex-start; gap: 12px;
      padding: 11px 12px; border-radius: 12px; cursor: pointer;
      border: 1px solid transparent; position: relative;
      transition: background 0.14s ease, border-color 0.14s ease;
      &:hover {
        background: var(--fb-surface-hover);
        .notif-dismiss { opacity: 1; }
      }
      &.just-arrived {
        background: var(--fb-blue-soft);
        border-color: rgba(13, 148, 136, 0.22);
      }
    }
    .notif-ico {
      width: 38px; height: 38px; border-radius: 10px;
      display: flex; align-items: center; justify-content: center; flex-shrink: 0;
      background: var(--fb-blue-soft); color: var(--fb-blue);
      .ms-icon { font-size: 20px; }
      &.type-boost_active { background: var(--fb-purple-soft); color: var(--fb-purple); }
      &.type-offer { background: var(--fb-amber-soft); color: var(--fb-amber); }
      &.type-message { background: var(--fb-blue-soft); color: var(--fb-blue); }
      &.type-review { background: var(--fb-green-soft); color: var(--fb-green); }
      &.type-system { background: var(--fb-surface-alt); color: var(--fb-text-secondary); }
    }
    .notif-body { flex: 1; min-width: 0; }
    .notif-top {
      display: flex; align-items: baseline; justify-content: space-between; gap: 8px;
      margin-bottom: 2px;
    }
    .notif-title {
      font-size: 13.5px; font-weight: 700; color: var(--fb-text);
      line-height: 1.3;
    }
    .notif-time {
      font-size: 11px; font-weight: 600; color: var(--fb-text-muted);
      white-space: nowrap; flex-shrink: 0;
    }
    .notif-desc {
      font-size: 12.5px; color: var(--fb-text-secondary); line-height: 1.42;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
    }
    .new-tag {
      display: inline-block; margin-top: 5px;
      padding: 1px 7px; border-radius: 999px;
      background: var(--fb-blue); color: #fff;
      font-size: 10.5px; font-weight: 700;
    }
    .notif-dismiss {
      width: 26px; height: 26px; border-radius: 8px; border: none;
      background: transparent; color: var(--fb-text-muted);
      display: flex; align-items: center; justify-content: center;
      cursor: pointer; flex-shrink: 0; opacity: 0.45;
      transition: opacity 0.14s ease, background 0.14s ease, color 0.14s ease;
      .ms-icon { font-size: 16px; }
      &:hover { opacity: 1; background: var(--fb-red-soft); color: var(--fb-red); }
    }

    .avatar-badge { pointer-events: none; }
    .np-back-btn {
      width: 30px; height: 30px; border-radius: 8px; border: none;
      background: var(--fb-surface-alt); color: var(--fb-text);
      display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
      .ms-icon { font-size: 18px; }
    }
    .profile-menu { width: 300px; max-width: calc(100vw - 20px); }
    .pm-user-card {
      width: 100%; text-align: left; cursor: pointer;
      display: flex; flex-direction: column; gap: 8px;
      padding: 10px; margin-bottom: 8px; border-radius: 12px;
      background: var(--fb-bg); border: 1px solid var(--fb-border);
      color: var(--fb-text); transition: border-color 0.15s ease, background 0.15s ease;
      &:hover {
        border-color: rgba(13, 148, 136, 0.4);
        background: var(--fb-surface-hover);
      }
    }
    .pm-user-top {
      display: flex; align-items: center; gap: 10px;
      img { width: 44px; height: 44px; border-radius: 10px; object-fit: cover; flex-shrink: 0; }
      .pm-user-info { flex: 1; min-width: 0; }
      .pm-name {
        font-weight: 700; font-size: 14.5px; color: var(--fb-text);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .pm-email {
        font-size: 12px; color: var(--fb-text-secondary);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .pm-ratings { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
      .pm-r-pill {
        display: inline-flex; align-items: center; gap: 2px;
        padding: 1px 6px; border-radius: 999px; font-size: 10.5px; font-weight: 700;
        background: rgba(245, 158, 11, 0.14); color: #d97706;
        .ms-icon { font-size: 11px; font-variation-settings: 'FILL' 1; }
        &.buyer { background: var(--fb-blue-soft); color: var(--fb-blue); }
      }
    }
    .pm-edit-ico {
      width: 30px; height: 30px; border-radius: 8px; flex-shrink: 0;
      background: var(--fb-blue-soft); color: var(--fb-blue);
      display: inline-flex; align-items: center; justify-content: center;
      .ms-icon { font-size: 16px; }
    }
    .pm-user-meta {
      display: flex; flex-direction: column; gap: 4px;
      padding-top: 6px; border-top: 1px dashed var(--fb-border);
    }
    .pm-meta-row {
      display: flex; align-items: center; gap: 6px;
      font-size: 12px; color: var(--fb-text-secondary);
      .ms-icon { font-size: 15px; color: var(--fb-blue); flex-shrink: 0; }
      span:last-child { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      &.empty {
        color: var(--fb-text-muted); font-style: italic;
        .ms-icon { color: var(--fb-text-muted); }
      }
    }
    .pm-edit-cta {
      display: inline-flex; align-items: center; gap: 5px;
      font-size: 12px; font-weight: 700; color: var(--fb-blue);
      .ms-icon { font-size: 15px; }
    }
    .pm-wallet {
      display: flex; justify-content: space-between; align-items: center;
      background: var(--fb-blue-soft); color: var(--fb-blue);
      padding: 8px 12px; border-radius: 8px; font-size: 13px; margin-bottom: 8px;
    }
    .pm-item {
      width: 100%; display: flex; align-items: center; gap: 10px;
      padding: 9px 10px; border-radius: 8px; border: none; background: transparent;
      color: var(--fb-text); font-size: 14px; font-weight: 500; cursor: pointer; text-align: left;
      &:hover { background: var(--fb-surface-hover); }
      &.danger { color: var(--fb-red); }
      &.pm-between { justify-content: space-between; }
    }
    .pm-left { display: inline-flex; align-items: center; gap: 10px; }
    .pm-pill {
      min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px;
      background: var(--fb-red); color: #fff; font-size: 11px; font-weight: 700;
      display: inline-flex; align-items: center; justify-content: center;
    }
    .pm-theme-tag {
      font-size: 11.5px; font-weight: 700; color: var(--fb-blue);
      background: var(--fb-blue-soft); padding: 2px 8px; border-radius: 999px;
      &.push-on { background: var(--fb-green-soft); color: var(--fb-green); }
    }
    hr { border: none; border-top: 1px solid var(--fb-border); margin: 6px 0; }
    .loc-mobile-btn {
      display: none; align-items: center; gap: 4px;
      height: 36px; padding: 0 10px; border-radius: 999px;
      border: 1px solid var(--fb-border); background: var(--fb-surface);
      color: var(--fb-blue); font-size: 12.5px; font-weight: 700;
      cursor: pointer; white-space: nowrap; flex-shrink: 0; max-width: 148px;
      .ms-icon { font-size: 17px; flex-shrink: 0; }
      .loc-city-lbl { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      &:active { background: var(--fb-blue-soft); }
    }
    @media (max-width: 1024px) {
      .global-search .search-filter-btn { display: inline-flex; }
      .loc-mobile-btn { display: inline-flex; }
      .hide-sm { display: none; }
    }
    @media (max-width: 960px) {
      .topbar { grid-template-columns: auto 1fr auto; }
      .brand-text { display: none; }
    }
    @media (max-width: 768px) {
      .topbar {
        height: var(--topbar-height);
        grid-template-columns: auto 1fr;
        grid-template-rows: 46px 42px;
        padding: 6px 12px 8px;
        gap: 6px 10px;
        align-content: center;
      }
      .topbar-left { grid-column: 1; grid-row: 1; }
      .topbar-right { grid-column: 2; grid-row: 1; gap: 6px; }
      .topbar-center { grid-column: 1 / -1; grid-row: 2; min-width: 0; width: 100%; }
      .brand-cerro-img { height: 34px; }
      .brand-text { display: flex; }
      .brand-name { font-size: 15.5px; }
      .brand-sub { font-size: 8px; letter-spacing: 2px; }
      .global-search { height: 38px; padding: 0 12px; gap: 8px; min-width: 0; width: 100%; }
      .global-search input { font-size: 13.5px; min-width: 0; }
      .avatar-btn { width: 34px; height: 34px; }
      .loc-mobile-btn { height: 32px; padding: 0 9px; font-size: 12px; max-width: 130px; }
      .notif-panel { width: calc(100vw - 20px); right: 0; }

      .topbar.compact-mode {
        height: var(--topbar-height);
        grid-template-columns: auto 1fr auto;
        grid-template-rows: 1fr;
        padding: 0 10px;
        gap: 8px;
      }
      .topbar.compact-mode .topbar-left { grid-column: 1; grid-row: 1; gap: 6px; }
      .topbar.compact-mode .topbar-center { grid-column: 2; grid-row: 1; min-width: 0; justify-content: center; }
      .topbar.compact-mode .topbar-right { grid-column: 3; grid-row: 1; gap: 6px; }
      .topbar.compact-mode .brand-text { display: none; }
      .topbar.compact-mode .brand-cerro-img { height: 32px; }
      .topbar.compact-mode .loc-mobile-btn { display: none; }
      .topbar.compact-mode .topbar-back-btn { height: 34px; padding: 0 10px 0 8px; font-size: 12.5px; }
      .topbar.compact-mode .topbar-module-pill { padding: 5px 11px; font-size: 12.5px; }
    }
    .del-modal {
      max-width: 420px; padding: 20px;
      h3 { margin: 0 0 8px; font-size: 17px; }
      p { margin: 0 0 16px; font-size: 13.5px; color: var(--fb-text-secondary); line-height: 1.45; }
      .del-foot { display: flex; justify-content: flex-end; gap: 8px; }
    }
    .share-app-btn {
      display: inline-flex; align-items: center; gap: 5px;
      height: 36px; padding: 0 11px; border-radius: 999px; cursor: pointer;
      border: 1px solid var(--fb-border);
      background: var(--fb-bg); color: var(--fb-text);
      font-size: 12.5px; font-weight: 700; white-space: nowrap; flex-shrink: 0;
      .ms-icon { font-size: 17px; color: var(--fb-blue); }
      &:hover { background: var(--fb-blue-soft); border-color: rgba(15, 118, 110, 0.35); color: var(--fb-blue); }
    }
    .install-app-btn {
      display: inline-flex; align-items: center; gap: 5px;
      height: 36px; padding: 0 11px; border-radius: 999px; cursor: pointer;
      border: 1px solid rgba(13, 148, 136, 0.38);
      background: var(--fb-blue-soft); color: var(--fb-blue);
      font-size: 12.5px; font-weight: 700; white-space: nowrap; flex-shrink: 0;
      .ms-icon { font-size: 17px; }
      .ia-short { display: none; }
      &:hover { background: var(--fb-blue); color: #fff; }
    }
    @media (max-width: 720px) {
      .share-app-btn {
        height: 32px; width: 32px; padding: 0; justify-content: center;
        .sa-full { display: none; }
      }
      .share-app-btn.hide-narrow-mobile { display: none; }
      .install-app-btn {
        height: 32px; padding: 0 8px; font-size: 11.5px;
        .ia-full { display: none; }
        .ia-short { display: inline; }
      }
    }
  `]
})
export class TopbarComponent implements OnDestroy {
  notifOpen = signal(false);
  profileOpen = signal(false);
  bellRinging = signal(false);
  confirmDeleteOpen = signal(false);
  deleting = signal(false);
  recentlyArrivedIds = signal<Set<string>>(new Set());
  isFeedRoute = signal(true);
  currentModule = signal<{ icon: string; label: string }>({ icon: 'storefront', label: 'PublicStore' });

  private sub = new Subscription();
  private ringTimer: any = null;
  private internalNavCount = 0;

  constructor(
    public auth: AuthService,
    public state: MarketplaceStateService,
    public pwa: PwaInstallService,
    public push: PushNotificationsService,
    private api: ApiService,
    private socket: SocketService,
    private router: Router,
    private location: Location,
    private elRef: ElementRef
  ) {
    this.updateRouteState(this.router.url);
    this.sub.add(
      this.router.events
        .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
        .subscribe((e) => {
          this.internalNavCount++;
          this.updateRouteState(e.urlAfterRedirects);
        })
    );

    // Animación de campana y actualización inmediata si llega una notificación en tiempo real
    this.sub.add(
      this.socket.notification$.subscribe((notif) => {
        this.triggerBellRing();
        if (this.notifOpen()) {
          // Si la bandeja ya está abierta, la marcamos vista automáticamente y la resaltamos como "Nueva"
          this.recentlyArrivedIds.update((set) => {
            const next = new Set(set);
            next.add(notif.id);
            return next;
          });
          this.state.unreadNotificationsCount.set(0);
          this.api.markNotificationsRead().subscribe();
        }
      })
    );
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    if (!this.elRef.nativeElement.contains(event.target)) {
      this.notifOpen.set(false);
      this.profileOpen.set(false);
    }
  }

  private triggerBellRing() {
    this.bellRinging.set(true);
    if (this.ringTimer) clearTimeout(this.ringTimer);
    this.ringTimer = setTimeout(() => this.bellRinging.set(false), 750);
  }

  onSearchInput(val: string) {
    this.state.searchQuery.set(val);
    if (this.router.url !== '/') {
      this.router.navigateByUrl('/');
    }
  }

  goHome() {
    this.router.navigateByUrl('/');
  }

  goBack() {
    if (this.internalNavCount > 0 && typeof window !== 'undefined' && window.history.length > 1) {
      this.location.back();
      return;
    }
    this.router.navigateByUrl('/');
  }

  private updateRouteState(url: string) {
    const path = (url || '/').split('?')[0].split('#')[0];
    const isFeed = path === '/' || path === '';
    this.isFeedRoute.set(isFeed);
    this.currentModule.set(this.resolveModuleMeta(path));
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('compact-topbar', !isFeed);
    }
  }

  private resolveModuleMeta(path: string): { icon: string; label: string } {
    if (path.startsWith('/inbox')) return { icon: 'forum', label: 'Chats' };
    if (path.startsWith('/create')) return { icon: 'add_circle', label: 'Publicar' };
    if (path.startsWith('/item/')) return { icon: 'storefront', label: 'Publicación' };
    if (path.startsWith('/saved')) return { icon: 'bookmarks', label: 'Guardados' };
    if (path.startsWith('/seller/listings')) return { icon: 'grid_view', label: 'Tus anuncios' };
    if (path.startsWith('/seller/insights')) return { icon: 'analytics', label: 'Estadísticas' };
    if (path.startsWith('/seller/boosts')) return { icon: 'trending_up', label: 'Impulsos' };
    if (path.startsWith('/seller/finances')) return { icon: 'account_balance_wallet', label: 'Finanzas' };
    if (path.startsWith('/settings')) return { icon: 'settings', label: 'Configuración' };
    if (path.startsWith('/admin')) return { icon: 'admin_panel_settings', label: 'Administración' };
    if (path.startsWith('/privacidad')) return { icon: 'privacy_tip', label: 'Privacidad' };
    if (path.startsWith('/terminos')) return { icon: 'gavel', label: 'Términos' };
    if (path.startsWith('/eliminar-cuenta')) return { icon: 'manage_accounts', label: 'Cuenta' };
    return { icon: 'storefront', label: 'PublicStore' };
  }

  openFilters() {
    if (this.router.url !== '/') {
      this.router.navigateByUrl('/');
    }
    this.state.filtersModalOpen.set(true);
  }

  goCreate() {
    if (!this.auth.isLoggedIn()) {
      this.auth.openAuthModal();
      return;
    }
    this.router.navigateByUrl('/create');
  }

  toggleProfile(event: MouseEvent) {
    event.stopPropagation();
    if (this.notifOpen()) {
      this.notifOpen.set(false);
      this.profileOpen.set(false);
      return;
    }
    this.profileOpen.update((v) => !v);
  }

  openNotificationsFromProfile(event: MouseEvent) {
    event.stopPropagation();
    this.profileOpen.set(false);
    this.notifOpen.set(false);
    this.toggleNotifications(event);
  }

  backToProfile(event: MouseEvent) {
    event.stopPropagation();
    this.notifOpen.set(false);
    this.profileOpen.set(true);
  }

  toggleNotifications(event: MouseEvent) {
    event.stopPropagation();
    const opening = !this.notifOpen();
    this.notifOpen.set(opening);
    this.profileOpen.set(false);

    if (opening) {
      // Al abrir la campana: borra de inmediato el aviso/globito de notificaciones no leídas
      const hadUnread = this.state.unreadNotificationsCount() > 0;
      const unreadIds = new Set(
        this.state.notifications().filter((n) => !n.is_read).map((n) => n.id)
      );
      this.recentlyArrivedIds.set(unreadIds);
      this.state.unreadNotificationsCount.set(0);
      this.state.notifications.update((list) => list.map((n) => ({ ...n, is_read: true })));

      this.api.getNotifications().subscribe({
        next: (res) => {
          const freshUnread = new Set([
            ...unreadIds,
            ...res.notifications.filter((n) => !n.is_read).map((n) => n.id),
          ]);
          this.recentlyArrivedIds.set(freshUnread);
          this.state.notifications.set(res.notifications.map((n) => ({ ...n, is_read: true })));
          this.state.unreadNotificationsCount.set(0);

          if (hadUnread || res.unread_count > 0) {
            this.api.markNotificationsRead().subscribe();
          }
        },
      });
    } else {
      this.recentlyArrivedIds.set(new Set());
    }
  }

  dismissNotification(event: MouseEvent, id: string) {
    event.stopPropagation();
    this.state.notifications.update((list) => list.filter((n) => n.id !== id));
    this.api.deleteNotification(id).subscribe();
  }

  clearAllNotifications() {
    this.state.notifications.set([]);
    this.state.unreadNotificationsCount.set(0);
    this.recentlyArrivedIds.set(new Set());
    this.api.clearAllNotifications().subscribe();
  }

  openNotif(n: NotificationItem) {
    this.notifOpen.set(false);
    // Al abrir la notificación también la borramos de la bandeja para mantenerla limpia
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

  openEditProfile(event: MouseEvent) {
    event.stopPropagation();
    this.profileOpen.set(false);
    this.notifOpen.set(false);
    this.auth.openProfileModal();
  }

  openSettings(event: MouseEvent) {
    event.stopPropagation();
    this.profileOpen.set(false);
    this.notifOpen.set(false);
    this.router.navigateByUrl('/settings');
  }

  openLegal(event: MouseEvent) {
    event.stopPropagation();
    this.profileOpen.set(false);
    this.state.legalModalOpen.set(true);
  }

  openDeleteAccount(event: MouseEvent) {
    event.stopPropagation();
    this.profileOpen.set(false);
    this.confirmDeleteOpen.set(true);
  }

  confirmDeleteAccount() {
    this.deleting.set(true);
    this.auth.deleteMyAccount().subscribe({
      next: (res) => {
        this.deleting.set(false);
        this.confirmDeleteOpen.set(false);
        this.profileOpen.set(false);
        this.state.showToast(res.message, 'info');
        this.router.navigateByUrl('/');
      },
      error: (err) => {
        this.deleting.set(false);
        this.state.showToast(err.error?.error || 'No se pudo eliminar la cuenta.', 'error');
      },
    });
  }

  async togglePush(event: MouseEvent) {
    event.stopPropagation();
    if (this.push.subscribed()) {
      await this.push.disablePush();
      this.state.showToast('Notificaciones Push desactivadas en este navegador.', 'info');
    } else {
      const res = await this.push.enablePush();
      this.state.showToast(res.message, res.ok ? 'success' : 'info');
    }
  }

  async testPush(event: MouseEvent) {
    event.stopPropagation();
    const ok = await this.push.sendTestPush();
    this.state.showToast(
      ok ? 'Notificación de prueba enviada.' : 'No se pudo enviar la notificación de prueba.',
      ok ? 'success' : 'error'
    );
  }

  logout() {
    this.profileOpen.set(false);
    this.notifOpen.set(false);
    this.push.disablePush();
    this.auth.logout();
    this.state.unreadMessagesCount.set(0);
    this.state.unreadNotificationsCount.set(0);
    this.state.notifications.set([]);
    this.state.showToast('Has cerrado sesión.', 'info');
    this.router.navigateByUrl('/');
  }

  openShareApp(event: MouseEvent) {
    event.stopPropagation();
    this.profileOpen.set(false);
    this.notifOpen.set(false);
    this.state.shareApp();
  }

  ngOnDestroy() {
    this.sub.unsubscribe();
    if (this.ringTimer) clearTimeout(this.ringTimer);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.remove('compact-topbar');
    }
  }
}
