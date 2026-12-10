import { Component, ElementRef, OnDestroy, OnInit, ViewChild, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { SocketService } from '../../core/socket.service';
import { MarketplaceStateService } from '../../core/marketplace-state.service';
import { ChatMessage, Conversation, STATUS_LABELS } from '../../core/models';
import { SoldModalComponent, SoldTarget } from '../../shared/sold-modal.component';

@Component({
  selector: 'app-inbox',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, SoldModalComponent],
  template: `
    <div
      class="inbox-shell"
      [class.chat-open]="!!activeConv()"
      [class.kb-open]="keyboardOpen()"
      [style.--inbox-vv-height]="viewportHeight() ? viewportHeight() + 'px' : null"
    >
      @if (!auth.isLoggedIn()) {
        <div class="auth-gate fb-card">
          <span class="ms-icon gate-ico">forum</span>
          <h2>Bandeja de entrada de Storeplace</h2>
          <p>Inicia sesión para chatear cifrado en tiempo real con vendedores y compradores, enviar fotos, ubicación de entrega y ofertas.</p>
          <button class="fb-btn fb-btn-primary" (click)="auth.openAuthModal('login')">Iniciar sesión</button>
        </div>
      } @else {
        <div class="inbox-grid" [class.has-active]="!!activeConv()">
          <!-- Lista de conversaciones -->
          <div class="conv-col" (click)="openMenuConvId.set(null)">
            <div class="conv-head">
              <div class="ch-title-row">
                <h2>{{ showArchived() ? 'Archivados' : 'Chats' }}</h2>
                @if (showArchived()) {
                  <button type="button" class="archive-toggle-btn" (click)="showArchived.set(false)">
                    <span class="ms-icon">arrow_back</span> Volver a chats
                  </button>
                } @else if (archivedCount() > 0) {
                  <button type="button" class="archive-toggle-btn" (click)="showArchived.set(true)">
                    <span class="ms-icon">archive</span> Archivados ({{ archivedCount() }})
                  </button>
                }
              </div>

              <div class="conv-search">
                <span class="ms-icon">search</span>
                <input
                  type="text"
                  placeholder="Buscar por persona o artículo..."
                  [ngModel]="convSearch()"
                  (ngModelChange)="convSearch.set($event)"
                />
              </div>
            </div>

            <div class="conv-list">
              @if (loadingConvs()) {
                <div class="empty-sm">Cargando conversaciones...</div>
              } @else if (filteredConversations().length === 0) {
                <div class="empty-sm">
                  <span class="ms-icon">{{ showArchived() ? 'inventory_2' : 'mail' }}</span>
                  <p>{{ showArchived() ? 'No tienes chats archivados.' : 'No tienes conversaciones aquí todavía.' }}</p>
                </div>
              } @else {
                @for (c of filteredConversations(); track c.id) {
                  <div
                    class="conv-item"
                    [class.active]="activeConv()?.id === c.id"
                    [class.unread]="c.unread_count > 0"
                    (click)="selectConversation(c)"
                  >
                    <div class="ci-media">
                      <img
                        [src]="c.listing_image || fallbackThumb"
                        (error)="onImgError($event)"
                        class="ci-prod"
                        alt=""
                      />
                      <img [src]="counterpartAvatar(c)" class="ci-avatar" alt="" />
                      @if (socket.isUserOnline(counterpartId(c))) {
                        <span class="online-dot"></span>
                      }
                    </div>
                    <div class="ci-info">
                      <div class="ci-top">
                        <span class="ci-name">{{ counterpartName(c) }}</span>
                        <span class="ci-time">{{ c.last_message_at | date:'shortTime' }}</span>
                      </div>
                      <div class="ci-listing">
                        {{ c.listing_title }}
                        @if (c.listing_status === 'sold') {
                          <span class="sold-mini">· Vendido</span>
                        }
                      </div>
                      <div class="ci-preview">{{ c.last_message_preview }}</div>
                    </div>
                    @if (c.unread_count > 0) {
                      <span class="unread-badge">{{ c.unread_count }}</span>
                    }

                    <!-- Menú de acciones (Marcar vendido, Archivar, Ver publicación, Eliminar) -->
                    <div class="conv-menu-wrap" (click)="$event.stopPropagation()">
                      <button
                        type="button"
                        class="conv-menu-btn"
                        title="Opciones del chat"
                        (click)="toggleConvMenu($event, c.id)"
                      >
                        <span class="ms-icon">more_vert</span>
                      </button>

                      @if (openMenuConvId() === c.id) {
                        <div class="conv-dropdown fb-card">
                          @if (isSeller(c) && c.listing_status !== 'sold') {
                            <button type="button" class="cd-item sell-opt" (click)="openMenuConvId.set(null); markListingSold(c)">
                              <span class="ms-icon">check_circle</span> Marcar vendido
                            </button>
                          }
                          <button type="button" class="cd-item rate-opt" (click)="openMenuConvId.set(null); openReviewModal(c)">
                            <span class="ms-icon">star</span>
                            {{ isSeller(c) ? 'Calificar comprador' : 'Calificar vendedor' }}
                          </button>
                          <button type="button" class="cd-item" (click)="openMenuConvId.set(null); toggleArchive(c)">
                            <span class="ms-icon">{{ c.is_archived ? 'unarchive' : 'archive' }}</span>
                            {{ c.is_archived ? 'Desarchivar chat' : 'Archivar chat' }}
                          </button>
                          <a [routerLink]="['/item', c.listing_id]" class="cd-item" (click)="openMenuConvId.set(null)">
                            <span class="ms-icon">open_in_new</span> Ver publicación
                          </a>
                          <hr />
                          <button type="button" class="cd-item danger" (click)="openMenuConvId.set(null); deleteConv($event, c)">
                            <span class="ms-icon">delete</span> Eliminar chat
                          </button>
                        </div>
                      }
                    </div>
                  </div>
                }
              }
            </div>
          </div>

          <!-- Ventana de chat activa -->
          <div class="chat-col" (click)="openMenuConvId.set(null)">
            @if (!activeConv()) {
              <div class="chat-empty">
                <span class="ms-icon">mark_chat_unread</span>
                <h3>Selecciona una conversación</h3>
                <p>Tus mensajes cifrados con compradores y vendedores aparecen en tiempo real aquí.</p>
              </div>
            } @else {
              @let conv = activeConv()!;

              <!-- Cabecera limpia del chat -->
              <div class="chat-header">
                <div class="ch-left">
                  <button type="button" class="ch-back-btn" (click)="backToList()" aria-label="Volver a chats" title="Volver a chats">
                    <span class="ms-icon" aria-hidden="true">arrow_back</span>
                  </button>
                  <div class="ch-avatar-wrap">
                    <img [src]="counterpartAvatar(conv)" alt="" />
                    @if (socket.isUserOnline(counterpartId(conv))) {
                      <span class="online-dot"></span>
                    }
                  </div>
                  <div class="ch-meta">
                    <div class="ch-user-row">
                      <span class="ch-user">{{ counterpartName(conv) }}</span>
                      <span class="ch-role-badge" [class.is-buyer]="isSeller(conv)">
                        {{ isSeller(conv) ? 'Comprador' : 'Vendedor' }}
                      </span>
                      <span class="ch-rating-chip" [title]="'Calificación como ' + (isSeller(conv) ? 'comprador' : 'vendedor')">
                        <span class="ms-icon">star</span>
                        {{ counterpartRating(conv) | number:'1.1-1' }}
                        @if (counterpartReviewsCount(conv) > 0) {
                          <span class="ch-rc">({{ counterpartReviewsCount(conv) }})</span>
                        }
                      </span>
                    </div>
                    <div class="ch-status">
                      {{ socket.isUserOnline(counterpartId(conv)) ? 'Activo(a) ahora' : 'Desconectado(a)' }}
                      · <a [routerLink]="['/item', conv.listing_id]" class="ch-item-link">{{ conv.listing_title }}</a>
                    </div>
                  </div>
                </div>

                <div class="ch-actions">
                  <button
                    type="button"
                    class="ch-rate-btn"
                    [class.rated]="!!conv.my_review_rating"
                    [title]="isSeller(conv) ? 'Calificar comprador' : 'Calificar vendedor'"
                    (click)="openReviewModal(conv)"
                  >
                    <span class="ms-icon">star</span>
                    @if (conv.my_review_rating) {
                      <span>{{ conv.my_review_rating }}★ · Editar</span>
                    } @else {
                      <span>{{ isSeller(conv) ? 'Calificar comprador' : 'Calificar vendedor' }}</span>
                    }
                  </button>
                </div>
              </div>

              <!-- Aviso de chat cifrado y no intermediación -->
              <div class="chat-security-bar">
                <span class="csb-lock">
                  <span class="ms-icon">lock</span> Chat cifrado (AES-256)
                </span>
                <span class="csb-sep">·</span>
                <span class="csb-text">
                  PublicStore no es intermediario en pagos ni entregas; solo conectamos e impulsamos ventas y servicios.
                </span>
                <button type="button" class="csb-link" (click)="state.legalModalOpen.set(true)">
                  Aviso legal
                </button>
              </div>

              <!-- Mensajes -->
              <div class="messages-area" #messagesBox>
                @for (m of messages(); track m.id) {
                  <div class="msg-row" [class.mine]="m.sender_id === auth.user()?.id">
                    @if (m.sender_id !== auth.user()?.id) {
                      <img [src]="m.sender_avatar || counterpartAvatar(conv)" class="msg-av" alt="" />
                    }

                    <div class="msg-bubble-wrap">
                      <div class="bubble-with-del">
                        @if (m.sender_id === auth.user()?.id && !m.is_deleted) {
                          <button
                            type="button"
                            class="del-msg-btn"
                            title="Eliminar mensaje"
                            (click)="deleteMsg(m)"
                          >
                            <span class="ms-icon">delete</span>
                          </button>
                        }

                        @if (m.is_deleted) {
                          <div class="msg-bubble deleted-msg">{{ m.content || '🚫 Mensaje eliminado' }}</div>
                        } @else if (m.message_type === 'offer') {
                          <div class="offer-card" [class.mine]="m.sender_id === auth.user()?.id">
                            <div class="oc-label">
                              <span class="ms-icon">local_offer</span> Oferta de precio
                            </div>
                            <div class="oc-amount">\${{ m.offer_amount | number:'1.0-0' }} MXN</div>
                            @if (m.content) {
                              <div class="oc-note">{{ m.content }}</div>
                            }

                            @if (m.offer_status === 'pending' && m.sender_id !== auth.user()?.id) {
                              <div class="oc-actions">
                                <button class="fb-btn fb-btn-primary btn-sm" (click)="handleOffer(m, 'accepted')">Aceptar</button>
                                <button class="fb-btn fb-btn-secondary btn-sm" (click)="handleOffer(m, 'declined')">Rechazar</button>
                              </div>
                            } @else {
                              <div class="oc-status" [ngClass]="m.offer_status || 'pending'">
                                {{ m.offer_status === 'accepted' ? '✅ Oferta aceptada' : m.offer_status === 'declined' ? '❌ Oferta rechazada' : '⏳ Pendiente de respuesta' }}
                              </div>
                            }
                          </div>
                        } @else if (m.message_type === 'location' && m.location_lat && m.location_lng) {
                          <div class="location-card">
                            <div class="lc-map-wrap">
                              <iframe
                                [src]="mapEmbedFor(m.location_lat, m.location_lng)"
                                loading="lazy"
                                referrerpolicy="no-referrer-when-downgrade"
                                title="Punto de entrega compartido"
                              ></iframe>
                            </div>
                            <div class="lc-body">
                              <div class="lc-title">
                                <span class="ms-icon">location_on</span>
                                {{ m.location_label || 'Punto de entrega' }}
                              </div>
                              <a
                                [href]="'https://www.google.com/maps/search/?api=1&query=' + m.location_lat + ',' + m.location_lng"
                                target="_blank"
                                rel="noopener"
                                class="lc-open"
                              >
                                <span class="ms-icon">open_in_new</span> Abrir en Google Maps
                              </a>
                            </div>
                          </div>
                        } @else if (m.message_type === 'image' && m.image_url) {
                          <div class="msg-bubble img-bubble">
                            <img
                              [src]="m.image_url"
                              alt="Foto enviada"
                              class="chat-img"
                              (click)="lightboxImage.set(m.image_url)"
                            />
                            @if (m.content && m.content !== '📷 Envió una foto') {
                              <div class="img-cap">{{ m.content }}</div>
                            }
                          </div>
                        } @else {
                          <div class="msg-bubble">{{ m.content }}</div>
                        }
                      </div>

                      <div class="msg-meta">
                        <span>{{ m.created_at | date:'shortTime' }}</span>
                        @if (m.sender_id === auth.user()?.id) {
                          <span class="ticks" [class.read]="m.is_read">{{ m.is_read ? '✓✓' : '✓' }}</span>
                        }
                      </div>
                    </div>
                  </div>
                }

                @if (typingUser()) {
                  <div class="typing-indicator">{{ typingUser() }} está escribiendo...</div>
                }
              </div>

              <!-- Respuestas rápidas + Adjuntos (Fotos, Ubicación, Emojis, Oferta) + Barra de envío -->
              <div class="composer-wrap">
                <div class="quick-replies">
                  <button type="button" (click)="sendQuickText('Hola, ¿sigue disponible?')">¿Sigue disponible?</button>
                  <button type="button" (click)="sendQuickText('Sí, todavía está disponible.')">Sí, está disponible</button>
                  <button type="button" (click)="sendQuickText('¿En qué lugar público nos podemos ver?')">¿Punto de entrega?</button>
                  <button type="button" class="offer-trigger" (click)="togglePanel('offer')">
                    <span class="ms-icon">local_offer</span> Enviar oferta
                  </button>
                </div>

                <!-- Panel inline de Oferta -->
                @if (activePanel() === 'offer') {
                  <div class="inline-panel">
                    <input
                      type="number"
                      class="fb-input"
                      [(ngModel)]="offerDraft"
                      placeholder="Monto de tu oferta ($ MXN)"
                    />
                    <button class="fb-btn fb-btn-primary btn-sm" (click)="sendOfferMessage()">Enviar oferta</button>
                    <button class="fb-btn fb-btn-secondary btn-sm" (click)="activePanel.set(null)">Cancelar</button>
                  </div>
                }

                <!-- Panel inline de Ubicación / Punto de entrega -->
                @if (activePanel() === 'location') {
                  <div class="location-picker-panel">
                    <div class="lp-top">
                      <strong><span class="ms-icon">location_on</span> Compartir punto de entrega en Google Maps</strong>
                      <button type="button" class="close-sm" (click)="activePanel.set(null)">×</button>
                    </div>
                    <p class="lp-tip">Por seguridad, recomienda plazas comerciales o lugares públicos concurridos.</p>
                    <div class="lp-row">
                      <input
                        class="fb-input"
                        [(ngModel)]="placeQuery"
                        (keydown.enter)="searchMeetingPlace()"
                        placeholder="Ej. Galerías Mall, Plaza Sendero, Parque..."
                      />
                      <button type="button" class="fb-btn fb-btn-secondary btn-sm" (click)="searchMeetingPlace()">
                        <span class="ms-icon">search</span> Buscar
                      </button>
                      <button
                        type="button"
                        class="fb-btn fb-btn-soft btn-sm"
                        [disabled]="locatingPlace()"
                        (click)="sendCurrentLocation()"
                      >
                        <span class="ms-icon">my_location</span>
                        {{ locatingPlace() ? 'Ubicando...' : 'Mi ubicación' }}
                      </button>
                    </div>

                    @if (placeResults().length > 0) {
                      <div class="place-results">
                        @for (pl of placeResults(); track pl.display_name) {
                          <button type="button" class="place-opt" (click)="sendLocationMessage(pl.lat, pl.lng, pl.display_name)">
                            <span class="ms-icon">place</span>
                            <span>{{ pl.display_name }}</span>
                          </button>
                        }
                      </div>
                    }
                  </div>
                }

                <!-- Panel inline de Emojis -->
                @if (activePanel() === 'emoji') {
                  <div class="emoji-bar">
                    @for (em of emojis; track em) {
                      <button type="button" (click)="appendEmoji(em)">{{ em }}</button>
                    }
                  </div>
                }

                <div class="composer-bar">
                  <input #chatImgInput type="file" accept="image/*" hidden (change)="sendImage($event)" />
                  <button
                    type="button"
                    class="fb-btn-icon"
                    title="Enviar foto"
                    (click)="chatImgInput.click()"
                  >
                    <span class="ms-icon">image</span>
                  </button>

                  <button
                    type="button"
                    class="fb-btn-icon"
                    [class.tool-active]="activePanel() === 'location'"
                    title="Compartir ubicación / punto de entrega"
                    (click)="togglePanel('location')"
                  >
                    <span class="ms-icon">location_on</span>
                  </button>

                  <button
                    type="button"
                    class="fb-btn-icon"
                    [class.tool-active]="activePanel() === 'emoji'"
                    title="Emojis"
                    (click)="togglePanel('emoji')"
                  >
                    <span class="ms-icon">mood</span>
                  </button>

                  <input
                    class="fb-input msg-input"
                    [(ngModel)]="draftText"
                    (focus)="onComposerFocus()"
                    (ngModelChange)="onTyping()"
                    (keydown.enter)="sendText()"
                    placeholder="Escribe un mensaje cifrado..."
                  />

                  <button class="fb-btn fb-btn-primary send-msg-btn" [disabled]="sending()" (click)="sendText()" title="Enviar">
                    <span class="ms-icon">send</span>
                  </button>
                </div>
              </div>
            }
          </div>
        </div>
      }

      <!-- Visor Lightbox para fotos enviadas en el chat -->
      @if (lightboxImage(); as imgUrl) {
        <div class="fb-modal-backdrop" (click)="lightboxImage.set(null)">
          <div class="lightbox-wrap" (click)="$event.stopPropagation()">
            <button class="lb-close" (click)="lightboxImage.set(null)">
              <span class="ms-icon">close</span>
            </button>
            <img [src]="imgUrl" alt="Foto ampliada" />
          </div>
        </div>
      }

      <app-sold-modal
        [target]="soldTarget()"
        (cancelled)="soldTarget.set(null)"
        (confirmed)="onSoldConfirmed($event)"
      ></app-sold-modal>

      <!-- Modal de calificación mutua (Vendedor <-> Comprador) -->
      @if (reviewTarget(); as rt) {
        <div class="fb-modal-backdrop" (click)="closeReviewModal()">
          <div class="fb-modal rate-modal" (click)="$event.stopPropagation()">
            <div class="rm-head">
              <div>
                <h3>Calificar {{ isSeller(rt) ? 'al comprador' : 'al vendedor' }}</h3>
                <p>Comparte tu experiencia con <strong>{{ counterpartName(rt) }}</strong> en "{{ rt.listing_title }}".</p>
              </div>
              <button type="button" class="fb-btn-icon" (click)="closeReviewModal()">
                <span class="ms-icon">close</span>
              </button>
            </div>

            <div class="rm-person">
              <img [src]="counterpartAvatar(rt)" alt="" />
              <div>
                <div class="rm-pname">{{ counterpartName(rt) }}</div>
                <div class="rm-prole">
                  {{ isSeller(rt) ? 'Comprador' : 'Vendedor' }} ·
                  ★ {{ counterpartRating(rt) | number:'1.1-1' }}
                  ({{ counterpartReviewsCount(rt) }} {{ counterpartReviewsCount(rt) === 1 ? 'opinión' : 'opiniones' }})
                </div>
              </div>
            </div>

            <div class="rm-stars-wrap">
              <div class="rm-stars">
                @for (s of [1, 2, 3, 4, 5]; track s) {
                  <button
                    type="button"
                    class="star-btn"
                    [class.active]="s <= reviewRating()"
                    (click)="reviewRating.set(s)"
                    [attr.aria-label]="s + ' estrellas'"
                  >
                    <span class="ms-icon">star</span>
                  </button>
                }
              </div>
              <div class="rm-star-label">{{ ratingLabel(reviewRating()) }}</div>
            </div>

            <div class="rm-tags">
              @for (tag of reviewQuickTags(rt); track tag) {
                <button type="button" class="rm-tag-chip" (click)="appendReviewTag(tag)">
                  + {{ tag }}
                </button>
              }
            </div>

            <textarea
              class="fb-input rm-textarea"
              rows="3"
              [(ngModel)]="reviewComment"
              maxlength="400"
              placeholder="Escribe un comentario opcional sobre puntualidad, trato o comunicación..."
            ></textarea>

            <div class="rm-foot">
              <button type="button" class="fb-btn fb-btn-secondary" (click)="closeReviewModal()">
                Cancelar
              </button>
              <button
                type="button"
                class="fb-btn fb-btn-primary"
                [disabled]="submittingReview()"
                (click)="submitReview()"
              >
                <span class="ms-icon">star</span>
                {{ submittingReview() ? 'Guardando...' : 'Guardar calificación' }}
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    .inbox-shell {
      height: calc(100vh - var(--topbar-height));
      background: var(--fb-bg);
    }
    .auth-gate {
      max-width: 440px; margin: 72px auto; padding: 36px 24px; text-align: center;
      .gate-ico { font-size: 54px; color: var(--fb-blue); margin-bottom: 10px; }
      h2 { margin: 0 0 8px; }
      p { color: var(--fb-text-secondary); font-size: 14px; margin: 0 0 18px; }
    }
    .inbox-grid {
      display: grid; grid-template-columns: 350px 1fr; height: 100%;
      background: var(--fb-surface);
    }
    .conv-col {
      border-right: 1px solid var(--fb-border); display: flex; flex-direction: column; overflow: hidden;
    }
    .conv-head {
      padding: 14px 16px; border-bottom: 1px solid var(--fb-border);
      .ch-title-row {
        display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px;
        h2 { margin: 0; font-size: 22px; font-weight: 800; }
      }
      .archive-toggle-btn {
        display: inline-flex; align-items: center; gap: 5px; border: none;
        background: var(--fb-bg); color: var(--fb-blue); font-size: 12px; font-weight: 700;
        padding: 5px 10px; border-radius: 999px; cursor: pointer;
        .ms-icon { font-size: 16px; }
        &:hover { background: var(--fb-blue-soft); }
      }
    }
    .conv-search {
      display: flex; align-items: center; gap: 6px; background: var(--fb-bg);
      border-radius: 999px; padding: 0 12px; height: 36px;
      .ms-icon { font-size: 18px; color: var(--fb-text-secondary); }
      input { border: none; background: transparent; color: var(--fb-text); outline: none; font-size: 13px; width: 100%; }
    }
    .conv-list { flex: 1; overflow-y: auto; padding: 8px; }
    .empty-sm {
      text-align: center; padding: 48px 16px; color: var(--fb-text-secondary); font-size: 14px;
      .ms-icon { font-size: 40px; opacity: 0.6; }
    }
    .conv-item {
      position: relative; display: flex; align-items: center; gap: 12px; padding: 10px;
      border-radius: 10px; cursor: pointer;
      &:hover {
        background: var(--fb-surface-hover);
      }
      &.active { background: var(--fb-blue-soft); }
      &.unread .ci-name, &.unread .ci-preview { font-weight: 700; color: var(--fb-text); }
    }
    .sold-mini { color: var(--fb-red); font-weight: 700; }
    .conv-menu-wrap { position: relative; flex-shrink: 0; }
    .conv-menu-btn {
      border: none; background: transparent; color: var(--fb-text-secondary);
      width: 30px; height: 30px; border-radius: 50%; cursor: pointer;
      display: flex; align-items: center; justify-content: center;
      .ms-icon { font-size: 19px; }
      &:hover { background: var(--fb-surface-alt); color: var(--fb-text); }
    }
    .conv-dropdown {
      position: absolute; top: 34px; right: 0; width: 195px; padding: 6px;
      z-index: 600; box-shadow: var(--fb-shadow-lg);
      hr { border: none; border-top: 1px solid var(--fb-border); margin: 4px 0; }
    }
    .cd-item {
      width: 100%; display: flex; align-items: center; gap: 8px; padding: 8px 10px;
      border: none; background: transparent; color: var(--fb-text); border-radius: 8px;
      font-size: 13px; font-weight: 600; cursor: pointer; text-align: left;
      .ms-icon { font-size: 18px; color: var(--fb-text-secondary); }
      &:hover { background: var(--fb-surface-hover); }
      &.sell-opt { color: var(--fb-blue); .ms-icon { color: var(--fb-blue); } }
      &.danger { color: var(--fb-red); .ms-icon { color: var(--fb-red); } }
    }
    .ch-item-link { color: var(--fb-blue); font-weight: 600; &:hover { text-decoration: underline; } }
    .ci-media {
      position: relative; width: 54px; height: 54px; flex-shrink: 0;
      .ci-prod { width: 50px; height: 50px; border-radius: 10px; object-fit: cover; border: 1px solid var(--fb-border); background: var(--fb-surface-alt); }
      .ci-avatar {
        position: absolute; bottom: 0; right: 0; width: 24px; height: 24px; border-radius: 50%;
        object-fit: cover; border: 2px solid var(--fb-surface);
      }
    }
    .online-dot {
      position: absolute; bottom: 1px; right: 1px; width: 11px; height: 11px;
      border-radius: 50%; background: var(--fb-green); border: 2px solid var(--fb-surface);
    }
    .ci-info { flex: 1; min-width: 0; }
    .ci-top { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
    .ci-name { font-weight: 600; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .ci-time { font-size: 11px; color: var(--fb-text-muted); flex-shrink: 0; }
    .ci-listing { font-size: 12px; font-weight: 600; color: var(--fb-blue); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .ci-preview { font-size: 12px; color: var(--fb-text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px; }
    .unread-badge {
      background: var(--fb-blue); color: #fff; min-width: 20px; height: 20px;
      border-radius: 999px; font-size: 11px; font-weight: 700; display: flex; align-items: center; justify-content: center; padding: 0 5px;
    }

    /* Columna de chat */
    .chat-col { display: flex; flex-direction: column; overflow: hidden; background: var(--fb-bg); }
    .chat-empty {
      margin: auto; text-align: center; padding: 24px; color: var(--fb-text-secondary);
      .ms-icon { font-size: 56px; color: var(--fb-blue); opacity: 0.7; }
      h3 { margin: 10px 0 6px; color: var(--fb-text); }
    }
    .chat-header {
      background: var(--fb-surface); border-bottom: 1px solid var(--fb-border);
      padding: 10px 18px; display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap;
    }
    .ch-left { display: flex; align-items: center; gap: 10px; }
    .ch-right-wrap { display: flex; align-items: center; gap: 10px; }
    .del-hdr-btn { color: var(--fb-red); background: var(--fb-red-soft); }
    .ch-avatar-wrap {
      position: relative; width: 42px; height: 42px;
      img { width: 42px; height: 42px; border-radius: 50%; object-fit: cover; }
    }
    .ch-user { font-weight: 700; font-size: 15px; }
    .ch-status { font-size: 12px; color: var(--fb-text-secondary); }
    .ch-product {
      display: flex; align-items: center; gap: 10px; background: var(--fb-bg);
      padding: 6px 10px; border-radius: 10px; border: 1px solid var(--fb-border);
      img { width: 40px; height: 40px; border-radius: 8px; object-fit: cover; background: var(--fb-surface-alt); }
      .chp-title { font-size: 13px; font-weight: 700; display: block; max-width: 210px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; &:hover { text-decoration: underline; } }
      .chp-price { font-size: 12px; color: var(--fb-text-secondary); }
      .status-txt { font-weight: 600; color: var(--fb-blue); }
    }
    .btn-sm { padding: 6px 11px; font-size: 12px; }
    .chat-security-bar {
      display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
      padding: 7px 18px; background: var(--fb-blue-soft); border-bottom: 1px solid var(--fb-border);
      font-size: 12px; color: var(--fb-text-secondary);
      .csb-lock { display: inline-flex; align-items: center; gap: 4px; font-weight: 700; color: var(--fb-blue); .ms-icon { font-size: 15px; } }
      .csb-link { border: none; background: none; color: var(--fb-blue); font-weight: 700; cursor: pointer; padding: 0; font-size: 12px; &:hover { text-decoration: underline; } }
    }

    .messages-area {
      flex: 1; overflow-y: auto; padding: 18px 22px; display: flex; flex-direction: column; gap: 10px;
    }
    .msg-row {
      display: flex; align-items: flex-end; gap: 8px; max-width: 74%;
      &.mine { align-self: flex-end; flex-direction: row-reverse; }
      &:hover .del-msg-btn { opacity: 1; }
    }
    .msg-av { width: 30px; height: 30px; border-radius: 50%; object-fit: cover; flex-shrink: 0; }
    .msg-bubble-wrap { display: flex; flex-direction: column; }
    .msg-row.mine .msg-bubble-wrap { align-items: flex-end; }
    .bubble-with-del { display: flex; align-items: center; gap: 6px; }
    .del-msg-btn {
      opacity: 0; border: none; background: transparent; color: var(--fb-text-muted);
      cursor: pointer; padding: 4px; border-radius: 50%; transition: opacity 0.15s ease, color 0.15s ease;
      .ms-icon { font-size: 16px; }
      &:hover { color: var(--fb-red); background: var(--fb-red-soft); }
    }
    .msg-bubble {
      background: var(--fb-surface); color: var(--fb-text); padding: 10px 14px;
      border-radius: 18px; font-size: 14px; line-height: 1.45; box-shadow: var(--fb-shadow-sm);
      word-break: break-word;
    }
    .msg-row.mine .msg-bubble { background: var(--fb-blue); color: #fff; }
    .deleted-msg {
      background: var(--fb-surface-alt) !important; color: var(--fb-text-muted) !important;
      font-style: italic; font-size: 13px;
    }
    .img-bubble {
      padding: 6px;
      .chat-img { max-width: 280px; max-height: 280px; border-radius: 12px; display: block; cursor: zoom-in; }
      .img-cap { padding: 6px 8px 2px; }
    }
    .location-card {
      background: var(--fb-surface); border: 1px solid var(--fb-border); border-radius: 14px;
      overflow: hidden; width: 285px; box-shadow: var(--fb-shadow-sm);
      .lc-map-wrap { height: 145px; iframe { width: 100%; height: 100%; border: 0; display: block; } }
      .lc-body { padding: 10px 12px; }
      .lc-title {
        display: flex; align-items: flex-start; gap: 5px; font-size: 13px; font-weight: 700; margin-bottom: 6px;
        .ms-icon { font-size: 17px; color: var(--fb-blue); flex-shrink: 0; margin-top: 1px; }
      }
      .lc-open {
        display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 700; color: var(--fb-blue);
        .ms-icon { font-size: 15px; }
        &:hover { text-decoration: underline; }
      }
    }
    .offer-card {
      background: var(--fb-surface); border: 1.5px solid var(--fb-blue); border-radius: 14px;
      padding: 12px 14px; min-width: 240px; box-shadow: var(--fb-shadow-sm);
      .oc-label { display: flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 700; color: var(--fb-blue); .ms-icon { font-size: 16px; } }
      .oc-amount { font-size: 22px; font-weight: 800; margin: 4px 0; }
      .oc-note { font-size: 13px; color: var(--fb-text-secondary); margin-bottom: 10px; }
      .oc-actions { display: flex; gap: 8px; }
      .oc-status {
        font-size: 12px; font-weight: 700; padding: 5px 10px; border-radius: 8px; display: inline-block;
        &.accepted { background: var(--fb-green-soft); color: var(--fb-green); }
        &.declined { background: var(--fb-red-soft); color: var(--fb-red); }
        &.pending { background: var(--fb-amber-soft); color: #b45309; }
      }
    }
    .msg-meta {
      font-size: 11px; color: var(--fb-text-muted); margin-top: 3px;
      display: flex; align-items: center; gap: 4px;
      .ticks.read { color: var(--fb-blue); font-weight: 700; }
    }
    .typing-indicator { font-size: 12px; color: var(--fb-text-secondary); font-style: italic; padding-left: 38px; }

    /* Compositor con espacio libre a la derecha para que el botón flotante Ayuda nunca tape Enviar */
    .composer-wrap {
      background: var(--fb-surface); border-top: 1px solid var(--fb-border);
      padding: 10px 132px 14px 16px;
    }
    .quick-replies {
      display: flex; gap: 6px; overflow-x: auto; margin-bottom: 10px;
      button {
        border: 1px solid var(--fb-border); background: var(--fb-bg); color: var(--fb-text);
        font-size: 12px; font-weight: 600; padding: 5px 11px; border-radius: 999px; cursor: pointer;
        white-space: nowrap; display: inline-flex; align-items: center; gap: 4px;
        &:hover { background: var(--fb-blue-soft); color: var(--fb-blue); border-color: var(--fb-blue); }
        &.offer-trigger { background: var(--fb-blue-soft); color: var(--fb-blue); border-color: transparent; }
        .ms-icon { font-size: 15px; }
      }
    }
    .inline-panel { display: flex; gap: 8px; margin-bottom: 10px; }
    .location-picker-panel {
      background: var(--fb-bg); border: 1px solid var(--fb-border); border-radius: 12px;
      padding: 10px 12px; margin-bottom: 10px;
      .lp-top {
        display: flex; justify-content: space-between; align-items: center; font-size: 13px; margin-bottom: 4px;
        strong { display: inline-flex; align-items: center; gap: 5px; .ms-icon { font-size: 17px; color: var(--fb-blue); } }
        .close-sm { border: none; background: none; font-size: 18px; cursor: pointer; color: var(--fb-text-secondary); }
      }
      .lp-tip { margin: 0 0 8px; font-size: 11.5px; color: var(--fb-text-secondary); }
      .lp-row { display: flex; gap: 6px; flex-wrap: wrap; input { flex: 1; min-width: 180px; } }
      .place-results { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; max-height: 140px; overflow-y: auto; }
      .place-opt {
        display: flex; align-items: center; gap: 6px; text-align: left; width: 100%;
        border: 1px solid var(--fb-border); background: var(--fb-surface); color: var(--fb-text);
        padding: 7px 10px; border-radius: 8px; font-size: 12px; cursor: pointer;
        .ms-icon { font-size: 16px; color: var(--fb-blue); flex-shrink: 0; }
        &:hover { border-color: var(--fb-blue); background: var(--fb-blue-soft); }
      }
    }
    .emoji-bar {
      display: flex; gap: 6px; flex-wrap: wrap; padding: 8px 10px; margin-bottom: 10px;
      background: var(--fb-bg); border: 1px solid var(--fb-border); border-radius: 10px;
      button {
        border: none; background: transparent; font-size: 20px; cursor: pointer;
        padding: 3px 6px; border-radius: 6px;
        &:hover { background: var(--fb-surface-hover); transform: scale(1.15); }
      }
    }
    .composer-bar {
      display: flex; align-items: center; gap: 8px;
      .msg-input { border-radius: 999px; padding-left: 16px; }
      .tool-active { background: var(--fb-blue-soft); color: var(--fb-blue); }
      .send-msg-btn { border-radius: 999px; padding: 9px 14px; }
    }

    .lightbox-wrap {
      position: relative; max-width: 90vw; max-height: 90vh;
      img { max-width: 90vw; max-height: 86vh; border-radius: 12px; box-shadow: var(--fb-shadow-lg); display: block; }
      .lb-close {
        position: absolute; top: -14px; right: -14px; width: 36px; height: 36px; border-radius: 50%;
        border: none; background: #fff; color: #0f172a; cursor: pointer;
        display: flex; align-items: center; justify-content: center; box-shadow: var(--fb-shadow-md);
      }
    }

    .ch-meta { min-width: 0; }
    .ch-user-row {
      display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
    }
    .ch-role-badge {
      padding: 1px 7px; border-radius: 999px; font-size: 10.5px; font-weight: 700;
      background: rgba(245, 158, 11, 0.14); color: #d97706;
      &.is-buyer { background: var(--fb-blue-soft); color: var(--fb-blue); }
    }
    .ch-rating-chip {
      display: inline-flex; align-items: center; gap: 2px;
      font-size: 12px; font-weight: 700; color: #d97706;
      .ms-icon { font-size: 14px; font-variation-settings: 'FILL' 1; }
      .ch-rc { color: var(--fb-text-muted); font-weight: 600; font-size: 11px; }
    }
    .ch-actions { flex-shrink: 0; }
    .ch-rate-btn {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 7px 12px; border-radius: 999px; cursor: pointer;
      border: 1px solid rgba(245, 158, 11, 0.4);
      background: rgba(245, 158, 11, 0.12); color: #b45309;
      font-size: 12px; font-weight: 700; white-space: nowrap;
      .ms-icon { font-size: 16px; font-variation-settings: 'FILL' 1; color: #f59e0b; }
      &:hover { background: rgba(245, 158, 11, 0.22); }
      &.rated {
        border-color: var(--fb-border); background: var(--fb-surface-alt); color: var(--fb-text);
      }
    }
    .cd-item.rate-opt .ms-icon { color: #f59e0b; font-variation-settings: 'FILL' 1; }

    .rate-modal {
      max-width: 440px; width: 100%; padding: 20px;
    }
    .rm-head {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 10px;
      margin-bottom: 14px;
      h3 { margin: 0 0 3px; font-size: 18px; font-weight: 800; }
      p { margin: 0; font-size: 12.5px; color: var(--fb-text-secondary); line-height: 1.4; }
    }
    .rm-person {
      display: flex; align-items: center; gap: 10px; padding: 10px 12px;
      border-radius: 12px; background: var(--fb-bg); border: 1px solid var(--fb-border);
      margin-bottom: 14px;
      img { width: 42px; height: 42px; border-radius: 11px; object-fit: cover; flex-shrink: 0; }
      .rm-pname { font-size: 14px; font-weight: 700; }
      .rm-prole { font-size: 12px; color: var(--fb-text-secondary); }
    }
    .rm-stars-wrap { text-align: center; margin-bottom: 12px; }
    .rm-stars { display: inline-flex; gap: 6px; margin-bottom: 4px; }
    .star-btn {
      border: none; background: transparent; padding: 4px; cursor: pointer;
      color: var(--fb-divider); transition: transform 0.12s ease, color 0.12s ease;
      .ms-icon { font-size: 36px; font-variation-settings: 'FILL' 1; }
      &.active { color: #f59e0b; }
      &:hover { transform: scale(1.12); }
    }
    .rm-star-label { font-size: 13px; font-weight: 700; color: var(--fb-blue); }
    .rm-tags {
      display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; justify-content: center;
    }
    .rm-tag-chip {
      border: 1px solid var(--fb-border); background: var(--fb-surface); color: var(--fb-text-secondary);
      padding: 4px 10px; border-radius: 999px; font-size: 11.5px; font-weight: 600; cursor: pointer;
      &:hover { border-color: var(--fb-blue); color: var(--fb-blue); background: var(--fb-blue-soft); }
    }
    .rm-textarea { resize: vertical; min-height: 74px; font-family: inherit; margin-bottom: 14px; }
    .rm-foot { display: flex; justify-content: flex-end; gap: 8px; }

    .ch-back-btn { display: none; }

    /* Móvil: lista de chats a pantalla completa; al tocar un chat se abre la conversación completa */
    @media (max-width: 900px) {
      .inbox-shell {
        position: fixed;
        top: var(--topbar-height);
        left: 0;
        right: 0;
        height: calc(var(--inbox-vv-height, 100dvh) - var(--topbar-height) - 62px - env(safe-area-inset-bottom, 0px));
        overflow: hidden;
        z-index: 20;
      }
      .inbox-shell.chat-open,
      .inbox-shell.kb-open {
        height: calc(var(--inbox-vv-height, 100dvh) - var(--topbar-height));
      }
      .inbox-grid { grid-template-columns: 1fr; grid-template-rows: minmax(0, 1fr); height: 100%; }
      .conv-col { max-height: none; min-height: 0; border-right: none; border-bottom: none; }
      .chat-col { min-height: 0; }
      .inbox-grid.has-active .conv-col { display: none; }
      .inbox-grid:not(.has-active) .chat-col { display: none; }

      .conv-search {
        height: 40px;
        input { font-size: 16px; }
      }
      .ch-back-btn {
        display: flex; align-items: center; justify-content: center; flex-shrink: 0;
        width: 38px; height: 38px; border-radius: 50%; border: none; cursor: pointer;
        background: transparent; color: var(--fb-text); margin-left: -6px;
        .ms-icon { font-size: 24px; }
        &:active { background: var(--fb-surface-hover); }
      }
      .chat-header { flex-wrap: nowrap; gap: 8px; padding: 8px 10px; }
      .ch-left { flex: 1; min-width: 0; gap: 8px; }
      .ch-meta { flex: 1; min-width: 0; }
      .ch-avatar-wrap { width: 38px; height: 38px; img { width: 38px; height: 38px; } }
      .ch-user { font-size: 14.5px; }
      .ch-status { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .ch-actions { width: auto; }
      .ch-rate-btn {
        padding: 7px; border-radius: 50%;
        span:not(.ms-icon) { display: none; }
        .ms-icon { font-size: 19px; }
      }
      .chat-security-bar {
        flex-wrap: nowrap; padding: 5px 12px; font-size: 11.5px;
        .csb-sep, .csb-text { display: none; }
      }
      .messages-area { padding: 12px 12px; }
      .msg-row { max-width: 86%; }
      .composer-wrap { padding: 8px 10px calc(10px + env(safe-area-inset-bottom, 0px)); }
      .inbox-shell.kb-open .composer-wrap { padding-bottom: 8px; }
      .composer-bar .msg-input { font-size: 16px; min-height: 42px; }
    }
  `]
})
export class InboxComponent implements OnInit, OnDestroy {
  @ViewChild('messagesBox') messagesBox?: ElementRef<HTMLDivElement>;

