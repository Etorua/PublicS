import { Component, ElementRef, OnDestroy, OnInit, ViewChild, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Chart, registerables } from 'chart.js';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { MarketplaceStateService } from '../../core/marketplace-state.service';

Chart.register(...registerables);

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="admin-page">
      <div class="page-head">
        <div>
          <span class="admin-chip"><span class="ms-icon">admin_panel_settings</span> Super Administrador</span>
          <h1>Pulso del mercado y control</h1>
          <p>Monitorea cómo se mueve el mercado, ingresos de pagos, alertas de PublicStore Guard y ciberseguridad.</p>
        </div>
        <div class="range-pills">
          <button [class.active]="days() === 7" (click)="changeDays(7)">7 días</button>
          <button [class.active]="days() === 14" (click)="changeDays(14)">14 días</button>
          <button [class.active]="days() === 30" (click)="changeDays(30)">30 días</button>
        </div>
      </div>

      @if (!auth.isLoggedIn() || auth.user()?.role !== 'super_admin') {
        <div class="gate fb-card">
          <span class="ms-icon">lock</span>
          <h3>Acceso exclusivo de Super Administrador</h3>
          <p>Este panel es privado y solo el perfil Super Admin autorizado puede acceder.</p>
          <a routerLink="/" class="fb-btn fb-btn-primary">Volver al inicio</a>
        </div>
      } @else if (loading()) {
        <div class="gate fb-card">Cargando métricas del mercado...</div>
      } @else {
        @if (data(); as d) {
        <!-- KPIs principales -->
        <div class="kpi-grid">
          <div class="kpi-card fb-card">
            <span class="kpi-lbl">Usuarios registrados</span>
            <strong>{{ d.kpis.total_users | number }}</strong>
            <span class="kpi-sub">+{{ d.kpis.new_users_7d }} en los últimos 7 días</span>
          </div>
          <div class="kpi-card fb-card">
            <span class="kpi-lbl">Publicaciones activas</span>
            <strong>{{ d.kpis.active_listings | number }}</strong>
            <span class="kpi-sub">{{ d.kpis.active_boosts }} impulsadas activas</span>
          </div>
          <div class="kpi-card fb-card">
            <span class="kpi-lbl">Ventas cerradas</span>
            <strong>{{ d.kpis.sold_listings | number }}</strong>
            <span class="kpi-sub">{{ d.kpis.sold_in_platform }} a contactos · {{ d.kpis.total_conversations }} chats</span>
          </div>
          <div class="kpi-card fb-card revenue-kpi">
            <span class="kpi-lbl">Ingresos publicidad (c/IVA)</span>
            <strong>\${{ d.kpis.gross_revenue_mxn | number:'1.2-2' }} MXN</strong>
            <span class="kpi-sub">
              Neto \${{ d.kpis.net_subtotal_mxn | number:'1.2-2' }} · IVA 16% \${{ d.kpis.iva_collected_mxn | number:'1.2-2' }}
            </span>
          </div>
          <div class="kpi-card fb-card warn-kpi">
            <span class="kpi-lbl">Alertas PublicStore Guard</span>
            <strong>{{ (d.kpis.under_review_count || 0) + (d.kpis.rejected_count || 0) }}</strong>
            <span class="kpi-sub">{{ d.kpis.under_review_count }} en revisión · {{ d.kpis.rejected_count }} bloqueadas</span>
          </div>
          <div class="kpi-card fb-card">
            <span class="kpi-lbl">Crédito publicitario activo</span>
            <strong>\${{ d.kpis.total_ad_credit_balance | number:'1.0-0' }} MXN</strong>
            <span class="kpi-sub">{{ d.kpis.total_transactions }} pagos registrados</span>
          </div>
        </div>

        <!-- Gráfica diaria + Top categorías y ciudades -->
        <div class="market-grid">
          <div class="fb-card panel-box chart-box">
            <div class="pb-head">
              <h3>Movimiento diario del mercado ({{ days() }} días)</h3>
              <span class="muted">Publicaciones nuevas, chats e ingresos MXN</span>
            </div>
            <div class="chart-wrap">
              <canvas #marketChart></canvas>
            </div>
          </div>

          <div class="fb-card panel-box">
            <div class="pb-head">
              <h3>Categorías con más demanda</h3>
            </div>
            <div class="rank-list">
              @for (c of d.top_categories; track c.slug) {
                <div class="rank-row">
                  <div>
                    <strong>{{ c.name }}</strong>
                    <span>{{ c.active_count }} activas · {{ c.sold_count }} vendidas</span>
                  </div>
                  <div class="rank-metrics">
                    <span>{{ c.clicks_count }} clics</span>
                    <strong>{{ c.chats_count }} chats</strong>
                  </div>
                </div>
              }
            </div>
          </div>

          <div class="fb-card panel-box">
            <div class="pb-head">
              <h3>Ciudades más activas</h3>
            </div>
            <div class="rank-list">
              @for (ct of d.top_cities; track ct.city) {
                <div class="rank-row">
                  <strong>{{ ct.city }}</strong>
                  <div class="rank-metrics">
                    <span>{{ ct.listings_count }} anuncios</span>
                    <strong>{{ ct.sold_count }} ventas</strong>
                  </div>
                </div>
              }
            </div>
          </div>
        </div>

        <!-- Tabs operativos: Moderación / Cobranza y CFDI / Ciberseguridad -->
        <div class="admin-tabs">
          <button [class.active]="tab() === 'moderation'" (click)="tab.set('moderation')">
            <span class="ms-icon">shield</span> Moderación PublicStore Guard ({{ d.moderation_queue.length }})
          </button>
          <button [class.active]="tab() === 'payments'" (click)="tab.set('payments')">
            <span class="ms-icon">receipt_long</span> Cobranza y Pagos ({{ d.recent_payments.length }})
          </button>
          <button [class.active]="tab() === 'security'" (click)="tab.set('security')">
            <span class="ms-icon">security</span> Auditoría de Ciberseguridad ({{ d.audit_logs.length }})
          </button>
        </div>

        @if (tab() === 'moderation') {
          <div class="fb-card table-wrap">
            @if (d.moderation_queue.length === 0) {
              <div class="empty-box">No hay publicaciones retenidas ni reportadas en este momento.</div>
            } @else {
              <table>
                <thead>
                  <tr>
                    <th>Publicación</th>
                    <th>Vendedor</th>
                    <th>Riesgo / Reportes</th>
                    <th>Motivos del bot</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  @for (m of d.moderation_queue; track m.id) {
                    <tr>
                      <td>
                        <strong>{{ m.title }}</strong>
                        <div class="muted-sm">\${{ m.price | number:'1.0-0' }} {{ m.currency }} · {{ m.city }}</div>
                      </td>
                      <td>
                        <div>{{ m.seller_name }}</div>
                        <div class="muted-sm">{{ m.seller_email }}</div>
                      </td>
                      <td>
                        <span class="fb-badge" [ngClass]="m.moderation_status === 'rejected' ? 'fb-badge-sold' : 'fb-badge-pending'">
                          {{ m.fraud_score }}/100 · {{ m.moderation_status }}
                        </span>
                        @if (m.reports_count > 0) {
                          <div class="muted-sm">{{ m.reports_count }} reporte(s)</div>
                        }
                      </td>
                      <td class="muted-sm">{{ m.moderation_summary || 'Reportada por comunidad' }}</td>
                      <td>
                        <div class="act-row">
                          <button class="fb-btn fb-btn-soft btn-xs" (click)="moderate(m.id, 'approve')">Aprobar</button>
                          <button class="fb-btn fb-btn-secondary btn-xs" (click)="moderate(m.id, 'reject')">Bloquear</button>
                          <button class="fb-btn fb-btn-danger btn-xs" (click)="moderate(m.id, 'delete')">Eliminar</button>
                          <button class="fb-btn fb-btn-danger btn-xs" (click)="toggleSuspend(m.seller_id, !m.seller_suspended)">
                            {{ m.seller_suspended ? 'Reactivar' : 'Suspender' }}
                          </button>
                        </div>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            }
          </div>
        } @else if (tab() === 'payments') {
          <div class="fb-card table-wrap">
            @if (d.recent_payments.length === 0) {
              <div class="empty-box">Aún no hay cobros registrados.</div>
            } @else {
              <table>
                <thead>
                  <tr>
                    <th>Folio</th>
                    <th>Usuario</th>
                    <th>Concepto</th>
                    <th>Subtotal + IVA 16%</th>
                    <th>Total</th>
                    <th>Pasarela</th>
                  </tr>
                </thead>
                <tbody>
                  @for (p of d.recent_payments; track p.id) {
                    <tr>
                      <td><code>{{ p.receipt_code }}</code></td>
                      <td>
                        <div>{{ p.user_name }}</div>
                        <div class="muted-sm">{{ p.user_email }}</div>
                      </td>
                      <td>{{ p.description }}</td>
                      <td class="muted-sm nowrap">
                        \${{ (p.subtotal_mxn || p.amount) | number:'1.2-2' }} + \${{ (p.iva_mxn || 0) | number:'1.2-2' }}
                      </td>
                      <td class="nowrap"><strong>\${{ p.amount | number:'1.2-2' }} {{ p.currency }}</strong></td>
                      <td><span class="fb-badge fb-badge-active">{{ p.gateway_provider || 'sandbox' }}</span></td>
                    </tr>
                  }
                </tbody>
              </table>
            }
          </div>
        } @else {
          <div class="fb-card table-wrap">
            @if (d.audit_logs.length === 0) {
              <div class="empty-box">Sin eventos recientes de seguridad.</div>
            } @else {
              <table>
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Evento</th>
                    <th>Severidad</th>
                    <th>Usuario</th>
                    <th>IP</th>
                  </tr>
                </thead>
                <tbody>
                  @for (l of d.audit_logs; track l.id) {
                    <tr>
                      <td class="nowrap muted-sm">{{ l.created_at | date:'short' }}</td>
                      <td><code>{{ l.event_type }}</code></td>
                      <td>
                        <span class="fb-badge" [ngClass]="l.severity === 'critical' ? 'fb-badge-sold' : l.severity === 'warning' ? 'fb-badge-pending' : 'fb-badge-active'">
                          {{ l.severity }}
                        </span>
                      </td>
                      <td>{{ l.user_name || l.user_email || 'Anónimo' }}</td>
                      <td class="muted-sm">{{ l.ip_address || '—' }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            }
          </div>
        }
        }
      }
    </div>
  `,
  styles: [`
    .admin-page { padding: 22px 24px 56px; max-width: 1240px; margin: 0 auto; }
    .page-head {
      display: flex; justify-content: space-between; align-items: flex-end; gap: 14px; flex-wrap: wrap;
      margin-bottom: 18px;
      h1 { margin: 4px 0 4px; font-size: 24px; font-weight: 800; }
      p { margin: 0; font-size: 13.5px; color: var(--fb-text-secondary); }
    }
    .admin-chip {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 3px 10px; border-radius: 999px;
      background: var(--fb-purple-soft); color: var(--fb-purple);
      font-size: 11.5px; font-weight: 700;
      .ms-icon { font-size: 15px; }
    }
    .range-pills {
      display: flex; gap: 6px;
      button {
        border: 1px solid var(--fb-border); background: var(--fb-surface); color: var(--fb-text);
        padding: 6px 13px; border-radius: 999px; font-size: 12.5px; font-weight: 600; cursor: pointer;
        &.active { background: var(--fb-blue); color: #fff; border-color: var(--fb-blue); }
      }
    }
    .gate {
      text-align: center; padding: 52px 24px; max-width: 460px; margin: 40px auto;
      .ms-icon { font-size: 46px; color: var(--fb-blue); margin-bottom: 8px; }
      h3 { margin: 0 0 8px; }
      p { margin: 0 0 16px; color: var(--fb-text-secondary); font-size: 14px; }
    }
    .kpi-grid {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(185px, 1fr)); gap: 12px; margin-bottom: 18px;
    }
    .kpi-card {
      padding: 15px; display: flex; flex-direction: column; gap: 4px;
      .kpi-lbl { font-size: 12px; font-weight: 700; color: var(--fb-text-secondary); }
      strong { font-size: 22px; font-weight: 800; color: var(--fb-text); }
      .kpi-sub { font-size: 11.5px; color: var(--fb-text-muted); }
      &.revenue-kpi strong { color: var(--fb-blue); }
      &.warn-kpi strong { color: var(--fb-amber); }
    }
    .market-grid {
      display: grid; grid-template-columns: 1.5fr 1fr 0.9fr; gap: 14px; margin-bottom: 20px;
    }
    .panel-box { padding: 16px; }
    .pb-head {
      margin-bottom: 12px;
      h3 { margin: 0 0 2px; font-size: 15px; font-weight: 800; }
      .muted { font-size: 12px; color: var(--fb-text-secondary); }
    }
    .chart-wrap { position: relative; height: 240px; }
    .rank-list { display: flex; flex-direction: column; gap: 8px; }
    .rank-row {
      display: flex; justify-content: space-between; align-items: center; gap: 8px;
      padding: 8px 10px; border-radius: 10px; background: var(--fb-bg); font-size: 13px;
      strong { display: block; font-size: 13px; }
      span { font-size: 11.5px; color: var(--fb-text-secondary); }
      .rank-metrics { text-align: right; }
    }
    .admin-tabs {
      display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px;
      button {
        display: inline-flex; align-items: center; gap: 6px;
        border: 1px solid var(--fb-border); background: var(--fb-surface); color: var(--fb-text);
        padding: 8px 14px; border-radius: 10px; font-size: 13px; font-weight: 700; cursor: pointer;
        .ms-icon { font-size: 18px; }
        &.active { background: var(--fb-blue-soft); color: var(--fb-blue); border-color: var(--fb-blue); }
      }
    }
    .table-wrap { overflow-x: auto; }
    .empty-box { padding: 34px; text-align: center; color: var(--fb-text-secondary); font-size: 14px; }
    table {
      width: 100%; border-collapse: collapse; font-size: 13px;
      th, td { padding: 10px 12px; text-align: left; border-bottom: 1px solid var(--fb-border); vertical-align: middle; }
      th { font-size: 11.5px; color: var(--fb-text-secondary); text-transform: uppercase; }
      code { background: var(--fb-bg); padding: 2px 6px; border-radius: 6px; font-size: 11.5px; }
      .muted-sm { font-size: 11.5px; color: var(--fb-text-secondary); }
      .nowrap { white-space: nowrap; }
    }
    .act-row { display: flex; gap: 6px; flex-wrap: wrap; }
    .btn-xs { padding: 4px 9px; font-size: 11.5px; }
    @media (max-width: 1024px) {
      .market-grid { grid-template-columns: 1fr; }
    }
  `]
})
export class AdminDashboardComponent implements OnInit, OnDestroy {
  @ViewChild('marketChart') marketChartRef?: ElementRef<HTMLCanvasElement>;

  days = signal(14);
  loading = signal(true);
  tab = signal<'moderation' | 'payments' | 'security'>('moderation');
  data = signal<any>(null);
  private chart?: Chart;

  constructor(
    private api: ApiService,
    public auth: AuthService,
    private state: MarketplaceStateService
  ) {}

  ngOnInit() {
    if (this.auth.isLoggedIn() && this.auth.user()?.role === 'super_admin') {
      this.load();
    } else {
      this.loading.set(false);
    }
  }

  changeDays(d: number) {
    this.days.set(d);
    this.load();
  }

  load() {
    this.loading.set(true);
    this.api.getAdminOverview(this.days()).subscribe({
      next: (res) => {
        this.data.set(res);
        this.loading.set(false);
        setTimeout(() => this.renderChart(), 40);
      },
      error: (err) => {
        this.loading.set(false);
        this.state.showToast(err.error?.error || 'No se pudo cargar el panel admin.', 'error');
      },
    });
  }

  private renderChart() {
    const canvas = this.marketChartRef?.nativeElement;
    const series = this.data()?.daily_series || [];
    if (!canvas) return;
    this.chart?.destroy();

    this.chart = new Chart(canvas, {
      type: 'line',
      data: {
        labels: series.map((s: any) => s.day.slice(5)),
        datasets: [
          {
            label: 'Nuevos anuncios',
            data: series.map((s: any) => Number(s.new_listings || 0)),
            borderColor: '#0d9488',
            backgroundColor: 'rgba(13, 148, 136, 0.14)',
            tension: 0.35,
            fill: true,
          },
          {
            label: 'Chats iniciados',
            data: series.map((s: any) => Number(s.new_chats || 0)),
            borderColor: '#4f46e5',
            backgroundColor: 'rgba(79, 70, 229, 0.08)',
            tension: 0.35,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
      },
    });
  }

  moderate(id: string, action: 'approve' | 'reject' | 'delete') {
    this.api.moderateListingAdmin(id, action).subscribe({
      next: () => {
        this.state.showToast('Decisión de moderación aplicada.', 'success');
        this.load();
      },
    });
  }

  toggleSuspend(userId: string, suspend: boolean) {
    this.api.suspendUserAdmin(userId, suspend).subscribe({
      next: () => {
        this.state.showToast(suspend ? 'Cuenta suspendida.' : 'Cuenta reactivada.', 'info');
        this.load();
      },
    });
  }

  issueCfdi(p: any) {
    const uuid = `CFDI-${Date.now().toString().slice(-8)}`;
    this.api.markCfdiIssuedAdmin(p.id, uuid).subscribe({
      next: () => {
        this.state.showToast(`Factura marcada como timbrada (${uuid}).`, 'success');
        this.load();
      },
    });
  }

  ngOnDestroy() {
    this.chart?.destroy();
  }
}
