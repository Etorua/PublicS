import { Router, Response } from 'express';
import { query } from '../config/db';
import { AuthRequest, requireAuth } from '../middleware/auth';
import { uploadChatImage } from '../config/upload';
import {
  emitNewMessage,
  emitOfferUpdate,
  emitMessageDeleted,
  createAndEmitNotification,
  emitUserSync,
} from '../sockets/chat.socket';
import { encryptChatText, decryptChatText } from '../utils/chatCrypto';

const router = Router();

// Asegurar soporte de eliminación, archivado y mensajes con ubicación en bases existentes
query(`
  ALTER TABLE conversations
    ADD COLUMN IF NOT EXISTS buyer_deleted BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS seller_deleted BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS buyer_archived BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS seller_archived BOOLEAN DEFAULT FALSE
`).catch(() => {});
query(`
  ALTER TABLE messages
    ADD COLUMN IF NOT EXISTS location_lat DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS location_lng DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS location_label TEXT,
    ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN DEFAULT FALSE
`).catch(() => {});
query(`ALTER TABLE messages DROP CONSTRAINT IF EXISTS messages_message_type_check`).catch(() => {});
query(`ALTER TABLE messages ADD CONSTRAINT messages_message_type_check CHECK (message_type IN ('text', 'image', 'offer', 'location', 'system'))`).catch(() => {});

// Listar conversaciones del usuario (comprando / vendiendo / todas)
router.get('/', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const role = String(req.query.role || 'all'); // all | buying | selling
    const userId = req.user!.id;

    let filter = `((c.buyer_id = $1 AND COALESCE(c.buyer_deleted, FALSE) = FALSE) OR (c.seller_id = $1 AND COALESCE(c.seller_deleted, FALSE) = FALSE))`;
    if (role === 'buying') filter = `(c.buyer_id = $1 AND COALESCE(c.buyer_deleted, FALSE) = FALSE)`;
    else if (role === 'selling') filter = `(c.seller_id = $1 AND COALESCE(c.seller_deleted, FALSE) = FALSE)`;

    const result = await query(
      `SELECT c.*,
              l.title AS listing_title,
              l.price AS listing_price,
              l.is_free AS listing_is_free,
              l.currency AS listing_currency,
              l.status AS listing_status,
              COALESCE(
                (SELECT url FROM listing_images li WHERE li.listing_id = l.id ORDER BY li.is_cover DESC, li.position ASC LIMIT 1),
                ''
              ) AS listing_image,
              buyer.name AS buyer_name,
              buyer.avatar_url AS buyer_avatar,
              COALESCE((SELECT ROUND(AVG(r.rating)::numeric, 1) FROM reviews r WHERE r.reviewee_id = buyer.id AND r.reviewee_role = 'buyer'), 5.0) AS buyer_rating,
              (SELECT COUNT(*)::int FROM reviews r WHERE r.reviewee_id = buyer.id AND r.reviewee_role = 'buyer') AS buyer_reviews_count,
              seller.name AS seller_name,
              seller.avatar_url AS seller_avatar,
              COALESCE((SELECT ROUND(AVG(r.rating)::numeric, 1) FROM reviews r WHERE COALESCE(r.reviewee_id, r.seller_id) = seller.id AND COALESCE(r.reviewee_role, 'seller') = 'seller'), 5.0) AS seller_rating,
              (SELECT COUNT(*)::int FROM reviews r WHERE COALESCE(r.reviewee_id, r.seller_id) = seller.id AND COALESCE(r.reviewee_role, 'seller') = 'seller') AS seller_reviews_count,
              (SELECT r.rating FROM reviews r
               WHERE r.listing_id = c.listing_id
                 AND r.reviewer_id = $1
                 AND COALESCE(r.reviewee_id, r.seller_id) = CASE WHEN c.buyer_id = $1 THEN c.seller_id ELSE c.buyer_id END
               LIMIT 1) AS my_review_rating,
              (SELECT r.comment FROM reviews r
               WHERE r.listing_id = c.listing_id
                 AND r.reviewer_id = $1
                 AND COALESCE(r.reviewee_id, r.seller_id) = CASE WHEN c.buyer_id = $1 THEN c.seller_id ELSE c.buyer_id END
               LIMIT 1) AS my_review_comment,
              CASE WHEN c.buyer_id = $1 THEN COALESCE(c.buyer_archived, FALSE) ELSE COALESCE(c.seller_archived, FALSE) END AS is_archived,
              (SELECT COUNT(*)::int FROM messages m
               WHERE m.conversation_id = c.id AND m.sender_id != $1 AND m.is_read = FALSE) AS unread_count
       FROM conversations c
       JOIN listings l ON l.id = c.listing_id
       JOIN users buyer ON buyer.id = c.buyer_id
       JOIN users seller ON seller.id = c.seller_id
       WHERE ${filter}
       ORDER BY c.last_message_at DESC`,
      [userId]
    );

    const conversations = result.rows.map((row) => ({
      ...row,
      last_message_preview: decryptChatText(row.last_message_preview),
    }));
    const totalUnread = conversations.reduce((acc, row) => acc + (row.unread_count || 0), 0);
    res.json({ conversations, unread_total: totalUnread });
  } catch (err) {
    console.error('Error en GET /conversations:', err);
    res.status(500).json({ error: 'Error al cargar la bandeja de entrada.' });
  }
});