  showArchived = signal<boolean>(false);
  openMenuConvId = signal<string | null>(null);
  convSearch = signal<string>('');
  conversations = signal<Conversation[]>([]);
  activeConv = signal<Conversation | null>(null);
  messages = signal<ChatMessage[]>([]);
  loadingConvs = signal(true);
  sending = signal(false);
  activePanel = signal<'offer' | 'location' | 'emoji' | null>(null);
  typingUser = signal<string | null>(null);
  soldTarget = signal<SoldTarget | null>(null);
  lightboxImage = signal<string | null>(null);
  reviewTarget = signal<Conversation | null>(null);
  reviewRating = signal<number>(5);
  reviewComment = '';
  submittingReview = signal(false);
  viewportHeight = signal<number | null>(null);
  keyboardOpen = signal<boolean>(false);

  placeQuery = '';
  locatingPlace = signal(false);
  placeResults = signal<Array<{ display_name: string; city: string; lat: number; lng: number }>>([]);
  emojis = ['👋', '👍', '😊', '🤝', '✅', '📍', '📷', '💰', '🙏', '🔥', '📦', '❤️'];

  draftText = '';
  offerDraft = 0;
  statusLabels = STATUS_LABELS;
  fallbackThumb = 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=160&fit=crop';

  private subs: Subscription[] = [];
  private typingTimeout: any;
  private mapCache = new Map<string, SafeResourceUrl>();
  private baselineViewportHeight = 0;
  private cleanupViewportListeners?: () => void;

