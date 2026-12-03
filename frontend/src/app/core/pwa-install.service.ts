import { Injectable, computed, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class PwaInstallService {
  private deferredPrompt: any = null;

  canNativePrompt = signal<boolean>(false);
  isInstalled = signal<boolean>(false);
  installModalOpen = signal<boolean>(false);

  readonly isIos = /iPad|iPhone|iPod/i.test(navigator.userAgent || '') ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  readonly isAndroid = /Android/i.test(navigator.userAgent || '');
  readonly isNativeCapacitor = Boolean((globalThis as any)?.Capacitor?.isNativePlatform?.());

  showInstallButton = computed(() => !this.isInstalled() && !this.isNativeCapacitor);

  constructor() {
    this.detectInstalledState();

    if (!this.isNativeCapacitor) {
      this.registerServiceWorker();

      window.addEventListener('beforeinstallprompt', (e: Event) => {
        e.preventDefault();
        this.deferredPrompt = e;
        this.canNativePrompt.set(true);
      });

      window.addEventListener('appinstalled', () => {
        this.deferredPrompt = null;
        this.canNativePrompt.set(false);
        this.isInstalled.set(true);
        this.installModalOpen.set(false);
      });
    }
  }

  private detectInstalledState() {
    const standaloneMedia = window.matchMedia?.('(display-mode: standalone)')?.matches;
    const iosStandalone = Boolean((navigator as any)?.standalone);
    this.isInstalled.set(Boolean(standaloneMedia || iosStandalone || this.isNativeCapacitor));
  }

  private registerServiceWorker() {
    if ('serviceWorker' in navigator && window.isSecureContext) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }

  async triggerInstall(): Promise<'accepted' | 'dismissed' | 'guide'> {
    if (this.deferredPrompt) {
      try {
        this.deferredPrompt.prompt();
        const choice = await this.deferredPrompt.userChoice;
        if (choice?.outcome === 'accepted') {
          this.deferredPrompt = null;
          this.canNativePrompt.set(false);
          this.installModalOpen.set(false);
          return 'accepted';
        }
        return 'dismissed';
      } catch {
        // Fallback al modal con instrucciones
      }
    }
    this.installModalOpen.set(true);
    return 'guide';
  }

  closeModal() {
    this.installModalOpen.set(false);
  }
}
