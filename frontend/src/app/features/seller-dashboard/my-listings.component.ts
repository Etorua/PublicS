import { Component, OnInit, effect, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { MarketplaceStateService } from '../../core/marketplace-state.service';
import { Listing, STATUS_LABELS } from '../../core/models';
import { SoldModalComponent, SoldTarget } from '../../shared/sold-modal.component';

@Component({
  selector: 'app-my-listings',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, SoldModalComponent],
  template: `
    <div class="seller-page">
      <div class="page-head">
        <div>
          <h1>Tus publicaciones</h1>
          <p>Administra tus artículos, compártelos en redes y revisa el estado antifraude con PublicStore Guard.</p>
        </div>
        <div class="head-actions">
          @if (auth.isLoggedIn() && listings().length > 0) {
            <button
              type="button"
              class="fb-btn fb-btn-secondary"
              [disabled]="scanningAll()"
              (click)="rescanAll()"
            >
              <span class="ms-icon">shield</span>
              {{ scanningAll() ? 'Escaneando...' : 'Escanear con bot' }}
            </button>
          }
          <a routerLink="/seller/insights" class="fb-btn fb-btn-secondary">
            <span class="ms-icon">analytics</span> Ver estadísticas
          </a>
          <a routerLink="/create" class="fb-btn fb-btn-primary">
            <span class="ms-icon">add</span> Crear publicación
          </a>
        </div>
      </div>

      @if (!auth.isLoggedIn()) {
        <div class="gate fb-card">
          <span class="ms-icon">grid_view</span>
          <h3>Inicia sesión para administrar tus publicaciones</h3>
          <button class="fb-btn fb-btn-primary" (click)="auth.openAuthModal()">Iniciar sesión</button>
        </div>
      } @else if (loading()) {
        <div class="gate fb-card">Cargando tus publicaciones...</div>
      } @else if (listings().length === 0) {
        <div class="gate fb-card">
          <span class="ms-icon">inventory_2</span>
          <h3>Todavía no has publicado ningún artículo</h3>
          <p>Crea tu primera publicación con fotos y empieza a recibir mensajes hoy mismo.</p>
          <a routerLink="/create" class="fb-btn fb-btn-primary">Publicar ahora</a>
        </div>
      } @else {
        <!-- Filtros rápidos de estado -->
        <div class="status-pills">
          <button [class.active]="filterStatus() === 'all'" (click)="filterStatus.set('all')">Todas ({{ listings().length }})</button>
          <button [class.active]="filterStatus() === 'active'" (click)="filterStatus.set('active')">Disponibles</button>
          <button [class.active]="filterStatus() === 'pending'" (click)="filterStatus.set('pending')">Pendientes</button>
          <button [class.active]="filterStatus() === 'sold'" (click)="filterStatus.set('sold')">Vendidas</button>
          @if (flaggedCount() > 0) {
            <button class="pill-warn" [class.active]="filterStatus() === 'flagged'" (click)="filterStatus.set('flagged')">
              <span class="ms-icon" style="font-size:15px">policy</span>
              Revisión antifraude ({{ flaggedCount() }})
            </button>
          }
        </div>

        <div class="listings-list">
          @for (item of filteredListings(); track item.id) {
            <div class="listing-card-wrap fb-card" [class.flagged-card]="item.moderation_status && item.moderation_status !== 'approved'">
              <div class="listing-row">
                <a [routerLink]="['/item', item.id]" class="lr-thumb">
                  <img [src]="item.cover_image || 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=300'" alt="" />
                  @if (item.is_boosted) {
                    <span class="lr-boost-dot" title="Campaña de alcance activa">
                      <span class="ms-icon">trending_up</span>
                    </span>
                  }
                </a>

                <div class="lr-info">
                  <div class="lr-top">
                    <a [routerLink]="['/item', item.id]" class="lr-title">{{ item.title }}</a>
                    <span class="fb-badge" [ngClass]="'fb-badge-' + item.status">
                      {{ statusLabels[item.status] || item.status }}
                    </span>
                    @if (!item.moderation_status || item.moderation_status === 'approved') {
                      <span class="fb-badge guard-ok" title="Revisada por PublicStore Guard">
                        <span class="ms-icon" style="font-size:14px">verified_user</span> Verificada
                      </span>
                    } @else if (item.moderation_status === 'under_review') {
                      <span class="fb-badge guard-review">
                        <span class="ms-icon" style="font-size:14px">policy</span> En revisión ({{ item.fraud_score || 0 }}/100)
                      </span>
                    } @else {
                      <span class="fb-badge guard-rejected">
                        <span class="ms-icon" style="font-size:14px">gpp_bad</span> Bloqueada ({{ item.fraud_score || 0 }}/100)
                      </span>
                    }
                    @if (item.is_boosted) {
                      <span class="fb-badge fb-badge-boost">Impulsado activo</span>
                    }
                  </div>

                  <div class="lr-price">
                    {{ (item.is_free || item.price === 0)
                      ? (item.listing_type === 'job' ? 'Sueldo a convenir' : 'Gratis')
                      : ('$' + (item.price | number:'1.0-0') + ' ' + item.currency) }}
                    <span> · {{ item.city }} · Publicado {{ item.created_at | date:'mediumDate' }}</span>
                  </div>

                  <div class="lr-metrics">
                    <span><span class="ms-icon">visibility</span> {{ item.impressions || 0 }} impresiones</span>
                    <span><span class="ms-icon">ads_click</span> {{ item.clicks || 0 }} clics</span>
                    <span><span class="ms-icon">bookmark</span> {{ item.saves || 0 }} guardados</span>
                    <span><span class="ms-icon">chat</span> {{ item.chats_count || 0 }} chats</span>
                  </div>
                </div>

                <div class="lr-actions">
                  @if (item.moderation_status && item.moderation_status !== 'approved') {
                    <button class="fb-btn fb-btn-primary" (click)="openFixModal(item)">
                      <span class="ms-icon">edit</span> Corregir anuncio
                    </button>
                    <button class="fb-btn fb-btn-secondary" title="Re-escanear con PublicStore Guard" (click)="rescanOne(item)">
                      <span class="ms-icon">shield</span>
                    </button>
                  } @else if (item.status === 'active') {
                    @if (state.boostsEnabled) {
                      <button class="fb-btn fb-btn-boost" (click)="state.openBoostModal(item)">
                        <span class="ms-icon">trending_up</span>
                        {{ item.is_boosted ? 'Ampliar alcance' : 'Impulsar' }}
                      </button>
                    } @else {
                      <button type="button" class="fb-btn fb-btn-soft" (click)="shareListing(item)">
                        <span class="ms-icon">share</span>
                        Compartir
                      </button>
                    }
                    <button class="fb-btn fb-btn-soft" (click)="openSoldModal(item)">
                      Marcar vendido
                    </button>
                    <button class="fb-btn fb-btn-secondary" (click)="changeStatus(item, 'pending')">
                      Pendiente
                    </button>
                    <button class="fb-btn fb-btn-secondary" title="Renovar en el feed" (click)="renew(item)">
                      <span class="ms-icon">refresh</span>
                    </button>
                  } @else if (item.status === 'pending' || item.status === 'sold' || item.status === 'paused') {
                    <button class="fb-btn fb-btn-soft" (click)="changeStatus(item, 'active')">
                      Marcar disponible
                    </button>
                  }
                  <button class="fb-btn fb-btn-danger" title="Eliminar publicación" (click)="deleteItem(item)">
                    <span class="ms-icon">delete</span>
                  </button>
                </div>
              </div>

              @if (item.moderation_status && item.moderation_status !== 'approved') {
                <div class="guard-detail" [ngClass]="'gd-' + item.moderation_status">
                  <div class="gd-title">
                    <span class="ms-icon">{{ item.moderation_status === 'rejected' ? 'gpp_bad' : 'policy' }}</span>
                    <strong>PublicStore Guard · Motivos detectados según nuestras políticas:</strong>
                  </div>
                  @if (item.moderation_summary) {
                    <p>{{ item.moderation_summary }}</p>
                  }
                  @if (item.moderation_flags?.length) {
                    <ul>
                      @for (f of item.moderation_flags; track f.code) {
                        <li><strong>{{ f.policy }}:</strong> {{ f.message }}</li>
                      }
                    </ul>
                  }
                </div>
              }
            </div>
          }
        </div>
      }

      <!-- Modal rápido para corregir una publicación retenida por PublicStore Guard -->
      @if (fixTarget(); as ft) {
        <div class="fb-modal-backdrop" (click)="fixTarget.set(null)">
          <div class="fb-modal fix-modal" (click)="$event.stopPropagation()">
            <div class="fm-head">
              <div>
                <h3>Corregir publicación</h3>
                <p>Al guardar, PublicStore Guard volverá a revisar el anuncio automáticamente.</p>
              </div>
              <button class="fb-btn-icon" (click)="fixTarget.set(null)">
                <span class="ms-icon">close</span>
              </button>
            </div>
            <div class="fm-body">
              <div class="fm-field">
                <label>Título</label>
                <input class="fb-input" [(ngModel)]="fixTitle" />
              </div>
              <div class="fm-field">
                <label>Precio (MXN)</label>
                <input class="fb-input" type="number" min="0" [(ngModel)]="fixPrice" />
              </div>
              <div class="fm-field">
                <label>Descripción</label>
                <textarea class="fb-textarea" rows="4" [(ngModel)]="fixDescription"></textarea>
              </div>
            </div>
            <div class="fm-foot">
              <button class="fb-btn fb-btn-secondary" (click)="fixTarget.set(null)">Cancelar</button>
              <button class="fb-btn fb-btn-primary" [disabled]="savingFix()" (click)="saveFix()">
                <span class="ms-icon">shield</span>
                {{ savingFix() ? 'Revisando...' : 'Guardar y re-revisar' }}
              </button>
            </div>
          </div>
        </div>
      }

      <app-sold-modal
        [target]="soldTarget()"
        (cancelled)="soldTarget.set(null)"
        (confirmed)="onSoldConfirmed($event)"
      ></app-sold-modal>
    </div>
  `,
  styles: [`
    .seller-page { padding: 22px 24px 48px; max-width: 1180px; margin: 0 auto; }
    .page-head {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; flex-wrap: wrap;
      margin-bottom: 18px;
      h1 { margin: 0 0 4px; font-size: 24px; font-weight: 800; }
      p { margin: 0; font-size: 14px; color: var(--fb-text-secondary); }
      .head-actions { display: flex; gap: 8px; flex-wrap: wrap; }
    }
    .gate {
      text-align: center; padding: 52px 24px; max-width: 460px; margin: 40px auto;
      .ms-icon { font-size: 48px; color: var(--fb-blue); margin-bottom: 10px; }
      h3 { margin: 0 0 8px; }
      p { color: var(--fb-text-secondary); font-size: 14px; margin: 0 0 18px; }
    }
    .status-pills {
      display: flex; gap: 8px; margin-bottom: 16px; flex-wrap: wrap;
      button {
        display: inline-flex; align-items: center; gap: 5px;
        border: 1px solid var(--fb-border); background: var(--fb-surface); color: var(--fb-text);
        padding: 7px 14px; border-radius: 999px; font-size: 13px; font-weight: 600; cursor: pointer;
        &.active { background: var(--fb-blue-soft); color: var(--fb-blue); border-color: var(--fb-blue); }
        &.pill-warn { color: #b45309; border-color: rgba(217, 119, 6, 0.45); background: var(--fb-amber-soft); }
      }
    }
    .listings-list { display: flex; flex-direction: column; gap: 12px; }
    .listing-card-wrap { padding: 14px; &.flagged-card { border-color: rgba(217, 119, 6, 0.45); } }
    .listing-row { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
    .lr-thumb {
      position: relative; width: 92px; height: 92px; border-radius: 10px; overflow: hidden; flex-shrink: 0;
      img { width: 100%; height: 100%; object-fit: cover; }
      .lr-boost-dot {
        position: absolute; bottom: 5px; right: 5px; width: 26px; height: 26px; border-radius: 8px;
        background: linear-gradient(135deg, #0d9488, #4f46e5); color: #fff;
        display: flex; align-items: center; justify-content: center;
        .ms-icon { font-size: 15px; }
      }
    }
    .lr-info { flex: 1; min-width: 240px; }
    .lr-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 4px; }
    .lr-title { font-size: 16px; font-weight: 700; &:hover { text-decoration: underline; } }
    .guard-ok { background: var(--fb-blue-soft); color: var(--fb-blue); }
    .guard-review { background: var(--fb-amber-soft); color: #b45309; }
    .guard-rejected { background: var(--fb-red-soft); color: var(--fb-red); }
    .lr-price {
      font-size: 15px; font-weight: 700; margin-bottom: 8px;
      span { font-size: 13px; font-weight: 400; color: var(--fb-text-secondary); }
    }
    .lr-metrics {
      display: flex; flex-wrap: wrap; gap: 14px; font-size: 13px; color: var(--fb-text-secondary);
      > span { display: inline-flex; align-items: center; gap: 4px; }
      .ms-icon { font-size: 16px; color: var(--fb-blue); }
    }
    .lr-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .guard-detail {
      margin-top: 12px; padding: 11px 13px; border-radius: 10px; font-size: 12.5px;
      border: 1px solid var(--fb-border);
      &.gd-under_review { background: var(--fb-amber-soft); border-color: rgba(217, 119, 6, 0.35); color: #92400e; }
      &.gd-rejected { background: var(--fb-red-soft); border-color: rgba(225, 29, 72, 0.35); color: #9f1239; }
      .gd-title { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; .ms-icon { font-size: 18px; } }
      p { margin: 0 0 6px; line-height: 1.4; }
      ul { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 3px; line-height: 1.4; }
    }
    .fix-modal { max-width: 500px; overflow: hidden; }
    .fm-head {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;
      padding: 16px 18px; border-bottom: 1px solid var(--fb-border);
      h3 { margin: 0 0 2px; font-size: 17px; }
      p { margin: 0; font-size: 12.5px; color: var(--fb-text-secondary); }
    }
    .fm-body { padding: 16px 18px; display: flex; flex-direction: column; gap: 12px; }
    .fm-field label { display: block; font-size: 13px; font-weight: 700; margin-bottom: 5px; }
    .fm-foot {
      display: flex; justify-content: flex-end; gap: 8px;
      padding: 12px 18px; border-top: 1px solid var(--fb-border);
    }
  `]
})
export class MyListingsComponent implements OnInit {
  listings = signal<Listing[]>([]);
  loading = signal(true);
  scanningAll = signal(false);
  filterStatus = signal<'all' | 'active' | 'pending' | 'sold' | 'flagged'>('all');
  soldTarget = signal<SoldTarget | null>(null);
  fixTarget = signal<Listing | null>(null);
  savingFix = signal(false);
  fixTitle = '';
  fixPrice = 0;
  fixDescription = '';
  statusLabels = STATUS_LABELS;