  constructor(
    private api: ApiService,
    public auth: AuthService,
    public socket: SocketService,
    public state: MarketplaceStateService,
    private sanitizer: DomSanitizer,
    private route: ActivatedRoute,
    private router: Router
  ) {}

  /** Pantallas de celular: lista y conversación se muestran por separado */
  private isMobile(): boolean {
    return typeof window !== 'undefined' && window.matchMedia('(max-width: 900px)').matches;
  }

  /** Móvil: regresar de la conversación a la lista de chats */
  backToList() {
    const curr = this.activeConv();
    if (curr) this.socket.leaveConversation(curr.id);
    this.activeConv.set(null);
    this.messages.set([]);
    this.activePanel.set(null);
    this.typingUser.set(null);
    this.syncMobileViewportState();
    if (this.route.snapshot.queryParamMap.get('conv')) {
      this.router.navigate([], { relativeTo: this.route, queryParams: { conv: null }, queryParamsHandling: 'merge', replaceUrl: true });
    }
  }

  onComposerFocus() {
    if (!this.isMobile()) return;
    setTimeout(() => {
      if (typeof window !== 'undefined' && window.scrollY !== 0) {
        window.scrollTo(0, 0);
      }
      this.syncMobileViewportState();
      this.scrollToBottom();
    }, 120);
  }

