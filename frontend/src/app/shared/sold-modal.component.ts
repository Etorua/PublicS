import { Component, effect, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../core/api.service';
import { MarketplaceStateService } from '../core/marketplace-state.service';
import { ListingContact } from '../core/models';

export interface SoldTarget {
  listingId: string;
  title: string;
  preselectedBuyerId?: string;
}

@Component({
  selector: 'app-sold-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    @if (target(); as t) {
      <div class="fb-modal-backdrop" (click)="cancelled.emit()">
        <div class="fb-modal sold-modal" (click)="$event.stopPropagation()">
          <div class="sm-head">
            <div>
              <h2>¿A quién le vendiste este artículo?</h2>
              <p>{{ t.title }}</p>
            </div>
            <button class="fb-btn-icon" (click)="cancelled.emit()">
              <span class="ms-icon">close</span>
            </button>
          </div>

          <div class="sm-body">
            @if (loading()) {
              <div class="sm-loading">Cargando personas que se pusieron en contacto...</div>
            } @else {
              @if (contacts().length > 0) {
                <div class="sm-sec-lbl">Personas que se pusieron en contacto por esta publicación</div>
                <div class="contacts-list">
                  @for (c of contacts(); track c.buyer_id) {
                    <label
                      class="contact-opt"
                      [class.selected]="selectedOption === ('buyer:' + c.buyer_id)"
                    >
                      <input
                        type="radio"
                        name="soldWho"
                        [value]="'buyer:' + c.buyer_id"
                        [(ngModel)]="selectedOption"
                      />
                      <img [src]="c.buyer_avatar || 'https://ui-avatars.com/api/?name=C'" alt="" />
                      <div class="co-info">
                        <div class="co-name">{{ c.buyer_name }}</div>
                        <div class="co-msg">{{ c.last_message_preview }}</div>
                      </div>
                    </label>
                  }
                </div>
              } @else {
                <div class="no-contacts">
                  Nadie se ha puesto en contacto aún por el chat interno sobre esta publicación.
                </div>
              }

              <div class="sm-sec-lbl mt-12">Otras opciones</div>
              <div class="other-opts">
                <label class="contact-opt" [class.selected]="selectedOption === 'outside'">
                  <input type="radio" name="soldWho" value="outside" [(ngModel)]="selectedOption" />
                  <span class="opt-ico"><span class="ms-icon">public</span></span>
                  <div class="co-info">
                    <div class="co-name">Lo vendí fuera de PublicStore</div>
                    <div class="co-msg">A un conocido, familiar o por otro medio</div>
                  </div>
                </label>

                <label class="contact-opt" [class.selected]="selectedOption === 'unspecified'">
                  <input type="radio" name="soldWho" value="unspecified" [(ngModel)]="selectedOption" />
                  <span class="opt-ico"><span class="ms-icon">help</span></span>
                  <div class="co-info">
                    <div class="co-name">Prefiero no responder</div>
                    <div class="co-msg">Solo marcar el artículo como vendido</div>
                  </div>
                </label>
              </div>
            }
          </div>

          <div class="sm-foot">
            <button class="fb-btn fb-btn-secondary" (click)="cancelled.emit()">Cancelar</button>
            <button class="fb-btn fb-btn-primary" [disabled]="saving() || loading()" (click)="confirmSold()">
              <span class="ms-icon">check_circle</span>
              {{ saving() ? 'Guardando...' : 'Confirmar venta' }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    .sold-modal { max-width: 500px; overflow: hidden; }
    .sm-head {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;
      padding: 16px 20px; border-bottom: 1px solid var(--fb-border);
      h2 { margin: 0 0 3px; font-size: 18px; }
      p { margin: 0; font-size: 13px; color: var(--fb-text-secondary); }
    }
    .sm-body { padding: 16px 20px; max-height: 60vh; overflow-y: auto; }
    .sm-loading { text-align: center; padding: 24px; color: var(--fb-text-secondary); font-size: 14px; }
    .sm-sec-lbl { font-size: 12px; font-weight: 700; color: var(--fb-text-secondary); margin-bottom: 8px; text-transform: uppercase; letter-spacing: 0.3px; }
    .mt-12 { margin-top: 14px; }
    .contacts-list, .other-opts { display: flex; flex-direction: column; gap: 8px; }
    .contact-opt {
      display: flex; align-items: center; gap: 10px; padding: 10px 12px;
      border-radius: 10px; border: 1.5px solid var(--fb-border); cursor: pointer;
      transition: border-color 0.15s ease, background 0.15s ease;
      input { accent-color: var(--fb-blue); width: 16px; height: 16px; }
      img { width: 40px; height: 40px; border-radius: 50%; object-fit: cover; flex-shrink: 0; }
      .opt-ico {
        width: 40px; height: 40px; border-radius: 50%; background: var(--fb-surface-alt);
        color: var(--fb-text-secondary); display: flex; align-items: center; justify-content: center; flex-shrink: 0;
      }
      .co-info { min-width: 0; flex: 1; }
      .co-name { font-weight: 700; font-size: 14px; }
      .co-msg { font-size: 12px; color: var(--fb-text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      &.selected { border-color: var(--fb-blue); background: var(--fb-blue-soft); }
    }
    .no-contacts {
      background: var(--fb-bg); padding: 12px; border-radius: 10px;
      font-size: 13px; color: var(--fb-text-secondary);
    }
    .sm-foot {
      display: flex; justify-content: flex-end; gap: 8px;
      padding: 14px 20px; border-top: 1px solid var(--fb-border);
    }
  `]
})
export class SoldModalComponent {
  target = input<SoldTarget | null>(null);
  cancelled = output<void>();
  confirmed = output<{ listingId: string; soldChannel: string }>();

  contacts = signal<ListingContact[]>([]);
  loading = signal(false);
  saving = signal(false);
  selectedOption = 'unspecified';

  constructor(
    private api: ApiService,
    private state: MarketplaceStateService
  ) {
    effect(() => {
      const t = this.target();
      if (!t) return;
      this.loading.set(true);
      this.contacts.set([]);
      this.api.getListingContacts(t.listingId).subscribe({
        next: (res) => {
          this.contacts.set(res.contacts);
          if (t.preselectedBuyerId && res.contacts.some((c) => c.buyer_id === t.preselectedBuyerId)) {
            this.selectedOption = 'buyer:' + t.preselectedBuyerId;
          } else if (res.contacts.length > 0) {
            this.selectedOption = 'buyer:' + res.contacts[0].buyer_id;
          } else {
            this.selectedOption = 'outside';
          }
          this.loading.set(false);
        },
        error: () => {
          this.selectedOption = 'outside';
          this.loading.set(false);
        },
      });
    });
  }

  confirmSold() {
    const t = this.target();
    if (!t) return;

    let soldToBuyerId: string | null = null;
    let soldChannel: 'platform_contact' | 'outside' | 'unspecified' = 'unspecified';

    if (this.selectedOption.startsWith('buyer:')) {
      soldToBuyerId = this.selectedOption.slice(6);
      soldChannel = 'platform_contact';
    } else if (this.selectedOption === 'outside') {
      soldChannel = 'outside';
    }

    this.saving.set(true);
    this.api
      .updateListingStatus(t.listingId, {
        status: 'sold',
        sold_to_buyer_id: soldToBuyerId,
        sold_channel: soldChannel,
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.state.showToast(
            soldChannel === 'platform_contact'
              ? '¡Venta registrada en tus estadísticas con el comprador del chat!'
              : 'Publicación marcada como vendida.',
            'success'
          );
          this.confirmed.emit({ listingId: t.listingId, soldChannel });
        },
        error: () => {
          this.saving.set(false);
          this.state.showToast('No se pudo confirmar la venta.', 'error');
        },
      });
  }
}
