import { Component, OnInit, effect, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs/operators';
import { TopbarComponent } from './shared/topbar.component';
import { SidebarComponent } from './shared/sidebar.component';
import { AuthModalComponent } from './shared/auth-modal.component';
import { ProfileModalComponent } from './shared/profile-modal.component';
import { LocationModalComponent } from './shared/location-modal.component';
import { LegalModalComponent } from './shared/legal-modal.component';
import { HelpChatbotComponent } from './shared/help-chatbot.component';
import { MobileNavComponent } from './shared/mobile-nav.component';
import { BoostModalComponent } from './features/boost-modal/boost-modal.component';
import { ShareModalComponent } from './shared/share-modal.component';
import { ConfirmModalComponent } from './shared/confirm-modal.component';
import { ApiService } from './core/api.service';
import { AuthService } from './core/auth.service';
import { SocketService } from './core/socket.service';
import { MarketplaceStateService } from './core/marketplace-state.service';
import { PwaInstallService } from './core/pwa-install.service';
import { PushNotificationsService } from './core/push-notifications.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    TopbarComponent,
    SidebarComponent,
    AuthModalComponent,
    ProfileModalComponent,
    LocationModalComponent,
    LegalModalComponent,
    HelpChatbotComponent,
    MobileNavComponent,
    BoostModalComponent,
    ShareModalComponent,
    ConfirmModalComponent,
  ],
  template: `
    <app-topbar></app-topbar>

    @if (showSidebar()) {
      <app-sidebar></app-sidebar>
    }

    <main class="app-main" [class.with-sidebar]="showSidebar()" [class.no-mobile-nav]="state.mobileNavHidden()">
      <router-outlet></router-outlet>
    </main>

    <!-- Modales globales -->
    <app-auth-modal></app-auth-modal>
    <app-profile-modal></app-profile-modal>
    <app-location-modal></app-location-modal>
    <app-legal-modal></app-legal-modal>
    <app-boost-modal></app-boost-modal>
    <app-share-modal></app-share-modal>
    <app-confirm-modal></app-confirm-modal>
    <app-help-chatbot></app-help-chatbot>
    <app-mobile-nav></app-mobile-nav>

    <!-- Solicitud inicial de permiso de ubicación al abrir PublicStore -->
    @if (state.locationWelcomeOpen()) {
      <div class="fb-modal-backdrop loc-welcome-backdrop" (click)="state.dismissLocationPrompt()">
        <div class="fb-modal loc-welcome-card" role="dialog" aria-modal="true" aria-label="Activar ubicación" (click)="$event.stopPropagation()">
          <div class="lwc-ico">
            <span class="ms-icon">my_location</span>
          </div>
          <h3>Activa tu ubicación</h3>
          <p>
            Permite que <strong>PublicStore</strong> acceda a tu ubicación para mostrarte productos,
            servicios y vendedores cerca de ti.
          </p>
          <div class="lwc-actions">
            <button
              type="button"
              class="fb-btn fb-btn-primary lwc-btn"
              [disabled]="state.locatingGps()"
              (click)="allowLocationFromWelcome()"
            >
              <span class="ms-icon">location_on</span>
              {{ state.locatingGps() ? 'Detectando ubicación...' : 'Permitir ubicación' }}
            </button>
            <button
              type="button"
              class="fb-btn fb-btn-secondary lwc-btn"
              (click)="openMapFromWelcome()"
            >
              <span class="ms-icon">map</span>
              Elegir ciudad manualmente
            </button>
            <button
              type="button"
              class="lwc-skip"
              (click)="state.dismissLocationPrompt()"
            >
              Ahora no
            </button>
          </div>
        </div>
      </div>
    }

    <!-- Modal guía para instalar PublicStore en iPhone (Safari) y Android -->
    @if (pwa.installModalOpen()) {
      <div class="fb-modal-backdrop loc-welcome-backdrop" (click)="pwa.closeModal()">
        <div class="fb-modal install-modal" role="dialog" aria-modal="true" aria-label="Instalar PublicStore" (click)="$event.stopPropagation()">
          <div class="im-head">
            <img src="/brand/store-icons/icon-192.png" alt="PublicStore" class="im-icon" />
            <div>
              <h3>Instalar PublicStore</h3>
              <p>Ábrela en pantalla completa directo desde tu pantalla de inicio, sin ocupar espacio.</p>
            </div>
            <button type="button" class="fb-btn-icon" (click)="pwa.closeModal()">
              <span class="ms-icon">close</span>
            </button>
          </div>

          @if (pwa.isIos) {
            <div class="im-steps">
              <div class="im-step">
                <span class="im-num">1</span>
                <div>
                  <strong>Abre en Safari</strong> y toca el botón <strong>Compartir</strong>
                  <span class="ms-icon im-inline-ico">ios_share</span> en la barra inferior.
                </div>
              </div>
              <div class="im-step">
                <span class="im-num">2</span>
                <div>
                  Desliza hacia abajo y elige <strong>«Agregar a inicio»</strong>
                  <span class="ms-icon im-inline-ico">add_box</span>.
                </div>
              </div>
              <div class="im-step">
                <span class="im-num">3</span>
                <div>
                  Toca <strong>«Agregar»</strong> arriba a la derecha. ¡Listo! Verás el ícono <strong>PS</strong> en tu iPhone.
                </div>
              </div>
            </div>
          } @else {
            <div class="im-steps">
              <div class="im-step">
                <span class="im-num">1</span>
                <div>
                  Toca el menú <strong>⋮</strong> en la esquina superior derecha de Chrome.
                </div>
              </div>
              <div class="im-step">
                <span class="im-num">2</span>
                <div>
                  Elige <strong>«Instalar aplicación»</strong> o <strong>«Agregar a la pantalla principal»</strong>.
                </div>
              </div>
              <div class="im-step">
                <span class="im-num">3</span>
                <div>
                  Confirma <strong>«Instalar»</strong> y abre PublicStore como app nativa en tu celular o PC.
                </div>
              </div>
            </div>
          }

          <button type="button" class="fb-btn fb-btn-primary im-done" (click)="pwa.closeModal()">
            Entendido
          </button>
        </div>
      </div>
    }

    <!-- Toasts -->
    <div class="toast-stack">
      @for (t of state.toasts(); track t.id) {
        <div class="toast-item" [ngClass]="'toast-' + t.type">
          <span class="ms-icon">
            {{ t.type === 'success' ? 'check_circle' : t.type === 'error' ? 'error' : 'info' }}
          </span>
          <span>{{ t.text }}</span>
        </div>
      }
    </div>
  `,
  styles: [`
    .app-main {
      padding-top: var(--topbar-height);
      min-height: 100vh;
      background: var(--fb-bg);
    }
    .app-main.with-sidebar {
      padding-left: var(--sidebar-width);
    }
    .toast-stack {
      position: fixed; bottom: 82px; right: 20px; z-index: 2000;
      display: flex; flex-direction: column; gap: 8px; max-width: 360px;
    }
    .toast-item {
      display: flex; align-items: center; gap: 10px;
      padding: 12px 16px; border-radius: 12px; font-size: 13.5px; font-weight: 600;
      color: #fff; box-shadow: var(--fb-shadow-lg); animation: slideIn 0.2s ease;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: #101b2d;
      .ms-icon { font-size: 20px; }
      &.toast-success { background: #0f766e; }
      &.toast-error { background: #be123c; }
    }
    @keyframes slideIn {
      from { transform: translateY(10px); opacity: 0; }
      to { transform: translateY(0); opacity: 1; }
    }
    .loc-welcome-backdrop { z-index: 1900; }
    .loc-welcome-card {
      max-width: 390px; width: 100%; padding: 26px 22px 20px; text-align: center;
      .lwc-ico {
        width: 58px; height: 58px; border-radius: 16px; margin: 0 auto 14px;
        background: var(--fb-blue-soft); color: var(--fb-blue);
        display: flex; align-items: center; justify-content: center;
        .ms-icon { font-size: 30px; }
      }
      h3 { margin: 0 0 8px; font-size: 19px; font-weight: 800; }
      p { margin: 0 0 18px; font-size: 13.5px; color: var(--fb-text-secondary); line-height: 1.5; }
      .lwc-actions { display: flex; flex-direction: column; gap: 8px; }
      .lwc-btn { width: 100%; justify-content: center; }
      .lwc-skip {
        margin-top: 4px; border: none; background: transparent;
        color: var(--fb-text-muted); font-size: 13px; font-weight: 600;
        padding: 6px; cursor: pointer;
        &:hover { color: var(--fb-text); }
      }
    }
    .install-modal {
      max-width: 420px; width: 100%; padding: 20px;
      .im-head {
        display: flex; align-items: flex-start; gap: 12px; margin-bottom: 16px;
        h3 { margin: 0 0 3px; font-size: 18px; font-weight: 800; }
        p { margin: 0; font-size: 12.5px; color: var(--fb-text-secondary); line-height: 1.4; }
      }
      .im-icon {
        width: 48px; height: 48px; border-radius: 12px; flex-shrink: 0;
        box-shadow: var(--fb-shadow-sm);
      }
      .im-steps { display: flex; flex-direction: column; gap: 10px; margin-bottom: 18px; }
      .im-step {
        display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px;
        border-radius: 11px; background: var(--fb-bg); border: 1px solid var(--fb-border);
        font-size: 13px; color: var(--fb-text-secondary); line-height: 1.45;
        strong { color: var(--fb-text); }
      }
      .im-num {
        width: 24px; height: 24px; border-radius: 50%; flex-shrink: 0;
        background: var(--fb-blue); color: #fff; font-size: 12px; font-weight: 800;
        display: flex; align-items: center; justify-content: center;
      }
      .im-inline-ico { font-size: 16px; vertical-align: middle; color: var(--fb-blue); }
      .im-done { width: 100%; justify-content: center; }
    }
    @media (max-width: 1024px) {
      .app-main.with-sidebar { padding-left: 0; }
      .app-main { padding-bottom: calc(74px + env(safe-area-inset-bottom, 0px)); }
      .app-main.no-mobile-nav { padding-bottom: 0; }
      .toast-stack { bottom: calc(82px + env(safe-area-inset-bottom, 0px)); right: 12px; left: 12px; max-width: none; }
    }
  `]
})
export class AppComponent implements OnInit {
  showSidebar = signal(true);
  private lastTrackedPath = '';
  private lastTrackedAt = 0;