  private setupMobileViewportListeners() {
    if (typeof window === 'undefined' || !this.isMobile()) return;
    this.baselineViewportHeight = Math.max(
      window.innerHeight,
      window.visualViewport?.height || window.innerHeight
    );
    document.documentElement.classList.add('inbox-mobile-lock');
    document.body.classList.add('inbox-mobile-lock');

    const onViewportChange = () => {
      if (!this.isMobile()) {
        this.viewportHeight.set(null);
        this.keyboardOpen.set(false);
        this.state.mobileNavHidden.set(false);
        return;
      }
      const vv = window.visualViewport;
      const vh = vv ? vv.height : window.innerHeight;
      if (vh > this.baselineViewportHeight) {
        this.baselineViewportHeight = vh;
      }
      const isKbOpen = this.baselineViewportHeight - vh > 120;
      this.viewportHeight.set(Math.round(vh));
      this.keyboardOpen.set(isKbOpen);
      this.state.mobileNavHidden.set(!!this.activeConv() || isKbOpen);

      if (vv && (vv.offsetTop !== 0 || window.scrollY !== 0)) {
        requestAnimationFrame(() => window.scrollTo(0, 0));
      }
      if (isKbOpen && this.activeConv()) {
        this.scrollToBottom();
      }
    };

    onViewportChange();
    window.addEventListener('resize', onViewportChange);
    window.visualViewport?.addEventListener('resize', onViewportChange);
    window.visualViewport?.addEventListener('scroll', onViewportChange);

    this.cleanupViewportListeners = () => {
      window.removeEventListener('resize', onViewportChange);
      window.visualViewport?.removeEventListener('resize', onViewportChange);
      window.visualViewport?.removeEventListener('scroll', onViewportChange);
      document.documentElement.classList.remove('inbox-mobile-lock');
      document.body.classList.remove('inbox-mobile-lock');
    };
  }

