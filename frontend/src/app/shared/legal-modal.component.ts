import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MarketplaceStateService } from '../core/marketplace-state.service';

@Component({
  selector: 'app-legal-modal',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (state.legalModalOpen()) {
      <div class="fb-modal-backdrop" (click)="state.legalModalOpen.set(false)">
        <div class="fb-modal legal-modal" (click)="$event.stopPropagation()">
          <div class="lm-head">
            <div class="lm-title">
              <span class="lm-ico"><span class="ms-icon">gavel</span></span>
              <div>
                <h2>Aviso legal, privacidad y seguridad</h2>
                <p>Cómo funciona PublicStore · Storeplace</p>
              </div>
            </div>
            <button class="fb-btn-icon" (click)="state.legalModalOpen.set(false)">
              <span class="ms-icon">close</span>
            </button>
          </div>

          <div class="lm-body">
            <div class="notice-highlight">
              <span class="ms-icon">info</span>
              <div>
                <strong>PublicStore no es intermediario</strong>
                <p>
                  PublicStore funciona exclusivamente como una plataforma de anuncios e impulso de visibilidad para
                  <strong>ventas y servicios</strong>. No intervenimos en pagos, entregas, garantías ni en la ejecución
                  de servicios acordados entre compradores y vendedores.
                </p>
              </div>
            </div>

            <section>
              <h3>1. Privacidad y chats cifrados</h3>
              <ul>
                <li>Todos los mensajes entre vendedor y comprador se almacenan <strong>cifrados con AES-256-GCM</strong>.</li>
                <li>Por tu seguridad, nunca solicitamos ni publicamos direcciones exactas, calles ni colonias; únicamente se muestra la ciudad general.</li>
                <li>Tanto compradores como vendedores deben registrarse para participar en el chat y fortalecer la confianza de la comunidad.</li>
              </ul>
            </section>

            <section>
              <h3>2. Recomendaciones de seguridad</h3>
              <ul>
                <li>Acuerda encuentros en <strong>lugares públicos y concurridos</strong>.</li>
                <li>Revisa el artículo o valida al prestador del servicio antes de pagar; evita transferencias anticipadas a desconocidos.</li>
                <li>Utiliza siempre el chat cifrado interno de Storeplace para conservar tu historial y calificar al finalizar.</li>
              </ul>
            </section>

            <section>
              <h3>3. Servicios abiertos a la comunidad y artículos no permitidos</h3>
              <ul>
                <li><strong>Servicios permitidos:</strong> En PublicStore pueden anunciarse libremente todo tipo de oficios y servicios legales para generar ingresos (albañiles, plomeros, electricistas, técnicos de A/C, mecánicos, limpieza, fletes, médicos, dentistas, psicólogos, enfermería, contadores, abogados, entre otros). Los prestadores son responsables de contar con sus licencias o cédulas cuando la ley lo requiera.</li>
                <li><strong>Prohibido:</strong> Artículos ilegales, armas, drogas o medicamentos controlados sin receta, documentos o billetes apócrifos y esquemas fraudulentos.</li>
              </ul>
            </section>

            <section>
              <h3>4. Pagos de publicidad (Impulsa alcance)</h3>
              <ul>
                <li>Los pagos dentro de PublicStore corresponden exclusivamente a <strong>servicios de publicidad digital</strong> para dar mayor visibilidad y prioridad en el feed según el presupuesto elegido.</li>
                <li>Todos los precios se muestran en Pesos Mexicanos (MXN) con desglose de IVA (16%) y se procesan mediante pasarela segura (Mercado Pago).</li>
                <li>El <strong>Crédito Publicitario Prepagado</strong> es de uso exclusivo para impulsar anuncios dentro de PublicStore: no es una cuenta bancaria ni dinero electrónico transferible o retirable en efectivo.</li>
              </ul>
            </section>

            <section>
              <h3>5. Bot Antifraude (PublicStore Guard)</h3>
              <ul>
                <li>Todas las publicaciones nuevas y editadas son revisadas automáticamente por <strong>PublicStore Guard</strong> antes de mostrarse al público.</li>
                <li>El bot detecta y bloquea artículos prohibidos, promesas de dinero fácil, solicitudes de depósito previo en OXXO/transferencia, enlaces sospechosos (phishing), precios gancho irreales y fuga de datos de domicilio o teléfonos fuera del chat cifrado.</li>
                <li>Si una publicación queda en revisión o bloqueada, el vendedor puede corregirla desde <strong>Tus publicaciones</strong> para que el bot la vuelva a evaluar automáticamente.</li>
              </ul>
            </section>
          </div>

          <div class="lm-foot">
            <button class="fb-btn fb-btn-primary" (click)="state.legalModalOpen.set(false)">Entendido</button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    .legal-modal { max-width: 580px; overflow: hidden; }
    .lm-head {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;
      padding: 16px 20px; border-bottom: 1px solid var(--fb-border);
      .lm-title { display: flex; align-items: center; gap: 12px; }
      .lm-ico {
        width: 40px; height: 40px; border-radius: 10px; background: var(--fb-blue-soft); color: var(--fb-blue);
        display: flex; align-items: center; justify-content: center; flex-shrink: 0;
      }
      h2 { margin: 0 0 2px; font-size: 18px; }
      p { margin: 0; font-size: 12px; color: var(--fb-text-secondary); }
    }
    .lm-body {
      padding: 18px 20px; display: flex; flex-direction: column; gap: 14px; font-size: 13.5px; line-height: 1.55;
      h3 { margin: 0 0 6px; font-size: 15px; font-weight: 700; }
      p { margin: 0; color: var(--fb-text-secondary); }
      ul { margin: 0; padding-left: 18px; color: var(--fb-text-secondary); display: flex; flex-direction: column; gap: 5px; }
    }
    .notice-highlight {
      display: flex; gap: 10px; padding: 12px 14px; border-radius: 10px;
      background: var(--fb-blue-soft); border: 1px solid rgba(13, 148, 136, 0.28);
      .ms-icon { color: var(--fb-blue); font-size: 22px; margin-top: 2px; }
      strong { display: block; font-size: 14px; margin-bottom: 3px; color: var(--fb-text); }
      p { color: var(--fb-text); font-size: 13px; }
    }
    .lm-foot {
      display: flex; justify-content: flex-end; padding: 12px 20px; border-top: 1px solid var(--fb-border);
    }
  `]
})
export class LegalModalComponent {
  constructor(public state: MarketplaceStateService) {}
}
