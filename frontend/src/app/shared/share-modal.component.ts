import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MarketplaceStateService } from '../core/marketplace-state.service';

@Component({
  selector: 'app-share-modal',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (state.shareTarget(); as target) {
      <div class="fb-modal-backdrop share-backdrop" (click)="close()">
        <div
          class="fb-modal share-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="share-modal-title"
          (click)="$event.stopPropagation()"
        >
          <div class="sm-head">
            <div>
              <h2 id="share-modal-title">{{ target.heading || 'Compartir' }}</h2>
              <p>{{ target.subtitle || target.title }}</p>
            </div>
            <button type="button" class="fb-btn-icon" aria-label="Cerrar" (click)="close()">
              <span class="ms-icon" aria-hidden="true">close</span>
            </button>
          </div>

          <div class="sm-url-box">
            <span class="ms-icon" aria-hidden="true">link</span>
            <span class="sm-url-text">{{ target.url }}</span>
          </div>

          <div class="sm-actions">
            <a
              class="sm-opt whatsapp"
              [href]="whatsappHref(target.text, target.url)"
              target="_blank"
              rel="noopener"
              (click)="close()"
            >
              <span class="sm-opt-ico"><span class="ms-icon" aria-hidden="true">chat</span></span>
              <div>
                <strong>WhatsApp</strong>
                <span>Enviar a un contacto o grupo</span>
              </div>
              <span class="ms-icon sm-chev" aria-hidden="true">open_in_new</span>
            </a>

            <a
              class="sm-opt facebook"
              [href]="facebookHref(target.url)"
              target="_blank"
              rel="noopener"
              (click)="close()"
            >
              <span class="sm-opt-ico"><span class="ms-icon" aria-hidden="true">public</span></span>
              <div>
                <strong>Facebook</strong>
                <span>Publicar en tu perfil o grupo</span>
              </div>
              <span class="ms-icon sm-chev" aria-hidden="true">open_in_new</span>
            </a>

            <button type="button" class="sm-opt copy" (click)="copyLink(target.url)">
              <span class="sm-opt-ico">
                <span class="ms-icon" aria-hidden="true">{{ copied() ? 'check' : 'content_copy' }}</span>
              </span>
              <div>
                <strong>{{ copied() ? '¡Enlace copiado!' : 'Copiar enlace' }}</strong>
                <span>Pégalo en Instagram, Messenger o donde quieras</span>
              </div>
              <span class="ms-icon sm-chev" aria-hidden="true">chevron_right</span>
            </button>

            @if (canNativeShare()) {
              <button type="button" class="sm-opt native" (click)="nativeShare()">
                <span class="sm-opt-ico"><span class="ms-icon" aria-hidden="true">ios_share</span></span>
                <div>
                  <strong>Otras apps del dispositivo</strong>
                  <span>Abrir menú compartir del teléfono o PC</span>
                </div>
                <span class="ms-icon sm-chev" aria-hidden="true">chevron_right</span>
              </button>
            }
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    .share-backdrop { z-index: 1850; }
    .share-modal {
      max-width: 430px; width: 100%; padding: 18px 18px 20px;
    }
    .sm-head {
      display: flex; align-items: flex-start; justify-content: space-between; gap: 10px;
      margin-bottom: 12px;
      h2 { margin: 0 0 3px; font-size: 18px; font-weight: 800; }
      p { margin: 0; font-size: 13px; color: var(--fb-text-secondary); line-height: 1.35; }
    }
    .sm-url-box {
      display: flex; align-items: center; gap: 8px;
      background: var(--fb-bg); border: 1px solid var(--fb-border);
      border-radius: 10px; padding: 9px 12px; margin-bottom: 14px;
      font-size: 12.5px; color: var(--fb-text-secondary);
      .ms-icon { font-size: 17px; color: var(--fb-blue); flex-shrink: 0; }
      .sm-url-text { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    }
    .sm-actions { display: flex; flex-direction: column; gap: 8px; }
    .sm-opt {
      width: 100%; display: flex; align-items: center; gap: 11px;
      padding: 11px 12px; border-radius: 12px; border: 1px solid var(--fb-border);
      background: var(--fb-surface); color: var(--fb-text);
      text-decoration: none; text-align: left; cursor: pointer;
      transition: background 0.14s ease, border-color 0.14s ease;
      &:hover { background: var(--fb-surface-hover); border-color: var(--fb-blue); }
      strong { display: block; font-size: 14px; font-weight: 700; }
      span { display: block; font-size: 12px; color: var(--fb-text-secondary); }
      .sm-chev { margin-left: auto; font-size: 18px; color: var(--fb-text-muted); }
    }
    .sm-opt-ico {
      width: 38px; height: 38px; border-radius: 10px; flex-shrink: 0;
      display: flex; align-items: center; justify-content: center;
      background: var(--fb-blue-soft); color: var(--fb-blue);
      .ms-icon { font-size: 20px; }
    }
    .sm-opt.whatsapp .sm-opt-ico { background: rgba(22, 163, 74, 0.14); color: #16a34a; }
    .sm-opt.facebook .sm-opt-ico { background: rgba(37, 99, 235, 0.14); color: #2563eb; }
  `]
})
export class ShareModalComponent {
  copied = signal(false);

  constructor(public state: MarketplaceStateService) {}

  canNativeShare(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  }

  whatsappHref(text: string, url: string): string {
    return `https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`;
  }

  facebookHref(url: string): string {
    return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
  }

  async copyLink(url: string) {
    try {
      await navigator.clipboard?.writeText(url);
    } catch {
      // Fallback para navegadores sin clipboard API
    }
    this.copied.set(true);
    this.state.showToast('Enlace copiado al portapapeles.', 'success');
    setTimeout(() => this.copied.set(false), 2000);
  }

  async nativeShare() {
    const target = this.state.shareTarget();
    if (!target || typeof navigator === 'undefined' || typeof navigator.share !== 'function') return;
    try {
      await navigator.share({ title: target.title, text: target.text, url: target.url });
      this.close();
    } catch {
      // Usuario canceló
    }
  }

  close() {
    this.copied.set(false);
    this.state.shareTarget.set(null);
  }
}
