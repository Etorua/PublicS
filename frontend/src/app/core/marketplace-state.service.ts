import { Injectable, computed, signal } from '@angular/core';
import { Category, Listing, NotificationItem } from './models';
import { environment } from '../../environments/environment';

export interface ToastMessage {
  id: number;
  text: string;
  type: 'info' | 'success' | 'error';
}

export interface SharePayload {
  heading?: string;
  subtitle?: string;
  title: string;
  text: string;
  url: string;
}

export interface ConfirmDialogOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  icon?: string;
}

interface StoredLocation {
  city: string;
  neighborhood?: string;
  lat: number;
  lng: number;
  radiusKm: number;
  source: 'default' | 'gps' | 'manual';
}

const LOCATION_STORAGE_KEY = 'publicstore_location_v1';
const PROMPT_DISMISSED_KEY = 'publicstore_loc_prompt_dismissed';
const ASKED_ONCE_KEY = 'publicstore_loc_asked_once';

@Injectable({ providedIn: 'root' })
export class MarketplaceStateService {
  // Filtros globales del feed
  searchQuery = signal<string>('');
  selectedCategory = signal<string>('all');
  minPrice = signal<string>('');
  maxPrice = signal<string>('');
  condition = signal<string>('all');
  sortBy = signal<string>('recommended');

  // Ubicación y radio de alcance (con persistencia)
  city = signal<string>('Ciudad de México');
  neighborhood = signal<string>('');
  lat = signal<number>(19.4326);
  lng = signal<number>(-99.1332);
  radiusKm = signal<number>(0); // 0 = Todo el país / Sin límite
  locationSource = signal<'default' | 'gps' | 'manual'>('default');
  locatingGps = signal<boolean>(false);
  autoGpsEnabled = signal<boolean>(localStorage.getItem('publicstore_auto_gps') !== 'false');
  locationPromptDismissed = signal<boolean>(
    localStorage.getItem(PROMPT_DISMISSED_KEY) === 'true'
  );

  // Catálogos y contadores
  categories = signal<Category[]>([]);
  unreadMessagesCount = signal<number>(0);
  notifications = signal<NotificationItem[]>([]);
  unreadNotificationsCount = signal<number>(0);

  // Señales de sincronización en vivo (Web <-> Móvil)
  feedRefreshTick = signal<number>(0);
  userDataRefreshTick = signal<number>(0);

  bumpFeedRefresh() {
    this.feedRefreshTick.update((n) => n + 1);
  }

  bumpUserDataRefresh() {
    this.userDataRefreshTick.update((n) => n + 1);
  }

  // Modales globales y visibilidad
  /** Activar en true cuando haya más usuarios para mostrar opciones de Impulsar y Finanzas */
  readonly boostsEnabled: boolean = false;
  mobileNavHidden = signal<boolean>(false);
  shareTarget = signal<SharePayload | null>(null);
  confirmDialog = signal<ConfirmDialogOptions | null>(null);
  boostTargetListing = signal<Listing | null>(null);
  locationModalOpen = signal<boolean>(false);
  locationWelcomeOpen = signal<boolean>(false);
  legalModalOpen = signal<boolean>(false);
  filtersModalOpen = signal<boolean>(false);

  activeFiltersCount = computed(() => {
    let count = 0;
    if (this.selectedCategory() !== 'all') count++;
    if (this.minPrice()) count++;
    if (this.maxPrice()) count++;
    if (this.condition() !== 'all') count++;
    if (this.sortBy() !== 'recommended') count++;
    return count;
  });

  // Tema oscuro
  darkMode = signal<boolean>(localStorage.getItem('publicstore_dark') === 'true');

  // Toasts
  toasts = signal<ToastMessage[]>([]);
  private toastId = 1;
  private confirmResolver: ((ok: boolean) => void) | null = null;

  constructor() {
    this.applyTheme();
    this.loadStoredLocation();
  }

