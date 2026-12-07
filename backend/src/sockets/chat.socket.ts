import { Server as HttpServer } from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import { verifyToken, AuthUser } from '../middleware/auth';
import { query } from '../config/db';
import { sendWebPushToUser } from '../utils/webPush';

let ioInstance: SocketIOServer | null = null;
const onlineUsers = new Map<string, Set<string>>(); // userId -> Set<socketId>

interface AuthedSocket extends Socket {
  user?: AuthUser;
}

export function initChatSocket(httpServer: HttpServer, frontendUrl: string) {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: [
        frontendUrl,
        'https://publicstore.com.mx',
        'https://www.publicstore.com.mx',
        'http://localhost:4200',
        'http://127.0.0.1:4200',
        'https://localhost',
        'http://localhost',
        'capacitor://localhost',
        'http://10.0.2.2',
        'http://10.0.2.2:4200',
      ],
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  ioInstance = io;

  io.use((socket: AuthedSocket, next) => {
    const token =
      socket.handshake.auth?.token ||
      (socket.handshake.headers.authorization?.startsWith('Bearer ')
        ? socket.handshake.headers.authorization.slice(7)
        : null);

    // Permitir invitados SOLO para actualizaciones públicas del catálogo (sin acceso a chats ni datos privados)
    if (!token) {
      socket.user = undefined;
      next();
      return;
    }

    try {
      socket.user = verifyToken(token);
      next();
    } catch {
      // Si el token expiró, degradar a invitado de solo lectura pública en lugar de cortar la sincronización
      socket.user = undefined;
      next();
    }
  });

  io.on('connection', (socket: AuthedSocket) => {
    // Todos los clientes (Web, Android, iOS, invitados y registrados) reciben sincronización pública del catálogo
    socket.join('marketplace:public');

    const user = socket.user;
    if (!user) {
      return;
    }

    socket.join(`user:${user.id}`);

    if (!onlineUsers.has(user.id)) {
      onlineUsers.set(user.id, new Set());
    }
    onlineUsers.get(user.id)!.add(socket.id);
    io.emit('presence:update', { onlineUserIds: Array.from(onlineUsers.keys()) });

    socket.on('conversation:join', async (conversationId: string) => {
      if (!conversationId) return;
      try {
        // Verificar membresía real antes de unir al cuarto cifrado (evita IDOR / espionaje)
        const allowed = await query(
          `SELECT 1 FROM conversations WHERE id = $1 AND (buyer_id = $2 OR seller_id = $2)`,
          [conversationId, user.id]
        );
        if (allowed.rowCount && allowed.rowCount > 0) {
          socket.join(`conv:${conversationId}`);
        }
      } catch {
        // Ignorar ID inválido
      }
    });

    socket.on('conversation:leave', (conversationId: string) => {
      if (conversationId) {
        socket.leave(`conv:${conversationId}`);
      }
    });

    socket.on('chat:typing', (payload: { conversationId: string; isTyping: boolean }) => {
      if (!payload?.conversationId) return;
      if (!socket.rooms.has(`conv:${payload.conversationId}`)) return;
      socket.to(`conv:${payload.conversationId}`).emit('chat:typing', {
        conversationId: payload.conversationId,
        userId: user.id,
        userName: user.name,
        isTyping: Boolean(payload.isTyping),
      });
    });

    socket.on('chat:mark_read', async (payload: { conversationId: string }) => {
      if (!payload?.conversationId) return;
      try {
        const allowed = await query(
          `SELECT 1 FROM conversations WHERE id = $1 AND (buyer_id = $2 OR seller_id = $2)`,
          [payload.conversationId, user.id]
        );
        if (!allowed.rowCount) return;
        await query(
          `UPDATE messages SET is_read = TRUE
           WHERE conversation_id = $1 AND sender_id != $2 AND is_read = FALSE`,
          [payload.conversationId, user.id]
        );
        socket.to(`conv:${payload.conversationId}`).emit('chat:messages_read', {
          conversationId: payload.conversationId,
          readerId: user.id,
        });
      } catch {
        // Ignorar error silencioso
      }
    });

    socket.on('disconnect', () => {
      const set = onlineUsers.get(user.id);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) {
          onlineUsers.delete(user.id);
          query('UPDATE users SET last_seen_at = NOW() WHERE id = $1', [user.id]).catch(() => {});
        }
      }
      io.emit('presence:update', { onlineUserIds: Array.from(onlineUsers.keys()) });
    });
  });

  return io;
}

export function emitNewMessage(
  conversationId: string,
  recipientId: string,
  senderId: string,
  message: any
) {
  if (!ioInstance) return;
  ioInstance.to(`conv:${conversationId}`).emit('chat:new_message', message);
  ioInstance.to(`user:${recipientId}`).emit('inbox:updated', {
    conversationId,
    message,
  });
  ioInstance.to(`user:${senderId}`).emit('inbox:updated', {
    conversationId,
    message,
  });
}

export function emitOfferUpdate(
  conversationId: string,
  buyerId: string,
  sellerId: string,
  message: any
) {
  if (!ioInstance) return;
  ioInstance.to(`conv:${conversationId}`).emit('chat:offer_updated', message);
  ioInstance.to(`user:${buyerId}`).emit('inbox:updated', { conversationId, message });
  ioInstance.to(`user:${sellerId}`).emit('inbox:updated', { conversationId, message });
}

export function emitMessageDeleted(conversationId: string, messageId: string) {
  if (!ioInstance) return;
  ioInstance.to(`conv:${conversationId}`).emit('chat:message_deleted', {
    conversationId,
    messageId,
  });
}

export async function createAndEmitNotification(params: {
  userId: string;
  type: 'message' | 'offer' | 'boost_active' | 'review' | 'system';
  title: string;
  body: string;
  link?: string;
}) {
  const res = await query(
    `INSERT INTO notifications (user_id, type, title, body, link)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [params.userId, params.type, params.title, params.body, params.link || '/']
  );
  const notif = res.rows[0];
  if (ioInstance && notif) {
    ioInstance.to(`user:${params.userId}`).emit('notification:new', notif);
  }
  // Enviar notificación Push nativa (Web, iPhone PWA y Android PWA) en segundo plano
  sendWebPushToUser(params.userId, {
    title: params.title,
    body: params.body,
    link: params.link || '/',
    type: params.type,
    tag: `ps-${params.type}-${Date.now()}`,
  }).catch(() => {});
  return notif;
}

export function emitNotificationSync(
  userId: string,
  payload: { readAll?: boolean; deletedId?: string; clearedAll?: boolean }
) {
  if (!ioInstance) return;
  ioInstance.to(`user:${userId}`).emit('notification:sync', payload);
}

// Sincronización en tiempo real entre Web, Android e iOS para el catálogo público
export function emitMarketplaceSync(payload: {
  action: 'created' | 'updated' | 'deleted' | 'status' | 'boosted';
  listingId?: string;
}) {
  if (!ioInstance) return;
  ioInstance.to('marketplace:public').emit('marketplace:updated', {
    ...payload,
    at: Date.now(),
  });
}

// Sincronización en tiempo real entre dispositivos del mismo usuario (perfil, balance, guardados, publicaciones)
export function emitUserSync(
  userId: string,
  payload: { scope: 'profile' | 'wallet' | 'saved' | 'listings' | 'boosts' }
) {
  if (!ioInstance) return;
  ioInstance.to(`user:${userId}`).emit('user:synced', {
    ...payload,
    at: Date.now(),
  });
}
