import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MarketplaceStateService } from '../core/marketplace-state.service';
import { AuthService } from '../core/auth.service';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive, FormsModule],
  template: `
    <aside class="sidebar">
      <div class="sidebar-top">
        <div class="sb-header">
          <h1>Storeplace</h1>
        </div>
      </div>

      <div class="sidebar-scroll">
        <!-- Navegación principal -->
        <nav class="sb-nav">
          <a
            routerLink="/"
            routerLinkActive="active"
            [routerLinkActiveOptions]="{ exact: true }"
            class="sb-item"
            (click)="state.resetFilters()"
          >
            <span class="ico-circle"><span class="ms-icon">explore</span></span>
            <span>Explorar todo</span>
          </a>

          @if (auth.isLoggedIn()) {
            <a routerLink="/inbox" routerLinkActive="active" class="sb-item">
              <span class="ico-circle"><span class="ms-icon">mail</span></span>
              <span>Bandeja de entrada</span>
              @if (state.unreadMessagesCount() > 0) {
                <span class="pill-count">{{ state.unreadMessagesCount() }}</span>
              }
            </a>

            <a routerLink="/saved" routerLinkActive="active" class="sb-item">
              <span class="ico-circle"><span class="ms-icon">bookmarks</span></span>
              <span>Guardados</span>
            </a>

            <a routerLink="/seller/listings" routerLinkActive="active" class="sb-item">
              <span class="ico-circle"><span class="ms-icon">grid_view</span></span>
              <span>Tus publicaciones</span>
            </a>

            <a routerLink="/seller/insights" routerLinkActive="active" class="sb-item">
              <span class="ico-circle"><span class="ms-icon">analytics</span></span>
              <span>Estadísticas</span>
            </a>

            @if (state.boostsEnabled) {
              <!-- Menú desplegable Impulsa alcance con submenús -->
              <div class="submenu-group">
                <button type="button" class="sb-item submenu-toggle" (click)="boostMenuOpen.set(!boostMenuOpen())">
                  <span class="ico-circle boost-ico"><span class="ms-icon">trending_up</span></span>
                  <span class="sm-label">Impulsa alcance</span>
                  <span class="ms-icon chevron" [class.open]="boostMenuOpen()">expand_more</span>
                </button>

                @if (boostMenuOpen()) {
                  <div class="submenu-list">
                    <a routerLink="/seller/boosts" routerLinkActive="active" class="sb-subitem">
                      <span class="ms-icon">auto_awesome</span>
                      <span>Publicaciones impulsadas</span>
                    </a>
                    <a routerLink="/seller/finances" routerLinkActive="active" class="sb-subitem">
                      <span class="ms-icon">account_balance_wallet</span>
                      <span>Finanzas</span>
                    </a>
                  </div>
                }
              </div>
            }

            @if (auth.user()?.role === 'super_admin') {
              <a routerLink="/admin" routerLinkActive="active" class="sb-item">
                <span class="ico-circle"><span class="ms-icon">admin_panel_settings</span></span>
                <span>Super Admin</span>
              </a>
            }
          }
        </nav>

        <button class="fb-btn fb-btn-soft create-btn" (click)="goCreate()">
          <span class="ms-icon">add</span> Crear publicación
        </button>

        <button type="button" class="fb-btn fb-btn-secondary share-sb-btn" (click)="state.shareApp()">
          <span class="ms-icon">share</span> Compartir PublicStore
        </button>

        <hr class="sb-divider" />

        <!-- Filtros de Precio, Estado y Orden -->
        <div class="sb-section">
          <div class="sb-section-title">Filtros</div>
          <div class="price-row">
            <input
              type="number"
              class="fb-input"
              aria-label="Precio mínimo"
              placeholder="Mín $"
              [ngModel]="state.minPrice()"
              (ngModelChange)="state.minPrice.set($event)"
            />
            <span class="dash" aria-hidden="true">a</span>
            <input
              type="number"
              class="fb-input"
              aria-label="Precio máximo"
              placeholder="Máx $"
              [ngModel]="state.maxPrice()"
              (ngModelChange)="state.maxPrice.set($event)"
            />
          </div>

          <select
            class="fb-select mt-8"
            aria-label="Filtrar por estado del artículo"
            [ngModel]="state.condition()"
            (ngModelChange)="state.condition.set($event)"
          >
            <option value="all">Cualquier estado</option>
            <option value="new">Nuevo</option>
            <option value="used_like_new">Usado - Como nuevo</option>
            <option value="used_good">Usado - Buen estado</option>
            <option value="used_fair">Usado - Aceptable</option>
          </select>

          <select
            class="fb-select mt-8"
            aria-label="Ordenar publicaciones"
            [ngModel]="state.sortBy()"
            (ngModelChange)="state.sortBy.set($event)"
          >
            <option value="recommended">Ordenar: Recomendados</option>
            <option value="newest">Más recientes primero</option>
            <option value="price_asc">Precio: menor a mayor</option>
            <option value="price_desc">Precio: mayor a menor</option>
            <option value="distance">Más cercanos primero</option>
          </select>
        </div>

        <hr class="sb-divider" />

        <!-- Categorías -->
        <div class="sb-section">
          <div class="sb-section-title">Categorías</div>
          <div class="cat-list">
            @for (cat of state.categories(); track cat.id) {
              <button
                class="sb-item cat-btn"
                [class.active]="state.selectedCategory() === cat.slug"
                (click)="selectCategory(cat.slug)"
              >
                <span class="ico-circle"><span class="ms-icon">{{ cat.icon }}</span></span>
                <span class="cat-name">{{ cat.name }}</span>
                @if (cat.active_count) {
                  <span class="cat-count">{{ cat.active_count }}</span>
                }
              </button>
            }
          </div>
        </div>

        <hr class="sb-divider" />

        <!-- Aviso legal y de no intermediación -->
        <div class="sb-legal-footer">
          <p>
            PublicStore no es intermediario en pagos ni entregas; únicamente conecta personas e impulsa ventas y servicios.
          </p>
          <button type="button" class="legal-link-btn" (click)="state.legalModalOpen.set(true)">
            <span class="ms-icon">gavel</span> Aviso legal y seguridad
          </button>
        </div>
      </div>
    </aside>
  `,
  styles: [`
    .sidebar {
      position: fixed; top: var(--topbar-height); left: 0; bottom: 0;
      width: var(--sidebar-width); background: var(--fb-surface);
      border-right: 1px solid var(--fb-border); display: flex; flex-direction: column;
      z-index: 900;
    }
    .sidebar-top { padding: 14px 16px 10px; }
    .sb-header {
      display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px;
      h1 { margin: 0; font-size: 24px; font-weight: 800; letter-spacing: -0.4px; }
    }
    .sb-search {
      display: flex; align-items: center; gap: 8px;
      background: var(--fb-bg); border-radius: 999px; padding: 0 12px; height: 38px;
      .ms-icon { font-size: 19px; color: var(--fb-text-secondary); }
      input {
        border: none; background: transparent; color: var(--fb-text); outline: none;
        width: 100%; font-size: 14px;
      }
    }
    .sidebar-scroll {
      flex: 1; overflow-y: auto; padding: 0 10px 24px;
    }
    .sb-nav { display: flex; flex-direction: column; gap: 2px; }
    .sb-item {
      width: 100%; display: flex; align-items: center; gap: 12px;
      padding: 8px 10px; border-radius: 10px; border: none; background: transparent;
      color: var(--fb-text); font-size: 15px; font-weight: 600; cursor: pointer;
      text-align: left; transition: background 0.15s ease;
      &:hover { background: var(--fb-surface-hover); }
      &.active {
        background: var(--fb-blue-soft); color: var(--fb-blue);
        .ico-circle { background: var(--fb-blue); color: #fff; }
      }
    }
    .ico-circle {
      width: 34px; height: 34px; border-radius: 10px;
      background: var(--fb-bg); border: 1px solid var(--fb-border);
      color: var(--fb-text-secondary); display: inline-flex; align-items: center; justify-content: center;
      flex-shrink: 0; transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
      .ms-icon { font-size: 19px; }
      &.boost-ico { background: linear-gradient(135deg, #0d9488, #4f46e5); border-color: transparent; color: #fff; }
    }
    .pill-count {
      margin-left: auto; background: var(--fb-red); color: #fff;
      font-size: 12px; font-weight: 700; padding: 2px 7px; border-radius: 999px;
    }
    .submenu-group { display: flex; flex-direction: column; gap: 2px; }
    .submenu-toggle {
      .sm-label { flex: 1; }
      .chevron { font-size: 20px; color: var(--fb-text-secondary); transition: transform 0.18s ease; &.open { transform: rotate(180deg); } }
    }
    .submenu-list {
      display: flex; flex-direction: column; gap: 2px;
      margin: 2px 0 4px 26px; padding-left: 12px; border-left: 2px solid var(--fb-border);
    }
    .sb-subitem {
      display: flex; align-items: center; gap: 10px;
      padding: 8px 10px; border-radius: 8px; font-size: 14px; font-weight: 600;
      color: var(--fb-text-secondary); transition: background 0.15s ease, color 0.15s ease;
      .ms-icon { font-size: 19px; }
      &:hover { background: var(--fb-surface-hover); color: var(--fb-text); }
      &.active { background: var(--fb-blue-soft); color: var(--fb-blue); }
    }
    .create-btn { width: calc(100% - 12px); margin: 12px 6px 6px; padding: 10px; font-size: 15px; }
    .share-sb-btn { width: calc(100% - 12px); margin: 2px 6px 4px; padding: 9px; font-size: 13.5px; }
    .guest-cta {
      margin: 12px 6px 4px; padding: 14px; border-radius: 12px;
      background: var(--fb-blue-soft); border: 1px solid rgba(13, 148, 136, 0.22);
      .gc-title { font-size: 14px; font-weight: 700; margin-bottom: 4px; }
      p { margin: 0 0 10px; font-size: 12px; color: var(--fb-text-secondary); line-height: 1.45; }
      .gc-btn { width: 100%; }
    }
    .sb-divider { border: none; border-top: 1px solid var(--fb-border); margin: 14px 8px; }
    .sb-section { padding: 0 6px; margin-bottom: 14px; }
    .sb-section-title { font-size: 15px; font-weight: 700; margin-bottom: 10px; padding-left: 4px; }
    .location-trigger {
      width: 100%; display: flex; align-items: center; gap: 10px;
      padding: 10px; border-radius: 10px; border: 1px solid var(--fb-border);
      background: var(--fb-bg); color: var(--fb-blue); cursor: pointer; text-align: left;
      &:hover { background: var(--fb-blue-soft); }
      .loc-city { font-weight: 700; font-size: 14px; color: var(--fb-blue); }
      .loc-radius { font-size: 12px; color: var(--fb-text-secondary); }
    }
    .price-row { display: flex; align-items: center; gap: 6px; .dash { font-size: 13px; color: var(--fb-text-secondary); } }
    .mt-8 { margin-top: 8px; }
    .cat-list { display: flex; flex-direction: column; gap: 2px; }
    .cat-btn { font-weight: 500; font-size: 14px; }
    .cat-name { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .cat-count { font-size: 12px; color: var(--fb-text-muted); font-weight: 600; }
    .sb-legal-footer {
      padding: 4px 10px 8px; font-size: 11.5px; color: var(--fb-text-muted); line-height: 1.45;
      p { margin: 0 0 6px; }
      .legal-link-btn {
        display: inline-flex; align-items: center; gap: 4px; border: none; background: none;
        color: var(--fb-blue); font-size: 12px; font-weight: 700; cursor: pointer; padding: 0;
        .ms-icon { font-size: 15px; }
        &:hover { text-decoration: underline; }
      }
    }
    @media (max-width: 1024px) {
      .sidebar { display: none; }
    }
  `]
})
export class SidebarComponent {
  boostMenuOpen = signal(true);

  constructor(
    public state: MarketplaceStateService,
    public auth: AuthService,
    private router: Router
  ) {}

  onSearch(val: string) {
    this.state.searchQuery.set(val);
    if (this.router.url !== '/') {
      this.router.navigateByUrl('/');
    }
  }

  selectCategory(slug: string) {
    this.state.selectedCategory.set(slug);
    if (this.router.url !== '/') {
      this.router.navigateByUrl('/');
    }
  }

  goCreate() {
    if (!this.auth.isLoggedIn()) {
      this.state.showToast('Inicia sesión o crea una cuenta para publicar un artículo.', 'info');
      this.auth.openAuthModal('login');
      return;
    }
    this.router.navigateByUrl('/create');
  }
}
