import { Component, ElementRef, OnDestroy, OnInit, ViewChild, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Chart, registerables } from 'chart.js';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { MarketplaceStateService } from '../../core/marketplace-state.service';
import { SellerStatsResponse, STATUS_LABELS } from '../../core/models';

Chart.register(...registerables);

@Component({
  selector: 'app-seller-insights',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="insights-page">
      <div class="page-head">
        <div>
          <h1>Estadísticas del vendedor</h1>
          <p>Analiza el alcance de personas (orgánico y pagado), clics, guardados y conversaciones de tus publicaciones.</p>
        </div>

        <div class="range-pills">
          <button [class.active]="days() === 7" (click)="setDays(7)">Últimos 7 días</button>
          <button [class.active]="days() === 14" (click)="setDays(14)">Últimos 14 días</button>
          <button [class.active]="days() === 30" (click)="setDays(30)">Últimos 30 días</button>
        </div>
      </div>

      @if (!auth.isLoggedIn()) {
        <div class="gate fb-card">
          <span class="ms-icon">monitoring</span>
          <h3>Inicia sesión para ver tus estadísticas</h3>
          <button class="fb-btn fb-btn-primary" (click)="auth.openAuthModal()">Iniciar sesión</button>
        </div>
      } @else if (loading()) {
        <div class="gate fb-card">Calculando estadísticas...</div>
      } @else if (stats()) {
        @let s = stats()!;

        <!-- Tarjetas KPI principales (separando: Gente alcanzada [solo vieron] vs. Contactos vs. Ventas) -->
        <div class="kpi-grid">
          <div class="kpi-card fb-card">
            <div class="kpi-top">
              <span>Gente alcanzada (solo vieron)</span>
              <span class="kpi-ico blue"><span class="ms-icon">visibility</span></span>
            </div>
            <div class="kpi-val">{{ s.kpis.total_reach | number }}</div>
            <div class="kpi-foot">
              <span class="delta" [class.pos]="s.kpis.reach_delta >= 0" [class.neg]="s.kpis.reach_delta < 0">
                {{ s.kpis.reach_delta >= 0 ? '+' : '' }}{{ s.kpis.reach_delta }}%
              </span>
              <span>Orgánico: {{ s.kpis.organic_reach | number }} · Impulsado: {{ s.kpis.boosted_reach | number }}</span>
            </div>
          </div>

          <div class="kpi-card fb-card">
            <div class="kpi-top">
              <span>Clics en publicaciones</span>
              <span class="kpi-ico green"><span class="ms-icon">ads_click</span></span>
            </div>
            <div class="kpi-val">{{ s.kpis.clicks | number }}</div>
            <div class="kpi-foot">
              <span class="delta" [class.pos]="s.kpis.clicks_delta >= 0" [class.neg]="s.kpis.clicks_delta < 0">
                {{ s.kpis.clicks_delta >= 0 ? '+' : '' }}{{ s.kpis.clicks_delta }}%
              </span>
              <span>CTR: {{ s.kpis.ctr }}% de {{ s.kpis.impressions | number }} impresiones</span>
            </div>
          </div>

          <div class="kpi-card fb-card">
            <div class="kpi-top">
              <span>Se pusieron en contacto</span>
              <span class="kpi-ico purple"><span class="ms-icon">chat</span></span>
            </div>
            <div class="kpi-val">{{ s.kpis.messages_started | number }}</div>
            <div class="kpi-foot">
              <span class="delta" [class.pos]="s.kpis.messages_delta >= 0" [class.neg]="s.kpis.messages_delta < 0">
                {{ s.kpis.messages_delta >= 0 ? '+' : '' }}{{ s.kpis.messages_delta }}%
              </span>
              <span>{{ s.summary.total_contacts || 0 }} compradores únicos · {{ s.kpis.chat_rate }}% de clics</span>
            </div>
          </div>

          <div class="kpi-card fb-card">
            <div class="kpi-top">
              <span>Ventas a contactos</span>
              <span class="kpi-ico amber"><span class="ms-icon">handshake</span></span>
            </div>
            <div class="kpi-val">{{ s.summary.sold_to_contacts || 0 }}</div>
            <div class="kpi-foot">
              <span>De {{ s.summary.sold_listings }} vendidos ({{ s.summary.sold_outside || 0 }} por fuera)</span>
            </div>
          </div>
        </div>

        <!-- Resumen de reputación y campañas -->
        <div class="summary-strip fb-card">
          <div class="ss-item">
            <span class="ss-lbl">Publicaciones activas</span>
            <strong>{{ s.summary.active_listings }}</strong>
          </div>
          <div class="ss-item">
            <span class="ss-lbl">Total vendidos</span>
            <strong>{{ s.summary.sold_listings }}</strong>
          </div>
          <div class="ss-item">
            <span class="ss-lbl">Vendidos a contactos</span>
            <strong class="green-txt">{{ s.summary.sold_to_contacts || 0 }}</strong>
          </div>
          <div class="ss-item">
            <span class="ss-lbl">Guardados / Compartidos</span>
            <strong>{{ s.kpis.saves | number }} / {{ s.kpis.shares | number }}</strong>
          </div>
          <div class="ss-item">
            <span class="ss-lbl">Inversión en alcance</span>
            <strong>\${{ s.summary.total_boost_invested | number:'1.0-0' }} MXN</strong>
          </div>
          <div class="ss-item">
            <span class="ss-lbl">Calificación</span>
            <strong>★ {{ s.summary.avg_rating }} ({{ s.summary.response_rate }}% resp.)</strong>
          </div>
        </div>

        <!-- Gráficas interactivas -->
        <div class="charts-grid">
          <div class="chart-card fb-card">
            <div class="cc-head">
              <div>
                <h3>Alcance e Impresiones (Orgánico vs. Impulsado)</h3>
                <p>Compara cuántas personas vieron tus artículos de forma natural frente a campañas pagadas.</p>
              </div>
              <a routerLink="/seller/boosts" class="fb-btn fb-btn-boost btn-sm">
                <span class="ms-icon">rocket_launch</span> Comprar más alcance
              </a>
            </div>
            <div class="canvas-wrap">
              <canvas #reachCanvas></canvas>
            </div>
          </div>

          <div class="chart-card fb-card">
            <div class="cc-head">
              <div>
                <h3>Interacciones diarias (Clics, Guardados y Chats)</h3>
                <p>Seguimiento del interés real de los compradores en el periodo seleccionado.</p>
              </div>
            </div>
            <div class="canvas-wrap">
              <canvas #engagementCanvas></canvas>
            </div>
          </div>
        </div>

        <!-- Tabla de rendimiento por publicación -->
        <div class="table-card fb-card">
          <div class="tc-head">
            <h3>Rendimiento por publicación</h3>
            <a routerLink="/seller/listings" class="link-blue">Administrar todas</a>
          </div>

          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Publicación</th>
                  <th>Estado</th>
                  <th>Impresiones (Pagadas)</th>
                  <th>Alcance</th>
                  <th>Clics</th>
                  <th>Guardados</th>
                  <th>Chats</th>
                  <th>Acción</th>
                </tr>
              </thead>
              <tbody>
                @for (row of s.listings_performance; track row.id) {
                  <tr>
                    <td>
                      <div class="prod-cell">
                        <img [src]="row.cover_image || 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=120'" alt="" />
                        <div>
                          <a [routerLink]="['/item', row.id]" class="pc-title">{{ row.title }}</a>
                          <div class="pc-price">{{ row.is_free ? 'Gratis' : ('$' + (row.price | number:'1.0-0') + ' MXN') }}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span class="fb-badge" [ngClass]="'fb-badge-' + row.status">
                        {{ statusLabels[row.status] || row.status }}
                      </span>
                      @if (row.is_boosted) {
                        <span class="fb-badge fb-badge-boost ml-4">Impulsado</span>
                      }
                    </td>
                    <td>
                      <strong>{{ row.impressions | number }}</strong>
                      @if (row.boosted_impressions > 0) {
                        <span class="paid-sub"> (+{{ row.boosted_impressions | number }} pag.)</span>
                      }
                    </td>
                    <td><strong>{{ row.reach | number }}</strong></td>
                    <td><strong>{{ row.clicks | number }}</strong></td>
                    <td>{{ row.saves | number }}</td>
                    <td><strong>{{ row.chats | number }}</strong></td>
                    <td>
                      @if (row.status === 'active') {
                        <button class="fb-btn fb-btn-soft btn-sm" (click)="openBoostForRow(row)">
                          <span class="ms-icon">rocket_launch</span> Impulsar
                        </button>
                      } @else {
                        <span class="muted">—</span>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    .insights-page { padding: 22px 24px 48px; max-width: 1260px; margin: 0 auto; }
    .page-head {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; flex-wrap: wrap;
      margin-bottom: 18px;
      h1 { margin: 0 0 4px; font-size: 24px; font-weight: 800; }
      p { margin: 0; font-size: 14px; color: var(--fb-text-secondary); }
    }
    .range-pills {
      display: flex; background: var(--fb-surface); padding: 4px; border-radius: 10px; border: 1px solid var(--fb-border);
      button {
        border: none; background: transparent; color: var(--fb-text-secondary);
        padding: 7px 14px; border-radius: 7px; font-size: 13px; font-weight: 600; cursor: pointer;
        &.active { background: var(--fb-blue); color: #fff; }
      }
    }
    .gate {
      text-align: center; padding: 52px 24px; max-width: 460px; margin: 40px auto;
      .ms-icon { font-size: 48px; color: var(--fb-blue); margin-bottom: 10px; }
    }
    .kpi-grid {
      display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin-bottom: 16px;
    }
    .kpi-card { padding: 16px; }
    .kpi-top {
      display: flex; justify-content: space-between; align-items: center;
      font-size: 13px; font-weight: 600; color: var(--fb-text-secondary);
    }
    .kpi-ico {
      width: 36px; height: 36px; border-radius: 10px; display: flex; align-items: center; justify-content: center;
      &.blue { background: var(--fb-blue-soft); color: var(--fb-blue); }
      &.green { background: var(--fb-green-soft); color: var(--fb-green); }
      &.purple { background: var(--fb-purple-soft); color: var(--fb-purple); }
      &.amber { background: var(--fb-amber-soft); color: #b45309; }
    }
    .kpi-val { font-size: 28px; font-weight: 800; margin: 8px 0 6px; letter-spacing: -0.5px; }
    .kpi-foot {
      display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--fb-text-secondary); flex-wrap: wrap;
    }
    .delta {
      font-weight: 700; padding: 2px 6px; border-radius: 6px; font-size: 11px;
      &.pos { background: var(--fb-green-soft); color: var(--fb-green); }
      &.neg { background: var(--fb-red-soft); color: var(--fb-red); }
    }
    .summary-strip {
      display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px;
      padding: 14px 18px; margin-bottom: 18px;
      .ss-item {
        display: flex; flex-direction: column; gap: 3px;
        .ss-lbl { font-size: 12px; color: var(--fb-text-secondary); }
        strong { font-size: 17px; }
        .purple-txt { color: var(--fb-purple); }
        .green-txt { color: var(--fb-green); }
      }
    }
    .charts-grid {
      display: grid; grid-template-columns: 1.15fr 1fr; gap: 16px; margin-bottom: 18px;
    }
    .chart-card { padding: 18px; }
    .cc-head {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; margin-bottom: 14px;
      h3 { margin: 0 0 3px; font-size: 16px; font-weight: 700; }
      p { margin: 0; font-size: 12px; color: var(--fb-text-secondary); }
    }
    .canvas-wrap { position: relative; height: 270px; }
    .btn-sm { padding: 6px 11px; font-size: 12px; }
    .table-card { padding: 18px; }
    .tc-head {
      display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;
      h3 { margin: 0; font-size: 17px; font-weight: 700; }
      .link-blue { color: var(--fb-blue); font-size: 13px; font-weight: 600; &:hover { text-decoration: underline; } }
    }
    .table-scroll { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th {
      text-align: left; padding: 10px 8px; border-bottom: 1px solid var(--fb-border);
      color: var(--fb-text-secondary); font-weight: 600; white-space: nowrap;
    }
    td { padding: 12px 8px; border-bottom: 1px solid var(--fb-border); vertical-align: middle; }
    .prod-cell {
      display: flex; align-items: center; gap: 10px; min-width: 220px;
      img { width: 46px; height: 46px; border-radius: 8px; object-fit: cover; flex-shrink: 0; }
      .pc-title { font-weight: 700; display: block; max-width: 240px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; &:hover { text-decoration: underline; } }
      .pc-price { font-size: 12px; color: var(--fb-text-secondary); }
    }
    .paid-sub { color: var(--fb-purple); font-size: 11px; font-weight: 600; }
    .ml-4 { margin-left: 4px; }
    .muted { color: var(--fb-text-muted); }

    @media (max-width: 1100px) {
      .kpi-grid { grid-template-columns: repeat(2, 1fr); }
      .summary-strip { grid-template-columns: repeat(3, 1fr); }
      .charts-grid { grid-template-columns: 1fr; }
    }
    @media (max-width: 600px) {
      .kpi-grid { grid-template-columns: 1fr; }
      .summary-strip { grid-template-columns: repeat(2, 1fr); }
    }
  `]
})
export class SellerInsightsComponent implements OnInit, OnDestroy {
  @ViewChild('reachCanvas') reachCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('engagementCanvas') engagementCanvas?: ElementRef<HTMLCanvasElement>;

  days = signal<7 | 14 | 30>(14);
  stats = signal<SellerStatsResponse | null>(null);
  loading = signal(true);
  statusLabels = STATUS_LABELS;

  private reachChart: Chart | null = null;
  private engagementChart: Chart | null = null;

  constructor(
    private api: ApiService,
    public auth: AuthService,
    private state: MarketplaceStateService
  ) {}

  ngOnInit() {
    if (this.auth.isLoggedIn()) {
      this.loadStats();
    } else {
      this.loading.set(false);
    }
  }

  setDays(d: 7 | 14 | 30) {
    this.days.set(d);
    this.loadStats();
  }

  private loadStats() {
    this.loading.set(true);
    this.api.getSellerStats(this.days()).subscribe({
      next: (res) => {
        this.stats.set(res);
        this.loading.set(false);
        setTimeout(() => this.renderCharts(), 40);
      },
      error: () => this.loading.set(false),
    });
  }

  private renderCharts() {
    const s = this.stats();
    if (!s || !this.reachCanvas || !this.engagementCanvas) return;

    this.destroyCharts();

    const labels = s.daily_series.map((d) => d.label);
    const organic = s.daily_series.map((d) => d.organic_impressions);
    const boosted = s.daily_series.map((d) => d.boosted_impressions);
    const clicks = s.daily_series.map((d) => d.clicks);
    const saves = s.daily_series.map((d) => d.saves);
    const messages = s.daily_series.map((d) => d.messages);

    this.reachChart = new Chart(this.reachCanvas.nativeElement, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Impresiones orgánicas',
            data: organic,
            backgroundColor: 'rgba(13, 148, 136, 0.82)',
            borderRadius: 6,
          },
          {
            label: 'Impresiones pagadas (Impulso)',
            data: boosted,
            backgroundColor: 'rgba(79, 70, 229, 0.86)',
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { stacked: true, grid: { display: false } },
          y: { stacked: true, beginAtZero: true },
        },
        plugins: {
          legend: { position: 'bottom' },
        },
      },
    });

    this.engagementChart = new Chart(this.engagementCanvas.nativeElement, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Clics en publicaciones',
            data: clicks,
            borderColor: '#0d9488',
            backgroundColor: 'rgba(13, 148, 136, 0.12)',
            fill: true,
            tension: 0.35,
          },
          {
            label: 'Chats iniciados',
            data: messages,
            borderColor: '#4f46e5',
            backgroundColor: 'transparent',
            tension: 0.35,
          },
          {
            label: 'Guardados',
            data: saves,
            borderColor: '#d97706',
            backgroundColor: 'transparent',
            tension: 0.35,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { grid: { display: false } },
          y: { beginAtZero: true },
        },
        plugins: {
          legend: { position: 'bottom' },
        },
      },
    });
  }

  openBoostForRow(row: any) {
    this.api.getListingDetail(row.id).subscribe({
      next: (res) => this.state.openBoostModal(res.listing),
    });
  }

  private destroyCharts() {
    this.reachChart?.destroy();
    this.engagementChart?.destroy();
    this.reachChart = null;
    this.engagementChart = null;
  }

  ngOnDestroy() {
    this.destroyCharts();
  }
}