  private syncMobileViewportState() {
    if (typeof window === 'undefined') return;
    if (!this.isMobile()) {
      this.state.mobileNavHidden.set(false);
      return;
    }
    this.state.mobileNavHidden.set(!!this.activeConv() || this.keyboardOpen());
  }

  ngOnInit() {
    if (!this.auth.isLoggedIn()) return;

    this.setupMobileViewportListeners();
    this.loadConversations();

    this.subs.push(
      this.socket.newMessage$.subscribe((msg) => {
        const curr = this.activeConv();
        if (curr && msg.conversation_id === curr.id) {
          if (!this.messages().some((m) => m.id === msg.id)) {
            this.messages.update((list) => [...list, msg]);
            this.scrollToBottom();
          }
          if (msg.sender_id !== this.auth.user()?.id) {
            this.socket.emitMarkRead(curr.id);
          }
        }
      }),
      this.socket.inboxUpdated$.subscribe(() => {
        this.loadConversations(false);
      }),
      this.socket.userSynced$.subscribe(() => {
        this.loadConversations(false);
      }),
      this.socket.offerUpdated$.subscribe((updatedMsg) => {
        this.messages.update((list) =>
          list.map((m) => (m.id === updatedMsg.id ? { ...m, offer_status: updatedMsg.offer_status } : m))
        );
      }),
      this.socket.messageDeleted$.subscribe((ev) => {
        if (this.activeConv()?.id === ev.conversationId) {
          this.messages.update((list) =>
            list.map((m) =>
              m.id === ev.messageId
                ? { ...m, is_deleted: true, content: '🚫 Mensaje eliminado', image_url: null, location_lat: null }
                : m
            )
          );
        }
      }),
      this.socket.typing$.subscribe((ev) => {
        if (this.activeConv()?.id === ev.conversationId && ev.userId !== this.auth.user()?.id) {
          this.typingUser.set(ev.isTyping ? ev.userName : null);
        }
      }),
      this.socket.messagesRead$.subscribe((ev) => {
        if (this.activeConv()?.id === ev.conversationId) {
          this.messages.update((list) => list.map((m) => ({ ...m, is_read: true })));
        }
      })
    );
  }

