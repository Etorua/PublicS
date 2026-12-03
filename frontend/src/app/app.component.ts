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
import { ApiService } from './core/api.service';
import { AuthService } from './core/auth.service';
import { SocketService } from './core/socket.service';
import { MarketplaceStateService } from './core/marketplace-state.service';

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
  ],
  template: `
    <app-topbar></app-topbar>

    @if (showSidebar()) {
      <app-sidebar></app-sidebar>
    }

    <main class="app-main" [class.with-sidebar]="showSidebar()">
      <router-outlet></router-outlet>
    </main>

    <!-- Modales globales -->
    <app-auth-modal></app-auth-modal>
    <app-profile-modal></app-profile-modal>
    <app-location-modal></app-location-modal>
    <app-legal-modal></app-legal-modal>
    <app-boost-modal></app-boost-modal>
    <app-help-chatbot></app-help-chatbot>
    <app-mobile-nav></app-mobile-nav>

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
      padding: 12px 16px; border-radius: 10px; font-size: 13px; font-weight: 600;
      color: #fff; box-shadow: var(--fb-shadow-lg); animation: slideIn 0.2s ease;
      background: #1c1e21;
      &.toast-success { background: #1e7e34; }
      &.toast-error { background: #c82333; }
    }
    @keyframes slideIn {
      from { transform: translateY(10px); opacity: 0; }
      to { transform: translateY(0); opacity: 1; }
    }
    @media (max-width: 1024px) {
      .app-main.with-sidebar { padding-left: 0; }
      .app-main { padding-bottom: calc(74px + env(safe-area-inset-bottom, 0px)); }
      .toast-stack { bottom: calc(82px + env(safe-area-inset-bottom, 0px)); right: 12px; left: 12px; max-width: none; }
    }
  `]
})
export class AppComponent implements OnInit {
  showSidebar = signal(true);

  constructor(
    private router: Router,
    private api: ApiService,
    private auth: AuthService,
    private socket: SocketService,
    public state: MarketplaceStateService
  ) {
    // Mantener Socket.IO conectado siempre (invitados para catálogo en vivo, autenticados también para chats y cuenta)
    effect(() => {
      const token = this.auth.token();
      const logged = this.auth.isLoggedIn();
      if (logged && token) {
        this.socket.connect(token);
        this.syncUserBadges();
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
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => this.updateSidebarVisibility(e.urlAfterRedirects));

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

  private updateSidebarVisibility(url: string) {
    const fullWidthRoutes = ['/create', '/item/', '/inbox'];
    const isFullWidth = fullWidthRoutes.some((r) => url.startsWith(r));
    this.showSidebar.set(!isFullWidth);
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
