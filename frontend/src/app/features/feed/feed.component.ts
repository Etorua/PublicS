import { Component, computed, effect, input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { MarketplaceStateService } from '../../core/marketplace-state.service';
import { Listing } from '../../core/models';

@Component({
  selector: 'app-feed',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="feed-page">
      <div class="feed-header" [class.compact-header]="!savedOnly()">
        <div>
          <h1 class="feed-h1">{{ savedOnly() ? 'Artículos guardados' : pageTitle() }}</h1>
        </div>

        @if (!savedOnly()) {
          <div class="feed-actions">
            <button
              type="button"
              class="loc-pill"
              (click)="state.locationModalOpen.set(true)"
              title="Cambiar ciudad o radio"
              [attr.aria-label]="'Cambiar ubicación actual: ' + state.city()"
            >
              <span class="ms-icon" aria-hidden="true">location_on</span>
              <span>{{ state.city() }}@if (state.radiusKm() > 0) { · {{ state.radiusKm() }} km }</span>
            </button>

            <button
              type="button"
              class="filter-trigger-btn"
              [class.has-active]="state.activeFiltersCount() > 0"
              (click)="state.filtersModalOpen.set(true)"
              aria-label="Abrir filtros y categorías"
            >
              <span class="ms-icon" aria-hidden="true">tune</span>
              <span>Filtros</span>
              @if (state.activeFiltersCount() > 0) {
                <span class="filter-badge">{{ state.activeFiltersCount() }}</span>
              }
            </button>
          </div>
        }
      </div>

      <!-- Chips de filtros activos sincronizados con la URL -->
      @if (!savedOnly() && activeFilterChips().length > 0) {
        <div class="active-chips-row" role="region" aria-label="Filtros activos">
          @for (chip of activeFilterChips(); track chip.key) {
            <button type="button" class="filter-chip" (click)="clearSingleFilter(chip.key)" [attr.aria-label]="'Quitar filtro ' + chip.label">
              <span>{{ chip.label }}</span>
              <span class="ms-icon" aria-hidden="true">close</span>
            </button>
          }
          <button type="button" class="filter-chip chip-clear-all" (click)="state.resetFilters()">
            Limpiar todo
          </button>
        </div>
      }

      <!-- Panel organizado de Filtros y Categorías (móvil / tablet) -->
      @if (!savedOnly() && state.filtersModalOpen()) {
        <div class="filters-backdrop" (click)="state.filtersModalOpen.set(false)">
          <div class="filters-sheet" (click)="$event.stopPropagation()">
            <div class="fs-handle"></div>

            <div class="fs-head">
              <div class="fs-title-wrap">
                <span class="ms-icon">tune</span>
                <h3>Filtros y categorías</h3>
              </div>
              <button type="button" class="fs-close" (click)="state.filtersModalOpen.set(false)" aria-label="Cerrar filtros">
                <span class="ms-icon">close</span>
              </button>
            </div>

            <div class="fs-body">
              <!-- Sección 1: Ubicación y radio -->
              <section class="fs-section">
                <div class="fs-label">Ubicación y alcance</div>
                <button type="button" class="fs-loc-card" (click)="openLocationFromFilters()">
                  <span class="ms-icon">location_on</span>
                  <div class="fs-loc-meta">
                    <strong>{{ state.city() }}</strong>
                    <span>{{ state.radiusKm() > 0 ? 'Radio de ' + state.radiusKm() + ' km' : 'Todo el país / sin límite de radio' }}</span>
                  </div>
                  <span class="fs-loc-change">Cambiar</span>
                </button>
              </section>

              <!-- Sección 2: Ordenar por -->
              <section class="fs-section">
                <div class="fs-label">Ordenar por</div>
                <select class="fb-select" [ngModel]="state.sortBy()" (ngModelChange)="state.sortBy.set($event)">
                  <option value="recommended">Recomendados</option>
                  <option value="newest">Más recientes primero</option>
                  <option value="price_asc">Precio: menor a mayor</option>
                  <option value="price_desc">Precio: mayor a menor</option>
                  <option value="distance">Más cercanos primero</option>
                </select>
              </section>

              <!-- Sección 3: Precio -->
              <section class="fs-section">
                <div class="fs-label">Rango de precio (MXN)</div>
                <div class="fs-price-row">
                  <input
                    type="number"
                    class="fb-input"
                    placeholder="Mín $"
                    [ngModel]="state.minPrice()"
                    (ngModelChange)="state.minPrice.set($event)"
                  />
                  <span class="fs-dash">a</span>
                  <input
                    type="number"
                    class="fb-input"
                    placeholder="Máx $"
                    [ngModel]="state.maxPrice()"
                    (ngModelChange)="state.maxPrice.set($event)"
                  />
                </div>
              </section>

              <!-- Sección 4: Estado -->
              <section class="fs-section">
                <div class="fs-label">Estado del artículo</div>
                <select class="fb-select" [ngModel]="state.condition()" (ngModelChange)="state.condition.set($event)">
                  <option value="all">Cualquier estado</option>
                  <option value="new">Nuevo</option>
                  <option value="used_like_new">Usado - Como nuevo</option>
                  <option value="used_good">Usado - Buen estado</option>
                  <option value="used_fair">Usado - Aceptable</option>
                </select>
              </section>

              <!-- Sección 5: Categorías organizadas -->
              <section class="fs-section">
                <div class="fs-label">Categoría</div>
                <div class="fs-cats-list">
                  <button
                    type="button"
                    class="fs-cat-row"
                    [class.active]="state.selectedCategory() === 'all'"
                    (click)="state.selectedCategory.set('all')"
                  >
                    <span class="fs-cat-ico"><span class="ms-icon">apps</span></span>
                    <span class="fs-cat-name">Todas las categorías</span>
                    @if (state.selectedCategory() === 'all') {
                      <span class="ms-icon fs-check">check</span>
                    }
                  </button>

                  @for (cat of state.categories(); track cat.id) {
                    <button
                      type="button"
                      class="fs-cat-row"
                      [class.active]="state.selectedCategory() === cat.slug"
                      (click)="state.selectedCategory.set(cat.slug)"
                    >
                      <span class="fs-cat-ico"><span class="ms-icon">{{ cat.icon }}</span></span>
                      <span class="fs-cat-name">{{ cat.name }}</span>
                      @if (cat.active_count) {
                        <span class="fs-cat-count">{{ cat.active_count }}</span>
                      }
                      @if (state.selectedCategory() === cat.slug) {
                        <span class="ms-icon fs-check">check</span>
                      }
                    </button>
                  }
                </div>
              </section>
            </div>

            <div class="fs-foot">
              <button type="button" class="fb-btn fb-btn-secondary" (click)="clearAllFilters()">
                Limpiar todo
              </button>
              <button type="button" class="fb-btn fb-btn-primary" (click)="state.filtersModalOpen.set(false)">
                Ver {{ listings().length }} resultados
              </button>
            </div>
          </div>
        </div>
      }

      @if (loading()) {
        <div class="listing-grid">
          @for (s of skeletons; track s) {
            <div class="skeleton-card">
              <div class="sk-img"></div>
              <div class="sk-line short"></div>
              <div class="sk-line"></div>
              <div class="sk-line tiny"></div>
            </div>
          }
        </div>
      } @else if (listings().length === 0) {
        <div class="empty-state fb-card">
          <span class="ms-icon empty-ico">{{ savedOnly() ? 'bookmark' : 'search_off' }}</span>
          <h3>{{ savedOnly() ? 'Aún no tienes artículos guardados' : 'No encontramos publicaciones con esos filtros' }}</h3>
          <p>
            {{ savedOnly()
              ? 'Guarda los artículos que te interesen para seguir su precio y chatear después.'
              : 'Prueba ampliando el radio de búsqueda, cambiando de categoría o limpiando los filtros.' }}
          </p>
          @if (!savedOnly()) {
            <button class="fb-btn fb-btn-primary" (click)="state.resetFilters()">Limpiar filtros</button>
          } @else {
            <a routerLink="/" class="fb-btn fb-btn-primary">Explorar Storeplace</a>
          }
        </div>
      } @else {
        <div class="listing-grid">
          @for (item of listings(); track item.id) {
            <article class="listing-card" (click)="openDetail(item.id)">
              <div class="card-media">
                <img [src]="item.cover_image" [alt]="item.title" loading="lazy" (error)="onImgError($event)" />

                @if (item.is_boosted) {
                  <span class="boost-tag" title="Destacado">
                    <span class="ms-icon">trending_up</span>
                  </span>
                }

                @if (item.status === 'pending') {
                  <span class="status-tag pending">Pendiente</span>
                }

                @if ((item.image_count || 0) > 1) {
                  <span class="photo-count">
                    <span class="ms-icon">photo_library</span> {{ item.image_count }}
                  </span>
                }
              </div>

              <div class="card-body">
                <div class="card-price">
                  @if (item.is_free || item.price === 0) {
                    <span class="free-label">{{ item.listing_type === 'job' ? 'A convenir' : 'Gratis' }}</span>
                  } @else {
                    \${{ item.price | number:'1.0-0' }} <span class="curr">{{ item.currency || 'MXN' }}</span>
                  }
                </div>
                <div class="card-title">{{ item.title }}</div>
                <div class="card-meta">
                  <span>{{ item.city }}</span>
                  @if (item.distance_km !== undefined && item.distance_km < 9000) {
                    <span class="dist-badge"> · {{ formatDistance(item.distance_km) }}</span>
                  }
                </div>
              </div>
            </article>
          }
        </div>
      }

      <!-- Banner de crecimiento: Publicar gratis y Compartir PublicStore -->
      @if (!savedOnly() && !loading()) {
        <section class="publish-cta-banner fb-card" aria-label="Publicar gratis y compartir">
          <div class="pcb-left">
            <span class="pcb-ico" aria-hidden="true"><span class="ms-icon">campaign</span></span>
            <div>
              <h2>Publica gratis en {{ state.city() }}</h2>
              <p>Vende artículos, vehículos, propiedades u ofrece tus servicios sin comisiones. ¡Comparte para que más gente compre y venda!</p>
            </div>
          </div>
          <div class="pcb-actions">
            <button type="button" class="fb-btn fb-btn-secondary" (click)="state.shareApp()">
              <span class="ms-icon" aria-hidden="true">share</span>
              Compartir
            </button>
            <button type="button" class="fb-btn fb-btn-primary" (click)="goPublish()">
              <span class="ms-icon" aria-hidden="true">add_circle</span>
              Publicar gratis
            </button>
          </div>
        </section>
      }

      @if (!savedOnly()) {
        <footer class="feed-legal-footer">
          <span>PublicStore · Storeplace</span>
          <span aria-hidden="true">·</span>
          <a routerLink="/privacidad">Privacidad</a>
          <span aria-hidden="true">·</span>
          <a routerLink="/terminos">Términos</a>
          <span aria-hidden="true">·</span>
          <a routerLink="/eliminar-cuenta">Eliminar cuenta</a>
          <span aria-hidden="true">·</span>
          <a href="mailto:contacto&#64;publicstore.com.mx">Soporte</a>
        </footer>
      }
    </div>
  `,
  styles: [`
    .feed-page { padding: 20px 24px 48px; max-width: 1440px; margin: 0 auto; }
    .geo-banner {
      display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap;
      padding: 14px 18px; margin-bottom: 18px;
      background: linear-gradient(135deg, var(--fb-blue-soft), var(--fb-surface));
      border-color: rgba(13, 148, 136, 0.3);
    }
    .gb-left { display: flex; align-items: center; gap: 12px; flex: 1; min-width: 240px; }
    .gb-ico {
      width: 42px; height: 42px; border-radius: 12px; background: var(--fb-blue); color: #fff;
      display: flex; align-items: center; justify-content: center; flex-shrink: 0;
    }
    .gb-title { font-weight: 700; font-size: 15px; }
    .gb-sub { font-size: 13px; color: var(--fb-text-secondary); margin-top: 2px; }
    .gb-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .dist-badge { color: var(--fb-blue); font-weight: 600; }
    .feed-header {
      display: flex; align-items: center; justify-content: space-between;
      flex-wrap: wrap; gap: 10px; margin-bottom: 16px;
      &.compact-header { margin-bottom: 12px; }
      h1.feed-h1, h2 { margin: 0; font-size: 21px; font-weight: 800; line-height: 1.25; }
      .feed-sub { margin: 3px 0 0; font-size: 13px; color: var(--fb-text-secondary); }
    }
    .active-chips-row {
      display: flex; flex-wrap: wrap; gap: 7px; margin-bottom: 14px;
    }
    .filter-chip {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 5px 11px; border-radius: 999px; cursor: pointer;
      border: 1px solid rgba(15, 118, 110, 0.35);
      background: var(--fb-blue-soft); color: var(--fb-blue);
      font-size: 12px; font-weight: 700;
      .ms-icon { font-size: 14px; }
      &:hover { background: var(--fb-blue); color: #fff; }
      &.chip-clear-all {
        border-color: var(--fb-border); background: var(--fb-surface); color: var(--fb-text-secondary);
        &:hover { background: var(--fb-surface-hover); color: var(--fb-text); }
      }
    }
    .publish-cta-banner {
      margin-top: 24px; padding: 16px 18px;
      display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap;
      background: linear-gradient(135deg, var(--fb-blue-soft), var(--fb-surface));
      border-color: rgba(15, 118, 110, 0.28);
      .pcb-left { display: flex; align-items: center; gap: 12px; flex: 1; min-width: 220px; }
      .pcb-ico {
        width: 42px; height: 42px; border-radius: 12px; flex-shrink: 0;
        background: var(--fb-blue); color: #fff;
        display: flex; align-items: center; justify-content: center;
        .ms-icon { font-size: 22px; }
      }
      h2 { margin: 0 0 2px; font-size: 15.5px; font-weight: 800; color: var(--fb-text); }
      p { margin: 0; font-size: 13px; color: var(--fb-text-secondary); }
      .pcb-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    }
    .feed-legal-footer {
      margin-top: 26px; padding-top: 14px; border-top: 1px solid var(--fb-border);
      display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px;
      font-size: 12.5px; color: var(--fb-text-secondary);
      a { color: var(--fb-blue); font-weight: 600; &:hover { text-decoration: underline; } }
    }
    .feed-actions {
      display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
    }
    .loc-pill {
      display: inline-flex; align-items: center; gap: 5px;
      border: 1px solid var(--fb-border); background: var(--fb-surface); color: var(--fb-blue);
      font-size: 13.5px; font-weight: 600; cursor: pointer; padding: 7px 11px; border-radius: 999px;
      &:hover { background: var(--fb-blue-soft); border-color: rgba(13, 148, 136, 0.35); }
      .ms-icon { font-size: 18px; }
    }
    .filter-trigger-btn {
      display: none; align-items: center; gap: 6px;
      border: 1px solid var(--fb-border); background: var(--fb-surface); color: var(--fb-text);
      font-size: 13.5px; font-weight: 700; cursor: pointer; padding: 7px 13px; border-radius: 999px;
      box-shadow: var(--fb-shadow-sm);
      .ms-icon { font-size: 18px; color: var(--fb-blue); }
      &.has-active {
        background: var(--fb-blue-soft); border-color: rgba(13, 148, 136, 0.45); color: var(--fb-blue);
      }
    }
    .filter-badge {
      min-width: 19px; height: 19px; padding: 0 5px; border-radius: 999px;
      background: var(--fb-blue); color: #fff; font-size: 11px; font-weight: 800;
      display: inline-flex; align-items: center; justify-content: center;
    }

    /* Hoja deslizable de Filtros y Categorías */
    .filters-backdrop {
      position: fixed; inset: 0; background: rgba(15, 23, 42, 0.55);
      backdrop-filter: blur(2px); z-index: 1600;
      display: flex; align-items: flex-end; justify-content: center;
    }
    .filters-sheet {
      width: 100%; max-width: 540px; max-height: 86vh;
      background: var(--fb-surface); color: var(--fb-text);
      border-radius: 20px 20px 0 0;
      display: flex; flex-direction: column; overflow: hidden;
      box-shadow: 0 -10px 30px rgba(15, 23, 42, 0.25);
      animation: fsUp 0.18s ease-out;
    }
    @keyframes fsUp {
      from { transform: translateY(28px); opacity: 0.7; }
      to { transform: translateY(0); opacity: 1; }
    }
    .fs-handle {
      width: 40px; height: 4px; border-radius: 999px;
      background: var(--fb-divider); margin: 10px auto 4px; flex-shrink: 0;
    }
    .fs-head {
      display: flex; align-items: center; justify-content: space-between;
      padding: 8px 16px 12px; border-bottom: 1px solid var(--fb-border); flex-shrink: 0;
    }
    .fs-title-wrap {
      display: flex; align-items: center; gap: 8px;
      .ms-icon { color: var(--fb-blue); font-size: 22px; }
      h3 { margin: 0; font-size: 17px; font-weight: 800; }
    }
    .fs-close {
      width: 34px; height: 34px; border-radius: 50%; border: none;
      background: var(--fb-surface-alt); color: var(--fb-text);
      display: flex; align-items: center; justify-content: center; cursor: pointer;
    }
    .fs-body {
      flex: 1; overflow-y: auto; padding: 14px 16px;
      display: flex; flex-direction: column; gap: 16px;
    }
    .fs-section { display: flex; flex-direction: column; gap: 8px; }
    .fs-label {
      font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.4px;
      color: var(--fb-text-secondary);
    }
    .fs-loc-card {
      width: 100%; display: flex; align-items: center; gap: 10px;
      padding: 11px 12px; border-radius: 12px;
      border: 1px solid var(--fb-border); background: var(--fb-bg);
      color: var(--fb-text); cursor: pointer; text-align: left;
      .ms-icon { color: var(--fb-blue); font-size: 22px; flex-shrink: 0; }
    }
    .fs-loc-meta {
      flex: 1; min-width: 0;
      strong { display: block; font-size: 14px; }
      span { display: block; font-size: 12px; color: var(--fb-text-secondary); }
    }
    .fs-loc-change {
      font-size: 12.5px; font-weight: 700; color: var(--fb-blue);
    }
    .fs-price-row {
      display: flex; align-items: center; gap: 8px;
      .fb-input { flex: 1; min-width: 0; }
      .fs-dash { font-size: 13px; color: var(--fb-text-secondary); font-weight: 600; }
    }
    .fs-cats-list {
      display: flex; flex-direction: column; gap: 4px;
    }
    .fs-cat-row {
      width: 100%; display: flex; align-items: center; gap: 10px;
      padding: 9px 10px; border-radius: 11px; border: 1px solid transparent;
      background: transparent; color: var(--fb-text); font-size: 14px; font-weight: 600;
      cursor: pointer; text-align: left;
      &:hover { background: var(--fb-surface-hover); }
      &.active {
        background: var(--fb-blue-soft); border-color: rgba(13, 148, 136, 0.3); color: var(--fb-blue);
        .fs-cat-ico { background: var(--fb-blue); color: #fff; }
      }
    }
    .fs-cat-ico {
      width: 34px; height: 34px; border-radius: 10px;
      background: var(--fb-surface-alt); color: var(--fb-text-secondary);
      display: flex; align-items: center; justify-content: center; flex-shrink: 0;
      .ms-icon { font-size: 19px; }
    }
    .fs-cat-name { flex: 1; min-width: 0; }
    .fs-cat-count {
      font-size: 11.5px; font-weight: 700; color: var(--fb-text-muted);
      background: var(--fb-surface-alt); padding: 2px 7px; border-radius: 999px;
    }
    .fs-check { font-size: 20px; color: var(--fb-blue); }
    .fs-foot {
      display: grid; grid-template-columns: 1fr 1.4fr; gap: 10px;
      padding: 12px 16px calc(14px + env(safe-area-inset-bottom, 0px));
      border-top: 1px solid var(--fb-border); background: var(--fb-surface); flex-shrink: 0;
    }

    .listing-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(225px, 1fr));
      gap: 16px;
    }
    .listing-card {
      cursor: pointer; display: flex; flex-direction: column; border-radius: 10px;
      transition: transform 0.14s ease;
      &:hover {
        transform: translateY(-2px);
        .card-media img { transform: scale(1.03); }
      }
    }
    .card-media {
      position: relative; aspect-ratio: 1 / 1; border-radius: 10px;
      overflow: hidden; background: var(--fb-surface-alt);
      border: 1px solid var(--fb-border);
      img {
        width: 100%; height: 100%; object-fit: contain; display: block;
        background: var(--fb-surface-alt);
        transition: transform 0.25s ease;
      }
    }
    .boost-tag {
      position: absolute; top: 8px; left: 8px;
      width: 28px; height: 28px; border-radius: 8px;
      background: linear-gradient(135deg, #0d9488, #4f46e5); color: #fff;
      display: inline-flex; align-items: center; justify-content: center;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.28);
      .ms-icon { font-size: 16px; }
    }
    .status-tag {
      position: absolute; bottom: 8px; left: 8px;
      font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 6px;
      &.pending { background: #f59e0b; color: #fff; }
    }
    .photo-count {
      position: absolute; bottom: 8px; right: 8px;
      background: rgba(0, 0, 0, 0.65); color: #fff; font-size: 11px; font-weight: 600;
      padding: 3px 7px; border-radius: 6px; display: inline-flex; align-items: center; gap: 3px;
      .ms-icon { font-size: 13px; }
    }
    .save-fab {
      position: absolute; top: 8px; right: 8px; width: 34px; height: 34px;
      border-radius: 50%; border: none; background: rgba(255, 255, 255, 0.92);
      color: #050505; display: flex; align-items: center; justify-content: center;
      cursor: pointer; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.2);
      .ms-icon { font-size: 19px; }
      &.saved { background: var(--fb-blue); color: #fff; }
      &:hover { transform: scale(1.06); }
    }
    .card-body { padding: 9px 2px 4px; }
    .card-price {
      font-size: 17px; font-weight: 800; line-height: 1.25;
      .curr { font-size: 12px; font-weight: 600; color: var(--fb-text-secondary); }
      .free-label { color: var(--fb-green); }
    }
    .card-title {
      font-size: 14px; font-weight: 500; margin-top: 3px; line-height: 1.3;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
    }
    .card-meta {
      font-size: 12px; color: var(--fb-text-secondary); margin-top: 4px;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .empty-state {
      text-align: center; padding: 56px 24px; max-width: 480px; margin: 32px auto;
      .empty-ico { font-size: 52px; color: var(--fb-text-muted); margin-bottom: 10px; }
      h3 { margin: 0 0 8px; }
      p { margin: 0 0 18px; color: var(--fb-text-secondary); font-size: 14px; }
    }
    .skeleton-card {
      .sk-img { aspect-ratio: 1 / 1; border-radius: 10px; background: var(--fb-surface-alt); animation: pulse 1.3s infinite; }
      .sk-line { height: 14px; border-radius: 6px; background: var(--fb-surface-alt); margin-top: 8px; animation: pulse 1.3s infinite; }
      .sk-line.short { width: 45%; height: 18px; }
      .sk-line.tiny { width: 65%; height: 11px; }
    }
    @keyframes pulse { 0%, 100% { opacity: 0.55; } 50% { opacity: 1; } }
    @media (max-width: 1024px) {
      .filter-trigger-btn { display: none; }
      .feed-header.compact-header .feed-actions { display: none; }
      .feed-header.compact-header { margin-bottom: 10px; }
      .feed-header h1.feed-h1 { font-size: 18px; }
      .feed-page { padding: 14px 14px 40px; }
      .feed-actions { width: 100%; justify-content: space-between; }
    }
    @media (max-width: 560px) {
      .listing-grid { grid-template-columns: repeat(2, 1fr); gap: 10px; }
    }
  `]
})
export class FeedComponent {
  savedOnly = input<boolean>(false);
  listings = signal<Listing[]>([]);
  loading = signal<boolean>(true);
  skeletons = [1, 2, 3, 4, 5, 6, 7, 8];

  constructor(
    public state: MarketplaceStateService,
    private api: ApiService,
    public auth: AuthService,
    private router: Router,
    private route: ActivatedRoute
  ) {
    // Hidratar filtros desde la URL (?category=...&q=...) si alguien abre un enlace compartido
    const qp = this.route.snapshot.queryParamMap;
    if (qp.get('q')) this.state.searchQuery.set(qp.get('q')!);
    if (qp.get('category')) this.state.selectedCategory.set(qp.get('category')!);
    if (qp.get('minPrice')) this.state.minPrice.set(qp.get('minPrice')!);
    if (qp.get('maxPrice')) this.state.maxPrice.set(qp.get('maxPrice')!);
    if (qp.get('condition')) this.state.condition.set(qp.get('condition')!);
    if (qp.get('sort')) this.state.sortBy.set(qp.get('sort')!);

    let lastFilterKey = '';
    effect(() => {
      const isSavedMode = this.savedOnly();
      const feedTick = this.state.feedRefreshTick();
      const userTick = this.state.userDataRefreshTick();
      if (isSavedMode) {
        if (!this.auth.isLoggedIn()) {
          this.listings.set([]);
          this.loading.set(false);
          return;
        }
        const key = `saved:${this.auth.isLoggedIn()}`;
        const silent = lastFilterKey === key && (feedTick > 0 || userTick > 0);
        lastFilterKey = key;
        this.loadSaved(silent);
      } else {
        const filters = {
          q: this.state.searchQuery(),
          category: this.state.selectedCategory(),
          minPrice: this.state.minPrice(),
          maxPrice: this.state.maxPrice(),
          condition: this.state.condition(),
          sort: this.state.sortBy(),
          lat: this.state.lat(),
          lng: this.state.lng(),
          radiusKm: this.state.radiusKm() > 0 ? this.state.radiusKm() : '',
        };
        const key = JSON.stringify(filters);
        const silent = lastFilterKey === key && feedTick > 0;
        if (lastFilterKey !== key) {
          const queryParams: Record<string, string | null> = {
            q: filters.q || null,
            category: filters.category && filters.category !== 'all' ? filters.category : null,
            minPrice: filters.minPrice || null,
            maxPrice: filters.maxPrice || null,
            condition: filters.condition && filters.condition !== 'all' ? filters.condition : null,
            sort: filters.sort && filters.sort !== 'recommended' ? filters.sort : null,
          };
          this.router.navigate([], {
            relativeTo: this.route,
            queryParams,
            replaceUrl: true,
          });
        }
        lastFilterKey = key;
        this.loadFeed(filters, silent);
      }
    });
  }

  activeFilterChips = computed(() => {
    const chips: Array<{ key: string; label: string }> = [];
    const q = this.state.searchQuery().trim();
    if (q) chips.push({ key: 'q', label: `Búsqueda: "${q}"` });

    const slug = this.state.selectedCategory();
    if (slug && slug !== 'all') {
      const cat = this.state.categories().find((c) => c.slug === slug);
      chips.push({ key: 'category', label: `Categoría: ${cat?.name || slug}` });
    }

    if (this.state.minPrice() || this.state.maxPrice()) {
      const min = this.state.minPrice() ? `$${this.state.minPrice()}` : '$0';
      const max = this.state.maxPrice() ? `$${this.state.maxPrice()}` : '∞';
      chips.push({ key: 'price', label: `Precio: ${min} - ${max}` });
    }

    const cond = this.state.condition();
    if (cond && cond !== 'all') {
      const labels: Record<string, string> = {
        new: 'Nuevo',
        used_like_new: 'Como nuevo',
        used_good: 'Buen estado',
        used_fair: 'Aceptable',
      };
      chips.push({ key: 'condition', label: `Estado: ${labels[cond] || cond}` });
    }

    const sort = this.state.sortBy();
    if (sort && sort !== 'recommended') {
      const sortLabels: Record<string, string> = {
        newest: 'Más recientes',
        price_asc: 'Menor precio',
        price_desc: 'Mayor precio',
        distance: 'Más cercanos',
      };
      chips.push({ key: 'sort', label: `Orden: ${sortLabels[sort] || sort}` });
    }
    return chips;
  });

  clearSingleFilter(key: string) {
    if (key === 'q') this.state.searchQuery.set('');
    else if (key === 'category') this.state.selectedCategory.set('all');
    else if (key === 'price') {
      this.state.minPrice.set('');
      this.state.maxPrice.set('');
    } else if (key === 'condition') this.state.condition.set('all');
    else if (key === 'sort') this.state.sortBy.set('recommended');
  }

  goPublish() {
    if (!this.auth.isLoggedIn()) {
      this.auth.openAuthModal('login');
      return;
    }
    this.router.navigateByUrl('/create');
  }

  openLocationFromFilters() {
    this.state.filtersModalOpen.set(false);
    this.state.locationModalOpen.set(true);
  }

  clearAllFilters() {
    this.state.resetFilters();
    this.state.filtersModalOpen.set(false);
  }

  pageTitle(): string {
    const slug = this.state.selectedCategory();
    if (slug === 'all') return 'Selecciones de hoy';
    const cat = this.state.categories().find((c) => c.slug === slug);
    return cat ? cat.name : 'Selecciones de hoy';
  }

  private loadFeed(filters: Record<string, any>, silent = false) {
    if (!silent) this.loading.set(true);
    this.api.getFeed(filters).subscribe({
      next: (res) => {
        this.listings.set(res.listings);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
      },
    });
  }

  private loadSaved(silent = false) {
    if (!silent) this.loading.set(true);
    this.api.getSavedListings().subscribe({
      next: (res) => {
        this.listings.set(res.listings);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
      },
    });
  }

  openDetail(id: string) {
    this.router.navigate(['/item', id]);
  }

  onImgError(event: Event) {
    const img = event.target as HTMLImageElement;
    if (!img || img.dataset['fallbackApplied']) return;
    img.dataset['fallbackApplied'] = '1';
    img.src = 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600&fit=crop';
  }

  async activateGps() {
    const loc = await this.state.detectCurrentLocation(true);
    if (loc) {
      this.state.sortBy.set('distance');
    }
  }

  formatDistance(km: number): string {
    if (km < 1) return 'a menos de 1 km';
    if (km < 10) return `a ${km.toFixed(1)} km`;
    return `a ${Math.round(km)} km`;
  }

  toggleSave(event: Event, item: Listing) {
    event.stopPropagation();
    if (!this.auth.isLoggedIn()) {
      this.auth.openAuthModal();
      return;
    }
    this.api.toggleSaveListing(item.id).subscribe({
      next: (res) => {
        item.is_saved = res.saved;
        if (this.savedOnly() && !res.saved) {
          this.listings.update((list) => list.filter((x) => x.id !== item.id));
        }
        this.state.showToast(
          res.saved ? 'Guardado en tus favoritos.' : 'Eliminado de guardados.',
          'info'
        );
      },
    });
  }
}