  archivedCount(): number {
    return this.conversations().filter((c) => Boolean(c.is_archived)).length;
  }

  filteredConversations(): Conversation[] {
    const q = this.convSearch().trim().toLowerCase();
    const wantArchived = this.showArchived();
    return this.conversations().filter((c) => {
      const matchArchive = Boolean(c.is_archived) === wantArchived;
      const matchQuery =
        !q ||
        this.counterpartName(c).toLowerCase().includes(q) ||
        (c.listing_title || '').toLowerCase().includes(q);
      return matchArchive && matchQuery;
    });
  }

  toggleConvMenu(event: Event, convId: string) {
    event.stopPropagation();
    this.openMenuConvId.update((curr) => (curr === convId ? null : convId));
  }

  toggleArchive(conv: Conversation) {
    const nextArchived = !conv.is_archived;
    this.api.toggleArchiveConversation(conv.id, nextArchived).subscribe({
      next: () => {
        this.conversations.update((list) =>
          list.map((c) => (c.id === conv.id ? { ...c, is_archived: nextArchived } : c))
        );
        if (this.activeConv()?.id === conv.id) {
          this.activeConv.set(null);
          this.messages.set([]);
        }
        this.state.showToast(
          nextArchived ? 'Chat archivado.' : 'Chat devuelto a tu bandeja principal.',
          'info'
        );
      },
      error: () => this.state.showToast('No se pudo archivar el chat.', 'error'),
    });
  }

