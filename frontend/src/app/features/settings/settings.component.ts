import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { MarketplaceStateService } from '../../core/marketplace-state.service';
import { PwaInstallService } from '../../core/pwa-install.service';
import { PushNotificationsService, PushPrefs } from '../../core/push-notifications.service';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="settings-page">
      <div class="st-head">
        <button type="button" class="st-back" (click)="goBack()" aria-label="Volver">
          <span class="ms-icon" aria-hidden="true">arrow_back</span>
        </button>
        <div>
          <h1>Configuración</h1>
          <p>Administra tus notificaciones, ubicación, apariencia y cuenta en PublicStore.</p>
        </div>
      </div>

      <!-- 1. Notificaciones Push -->
      <section class="st-card fb-card" aria-label="Notificaciones Push">
        <div class="st-card-head">
          <span class="st-ico" aria-hidden="true"><span class="ms-icon">notifications_active</span></span>
          <div>
            <h2>Notificaciones Push</h2>
            <p>Elige qué avisos llegan a tu celular o computadora en tiempo real.</p>
          </div>
        </div>

        @if (!auth.isLoggedIn()) {
          <div class="st-notice">
            <span>Inicia sesión para activar notificaciones Push y guardar tus preferencias.</span>
            <button type="button" class="fb-btn fb-btn-primary btn-xs" (click)="auth.openAuthModal('login')">
              Iniciar sesión
            </button>
          </div>
        } @else {
          @if (push.needsIosHomeScreen()) {
            <div class="st-notice">
              <span>En iPhone, primero agrega <strong>PublicStore</strong> a tu pantalla de inicio (Safari → Compartir → Agregar a inicio) para recibir notificaciones Push.</span>
              <button type="button" class="fb-btn fb-btn-secondary btn-xs" (click)="pwa.triggerInstall()">
                Ver cómo
              </button>
            </div>
          }

          <div class="st-row">
            <div class="st-row-text">
              <strong>Notificaciones en este dispositivo</strong>
              <span>
                @if (push.subscribed()) {
                  Activas en este dispositivo (pantalla bloqueada y segundo plano).
                } @else if (!push.supported()) {
                  Actívalo desde tu navegador compatible o app instalada en pantalla de inicio.
                } @else {
                  Apagadas en este dispositivo. Actívalas para recibir avisos al instante.
                }
              </span>
            </div>
            <button
              type="button"
              class="ps-switch"
              role="switch"
              [attr.aria-checked]="push.subscribed()"
              [class.on]="push.subscribed()"
              [disabled]="push.busy()"
              aria-label="Activar o apagar notificaciones Push"
              (click)="toggleMasterPush()"
            >
              <span class="ps-knob"></span>
            </button>
          </div>

          @if (push.subscribed()) {
            <div class="st-sub-action">
              <button type="button" class="fb-btn fb-btn-secondary btn-xs" (click)="testPush()">
                <span class="ms-icon" aria-hidden="true">send_to_mobile</span>
                Enviar notificación de prueba
              </button>
            </div>
          }

          <div class="st-divider-lbl">Categorías de avisos</div>

          @for (item of notifCategories; track item.key) {
            <div class="st-row">
              <div class="st-row-text">
                <strong>{{ item.title }}</strong>
                <span>{{ item.desc }}</span>
              </div>
              <button
                type="button"
                class="ps-switch"
                role="switch"
                [attr.aria-checked]="push.prefs()[item.key]"
                [class.on]="push.prefs()[item.key]"
                [attr.aria-label]="item.title"
                (click)="toggleCategory(item.key)"
              >
                <span class="ps-knob"></span>
              </button>
            </div>
          }
        }
      </section>

      <!-- 2. Ubicación -->
      <section class="st-card fb-card" aria-label="Ubicación">
        <div class="st-card-head">
          <span class="st-ico" aria-hidden="true"><span class="ms-icon">location_on</span></span>
          <div>
            <h2>Ubicación y privacidad</h2>
            <p>Controla cómo detectamos tu ciudad para mostrarte publicaciones cercanas.</p>
          </div>
        </div>

        <div class="st-row">
          <div class="st-row-text">
            <strong>Ubicación automática (GPS)</strong>
            <span>
              {{ state.autoGpsEnabled()
                ? 'Detecta tu ciudad automáticamente al abrir PublicStore.'
                : 'Apagado: solo se usa la ciudad que elijas manualmente.' }}
            </span>
          </div>
          <button
            type="button"
            class="ps-switch"
            role="switch"
            [attr.aria-checked]="state.autoGpsEnabled()"
            [class.on]="state.autoGpsEnabled()"
            aria-label="Activar o apagar ubicación automática por GPS"
            (click)="toggleAutoGps()"
          >
            <span class="ps-knob"></span>
          </button>
        </div>

        <button type="button" class="st-row st-clickable" (click)="state.locationModalOpen.set(true)">
          <div class="st-row-text">
            <strong>Ciudad y radio de búsqueda</strong>
            <span>
              {{ state.city() }}
              @if (state.radiusKm() > 0) {
                · Radio de {{ state.radiusKm() }} km
              } @else {
                · Todo el país
              }
            </span>
          </div>
          <span class="st-pill">Cambiar</span>
        </button>

        <div class="st-hint">
          <span class="ms-icon" aria-hidden="true">shield</span>
          <span>En tus publicaciones nunca mostramos tu dirección exacta; el mapa solo enseña una zona aproximada de ~2 km.</span>
        </div>
      </section>

      <!-- 3. Apariencia y App -->
      <section class="st-card fb-card" aria-label="Apariencia y aplicación">
        <div class="st-card-head">
          <span class="st-ico" aria-hidden="true"><span class="ms-icon">palette</span></span>
          <div>
            <h2>Apariencia y App</h2>
            <p>Personaliza el tema visual y el acceso directo en tu dispositivo.</p>
          </div>
        </div>

        <div class="st-row">
          <div class="st-row-text">
            <strong>Modo oscuro</strong>
            <span>{{ state.darkMode() ? 'Tema oscuro activado para menor fatiga visual.' : 'Tema claro activado.' }}</span>
          </div>
          <button
            type="button"
            class="ps-switch"
            role="switch"
            [attr.aria-checked]="state.darkMode()"
            [class.on]="state.darkMode()"
            aria-label="Activar o apagar modo oscuro"
            (click)="state.toggleDarkMode()"
          >
            <span class="ps-knob"></span>
          </button>
        </div>

        @if (pwa.showInstallButton()) {
          <button type="button" class="st-row st-clickable" (click)="pwa.triggerInstall()">
            <div class="st-row-text">
              <strong>Instalar PublicStore en tu celular o PC</strong>
              <span>Ábrela en pantalla completa directo desde tu pantalla de inicio.</span>
            </div>
            <span class="st-pill">Instalar</span>
          </button>
        }

        <button type="button" class="st-row st-clickable" (click)="state.shareApp()">
          <div class="st-row-text">
            <strong>Compartir PublicStore</strong>
            <span>Invita a familiares, amigos o grupos por WhatsApp, Facebook o enlace directo.</span>
          </div>
          <span class="st-pill">Compartir</span>
        </button>
      </section>

      <!-- 4. Privacidad y cuenta -->
      <section class="st-card fb-card" aria-label="Privacidad y cuenta">
        <div class="st-card-head">
          <span class="st-ico" aria-hidden="true"><span class="ms-icon">manage_accounts</span></span>
          <div>
            <h2>Privacidad y cuenta</h2>
            <p>Tus datos personales, documentos legales y control de tu cuenta.</p>
          </div>
        </div>

        @if (auth.isLoggedIn()) {
          <button type="button" class="st-row st-clickable" (click)="auth.openProfileModal()">
            <div class="st-row-text">
              <strong>Editar datos generales y foto de perfil</strong>
              <span>{{ auth.user()?.name }} · {{ auth.user()?.email }}</span>
            </div>
            <span class="ms-icon st-chev" aria-hidden="true">chevron_right</span>
          </button>
        }

        <a routerLink="/privacidad" class="st-row st-clickable">
          <div class="st-row-text">
            <strong>Política de privacidad</strong>
            <span>Cómo protegemos tus datos, chats cifrados y derechos ARCO.</span>
          </div>
          <span class="ms-icon st-chev" aria-hidden="true">chevron_right</span>
        </a>

        <a routerLink="/terminos" class="st-row st-clickable">
          <div class="st-row-text">
            <strong>Términos y condiciones</strong>
            <span>Reglas de publicación, seguridad y uso de la plataforma.</span>
          </div>
          <span class="ms-icon st-chev" aria-hidden="true">chevron_right</span>
        </a>

        @if (auth.isLoggedIn() && auth.user()?.role !== 'super_admin') {
          <button type="button" class="st-row st-clickable st-danger" (click)="confirmDeleteOpen.set(true)">
            <div class="st-row-text">
              <strong>Eliminar mi cuenta</strong>
              <span>Borra permanentemente tu perfil y retira tus publicaciones activas.</span>
            </div>
            <span class="ms-icon" aria-hidden="true">delete_forever</span>
          </button>
        }
      </section>

      <!-- Confirmación de eliminación de cuenta -->
      @if (confirmDeleteOpen()) {
        <div class="fb-modal-backdrop" (click)="confirmDeleteOpen.set(false)">
          <div class="fb-modal del-modal" role="dialog" aria-modal="true" aria-label="Eliminar cuenta" (click)="$event.stopPropagation()">
            <h3>¿Eliminar tu cuenta permanentemente?</h3>
            <p>
              Esta acción borrará tu perfil, cerrará tus publicaciones activas y eliminará tus datos personales de forma irreversible.
            </p>
            <div class="del-foot">
              <button type="button" class="fb-btn fb-btn-secondary" (click)="confirmDeleteOpen.set(false)">Cancelar</button>
              <button type="button" class="fb-btn fb-btn-danger" [disabled]="deleting()" (click)="confirmDeleteAccount()">
                {{ deleting() ? 'Eliminando...' : 'Sí, eliminar mi cuenta' }}
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    .settings-page {
      max-width: 760px; margin: 0 auto; padding: 20px 16px 56px;
      display: flex; flex-direction: column; gap: 16px;
    }
    .st-head {
      display: flex; align-items: flex-start; gap: 12px;
      h1 { margin: 0 0 3px; font-size: 22px; font-weight: 800; }
      p { margin: 0; font-size: 13.5px; color: var(--fb-text-secondary); }
    }
    .st-back {
      width: 38px; height: 38px; border-radius: 10px; flex-shrink: 0;
      border: 1px solid var(--fb-border); background: var(--fb-surface); color: var(--fb-text);
      display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
      &:hover { background: var(--fb-surface-hover); }
    }
    .st-card { padding: 18px 20px; display: flex; flex-direction: column; gap: 2px; }
    .st-card-head {
      display: flex; align-items: center; gap: 12px; margin-bottom: 10px;
      padding-bottom: 12px; border-bottom: 1px solid var(--fb-border);
      h2 { margin: 0 0 2px; font-size: 16px; font-weight: 800; }
      p { margin: 0; font-size: 12.5px; color: var(--fb-text-secondary); }
    }
    .st-ico {
      width: 38px; height: 38px; border-radius: 11px; flex-shrink: 0;
      background: var(--fb-blue-soft); color: var(--fb-blue);
      display: flex; align-items: center; justify-content: center;
      .ms-icon { font-size: 20px; }
    }
    .st-notice {
      display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      padding: 10px 12px; border-radius: 10px; margin-bottom: 6px;
      background: var(--fb-blue-soft); color: var(--fb-text); font-size: 12.5px; line-height: 1.45;
    }
    .st-divider-lbl {
      font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px;
      color: var(--fb-text-muted); margin: 10px 0 4px;
    }
    .st-row {
      width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 14px;
      padding: 11px 6px; border: none; border-bottom: 1px solid var(--fb-border);
      background: transparent; color: var(--fb-text); text-align: left; text-decoration: none;
      &:last-child { border-bottom: none; }
    }
    .st-clickable {
      cursor: pointer; border-radius: 10px; padding: 11px 8px;
      &:hover { background: var(--fb-surface-hover); }
    }
    .st-row-text {
      flex: 1; min-width: 0;
      strong { display: block; font-size: 14px; font-weight: 700; color: var(--fb-text); }
      span { display: block; font-size: 12.5px; color: var(--fb-text-secondary); margin-top: 2px; line-height: 1.38; }
    }
    .st-sub-action {
      padding: 4px 6px 10px;
    }
    .btn-xs { padding: 6px 12px; font-size: 12.5px; }
    .st-pill {
      padding: 4px 11px; border-radius: 999px; font-size: 12px; font-weight: 700;
      background: var(--fb-blue-soft); color: var(--fb-blue); flex-shrink: 0;
    }
    .st-chev { color: var(--fb-text-muted); font-size: 20px; flex-shrink: 0; }
    .st-danger {
      .st-row-text strong { color: var(--fb-red); }
      .ms-icon { color: var(--fb-red); }
    }
    .st-hint {
      display: flex; align-items: flex-start; gap: 8px; margin-top: 8px;
      padding: 9px 11px; border-radius: 10px; background: var(--fb-bg);
      font-size: 12px; color: var(--fb-text-secondary); line-height: 1.4;
      .ms-icon { font-size: 16px; color: var(--fb-blue); flex-shrink: 0; margin-top: 1px; }
    }
    /* Interruptor accesible tipo app nativa */
    .ps-switch {
      position: relative; width: 46px; height: 26px; border-radius: 999px;
      border: none; padding: 0; flex-shrink: 0; cursor: pointer;
      background: var(--fb-divider); transition: background 0.18s ease;
      &:disabled { opacity: 0.55; cursor: not-allowed; }
      &.on {
        background: var(--fb-blue);
        .ps-knob { transform: translateX(20px); }
      }
    }
    .ps-knob {
      position: absolute; top: 3px; left: 3px;
      width: 20px; height: 20px; border-radius: 50%;
      background: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
      transition: transform 0.18s ease;
    }
    .del-modal {
      max-width: 420px; padding: 20px;
      h3 { margin: 0 0 8px; font-size: 17px; }
      p { margin: 0 0 16px; font-size: 13.5px; color: var(--fb-text-secondary); line-height: 1.45; }
      .del-foot { display: flex; justify-content: flex-end; gap: 8px; }
    }
    @media (max-width: 600px) {
      .settings-page { padding: 14px 12px 48px; }
      .st-card { padding: 14px 14px; }
    }
  `]
})
export class SettingsComponent implements OnInit {
  confirmDeleteOpen = signal(false);
  deleting = signal(false);

  notifCategories: Array<{ key: keyof PushPrefs; title: string; desc: string }> = [
    {
      key: 'message',
      title: 'Mensajes nuevos',
      desc: 'Avisos cuando un comprador o vendedor te escribe en el chat.',
    },
    {
      key: 'offer',
      title: 'Ofertas recibidas y respuestas',
      desc: 'Cuando recibes una oferta o aceptan/rechazan tu propuesta.',
    },
    {
      key: 'review',
      title: 'Calificaciones nuevas',
      desc: 'Cuando te califican como vendedor o comprador.',
    },
    {
      key: 'boost_active',
      title: 'Impulsos y pagos',
      desc: 'Confirmaciones de Mercado Pago y campañas activadas.',
    },
    {
      key: 'system',
      title: 'Alertas de seguridad y avisos',
      desc: 'Notificaciones de PublicStore Guard y avisos administrativos.',
    },
  ];

  constructor(
    public auth: AuthService,
    public state: MarketplaceStateService,
    public pwa: PwaInstallService,
    public push: PushNotificationsService,
    private router: Router
  ) {}

  ngOnInit() {
    if (this.auth.isLoggedIn()) {
      this.push.syncState(true);
    }
  }

  goBack() {
    this.router.navigateByUrl('/');
  }

  async toggleMasterPush() {
    if (this.push.needsIosHomeScreen()) {
      this.pwa.triggerInstall();
      this.state.showToast('En iPhone agrega primero PublicStore a inicio y luego activa las notificaciones.', 'info');
      return;
    }
    if (this.push.subscribed()) {
      await this.push.disablePush();
      this.state.showToast('Notificaciones Push apagadas en este dispositivo.', 'info');
    } else {
      const res = await this.push.enablePush();
      this.state.showToast(res.message, res.ok ? 'success' : 'info');
    }
  }

  async toggleCategory(key: keyof PushPrefs) {
    const next = !this.push.prefs()[key];
    const ok = await this.push.setPreference(key, next);
    if (!ok) {
      this.state.showToast('No se pudo guardar esta preferencia.', 'error');
    }
  }

  async testPush() {
    const ok = await this.push.sendTestPush();
    this.state.showToast(
      ok ? 'Notificación de prueba enviada a tu dispositivo.' : 'No se pudo enviar la prueba. Verifica permisos.',
      ok ? 'success' : 'error'
    );
  }

  toggleAutoGps() {
    const next = !this.state.autoGpsEnabled();
    this.state.setAutoGpsEnabled(next);
    this.state.showToast(
      next ? 'Ubicación automática por GPS activada.' : 'Ubicación automática apagada. Puedes elegir tu ciudad manualmente.',
      'info'
    );
  }

  confirmDeleteAccount() {
    this.deleting.set(true);
    this.auth.deleteMyAccount().subscribe({
      next: (res) => {
        this.deleting.set(false);
        this.confirmDeleteOpen.set(false);
        this.push.disablePush();
        this.state.showToast(res.message, 'info');
        this.router.navigateByUrl('/');
      },
      error: (err) => {
        this.deleting.set(false);
        this.state.showToast(err.error?.error || 'No se pudo eliminar la cuenta.', 'error');
      },
    });
  }
}
