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
          <div class="cm-top">
            <div class="cm-brand-row">
              <img src="/brand/publicstore-cerro-emblem.png" alt="" class="cm-logo" />
              <span>PublicStore</span>
            </div>
            <button
              type="button"
              class="cm-close"
              aria-label="Cerrar"
              (click)="state.resolveConfirm(false)"
            >
              <span class="ms-icon" aria-hidden="true">close</span>
            </button>
          </div>

          <div class="cm-body">
            <div class="cm-ico" [ngClass]="'tone-' + (dlg.tone || 'danger')">
              <span class="ms-icon" aria-hidden="true">
                {{ dlg.icon || (dlg.tone === 'primary' ? 'help' : 'delete_outline') }}
              </span>
            </div>

            <div class="cm-content">
              <h2 id="confirm-modal-title">{{ dlg.title }}</h2>
              <p id="confirm-modal-desc">{{ dlg.message }}</p>
            </div>
          </div>

          <div class="cm-foot">
            <button
              type="button"
              class="fb-btn fb-btn-secondary cm-btn"
              (click)="state.resolveConfirm(false)"
            >
              {{ dlg.cancelLabel || 'Cancelar' }}
            </button>
            <button
              type="button"
              class="fb-btn cm-btn"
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
      max-width: 410px; width: 100%; padding: 0; overflow: hidden;
      border: 1px solid var(--fb-border);
      animation: cmPop 0.16s cubic-bezier(0.22, 1, 0.36, 1);
    }
    @keyframes cmPop {
      from { transform: scale(0.95); opacity: 0; }
      to { transform: scale(1); opacity: 1; }
    }
    .cm-top {
      display: flex; align-items: center; justify-content: space-between;
      padding: 12px 16px;
      background: var(--fb-bg);
      border-bottom: 1px solid var(--fb-border);
    }
    .cm-brand-row {
      display: inline-flex; align-items: center; gap: 8px;
      font-size: 13px; font-weight: 800; color: var(--fb-text);
    }
    .cm-logo { width: 24px; height: 24px; object-fit: contain; display: block; }
    .cm-close {
      width: 30px; height: 30px; border-radius: 50%; border: none;
      background: transparent; color: var(--fb-text-secondary); cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center;
      .ms-icon { font-size: 19px; }
      &:hover { background: var(--fb-surface-hover); color: var(--fb-text); }
    }
    .cm-body {
      display: flex; align-items: flex-start; gap: 14px;
      padding: 18px 18px 14px;
    }
    .cm-ico {
      width: 44px; height: 44px; border-radius: 12px; flex-shrink: 0;
      display: flex; align-items: center; justify-content: center;
      .ms-icon { font-size: 24px; }
      &.tone-danger { background: var(--fb-red-soft); color: var(--fb-red); }
      &.tone-primary { background: var(--fb-blue-soft); color: var(--fb-blue); }
    }
    .cm-content { flex: 1; min-width: 0; }
    h2 {
      margin: 0 0 6px; font-size: 16.5px; font-weight: 800; line-height: 1.3; color: var(--fb-text);
    }
    p {
      margin: 0; font-size: 13.5px; color: var(--fb-text-secondary); line-height: 1.48;
    }
    .cm-foot {
      display: flex; justify-content: flex-end; gap: 8px;
      padding: 12px 18px 16px;
      border-top: 1px solid var(--fb-border);
      background: var(--fb-surface);
    }
    .cm-btn { min-width: 102px; }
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