  constructor(
    private router: Router,
    private api: ApiService,
    private auth: AuthService,
    private socket: SocketService,
    public state: MarketplaceStateService,
    public pwa: PwaInstallService,
    public push: PushNotificationsService
  ) {
    // Mantener Socket.IO conectado siempre (invitados para catálogo en vivo, autenticados también para chats y cuenta)
    effect(() => {
      const token = this.auth.token();
      const logged = this.auth.isLoggedIn();
      if (logged && token) {
        this.socket.connect(token);
        this.syncUserBadges();
        this.push.syncState(true);
      } else {
        this.socket.connect(null);
      }
    });

    // Sincronización en tiempo real del catálogo entre Web, Android e iOS
    this.socket.marketplaceUpdated$.subscribe(() => {
      this.state.bumpFeedRefresh();
      this.api.getCategories().subscribe({
        next: (res) => this.state.categories.set(res.categories),
      });
    });

    // Sincronización en tiempo real de perfil, balance, guardados y publicaciones del mismo usuario
    this.socket.userSynced$.subscribe(() => {
      if (this.auth.isLoggedIn()) {
        this.auth.refreshMe().subscribe({ error: () => {} });
        this.state.bumpUserDataRefresh();
      }
    });

    this.socket.inboxUpdated$.subscribe(() => {
      if (this.auth.isLoggedIn()) {
        this.api.getConversations('all').subscribe({
          next: (res) => this.state.unreadMessagesCount.set(res.unread_total),
        });
      }
    });

    // Notificaciones en tiempo real vía Socket.IO
    this.socket.notification$.subscribe((notif) => {
      if (!this.auth.isLoggedIn()) return;
      this.state.notifications.update((list) => {
        if (list.some((n) => n.id === notif.id)) return list;
        return [notif, ...list].slice(0, 30);
      });
      this.state.unreadNotificationsCount.update((c) => c + 1);
      this.state.showToast(notif.title, 'info');
    });

    this.socket.notificationSync$.subscribe((sync) => {
      if (sync.readAll) {
        this.state.notifications.update((list) => list.map((n) => ({ ...n, is_read: true })));
        this.state.unreadNotificationsCount.set(0);
      }
      if (sync.deletedId) {
        this.state.notifications.update((list) => list.filter((n) => n.id !== sync.deletedId));
      }
      if (sync.clearedAll) {
        this.state.notifications.set([]);
        this.state.unreadNotificationsCount.set(0);
      }
    });
  }