  togglePanel(panel: 'offer' | 'location' | 'emoji') {
    this.activePanel.update((curr) => (curr === panel ? null : panel));
  }

  appendEmoji(em: string) {
    this.draftText = (this.draftText || '') + em;
  }

  private loadConversations(selectFromQuery = true) {
    this.loadingConvs.set(true);
    this.api.getConversations('all').subscribe({
      next: (res) => {
        this.conversations.set(res.conversations);
        this.state.unreadMessagesCount.set(res.unread_total);
        this.loadingConvs.set(false);

        if (selectFromQuery) {
          const targetId = this.route.snapshot.queryParamMap.get('conv');
          const visible = res.conversations.filter((c) => Boolean(c.is_archived) === this.showArchived());
          const match = targetId
            ? res.conversations.find((c) => c.id === targetId)
            : this.activeConv() || (this.isMobile() ? undefined : visible[0]);
          if (match) {
            this.selectConversation(match);
          } else {
            this.activeConv.set(null);
          }
        }
      },
      error: () => this.loadingConvs.set(false),
    });
  }

  selectConversation(conv: Conversation) {
    const prev = this.activeConv();
    if (prev && prev.id !== conv.id) {
      this.socket.leaveConversation(prev.id);
    }
    this.activeConv.set(conv);
    this.activePanel.set(null);
    this.typingUser.set(null);
    this.syncMobileViewportState();
    this.offerDraft = Math.round((conv.listing_price || 0) * 0.9);
    this.socket.joinConversation(conv.id);

    this.api.getMessages(conv.id).subscribe({
      next: (res) => {
        this.messages.set(res.messages);
        this.socket.emitMarkRead(conv.id);
        this.conversations.update((list) =>
          list.map((c) => (c.id === conv.id ? { ...c, unread_count: 0 } : c))
        );
        const totalUnread = this.conversations().reduce((acc, c) => acc + c.unread_count, 0);
        this.state.unreadMessagesCount.set(totalUnread);
        this.scrollToBottom();
      },
    });
  }

  async deleteConv(event: Event, conv: Conversation) {
    event.stopPropagation();
    const ok = await this.state.askConfirm({
      title: '¿Eliminar esta conversación?',
      message: `Se quitará el chat con ${this.counterpartName(conv)} de tu bandeja de mensajes.`,
      confirmLabel: 'Eliminar chat',
      cancelLabel: 'Cancelar',
      tone: 'danger',
      icon: 'delete_forever',
    });
    if (!ok) return;

    this.api.deleteConversation(conv.id).subscribe({
      next: () => {
        this.conversations.update((list) => list.filter((c) => c.id !== conv.id));
        if (this.activeConv()?.id === conv.id) {
          this.socket.leaveConversation(conv.id);
          const next = this.isMobile() ? null : this.conversations()[0] || null;
          if (next) this.selectConversation(next);
          else {
            this.activeConv.set(null);
            this.messages.set([]);
          }
        }
        this.state.showToast('Chat eliminado de tu bandeja.', 'info');
      },
      error: () => this.state.showToast('No se pudo eliminar el chat.', 'error'),
    });
  }

  deleteMsg(msg: ChatMessage) {
    this.api.deleteMessage(msg.id).subscribe({
      next: () => {
        this.messages.update((list) =>
          list.map((m) =>
            m.id === msg.id
              ? { ...m, is_deleted: true, content: '🚫 Mensaje eliminado', image_url: null, location_lat: null }
              : m
          )
        );
      },
      error: () => this.state.showToast('No se pudo eliminar el mensaje.', 'error'),
    });
  }

  async searchMeetingPlace() {
    const q = this.placeQuery.trim();
    if (q.length < 2) return;
    const queryWithCity = q.includes(',') ? q : `${q}, ${this.state.city()}`;
    const results = await this.state.searchPlace(queryWithCity);
    this.placeResults.set(results);
    if (results.length === 0) {
      this.state.showToast('No encontramos ese punto. Prueba otro nombre o plaza.', 'info');
    }
  }

  async sendCurrentLocation() {
    this.locatingPlace.set(true);
    const loc = await this.state.detectCurrentLocation(false);
    this.locatingPlace.set(false);
    if (!loc) return;
    const label = loc.neighborhood ? `${loc.neighborhood}, ${loc.city}` : loc.city;
    this.sendLocationMessage(loc.lat, loc.lng, label);
  }

  sendLocationMessage(lat: number, lng: number, label: string) {
    const conv = this.activeConv();
    if (!conv || this.sending()) return;

    const fd = new FormData();
    fd.append('location_lat', String(lat));
    fd.append('location_lng', String(lng));
    fd.append('location_label', label);
    fd.append('content', `📍 Punto de entrega: ${label}`);

    this.sending.set(true);
    this.api.sendMessage(conv.id, fd).subscribe({
      next: (res) => {
        this.sending.set(false);
        this.activePanel.set(null);
        this.placeQuery = '';
        this.placeResults.set([]);
        if (!this.messages().some((m) => m.id === res.message.id)) {
          this.messages.update((list) => [...list, res.message]);
        }
        this.scrollToBottom();
      },
      error: () => this.sending.set(false),
    });
  }

  mapEmbedFor(lat: number, lng: number): SafeResourceUrl {
    const key = `${lat},${lng}`;
    if (!this.mapCache.has(key)) {
      const url = `https://maps.google.com/maps?q=${lat},${lng}&z=15&hl=es&ie=UTF8&iwloc=&output=embed`;
      this.mapCache.set(key, this.sanitizer.bypassSecurityTrustResourceUrl(url));
    }
    return this.mapCache.get(key)!;
  }

