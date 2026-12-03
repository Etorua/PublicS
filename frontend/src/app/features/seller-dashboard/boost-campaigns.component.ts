import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { MarketplaceStateService } from '../../core/marketplace-state.service';
import { BoostCampaign, Listing, PaymentTransaction, PRESET_CITIES } from '../../core/models';

@Component({
  selector: 'app-boost-campaigns',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="boosts-page">
      <div class="page-head">
        <div>
          <h1>Publicaciones impulsadas</h1>
          <p>Administra tus campañas de alcance, edita presupuestos, pausa o detén tus publicaciones impulsadas.</p>
        </div>
      </div>

      @if (!auth.isLoggedIn()) {
        <div class="gate fb-card">
          <span class="ms-icon">rocket_launch</span>
          <h3>Inicia sesión para administrar tus publicaciones impulsadas</h3>
          <button class="fb-btn fb-btn-primary" (click)="auth.openAuthModal('login')">Iniciar sesión</button>
        </div>
      } @else {
        <!-- Tabla de publicaciones impulsadas -->
        <section class="sec-block">
          <div class="sec-head-row">
            <h2>Tus campañas de impulso ({{ filteredCampaigns().length }})</h2>
            <div class="table-filters">
              <div class="filter-search">
                <span class="ms-icon">search</span>
                <input
                  type="text"
                  placeholder="Buscar publicación..."
                  [ngModel]="searchTerm()"
                  (ngModelChange)="searchTerm.set($event)"
                />
              </div>

              <div class="filter-select-wrap">
                <span class="ms-icon">filter_list</span>
                <select
                  class="filter-select"
                  [ngModel]="campaignFilter()"
                  (ngModelChange)="campaignFilter.set($event)"
                >
                  <option value="all">Todas ({{ campaigns().length }})</option>
                  <option value="active">Activas</option>
                  <option value="paused">Pausadas</option>
                  <option value="ended">Finalizadas / Detenidas</option>
                </select>
              </div>
            </div>
          </div>

          <div class="fb-card table-wrap">
            @if (filteredCampaigns().length === 0) {
              <div class="empty-box">
                <p>No tienes publicaciones impulsadas aquí todavía. Elige una publicación desde <strong>Tus publicaciones</strong> y haz clic en <strong>Impulsar</strong> para que aparezca en esta tabla.</p>
                <a routerLink="/seller/listings" class="fb-btn fb-btn-soft">
                  <span class="ms-icon">sell</span> Ir a Tus publicaciones
                </a>
              </div>
            } @else {
              <table class="campaigns-table">
                <thead>
                  <tr>
                    <th>Publicación</th>
                    <th>Estado</th>
                    <th>Presupuesto</th>
                    <th>Alcance est.</th>
                    <th title="Solo personas únicas que vieron la publicación">Gente alcanzada</th>
                    <th>Impresiones</th>
                    <th>Clics</th>
                    <th>Finaliza</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  @for (c of filteredCampaigns(); track c.id) {
                    <tr>
                      <td>
                        <div class="tbl-prod">
                          <img
                            [src]="c.listing_image || fallbackThumb"
                            (error)="onImgError($event)"
                            alt=""
                          />
                          <div class="tp-info">
                            <a [routerLink]="['/item', c.listing_id]" class="tp-title">{{ c.listing_title }}</a>
                            <div class="tp-geo">
                              <span class="ms-icon">location_on</span>
                              {{ c.target_city }}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span class="fb-badge" [ngClass]="badgeClass(c.status)">{{ statusText(c.status) }}</span>
                      </td>
                      <td class="budget-cell">
                        <div class="bc-top">
                          <strong>\${{ c.budget_spent | number:'1.2-2' }}</strong>
                          <span>/ \${{ c.budget_total | number:'1.0-0' }}</span>
                          <span class="bc-pct">{{ spentPercent(c) }}%</span>
                        </div>
                        <div class="bar-track">
                          <div class="bar-fill" [style.width.%]="spentPercent(c)"></div>
                        </div>
                      </td>
                      <td class="nowrap">
                        <strong>{{ c.estimated_reach_min | number }} – {{ c.estimated_reach_max | number }}</strong>
                      </td>
                      <td class="nowrap">
                        <strong class="reached-val">{{ (c.people_reached || 0) | number }}</strong>
                        <span class="reached-sub">solo vistas</span>
                      </td>
                      <td><strong>{{ c.impressions_delivered | number }}</strong></td>
                      <td><strong>{{ c.clicks_delivered | number }}</strong></td>
                      <td class="nowrap">{{ c.ends_at | date:'mediumDate' }}</td>
                      <td>
                        <div class="tbl-actions">
                          <button class="fb-btn fb-btn-soft btn-xs" (click)="openEditModal(c)" title="Editar campaña">
                            <span class="ms-icon">edit</span> Editar
                          </button>
                          @if (c.status === 'active') {
                            <button class="fb-btn fb-btn-secondary btn-icon-xs" (click)="setStatus(c, 'paused')" title="Pausar campaña">
                              <span class="ms-icon">pause</span>
                            </button>
                            <button class="fb-btn fb-btn-danger btn-icon-xs" (click)="setStatus(c, 'cancelled')" title="Detener campaña">
                              <span class="ms-icon">stop</span>
                            </button>
                          } @else if (c.status === 'paused') {
                            <button class="fb-btn fb-btn-primary btn-icon-xs" (click)="setStatus(c, 'active')" title="Reanudar campaña">
                              <span class="ms-icon">play_arrow</span>
                            </button>
                            <button class="fb-btn fb-btn-danger btn-icon-xs" (click)="setStatus(c, 'cancelled')" title="Detener campaña">
                              <span class="ms-icon">stop</span>
                            </button>
                          }
                        </div>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            }
          </div>
        </section>
      }

      <!-- Modal de edición de campaña -->
      @if (editingCampaign(); as ec) {
        <div class="fb-modal-backdrop" (click)="closeEditModal()">
          <div class="fb-modal edit-cmp-modal" (click)="$event.stopPropagation()">
            <div class="em-head">
              <div>
                <h2>Editar campaña de alcance</h2>
                <p>{{ ec.listing_title }}</p>
              </div>
              <button class="fb-btn-icon" (click)="closeEditModal()">
                <span class="ms-icon">close</span>
              </button>
            </div>

            <div class="em-body">
              <div class="two-col">
                <div class="field">
                  <label>Presupuesto diario (\$5 – \$300 MXN)</label>
                  <input
                    type="number"
                    class="fb-input"
                    min="5"
                    max="300"
                    [(ngModel)]="editDailyBudget"
                    (ngModelChange)="refreshEditEstimate()"
                  />
                </div>
                <div class="field">
                  <label>Duración (días)</label>
                  <select class="fb-select" [(ngModel)]="editDays" (ngModelChange)="refreshEditEstimate()">
                    <option [ngValue]="1">1 día</option>
                    <option [ngValue]="3">3 días</option>
                    <option [ngValue]="5">5 días</option>
                    <option [ngValue]="7">7 días</option>
                    <option [ngValue]="14">14 días</option>
                    <option [ngValue]="30">30 días</option>
                  </select>
                </div>
              </div>

              <input
                type="range"
                min="5"
                max="300"
                step="5"
                [(ngModel)]="editDailyBudget"
                (ngModelChange)="refreshEditEstimate()"
                class="range-slider"
              />

              <div class="budget-diff-box">
                <div>
                  <span>Nuevo presupuesto total: <strong>\${{ editTotalBudget() | number:'1.2-2' }} MXN</strong></span>
                  <span class="sub">Consumido hasta ahora: \${{ ec.budget_spent | number:'1.2-2' }} MXN</span>
                </div>
                @if (editBudgetDelta() > 0) {
                  <span class="delta-pill charge">Se descontarán \${{ editBudgetDelta() | number:'1.2-2' }} de tu saldo</span>
                } @else if (editBudgetDelta() < 0) {
                  <span class="delta-pill refund">Se reembolsarán \${{ -editBudgetDelta() | number:'1.2-2' }} a tu saldo</span>
                } @else {
                  <span class="delta-pill neutral">Sin cargo adicional</span>
                }
              </div>

              <div class="field">
                <label>Estado de la campaña</label>
                <select class="fb-select" [(ngModel)]="editStatus">
                  <option value="active">Activa</option>
                  <option value="paused">Pausada</option>
                  <option value="cancelled">Detenida</option>
                </select>
              </div>

              <div class="est-mini">
                <span class="ms-icon">insights</span>
                <span>
                  Alcance estimado:
                  <strong>{{ editEstimate().total_reach_min | number }} – {{ editEstimate().total_reach_max | number }} personas</strong>
                </span>
              </div>

              @if (editError()) {
                <div class="err-box">{{ editError() }}</div>
              }
            </div>

            <div class="em-foot">
              <button class="fb-btn fb-btn-secondary" (click)="closeEditModal()">Cancelar</button>
              <button class="fb-btn fb-btn-primary" [disabled]="savingEdit()" (click)="saveCampaignEdit()">
                <span class="ms-icon">save</span>
                {{ savingEdit() ? 'Guardando...' : 'Guardar cambios' }}
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    .boosts-page { padding: 22px 24px 48px; max-width: 1240px; margin: 0 auto; }
    .page-head {
      display: flex; justify-content: space-between; align-items: center; gap: 14px; flex-wrap: wrap;
      margin-bottom: 18px;
      h1 { margin: 0 0 4px; font-size: 24px; font-weight: 800; }
      p { margin: 0; font-size: 14px; color: var(--fb-text-secondary); }
    }
    .balance-pill {
      display: flex; align-items: center; gap: 10px; padding: 10px 14px;
      transition: border-color 0.15s ease;
      &:hover { border-color: var(--fb-blue); }
      .ms-icon { color: var(--fb-blue); font-size: 24px; }
      .bp-lbl { display: block; font-size: 11px; color: var(--fb-text-secondary); }
      strong { font-size: 15px; }
      .bp-link { font-size: 12px; font-weight: 700; color: var(--fb-blue); margin-left: 6px; }
    }
    .gate {
      text-align: center; padding: 52px 24px; max-width: 460px; margin: 40px auto;
      .ms-icon { font-size: 48px; color: var(--fb-purple); margin-bottom: 10px; }
    }
    .quick-launch {
      padding: 16px 18px; margin-bottom: 22px;
      display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap;
      .ql-text {
        h3 { margin: 0 0 3px; font-size: 16px; }
        p { margin: 0; font-size: 13px; color: var(--fb-text-secondary); }
      }
      .ql-row { display: flex; gap: 10px; flex: 1; min-width: 280px; max-width: 560px; select { flex: 1; min-width: 200px; } }
    }
    .sec-block {
      margin-bottom: 26px;
      h2 { margin: 0 0 12px; font-size: 18px; font-weight: 700; }
    }
    .sec-head-row {
      display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
      margin-bottom: 12px;
      h2 { margin: 0; }
    }
    .table-filters {
      display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
    }
    .filter-search {
      display: flex; align-items: center; gap: 6px;
      background: var(--fb-surface); border: 1px solid var(--fb-border);
      border-radius: 8px; padding: 0 10px; height: 36px; min-width: 210px;
      .ms-icon { font-size: 18px; color: var(--fb-text-secondary); }
      input {
        border: none; background: transparent; color: var(--fb-text); outline: none;
        font-size: 13px; width: 100%;
      }
      &:focus-within { border-color: var(--fb-blue); }
    }
    .filter-select-wrap {
      display: inline-flex; align-items: center; gap: 6px;
      background: var(--fb-surface); border: 1px solid var(--fb-border);
      border-radius: 8px; padding: 0 10px; height: 36px;
      .ms-icon { font-size: 18px; color: var(--fb-blue); }
      &:focus-within { border-color: var(--fb-blue); }
    }
    .filter-select {
      border: none; background: transparent; color: var(--fb-text);
      font-size: 13px; font-weight: 600; outline: none; cursor: pointer; padding-right: 4px;
    }
    .empty-box { padding: 28px; text-align: center; color: var(--fb-text-secondary); font-size: 14px; }
    .campaigns-table {
      th { white-space: nowrap; }
      tbody tr:hover { background: var(--fb-surface-hover); }
    }
    .tbl-prod {
      display: flex; align-items: center; gap: 10px; min-width: 210px;
      img {
        width: 44px; height: 44px; border-radius: 8px; object-fit: cover; flex-shrink: 0;
        background: var(--fb-surface-alt); border: 1px solid var(--fb-border);
      }
      .tp-info { min-width: 0; }
      .tp-title {
        font-weight: 700; font-size: 13px; display: block; max-width: 200px;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        &:hover { text-decoration: underline; }
      }
      .tp-geo {
        font-size: 11px; color: var(--fb-text-secondary); display: flex; align-items: center; gap: 4px; margin-top: 2px;
        .ms-icon { font-size: 14px; }
      }
    }
    .budget-cell {
      min-width: 145px;
      .bc-top {
        display: flex; align-items: baseline; gap: 4px; font-size: 12px; margin-bottom: 5px;
        span { color: var(--fb-text-secondary); }
        .bc-pct { margin-left: auto; font-weight: 700; color: var(--fb-blue); }
      }
      .bar-track { height: 6px; border-radius: 999px; background: var(--fb-surface-alt); overflow: hidden; }
      .bar-fill { height: 100%; background: linear-gradient(90deg, #0d9488, #4f46e5); border-radius: 999px; transition: width 0.3s ease; }
    }
    .tbl-actions { display: flex; gap: 6px; align-items: center; flex-wrap: nowrap; }
    .btn-xs { padding: 5px 9px; font-size: 12px; .ms-icon { font-size: 15px; } }
    .btn-icon-xs { width: 30px; height: 30px; padding: 0; .ms-icon { font-size: 17px; } }
    .nowrap { white-space: nowrap; }
    .reached-val { color: var(--fb-blue); display: block; }
    .reached-sub { display: block; font-size: 10px; color: var(--fb-text-muted); }
    .muted-txt { color: var(--fb-text-muted); }
    .btn-sm { padding: 6px 12px; font-size: 12px; }
    .table-wrap { overflow-x: auto; padding: 6px 14px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th { text-align: left; padding: 11px 8px; border-bottom: 1px solid var(--fb-border); color: var(--fb-text-secondary); }
    td { padding: 12px 8px; border-bottom: 1px solid var(--fb-border); vertical-align: middle; }
    code { background: var(--fb-bg); padding: 2px 6px; border-radius: 5px; font-size: 12px; }
    @media (max-width: 900px) {
      .top-cards { grid-template-columns: 1fr; }
    }
    .edit-cmp-modal { max-width: 540px; overflow: hidden; }
    .em-head {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;
      padding: 16px 20px; border-bottom: 1px solid var(--fb-border);
      h2 { margin: 0 0 3px; font-size: 18px; }
      p { margin: 0; font-size: 13px; color: var(--fb-text-secondary); }
    }
    .em-body { padding: 16px 20px; display: flex; flex-direction: column; gap: 12px; }
    .em-foot {
      display: flex; justify-content: flex-end; gap: 8px;
      padding: 14px 20px; border-top: 1px solid var(--fb-border);
    }
    .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .field label { display: block; font-size: 12px; font-weight: 600; margin-bottom: 5px; }
    .range-slider { width: 100%; accent-color: var(--fb-blue); }
    .checkbox-row { display: flex; align-items: center; gap: 8px; font-size: 13px; cursor: pointer; }
    .budget-diff-box {
      background: var(--fb-bg); border: 1px solid var(--fb-border); border-radius: 10px;
      padding: 10px 12px; display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;
      font-size: 13px;
      .sub { display: block; font-size: 11px; color: var(--fb-text-secondary); margin-top: 2px; }
    }
    .delta-pill {
      font-size: 11px; font-weight: 700; padding: 4px 8px; border-radius: 999px;
      &.charge { background: var(--fb-amber-soft); color: #b45309; }
      &.refund { background: var(--fb-green-soft); color: var(--fb-green); }
      &.neutral { background: var(--fb-surface-alt); color: var(--fb-text-secondary); }
    }
    .est-mini {
      display: flex; align-items: center; gap: 8px; font-size: 13px;
      background: var(--fb-blue-soft); color: var(--fb-blue); padding: 10px 12px; border-radius: 10px;
      .ms-icon { font-size: 18px; }
      .est-pop-sub { font-size: 11px; color: var(--fb-text-secondary); margin-top: 2px; }
    }
    .err-box {
      background: var(--fb-red-soft); color: var(--fb-red); padding: 10px 12px;
      border-radius: 8px; font-size: 13px; font-weight: 600;
    }
  `]
})
export class BoostCampaignsComponent implements OnInit {
  campaigns = signal<BoostCampaign[]>([]);
  campaignFilter = signal<'all' | 'active' | 'paused' | 'ended'>('all');
  searchTerm = signal<string>('');
  payments = signal<PaymentTransaction[]>([]);
  walletBalance = signal<number>(0);
  myActiveListings = signal<Listing[]>([]);
  selectedListingId = '';
  fallbackThumb = 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=160&fit=crop';
  cities = PRESET_CITIES;

  // Estado del modal de edición
  editingCampaign = signal<BoostCampaign | null>(null);
  savingEdit = signal(false);
  editError = signal('');
  editDailyBudget = 20;
  editDays = 5;
  editCity = 'Ciudad de México';
  editLat = 19.4326;
  editLng = -99.1332;
  editRadiusKm = 40;
  editIsNationwide = false;
  editStatus: 'active' | 'paused' | 'cancelled' = 'active';
  editEstimate = signal<{ city_audience: number; total_reach_min: number; total_reach_max: number }>({
    city_audience: 950000,
    total_reach_min: 1000,
    total_reach_max: 2600,
  });

  constructor(
    private api: ApiService,
    public auth: AuthService,
    public state: MarketplaceStateService
  ) {}

  ngOnInit() {
    if (this.auth.isLoggedIn()) {
      this.loadAll();
    }
  }

  loadAll() {
    this.api.getMyBoosts().subscribe({
      next: (res) => {
        this.campaigns.set(res.campaigns);
        this.payments.set(res.payments);
        this.walletBalance.set(res.wallet_balance);
        this.auth.updateWalletBalance(res.wallet_balance);
      },
    });

    this.api.getMyListings().subscribe({
      next: (res) => {
        const active = res.listings.filter((l) => l.status === 'active');
        this.myActiveListings.set(active);
        if (active.length > 0 && !this.selectedListingId) {
          this.selectedListingId = active[0].id;
        }
      },
    });
  }

  quickTopup(amount: number) {
    this.api.topupWallet(amount).subscribe({
      next: (res) => {
        this.walletBalance.set(res.wallet_balance);
        this.auth.updateWalletBalance(res.wallet_balance);
        this.state.showToast(`Se agregaron $${amount} MXN a tu saldo (Recibo ${res.receipt_code}).`, 'success');
        this.loadAll();
      },
    });
  }

  launchSelected() {
    const found = this.myActiveListings().find((l) => l.id === this.selectedListingId);
    if (found) {
      this.state.openBoostModal(found);
    }
  }

  setStatus(c: BoostCampaign, status: 'active' | 'paused' | 'cancelled') {
    this.api.updateBoostStatus(c.id, status).subscribe({
      next: () => {
        this.campaigns.update((list) => list.map((x) => (x.id === c.id ? { ...x, status } : x)));
        this.state.showToast('Estado de campaña actualizado.', 'success');
      },
    });
  }

  openEditModal(c: BoostCampaign) {
    this.editError.set('');
    this.editingCampaign.set(c);
    this.editDays = Math.max(1, Number(c.duration_days) || 5);
    const computedDaily = Math.round(Number(c.budget_total) / this.editDays);
    this.editDailyBudget = Math.min(300, Math.max(5, computedDaily));
    this.editCity = c.target_city || 'Ciudad de México';
    this.editLat = Number(c.target_lat) || 19.4326;
    this.editLng = Number(c.target_lng) || -99.1332;
    this.editRadiusKm = Number(c.target_radius_km) || 40;
    this.editIsNationwide = Boolean(c.is_nationwide);
    this.editStatus = c.status === 'completed' ? 'active' : (c.status as 'active' | 'paused' | 'cancelled');
    this.refreshEditEstimate();
  }

  closeEditModal() {
    this.editingCampaign.set(null);
    this.editError.set('');
  }

  editTotalBudget(): number {
    const d = Math.min(300, Math.max(5, Number(this.editDailyBudget) || 5));
    return d * Math.max(1, Number(this.editDays) || 1);
  }

  editBudgetDelta(): number {
    const ec = this.editingCampaign();
    if (!ec) return 0;
    return Number((this.editTotalBudget() - Number(ec.budget_total)).toFixed(2));
  }

  onEditCityChange(cityName: string) {
    const found = this.cities.find((x) => x.name === cityName);
    if (found) {
      this.editLat = found.lat;
      this.editLng = found.lng;
    }
  }

  refreshEditEstimate() {
    const city = this.editingCampaign()?.target_city || this.editCity;
    this.api
      .estimateBoost(this.editTotalBudget(), this.editDays, city)
      .subscribe({
        next: (res) => this.editEstimate.set(res),
      });
  }

  saveCampaignEdit() {
    const ec = this.editingCampaign();
    if (!ec) return;
    this.editError.set('');
    this.savingEdit.set(true);

    this.api
      .updateBoost(ec.id, {
        budget_total: this.editTotalBudget(),
        duration_days: Number(this.editDays),
        target_city: this.editCity,
        target_lat: this.editLat,
        target_lng: this.editLng,
        target_radius_km: Number(this.editRadiusKm),
        is_nationwide: this.editIsNationwide,
        status: this.editStatus,
      })
      .subscribe({
        next: (res) => {
          this.savingEdit.set(false);
          this.walletBalance.set(res.wallet_balance);
          this.auth.updateWalletBalance(res.wallet_balance);
          this.closeEditModal();
          this.state.showToast('¡Campaña actualizada correctamente!', 'success');
          this.loadAll();
        },
        error: (err) => {
          this.savingEdit.set(false);
          this.editError.set(err.error?.error || 'No se pudieron guardar los cambios.');
        },
      });
  }

  filteredCampaigns(): BoostCampaign[] {
    const f = this.campaignFilter();
    const q = this.searchTerm().trim().toLowerCase();
    return this.campaigns().filter((c) => {
      const matchStatus =
        f === 'all'
          ? true
          : f === 'ended'
            ? c.status === 'completed' || c.status === 'cancelled'
            : c.status === f;
      const matchText = !q || (c.listing_title || '').toLowerCase().includes(q);
      return matchStatus && matchText;
    });
  }

  onImgError(event: Event) {
    const img = event.target as HTMLImageElement;
    if (img && img.src !== this.fallbackThumb) {
      img.src = this.fallbackThumb;
    }
  }

  spentPercent(c: BoostCampaign): number {
    if (!c.budget_total) return 0;
    return Math.min(100, Math.round((Number(c.budget_spent) / Number(c.budget_total)) * 100));
  }

  badgeClass(status: string): string {
    if (status === 'active') return 'fb-badge-boost';
    if (status === 'paused') return 'fb-badge-pending';
    if (status === 'completed') return 'fb-badge-active';
    return 'fb-badge-paused';
  }

  statusText(status: string): string {
    if (status === 'active') return 'Activa';
    if (status === 'paused') return 'Pausada';
    if (status === 'completed') return 'Completada';
    return 'Detenida';
  }
}
