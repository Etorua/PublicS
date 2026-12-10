import { Component, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MarketplaceStateService } from '../core/marketplace-state.service';

@Component({
  selector: 'app-confirm-modal',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (state.confirmDialog(); as dlg) {
      <div class="fb-modal-backdrop confirm-backdrop" (click)="state.resolveConfirm(false)">
        <div
          class="fb-modal confirm-modal"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-modal-title"
          aria-describedby="confirm-modal-desc"
          (click)="$event.stopPropagation()"
        >
          <div class="cm-body">
            <div class="cm-ico" [ngClass]="'tone-' + (dlg.tone || 'danger')">
              <span class="ms-icon" aria-hidden="true">
                {{ dlg.icon || (dlg.tone === 'primary' ? 'help' : 'delete_outline') }}
              </span>
            </div>

            <div class="cm-content">
              <div class="cm-brand">PublicStore · Confirmación</div>
              <h2 id="confirm-modal-title">{{ dlg.title }}</h2>
              <p id="confirm-modal-desc">{{ dlg.message }}</p>
            </div>
          </div>

          <div class="cm-foot">
            <button
              type="button"
              class="fb-btn fb-btn-secondary"
              (click)="state.resolveConfirm(false)"
            >
              {{ dlg.cancelLabel || 'Cancelar' }}
            </button>
            <button
              type="button"
              class="fb-btn"
              [ngClass]="dlg.tone === 'primary' ? 'fb-btn-primary' : 'fb-btn-danger-solid'"
              (click)="state.resolveConfirm(true)"
            >
              {{ dlg.confirmLabel || 'Confirmar' }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    .confirm-backdrop { z-index: 2100; }
    .confirm-modal {
      max-width: 420px; width: 100%; padding: 20px;
      border: 1px solid var(--fb-border);
      animation: cmPop 0.16s cubic-bezier(0.22, 1, 0.36, 1);
    }
    @keyframes cmPop {
      from { transform: scale(0.95); opacity: 0; }
      to { transform: scale(1); opacity: 1; }
    }
    .cm-body {
      display: flex; align-items: flex-start; gap: 14px; margin-bottom: 18px;
    }
    .cm-ico {
      width: 44px; height: 44px; border-radius: 12px; flex-shrink: 0;
      display: flex; align-items: center; justify-content: center;
      .ms-icon { font-size: 24px; }
      &.tone-danger { background: var(--fb-red-soft); color: var(--fb-red); }
      &.tone-primary { background: var(--fb-blue-soft); color: var(--fb-blue); }
    }
    .cm-content { flex: 1; min-width: 0; }
    .cm-brand {
      font-size: 11px; font-weight: 800; letter-spacing: 0.5px; text-transform: uppercase;
      color: var(--fb-blue); margin-bottom: 4px;
    }
    h2 {
      margin: 0 0 6px; font-size: 17px; font-weight: 800; line-height: 1.3; color: var(--fb-text);
    }
    p {
      margin: 0; font-size: 13.5px; color: var(--fb-text-secondary); line-height: 1.48;
    }
    .cm-foot {
      display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap;
    }
    .fb-btn-danger-solid {
      background: #e11d48; color: #fff;
      &:hover { background: #be123c; }
    }
  `]
})
export class ConfirmModalComponent {
  constructor(public state: MarketplaceStateService) {}

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.state.confirmDialog()) {
      this.state.resolveConfirm(false);
    }
  }
}
