import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { MarketplaceStateService } from '../../core/marketplace-state.service';

@Component({
  selector: 'app-legal-pages',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="legal-page">
      <div class="legal-card fb-card">
        <div class="lp-top">
          <a routerLink="/" class="lp-back">
            <span class="ms-icon">arrow_back</span>
            <span>Volver a PublicStore</span>
          </a>
          <div class="lp-tabs">
            <a routerLink="/privacidad" class="lp-tab" [class.active]="mode() === 'privacy'">
              Política de privacidad
            </a>
            <a routerLink="/terminos" class="lp-tab" [class.active]="mode() === 'terms'">
              Términos y condiciones
            </a>
            <a routerLink="/eliminar-cuenta" class="lp-tab" [class.active]="mode() === 'delete'">
              Eliminar cuenta
            </a>
          </div>
        </div>

        @if (mode() === 'privacy') {
          <h1>Política de Privacidad de PublicStore</h1>
          <p class="lp-updated">Última actualización: diciembre 2026 · Aplicación: PublicStore (mx.publicstore.app) · Sitio web: https://publicstore.com.mx</p>

          <section>
            <h2>1. Responsable del tratamiento</h2>
            <p>
              <strong>PublicStore · Storeplace</strong> es una plataforma digital de anuncios locales, productos y servicios en México.
              Para cualquier consulta de privacidad o ejercicio de derechos ARCO (Acceso, Rectificación, Cancelación y Oposición) conforme
              a la Ley Federal de Protección de Datos Personales en Posesión de los Particulares (LFPDPPP), puedes escribir a:
              <strong>contacto&#64;publicstore.com.mx</strong>.
            </p>
          </section>

          <section>
            <h2>2. Datos que recopilamos y para qué se usan</h2>
            <ul>
              <li><strong>Datos de cuenta:</strong> nombre, correo electrónico, contraseña cifrada (bcrypt), ciudad y opcionalmente teléfono, dirección y foto de perfil para identificar a compradores y vendedores.</li>
              <li><strong>Ubicación (GPS aproximado y preciso):</strong> se solicita con tu permiso explícito únicamente para mostrarte publicaciones cercanas y ubicar la zona aproximada de tus anuncios (en el mapa público solo se muestra un radio aproximado de 2.2 km para proteger tu domicilio exacto).</li>
              <li><strong>Fotos y cámara:</strong> únicamente las imágenes que tú eliges voluntariamente para publicar artículos/servicios, enviar en el chat o actualizar tu foto de perfil.</li>
              <li><strong>Mensajes y calificaciones:</strong> los mensajes de chat se almacenan cifrados (AES-256-GCM) y sirven exclusivamente para que compradores y vendedores acuerden sus entregas.</li>
              <li><strong>Pagos de publicidad (impulsos):</strong> los pagos para impulsar anuncios se procesan de forma segura a través de <strong>Mercado Pago</strong>. PublicStore nunca almacena números completos ni códigos CVV de tarjetas bancarias.</li>
            </ul>
          </section>

          <section>
            <h2>3. Seguridad y no intermediación</h2>
            <p>
              Todas las comunicaciones entre la aplicación móvil, la web y nuestros servidores viajan cifradas mediante HTTPS/TLS.
              PublicStore actúa únicamente como plataforma de anuncios e impulso de visibilidad; las compraventas y entregas se acuerdan directamente entre particulares.
            </p>
          </section>

          <section>
            <h2>4. Conservación y eliminación de datos</h2>
            <p>
              Conservamos tus datos mientras tu cuenta permanezca activa. Puedes eliminar permanentemente tu cuenta y todos tus datos personales en cualquier momento desde la app o desde nuestra página de
              <a routerLink="/eliminar-cuenta">Eliminación de cuenta</a>.
            </p>
          </section>
        } @else if (mode() === 'terms') {
          <h1>Términos y Condiciones de Uso de PublicStore</h1>
          <p class="lp-updated">Última actualización: diciembre 2026 · PublicStore · Storeplace (https://publicstore.com.mx)</p>

          <section>
            <h2>1. Naturaleza de la plataforma</h2>
            <p>
              <strong>PublicStore · Storeplace</strong> es un escaparate digital de anuncios clasificados e impulso de visibilidad para productos y servicios en México.
              PublicStore <strong>no es intermediario financiero ni parte en las transacciones</strong> entre compradores y vendedores; la entrega, revisión del producto y forma de pago del artículo se acuerdan directamente entre las partes.
            </p>
          </section>

          <section>
            <h2>2. Uso responsable y artículos prohibidos</h2>
            <ul>
              <li>Está estrictamente prohibido publicar artículos ilegales, armas, sustancias ilícitas, documentos oficiales falsificados, animales protegidos o estafas.</li>
              <li>Nuestro sistema <strong>PublicStore Guard</strong> analiza automáticamente anuncios y reportes para suspender publicaciones o cuentas que incumplan estas reglas.</li>
              <li>Eres responsable de la veracidad de los precios, descripciones y fotografías que publiques.</li>
            </ul>
          </section>

          <section>
            <h2>3. Crédito publicitario e impulsos</h2>
            <p>
              Los pagos realizados dentro de PublicStore mediante <strong>Mercado Pago</strong> corresponden exclusivamente a crédito publicitario prepagado para dar mayor alcance y prioridad a tus publicaciones. Los precios se muestran en Pesos Mexicanos (MXN) con desglose claro antes de confirmar.
            </p>
          </section>

          <section>
            <h2>4. Contacto y soporte</h2>
            <p>
              Para soporte técnico, reportes de seguridad o aclaraciones puedes escribirnos a <strong>contacto&#64;publicstore.com.mx</strong> o consultar nuestra <a routerLink="/privacidad">Política de privacidad</a>.
            </p>
          </section>
        } @else {
          <h1>Eliminación de cuenta y datos en PublicStore</h1>
          <p class="lp-updated">Aplicación: PublicStore (mx.publicstore.app) · https://publicstore.com.mx/eliminar-cuenta</p>

          <section>
            <h2>Cómo eliminar tu cuenta permanentemente</h2>
            <p>
              En PublicStore tienes control total sobre tu cuenta y tus datos personales. Puedes solicitar la eliminación inmediata e irreversible de dos formas:
            </p>
            <ol>
              <li><strong>Desde la app móvil (Android / iOS) o Web:</strong> inicia sesión, abre el menú de <strong>Perfil</strong>, selecciona <strong>«Eliminar mi cuenta»</strong> y confirma la acción.</li>
              <li><strong>Desde esta página:</strong> inicia sesión abajo y haz clic en el botón de eliminación inmediata.</li>
            </ol>
          </section>

          <section>
            <h2>Qué datos se eliminan</h2>
            <ul>
              <li>Tu perfil (nombre, correo, teléfono, dirección, foto de perfil y credenciales de acceso).</li>
              <li>Se cierran y retiran todas tus publicaciones activas, guardados y notificaciones.</li>
              <li>Los registros fiscales o comprobantes de pagos ya procesados por Mercado Pago se conservan únicamente el plazo mínimo exigido por ley mexicana sin exponer tu perfil público.</li>
            </ul>
          </section>

          <div class="del-box">
            @if (auth.isLoggedIn()) {
              @if (auth.user()?.role === 'super_admin') {
                <p>Has iniciado sesión como cuenta administrativa principal. Por seguridad esta cuenta no puede eliminarse desde este formulario.</p>
              } @else {
                <p>Sesión activa como <strong>{{ auth.user()?.email }}</strong>. Al confirmar, tu cuenta se borrará permanentemente de forma inmediata.</p>
                <button
                  type="button"
                  class="fb-btn fb-btn-danger"
                  [disabled]="deleting()"
                  (click)="deleteNow()"
                >
                  <span class="ms-icon">delete_forever</span>
                  {{ deleting() ? 'Eliminando cuenta...' : 'Eliminar mi cuenta permanentemente' }}
                </button>
              }
            } @else {
              <p>Inicia sesión con tu cuenta de PublicStore para eliminarla al instante, o escríbenos a <strong>contacto&#64;publicstore.com.mx</strong> desde el correo registrado.</p>
              <button type="button" class="fb-btn fb-btn-primary" (click)="auth.openAuthModal('login')">
                <span class="ms-icon">login</span>
                Iniciar sesión para eliminar mi cuenta
              </button>
            }
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    .legal-page {
      max-width: 820px; margin: 0 auto; padding: 24px 16px 64px;
    }
    .legal-card { padding: 26px 28px; }
    .lp-top {
      display: flex; align-items: center; justify-content: space-between;
      gap: 12px; flex-wrap: wrap; margin-bottom: 18px;
      padding-bottom: 14px; border-bottom: 1px solid var(--fb-border);
    }
    .lp-back {
      display: inline-flex; align-items: center; gap: 6px;
      font-size: 13.5px; font-weight: 700; color: var(--fb-blue);
      .ms-icon { font-size: 18px; }
    }
    .lp-tabs { display: flex; gap: 6px; flex-wrap: wrap; }
    .lp-tab {
      padding: 6px 12px; border-radius: 999px; font-size: 12.5px; font-weight: 700;
      border: 1px solid var(--fb-border); color: var(--fb-text-secondary);
      &.active { background: var(--fb-blue-soft); color: var(--fb-blue); border-color: var(--fb-blue); }
    }
    h1 { margin: 0 0 6px; font-size: 24px; font-weight: 800; }
    .lp-updated { margin: 0 0 20px; font-size: 12.5px; color: var(--fb-text-muted); }
    section {
      margin-bottom: 18px;
      h2 { margin: 0 0 8px; font-size: 16px; font-weight: 800; color: var(--fb-text); }
      p, li { font-size: 14px; color: var(--fb-text-secondary); line-height: 1.6; }
      ul, ol { padding-left: 20px; margin: 6px 0; display: flex; flex-direction: column; gap: 6px; }
      a { color: var(--fb-blue); font-weight: 700; }
    }
    .del-box {
      margin-top: 20px; padding: 16px; border-radius: 12px;
      background: var(--fb-bg); border: 1px solid var(--fb-border);
      p { margin: 0 0 12px; font-size: 13.5px; color: var(--fb-text-secondary); }
    }
    @media (max-width: 600px) {
      .legal-card { padding: 18px 16px; }
      h1 { font-size: 20px; }
    }
  `]
})
export class LegalPagesComponent {
  mode = signal<'privacy' | 'terms' | 'delete'>('privacy');
  deleting = signal(false);

  constructor(
    route: ActivatedRoute,
    public auth: AuthService,
    private state: MarketplaceStateService,
    private router: Router
  ) {
    route.data.subscribe((d) => {
      this.mode.set(d['mode'] === 'delete' ? 'delete' : d['mode'] === 'terms' ? 'terms' : 'privacy');
    });
  }

  async deleteNow() {
    const ok = await this.state.askConfirm({
      title: '¿Eliminar permanentemente tu cuenta?',
      message: 'Se borrarán tus datos, publicaciones y chats de PublicStore. Esta acción no se puede deshacer.',
      confirmLabel: 'Eliminar cuenta',
      cancelLabel: 'Cancelar',
      tone: 'danger',
      icon: 'person_remove',
    });
    if (!ok) return;
    this.deleting.set(true);
    this.auth.deleteMyAccount().subscribe({
      next: (res) => {
        this.deleting.set(false);
        this.state.showToast(res.message || 'Tu cuenta ha sido eliminada.', 'info');
        this.router.navigateByUrl('/');
      },
      error: (err) => {
        this.deleting.set(false);
        this.state.showToast(err.error?.error || 'No se pudo eliminar la cuenta.', 'error');
      },
    });
  }
}
