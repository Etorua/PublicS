import { Injectable, signal } from '@angular/core';
import { io, Socket } from 'socket.io-client';
import { Subject } from 'rxjs';
import { ChatMessage, NotificationItem } from './models';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class SocketService {
  private socket: Socket | null = null;
  private activeToken: string | null | undefined = undefined;

  onlineUsers = signal<Set<string>>(new Set());
  newMessage$ = new Subject<ChatMessage>();
  inboxUpdated$ = new Subject<{ conversationId: string; message: ChatMessage }>();
  offerUpdated$ = new Subject<ChatMessage>();
  typing$ = new Subject<{ conversationId: string; userId: string; userName: string; isTyping: boolean }>();
  messagesRead$ = new Subject<{ conversationId: string; readerId: string }>();
  messageDeleted$ = new Subject<{ conversationId: string; messageId: string }>();
  notification$ = new Subject<NotificationItem>();
  notificationSync$ = new Subject<{ readAll?: boolean; deletedId?: string; clearedAll?: boolean }>();
  marketplaceUpdated$ = new Subject<{ action: string; listingId?: string; at?: number }>();
  userSynced$ = new Subject<{ scope: string; at?: number }>();

  connect(token?: string | null) {
    const normalizedToken = token || null;
    if (this.socket && this.activeToken === normalizedToken) {
      if (!this.socket.connected) this.socket.connect();
      return;
    }
    this.disconnect();
    this.activeToken = normalizedToken;

    const isNative = Boolean((globalThis as any)?.Capacitor?.isNativePlatform?.());
    const rawBase = (environment.apiBaseUrl || '').replace(/\/$/, '');
    const baseUrl = isNative || !environment.production ? rawBase : '';
    const normalizeMsg = (msg: ChatMessage): ChatMessage =>
      baseUrl && msg?.image_url?.startsWith('/uploads/')
        ? { ...msg, image_url: `${baseUrl}${msg.image_url}` }
        : msg;

    const socketOrigin = baseUrl || '/';
    this.socket = io(socketOrigin, {
      path: '/socket.io',
      auth: normalizedToken ? { token: normalizedToken } : {},
      transports: ['websocket', 'polling'],
    });

    this.socket.on('presence:update', (data: { onlineUserIds: string[] }) => {
      this.onlineUsers.set(new Set(data.onlineUserIds || []));
    });

    this.socket.on('chat:new_message', (msg: ChatMessage) => {
      this.newMessage$.next(normalizeMsg(msg));
    });

    this.socket.on('inbox:updated', (payload: { conversationId: string; message: ChatMessage }) => {
      this.inboxUpdated$.next({
        ...payload,
        message: normalizeMsg(payload.message),
      });
    });

    this.socket.on('chat:offer_updated', (msg: ChatMessage) => {
      this.offerUpdated$.next(msg);
    });

    this.socket.on('chat:typing', (payload) => {
      this.typing$.next(payload);
    });

    this.socket.on('chat:messages_read', (payload) => {
      this.messagesRead$.next(payload);
    });

    this.socket.on('chat:message_deleted', (payload) => {
      this.messageDeleted$.next(payload);
    });

    this.socket.on('notification:new', (notif: NotificationItem) => {
      this.notification$.next(notif);
    });

    this.socket.on('notification:sync', (payload) => {
      this.notificationSync$.next(payload);
    });

    this.socket.on('marketplace:updated', (payload) => {
      this.marketplaceUpdated$.next(payload);
    });

    this.socket.on('user:synced', (payload) => {
      this.userSynced$.next(payload);
    });
  }

  joinConversation(conversationId: string) {
    this.socket?.emit('conversation:join', conversationId);
  }

  leaveConversation(conversationId: string) {
    this.socket?.emit('conversation:leave', conversationId);
  }

  emitTyping(conversationId: string, isTyping: boolean) {
    this.socket?.emit('chat:typing', { conversationId, isTyping });
  }

  emitMarkRead(conversationId: string) {
    this.socket?.emit('chat:mark_read', { conversationId });
  }

  isUserOnline(userId?: string): boolean {
    return Boolean(userId && this.onlineUsers().has(userId));
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    this.activeToken = undefined;
  }
}
