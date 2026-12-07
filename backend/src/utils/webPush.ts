import webpush from 'web-push';
import { query } from '../config/db';

// Asegurar tabla de suscripciones Web Push y columna de preferencias por categoría
query(`
  CREATE TABLE IF NOT EXISTS push_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    user_agent TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions(user_id);
  ALTER TABLE users
    ADD COLUMN IF NOT EXISTS notification_prefs JSONB NOT NULL DEFAULT '{"message":true,"offer":true,"review":true,"boost_active":true,"system":true}'::jsonb;
`).catch(() => {});

export interface NotificationPrefs {
  message: boolean;
  offer: boolean;
  review: boolean;
  boost_active: boolean;
  system: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  message: true,
  offer: true,
  review: true,
  boost_active: true,
  system: true,
};

export function normalizeNotificationPrefs(raw: any): NotificationPrefs {
  const obj = raw && typeof raw === 'object' ? raw : {};
  return {
    message: obj.message !== false,
    offer: obj.offer !== false,
    review: obj.review !== false,
    boost_active: obj.boost_active !== false,
    system: obj.system !== false,
  };
}

let vapidInitialized = false;

function ensureVapidConfigured(): boolean {
  const pub = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const priv = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:contacto@publicstore.com.mx').trim();

  if (!pub || !priv) return false;
  if (!vapidInitialized) {
    try {
      webpush.setVapidDetails(subject, pub, priv);
      vapidInitialized = true;
    } catch (err) {
      console.error('Error configurando claves VAPID:', err);
      return false;
    }
  }
  return true;
}

export function getVapidPublicKey(): string | null {
  if (!ensureVapidConfigured()) return null;
  return (process.env.VAPID_PUBLIC_KEY || '').trim() || null;
}

export async function savePushSubscription(params: {
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string;
}) {
  await query(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, updated_at)
     VALUES ($1, $2, $3, $4, $5, NOW())
     ON CONFLICT (endpoint) DO UPDATE SET
       user_id = EXCLUDED.user_id,
       p256dh = EXCLUDED.p256dh,
       auth = EXCLUDED.auth,
       user_agent = EXCLUDED.user_agent,
       updated_at = NOW()`,
    [
      params.userId,
      params.endpoint,
      params.p256dh,
      params.auth,
      String(params.userAgent || '').slice(0, 300),
    ]
  );
}

export async function removePushSubscription(userId: string, endpoint?: string) {
  if (endpoint) {
    await query('DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2', [
      userId,
      endpoint,
    ]);
  } else {
    await query('DELETE FROM push_subscriptions WHERE user_id = $1', [userId]);
  }
}

export async function sendWebPushToUser(
  userId: string,
  payload: {
    title: string;
    body: string;
    link?: string;
    type?: string;
    tag?: string;
    force?: boolean;
  }
): Promise<{ sent: number; failed: number }> {
  if (!ensureVapidConfigured()) {
    return { sent: 0, failed: 0 };
  }

  // Respetar los interruptores de notificación del usuario (salvo envío de prueba explícito)
  if (!payload.force && payload.type) {
    const prefRes = await query('SELECT notification_prefs FROM users WHERE id = $1', [userId]);
    const prefs = normalizeNotificationPrefs(prefRes.rows[0]?.notification_prefs);
    const key = payload.type as keyof NotificationPrefs;
    if (key in prefs && prefs[key] === false) {
      return { sent: 0, failed: 0 };
    }
  }

  const res = await query(
    'SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1',
    [userId]
  );
  if (!res.rowCount) {
    return { sent: 0, failed: 0 };
  }

  const message = JSON.stringify({
    title: payload.title || 'PublicStore',
    body: payload.body || '',
    link: payload.link || '/',
    type: payload.type || 'system',
    tag: payload.tag || `ps-${payload.type || 'notif'}`,
    icon: '/brand/store-icons/icon-192.png',
    badge: '/brand/store-icons/favicon-64.png',
  });

  let sent = 0;
  let failed = 0;

  await Promise.all(
    res.rows.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          message,
          { TTL: 86400 }
        );
        sent++;
      } catch (err: any) {
        failed++;
        const statusCode = Number(err?.statusCode || 0);
        // Limpiar automáticamente suscripciones caducadas o revocadas por Apple/Google
        if (statusCode === 404 || statusCode === 410) {
          await query('DELETE FROM push_subscriptions WHERE id = $1', [sub.id]).catch(() => {});
        }
      }
    })
  );

  return { sent, failed };
}