  ngOnInit() {
    this.state.requestInitialLocationOnce();

    this.api.getCategories().subscribe({
      next: (res) => this.state.categories.set(res.categories),
    });

    this.updateSidebarVisibility(this.router.url);
    this.trackPageVisit(this.router.url);
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => {
        this.updateSidebarVisibility(e.urlAfterRedirects);
        this.trackPageVisit(e.urlAfterRedirects);
      });

    // Al volver a la pestaña web o reactivar la app móvil desde segundo plano, sincronizar estado
    const syncOnResume = () => {
      if (document.visibilityState === 'visible') {
        this.state.bumpFeedRefresh();
        this.api.getCategories().subscribe({
          next: (res) => this.state.categories.set(res.categories),
        });
        if (this.auth.isLoggedIn()) {
          this.auth.refreshMe().subscribe({ error: () => {} });
          this.syncUserBadges();
          this.state.bumpUserDataRefresh();
        }
      }
    };
    document.addEventListener('visibilitychange', syncOnResume);
    window.addEventListener('online', syncOnResume);
  }

  async allowLocationFromWelcome() {
    const loc = await this.state.detectCurrentLocation(true, false);
    if (loc) {
      this.state.dismissLocationPrompt();
    }
  }

  openMapFromWelcome() {
    this.state.dismissLocationPrompt();
    this.state.locationModalOpen.set(true);
  }

  private updateSidebarVisibility(url: string) {
    const fullWidthRoutes = ['/create', '/item/', '/inbox'];
    const isFullWidth = fullWidthRoutes.some((r) => url.startsWith(r));
    this.showSidebar.set(!isFullWidth);
  }

  private trackPageVisit(url: string) {
    if (typeof window === 'undefined') return;
    const path = (url || '/').split('?')[0].split('#')[0] || '/';
    if (path.startsWith('/admin')) return;
    if (this.auth.user()?.role === 'super_admin') return;

    const now = Date.now();
    if (this.lastTrackedPath === path && now - this.lastTrackedAt < 5000) return;
    this.lastTrackedPath = path;
    this.lastTrackedAt = now;

    const getId = (storage: Storage, key: string) => {
      let val = storage.getItem(key);
      if (!val) {
        val = (typeof crypto !== 'undefined' && crypto.randomUUID)
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        storage.setItem(key, val);
      }
      return val;
    };

    const visitorId = getId(localStorage, 'publicstore_vid');
    const sessionId = getId(sessionStorage, 'publicstore_sid');

    const params = new URLSearchParams(window.location.search);
    let utmSource = params.get('utm_source') || '';
    if (!utmSource && params.get('fbclid')) utmSource = 'facebook';
    if (!utmSource && params.get('gclid')) utmSource = 'google';
    if (utmSource) {
      sessionStorage.setItem('publicstore_utm_source', utmSource);
    } else {
      utmSource = sessionStorage.getItem('publicstore_utm_source') || '';
    }

    const capPlatform = String((globalThis as any)?.Capacitor?.getPlatform?.() || '');
    const deviceType = capPlatform === 'android' || capPlatform === 'ios'
      ? capPlatform
      : (window.matchMedia('(max-width: 900px)').matches ? 'mobile_web' : 'desktop_web');

    this.api.trackSiteVisit({
      visitor_id: visitorId,
      session_id: sessionId,
      path,
      referrer: document.referrer || '',
      utm_source: utmSource,
      device_type: deviceType,
    }).subscribe({ error: () => {} });
  }

  private syncUserBadges() {
    this.api.getConversations('all').subscribe({
      next: (res) => this.state.unreadMessagesCount.set(res.unread_total),
    });
    this.api.getNotifications().subscribe({
      next: (res) => {
        this.state.notifications.set(res.notifications);
        this.state.unreadNotificationsCount.set(res.unread_count);
      },
    });
  }
}
