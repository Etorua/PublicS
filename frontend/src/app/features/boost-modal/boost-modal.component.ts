import { Component, effect, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { MarketplaceStateService } from '../../core/marketplace-state.service';
import { PRESET_CITIES } from '../../core/models';

@Component({
  selector: 'app-boost-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    @if (state.boostTargetListing(); as listing) {
      <div class="fb-modal-backdrop" (click)="state.closeBoostModal()">
        <div class="fb-modal boost-modal" (click)="$event.stopPropagation()">
          <div class="bm-head">
            <div class="bm-title">
              <span class="bm-ico"><span class="ms-icon">rocket_launch</span></span>
              <div>
                <h2>Impulsar publicación</h2>
                <p>Compra alcance para mostrar tu producto a miles de compradores interesados.</p>
              </div>
            </div>
            <button class="fb-btn-icon" (click)="state.closeBoostModal()">
              <span class="ms-icon">close</span>
            </button>
          </div>

          <div class="bm-body">
            <!-- Resumen del producto -->
            <div class="bm-listing">
              <img [src]="listing.cover_image || listing.images?.[0]?.url || 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=160'" alt="" />
              <div>
                <div class="bml-title">{{ listing.title }}</div>
                <div class="bml-price">
                  {{ listing.is_free ? 'Gratis' : ('$' + (listing.price | number:'1.0-0') + ' ' + listing.currency) }}
                  · {{ listing.city }}
                </div>
              </div>
            </div>

            <!-- 1. Presupuesto diario ($5 a $300 MXN) y Duración -->
            <div class="bm-sec">
              <div class="sec-title">1. Elige tu plan diario (desde \$5 hasta \$300 MXN/día)</div>
              <div class="presets">
                @for (p of budgetPresets; track p.daily) {
                  <button
                    type="button"
                    class="preset-card"
                    [class.active]="dailyBudget === p.daily"
                    (click)="selectPreset(p.daily, p.days)"
                  >
                    <div class="pc-amt">\${{ p.daily }}/día</div>
                    <div class="pc-sub">{{ p.label }}</div>
                  </button>
                }
              </div>

              <div class="slider-box">
                <div class="sb-top">
                  <span>Presupuesto diario personalizado</span>
                  <strong>\${{ dailyBudget }} MXN / día</strong>
                </div>
                <input
                  type="range"
                  min="5"
                  max="300"
                  step="5"
                  [(ngModel)]="dailyBudget"
                  (ngModelChange)="refreshEstimate()"
                  class="range-slider"
                />
                <div class="sb-ticks">
                  <span>\$5/día</span>
                  <span>\$50/día</span>
                  <span>\$150/día</span>
                  <span>\$300/día</span>
                </div>
              </div>

              <div class="two-col mt-8">
                <div class="field">
                  <label>Presupuesto por día (\$5 – \$300)</label>
                  <input
                    type="number"
                    class="fb-input"
                    min="5"
                    max="300"
                    [(ngModel)]="dailyBudget"
                    (ngModelChange)="onDailyInput($event)"
                  />
                </div>
                <div class="field">
                  <label>Duración (días)</label>
                  <select class="fb-select" [(ngModel)]="durationDays" (ngModelChange)="refreshEstimate()">
                    <option [ngValue]="1">1 día (Prueba rápida)</option>
                    <option [ngValue]="3">3 días</option>
                    <option [ngValue]="5">5 días (Popular)</option>
                    <option [ngValue]="7">7 días (Recomendado)</option>
                    <option [ngValue]="14">14 días</option>
                    <option [ngValue]="30">30 días</option>
                  </select>
                </div>
              </div>
            </div>

            <!-- Resultados estimados y prioridad en el feed -->
            <div class="estimate-card">
              <div class="est-title">
                <span class="ms-icon">insights</span> Alcance estimado y prioridad en el feed
              </div>
              <div class="priority-pill">
                <span class="ms-icon">trending_up</span>
                <span>
                  <strong>{{ dailyBudget >= 150 ? 'Top · Primeros lugares' : dailyBudget >= 50 ? 'Prioridad Alta' : 'Impulso Estándar' }}</strong>
                  · Las publicaciones impulsadas salen primero ordenadas de mayor a menor presupuesto diario.
                </span>
              </div>
              <div class="est-grid">
                <div>
                  <span>Alcance total estimado</span>
                  <strong>{{ est().total_reach_min | number }} – {{ est().total_reach_max | number }} personas</strong>
                </div>
                <div>
                  <span>Alcance diario aprox.</span>
                  <strong>{{ est().daily_reach_min | number }} – {{ est().daily_reach_max | number }} / día</strong>
                </div>
                <div>
                  <span>Clics estimados</span>
                  <strong>{{ est().estimated_clicks_min | number }} – {{ est().estimated_clicks_max | number }}</strong>
                </div>
              </div>
            </div>

            <!-- 2. Método de pago -->
            <div class="bm-sec">
              <div class="sec-title">2. Método de pago</div>
              <div class="pay-methods">
                <label class="pay-opt" [class.active]="paymentMethod === 'wallet'">
                  <input type="radio" name="pm" value="wallet" [(ngModel)]="paymentMethod" />
                  <div>
                    <strong>Crédito publicitario</strong>
                    <span>Disponible: \${{ auth.user()?.wallet_balance | number:'1.2-2' }} MXN</span>
                  </div>
                </label>

                <label class="pay-opt" [class.active]="paymentMethod === 'card_simulated'">
                  <input type="radio" name="pm" value="card_simulated" [(ngModel)]="paymentMethod" />
                  <div>
                    <strong>Tarjeta / Mercado Pago</strong>
                    <span>Subtotal + IVA 16% · Pago seguro</span>
                  </div>
                </label>
              </div>

              @if (paymentMethod === 'card_simulated') {
                <div class="card-form">
                  <div class="field">
                    <label>Número de tarjeta</label>
                    <input class="fb-input" [(ngModel)]="cardNumber" placeholder="4242 4242 4242 4242" maxlength="19" />
                  </div>
                  <div class="two-col">
                    <div class="field">
                      <label>Vencimiento</label>
                      <input class="fb-input" [(ngModel)]="cardExpiry" placeholder="12/28" maxlength="5" />
                    </div>
                    <div class="field">
                      <label>CVV</label>
                      <input class="fb-input" [(ngModel)]="cardCvv" placeholder="123" maxlength="4" />
                    </div>
                  </div>
                </div>
              }
            </div>

            @if (errorMsg()) {
              <div class="err-banner">{{ errorMsg() }}</div>
            }
          </div>

          <div class="bm-foot">
            <div class="total-wrap">
              @if (paymentMethod === 'wallet') {
                <span>\${{ dailyBudget }} MXN/día × {{ durationDays }} {{ durationDays === 1 ? 'día' : 'días' }} (Crédito publicitario)</span>
                <strong>Total: \${{ totalBudget() | number:'1.2-2' }} MXN</strong>
              } @else {
                <span>Subtotal \${{ totalBudget() | number:'1.2-2' }} + IVA 16% \${{ (totalBudget() * 0.16) | number:'1.2-2' }}</span>
                <strong>Total a cobrar: \${{ (totalBudget() * 1.16) | number:'1.2-2' }} MXN</strong>
              }
            </div>
            <div class="foot-btns">
              <button class="fb-btn fb-btn-secondary" (click)="state.closeBoostModal()">Cancelar</button>
              <button class="fb-btn fb-btn-boost" [disabled]="submitting()" (click)="confirmPurchase()">
                <span class="ms-icon">bolt</span>
                {{ submitting() ? 'Activando campaña...' : 'Pagar e impulsar ahora' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    .boost-modal { max-width: 620px; overflow: hidden; display: flex; flex-direction: column; }
    .bm-head {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;
      padding: 16px 20px; border-bottom: 1px solid var(--fb-border);
      .bm-title { display: flex; gap: 12px; align-items: center; }
      .bm-ico {
        width: 42px; height: 42px; border-radius: 12px;
        background: linear-gradient(135deg, #0d9488, #4f46e5); color: #fff;
        display: flex; align-items: center; justify-content: center; flex-shrink: 0;
      }
      h2 { margin: 0 0 2px; font-size: 18px; }
      p { margin: 0; font-size: 12px; color: var(--fb-text-secondary); }
    }
    .bm-body { padding: 16px 20px; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; }
    .bm-listing {
      display: flex; align-items: center; gap: 12px; padding: 10px;
      background: var(--fb-bg); border-radius: 10px; border: 1px solid var(--fb-border);
      img { width: 52px; height: 52px; border-radius: 8px; object-fit: cover; }
      .bml-title { font-weight: 700; font-size: 14px; }
      .bml-price { font-size: 13px; color: var(--fb-text-secondary); }
    }
    .sec-title { font-size: 14px; font-weight: 700; margin-bottom: 10px; }
    .priority-pill {
      display: flex; align-items: flex-start; gap: 8px;
      padding: 8px 10px; border-radius: 8px; margin-bottom: 10px;
      background: rgba(13, 148, 136, 0.1); color: var(--fb-text); font-size: 12px; line-height: 1.4;
      .ms-icon { font-size: 18px; color: var(--fb-blue); flex-shrink: 0; }
    }
    .presets { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; margin-bottom: 12px; }
    .preset-card {
      border: 1.5px solid var(--fb-border); background: var(--fb-surface); color: var(--fb-text);
      border-radius: 10px; padding: 9px 4px; cursor: pointer; text-align: center;
      &.active { border-color: var(--fb-blue); background: var(--fb-blue-soft); color: var(--fb-blue); }
      .pc-amt { font-weight: 800; font-size: 13px; }
      .pc-sub { font-size: 10px; color: var(--fb-text-secondary); margin-top: 2px; }
    }
    .slider-box {
      background: var(--fb-bg); border: 1px solid var(--fb-border); border-radius: 10px; padding: 10px 12px;
      .sb-top { display: flex; justify-content: space-between; font-size: 12px; strong { color: var(--fb-blue); font-size: 14px; } }
      .sb-ticks { display: flex; justify-content: space-between; font-size: 11px; color: var(--fb-text-muted); margin-top: 4px; }
    }
    .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .field label { display: block; font-size: 12px; font-weight: 600; margin-bottom: 5px; }
    .mt-8 { margin-top: 10px; }
    .checkbox-row { display: flex; align-items: center; gap: 8px; font-size: 13px; cursor: pointer; }
    .range-slider { width: 100%; accent-color: var(--fb-blue); margin-top: 8px; }
    .estimate-card {
      background: linear-gradient(135deg, rgba(13, 148, 136, 0.1), rgba(79, 70, 229, 0.12));
      border: 1px solid rgba(79, 70, 229, 0.28); border-radius: 12px; padding: 14px;
      .est-title { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; color: var(--fb-purple); margin-bottom: 6px; }
      .city-pop-line {
        display: inline-flex; align-items: center; gap: 6px; font-size: 12px;
        color: var(--fb-text-secondary); margin-bottom: 10px;
        .ms-icon { font-size: 16px; color: var(--fb-blue); }
      }
      .auto-geo-pill {
        display: inline-flex; align-items: center; gap: 6px; font-size: 13px;
        background: var(--fb-surface); padding: 6px 10px; border-radius: 8px;
        border: 1px solid var(--fb-border); margin-bottom: 6px;
        .ms-icon { font-size: 17px; color: var(--fb-blue); }
      }
      .geo-note { margin: 0 0 10px; font-size: 11px; color: var(--fb-text-secondary); line-height: 1.4; }
      .est-grid {
        display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px;
        span { display: block; font-size: 11px; color: var(--fb-text-secondary); }
        strong { font-size: 14px; }
      }
    }
    .pay-methods { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .pay-opt {
      display: flex; align-items: flex-start; gap: 8px; padding: 10px 12px;
      border: 1.5px solid var(--fb-border); border-radius: 10px; cursor: pointer;
      &.active { border-color: var(--fb-blue); background: var(--fb-blue-soft); }
      strong { display: block; font-size: 13px; }
      span { font-size: 11px; color: var(--fb-text-secondary); }
    }
    .card-form { margin-top: 12px; display: flex; flex-direction: column; gap: 10px; padding: 12px; background: var(--fb-bg); border-radius: 10px; }
    .err-banner { background: var(--fb-red-soft); color: var(--fb-red); padding: 10px 12px; border-radius: 8px; font-size: 13px; font-weight: 600; }
    .bm-foot {
      display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;
      padding: 14px 20px; border-top: 1px solid var(--fb-border); background: var(--fb-surface);
      .total-wrap { span { display: block; font-size: 11px; color: var(--fb-text-secondary); } strong { font-size: 19px; } }
      .foot-btns { display: flex; gap: 8px; }
    }
    @media (max-width: 600px) {
      .presets { grid-template-columns: repeat(2, 1fr); }
      .est-grid, .pay-methods { grid-template-columns: 1fr; }
    }
  `]
})
export class BoostModalComponent {
  budgetPresets = [
    { daily: 5, days: 3, label: 'Económico' },
    { daily: 20, days: 5, label: 'Básico' },
    { daily: 50, days: 5, label: 'Popular' },
    { daily: 150, days: 7, label: 'Pro' },
    { daily: 300, days: 7, label: 'Máximo' },
  ];

  dailyBudget = 20;
  durationDays = 5;
  targetCity = 'Ciudad de México';
  targetLat = 19.4326;
  targetLng = -99.1332;
  targetRadiusKm = 40;
  isNationwide = false;

  paymentMethod: 'wallet' | 'card_simulated' = 'wallet';
  cardNumber = '4242 4242 4242 4242';
  cardExpiry = '12/28';
  cardCvv = '424';

  cities = PRESET_CITIES;
  submitting = signal(false);
  errorMsg = signal('');
  est = signal<{
    city_audience: number;
    total_reach_min: number;
    total_reach_max: number;
    daily_reach_min: number;
    daily_reach_max: number;
    estimated_clicks_min: number;
    estimated_clicks_max: number;
  }>({
    city_audience: 950000,
    total_reach_min: 1000,
    total_reach_max: 2600,
    daily_reach_min: 200,
    daily_reach_max: 520,
    estimated_clicks_min: 70,
    estimated_clicks_max: 338,
  });

  constructor(
    public state: MarketplaceStateService,
    public auth: AuthService,
    private api: ApiService,
    private router: Router
  ) {
    effect(() => {
      const target = this.state.boostTargetListing();
      if (target) {
        this.errorMsg.set('');
        this.targetCity = target.city || 'Ciudad de México';
        this.targetLat = target.lat || 19.4326;
        this.targetLng = target.lng || -99.1332;
        this.refreshEstimate();
      }
    });
  }

  totalBudget(): number {
    const d = Math.min(300, Math.max(5, Number(this.dailyBudget) || 5));
    return d * Math.max(1, Number(this.durationDays) || 1);
  }

  onDailyInput(val: number) {
    if (val > 300) this.dailyBudget = 300;
    this.refreshEstimate();
  }

  selectPreset(daily: number, days: number) {
    this.dailyBudget = daily;
    this.durationDays = days;
    this.refreshEstimate();
  }

  onCityChange(cityName: string) {
    const c = this.cities.find((x) => x.name === cityName);
    if (c) {
      this.targetLat = c.lat;
      this.targetLng = c.lng;
    }
    this.refreshEstimate();
  }

  refreshEstimate() {
    const total = this.totalBudget();
    const city = this.state.boostTargetListing()?.city || this.targetCity;
    this.api.estimateBoost(total, this.durationDays, city).subscribe({
      next: (res) => this.est.set(res),
    });
  }

  confirmPurchase() {
    const listing = this.state.boostTargetListing();
    if (!listing) return;
    if (this.dailyBudget < 5 || this.dailyBudget > 300) {
      this.errorMsg.set('El presupuesto diario debe estar entre $5 y $300 MXN por día.');
      return;
    }
    this.errorMsg.set('');
    this.submitting.set(true);

    const last4 = this.cardNumber.replace(/\D/g, '').slice(-4) || '4242';

    this.api
      .createBoost({
        listing_id: listing.id,
        budget_total: this.totalBudget(),
        duration_days: Number(this.durationDays),
        target_city: this.targetCity,
        target_lat: this.targetLat,
        target_lng: this.targetLng,
        target_radius_km: Number(this.targetRadiusKm),
        is_nationwide: this.isNationwide,
        payment_method: this.paymentMethod,
        card_last4: last4,
      })
      .subscribe({
        next: (res) => {
          this.submitting.set(false);
          this.auth.updateWalletBalance(res.wallet_balance);
          this.state.closeBoostModal();
          this.state.showToast(
            `¡Impulso activado! Recibo ${res.payment.receipt_code}. Tu publicación ya tiene prioridad en el feed.`,
            'success'
          );
          this.router.navigateByUrl('/seller/boosts');
        },
        error: (err) => {
          this.submitting.set(false);
          this.errorMsg.set(err.error?.error || 'No se pudo procesar el pago.');
        },
      });
  }
}