  constructor(
    private api: ApiService,
    public auth: AuthService,
    public state: MarketplaceStateService
  ) {
    effect(() => {
      const tick = this.state.userDataRefreshTick();
      if (tick > 0 && this.auth.isLoggedIn()) {
        this.load(true);
      }
    });
  }

  ngOnInit() {
    if (this.auth.isLoggedIn()) {
      this.load();
    } else {
      this.loading.set(false);
    }
  }

  load(silent = false) {
    if (!silent) this.loading.set(true);
    this.api.getMyListings().subscribe({
      next: (res) => {
        this.listings.set(res.listings);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  flaggedCount(): number {
    return this.listings().filter((l) => l.moderation_status && l.moderation_status !== 'approved').length;
  }

  filteredListings(): Listing[] {
    const f = this.filterStatus();
    if (f === 'all') return this.listings();
    if (f === 'flagged') {
      return this.listings().filter((l) => l.moderation_status && l.moderation_status !== 'approved');
    }
    return this.listings().filter((l) => l.status === f);
  }

  rescanAll() {
    this.scanningAll.set(true);
    this.api.rescanMyListings().subscribe({
      next: (res) => {
        this.scanningAll.set(false);
        this.load();
        const flagged = res.under_review + res.rejected;
        this.state.showToast(
          flagged > 0
            ? `PublicStore Guard revisó ${res.scanned} publicaciones: ${res.approved} aprobadas y ${flagged} con alertas.`
            : `PublicStore Guard revisó ${res.scanned} publicaciones: ¡todas cumplen nuestras políticas!`,
          flagged > 0 ? 'info' : 'success'
        );
      },
      error: () => {
        this.scanningAll.set(false);
        this.state.showToast('No se pudo ejecutar el escaneo antifraude.', 'error');
      },
    });
  }

  rescanOne(item: Listing) {
    this.api.rescanListing(item.id).subscribe({
      next: (res) => {
        this.listings.update((list) =>
          list.map((l) => (l.id === item.id ? { ...l, ...res.listing } : l))
        );
        this.state.showToast(
          res.moderation.status === 'approved'
            ? '¡PublicStore Guard aprobó tu publicación! Ya está disponible.'
            : `Sigue retenida (${res.moderation.score}/100). Edita los puntos señalados.`,
          res.moderation.status === 'approved' ? 'success' : 'info'
        );
      },
    });
  }

  openFixModal(item: Listing) {
    this.fixTarget.set(item);
    this.fixTitle = item.title;
    this.fixPrice = Number(item.price || 0);
    this.fixDescription = item.description || '';
  }

  saveFix() {
    const item = this.fixTarget();
    if (!item) return;
    const fd = new FormData();
    fd.append('title', this.fixTitle.trim());
    fd.append('price', String(this.fixPrice));
    fd.append('description', this.fixDescription.trim());

    this.savingFix.set(true);
    this.api.updateListing(item.id, fd).subscribe({
      next: (res) => {
        this.savingFix.set(false);
        this.fixTarget.set(null);
        this.listings.update((list) =>
          list.map((l) => (l.id === item.id ? { ...l, ...res.listing } : l))
        );
        const mod = res.moderation;
        if (mod?.status === 'approved') {
          this.state.showToast('¡Publicación aprobada por PublicStore Guard y reactivada en Storeplace!', 'success');
        } else {
          this.state.showToast(
            `PublicStore Guard aún detecta alertas (${mod?.score || 0}/100). Revisa los motivos señalados.`,
            'error'
          );
        }
      },
      error: () => {
        this.savingFix.set(false);
        this.state.showToast('Error al guardar cambios.', 'error');
      },
    });
  }

  openSoldModal(item: Listing) {
    this.soldTarget.set({ listingId: item.id, title: item.title });
  }

  onSoldConfirmed(ev: { listingId: string }) {
    this.soldTarget.set(null);
    this.listings.update((list) =>
      list.map((l) => (l.id === ev.listingId ? { ...l, status: 'sold' } : l))
    );
  }

  changeStatus(item: Listing, status: string) {
    this.api.updateListingStatus(item.id, { status }).subscribe({
      next: () => {
        this.listings.update((list) =>
          list.map((l) => (l.id === item.id ? { ...l, status: status as any } : l))
        );
        this.state.showToast(`Publicación marcada como ${STATUS_LABELS[status] || status}.`, 'success');
      },
      error: (err) => {
        this.state.showToast(err.error?.error || 'No se pudo cambiar el estado.', 'error');
      },
    });
  }

  renew(item: Listing) {
    this.api.updateListingStatus(item.id, { renew: true }).subscribe({
      next: () => this.state.showToast('¡Publicación renovada en los primeros lugares!', 'success'),
    });
  }

  shareListing(item: Listing) {
    this.api.trackShare(item.id).subscribe({ error: () => {} });
    this.state.shareListing(item);
  }

  async deleteItem(item: Listing) {
    const ok = await this.state.askConfirm({
      title: '¿Eliminar publicación?',
      message: `Se dará de baja "${item.title}" y dejará de aparecer en Storeplace.`,
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar',
      tone: 'danger',
      icon: 'delete_forever',
    });
    if (!ok) return;
    this.api.updateListingStatus(item.id, { status: 'deleted' }).subscribe({
      next: () => {
        this.listings.update((list) => list.filter((l) => l.id !== item.id));
        this.state.showToast('Publicación eliminada.', 'info');
      },
    });
  }
}
