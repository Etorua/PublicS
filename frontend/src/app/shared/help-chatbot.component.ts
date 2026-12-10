import { Component, ElementRef, OnDestroy, ViewChild, effect, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';
import { Subscription } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { ApiService } from '../core/api.service';
import { MarketplaceStateService } from '../core/marketplace-state.service';

interface BotAction {
  label: string;
  route?: string;
  kind?: 'primary' | 'soft' | 'danger';
  command?:
    | 'open_auth'
    | 'open_location'
    | 'open_legal'
    | 'toggle_theme'
    | 'share_app'
    | 'show_summary'
    | 'manage_listings'
    | 'manage_campaigns'
    | 'edit_profile_help'
    | 'listing_pause'
    | 'listing_activate'
    | 'listing_renew'
    | 'campaign_pause'
    | 'campaign_resume'
    | 'continue_yes'
    | 'continue_no';
  targetId?: string;
  targetTitle?: string;
}

interface BotMessage {
  id: number;
  sender: 'bot' | 'user';
  text: string;
  time: Date;
  actions?: BotAction[];
}

@Component({
  selector: 'app-help-chatbot',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    @if (!hiddenOnRoute()) {
    <div class="chatbot-root">
      @if (open()) {
        <div class="bot-window fb-card">
          <div class="bw-head">
            <div class="bwh-left">
              <span class="bot-avatar"><span class="ms-icon">support_agent</span></span>
              <div>
                <div class="bot-name">Asistente PublicStore</div>
                <div class="bot-status"><span class="dot"></span> En línea · Aquí para ayudarte</div>
              </div>
            </div>
            <div class="bwh-actions">
              <button type="button" class="bw-icon-btn" title="Reiniciar conversación" (click)="resetChat()">
                <span class="ms-icon">refresh</span>
              </button>
              <button type="button" class="bw-icon-btn" title="Cerrar" (click)="open.set(false)">
                <span class="ms-icon">close</span>
              </button>
            </div>
          </div>

          <div class="bw-messages" #chatBody>
            @for (m of messages(); track m.id) {
              <div class="bm-row" [class.user]="m.sender === 'user'">
                <div class="bm-bubble">
                  <div class="bm-text">{{ m.text }}</div>
                  @if (m.actions && m.actions.length > 0) {
                    <div class="bm-actions">
                      @for (act of m.actions; track act.label + (act.targetId || '')) {
                        <button
                          type="button"
                          class="act-btn"
                          [ngClass]="'kind-' + (act.kind || 'soft')"
                          (click)="runAction(act)"
                        >
                          {{ act.label }}
                        </button>
                      }
                    </div>
                  }
                </div>
                <span class="bm-time">{{ m.time | date:'shortTime' }}</span>
              </div>
            }

            @if (thinking()) {
              <div class="bm-row">
                <div class="bm-bubble typing">
                  <span></span><span></span><span></span>
                </div>
              </div>
            }
          </div>

          <form class="bw-input-bar" (ngSubmit)="send()">
            <input
              class="fb-input"
              [(ngModel)]="draft"
              name="botDraft"
              placeholder="Escribe en qué te podemos ayudar..."
              autocomplete="off"
            />
            <button type="submit" class="fb-btn fb-btn-primary send-btn" [disabled]="!draft.trim()">
              <span class="ms-icon">send</span>
            </button>
          </form>
        </div>
      }

      <button
        type="button"
        class="bot-fab"
        [class.is-open]="open()"
        (click)="toggleOpen()"
        title="Asistente y administración de cuenta"
        [attr.aria-label]="open() ? 'Cerrar asistente de ayuda' : 'Abrir asistente de ayuda'"
      >
        <span class="ms-icon" aria-hidden="true">{{ open() ? 'close' : 'support_agent' }}</span>
        @if (!open()) {
          <span class="fab-label">Ayuda</span>
        }
      </button>
    </div>
    }
  `,
  styles: [`
    .chatbot-root {
      position: fixed; bottom: 20px; right: 20px; z-index: 950;
      display: flex; flex-direction: column; align-items: flex-end; gap: 12px;
    }
    .bot-fab {
      display: inline-flex; align-items: center; gap: 8px;
      height: 50px; padding: 0 18px; border-radius: 999px; border: none;
      background: linear-gradient(135deg, #0f766e, #115e59); color: #fff;
      font-size: 14px; font-weight: 700; cursor: pointer;
      box-shadow: 0 8px 24px rgba(15, 118, 110, 0.36);
      transition: transform 0.15s ease, filter 0.15s ease;
      .ms-icon { font-size: 24px; }
      &:hover { transform: translateY(-2px); filter: brightness(1.06); }
      &.is-open { width: 50px; padding: 0; justify-content: center; }
    }
    .bot-window {
      width: 385px; max-width: calc(100vw - 28px); height: 540px; max-height: calc(100vh - 110px);
      display: flex; flex-direction: column; overflow: hidden;
      box-shadow: var(--fb-shadow-lg); border-radius: 16px;
      animation: popUp 0.18s ease;
    }
    @keyframes popUp {
      from { opacity: 0; transform: translateY(12px) scale(0.97); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    .bw-head {
      background: linear-gradient(135deg, #0d9488, #0f766e); color: #fff;
      padding: 12px 14px; display: flex; align-items: center; justify-content: space-between;
    }
    .bwh-left { display: flex; align-items: center; gap: 10px; }
    .bot-avatar {
      width: 38px; height: 38px; border-radius: 50%; background: rgba(255, 255, 255, 0.2);
      display: flex; align-items: center; justify-content: center;
      .ms-icon { font-size: 22px; }
    }
    .bot-name { font-weight: 700; font-size: 14px; }
    .bot-status {
      font-size: 11px; opacity: 0.92; display: flex; align-items: center; gap: 5px;
      .dot { width: 7px; height: 7px; border-radius: 50%; background: #4ade80; }
    }
    .bwh-actions { display: flex; gap: 4px; }
    .bw-icon-btn {
      width: 30px; height: 30px; border-radius: 50%; border: none;
      background: rgba(255, 255, 255, 0.16); color: #fff; cursor: pointer;
      display: flex; align-items: center; justify-content: center;
      .ms-icon { font-size: 18px; }
      &:hover { background: rgba(255, 255, 255, 0.28); }
    }
    .bw-messages {
      flex: 1; overflow-y: auto; padding: 14px; background: var(--fb-bg);
      display: flex; flex-direction: column; gap: 10px;
    }
    .bm-row {
      display: flex; flex-direction: column; align-items: flex-start; max-width: 90%;
      &.user { align-self: flex-end; align-items: flex-end; }
    }
    .bm-bubble {
      background: var(--fb-surface); color: var(--fb-text);
      padding: 10px 12px; border-radius: 14px 14px 14px 4px;
      font-size: 13px; line-height: 1.48; box-shadow: var(--fb-shadow-sm);
      border: 1px solid var(--fb-border); white-space: pre-line;
    }
    .bm-row.user .bm-bubble {
      background: var(--fb-blue); color: #fff; border-color: transparent;
      border-radius: 14px 14px 4px 14px;
    }
    .bm-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
    .act-btn {
      border: 1px solid var(--fb-blue); background: var(--fb-blue-soft); color: var(--fb-blue);
      border-radius: 999px; padding: 5px 10px; font-size: 11.5px; font-weight: 700; cursor: pointer;
      &:hover { background: var(--fb-blue); color: #fff; }
      &.kind-primary { background: var(--fb-blue); color: #fff; }
      &.kind-danger { border-color: var(--fb-red); background: var(--fb-red-soft); color: var(--fb-red); &:hover { background: var(--fb-red); color: #fff; } }
    }
    .bm-time { font-size: 10px; color: var(--fb-text-muted); margin-top: 3px; }
    .typing {
      display: flex; gap: 4px; padding: 10px 14px;
      span {
        width: 7px; height: 7px; border-radius: 50%; background: var(--fb-text-muted);
        animation: bounce 1.1s infinite ease-in-out;
        &:nth-child(2) { animation-delay: 0.15s; }
        &:nth-child(3) { animation-delay: 0.3s; }
      }
    }
    @keyframes bounce {
      0%, 80%, 100% { transform: scale(0.7); opacity: 0.5; }
      40% { transform: scale(1.1); opacity: 1; }
    }
    .quick-topics {
      display: flex; gap: 6px; overflow-x: auto; padding: 8px 10px;
      background: var(--fb-surface); border-top: 1px solid var(--fb-border);
      button {
        border: 1px solid var(--fb-border); background: var(--fb-bg); color: var(--fb-text);
        font-size: 11.5px; font-weight: 600; padding: 5px 10px; border-radius: 999px;
        white-space: nowrap; cursor: pointer;
        &:hover { border-color: var(--fb-blue); color: var(--fb-blue); background: var(--fb-blue-soft); }
      }
    }
    .bw-input-bar {
      display: flex; gap: 8px; padding: 10px; background: var(--fb-surface);
      border-top: 1px solid var(--fb-border);
      .fb-input { border-radius: 999px; padding: 8px 14px; font-size: 13px; }
      .send-btn { width: 38px; height: 38px; padding: 0; border-radius: 50%; flex-shrink: 0; .ms-icon { font-size: 19px; } }
    }
    @media (max-width: 1024px) {
      .chatbot-root {
        bottom: calc(76px + env(safe-area-inset-bottom, 0px));
        right: 14px;
      }
      .bot-fab { height: 44px; padding: 0 14px; font-size: 13px; .ms-icon { font-size: 20px; } }
      .bot-window { width: calc(100vw - 24px); max-height: 64vh; }
    }
  `]
})
export class HelpChatbotComponent implements OnDestroy {
  @ViewChild('chatBody') chatBody?: ElementRef<HTMLDivElement>;

  open = signal(false);
  hiddenOnRoute = signal(false);
  thinking = signal(false);
  messages = signal<BotMessage[]>([]);
  draft = '';
  private nextId = 1;
  private routeSub?: Subscription;
  private awaitingContinue = false;
  private inactivityTimer: any = null;
  private autoCloseTimer: any = null;
  private readonly INACTIVITY_MS = 30000; // 30s sin escribir -> pregunta si desea continuar

  constructor(
    private router: Router,
    public auth: AuthService,
    private api: ApiService,
    private state: MarketplaceStateService
  ) {
    const checkRoute = (url: string) => {
      const hide = url.startsWith('/item/') || url.startsWith('/inbox');
      this.hiddenOnRoute.set(hide);
      if (hide) this.open.set(false);
    };
    checkRoute(this.router.url);
    this.routeSub = this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => checkRoute(e.urlAfterRedirects));

    this.initGreeting();
    // Actualiza el saludo automáticamente solo cuando cambia el usuario (sin bucle reactivo)
    effect(() => {
      const user = this.auth.user();
      const firstName = user?.name?.split(' ')[0] || '';
      untracked(() => {
        if (this.messages().length <= 1) {
          this.initGreeting(firstName);
        }
      });
    });
  }

  quickTopics(): string[] {
    if (this.auth.isLoggedIn()) {
      return [
        'Ver mi cuenta',
        'Mis publicaciones',
        'Editar mi perfil',
        'Cambiar tema',
        this.state.boostsEnabled ? 'Mi balance y finanzas' : 'Compartir PublicStore',
        'Seguridad y aviso legal',
      ];
    }
    return [
      '¿Cómo funciona Storeplace?',
      'Cambiar tema',
      '¿Es seguro comprar y vender?',
      'Cambiar mi ciudad',
      'Crear cuenta / Iniciar sesión',
    ];
  }

  private initGreeting(explicitFirstName?: string) {
    const firstName = explicitFirstName ?? this.auth.user()?.name?.split(' ')[0];
    this.messages.set([
      {
        id: this.nextId++,
        sender: 'bot',
        text: firstName
          ? `¡Hola ${firstName}! ¿En qué te podemos ayudar hoy?`
          : '¡Hola! ¿En qué te podemos ayudar hoy?',
        time: new Date(),
      },
    ]);
  }

  toggleOpen() {
    this.open.update((v) => !v);
    if (this.open()) {
      if (this.messages().length <= 1) this.initGreeting();
      this.scrollDown();
    } else {
      this.clearTimers();
    }
  }

  resetChat() {
    this.clearTimers();
    this.awaitingContinue = false;
    this.initGreeting();
  }

  private clearTimers() {
    if (this.inactivityTimer) {
      clearTimeout(this.inactivityTimer);
      this.inactivityTimer = null;
    }
    if (this.autoCloseTimer) {
      clearTimeout(this.autoCloseTimer);
      this.autoCloseTimer = null;
    }
  }

  private scheduleInactivityCheck() {
    this.clearTimers();
    if (!this.open()) return;
    this.inactivityTimer = setTimeout(() => {
      if (!this.open() || this.thinking()) return;
      this.awaitingContinue = true;
      this.pushBot(
        '¿Quieres que te siga ayudando con algo más?',
        [
          { label: 'Sí, seguir aquí', command: 'continue_yes', kind: 'primary' },
          { label: 'No, gracias', command: 'continue_no' },
        ],
        false
      );
      // Si tampoco responde en 30s más, cierra y reinicia automáticamente
      this.autoCloseTimer = setTimeout(() => {
        if (this.open() && this.awaitingContinue) {
          this.finishAndClose('Como no recibí respuesta, cierro la conversación por ahora. ¡Aquí estoy cuando nos necesites!');
        }
      }, this.INACTIVITY_MS);
    }, this.INACTIVITY_MS);
  }

  private finishAndClose(farewell: string) {
    this.clearTimers();
    this.awaitingContinue = false;
    this.pushBot(farewell, undefined, false);
    this.autoCloseTimer = setTimeout(() => {
      this.open.set(false);
      this.initGreeting();
    }, 1400);
  }

  askQuestion(q: string) {
    this.draft = q;
    this.send();
  }

  private pushBot(text: string, actions?: BotAction[], watchInactivity = true) {
    this.thinking.set(false);
    this.messages.update((list) => [
      ...list,
      { id: this.nextId++, sender: 'bot', text, actions, time: new Date() },
    ]);
    this.scrollDown();
    if (watchInactivity && this.messages().length > 1) {
      this.scheduleInactivityCheck();
    }
  }

  send() {
    const text = this.draft.trim();
    if (!text) return;
    this.draft = '';
    this.clearTimers();

    this.messages.update((list) => [
      ...list,
      { id: this.nextId++, sender: 'user', text, time: new Date() },
    ]);
    this.scrollDown();
    this.thinking.set(true);

    setTimeout(() => this.processInput(text), 260);
  }

  private processInput(raw: string) {
    const q = raw
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    // Respuesta directa a "¿Quieres que te siga ayudando?"
    if (this.awaitingContinue) {
      this.awaitingContinue = false;
      if (/^(no|nel|nop|no gracias|ya es todo|nada mas|eso es todo|listo gracias|adios|bye)\b/.test(q)) {
        this.finishAndClose('¡Perfecto, gracias por escribirnos! Cierro la conversación por ahora.');
        return;
      }
      if (/^(si|sii|sip|claro|por favor|dale|ok|vale)$/.test(q)) {
        this.pushBot('¡Con gusto! Dime en qué más te puedo ayudar.');
        return;
      }
    }

    // Despedida directa del usuario en cualquier momento
    if (/^(adios|bye|ya es todo|eso es todo|nada mas|no gracias)$/.test(q)) {
      this.finishAndClose('¡Gracias por escribirnos! Cierro la conversación, aquí estaré cuando me necesites.');
      return;
    }

    // 1. Comandos reales de cambio de tema (Claro / Oscuro)
    if (/(tema|modo oscuro|modo claro|oscuro|claro|dark|light|apariencia)/.test(q)) {
      const wantDark = /(oscuro|dark)/.test(q) && !/(claro|light)/.test(q);
      const wantLight = /(claro|light)/.test(q) && !/(oscuro|dark)/.test(q);
      if (wantDark && !this.state.darkMode()) this.state.toggleDarkMode();
      else if (wantLight && this.state.darkMode()) this.state.toggleDarkMode();
      else if (!wantDark && !wantLight) this.state.toggleDarkMode();

      const currentLabel = this.state.darkMode() ? 'Modo oscuro' : 'Modo claro';
      this.pushBot(`Listo, activé el ${currentLabel} para ti.`, [
        { label: this.state.darkMode() ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro', command: 'toggle_theme' },
      ]);
      return;
    }

    // 2. Comando real: Cambiar nombre del perfil ("cambia mi nombre a Juan Pérez")
    const nameMatch = raw.match(/(?:cambia|actualizar|pon|editar)\s+(?:mi\s+)?nombre\s+(?:a|por)\s+(.+)/i);
    if (nameMatch) {
      if (!this.auth.isLoggedIn()) {
        this.pushBot('Necesitas iniciar sesión primero para editar tu perfil.', [
          { label: 'Iniciar sesión', command: 'open_auth', kind: 'primary' },
        ]);
        return;
      }
      const newName = nameMatch[1].trim();
      if (newName.length < 2) {
        this.pushBot('Escribe un nombre de al menos 2 caracteres (ej: "cambia mi nombre a Erick López").');
        return;
      }
      this.api.updateMyProfile({ name: newName }).subscribe({
        next: () => {
          this.auth.refreshMe().subscribe();
          this.pushBot(`¡Actualizado! Tu nombre en PublicStore ahora es "${newName}".`, [
            { label: 'Ver resumen de mi cuenta', command: 'show_summary' },
          ]);
        },
        error: () => this.pushBot('No se pudo actualizar tu nombre en este momento.'),
      });
      return;
    }

    // 3. Comando real: Cambiar biografía ("cambia mi bio a ...")
    const bioMatch = raw.match(/(?:cambia|actualizar|pon|editar)\s+(?:mi\s+)?(?:bio|biografia|descripcion)\s+(?:a|por)\s+(.+)/i);
    if (bioMatch) {
      if (!this.auth.isLoggedIn()) {
        this.pushBot('Inicia sesión primero para editar tu biografía.', [
          { label: 'Iniciar sesión', command: 'open_auth', kind: 'primary' },
        ]);
        return;
      }
      const newBio = bioMatch[1].trim();
      this.api.updateMyProfile({ bio: newBio }).subscribe({
        next: () => {
          this.auth.refreshMe().subscribe();
          this.pushBot(`¡Listo! Guardé tu nueva biografía:\n"${newBio}"`);
        },
        error: () => this.pushBot('No se pudo actualizar tu biografía.'),
      });
      return;
    }

    // 4. Resumen real de cuenta
    if (/(resumen|ver mi cuenta|mi cuenta|estado de mi cuenta|mis datos|informacion interna)/.test(q)) {
      this.loadAccountSummary();
      return;
    }

    // 5. Administrar publicaciones directo desde el bot
    if (/(administrar.*publicacion|mis publicacion|pausar publicacion|gestionar publicacion|renovar)/.test(q)) {
      this.loadManageListings();
      return;
    }

    // 6. Administrar campañas impulsadas
    if (/(mis campana|administrar campana|pausar campana|publicaciones impulsadas)/.test(q)) {
      this.loadManageCampaigns();
      return;
    }

    // 7. Editar perfil (instrucciones directas)
    if (/(editar.*perfil|cambiar.*nombre|mi perfil|cambiar.*bio)/.test(q)) {
      this.showEditProfileHelp();
      return;
    }

    // 8. Balance, finanzas y tarjetas
    if (/(finanza|saldo|balance|fondo|recarg|tarjeta|pagar|recibo)/.test(q)) {
      if (this.auth.isLoggedIn()) {
        const bal = Number(this.auth.user()?.wallet_balance || 0).toFixed(2);
        this.pushBot(
          `Tu balance actual es de $${bal} MXN.\n\nEn la sección Finanzas puedes agregar fondos desde $10 MXN, administrar tus tarjetas guardadas y descargar/ver tus recibos.`,
          [{ label: 'Abrir Finanzas', route: '/seller/finances', kind: 'primary' }]
        );
      } else {
        this.pushBot('Inicia sesión para consultar tu balance, agregar fondos o administrar tus tarjetas.', [
          { label: 'Iniciar sesión', command: 'open_auth', kind: 'primary' },
        ]);
      }
      return;
    }

    // 9. Publicar artículo o servicio
    if (/(publicar|publico|subir|vender|servicio|fotos|anunciar)/.test(q)) {
      this.pushBot(
        'Puedes publicar artículos, servicios, vehículos o propiedades gratis:\n1. Entra a "+ Crear publicación".\n2. Sube hasta 10 fotos y completa título, precio y descripción.\n3. Solo mostramos tu ciudad general por seguridad.',
        [{ label: 'Crear publicación', route: '/create', kind: 'primary' }]
      );
      return;
    }

    // 10. Estadísticas
    if (/(estadistica|vistas|clics|contact|vendid|conversion|grafica)/.test(q)) {
      this.pushBot(
        'En Estadísticas ves por separado cuánta gente vio tus publicaciones, cuántas se pusieron en contacto y cuántas ventas cerraste con contactos de Storeplace frente a ventas por fuera.',
        [{ label: 'Ver Estadísticas', route: '/seller/insights', kind: 'primary' }]
      );
      return;
    }

    // 10b. Compartir PublicStore
    if (/(compart|invit|whatsapp|recomendar)/.test(q)) {
      this.pushBot(
        'Puedes compartir PublicStore o cualquiera de tus publicaciones en WhatsApp, Facebook o copiando el enlace directo.',
        [{ label: 'Compartir PublicStore ahora', command: 'share_app', kind: 'primary' }]
      );
      return;
    }

    // 11. Impulsar (solo cuando el usuario lo pregunta expresamente)
    if (/(impulsar|alcance|promocion|planes|boost)/.test(q)) {
      this.pushBot(
        'Si deseas destacar alguna publicación, puedes hacerlo desde "Tus publicaciones" con planes accesibles desde $5 hasta $300 MXN diarios. Luego puedes editarla, pausarla o detenerla en "Publicaciones impulsadas".',
        [
          { label: 'Ir a Tus publicaciones', route: '/seller/listings' },
          { label: 'Ver Publicaciones impulsadas', route: '/seller/boosts' },
        ]
      );
      return;
    }

    // 12. Seguridad, cifrado, aviso legal
    if (/(segur|cifrad|estaf|extorsion|direccion|intermediario|legal|privacidad|confianza)/.test(q)) {
      this.pushBot(
        'Seguridad y privacidad en PublicStore:\n• Chats cifrados con AES-256-GCM.\n• Sin direcciones ni colonias públicas.\n• Registro obligatorio para compradores y vendedores.\n• PublicStore no es intermediario en pagos ni entregas.',
        [{ label: 'Abrir Aviso legal y seguridad', command: 'open_legal', kind: 'primary' }]
      );
      return;
    }

    // 13. Ciudad / ubicación / radio
    if (/(ciudad|ubicacion|radio|mapa|km|cerca|estado)/.test(q)) {
      this.pushBot(
        `Tu ciudad actual configurada es ${this.state.city()}. Puedes cambiar de ciudad o ampliar el radio en kilómetros en Google Maps cuando quieras.`,
        [{ label: 'Cambiar ciudad o radio', command: 'open_location', kind: 'primary' }]
      );
      return;
    }

    // 14. Chat / bandeja / guardados
    if (/(chat|mensaje|bandeja|archivar|guardado|favorito)/.test(q)) {
      this.pushBot(
        'En tu Bandeja de entrada puedes chatear cifrado, enviar fotos, compartir puntos de entrega en Google Maps, y desde los 3 puntitos (⋮) de cada chat puedes marcar vendido, archivar o eliminar.',
        [
          { label: 'Ir a Bandeja de entrada', route: '/inbox', kind: 'primary' },
          { label: 'Ver Guardados', route: '/saved' },
        ]
      );
      return;
    }

    // 15. Cuenta / registro / cómo funciona
    if (/(cuenta|registrar|iniciar|sesion|como funciona|storeplace)/.test(q)) {
      this.pushBot(
        'Con una sola cuenta en Storeplace puedes comprar (guardar favoritos y chatear cifrado) y también vender o anunciar servicios cuando quieras.',
        this.auth.isLoggedIn()
          ? [{ label: 'Resumen de mi cuenta', command: 'show_summary', kind: 'primary' }]
          : [{ label: 'Iniciar sesión / Crear cuenta', command: 'open_auth', kind: 'primary' }]
      );
      return;
    }

    // Fallback consultivo
    this.pushBot(
      '¿En qué área específica te gustaría ayuda hoy? Puedes escribirme directamente por ejemplo:\n• "Resumen de mi cuenta"\n• "Administrar mis publicaciones"\n• "Cambia mi nombre a [tu nombre]"\n• "Pon modo oscuro" / "Pon modo claro"\n• "Seguridad y aviso legal"',
      this.auth.isLoggedIn()
        ? [
            { label: 'Resumen de cuenta', command: 'show_summary' },
            { label: 'Mis publicaciones', command: 'manage_listings' },
            { label: 'Cambiar tema', command: 'toggle_theme' },
          ]
        : [
            { label: 'Cambiar tema', command: 'toggle_theme' },
            { label: 'Aviso legal', command: 'open_legal' },
          ]
    );
  }

  private loadAccountSummary() {
    if (!this.auth.isLoggedIn()) {
      this.pushBot('Inicia sesión para consultar y administrar la información de tu cuenta.', [
        { label: 'Iniciar sesión', command: 'open_auth', kind: 'primary' },
      ]);
      return;
    }

    this.api.getAccountSummary().subscribe({
      next: (res) => {
        const s = res.summary;
        this.pushBot(
          `Resumen de tu cuenta (${s.name}):\n• Correo: ${s.email}\n• Ciudad: ${s.city || this.state.city()}\n• Calificación: ★ ${s.avg_rating}\n• Balance disponible: $${Number(s.wallet_balance).toFixed(2)} MXN (${s.saved_cards} tarjetas)\n• Publicaciones: ${s.active_listings} activas · ${s.paused_listings} pausadas · ${s.sold_listings} vendidas\n• Chats: ${s.chats_count} (${s.unread_messages} sin leer) · Guardados: ${s.saved_count}`,
          [
            { label: 'Administrar publicaciones', command: 'manage_listings' },
            { label: 'Administrar campañas', command: 'manage_campaigns' },
            { label: 'Editar perfil', command: 'edit_profile_help' },
            { label: 'Ir a Finanzas', route: '/seller/finances' },
          ]
        );
      },
      error: () => this.pushBot('No se pudo cargar el resumen de tu cuenta en este momento.'),
    });
  }

  private loadManageListings() {
    if (!this.auth.isLoggedIn()) {
      this.pushBot('Inicia sesión para administrar tus publicaciones.', [
        { label: 'Iniciar sesión', command: 'open_auth', kind: 'primary' },
      ]);
      return;
    }

    this.api.getMyListings().subscribe({
      next: (res) => {
        const items = res.listings.slice(0, 5);
        if (items.length === 0) {
          this.pushBot('Todavía no tienes publicaciones creadas. ¿Quieres publicar tu primer artículo o servicio?', [
            { label: '+ Crear publicación', route: '/create', kind: 'primary' },
          ]);
          return;
        }

        const lines = items.map(
          (l, idx) =>
            `${idx + 1}. ${l.title.slice(0, 38)} (${l.status === 'active' ? 'Disponible' : l.status === 'paused' ? 'Pausada' : l.status === 'sold' ? 'Vendida' : l.status})`
        );
        const actions: BotAction[] = [];
        for (const l of items.slice(0, 3)) {
          const short = l.title.slice(0, 18);
          if (l.status === 'active') {
            actions.push({ label: `Pausar "${short}..."`, command: 'listing_pause', targetId: l.id, targetTitle: l.title });
            actions.push({ label: `Renovar "${short}..."`, command: 'listing_renew', targetId: l.id, targetTitle: l.title });
          } else if (l.status === 'paused') {
            actions.push({ label: `Activar "${short}..."`, command: 'listing_activate', targetId: l.id, targetTitle: l.title, kind: 'primary' });
          }
        }
        actions.push({ label: 'Abrir Tus publicaciones →', route: '/seller/listings' });

        this.pushBot(`Tus publicaciones recientes (${res.listings.length} total):\n${lines.join('\n')}\n\nPuedes pausar, activar o renovar directo desde aquí:`, actions);
      },
      error: () => this.pushBot('No se pudieron cargar tus publicaciones.'),
    });
  }

  private loadManageCampaigns() {
    if (!this.auth.isLoggedIn()) {
      this.pushBot('Inicia sesión para administrar tus campañas.', [
        { label: 'Iniciar sesión', command: 'open_auth', kind: 'primary' },
      ]);
      return;
    }

    this.api.getMyBoosts().subscribe({
      next: (res) => {
        const cmps = res.campaigns.slice(0, 4);
        if (cmps.length === 0) {
          this.pushBot('No tienes campañas activas o guardadas actualmente.', [
            { label: 'Ir a Tus publicaciones', route: '/seller/listings' },
          ]);
          return;
        }

        const lines = cmps.map(
          (c, i) => `${i + 1}. ${(c.listing_title || '').slice(0, 34)} · ${c.status} ($${Number(c.budget_spent).toFixed(0)}/$${Number(c.budget_total).toFixed(0)})`
        );
        const actions: BotAction[] = [];
        for (const c of cmps) {
          const short = (c.listing_title || '').slice(0, 18);
          if (c.status === 'active') {
            actions.push({ label: `Pausar "${short}..."`, command: 'campaign_pause', targetId: c.id, targetTitle: c.listing_title });
          } else if (c.status === 'paused') {
            actions.push({ label: `Reanudar "${short}..."`, command: 'campaign_resume', targetId: c.id, targetTitle: c.listing_title, kind: 'primary' });
          }
        }
        actions.push({ label: 'Abrir tabla completa →', route: '/seller/boosts' });

        this.pushBot(`Tus publicaciones impulsadas:\n${lines.join('\n')}`, actions);
      },
      error: () => this.pushBot('No se pudieron cargar tus campañas.'),
    });
  }

  private showEditProfileHelp() {
    if (!this.auth.isLoggedIn()) {
      this.pushBot('Inicia sesión primero para administrar tu perfil.', [
        { label: 'Iniciar sesión', command: 'open_auth', kind: 'primary' },
      ]);
      return;
    }
    const u = this.auth.user()!;
    this.pushBot(
      `Datos actuales de tu perfil:\n• Nombre: ${u.name}\n• Correo: ${u.email}\n• Biografía: ${u.bio || '(sin biografía)'}\n\nPuedes editarlo escribiéndome aquí mismo:\n• "Cambia mi nombre a Tu Nuevo Nombre"\n• "Cambia mi bio a Tu descripción"`,
      [
        { label: 'Cambiar tema visual', command: 'toggle_theme' },
        { label: 'Cambiar ciudad', command: 'open_location' },
      ]
    );
  }

  runAction(act: BotAction) {
    this.clearTimers();
    if (act.command === 'continue_yes') {
      this.awaitingContinue = false;
      this.pushBot('¡Perfecto! Dime en qué más te puedo ayudar.');
      return;
    }
    if (act.command === 'continue_no') {
      this.finishAndClose('¡Gracias por escribirnos! Cerrando la conversación...');
      return;
    }
    if (act.command === 'open_auth') {
      this.auth.openAuthModal('login');
      this.open.set(false);
      return;
    }
    if (act.command === 'open_location') {
      this.state.locationModalOpen.set(true);
      this.open.set(false);
      return;
    }
    if (act.command === 'open_legal') {
      this.state.legalModalOpen.set(true);
      this.open.set(false);
      return;
    }
    if (act.command === 'toggle_theme') {
      this.state.toggleDarkMode();
      this.pushBot(`Tema cambiado a ${this.state.darkMode() ? 'Modo oscuro' : 'Modo claro'}.`);
      return;
    }
    if (act.command === 'share_app') {
      this.state.shareApp();
      this.open.set(false);
      return;
    }
    if (act.command === 'show_summary') {
      this.thinking.set(true);
      this.loadAccountSummary();
      return;
    }
    if (act.command === 'manage_listings') {
      this.thinking.set(true);
      this.loadManageListings();
      return;
    }
    if (act.command === 'manage_campaigns') {
      this.thinking.set(true);
      this.loadManageCampaigns();
      return;
    }
    if (act.command === 'edit_profile_help') {
      this.showEditProfileHelp();
      return;
    }
    if (act.command === 'listing_pause' && act.targetId) {
      this.api.updateListingStatus(act.targetId, { status: 'paused' }).subscribe({
        next: () => this.pushBot(`Publicación "${act.targetTitle}" pausada correctamente.`, [{ label: 'Ver mis publicaciones', command: 'manage_listings' }]),
        error: () => this.pushBot('No se pudo pausar la publicación.'),
      });
      return;
    }
    if (act.command === 'listing_activate' && act.targetId) {
      this.api.updateListingStatus(act.targetId, { status: 'active' }).subscribe({
        next: () => this.pushBot(`Publicación "${act.targetTitle}" reactivada.`, [{ label: 'Ver mis publicaciones', command: 'manage_listings' }]),
        error: () => this.pushBot('No se pudo activar la publicación.'),
      });
      return;
    }
    if (act.command === 'listing_renew' && act.targetId) {
      this.api.updateListingStatus(act.targetId, { renew: true }).subscribe({
        next: () => this.pushBot(`¡Publicación "${act.targetTitle}" renovada en el feed!`),
        error: () => this.pushBot('No se pudo renovar la publicación.'),
      });
      return;
    }
    if (act.command === 'campaign_pause' && act.targetId) {
      this.api.updateBoostStatus(act.targetId, 'paused').subscribe({
        next: () => this.pushBot(`Campaña de "${act.targetTitle}" pausada.`, [{ label: 'Ver campañas', command: 'manage_campaigns' }]),
        error: () => this.pushBot('No se pudo pausar la campaña.'),
      });
      return;
    }
    if (act.command === 'campaign_resume' && act.targetId) {
      this.api.updateBoostStatus(act.targetId, 'active').subscribe({
        next: () => this.pushBot(`Campaña de "${act.targetTitle}" reanudada.`, [{ label: 'Ver campañas', command: 'manage_campaigns' }]),
        error: () => this.pushBot('No se pudo reanudar la campaña.'),
      });
      return;
    }
    if (act.route) {
      if (!this.auth.isLoggedIn() && act.route !== '/') {
        this.auth.openAuthModal('login');
      } else {
        this.router.navigateByUrl(act.route);
      }
      this.open.set(false);
    }
  }

  private scrollDown() {
    setTimeout(() => {
      if (this.chatBody) {
        this.chatBody.nativeElement.scrollTop = this.chatBody.nativeElement.scrollHeight;
      }
    }, 30);
  }

  ngOnDestroy() {
    this.routeSub?.unsubscribe();
    this.clearTimers();
  }
}
