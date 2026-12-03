import { Component, AfterViewChecked, ElementRef, ViewChild, OnDestroy, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import * as L from 'leaflet';
import { MarketplaceStateService } from '../core/marketplace-state.service';
import { PRESET_CITIES } from '../core/models';

interface PlaceSuggestion {
  display_name: string;
  city: string;
  neighborhood: string;
  lat: number;
  lng: number;
}

@Component({
  selector: 'app-location-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    @if (state.locationModalOpen()) {
      <div class="fb-modal-backdrop" (click)="onBackdrop($event)">
        <div class="fb-modal loc-modal" (click)="$event.stopPropagation()">
          <div class="lm-head">
            <div class="lm-title-wrap">
              <span class="lm-ico"><span class="ms-icon">location_on</span></span>
              <div>
                <h2>Ubicación y radio de búsqueda</h2>
                <p>Calibra tu zona para ver anuncios cercanos con distancia real.</p>
              </div>
            </div>
            <button class="fb-btn-icon" (click)="close()">
              <span class="ms-icon">close</span>
            </button>
          </div>

          <div class="lm-body">
            <!-- Buscador moderno con sugerencias en vivo + botón GPS -->
            <div class="search-cal-row">
              <div class="search-box-wrap">
                <span class="ms-icon sb-ico">search</span>
                <input
                  class="fb-input sb-input"
                  [(ngModel)]="tempCity"
                  (ngModelChange)="onSearchInput($event)"
                  (focus)="showSuggestions.set(true)"
                  (keydown.enter)="searchTypedCity()"
                  placeholder="Buscar ciudad, municipio o zona (ej. Hermosillo, CDMX)..."
                  autocomplete="off"
                />
                @if (searchingPlace()) {
                  <span class="sb-spin">...</span>
                }

                @if (showSuggestions() && suggestions().length > 0) {
                  <div class="suggestions-menu fb-card">
                    @for (s of suggestions(); track s.display_name) {
                      <button type="button" class="sug-item" (click)="pickSuggestion(s)">
                        <span class="ms-icon">location_on</span>
                        <div>
                          <strong>{{ s.city }}</strong>
                          <span>{{ s.display_name }}</span>
                        </div>
                      </button>
                    }
                  </div>
                }
              </div>

              <button
                type="button"
                class="fb-btn fb-btn-soft gps-btn"
                [disabled]="state.locatingGps()"
                (click)="useGpsLocation()"
                title="Calibrar con tu ubicación actual"
              >
                <span class="ms-icon">my_location</span>
                <span>{{ state.locatingGps() ? 'Calibrando...' : 'Mi ubicación' }}</span>
              </button>
            </div>

            <!-- Estado de calibración + Selector visual de radio -->
            <div class="radius-panel">
              <div class="rp-head">
                <div class="rp-label">
                  <span>Radio de alcance</span>
                  <strong>{{ tempRadius > 0 ? (tempRadius + ' km') : 'Todo México' }}</strong>
                </div>
                <span class="cal-badge" [ngClass]="'cal-' + calibrationMode()">
                  <span class="ms-icon">{{ calibrationMode() === 'gps' ? 'gps_fixed' : calibrationMode() === 'manual' ? 'touch_app' : 'wifi_tethering' }}</span>
                  {{ calibrationLabel() }}
                </span>
              </div>

              <input
                type="range"
                class="radius-slider"
                min="5"
                max="500"
                step="5"
                [ngModel]="tempRadius > 0 ? tempRadius : 500"
                (ngModelChange)="onSliderChange($event)"
              />

              <div class="radius-chips">
                @for (r of quickRadii; track r.value) {
                  <button
                    type="button"
                    [class.active]="tempRadius === r.value"
                    (click)="setRadius(r.value)"
                  >
                    {{ r.label }}
                  </button>
                }
              </div>
            </div>

            <!-- Mapa interactivo de alta nitidez con controles flotantes estilo app moderna -->
            <div class="map-stage">
              <div class="map-wrap" #mapContainer></div>

              <!-- Selector flotante de estilo de mapa -->
              <div class="floating-layer-toggle">
                <button type="button" [class.active]="mapStyle === 'clean'" (click)="setMapStyle('clean')">Mapa</button>
                <button type="button" [class.active]="mapStyle === 'streets'" (click)="setMapStyle('streets')">Calles</button>
                <button type="button" [class.active]="mapStyle === 'satellite'" (click)="setMapStyle('satellite')">Satélite</button>
              </div>

              <!-- Botón flotante para re-centrar en el pin -->
              <button type="button" class="floating-recenter" (click)="recenterMap()" title="Centrar en mi zona">
                <span class="ms-icon">center_focus_strong</span>
              </button>

              <!-- Píldora inferior de zona calibrada -->
              <div class="floating-status-pill">
                <span class="dot-live"></span>
                <span>
                  <strong>{{ tempCity || 'Zona seleccionada' }}</strong>
                  · {{ tempRadius > 0 ? ('Radio ' + tempRadius + ' km') : 'Sin límite de distancia' }}
                </span>
              </div>
            </div>

            <p class="map-hint">
              <span class="ms-icon">info</span>
              Arrastra el marcador o haz clic en el mapa para calibrar exactamente tu punto central.
            </p>
          </div>

          <div class="lm-foot">
            <button class="fb-btn fb-btn-secondary" (click)="close()">Cancelar</button>
            <button class="fb-btn fb-btn-primary" (click)="apply()">
              <span class="ms-icon">check</span> Aplicar ubicación
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    .loc-modal { max-width: 610px; overflow: visible; }
    .lm-head {
      display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;
      padding: 16px 20px; border-bottom: 1px solid var(--fb-border);
      .lm-title-wrap { display: flex; align-items: center; gap: 11px; }
      .lm-ico {
        width: 40px; height: 40px; border-radius: 11px;
        background: var(--fb-blue-soft); color: var(--fb-blue);
        display: flex; align-items: center; justify-content: center; flex-shrink: 0;
      }
      h2 { margin: 0 0 2px; font-size: 17.5px; font-weight: 800; }
      p { margin: 0; font-size: 12.5px; color: var(--fb-text-secondary); }
    }
    .lm-body { padding: 16px 20px; display: flex; flex-direction: column; gap: 13px; }
    .search-cal-row { display: flex; gap: 8px; align-items: stretch; }
    .search-box-wrap {
      flex: 1; position: relative;
      .sb-ico {
        position: absolute; left: 11px; top: 50%; transform: translateY(-50%);
        font-size: 19px; color: var(--fb-text-muted); pointer-events: none;
      }
      .sb-input { padding-left: 36px; padding-right: 28px; border-radius: 10px; }
      .sb-spin {
        position: absolute; right: 10px; top: 50%; transform: translateY(-50%);
        font-size: 12px; color: var(--fb-text-muted); font-weight: 700;
      }
    }
    .suggestions-menu {
      position: absolute; top: calc(100% + 6px); left: 0; right: 0; z-index: 1500;
      max-height: 220px; overflow-y: auto; padding: 6px;
      box-shadow: var(--fb-shadow-lg); border-radius: 12px;
    }
    .sug-item {
      width: 100%; display: flex; align-items: flex-start; gap: 9px;
      padding: 8px 10px; border: none; background: transparent; border-radius: 8px;
      cursor: pointer; text-align: left; color: var(--fb-text);
      .ms-icon { font-size: 18px; color: var(--fb-blue); margin-top: 2px; }
      strong { display: block; font-size: 13px; font-weight: 700; }
      span { display: block; font-size: 11.5px; color: var(--fb-text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 320px; }
      &:hover { background: var(--fb-surface-hover); }
    }
    .gps-btn { flex-shrink: 0; border-radius: 10px; }

    .radius-panel {
      background: var(--fb-bg); border: 1px solid var(--fb-border);
      border-radius: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 9px;
    }
    .rp-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .rp-label {
      display: flex; align-items: baseline; gap: 8px;
      span { font-size: 12.5px; font-weight: 600; color: var(--fb-text-secondary); }
      strong { font-size: 15px; font-weight: 800; color: var(--fb-blue); }
    }
    .cal-badge {
      display: inline-flex; align-items: center; gap: 4px;
      padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 700;
      background: var(--fb-surface); border: 1px solid var(--fb-border); color: var(--fb-text-secondary);
      .ms-icon { font-size: 14px; color: var(--fb-blue); }
      &.cal-gps { background: var(--fb-green-soft); border-color: transparent; color: var(--fb-green); .ms-icon { color: var(--fb-green); } }
    }
    .radius-slider {
      width: 100%; accent-color: #0d9488; cursor: pointer; height: 6px;
    }
    .radius-chips {
      display: flex; gap: 6px; flex-wrap: wrap;
      button {
        border: 1px solid var(--fb-border); background: var(--fb-surface); color: var(--fb-text-secondary);
        padding: 4px 11px; border-radius: 999px; font-size: 12px; font-weight: 600; cursor: pointer;
        transition: all 0.14s ease;
        &:hover { border-color: var(--fb-blue); color: var(--fb-blue); }
        &.active { background: var(--fb-blue); border-color: var(--fb-blue); color: #fff; }
      }
    }

    .map-stage {
      position: relative; border-radius: 14px; overflow: hidden;
      border: 1px solid var(--fb-border); box-shadow: inset 0 0 0 1px rgba(15, 23, 42, 0.04);
    }
    .map-wrap { height: 300px; width: 100%; }
    .floating-layer-toggle {
      position: absolute; top: 12px; right: 12px; z-index: 500;
      display: inline-flex; gap: 2px; padding: 3px; border-radius: 10px;
      background: rgba(255, 255, 255, 0.9); backdrop-filter: blur(8px);
      border: 1px solid rgba(15, 23, 42, 0.1); box-shadow: 0 4px 14px rgba(15, 23, 42, 0.12);
      button {
        border: none; background: transparent; color: #475569;
        font-size: 11.5px; font-weight: 700; padding: 5px 10px; border-radius: 7px; cursor: pointer;
        &.active { background: #101b2d; color: #ffffff; }
      }
    }
    .floating-recenter {
      position: absolute; bottom: 44px; right: 12px; z-index: 500;
      width: 34px; height: 34px; border-radius: 10px; border: 1px solid rgba(15, 23, 42, 0.12);
      background: rgba(255, 255, 255, 0.92); backdrop-filter: blur(8px); color: #0f172a;
      display: flex; align-items: center; justify-content: center; cursor: pointer;
      box-shadow: 0 4px 12px rgba(15, 23, 42, 0.14);
      .ms-icon { font-size: 19px; }
      &:hover { color: #0d9488; }
    }
    .floating-status-pill {
      position: absolute; bottom: 12px; left: 12px; z-index: 500;
      display: inline-flex; align-items: center; gap: 7px;
      padding: 6px 12px; border-radius: 999px;
      background: rgba(16, 27, 45, 0.88); backdrop-filter: blur(8px); color: #f8fafc;
      font-size: 12px; box-shadow: 0 4px 14px rgba(15, 23, 42, 0.25);
      .dot-live { width: 7px; height: 7px; border-radius: 50%; background: #14b8a6; }
    }
    .map-hint {
      margin: 0; font-size: 12px; color: var(--fb-text-secondary);
      display: flex; align-items: center; gap: 6px;
      .ms-icon { font-size: 16px; color: var(--fb-blue); }
    }
    .lm-foot {
      display: flex; justify-content: flex-end; gap: 10px;
      padding: 14px 20px; border-top: 1px solid var(--fb-border);
    }
    @media (max-width: 600px) {
      .search-cal-row { flex-direction: column; }
    }
  `]
})
export class LocationModalComponent implements AfterViewChecked, OnDestroy {
  @ViewChild('mapContainer') mapContainer?: ElementRef<HTMLDivElement>;

  cities = PRESET_CITIES;
  tempCity = 'Hermosillo';
  tempLat = 29.0729;
  tempLng = -110.9559;
  tempRadius = 25;
  mapStyle: 'clean' | 'streets' | 'satellite' = 'clean';

  quickRadii = [
    { label: '10 km', value: 10 },
    { label: '25 km', value: 25 },
    { label: '50 km', value: 50 },
    { label: '100 km', value: 100 },
    { label: '250 km', value: 250 },
    { label: 'Todo México', value: 0 },
  ];

  suggestions = signal<PlaceSuggestion[]>([]);
  showSuggestions = signal(false);
  searchingPlace = signal(false);
  calibrationMode = signal<'gps' | 'ip' | 'manual'>('ip');
  calibrationAccuracy = signal<number | null>(null);

  private map: L.Map | null = null;
  private tileLayer: L.TileLayer | null = null;
  private circle: L.Circle | null = null;
  private marker: L.Marker | null = null;
  private initializedForOpen = false;
  private searchTimer: any = null;

  constructor(public state: MarketplaceStateService) {}

  ngAfterViewChecked() {
    if (this.state.locationModalOpen() && !this.initializedForOpen && this.mapContainer) {
      this.initializedForOpen = true;
      this.tempCity = this.state.city();
      this.tempLat = this.state.lat();
      this.tempLng = this.state.lng();
      this.tempRadius = this.state.radiusKm();
      this.calibrationMode.set(this.state.locationSource() === 'gps' ? 'gps' : 'manual');
      setTimeout(() => this.initMap(), 50);
    } else if (!this.state.locationModalOpen() && this.initializedForOpen) {
      this.destroyMap();
      this.initializedForOpen = false;
    }
  }

  calibrationLabel(): string {
    if (this.calibrationMode() === 'gps') {
      const acc = this.calibrationAccuracy();
      return acc ? `GPS calibrado (±${Math.round(acc)} m)` : 'GPS calibrado';
    }
    if (this.calibrationMode() === 'ip') return 'Ubicación por red';
    return 'Calibrado en mapa';
  }

  private initMap() {
    if (!this.mapContainer) return;
    this.destroyMap();

    this.map = L.map(this.mapContainer.nativeElement, {
      zoomControl: true,
      scrollWheelZoom: true,
    }).setView([this.tempLat, this.tempLng], 11);

    this.applyTileLayer();

    const pinIcon = L.divIcon({
      className: 'ps-map-pin-wrap',
      html: `<div class="ps-map-pin"><span class="ps-map-pin-pulse"></span><span class="ps-map-pin-core"></span></div>`,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
    });

    this.marker = L.marker([this.tempLat, this.tempLng], {
      icon: pinIcon,
      draggable: true,
    }).addTo(this.map);

    this.marker.on('dragend', async () => {
      if (!this.marker) return;
      const pos = this.marker.getLatLng();
      await this.recalibratePoint(pos.lat, pos.lng);
    });

    this.map.on('click', async (e: L.LeafletMouseEvent) => {
      this.showSuggestions.set(false);
      await this.recalibratePoint(e.latlng.lat, e.latlng.lng);
    });

    this.updateMapVisuals(true);
    setTimeout(() => this.map?.invalidateSize(), 180);
  }

  private async recalibratePoint(lat: number, lng: number) {
    this.tempLat = Number(lat.toFixed(5));
    this.tempLng = Number(lng.toFixed(5));
    this.calibrationMode.set('manual');
    this.calibrationAccuracy.set(null);
    this.updateMapVisuals(false);
    const place = await this.state.reverseGeocode(this.tempLat, this.tempLng);
    this.tempCity = place.city;
  }

  async useGpsLocation() {
    this.showSuggestions.set(false);
    const loc = await this.state.detectCurrentLocation(false);
    if (!loc) return;
    this.tempCity = loc.city;
    this.tempLat = loc.lat;
    this.tempLng = loc.lng;
    this.calibrationMode.set(loc.method === 'ip' ? 'ip' : 'gps');
    this.calibrationAccuracy.set(loc.accuracyMeters ?? null);
    if (this.tempRadius === 0) this.tempRadius = 25;
    this.updateMapVisuals(true);
  }

  setMapStyle(style: 'clean' | 'streets' | 'satellite') {
    this.mapStyle = style;
    this.applyTileLayer();
  }

  private applyTileLayer() {
    if (!this.map) return;
    if (this.tileLayer) this.tileLayer.remove();

    if (this.mapStyle === 'clean') {
      const dark = this.state.darkMode();
      const variant = dark ? 'dark_all' : 'rastertiles/voyager';
      this.tileLayer = L.tileLayer(
        `https://{s}.basemaps.cartocdn.com/${variant}/{z}/{x}/{y}{r}.png`,
        {
          subdomains: 'abcd',
          maxZoom: 20,
          attribution: '&copy; OpenStreetMap &copy; CARTO',
        }
      ).addTo(this.map);
    } else {
      const lyrs = this.mapStyle === 'satellite' ? 'y' : 'm';
      this.tileLayer = L.tileLayer(
        `https://mt{s}.google.com/vt/lyrs=${lyrs}&hl=es&x={x}&y={y}&z={z}`,
        {
          subdomains: ['0', '1', '2', '3'],
          maxZoom: 20,
          attribution: '&copy; Google Maps',
        }
      ).addTo(this.map);
    }
  }

  onSearchInput(value: string) {
    const q = (value || '').trim();
    if (this.searchTimer) clearTimeout(this.searchTimer);
    if (q.length < 2) {
      this.suggestions.set([]);
      return;
    }

    // Coincidencias instantáneas locales
    const norm = q.toLowerCase();
    const localMatches: PlaceSuggestion[] = this.cities
      .filter((c) => c.name.toLowerCase().includes(norm))
      .slice(0, 4)
      .map((c) => ({
        display_name: `${c.name}, México`,
        city: c.name,
        neighborhood: '',
        lat: c.lat,
        lng: c.lng,
      }));
    this.suggestions.set(localMatches);
    this.showSuggestions.set(true);

    // Geocodificación remota con debounce
    this.searchTimer = setTimeout(async () => {
      this.searchingPlace.set(true);
      const remote = await this.state.searchPlace(q);
      this.searchingPlace.set(false);
      if (remote.length > 0) {
        this.suggestions.set(remote.slice(0, 5));
        this.showSuggestions.set(true);
      }
    }, 320);
  }

  pickSuggestion(s: PlaceSuggestion) {
    this.tempCity = s.city;
    this.tempLat = s.lat;
    this.tempLng = s.lng;
    this.calibrationMode.set('manual');
    this.calibrationAccuracy.set(null);
    this.showSuggestions.set(false);
    this.updateMapVisuals(true);
  }

  async searchTypedCity() {
    const q = this.tempCity.trim();
    if (q.length < 2) return;
    this.searchingPlace.set(true);
    const results = await this.state.searchPlace(q);
    this.searchingPlace.set(false);
    if (results.length > 0) {
      this.pickSuggestion(results[0]);
    } else {
      this.state.showToast('No encontramos esa zona. Arrastra el marcador o haz clic en el mapa.', 'info');
    }
  }

  onSliderChange(val: number) {
    this.tempRadius = Number(val);
    this.updateMapVisuals(true);
  }

  setRadius(val: number) {
    this.tempRadius = val;
    this.updateMapVisuals(true);
  }

  recenterMap() {
    this.updateMapVisuals(true);
  }

  private updateMapVisuals(fitView: boolean) {
    if (!this.map) return;
    if (this.marker) {
      this.marker.setLatLng([this.tempLat, this.tempLng]);
    }
    if (this.circle) {
      this.circle.remove();
      this.circle = null;
    }

    if (this.tempRadius > 0) {
      this.circle = L.circle([this.tempLat, this.tempLng], {
        radius: this.tempRadius * 1000,
        color: '#0d9488',
        fillColor: '#14b8a6',
        fillOpacity: 0.16,
        weight: 2,
        dashArray: '6 4',
      }).addTo(this.map);

      if (fitView) {
        this.map.fitBounds(this.circle.getBounds(), { padding: [28, 28], animate: true });
      }
    } else if (fitView) {
      this.map.setView([this.tempLat, this.tempLng], 5, { animate: true });
    }
  }

  apply() {
    this.state.setLocation(
      this.tempCity.trim() || 'Mi ubicación',
      this.tempLat,
      this.tempLng,
      this.tempRadius,
      this.calibrationMode() === 'gps' ? 'gps' : 'manual'
    );
    this.state.dismissLocationPrompt();
    this.close();
  }

  onBackdrop(event: MouseEvent) {
    if (event.target === event.currentTarget) this.close();
  }

  close() {
    this.showSuggestions.set(false);
    this.state.locationModalOpen.set(false);
    this.destroyMap();
    this.initializedForOpen = false;
  }

  private destroyMap() {
    if (this.map) {
      this.map.remove();
      this.map = null;
      this.circle = null;
      this.marker = null;
      this.tileLayer = null;
    }
  }

  ngOnDestroy() {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.destroyMap();
  }
}
