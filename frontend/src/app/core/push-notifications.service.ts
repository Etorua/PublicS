import { Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

export interface PushPrefs {
  message: boolean;
  offer: boolean;
  review: boolean;
  boost_active: boolean;
  system: boolean;
}

@Injectable({ providedIn: 'root' })
export class PushNotificationsService {
  readonly isNativeCapacitor = Boolean((globalThis as any)?.Capacitor?.isNativePlatform?.());
  readonly isIos =
    /iPad|iPhone|iPod/i.test(navigator.userAgent || '') ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  readonly isStandalone = Boolean(
    window.matchMedia?.('(display-mode: standalone)')?.matches || (navigator as any)?.standalone
  );

  supported = signal<boolean>(false);
  needsIosHomeScreen = signal<boolean>(false);
  serverEnabled = signal<boolean>(false);
  permission = signal<NotificationPermission>('default');
  subscribed = signal<boolean>(false);
  busy = signal<boolean>(false);
  prefs = signal<PushPrefs>({
    message: true,
    offer: true,
    review: true,
    boost_active: true,
    system: true,
  });

  private vapidPublicKey: string | null = null;

  constructor(private http: HttpClient) {
    this.detectSupport();
  }

  private detectSupport() {
    if (this.isNativeCapacitor) {
      this.supported.set(false);
      return;
    }
    if (this.isIos && !this.isStandalone) {
      this.needsIosHomeScreen.set(true);
      this.supported.set(false);
      return;
    }
    const ok =
      window.isSecureContext &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window;
    this.supported.set(ok);
    if (ok) {
      this.permission.set(Notification.permission);
    }
  }

  async syncState(isLoggedIn: boolean) {
    this.detectSupport();
    if (isLoggedIn) {
      this.loadPreferences();
    }
    if (!this.supported()) return;

    try {
      const cfg = await firstValueFrom(
        this.http.get<{ enabled: boolean; publicKey: string | null }>('/api/auth/push/vapid-key')
      );
      this.serverEnabled.set(Boolean(cfg.enabled && cfg.publicKey));
      this.vapidPublicKey = cfg.publicKey;
    } catch {
      this.serverEnabled.set(false);
      return;
    }

    if (!this.serverEnabled()) return;

    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      this.permission.set(Notification.permission);

      if (existing && Notification.permission === 'granted' && isLoggedIn) {
        const json = existing.toJSON();
        if (json.endpoint && json.keys?.['p256dh'] && json.keys?.['auth']) {
          await firstValueFrom(
            this.http.post('/api/auth/push/subscribe', {
              endpoint: json.endpoint,
              keys: json.keys,
            })
          );
          this.subscribed.set(true);
          return;
        }
      }
      this.subscribed.set(Boolean(existing && Notification.permission === 'granted'));
    } catch {
      this.subscribed.set(false);
    }
  }

  async enablePush(): Promise<{ ok: boolean; message: string }> {
    if (this.needsIosHomeScreen()) {
      return {
        ok: false,
        message: 'En iPhone, primero agrega PublicStore a tu pantalla de inicio (Compartir → Agregar a inicio) y luego activa las notificaciones.',
      };
    }
    if (!this.supported()) {
      return {
        ok: false,
        message: 'Tu navegador actual no soporta notificaciones Push.',
      };
    }

    this.busy.set(true);
    try {
      if (!this.vapidPublicKey) {
        const cfg = await firstValueFrom(
          this.http.get<{ enabled: boolean; publicKey: string | null }>('/api/auth/push/vapid-key')
        );
        this.serverEnabled.set(Boolean(cfg.enabled && cfg.publicKey));
        this.vapidPublicKey = cfg.publicKey;
      }

      if (!this.vapidPublicKey) {
        return { ok: false, message: 'El servidor de notificaciones Push aún no está habilitado.' };
      }

      const perm = await Notification.requestPermission();
      this.permission.set(perm);
      if (perm !== 'granted') {
        return {
          ok: false,
          message:
            perm === 'denied'
              ? 'Bloqueaste las notificaciones en tu navegador/celular. Actívalas en Ajustes para recibir avisos.'
              : 'No se concedió permiso de notificaciones.',
        };
      }

      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: this.urlBase64ToUint8Array(this.vapidPublicKey),
        });
      }

      const json = sub.toJSON();
      await firstValueFrom(
        this.http.post('/api/auth/push/subscribe', {
          endpoint: json.endpoint,
          keys: json.keys,
        })
      );

      this.subscribed.set(true);
      return {
        ok: true,
        message: '¡Notificaciones Push activadas! Recibirás mensajes, ofertas, calificaciones y alertas en tu celular.',
      };
    } catch (err: any) {
      return {
        ok: false,
        message: err?.error?.error || 'No se pudieron activar las notificaciones Push.',
      };
    } finally {
      this.busy.set(false);
    }
  }

  async disablePush(): Promise<void> {
    if (!this.supported()) return;
    this.busy.set(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      const endpoint = sub?.endpoint;
      if (sub) {
        await sub.unsubscribe().catch(() => {});
      }
      await firstValueFrom(
        this.http.request('DELETE', '/api/auth/push/subscribe', {
          body: endpoint ? { endpoint } : {},
        })
      ).catch(() => {});
      this.subscribed.set(false);
    } finally {
      this.busy.set(false);
    }
  }

  async loadPreferences(): Promise<void> {
    try {
      const res = await firstValueFrom(
        this.http.get<{ preferences: PushPrefs }>('/api/auth/push/preferences')
      );
      if (res?.preferences) {
        this.prefs.set(res.preferences);
      }
    } catch {
      // Mantener valores actuales
    }
  }

  async setPreference(key: keyof PushPrefs, value: boolean): Promise<boolean> {
    const prev = this.prefs();
    const next: PushPrefs = { ...prev, [key]: value };
    this.prefs.set(next);
    try {
      const res = await firstValueFrom(
        this.http.put<{ preferences: PushPrefs }>('/api/auth/push/preferences', { [key]: value })
      );
      if (res?.preferences) {
        this.prefs.set(res.preferences);
      }
      return true;
    } catch {
      this.prefs.set(prev);
      return false;
    }
  }

  async sendTestPush(): Promise<boolean> {
    try {
      const res = await firstValueFrom(
        this.http.post<{ ok: boolean; sent: number }>('/api/auth/push/test', {})
      );
      return Boolean(res?.ok);
    } catch {
      return false;
    }
  }

  private urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const buffer = new ArrayBuffer(rawData.length);
    const outputArray = new Uint8Array(buffer);
    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }
}