  private loadStoredLocation() {
    try {
      const raw = localStorage.getItem(LOCATION_STORAGE_KEY);
      if (!raw) return;
      const parsed: StoredLocation = JSON.parse(raw);
      if (parsed.city && Number.isFinite(parsed.lat) && Number.isFinite(parsed.lng)) {
        this.city.set(parsed.city);
        this.neighborhood.set(parsed.neighborhood || '');
        this.lat.set(parsed.lat);
        this.lng.set(parsed.lng);
        this.radiusKm.set(Number(parsed.radiusKm) || 0);
        this.locationSource.set(parsed.source || 'manual');
      }
    } catch {
      // Ignorar storage corrupto
    }
  }

  setLocation(
    city: string,
    lat: number,
    lng: number,
    radiusKm: number,
    source: 'default' | 'gps' | 'manual' = 'manual',
    neighborhood = ''
  ) {
    this.city.set(city);
    this.neighborhood.set(neighborhood);
    this.lat.set(lat);
    this.lng.set(lng);
    this.radiusKm.set(radiusKm);
    this.locationSource.set(source);
    const payload: StoredLocation = { city, neighborhood, lat, lng, radiusKm, source };
    localStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(payload));
  }

  dismissLocationPrompt() {
    this.locationPromptDismissed.set(true);
    this.locationWelcomeOpen.set(false);
    localStorage.setItem(PROMPT_DISMISSED_KEY, 'true');
  }

  private apiUrl(path: string): string {
    const isNative = Boolean((globalThis as any)?.Capacitor?.isNativePlatform?.());
    const rawBase = (environment.apiBaseUrl || '').replace(/\/$/, '');
    const base = isNative || !environment.production ? rawBase : '';
    return base ? `${base}${path}` : path;
  }

  async reverseGeocode(lat: number, lng: number): Promise<{ city: string; neighborhood: string }> {
    try {
      const resp = await fetch(this.apiUrl(`/api/auth/reverse-geocode?lat=${lat}&lng=${lng}`));
      if (!resp.ok) throw new Error('reverse_failed');
      const data = await resp.json();
      return {
        city: data.city || 'Mi ubicación',
        neighborhood: data.neighborhood || '',
      };
    } catch {
      return { city: 'Mi ubicación actual', neighborhood: '' };
    }
  }

  async searchPlace(q: string): Promise<Array<{
    display_name: string;
    city: string;
    neighborhood: string;
    lat: number;
    lng: number;
  }>> {
    try {
      const resp = await fetch(this.apiUrl(`/api/auth/search-place?q=${encodeURIComponent(q)}`));
      if (!resp.ok) return [];
      const data = await resp.json();
      return data.results || [];
    } catch {
      return [];
    }
  }

  private async fallbackIpLocation(): Promise<{
    city: string;
    neighborhood: string;
    lat: number;
    lng: number;
  } | null> {
    try {
      const resp = await fetch(this.apiUrl('/api/auth/geolocate'));
      if (!resp.ok) return null;
      const data = await resp.json();
      if (Number.isFinite(data.lat) && Number.isFinite(data.lng)) {
        return {
          city: data.city || 'Mi ubicación',
          neighborhood: data.neighborhood || '',
          lat: Number(data.lat),
          lng: Number(data.lng),
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  setAutoGpsEnabled(enabled: boolean) {
    this.autoGpsEnabled.set(enabled);
    localStorage.setItem('publicstore_auto_gps', String(enabled));
    if (!enabled) {
      this.dismissLocationPrompt();
      if (this.locationSource() === 'gps') {
        this.setLocation(this.city(), this.lat(), this.lng(), this.radiusKm(), 'manual', this.neighborhood());
      }
    } else {
      localStorage.removeItem(PROMPT_DISMISSED_KEY);
      this.locationPromptDismissed.set(false);
      this.detectCurrentLocation(true, false);
    }
  }

  async requestInitialLocationOnce() {
    if (!this.autoGpsEnabled()) {
      return;
    }
    // Si ya eligió manualmente o ya otorgó GPS real antes, solo refrescar si ya tenía permiso
    if (this.locationSource() === 'manual' || this.locationPromptDismissed()) {
      return;
    }

    if (this.locationSource() === 'gps') {
      if (window.isSecureContext && navigator.geolocation) {
        this.detectCurrentLocation(true, true);
      }
      return;
    }

    // Revisar estado del permiso nativo del navegador si existe Permissions API
    try {
      const perm = await (navigator as any).permissions?.query?.({ name: 'geolocation' });
      if (perm?.state === 'granted') {
        this.detectCurrentLocation(true, true);
        return;
      }
    } catch {
      // Safari / WebViews sin Permissions API
    }

    // Mostrar el aviso de permiso de ubicación al abrir y disparar el diálogo nativo en HTTPS/app
    this.locationWelcomeOpen.set(true);

    if (window.isSecureContext && navigator.geolocation) {
      localStorage.setItem(ASKED_ONCE_KEY, 'true');
      const loc = await this.detectCurrentLocation(true, true);
      if (loc && (loc.method === 'gps' || loc.method === 'network')) {
        this.locationWelcomeOpen.set(false);
      }
    }
  }

  detectCurrentLocation(applyToFeed = true, silent = false): Promise<{
    city: string;
    neighborhood: string;
    lat: number;
    lng: number;
    method?: 'gps' | 'network' | 'ip';
    accuracyMeters?: number;
  } | null> {
    return new Promise((resolve) => {
      const finishWith = (
        loc: {
          city: string;
          neighborhood: string;
          lat: number;
          lng: number;
          method?: 'gps' | 'network' | 'ip';
          accuracyMeters?: number;
        } | null
      ) => {
        this.locatingGps.set(false);
        if (!loc) {
          if (!silent) {
            this.showToast(
              'No pudimos detectar tu ciudad automáticamente. Puedes elegirla en el mapa.',
              'error'
            );
          }
          resolve(null);
          return;
        }
        if (applyToFeed) {
          const isRealGps = loc.method === 'gps' || loc.method === 'network';
          this.setLocation(loc.city, loc.lat, loc.lng, this.radiusKm(), isRealGps ? 'gps' : 'default', '');
          if (isRealGps) {
            this.dismissLocationPrompt();
          }
          if (!silent) {
            const label =
              loc.method === 'gps' && loc.accuracyMeters
                ? `GPS calibrado en ${loc.city} (±${Math.round(loc.accuracyMeters)} m)`
                : `Ubicación calibrada en ${loc.city}`;
            this.showToast(label, 'success');
          }
        }
        resolve(loc);
      };

      this.locatingGps.set(true);

      if (!navigator.geolocation) {
        this.fallbackIpLocation().then((ipLoc) =>
          finishWith(ipLoc ? { ...ipLoc, method: 'ip' } : null)
        );
        return;
      }

      const onSuccess = async (pos: GeolocationPosition, method: 'gps' | 'network') => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        const place = await this.reverseGeocode(lat, lng);
        finishWith({
          ...place,
          lat,
          lng,
          method,
          accuracyMeters: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : undefined,
        });
      };

      // Paso 1: intentar GPS de alta precisión (4.5s)
      navigator.geolocation.getCurrentPosition(
        (pos) => onSuccess(pos, 'gps'),
        () => {
          // Paso 2: respaldo por ubicación de red del navegador
          navigator.geolocation.getCurrentPosition(
            (pos) => onSuccess(pos, 'network'),
            async () => {
              // Paso 3: respaldo automático por IP en backend
              const ipLoc = await this.fallbackIpLocation();
              finishWith(ipLoc ? { ...ipLoc, method: 'ip' } : null);
            },
            { enableHighAccuracy: false, timeout: 4500, maximumAge: 300000 }
          );
        },
        { enableHighAccuracy: true, timeout: 4500, maximumAge: 60000 }
      );
    });
  }

  toggleDarkMode() {
    this.darkMode.update((v) => !v);
    localStorage.setItem('publicstore_dark', String(this.darkMode()));
    this.applyTheme();
  }

  private applyTheme() {
    if (this.darkMode()) {
      document.documentElement.classList.add('dark-theme');
      document.body.classList.add('dark-theme');
    } else {
      document.documentElement.classList.remove('dark-theme');
      document.body.classList.remove('dark-theme');
    }
  }

  openBoostModal(listing: Listing) {
    if (!this.boostsEnabled) return;
    this.boostTargetListing.set(listing);
  }

  closeBoostModal() {
    this.boostTargetListing.set(null);
  }

  askConfirm(opts: ConfirmDialogOptions): Promise<boolean> {
    if (this.confirmResolver) {
      this.confirmResolver(false);
      this.confirmResolver = null;
    }
    this.confirmDialog.set(opts);
    return new Promise<boolean>((resolve) => {
      this.confirmResolver = resolve;
    });
  }

  resolveConfirm(ok: boolean) {
    this.confirmDialog.set(null);
    if (this.confirmResolver) {
      const fn = this.confirmResolver;
      this.confirmResolver = null;
      fn(ok);
    }
  }

  private publicOrigin(): string {
    const isNative = Boolean((globalThis as any)?.Capacitor?.isNativePlatform?.());
    if (isNative) return 'https://publicstore.com.mx';
    if (typeof window !== 'undefined' && window.location.origin.startsWith('http')) {
      return window.location.origin;
    }
    return 'https://publicstore.com.mx';
  }

  async openShare(payload: SharePayload) {
    const isTouchWidth =
      typeof window !== 'undefined' && window.matchMedia('(max-width: 1024px)').matches;
    if (isTouchWidth && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: payload.title, text: payload.text, url: payload.url });
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }
    this.shareTarget.set(payload);
  }

  shareApp() {
    const origin = this.publicOrigin();
    this.openShare({
      heading: 'Compartir PublicStore',
      subtitle: 'Invita a amigos y conocidos a comprar, vender o anunciar gratis.',
      title: 'PublicStore · Storeplace',
      text: 'Compra, vende y anuncia productos, vehículos, propiedades y servicios cerca de ti gratis en PublicStore · Storeplace:',
      url: `${origin}/`,
    });
  }

  shareListing(listing: Listing) {
    const origin = this.publicOrigin();
    const isJob = listing.listing_type === 'job';
    const priceNum = Number(listing.price || 0);
    const period = isJob && listing.extra_attributes?.['salary_period'] ? ` · ${listing.extra_attributes['salary_period']}` : '';
    const priceTxt = listing.is_free || priceNum === 0
      ? (isJob ? 'Sueldo a convenir' : 'Gratis')
      : `$${priceNum.toLocaleString('es-MX')} ${listing.currency || 'MXN'}${period}`;
    const cityTxt = listing.city ? ` en ${listing.city}` : '';
    this.openShare({
      heading: isJob ? 'Compartir vacante' : 'Compartir publicación',
      subtitle: `${listing.title} · ${priceTxt}`,
      title: `${listing.title} · PublicStore`,
      text: isJob
        ? `Mira esta vacante "${listing.title}" (${priceTxt})${cityTxt} en PublicStore:`
        : `Mira "${listing.title}" (${priceTxt})${cityTxt} en PublicStore:`,
      url: `${origin}/item/${listing.id}`,
    });
  }

  showToast(text: string, type: 'info' | 'success' | 'error' = 'info') {
    const id = this.toastId++;
    this.toasts.update((list) => [...list, { id, text, type }]);
    setTimeout(() => {
      this.toasts.update((list) => list.filter((t) => t.id !== id));
    }, 3600);
  }

  resetFilters() {
    this.searchQuery.set('');
    this.selectedCategory.set('all');
    this.minPrice.set('');
    this.maxPrice.set('');
    this.condition.set('all');
    this.sortBy.set('recommended');
    if (this.radiusKm() > 0) {
      this.setLocation(this.city(), this.lat(), this.lng(), 0, this.locationSource(), this.neighborhood());
    }
  }
}