  onTyping() {
    const conv = this.activeConv();
    if (!conv) return;
    this.socket.emitTyping(conv.id, true);
    clearTimeout(this.typingTimeout);
    this.typingTimeout = setTimeout(() => {
      this.socket.emitTyping(conv.id, false);
    }, 1500);
  }

  sendQuickText(text: string) {
    this.draftText = text;
    this.sendText();
  }

  sendText() {
    const conv = this.activeConv();
    if (!conv || !this.draftText.trim() || this.sending()) return;

    const fd = new FormData();
    fd.append('content', this.draftText.trim());
    this.draftText = '';
    this.activePanel.set(null);
    this.socket.emitTyping(conv.id, false);

    this.sending.set(true);
    this.api.sendMessage(conv.id, fd).subscribe({
      next: (res) => {
        this.sending.set(false);
        if (!this.messages().some((m) => m.id === res.message.id)) {
          this.messages.update((list) => [...list, res.message]);
        }
        this.scrollToBottom();
      },
      error: () => this.sending.set(false),
    });
  }

  sendOfferMessage() {
    const conv = this.activeConv();
    if (!conv || !this.offerDraft || this.offerDraft <= 0) return;

    const fd = new FormData();
    fd.append('offer_amount', String(this.offerDraft));
    fd.append('content', `Propongo $${this.offerDraft.toLocaleString('es-MX')} MXN`);

    this.sending.set(true);
    this.api.sendMessage(conv.id, fd).subscribe({
      next: (res) => {
        this.sending.set(false);
        this.activePanel.set(null);
        if (!this.messages().some((m) => m.id === res.message.id)) {
          this.messages.update((list) => [...list, res.message]);
        }
        this.scrollToBottom();
      },
      error: () => this.sending.set(false),
    });
  }

  sendImage(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    const conv = this.activeConv();
    if (!file || !conv) return;
    input.value = '';

    const fd = new FormData();
    fd.append('image', file);
    if (this.draftText.trim()) {
      fd.append('content', this.draftText.trim());
      this.draftText = '';
    }

    this.sending.set(true);
    this.api.sendMessage(conv.id, fd).subscribe({
      next: (res) => {
        this.sending.set(false);
        if (!this.messages().some((m) => m.id === res.message.id)) {
          this.messages.update((list) => [...list, res.message]);
        }
        this.scrollToBottom();
      },
      error: () => this.sending.set(false),
    });
  }

  handleOffer(msg: ChatMessage, action: 'accepted' | 'declined') {
    this.api.respondOffer(msg.id, action).subscribe({
      next: (res) => {
        this.messages.update((list) =>
          list.map((m) => (m.id === msg.id ? { ...m, offer_status: res.message.offer_status } : m))
        );
        this.state.showToast(
          action === 'accepted' ? 'Oferta aceptada.' : 'Oferta rechazada.',
          action === 'accepted' ? 'success' : 'info'
        );
      },
    });
  }

  markListingSold(conv: Conversation) {
    this.soldTarget.set({
      listingId: conv.listing_id,
      title: conv.listing_title,
      preselectedBuyerId: conv.buyer_id,
    });
  }

  onSoldConfirmed(ev: { listingId: string }) {
    this.soldTarget.set(null);
    const curr = this.activeConv();
    if (curr && curr.listing_id === ev.listingId) {
      this.activeConv.set({ ...curr, listing_status: 'sold' });
    }
    this.conversations.update((list) =>
      list.map((c) => (c.listing_id === ev.listingId ? { ...c, listing_status: 'sold' } : c))
    );
  }

  onImgError(event: Event) {
    const img = event.target as HTMLImageElement;
    if (img && img.src !== this.fallbackThumb) {
      img.src = this.fallbackThumb;
    }
  }

  isSeller(conv: Conversation): boolean {
    return conv.seller_id === this.auth.user()?.id;
  }

  counterpartId(conv: Conversation): string {
    return this.isSeller(conv) ? conv.buyer_id : conv.seller_id;
  }

  counterpartName(conv: Conversation): string {
    return this.isSeller(conv) ? conv.buyer_name : conv.seller_name;
  }

  counterpartAvatar(conv: Conversation): string {
    return (
      (this.isSeller(conv) ? conv.buyer_avatar : conv.seller_avatar) ||
      'https://ui-avatars.com/api/?name=PS&length=2'
    );
  }

  counterpartRating(conv: Conversation): number {
    const val = this.isSeller(conv) ? conv.buyer_rating : conv.seller_rating;
    return Number(val ?? 5.0);
  }

  counterpartReviewsCount(conv: Conversation): number {
    const val = this.isSeller(conv) ? conv.buyer_reviews_count : conv.seller_reviews_count;
    return Number(val ?? 0);
  }

  openReviewModal(conv: Conversation) {
    this.reviewTarget.set(conv);
    this.reviewRating.set(Number(conv.my_review_rating || 5));
    this.reviewComment = String(conv.my_review_comment || '');
  }

  closeReviewModal() {
    this.reviewTarget.set(null);
    this.submittingReview.set(false);
  }

  ratingLabel(stars: number): string {
    switch (stars) {
      case 1: return 'Mala experiencia';
      case 2: return 'Regular';
      case 3: return 'Buena experiencia';
      case 4: return 'Muy buena experiencia';
      default: return '¡Excelente experiencia!';
    }
  }

  reviewQuickTags(conv: Conversation): string[] {
    return this.isSeller(conv)
      ? ['Pago puntual', 'Trato amable', 'Compromiso cumplido', 'Excelente comunicación']
      : ['Producto tal cual', 'Puntual en entrega', 'Muy amable', 'Recomendado'];
  }

  appendReviewTag(tag: string) {
    const current = this.reviewComment.trim();
    if (current.toLowerCase().includes(tag.toLowerCase())) return;
    this.reviewComment = current ? `${current} · ${tag}` : tag;
  }

  submitReview() {
    const conv = this.reviewTarget();
    if (!conv || this.submittingReview()) return;
    this.submittingReview.set(true);

    const rating = this.reviewRating();
    const comment = this.reviewComment.trim();

    this.api.rateConversationCounterpart(conv.id, rating, comment).subscribe({
      next: (res) => {
        this.submittingReview.set(false);
        const updateConv = (c: Conversation): Conversation => {
          if (c.id !== conv.id) return c;
          const updated: Conversation = {
            ...c,
            my_review_rating: rating,
            my_review_comment: comment,
          };
          if (res.reviewee_role === 'buyer') {
            updated.buyer_rating = res.new_rating;
            updated.buyer_reviews_count = res.new_reviews_count;
          } else {
            updated.seller_rating = res.new_rating;
            updated.seller_reviews_count = res.new_reviews_count;
          }
          return updated;
        };
        this.conversations.update((list) => list.map(updateConv));
        const curr = this.activeConv();
        if (curr && curr.id === conv.id) {
          this.activeConv.set(updateConv(curr));
        }
        this.closeReviewModal();
        const roleTxt = res.reviewee_role === 'buyer' ? 'al comprador' : 'al vendedor';
        this.state.showToast(`¡Calificaste ${roleTxt} con ${rating}★!`, 'success');
      },
      error: (err) => {
        this.submittingReview.set(false);
        this.state.showToast(err.error?.error || 'No se pudo guardar tu calificación.', 'error');
      },
    });
  }

  private scrollToBottom() {
    setTimeout(() => {
      if (this.messagesBox) {
        this.messagesBox.nativeElement.scrollTop = this.messagesBox.nativeElement.scrollHeight;
      }
    }, 40);
  }

  ngOnDestroy() {
    const curr = this.activeConv();
    if (curr) this.socket.leaveConversation(curr.id);
    this.state.mobileNavHidden.set(false);
    this.cleanupViewportListeners?.();
    this.subs.forEach((s) => s.unsubscribe());
    clearTimeout(this.typingTimeout);
  }
}