// Iniciar o abrir una conversación sobre una publicación (y enviar primer mensaje opcional)
router.post('/', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { listing_id, initial_message, offer_amount } = req.body;
    if (!listing_id) {
      res.status(400).json({ error: 'listing_id es requerido.' });
      return;
    }

    const listingRes = await query('SELECT id, seller_id, title, price FROM listings WHERE id = $1', [listing_id]);
    if (!listingRes.rowCount) {
      res.status(404).json({ error: 'Publicación no encontrada.' });
      return;
    }

    const listing = listingRes.rows[0];
    if (listing.seller_id === req.user!.id) {
      res.status(400).json({ error: 'No puedes iniciar un chat contigo mismo en tu propia publicación.' });
      return;
    }

    let convRes = await query(
      `SELECT * FROM conversations WHERE listing_id = $1 AND buyer_id = $2`,
      [listing_id, req.user!.id]
    );

    let isNew = false;
    if (!convRes.rowCount) {
      isNew = true;
      convRes = await query(
        `INSERT INTO conversations (listing_id, buyer_id, seller_id, last_message_preview, last_message_at)
         VALUES ($1, $2, $3, $4, NOW()) RETURNING *`,
        [
          listing_id,
          req.user!.id,
          listing.seller_id,
          encryptChatText(initial_message || 'Inició una conversación'),
        ]
      );

      // Registrar evento 'message_start' para estadísticas del vendedor
      const cmp = await query(
        `SELECT id FROM boost_campaigns WHERE listing_id = $1 AND status = 'active' AND ends_at > NOW() LIMIT 1`,
        [listing_id]
      );
      await query(
        `INSERT INTO listing_events (listing_id, viewer_id, session_hash, event_type, source, campaign_id)
         VALUES ($1, $2, $3, 'message_start', $4, $5)`,
        [listing_id, req.user!.id, req.user!.id, cmp.rowCount ? 'boosted' : 'organic', cmp.rows[0]?.id || null]
      );
    }

    const conversation = convRes.rows[0];
    let createdMessage = null;

    if (initial_message || offer_amount) {
      const isOffer = offer_amount !== undefined && Number(offer_amount) > 0;
      const msgText =
        String(initial_message || '').trim() ||
        (isOffer ? `Hice una oferta de $${Number(offer_amount).toLocaleString('es-MX')}` : 'Hola, ¿sigue disponible?');

      // Guardar mensaje cifrado con AES-256-GCM en PostgreSQL
      const encryptedContent = encryptChatText(msgText);

      const msgRes = await query(
        `INSERT INTO messages (conversation_id, sender_id, message_type, content, offer_amount, offer_status)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [
          conversation.id,
          req.user!.id,
          isOffer ? 'offer' : 'text',
          encryptedContent,
          isOffer ? Number(offer_amount) : null,
          isOffer ? 'pending' : null,
        ]
      );
      createdMessage = { ...msgRes.rows[0], content: msgText };

      await query(
        `UPDATE conversations SET last_message_preview = $1, last_message_at = NOW() WHERE id = $2`,
        [encryptChatText(msgText.slice(0, 140)), conversation.id]
      );

      await createAndEmitNotification({
        userId: listing.seller_id,
        type: isOffer ? 'offer' : 'message',
        title: isOffer ? 'Nueva oferta recibida' : `Nuevo mensaje sobre ${listing.title}`,
        body: `${req.user!.name} te envió un mensaje cifrado.`,
        link: '/inbox',
      });

      emitNewMessage(conversation.id, listing.seller_id, req.user!.id, {
        ...createdMessage,
        sender_name: req.user!.name,
      });
    }

    res.status(isNew ? 201 : 200).json({
      conversation: {
        ...conversation,
        last_message_preview: decryptChatText(conversation.last_message_preview),
      },
      message: createdMessage,
    });
  } catch (err) {
    console.error('Error en POST /conversations:', err);
    res.status(500).json({ error: 'No se pudo iniciar la conversación.' });
  }
});

// Obtener mensajes de una conversación y marcarlos como leídos
router.get('/:id/messages', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const convRes = await query('SELECT * FROM conversations WHERE id = $1', [id]);
    if (!convRes.rowCount) {
      res.status(404).json({ error: 'Conversación no encontrada.' });
      return;
    }

    const conv = convRes.rows[0];
    if (conv.buyer_id !== req.user!.id && conv.seller_id !== req.user!.id) {
      res.status(403).json({ error: 'No autorizado.' });
      return;
    }

    await query(
      `UPDATE messages SET is_read = TRUE WHERE conversation_id = $1 AND sender_id != $2 AND is_read = FALSE`,
      [id, req.user!.id]
    );

    const messagesRes = await query(
      `SELECT m.*, u.name AS sender_name, u.avatar_url AS sender_avatar
       FROM messages m
       JOIN users u ON u.id = m.sender_id
       WHERE m.conversation_id = $1
       ORDER BY m.created_at ASC`,
      [id]
    );

    const decryptedMessages = messagesRes.rows.map((m) => ({
      ...m,
      content: decryptChatText(m.content),
    }));

    res.json({ messages: decryptedMessages, encrypted: true });
  } catch (err) {
    console.error('Error en GET /conversations/:id/messages:', err);
    res.status(500).json({ error: 'Error al cargar los mensajes.' });
  }
});

// Enviar mensaje (texto, imagen u oferta) vía REST + emisión en tiempo real por Socket.IO
router.post(
  '/:id/messages',
  requireAuth,
  uploadChatImage.single('image'),
  async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;
      const convRes = await query('SELECT * FROM conversations WHERE id = $1', [id]);
      if (!convRes.rowCount) {
        res.status(404).json({ error: 'Conversación no encontrada.' });
        return;
      }

      const conv = convRes.rows[0];
      if (conv.buyer_id !== req.user!.id && conv.seller_id !== req.user!.id) {
        res.status(403).json({ error: 'No autorizado.' });
        return;
      }

      const { content = '', offer_amount, location_lat, location_lng, location_label } = req.body;
      const imageUrl = req.file ? `/uploads/chat/${req.file.filename}` : null;
      const isOffer = offer_amount !== undefined && Number(offer_amount) > 0;
      const isLocation =
        location_lat !== undefined &&
        location_lng !== undefined &&
        Number.isFinite(Number(location_lat)) &&
        Number.isFinite(Number(location_lng));

      const messageType = imageUrl
        ? 'image'
        : isLocation
          ? 'location'
          : isOffer
            ? 'offer'
            : 'text';
      const trimmedContent = String(content).trim();
      const locLabel = String(location_label || '').trim() || 'Punto de entrega compartido';

      if (!trimmedContent && !imageUrl && !isOffer && !isLocation) {
        res.status(400).json({ error: 'El mensaje no puede estar vacío.' });
        return;
      }

      const finalText =
        trimmedContent ||
        (imageUrl
          ? '📷 Envió una foto'
          : isLocation
            ? `📍 ${locLabel}`
            : `Oferta de $${Number(offer_amount).toLocaleString('es-MX')}`);

      const encryptedText = encryptChatText(finalText);

      const msgRes = await query(
        `INSERT INTO messages (
           conversation_id, sender_id, message_type, content, image_url,
           offer_amount, offer_status, location_lat, location_lng, location_label
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *`,
        [
          id,
          req.user!.id,
          messageType,
          encryptedText,
          imageUrl,
          isOffer ? Number(offer_amount) : null,
          isOffer ? 'pending' : null,
          isLocation ? Number(location_lat) : null,
          isLocation ? Number(location_lng) : null,
          isLocation ? locLabel : null,
        ]
      );

      const recipientId = conv.buyer_id === req.user!.id ? conv.seller_id : conv.buyer_id;

      await query(
        `UPDATE conversations
         SET last_message_preview = $1,
             last_message_at = NOW(),
             buyer_deleted = FALSE,
             seller_deleted = FALSE
         WHERE id = $2`,
        [encryptChatText(finalText.slice(0, 140)), id]
      );

      await createAndEmitNotification({
        userId: recipientId,
        type: isOffer ? 'offer' : 'message',
        title: isOffer ? 'Oferta recibida en Storeplace' : `Mensaje cifrado de ${req.user!.name}`,
        body: isOffer
          ? 'Recibiste una nueva oferta en tu chat cifrado.'
          : 'Abre tu bandeja de entrada para leer el mensaje.',
        link: '/inbox',
      });

      const userRow = await query('SELECT name, avatar_url FROM users WHERE id = $1', [req.user!.id]);
      const fullMessage = {
        ...msgRes.rows[0],
        content: finalText,
        sender_name: userRow.rows[0]?.name || req.user!.name,
        sender_avatar: userRow.rows[0]?.avatar_url || null,
      };

      emitNewMessage(String(id), recipientId, req.user!.id, fullMessage);
      res.status(201).json({ message: fullMessage });
    } catch (err) {
      console.error('Error en POST /conversations/:id/messages:', err);
      res.status(500).json({ error: 'Error al enviar el mensaje.' });
    }
  }
);

// Aceptar o rechazar una oferta de precio dentro del chat
router.patch('/messages/:messageId/offer', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { messageId } = req.params;
    const { action } = req.body; // 'accepted' | 'declined'
    if (!['accepted', 'declined'].includes(action)) {
      res.status(400).json({ error: 'Acción inválida.' });
      return;
    }

    const msgRes = await query(
      `SELECT m.*, c.seller_id, c.buyer_id
       FROM messages m
       JOIN conversations c ON c.id = m.conversation_id
       WHERE m.id = $1 AND m.message_type = 'offer'`,
      [messageId]
    );

    if (!msgRes.rowCount) {
      res.status(404).json({ error: 'Oferta no encontrada.' });
      return;
    }

    const msg = msgRes.rows[0];
    if (req.user!.id !== msg.buyer_id && req.user!.id !== msg.seller_id) {
      res.status(403).json({ error: 'No tienes permiso para responder a esta oferta.' });
      return;
    }
    if (msg.sender_id === req.user!.id) {
      res.status(403).json({ error: 'Solo la contraparte puede responder a la oferta.' });
      return;
    }

    const updated = await query(
      `UPDATE messages SET offer_status = $1 WHERE id = $2 RETURNING *`,
      [action, messageId]
    );

    const statusText =
      action === 'accepted'
        ? `✅ Oferta de $${Number(msg.offer_amount).toLocaleString('es-MX')} aceptada`
        : `❌ Oferta de $${Number(msg.offer_amount).toLocaleString('es-MX')} rechazada`;

    await query(
      `UPDATE conversations SET last_message_preview = $1, last_message_at = NOW() WHERE id = $2`,
      [encryptChatText(statusText), msg.conversation_id]
    );

    const decryptedUpdated = {
      ...updated.rows[0],
      content: decryptChatText(updated.rows[0].content),
    };
    emitOfferUpdate(msg.conversation_id, msg.buyer_id, msg.seller_id, decryptedUpdated);

    const offerTargetUserId = msg.sender_id === req.user!.id
      ? (msg.buyer_id === req.user!.id ? msg.seller_id : msg.buyer_id)
      : msg.sender_id;
    await createAndEmitNotification({
      userId: offerTargetUserId,
      type: 'offer',
      title: action === 'accepted' ? '¡Tu oferta fue aceptada!' : 'Oferta rechazada',
      body: `${req.user!.name} ${action === 'accepted' ? 'aceptó' : 'rechazó'} tu oferta de $${Number(msg.offer_amount).toLocaleString('es-MX')} MXN.`,
      link: `/inbox?conv=${msg.conversation_id}`,
    }).catch(() => {});

    res.json({ message: decryptedUpdated });
  } catch (err) {
    console.error('Error en PATCH /messages/:id/offer:', err);
    res.status(500).json({ error: 'Error al responder a la oferta.' });
  }
});

// Archivar o desarchivar una conversación para el usuario actual
router.patch('/:id/archive', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const archived = Boolean(req.body.archived);
    const convRes = await query('SELECT buyer_id, seller_id FROM conversations WHERE id = $1', [id]);
    if (!convRes.rowCount) {
      res.status(404).json({ error: 'Conversación no encontrada.' });
      return;
    }

    const conv = convRes.rows[0];
    if (conv.buyer_id === req.user!.id) {
      await query('UPDATE conversations SET buyer_archived = $1 WHERE id = $2', [archived, id]);
    } else if (conv.seller_id === req.user!.id) {
      await query('UPDATE conversations SET seller_archived = $1 WHERE id = $2', [archived, id]);
    } else {
      res.status(403).json({ error: 'No autorizado.' });
      return;
    }

    res.json({ ok: true, is_archived: archived });
  } catch (err) {
    console.error('Error en PATCH /conversations/:id/archive:', err);
    res.status(500).json({ error: 'No se pudo archivar el chat.' });
  }
});

// Eliminar una conversación de la bandeja del usuario actual
router.delete('/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const convRes = await query('SELECT buyer_id, seller_id FROM conversations WHERE id = $1', [id]);
    if (!convRes.rowCount) {
      res.status(404).json({ error: 'Conversación no encontrada.' });
      return;
    }

    const conv = convRes.rows[0];
    if (conv.buyer_id === req.user!.id) {
      await query('UPDATE conversations SET buyer_deleted = TRUE WHERE id = $1', [id]);
    } else if (conv.seller_id === req.user!.id) {
      await query('UPDATE conversations SET seller_deleted = TRUE WHERE id = $1', [id]);
    } else {
      res.status(403).json({ error: 'No autorizado.' });
      return;
    }

    res.json({ ok: true });
  } catch (err) {
    console.error('Error en DELETE /conversations/:id:', err);
    res.status(500).json({ error: 'No se pudo eliminar el chat.' });
  }
});

// Eliminar un mensaje propio dentro del chat
router.delete('/messages/:messageId', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { messageId } = req.params;
    const msgRes = await query('SELECT id, conversation_id, sender_id FROM messages WHERE id = $1', [messageId]);
    if (!msgRes.rowCount) {
      res.status(404).json({ error: 'Mensaje no encontrado.' });
      return;
    }
    const msg = msgRes.rows[0];
    if (msg.sender_id !== req.user!.id) {
      res.status(403).json({ error: 'Solo puedes eliminar tus propios mensajes.' });
      return;
    }

    await query(
      `UPDATE messages
       SET is_deleted = TRUE,
           message_type = 'text',
           content = $1,
           image_url = NULL,
           location_lat = NULL,
           location_lng = NULL,
           location_label = NULL
       WHERE id = $2`,
      [encryptChatText('🚫 Mensaje eliminado'), messageId]
    );

    emitMessageDeleted(msg.conversation_id, msg.id);
    res.json({ ok: true });
  } catch (err) {
    console.error('Error en DELETE /messages/:messageId:', err);
    res.status(500).json({ error: 'No se pudo eliminar el mensaje.' });
  }
});

// Calificación mutua dentro de una conversación (Comprador califica al Vendedor, o Vendedor califica al Comprador)
router.post('/:id/review', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const rating = Number(req.body?.rating);
    const comment = String(req.body?.comment || '').trim().slice(0, 400);

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      res.status(400).json({ error: 'La calificación debe estar entre 1 y 5 estrellas.' });
      return;
    }

    const convRes = await query(
      `SELECT c.id, c.listing_id, c.buyer_id, c.seller_id, l.title AS listing_title
       FROM conversations c
       JOIN listings l ON l.id = c.listing_id
       WHERE c.id = $1`,
      [id]
    );
    if (!convRes.rowCount) {
      res.status(404).json({ error: 'Conversación no encontrada.' });
      return;
    }

    const conv = convRes.rows[0];
    const isCallerSeller = conv.seller_id === req.user!.id;
    const isCallerBuyer = conv.buyer_id === req.user!.id;

    if (!isCallerSeller && !isCallerBuyer) {
      res.status(403).json({ error: 'No autorizado para calificar en esta conversación.' });
      return;
    }

    const revieweeId = isCallerSeller ? conv.buyer_id : conv.seller_id;
    const revieweeRole: 'buyer' | 'seller' = isCallerSeller ? 'buyer' : 'seller';
    const sellerCol = revieweeRole === 'seller' ? conv.seller_id : null;

    if (revieweeId === req.user!.id) {
      res.status(400).json({ error: 'No puedes calificarte a ti mismo.' });
      return;
    }

    const inserted = await query(
      `INSERT INTO reviews (listing_id, conversation_id, reviewer_id, seller_id, reviewee_id, reviewee_role, rating, comment)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (listing_id, reviewer_id, reviewee_id)
       DO UPDATE SET rating = EXCLUDED.rating, comment = EXCLUDED.comment, conversation_id = EXCLUDED.conversation_id, created_at = NOW()
       RETURNING *`,
      [conv.listing_id, conv.id, req.user!.id, sellerCol, revieweeId, revieweeRole, rating, comment]
    );

    const statsRes = await query(
      `SELECT
         COALESCE(ROUND(AVG(rating)::numeric, 1), 5.0) AS avg_rating,
         COUNT(*)::int AS reviews_count
       FROM reviews
       WHERE COALESCE(reviewee_id, seller_id) = $1
         AND COALESCE(reviewee_role, 'seller') = $2`,
      [revieweeId, revieweeRole]
    );

    const roleLabel = revieweeRole === 'buyer' ? 'comprador' : 'vendedor';
    await createAndEmitNotification({
      userId: revieweeId,
      type: 'review',
      title: `Nueva calificación como ${roleLabel}`,
      body: `${req.user!.name} te calificó con ${rating}★ en "${conv.listing_title}"`,
      link: `/inbox?conv=${conv.id}`,
    }).catch(() => {});

    emitUserSync(revieweeId, { scope: 'profile' });
    emitUserSync(req.user!.id, { scope: 'profile' });

    res.status(201).json({
      review: inserted.rows[0],
      reviewee_role: revieweeRole,
      new_rating: Number(statsRes.rows[0]?.avg_rating || 5.0),
      new_reviews_count: Number(statsRes.rows[0]?.reviews_count || 1),
    });
  } catch (err) {
    console.error('Error en POST /conversations/:id/review:', err);
    res.status(500).json({ error: 'No se pudo guardar la calificación.' });
  }
});

export default router;
