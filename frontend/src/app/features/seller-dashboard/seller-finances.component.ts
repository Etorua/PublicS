import { Component, OnInit, effect, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { MarketplaceStateService } from '../../core/marketplace-state.service';
import { PaymentTransaction, SavedCard } from '../../core/models';

@Component({
  selector: 'app-seller-finances',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="finances-page">
      <div class="page-head">
        <div>
          <h1>Finanzas</h1>
          <p>Consulta tu crédito publicitario, agrega saldo de forma segura con Mercado Pago y revisa tus pagos.</p>
        </div>
        <a routerLink="/seller/boosts" class="fb-btn fb-btn-soft">
          <span class="ms-icon">trending_up</span> Ir a Publicaciones impulsadas
        </a>
      </div>

      @if (!auth.isLoggedIn()) {
        <div class="gate fb-card">
          <span class="ms-icon">account_balance_wallet</span>
          <h3>Inicia sesión para ver tus finanzas</h3>
          <button class="fb-btn fb-btn-primary" (click)="auth.openAuthModal('login')">Iniciar sesión</button>
        </div>
      } @else {
        <!-- Resumen superior: Crédito publicitario + Recarga con Mercado Pago -->
        <div class="fin-top-grid">
          <div class="balance-card fb-card">
            <div class="bc-head">
              <div>
                <div class="bc-label">Crédito publicitario disponible</div>
                <div class="bc-val">\${{ walletBalance() | number:'1.2-2' }} <span>MXN</span></div>
              </div>
              <span class="bc-ico"><span class="ms-icon">account_balance_wallet</span></span>
            </div>

            <div class="bc-stats">
              <div>
                <span>Invertido en campañas</span>
                <strong>\${{ totalBoostSpent() | number:'1.2-2' }} MXN</strong>
              </div>
              <div>
                <span>Tarjetas guardadas</span>
                <strong>{{ cards().length }}</strong>
              </div>
              <div>
                <span>Movimientos</span>
                <strong>{{ payments().length }}</strong>
              </div>
            </div>

            <div class="fintech-note">
              <span class="ms-icon">shield</span>
              <span>
                Saldo exclusivo para impulsar tus publicaciones dentro de PublicStore. No es transferible ni retirable en efectivo.
              </span>
            </div>
          </div>

          <div class="topup-card fb-card">
            <div class="tc-head">
              <h3>Agregar saldo para alcance</h3>
              <span class="gw-pill" [class.live]="billingConfig()?.gateway_live">
                {{ billingConfig()?.gateway_mode === 'mercadopago_mx' ? 'Mercado Pago activo' : 'Modo pruebas' }}
              </span>
            </div>
            <p>Paga de forma segura con tarjeta, SPEI, OXXO o saldo de Mercado Pago (desde \$10 MXN).</p>

            <div class="quick-amounts">
              @for (amt of quickAmounts; track amt) {
                <button
                  type="button"
                  class="amt-pill"
                  [class.active]="topupAmount === amt"
                  (click)="topupAmount = amt"
                >
                  +\${{ amt }}
                </button>
              }
            </div>

            <div class="topup-form">
              <div class="field">
                <label>Crédito a abonar (\$ MXN)</label>
                <input type="number" class="fb-input" min="10" max="50000" [(ngModel)]="topupAmount" />
              </div>

              <div class="field">
                <label>Método de pago</label>
                <select class="fb-select" [(ngModel)]="paymentChannel">
                  <option value="mercadopago">Mercado Pago (Tarjeta, SPEI, OXXO)</option>
                  <option value="card">Tarjeta crédito / débito</option>
                  <option value="spei">Transferencia SPEI</option>
                  <option value="oxxo">OXXO Pay (efectivo)</option>
                </select>
              </div>
            </div>

            @if (paymentChannel === 'card') {
              <div class="field mt-8">
                <label>Tarjeta seleccionada</label>
                <select class="fb-select" [(ngModel)]="selectedCardLast4">
                  @if (cards().length === 0) {
                    <option value="4242">Tarjeta •••• 4242</option>
                  } @else {
                    @for (card of cards(); track card.id) {
                      <option [value]="card.last4">
                        {{ card.brand }} •••• {{ card.last4 }} {{ card.is_default ? '(Predeterminada)' : '' }}
                      </option>
                    }
                  }
                </select>
              </div>
            }

            <!-- Desglose transparente MXN + IVA 16% -->
            <div class="tax-breakdown">
              <div><span>Crédito publicitario</span><strong>\${{ subtotalCalc() | number:'1.2-2' }} MXN</strong></div>
              <div><span>IVA (16%)</span><strong>\${{ ivaCalc() | number:'1.2-2' }} MXN</strong></div>
              <div class="tb-total"><span>Total a pagar</span><strong>\${{ totalCalc() | number:'1.2-2' }} MXN</strong></div>
            </div>

            <button class="fb-btn fb-btn-primary topup-btn" [disabled]="addingFunds()" (click)="addFunds()">
              <span class="ms-icon">payments</span>
              {{
                addingFunds()
                  ? 'Conectando con Mercado Pago...'
                  : (billingConfig()?.gateway_mode === 'mercadopago_mx'
                      ? ('Pagar $' + (totalCalc() | number:'1.2-2') + ' MXN con Mercado Pago')
                      : ('Pagar $' + (totalCalc() | number:'1.2-2') + ' MXN'))
              }}
            </button>
          </div>
        </div>

        <!-- Métodos de pago / Tarjetas guardadas -->
        <section class="sec-block">
          <div class="sec-head">
            <div>
              <h2>Tarjetas guardadas ({{ cards().length }})</h2>
              <p>Tus pagos se procesan con cifrado seguro; nunca almacenamos el número completo ni el CVV.</p>
            </div>
            <button class="fb-btn fb-btn-primary" (click)="cardModalOpen.set(true)">
              <span class="ms-icon">add</span> Agregar tarjeta
            </button>
          </div>

          @if (cards().length === 0) {
            <div class="empty-cards fb-card">
              <span class="ms-icon">credit_card</span>
              <p>Aún no tienes tarjetas guardadas. También puedes pagar directo en Mercado Pago con tarjeta, SPEI u OXXO.</p>
              <button class="fb-btn fb-btn-soft" (click)="cardModalOpen.set(true)">
                <span class="ms-icon">add_card</span> Agregar tarjeta
              </button>
            </div>
          } @else {
            <div class="cards-grid">
              @for (card of cards(); track card.id) {
                <div class="credit-card fb-card" [class.is-default]="card.is_default">
                  <div class="cc-top">
                    <span class="cc-brand">{{ card.brand }}</span>
                    @if (card.is_default) {
                      <span class="fb-badge fb-badge-active">Predeterminada</span>
                    }
                  </div>
                  <div class="cc-number">•••• •••• •••• {{ card.last4 }}</div>
                  <div class="cc-meta">
                    <div>
                      <span>Titular</span>
                      <strong>{{ card.holder_name }}</strong>
                    </div>
                    <div>
                      <span>Vence</span>
                      <strong>{{ card.exp_month }}/{{ card.exp_year.slice(-2) }}</strong>
                    </div>
                  </div>
                  <div class="cc-actions">
                    @if (!card.is_default) {
                      <button class="fb-btn fb-btn-soft btn-xs" (click)="makeDefault(card)">
                        Usar como predeterminada
                      </button>
                    }
                    <button class="fb-btn fb-btn-danger btn-xs" (click)="removeCard(card)">
                      <span class="ms-icon">delete</span> Eliminar
                    </button>
                  </div>
                </div>
              }
            </div>
          }
        </section>

        <!-- Historial de pagos y recibos -->
        <section class="sec-block">
          <div class="sec-head">
            <div>
              <h2>Historial de pagos</h2>
              <p>Todos tus abonos de crédito y compras de alcance.</p>
            </div>
          </div>

          <div class="fb-card table-wrap">
            @if (payments().length === 0) {
              <div class="empty-box">No tienes transacciones registradas todavía.</div>
            } @else {
              <table>
                <thead>
                  <tr>
                    <th>Folio</th>
                    <th>Concepto</th>
                    <th>Método</th>
                    <th>Fecha</th>
                    <th>Total</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  @for (p of payments(); track p.id) {
                    <tr>
                      <td><code>{{ p.receipt_code }}</code></td>
                      <td>{{ p.description }}</td>
                      <td>{{ formatMethod(p) }}</td>
                      <td class="nowrap">{{ p.created_at | date:'short' }}</td>
                      <td class="nowrap"><strong>\${{ p.amount | number:'1.2-2' }} {{ p.currency }}</strong></td>
                      <td><span class="fb-badge fb-badge-active">Pagado</span></td>
                    </tr>
                  }
                </tbody>
              </table>
            }
          </div>
        </section>
      }

      <!-- Modal para agregar nueva tarjeta -->
      @if (cardModalOpen()) {
        <div class="fb-modal-backdrop" (click)="closeCardModal()">
          <div class="fb-modal card-modal" (click)="$event.stopPropagation()">
            <div class="cm-head">
              <div>
                <h2>Agregar tarjeta de crédito o débito</h2>
                <p>Solo guardamos referencia de los últimos 4 dígitos (nunca el CVV).</p>
              </div>
              <button class="fb-btn-icon" (click)="closeCardModal()">
                <span class="ms-icon">close</span>
              </button>
            </div>

            <form (ngSubmit)="saveCard()" class="cm-body">
              @if (cardError()) {
                <div class="err-box">{{ cardError() }}</div>
              }

              <div class="field">
                <label>Nombre del titular</label>
                <input class="fb-input" [(ngModel)]="newCardHolder" name="holder" required placeholder="Como aparece en la tarjeta" />
              </div>

              <div class="field">
                <label>Número de tarjeta</label>
                <input class="fb-input" [(ngModel)]="newCardNumber" name="number" required maxlength="19" placeholder="4242 4242 4242 4242" />
              </div>

              <div class="two-col">
                <div class="field">
                  <label>Mes venc.</label>
                  <input class="fb-input" [(ngModel)]="newCardMonth" name="month" required maxlength="2" placeholder="12" />
                </div>
                <div class="field">
                  <label>Año venc.</label>
                  <input class="fb-input" [(ngModel)]="newCardYear" name="year" required maxlength="4" placeholder="2028" />
                </div>
              </div>

              <label class="default-check">
                <input type="checkbox" [(ngModel)]="newCardDefault" name="isDefault" />
                <span>Guardar como tarjeta predeterminada</span>
              </label>

              <div class="cm-foot">
                <button type="button" class="fb-btn fb-btn-secondary" (click)="closeCardModal()">Cancelar</button>
                <button type="submit" class="fb-btn fb-btn-primary" [disabled]="savingCard()">
                  <span class="ms-icon">credit_score</span>
                  {{ savingCard() ? 'Guardando...' : 'Guardar tarjeta' }}
                </button>
              </div>
            </form>
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    .finances-page { padding: 22px 24px 56px; max-width: 1180px; margin: 0 auto; }
    .page-head {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; flex-wrap: wrap;
      margin-bottom: 18px;
      h1 { margin: 0 0 4px; font-size: 24px; font-weight: 800; }
      p { margin: 0; font-size: 14px; color: var(--fb-text-secondary); }
    }
    .gate {
      text-align: center; padding: 52px 24px; max-width: 460px; margin: 40px auto;
      .ms-icon { font-size: 48px; color: var(--fb-blue); margin-bottom: 10px; }
      h3 { margin: 0 0 14px; }
    }
    .fin-top-grid {
      display: grid; grid-template-columns: 1fr 1.15fr; gap: 16px; margin-bottom: 24px;
    }
    .balance-card {
      padding: 20px; display: flex; flex-direction: column; justify-content: space-between; gap: 16px;
      background: linear-gradient(135deg, rgba(13, 148, 136, 0.08), rgba(79, 70, 229, 0.05)), var(--fb-surface);
    }
    .bc-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
    .bc-label { font-size: 13px; font-weight: 700; color: var(--fb-text-secondary); margin-bottom: 4px; }
    .bc-val { font-size: 34px; font-weight: 800; color: var(--fb-blue); letter-spacing: -0.6px; span { font-size: 15px; font-weight: 700; } }
    .bc-ico {
      width: 46px; height: 46px; border-radius: 12px;
      background: var(--fb-blue-soft); color: var(--fb-blue);
      display: flex; align-items: center; justify-content: center;
      .ms-icon { font-size: 26px; }
    }
    .bc-stats {
      display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px;
      padding-top: 14px; border-top: 1px solid var(--fb-border);
      span { display: block; font-size: 12px; color: var(--fb-text-secondary); margin-bottom: 3px; }
      strong { font-size: 15px; }
    }
    .fintech-note {
      display: flex; align-items: flex-start; gap: 8px; padding: 10px 12px; border-radius: 10px;
      background: var(--fb-bg); border: 1px solid var(--fb-border); font-size: 11.5px; color: var(--fb-text-secondary); line-height: 1.45;
      .ms-icon { font-size: 17px; color: var(--fb-blue); flex-shrink: 0; }
    }
    .topup-card {
      padding: 20px;
      .tc-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 4px; }
      h3 { margin: 0; font-size: 17px; font-weight: 800; }
      p { margin: 0 0 12px; font-size: 13px; color: var(--fb-text-secondary); }
    }
    .gw-pill {
      padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 700;
      background: var(--fb-amber-soft); color: #b45309;
      &.live { background: var(--fb-green-soft); color: var(--fb-green); }
    }
    .quick-amounts { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
    .amt-pill {
      border: 1px solid var(--fb-border); background: var(--fb-bg); color: var(--fb-text);
      padding: 6px 13px; border-radius: 999px; font-size: 13px; font-weight: 700; cursor: pointer;
      &.active { background: var(--fb-blue-soft); color: var(--fb-blue); border-color: var(--fb-blue); }
    }
    .topup-form { display: grid; grid-template-columns: 1fr 1.25fr; gap: 10px; }
    .mt-8 { margin-top: 8px; }
    .field label { display: block; font-size: 12px; font-weight: 700; margin-bottom: 4px; color: var(--fb-text-secondary); }
    .tax-breakdown {
      margin: 12px 0; padding: 10px 12px; border-radius: 10px;
      background: var(--fb-bg); border: 1px solid var(--fb-border); font-size: 13px;
      display: flex; flex-direction: column; gap: 4px;
      > div { display: flex; justify-content: space-between; }
      .tb-total { padding-top: 6px; margin-top: 4px; border-top: 1px solid var(--fb-border); font-size: 14px; color: var(--fb-blue); }
    }
    .topup-btn { width: 100%; }

    .sec-block { margin-bottom: 26px; }
    .sec-head {
      display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap;
      margin-bottom: 12px;
      h2 { margin: 0 0 3px; font-size: 18px; font-weight: 800; }
      p { margin: 0; font-size: 13px; color: var(--fb-text-secondary); }
    }
    .empty-cards {
      padding: 32px 20px; text-align: center;
      .ms-icon { font-size: 42px; color: var(--fb-text-muted); margin-bottom: 8px; }
      p { margin: 0 0 14px; font-size: 13.5px; color: var(--fb-text-secondary); }
    }
    .cards-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(270px, 1fr)); gap: 12px; }
    .credit-card {
      padding: 16px; display: flex; flex-direction: column; gap: 12px;
      &.is-default { border-color: var(--fb-blue); box-shadow: 0 0 0 2px rgba(13, 148, 136, 0.14); }
    }
    .cc-top { display: flex; justify-content: space-between; align-items: center; }
    .cc-brand { font-size: 14px; font-weight: 800; color: var(--fb-blue); }
    .cc-number { font-size: 17px; font-weight: 700; letter-spacing: 1.5px; font-family: monospace; }
    .cc-meta {
      display: flex; justify-content: space-between; gap: 10px;
      span { display: block; font-size: 11px; color: var(--fb-text-muted); }
      strong { font-size: 13px; }
    }
    .cc-actions { display: flex; gap: 8px; flex-wrap: wrap; padding-top: 8px; border-top: 1px solid var(--fb-border); }
    .btn-xs { padding: 5px 10px; font-size: 12px; .ms-icon { font-size: 15px; } }

    .table-wrap { overflow-x: auto; }
    .empty-box { padding: 32px; text-align: center; color: var(--fb-text-secondary); font-size: 14px; }
    table {
      width: 100%; border-collapse: collapse; font-size: 13.5px;
      th, td { padding: 11px 14px; text-align: left; border-bottom: 1px solid var(--fb-border); }
      th { font-size: 12px; color: var(--fb-text-secondary); text-transform: uppercase; letter-spacing: 0.3px; }
      code { background: var(--fb-bg); padding: 2px 6px; border-radius: 6px; font-size: 12px; }
      .nowrap { white-space: nowrap; }
    }
    .card-modal { max-width: 460px; overflow: hidden; }
    .cm-head {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;
      padding: 16px 20px; border-bottom: 1px solid var(--fb-border);
      h2 { margin: 0 0 3px; font-size: 17px; }
      p { margin: 0; font-size: 12px; color: var(--fb-text-secondary); }
    }
    .cm-body { padding: 16px 20px; display: flex; flex-direction: column; gap: 12px; }
    .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .err-box {
      background: var(--fb-red-soft); color: var(--fb-red);
      padding: 9px 12px; border-radius: 8px; font-size: 13px; font-weight: 600;
    }
    .default-check { display: flex; align-items: center; gap: 8px; font-size: 13px; cursor: pointer; }
    .cm-foot {
      display: flex; justify-content: flex-end; gap: 8px;
      padding-top: 10px; border-top: 1px solid var(--fb-border);
    }

    @media (max-width: 860px) {
      .fin-top-grid, .topup-form { grid-template-columns: 1fr; }
    }
  `]
})
export class SellerFinancesComponent implements OnInit {
  walletBalance = signal(0);
  totalBoostSpent = signal(0);
  payments = signal<PaymentTransaction[]>([]);
  cards = signal<SavedCard[]>([]);
  billingConfig = signal<any>(null);

  quickAmounts = [50, 100, 250, 500, 1000];
  topupAmount = 100;
  paymentChannel: 'mercadopago' | 'card' | 'spei' | 'oxxo' = 'mercadopago';
  selectedCardLast4 = '4242';
  addingFunds = signal(false);

  cardModalOpen = signal(false);
  savingCard = signal(false);
  cardError = signal('');
  newCardHolder = '';
  newCardNumber = '';
  newCardMonth = '12';
  newCardYear = '2028';
  newCardDefault = true;

  constructor(
    private api: ApiService,
    public auth: AuthService,
    private state: MarketplaceStateService,
    private route: ActivatedRoute,
    private router: Router
  ) {
    effect(() => {
      const tick = this.state.userDataRefreshTick();
      if (tick > 0 && this.auth.isLoggedIn()) {
        this.loadAll();
      }
    });
  }

  ngOnInit() {
    this.api.getBillingConfig().subscribe({
      next: (cfg) => this.billingConfig.set(cfg),
    });
    if (this.auth.isLoggedIn()) {
      this.handleGatewayReturn();
      this.loadAll();
    }
  }

  private handleGatewayReturn() {
    const qp = this.route.snapshot.queryParamMap;
    const status = qp.get('payment');
    const mpPaymentId = qp.get('payment_id') || qp.get('collection_id');

    if (status === 'success' && mpPaymentId) {
      this.api.verifyMercadoPagoPayment(mpPaymentId).subscribe({
        next: (res) => {
          if (res.ok) {
            this.walletBalance.set(res.wallet_balance);
            this.auth.updateWalletBalance(res.wallet_balance);
            this.state.showToast('¡Pago confirmado con Mercado Pago! Tu crédito ya está disponible.', 'success');
            this.loadAll();
          }
          this.router.navigate([], { queryParams: {}, replaceUrl: true });
        },
      });
    } else if (status === 'pending') {
      this.state.showToast('Tu pago en Mercado Pago está pendiente de confirmación (ej. OXXO/SPEI).', 'info');
      this.router.navigate([], { queryParams: {}, replaceUrl: true });
    } else if (status === 'failure' || status === 'cancelled') {
      this.state.showToast('El pago fue cancelado o rechazado.', 'error');
      this.router.navigate([], { queryParams: {}, replaceUrl: true });
    }
  }

  subtotalCalc(): number {
    return Math.max(0, Number(this.topupAmount) || 0);
  }

  ivaCalc(): number {
    return Math.round(this.subtotalCalc() * 0.16 * 100) / 100;
  }

  totalCalc(): number {
    return Math.round((this.subtotalCalc() + this.ivaCalc()) * 100) / 100;
  }

  loadAll() {
    this.api.getMyBoosts().subscribe({
      next: (res) => {
        this.walletBalance.set(res.wallet_balance);
        this.auth.updateWalletBalance(res.wallet_balance);
        this.payments.set(res.payments);
        const spent = res.campaigns.reduce((acc, c) => acc + Number(c.budget_spent || 0), 0);
        this.totalBoostSpent.set(spent);
      },
    });

    this.api.getSavedCards().subscribe({
      next: (res) => {
        this.cards.set(res.cards);
        const def = res.cards.find((c) => c.is_default) || res.cards[0];
        if (def) this.selectedCardLast4 = def.last4;
      },
    });
  }

  addFunds() {
    const amt = this.subtotalCalc();
    if (!Number.isFinite(amt) || amt < 10) {
      this.state.showToast('El monto mínimo de recarga es $10 MXN.', 'error');
      return;
    }
    this.addingFunds.set(true);
    this.api
      .topupAdCredit({
        amount: amt,
        payment_method: this.paymentChannel,
        cardLast4: this.selectedCardLast4,
      })
      .subscribe({
        next: (res) => {
          this.addingFunds.set(false);
          if (res.checkout_url) {
            window.location.href = res.checkout_url;
            return;
          }
          this.walletBalance.set(res.wallet_balance);
          this.auth.updateWalletBalance(res.wallet_balance);
          this.state.showToast(
            `Crédito abonado: $${res.tax.subtotal.toFixed(2)} MXN (Folio ${res.receipt_code}).`,
            'success'
          );
          this.loadAll();
        },
        error: (err) => {
          this.addingFunds.set(false);
          this.state.showToast(err.error?.error || 'No se pudo completar el cobro.', 'error');
        },
      });
  }

  formatMethod(p: PaymentTransaction): string {
    if (p.payment_method === 'wallet' || p.payment_method === 'ad_credit') return 'Crédito publicitario';
    if (p.gateway_provider === 'mercadopago_mx' || p.payment_method === 'mercadopago_test') return 'Mercado Pago';
    if (p.payment_method === 'spei_mx') return 'SPEI';
    if (p.payment_method === 'oxxo_pay') return 'OXXO Pay';
    return 'Tarjeta •••• ' + (p.card_last4 || '4242');
  }

  closeCardModal() {
    this.cardModalOpen.set(false);
    this.cardError.set('');
  }

  saveCard() {
    this.cardError.set('');
    this.savingCard.set(true);
    this.api
      .addSavedCard({
        holder_name: this.newCardHolder,
        card_number: this.newCardNumber,
        exp_month: this.newCardMonth,
        exp_year: this.newCardYear,
        is_default: this.newCardDefault,
      })
      .subscribe({
        next: (res) => {
          this.savingCard.set(false);
          this.newCardHolder = '';
          this.newCardNumber = '';
          this.closeCardModal();
          this.state.showToast(`Tarjeta ${res.card.brand} •••• ${res.card.last4} guardada.`, 'success');
          this.loadAll();
        },
        error: (err) => {
          this.savingCard.set(false);
          this.cardError.set(err.error?.error || 'No se pudo guardar la tarjeta.');
        },
      });
  }

  makeDefault(card: SavedCard) {
    this.api.setDefaultCard(card.id).subscribe({
      next: () => {
        this.state.showToast(`Tarjeta •••• ${card.last4} marcada como predeterminada.`, 'success');
        this.loadAll();
      },
    });
  }

  removeCard(card: SavedCard) {
    this.api.deleteSavedCard(card.id).subscribe({
      next: () => {
        this.state.showToast(`Tarjeta •••• ${card.last4} eliminada.`, 'info');
        this.loadAll();
      },
    });
  }
}
