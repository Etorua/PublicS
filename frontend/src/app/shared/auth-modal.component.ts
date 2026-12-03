import { Component, effect, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../core/auth.service';
import { MarketplaceStateService } from '../core/marketplace-state.service';
import { PRESET_CITIES } from '../core/models';

type SocialProvider = 'google' | 'facebook' | 'microsoft';
declare global {
  interface Window {
    google?: any;
    PublicStoreNative?: {
      openFacebookApp: (authUrl: string) => 'app_opened' | 'web_opened' | 'unavailable';
    };
  }
}

@Component({
  selector: 'app-auth-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    @if (auth.authModalOpen()) {
      <div class="fb-modal-backdrop" (click)="onBackdropClick($event)">
        <div class="fb-modal auth-box" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <div>
              <h2>
                @if (forgotStep() !== 'none') {
                  Recuperar contraseña
                } @else if (activeProvider()) {
                  Continuar con {{ providerLabel(activeProvider()!) }}
                } @else {
                  {{ mode() === 'login' ? 'Iniciar sesión en PublicStore' : 'Crear cuenta nueva' }}
                }
              </h2>
              <p>
                @if (forgotStep() === 'email') {
                  Te enviaremos un código de verificación de 6 dígitos válido por 15 minutos.
                } @else if (forgotStep() === 'code') {
                  Ingresa el código de 6 dígitos enviado a {{ resetEmail }} y elige tu nueva clave.
                } @else if (activeProvider()) {
                  Conecta tu cuenta para activar tu bandeja de entrada, chat y panel de vendedor.
                } @else {
                  Compra, vende, activa tu bandeja de entrada e impulsa tus publicaciones.
                }
              </p>
            </div>
            <button class="fb-btn-icon" (click)="closeModal()">
              <span class="ms-icon">close</span>
            </button>
          </div>

          @if (error()) {
            <div class="error-banner">{{ error() }}</div>
          }
          @if (infoMsg()) {
            <div class="info-banner">{{ infoMsg() }}</div>
          }

          <!-- Flujo: ¿Olvidaste tu contraseña? -->
          @if (forgotStep() === 'email') {
            <form (ngSubmit)="sendResetCode()" class="auth-form">
              <div class="field">
                <label>Correo electrónico registrado</label>
                <input
                  class="fb-input"
                  type="email"
                  [(ngModel)]="resetEmail"
                  name="resetEmail"
                  required
                  placeholder="tu@correo.com"
                />
              </div>

              <button class="fb-btn fb-btn-primary full-btn" type="submit" [disabled]="loading()">
                <span class="ms-icon">mail</span>
                {{ loading() ? 'Enviando código...' : 'Enviar código de 6 dígitos' }}
              </button>

              <div class="switch-mode">
                <button type="button" class="link-btn" (click)="exitForgot($event)">
                  Volver
                </button>
              </div>
            </form>
          } @else if (forgotStep() === 'code') {
            @if (devResetCode()) {
              <div class="dev-code-box">
                <span class="ms-icon">developer_mode</span>
                <div>
                  <strong>Código de prueba local (sin SMTP configurado aún):</strong>
                  <span class="dev-digits">{{ devResetCode() }}</span>
                </div>
              </div>
            }

            <form (ngSubmit)="confirmReset()" class="auth-form">
              <div class="field">
                <label>Código de verificación (6 dígitos)</label>
                <input
                  class="fb-input code-input"
                  [(ngModel)]="resetCode"
                  name="resetCode"
                  maxlength="6"
                  required
                  placeholder="000000"
                />
              </div>

              <div class="field">
                <label>Nueva contraseña (mínimo 8 caracteres)</label>
                <input
                  class="fb-input"
                  type="password"
                  [(ngModel)]="resetNewPass"
                  name="resetNewPass"
                  minlength="8"
                  required
                  placeholder="Mínimo 8 caracteres"
                />
              </div>

              <div class="field">
                <label>Confirmar nueva contraseña</label>
                <input
                  class="fb-input"
                  type="password"
                  [(ngModel)]="resetConfirmPass"
                  name="resetConfirmPass"
                  minlength="8"
                  required
                  placeholder="Repite tu nueva contraseña"
                />
              </div>

              <button class="fb-btn fb-btn-primary full-btn" type="submit" [disabled]="loading()">
                <span class="ms-icon">lock_reset</span>
                {{ loading() ? 'Actualizando contraseña...' : 'Restablecer contraseña' }}
              </button>

              <div class="switch-mode">
                <button type="button" class="link-btn" (click)="$event.stopPropagation(); forgotStep.set('email'); error.set('')">
                  Reenviar código
                </button>
                <span>·</span>
                <button type="button" class="link-btn" (click)="exitForgot($event)">
                  Volver
                </button>
              </div>
            </form>
          } @else if (activeProvider()) {
            <!-- Paso de acceso con Google / Facebook / Microsoft -->
            <div class="provider-card" [ngClass]="'prov-' + activeProvider()">
              <div class="pc-head">
                <div class="pc-badges">
                  <span class="prov-badge">{{ providerLabel(activeProvider()!) }}</span>
                  <span class="mode-tag">
                    {{ activeProvider() === 'facebook' ? 'Vinculación con app de Facebook' : 'Modo prueba local · OAuth 2.0 listo' }}
                  </span>
                </div>
                <button type="button" class="link-btn" (click)="activeProvider.set(null); error.set(''); infoMsg.set('')">
                  Cambiar método
                </button>
              </div>

              @if (activeProvider() === 'facebook') {
                <div class="fb-app-box">
                  <div class="fb-app-text">
                    <strong>Conecta tu app de Facebook</strong>
                    <span>Abre la aplicación de Facebook instalada en tu teléfono para autorizar y vincular tu cuenta.</span>
                  </div>
                  <button type="button" class="fb-app-launch-btn" (click)="openFacebookAppForLinking()">
                    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                      <path fill="#ffffff" d="M22 12.07C22 6.48 17.52 2 12 2S2 6.48 2 12.07c0 5.02 3.66 9.18 8.44 9.93v-7.03H7.9v-2.9h2.54V9.85c0-2.51 1.49-3.9 3.78-3.9 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56v1.88h2.78l-.44 2.9h-2.34V22c4.78-.75 8.43-4.91 8.43-9.93z"/>
                    </svg>
                    <span>Abrir app de Facebook</span>
                  </button>
                </div>
              }

              <form (ngSubmit)="submitSocial()" class="auth-form">
                <div class="field">
                  <label>Nombre completo</label>
                  <input
                    class="fb-input"
                    [(ngModel)]="socialName"
                    name="socialName"
                    required
                    placeholder="Ej. Erick López"
                  />
                </div>

                @if (activeProvider() === 'google') {
                  <div class="field">
                    <label>Correo de Google</label>
                    <div class="domain-input-wrap">
                      <input
                        class="domain-user-input"
                        type="text"
                        inputmode="email"
                        autocapitalize="none"
                        autocomplete="username"
                        [ngModel]="socialEmailUser"
                        (ngModelChange)="onSocialEmailUserChange($event, '@gmail.com')"
                        name="socialEmailUser"
                        required
                        placeholder="tu.usuario"
                      />
                      <span class="domain-suffix-pill">&#64;gmail.com</span>
                    </div>
                  </div>
                } @else if (activeProvider() === 'microsoft') {
                  <div class="field">
                    <label>Correo de Microsoft</label>
                    <div class="domain-input-wrap">
                      <input
                        class="domain-user-input"
                        type="text"
                        inputmode="email"
                        autocapitalize="none"
                        autocomplete="username"
                        [ngModel]="socialEmailUser"
                        (ngModelChange)="onSocialEmailUserChange($event, microsoftDomain)"
                        name="socialEmailUser"
                        required
                        placeholder="tu.usuario"
                      />
                      <select
                        class="domain-suffix-select"
                        [(ngModel)]="microsoftDomain"
                        name="microsoftDomain"
                        aria-label="Dominio de Microsoft"
                      >
                        <option value="@outlook.com">&#64;outlook.com</option>
                        <option value="@hotmail.com">&#64;hotmail.com</option>
                        <option value="@live.com">&#64;live.com</option>
                      </select>
                    </div>
                  </div>
                } @else {
                  <div class="field">
                    <label>Correo asociado a Facebook</label>
                    <input
                      class="fb-input"
                      type="email"
                      [(ngModel)]="socialEmail"
                      name="socialEmail"
                      required
                      placeholder="tu@correo.com"
                    />
                  </div>
                }

                @if (activeProvider() === 'google') {
                  <label class="remember-row">
                    <input
                      type="checkbox"
                      [(ngModel)]="rememberGoogleAccount"
                      name="rememberGoogleAccount"
                    />
                    <span>Recordar mi cuenta de Google en este dispositivo</span>
                  </label>
                }

                <button class="fb-btn fb-btn-primary full-btn" type="submit" [disabled]="loading()">
                  {{ loading() ? 'Conectando cuenta...' : ('Continuar como ' + (socialName || 'usuario')) }}
                </button>
              </form>
            </div>
          } @else {
            <!-- Cuenta de Google recordada para entrar con 1 solo toque -->
            @if (auth.rememberedGoogle(); as remembered) {
              <div class="remembered-google-card">
                <div class="rg-top">
                  <div class="rg-badge">
                    <svg viewBox="0 0 24 24" width="15" height="15">
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.7 2.87c2.16-1.99 3.72-4.93 3.72-8.69z"/>
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/>
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.7-2.87c-.98.66-2.23 1.06-3.58 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    </svg>
                    <span>Cuenta de Google guardada</span>
                  </div>
                  <button
                    type="button"
                    class="rg-forget-btn"
                    (click)="forgetGoogleAccount()"
                    title="Olvidar esta cuenta en este dispositivo"
                  >
                    Olvidar
                  </button>
                </div>

                <div class="rg-account">
                  <img
                    [src]="remembered.avatar_url || ('https://ui-avatars.com/api/?name=' + remembered.name + '&background=EA4335&color=fff')"
                    [alt]="remembered.name"
                  />
                  <div class="rg-info">
                    <div class="rg-name">{{ remembered.name }}</div>
                    <div class="rg-email">{{ remembered.email }}</div>
                  </div>
                </div>

                <button
                  type="button"
                  class="fb-btn fb-btn-primary rg-continue-btn"
                  [disabled]="loading()"
                  (click)="continueWithRememberedGoogle()"
                >
                  <span class="ms-icon">login</span>
                  <span>{{ loading() ? 'Iniciando sesión...' : ('Continuar como ' + remembered.name) }}</span>
                </button>

                <button
                  type="button"
                  class="rg-other-btn"
                  [disabled]="loading()"
                  (click)="useAnotherGoogleAccount()"
                >
                  Usar otra cuenta de Google
                </button>
              </div>
            }

            <!-- Botones oficiales de acceso rápido con Google, Facebook y Microsoft -->
            <div class="social-stack">
              @if (!auth.rememberedGoogle()) {
                <button type="button" class="social-btn google" [disabled]="loading()" (click)="startSocial('google')">
                  <svg viewBox="0 0 24 24" width="20" height="20">
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.7 2.87c2.16-1.99 3.72-4.93 3.72-8.69z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.7-2.87c-.98.66-2.23 1.06-3.58 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  </svg>
                  <span>Continuar con Google</span>
                </button>
              }

              <button type="button" class="social-btn facebook" [disabled]="loading()" (click)="startSocial('facebook')">
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                  <path fill="#1877F2" d="M22 12.07C22 6.48 17.52 2 12 2S2 6.48 2 12.07c0 5.02 3.66 9.18 8.44 9.93v-7.03H7.9v-2.9h2.54V9.85c0-2.51 1.49-3.9 3.78-3.9 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56v1.88h2.78l-.44 2.9h-2.34V22c4.78-.75 8.43-4.91 8.43-9.93z"/>
                </svg>
                <span>Continuar con Facebook</span>
              </button>

              <button type="button" class="social-btn microsoft" [disabled]="loading()" (click)="startSocial('microsoft')">
                <svg viewBox="0 0 23 23" width="19" height="19">
                  <path fill="#f25022" d="M1 1h10v10H1z"/>
                  <path fill="#7fba00" d="M12 1h10v10H12z"/>
                  <path fill="#00a4ef" d="M1 12h10v10H1z"/>
                  <path fill="#ffb900" d="M12 12h10v10H12z"/>
                </svg>
                <span>Continuar con Microsoft</span>
              </button>
            </div>

            <div class="or-divider"><span>o usa tu correo electrónico</span></div>

            <form (ngSubmit)="submit()" class="auth-form">
              @if (mode() === 'register') {
                <div class="field">
                  <label>Nombre completo</label>
                  <input class="fb-input" [(ngModel)]="name" name="name" required placeholder="Ej. Laura Gómez" />
                </div>
              }

              <div class="field">
                <label>Correo electrónico</label>
                <input class="fb-input" type="email" [(ngModel)]="email" name="email" required placeholder="tu@correo.com" />
              </div>

              <div class="field">
                <div class="pass-label-row">
                  <label>Contraseña</label>
                  @if (mode() === 'login') {
                    <button type="button" class="forgot-link" (click)="openForgot()">
                      ¿Olvidaste tu contraseña?
                    </button>
                  }
                </div>
                <input class="fb-input" type="password" [(ngModel)]="password" name="password" required placeholder="Mínimo 6 caracteres" />
              </div>

              <button class="fb-btn fb-btn-primary full-btn" type="submit" [disabled]="loading()">
                {{ loading() ? 'Procesando...' : (mode() === 'login' ? 'Iniciar sesión' : 'Crear cuenta gratis') }}
              </button>
            </form>

            <div class="switch-mode">
              @if (mode() === 'login') {
                <span>¿No tienes cuenta?</span>
                <button type="button" class="link-btn" (click)="mode.set('register'); error.set('')">Crear cuenta nueva</button>
              } @else {
                <span>¿Ya tienes una cuenta?</span>
                <button type="button" class="link-btn" (click)="mode.set('login'); error.set('')">Iniciar sesión</button>
              }
            </div>
          }
        </div>
      </div>
    }
  `,
  styles: [`
    .auth-box { max-width: 455px; padding: 22px; }
    .remembered-google-card {
      background: var(--fb-bg);
      border: 1.5px solid rgba(13, 148, 136, 0.35);
      border-radius: 14px; padding: 12px; margin-bottom: 12px;
      display: flex; flex-direction: column; gap: 10px;
    }
    .rg-top {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
    }
    .rg-badge {
      display: inline-flex; align-items: center; gap: 6px;
      font-size: 11.5px; font-weight: 700; color: var(--fb-text-secondary);
    }
    .rg-forget-btn {
      border: none; background: transparent; color: var(--fb-text-muted);
      font-size: 11.5px; font-weight: 600; cursor: pointer; padding: 2px 6px; border-radius: 6px;
      &:hover { background: var(--fb-red-soft); color: var(--fb-red); }
    }
    .rg-account {
      display: flex; align-items: center; gap: 10px;
      img {
        width: 42px; height: 42px; border-radius: 10px; object-fit: cover; flex-shrink: 0;
        border: 1px solid var(--fb-border);
      }
      .rg-info { min-width: 0; flex: 1; }
      .rg-name {
        font-size: 14.5px; font-weight: 800; color: var(--fb-text);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .rg-email {
        font-size: 12px; color: var(--fb-text-secondary);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
    }
    .rg-continue-btn {
      width: 100%; padding: 10px 14px; font-size: 14px; font-weight: 700;
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      .ms-icon { font-size: 18px; }
    }
    .rg-other-btn {
      width: 100%; border: none; background: transparent;
      color: var(--fb-blue); font-size: 12.5px; font-weight: 700;
      cursor: pointer; padding: 4px; border-radius: 8px;
      &:hover { background: var(--fb-blue-soft); }
    }
    .remember-row {
      display: flex; align-items: center; gap: 8px;
      font-size: 12.5px; font-weight: 600; color: var(--fb-text-secondary);
      cursor: pointer; user-select: none;
      input { accent-color: var(--fb-blue); width: 16px; height: 16px; cursor: pointer; }
    }
    .modal-header {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;
      margin-bottom: 14px; padding-bottom: 12px; border-bottom: 1px solid var(--fb-border);
      h2 { margin: 0 0 4px; font-size: 20px; }
      p { margin: 0; font-size: 13px; color: var(--fb-text-secondary); }
    }
    .social-stack { display: flex; flex-direction: column; gap: 8px; margin-bottom: 14px; }
    .social-btn {
      width: 100%; display: flex; align-items: center; justify-content: center; gap: 10px;
      padding: 10px 14px; border-radius: 10px; border: 1px solid var(--fb-border);
      background: var(--fb-surface); color: var(--fb-text); font-size: 14px; font-weight: 600;
      cursor: pointer; transition: background 0.15s ease, border-color 0.15s ease;
      &:hover:not(:disabled) { background: var(--fb-surface-hover); border-color: var(--fb-divider); }
      &:disabled { opacity: 0.6; cursor: wait; }
    }
    .or-divider {
      display: flex; align-items: center; gap: 10px; margin: 12px 0;
      color: var(--fb-text-muted); font-size: 12px;
      &::before, &::after { content: ''; flex: 1; height: 1px; background: var(--fb-border); }
    }
    .provider-card {
      background: var(--fb-bg); border: 1px solid var(--fb-border);
      border-radius: 12px; padding: 14px; margin-bottom: 4px;
      .pc-head {
        display: flex; justify-content: space-between; align-items: center; gap: 8px;
        margin-bottom: 12px;
      }
      .pc-badges { display: flex; flex-direction: column; gap: 3px; }
      .prov-badge {
        display: inline-block; width: fit-content; padding: 3px 10px; border-radius: 999px;
        font-size: 12px; font-weight: 700;
        background: var(--fb-blue-soft); color: var(--fb-blue);
      }
      .mode-tag { font-size: 11px; color: var(--fb-text-muted); font-weight: 600; }
    }
    .domain-input-wrap {
      display: flex; align-items: stretch; width: 100%;
      background: var(--fb-surface); border: 1px solid var(--fb-border);
      border-radius: 10px; overflow: hidden;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
      &:focus-within {
        border-color: var(--fb-blue);
        box-shadow: 0 0 0 3px rgba(13, 148, 136, 0.14);
      }
    }
    .domain-user-input {
      flex: 1; min-width: 0; border: none; outline: none; background: transparent;
      color: var(--fb-text); padding: 10px 12px; font-size: 14px;
    }
    .domain-suffix-pill {
      display: inline-flex; align-items: center; padding: 0 12px;
      background: var(--fb-surface-alt); border-left: 1px solid var(--fb-border);
      color: var(--fb-text-secondary); font-size: 13px; font-weight: 700;
      white-space: nowrap; user-select: none;
    }
    .domain-suffix-select {
      border: none; border-left: 1px solid var(--fb-border); outline: none;
      background: var(--fb-surface-alt); color: var(--fb-text);
      padding: 0 10px; font-size: 13px; font-weight: 700; cursor: pointer;
    }
    .fb-app-box {
      display: flex; flex-direction: column; gap: 10px;
      padding: 12px; margin-bottom: 12px; border-radius: 10px;
      background: rgba(24, 119, 242, 0.08); border: 1px solid rgba(24, 119, 242, 0.25);
    }
    .fb-app-text {
      strong { display: block; font-size: 13.5px; color: var(--fb-text); margin-bottom: 2px; }
      span { display: block; font-size: 12px; color: var(--fb-text-secondary); line-height: 1.4; }
    }
    .fb-app-launch-btn {
      width: 100%; display: inline-flex; align-items: center; justify-content: center; gap: 8px;
      padding: 10px 14px; border-radius: 9px; border: none;
      background: #1877F2; color: #fff; font-size: 14px; font-weight: 700; cursor: pointer;
      &:hover { filter: brightness(1.06); }
    }
    .auth-form { display: flex; flex-direction: column; gap: 12px; }
    .field label { display: block; font-size: 13px; font-weight: 600; margin-bottom: 5px; }
    .pass-label-row {
      display: flex; justify-content: space-between; align-items: center; margin-bottom: 5px;
      label { margin: 0; }
    }
    .forgot-link {
      border: none; background: none; color: var(--fb-blue); font-size: 12px; font-weight: 700;
      cursor: pointer; padding: 0;
      &:hover { text-decoration: underline; }
    }
    .code-input {
      font-size: 20px; font-weight: 800; letter-spacing: 6px; text-align: center;
    }
    .full-btn { width: 100%; padding: 11px; font-size: 15px; margin-top: 4px; }
    .error-banner {
      background: var(--fb-red-soft); color: var(--fb-red);
      padding: 10px 12px; border-radius: 8px; font-size: 13px; font-weight: 600; margin-bottom: 12px;
    }
    .info-banner {
      background: var(--fb-blue-soft); color: var(--fb-blue);
      padding: 10px 12px; border-radius: 8px; font-size: 12.5px; font-weight: 600; margin-bottom: 12px;
    }
    .dev-code-box {
      display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 10px;
      background: var(--fb-amber-soft); border: 1px solid rgba(217, 119, 6, 0.35); color: #92400e;
      margin-bottom: 12px; font-size: 12px;
      .ms-icon { font-size: 22px; flex-shrink: 0; }
      strong { display: block; margin-bottom: 2px; }
      .dev-digits { font-size: 18px; font-weight: 800; letter-spacing: 4px; color: #0f172a; }
    }
    .switch-mode {
      margin-top: 12px; text-align: center; font-size: 13px; color: var(--fb-text-secondary);
      display: flex; justify-content: center; gap: 6px; align-items: center;
    }
    .link-btn {
      background: none; border: none; color: var(--fb-blue); font-weight: 700; cursor: pointer; font-size: 13px;
      &:hover { text-decoration: underline; }
    }
  `]
})
export class AuthModalComponent implements OnInit {
  mode = signal<'login' | 'register'>('login');
  loading = signal(false);
  error = signal('');
  infoMsg = signal('');
  activeProvider = signal<SocialProvider | null>(null);
  forgotStep = signal<'none' | 'email' | 'code'>('none');
  devResetCode = signal<string | null>(null);

  oauthConfig = signal<{
    google: { enabled: boolean; client_id: string | null };
    microsoft: { enabled: boolean; client_id: string | null };
    facebook: { enabled: boolean; app_id: string | null };
    mail_live: boolean;
  } | null>(null);

  name = '';
  email = '';
  password = '';
  socialName = '';
  socialEmail = '';
  socialEmailUser = '';
  rememberGoogleAccount = true;
  microsoftDomain: '@outlook.com' | '@hotmail.com' | '@live.com' = '@outlook.com';
  resetEmail = '';
  resetCode = '';
  resetNewPass = '';
  resetConfirmPass = '';
  cities = PRESET_CITIES;

  constructor(
    public auth: AuthService,
    private state: MarketplaceStateService
  ) {
    effect(() => {
      if (this.auth.authModalOpen()) {
        this.mode.set(this.auth.authModalMode());
        this.activeProvider.set(null);
        this.forgotStep.set('none');
        this.error.set('');
        this.infoMsg.set('');
        this.devResetCode.set(null);
      }
    });
  }

  ngOnInit() {
    this.auth.getOAuthConfig().subscribe({
      next: (cfg) => this.oauthConfig.set(cfg),
    });
  }

  onBackdropClick(event: MouseEvent) {
    if (event.target === event.currentTarget) {
      this.closeModal();
    }
  }

  closeModal() {
    this.activeProvider.set(null);
    this.forgotStep.set('none');
    this.error.set('');
    this.infoMsg.set('');
    this.devResetCode.set(null);
    this.auth.closeAuthModal();
  }

  providerLabel(p: SocialProvider): string {
    if (p === 'google') return 'Google';
    if (p === 'facebook') return 'Facebook';
    return 'Microsoft';
  }

  openForgot() {
    this.error.set('');
    this.infoMsg.set('');
    this.devResetCode.set(null);
    this.resetEmail = this.email.trim();
    this.resetCode = '';
    this.resetNewPass = '';
    this.resetConfirmPass = '';
    this.forgotStep.set('email');
  }

  exitForgot(event?: Event) {
    event?.preventDefault();
    event?.stopPropagation();
    this.forgotStep.set('none');
    this.activeProvider.set(null);
    this.mode.set('login');
    this.error.set('');
    this.infoMsg.set('');
    this.devResetCode.set(null);
  }

  sendResetCode() {
    this.error.set('');
    this.infoMsg.set('');
    if (!this.resetEmail.trim()) {
      this.error.set('Ingresa tu correo electrónico.');
      return;
    }
    this.loading.set(true);
    this.auth.requestPasswordReset(this.resetEmail.trim()).subscribe({
      next: (res) => {
        this.loading.set(false);
        this.infoMsg.set(res.message);
        this.devResetCode.set(res.dev_code || null);
        this.forgotStep.set('code');
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err.error?.error || 'No se pudo enviar el código de recuperación.');
      },
    });
  }

  confirmReset() {
    this.error.set('');
    if (this.resetNewPass.length < 8) {
      this.error.set('La nueva contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (this.resetNewPass !== this.resetConfirmPass) {
      this.error.set('Las contraseñas no coinciden.');
      return;
    }
    this.loading.set(true);
    this.auth
      .resetPassword({
        email: this.resetEmail.trim(),
        code: this.resetCode.trim(),
        new_password: this.resetNewPass,
      })
      .subscribe({
        next: (res) => {
          this.loading.set(false);
          this.email = this.resetEmail.trim();
          this.password = '';
          this.exitForgot();
          this.mode.set('login');
          this.infoMsg.set(res.message);
          this.state.showToast('Contraseña restablecida correctamente.', 'success');
        },
        error: (err) => {
          this.loading.set(false);
          this.error.set(err.error?.error || 'No se pudo restablecer la contraseña.');
        },
      });
  }

  continueWithRememberedGoogle() {
    const cfg = this.oauthConfig();
    if (cfg?.google.enabled && cfg.google.client_id) {
      this.launchRealGoogleOAuth(cfg.google.client_id, true);
      return;
    }
    this.error.set('');
    this.infoMsg.set('');
    const req$ = this.auth.quickLoginRememberedGoogle(
      this.state.city() || 'Hermosillo',
      this.state.lat() || 29.0729,
      this.state.lng() || -110.9559
    );
    if (!req$) return;
    this.loading.set(true);
    req$.subscribe({
      next: (res) => {
        this.loading.set(false);
        this.closeModal();
        this.state.showToast(`¡Hola de nuevo, ${res.user.name}!`, 'success');
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err.error?.error || 'No se pudo iniciar sesión con tu cuenta guardada.');
      },
    });
  }

  useAnotherGoogleAccount() {
    this.error.set('');
    this.infoMsg.set('');
    const cfg = this.oauthConfig();
    if (cfg?.google.enabled && cfg.google.client_id) {
      this.launchRealGoogleOAuth(cfg.google.client_id, false);
      return;
    }
    this.activeProvider.set('google');
    this.socialName = '';
    this.socialEmail = '';
    this.socialEmailUser = '';
    this.rememberGoogleAccount = true;
  }

  forgetGoogleAccount() {
    this.auth.forgetRememberedGoogle();
    this.state.showToast('Se quitó la cuenta de Google guardada.', 'info');
  }

  startSocial(provider: SocialProvider) {
    this.error.set('');
    this.infoMsg.set('');
    const cfg = this.oauthConfig();

    // Si el proveedor tiene Client ID real configurado en backend/.env, abre OAuth 2.0 real
    if (provider === 'google' && cfg?.google.enabled && cfg.google.client_id) {
      this.launchRealGoogleOAuth(cfg.google.client_id, true);
      return;
    }
    if (provider === 'microsoft' && cfg?.microsoft.enabled && cfg.microsoft.client_id) {
      this.launchOAuthPopup(
        'microsoft',
        `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=${encodeURIComponent(cfg.microsoft.client_id)}&response_type=token&redirect_uri=${encodeURIComponent(window.location.origin)}&scope=User.Read`
      );
      return;
    }
    if (provider === 'facebook' && cfg?.facebook.enabled && cfg.facebook.app_id) {
      const fbOAuthUrl = `https://www.facebook.com/v19.0/dialog/oauth?client_id=${encodeURIComponent(cfg.facebook.app_id)}&redirect_uri=${encodeURIComponent(window.location.origin)}&response_type=token&scope=email,public_profile`;
      if (window.PublicStoreNative?.openFacebookApp) {
        window.PublicStoreNative.openFacebookApp(fbOAuthUrl);
        return;
      }
      this.launchOAuthPopup('facebook', fbOAuthUrl);
      return;
    }

    // Modo prueba local cuando aún no se han pegado las llaves OAuth en backend/.env
    this.activeProvider.set(provider);
    this.socialName = '';
    this.socialEmail = '';
    this.socialEmailUser = '';
    this.microsoftDomain = '@outlook.com';

    if (provider === 'facebook') {
      this.openFacebookAppForLinking();
    }
  }

  onSocialEmailUserChange(raw: string, domain: string) {
    const cleaned = (raw || '').trim().toLowerCase();
    // Si el usuario pega su correo completo con @, conservamos solo la parte del usuario (y detectamos dominio Microsoft)
    if (cleaned.includes('@')) {
      const [userPart, domPart] = cleaned.split('@');
      this.socialEmailUser = userPart;
      if (this.activeProvider() === 'microsoft' && domPart) {
        if (domPart.startsWith('hotmail')) this.microsoftDomain = '@hotmail.com';
        else if (domPart.startsWith('live')) this.microsoftDomain = '@live.com';
        else this.microsoftDomain = '@outlook.com';
      }
      return;
    }
    this.socialEmailUser = cleaned.replace(domain, '');
  }

  openFacebookAppForLinking() {
    const cfg = this.oauthConfig();
    const fbUrl = cfg?.facebook.enabled && cfg.facebook.app_id
      ? `https://www.facebook.com/v19.0/dialog/oauth?client_id=${encodeURIComponent(cfg.facebook.app_id)}&redirect_uri=${encodeURIComponent('mx.publicstore.app://oauth/facebook')}&response_type=token&scope=email,public_profile`
      : 'https://m.facebook.com/login/';

    if (window.PublicStoreNative?.openFacebookApp) {
      const result = window.PublicStoreNative.openFacebookApp(fbUrl);
      if (result === 'app_opened') {
        this.infoMsg.set('Se abrió la aplicación de Facebook. Al regresar, confirma tus datos para completar la vinculación.');
      } else if (result === 'web_opened') {
        this.infoMsg.set('No se detectó la app de Facebook instalada en este dispositivo; se abrió Facebook en el navegador para vincular.');
      } else {
        this.infoMsg.set('No se pudo abrir Facebook automáticamente. Puedes completar tus datos aquí para vincular.');
      }
      return;
    }

    window.open(fbUrl, '_blank', 'noopener');
    this.infoMsg.set('Se abrió Facebook en una nueva pestaña para vincular tu cuenta.');
  }

  private launchRealGoogleOAuth(clientId: string, autoSelect = true) {
    this.loading.set(true);
    const runInit = () => {
      try {
        window.google.accounts.id.initialize({
          client_id: clientId,
          auto_select: autoSelect,
          callback: (response: any) => {
            if (!response?.credential) {
              this.loading.set(false);
              this.error.set('No se recibió el token de Google.');
              return;
            }
            this.auth.oauthGoogle(response.credential).subscribe({
              next: (res) => {
                this.loading.set(false);
                this.closeModal();
                this.state.showToast(`¡Bienvenido(a), ${res.user.name}!`, 'success');
              },
              error: (err) => {
                this.loading.set(false);
                this.error.set(err.error?.error || 'Error al verificar Google.');
              },
            });
          },
        });
        window.google.accounts.id.prompt(() => this.loading.set(false));
      } catch {
        this.loading.set(false);
        this.error.set('No se pudo abrir la ventana de Google.');
      }
    };

    if (window.google?.accounts?.id) {
      runInit();
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = runInit;
    script.onerror = () => {
      this.loading.set(false);
      this.error.set('No se pudo cargar Google Sign-In.');
    };
    document.head.appendChild(script);
  }

  private launchOAuthPopup(provider: 'microsoft' | 'facebook', authUrl: string) {
    const popup = window.open(authUrl, `oauth_${provider}`, 'width=520,height=640');
    if (!popup) {
      this.error.set('Permite las ventanas emergentes para iniciar sesión.');
      return;
    }
    this.loading.set(true);
    const timer = setInterval(() => {
      if (popup.closed) {
        clearInterval(timer);
        this.loading.set(false);
        return;
      }
      try {
        if (popup.location.origin === window.location.origin && popup.location.hash) {
          const hashParams = new URLSearchParams(popup.location.hash.slice(1));
          const token = hashParams.get('access_token');
          clearInterval(timer);
          popup.close();
          if (!token) {
            this.loading.set(false);
            this.error.set('No se completó la autorización.');
            return;
          }
          const req$ = provider === 'microsoft' ? this.auth.oauthMicrosoft(token) : this.auth.oauthFacebook(token);
          req$.subscribe({
            next: (res) => {
              this.loading.set(false);
              this.closeModal();
              this.state.showToast(`¡Bienvenido(a), ${res.user.name}!`, 'success');
            },
            error: (err) => {
              this.loading.set(false);
              this.error.set(err.error?.error || 'No se pudo verificar tu cuenta.');
            },
          });
        }
      } catch {
        // Cross-origin mientras el usuario autentica en Microsoft/Facebook
      }
    }, 350);
  }

  submitSocial() {
    const prov = this.activeProvider();
    if (!prov) return;
    this.error.set('');

    let finalEmail = this.socialEmail.trim();
    if (prov === 'google') {
      const userPart = this.socialEmailUser.trim().replace(/@.*$/, '');
      if (!userPart) {
        this.error.set('Ingresa tu usuario de Gmail.');
        return;
      }
      finalEmail = `${userPart}@gmail.com`;
    } else if (prov === 'microsoft') {
      const userPart = this.socialEmailUser.trim().replace(/@.*$/, '');
      if (!userPart) {
        this.error.set('Ingresa tu usuario de Outlook.');
        return;
      }
      finalEmail = `${userPart}${this.microsoftDomain}`;
    }

    this.loading.set(true);

    this.auth
      .socialLogin(
        {
          provider: prov,
          email: finalEmail,
          name: this.socialName.trim(),
          city: this.state.city() || 'Hermosillo',
          lat: this.state.lat() || 29.0729,
          lng: this.state.lng() || -110.9559,
        },
        prov === 'google' ? this.rememberGoogleAccount : true
      )
      .subscribe({
        next: (res) => {
          this.loading.set(false);
          this.closeModal();
          this.state.showToast(
            res.is_new
              ? `¡Cuenta creada con ${this.providerLabel(prov)}! Bienvenido(a), ${res.user.name}.`
              : `¡Hola de nuevo, ${res.user.name}!`,
            'success'
          );
        },
        error: (err) => {
          this.loading.set(false);
          this.error.set(err.error?.error || 'No se pudo conectar la cuenta.');
        },
      });
  }

  submit() {
    this.error.set('');
    this.loading.set(true);

    if (this.mode() === 'login') {
      this.auth.login(this.email, this.password).subscribe({
        next: (res) => {
          this.loading.set(false);
          this.closeModal();
          this.state.showToast(`¡Bienvenido de vuelta, ${res.user.name}!`, 'success');
        },
        error: (err) => {
          this.loading.set(false);
          this.error.set(err.error?.error || 'Credenciales incorrectas.');
        },
      });
    } else {
      this.auth
        .register({
          name: this.name,
          email: this.email,
          password: this.password,
          city: this.state.city() || 'Hermosillo',
          lat: this.state.lat() || 29.0729,
          lng: this.state.lng() || -110.9559,
        })
        .subscribe({
          next: (res) => {
            this.loading.set(false);
            this.closeModal();
            this.state.showToast(`¡Cuenta creada! Bienvenido(a), ${res.user.name}.`, 'success');
          },
          error: (err) => {
            this.loading.set(false);
            this.error.set(err.error?.error || 'No se pudo crear la cuenta.');
          },
        });
    }
  }
}
