import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { z } from 'zod';
import { query } from '../config/db';
import { AuthRequest, requireAuth, signToken, SUPER_ADMIN_EMAIL } from '../middleware/auth';
import { uploadAvatar } from '../config/upload';
import { emitNotificationSync, createAndEmitNotification, emitUserSync } from '../sockets/chat.socket';
import { authRateLimiter, logSecurityAudit } from '../middleware/security';
import { sendPasswordResetEmail } from '../utils/mailer';
import {
  getVapidPublicKey,
  savePushSubscription,
  removePushSubscription,
  sendWebPushToUser,
  normalizeNotificationPrefs,
} from '../utils/webPush';

const router = Router();

// Generar siempre 2 letras iniciales limpias a partir del nombre del usuario
export function extractTwoLetterInitials(fullName: string): string {
  const cleaned = String(fullName || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!cleaned) return 'PS';
  const parts = cleaned.split(' ').filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function buildInitialsAvatarUrl(fullName: string, prevAvatarUrl?: string | null): string {
  const initials = extractTwoLetterInitials(fullName);
  let bg = '0D9488';
  if (prevAvatarUrl && prevAvatarUrl.includes('ui-avatars.com')) {
    const bgMatch = prevAvatarUrl.match(/[?&]background=([0-9a-fA-F]{3,6})/);
    if (bgMatch?.[1]) bg = bgMatch[1];
  }
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(initials)}&length=2&background=${bg}&color=fff&bold=true&size=256`;
}

// Asegurar columnas de calificación mutua (vendedor y comprador) en reviews
query(`
  ALTER TABLE reviews
    ADD COLUMN IF NOT EXISTS reviewee_id UUID REFERENCES users(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS reviewee_role VARCHAR(16) NOT NULL DEFAULT 'seller',
    ADD COLUMN IF NOT EXISTS conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL;
  ALTER TABLE reviews ALTER COLUMN seller_id DROP NOT NULL;
  UPDATE reviews SET reviewee_id = seller_id WHERE reviewee_id IS NULL AND seller_id IS NOT NULL;
  ALTER TABLE reviews DROP CONSTRAINT IF EXISTS reviews_listing_id_reviewer_id_key;
  CREATE UNIQUE INDEX IF NOT EXISTS idx_reviews_unique_pair ON reviews (listing_id, reviewer_id, reviewee_id);
`).catch(() => {});

// Asegurar columnas auth_provider, is_guest, phone, address, payment_methods y password_reset_tokens en bases ya creadas
query(`
  ALTER TABLE users
    ADD COLUMN IF NOT EXISTS auth_provider VARCHAR(30) DEFAULT 'local',
    ADD COLUMN IF NOT EXISTS is_guest BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS phone VARCHAR(30) DEFAULT '',
    ADD COLUMN IF NOT EXISTS address TEXT DEFAULT ''
`).catch(() => {});
query(`
  CREATE TABLE IF NOT EXISTS payment_methods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    brand VARCHAR(30) NOT NULL DEFAULT 'Visa',
    holder_name VARCHAR(120) NOT NULL,
    last4 VARCHAR(4) NOT NULL,
    exp_month VARCHAR(2) NOT NULL,
    exp_year VARCHAR(4) NOT NULL,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
  )
`).catch(() => {});
query(`
  CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash VARCHAR(128) NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ DEFAULT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )
`).catch(() => {});

const registerSchema = z.object({
  name: z.string().min(2, 'El nombre debe tener al menos 2 caracteres').max(120),
  email: z.string().email('Correo electrónico inválido'),
  password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres'),
  city: z.string().optional().default('Ciudad de México'),
  lat: z.number().optional().default(19.4326),
  lng: z.number().optional().default(-99.1332),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.post('/register', authRateLimiter, async (req, res: Response) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos' });
      return;
    }

    const { name, email, password, city, lat, lng } = parsed.data;
    const normalizedEmail = email.toLowerCase().trim();

    if (normalizedEmail === SUPER_ADMIN_EMAIL) {
      res.status(409).json({ error: 'Este correo ya está registrado.' });
      return;
    }

    const exists = await query('SELECT id FROM users WHERE LOWER(email) = $1', [normalizedEmail]);
    if (exists.rowCount && exists.rowCount > 0) {
      res.status(409).json({ error: 'Este correo ya está registrado.' });
      return;
    }

    const hash = await bcrypt.hash(password, 12);
    const defaultAvatar = buildInitialsAvatarUrl(name);

    const inserted = await query(
      `INSERT INTO users (name, email, password_hash, avatar_url, city, lat, lng, wallet_balance, role)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 0.00, 'user')
       RETURNING id, name, email, avatar_url, phone, address, city, lat, lng, bio, response_rate, avg_response_minutes, wallet_balance, is_verified, auth_provider, role, created_at`,
      [name.trim(), normalizedEmail, hash, defaultAvatar, city, lat, lng]
    );

    const user = inserted.rows[0];
    await query(
      `INSERT INTO notifications (user_id, type, title, body, link)
       VALUES ($1, 'system', '¡Bienvenido a PublicStore!', 'Tu cuenta y chat cifrado ya están activos para comprar, vender y publicar servicios.', '/inbox')`,
      [user.id]
    ).catch(() => {});

    await logSecurityAudit({ req, userId: user.id, eventType: 'user_registered' });
    const token = signToken({ id: user.id, email: user.email, name: user.name, role: 'user' });
    res.status(201).json({ token, user });
  } catch (err) {
    console.error('Error en /register:', err);
    res.status(500).json({ error: 'Error al crear la cuenta.' });
  }
});

// Inicio de sesión / registro con Google (Gmail), Facebook o Microsoft (Outlook)
const socialSchema = z.object({
  provider: z.enum(['google', 'facebook', 'microsoft']),
  email: z.string().email('Ingresa un correo válido'),
  name: z.string().min(2, 'Ingresa tu nombre').max(120),
  city: z.string().optional().default('Ciudad de México'),
  lat: z.number().optional().default(19.4326),
  lng: z.number().optional().default(-99.1332),
});

router.post('/social', authRateLimiter, async (req, res: Response) => {
  try {
    // En producción se prohíbe el acceso social simulado sin token OAuth verificado
    if (process.env.NODE_ENV === 'production') {
      res.status(403).json({
        error: 'En producción el inicio de sesión social requiere verificación OAuth 2.0 oficial.',
      });
      return;
    }

    const parsed = socialSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos.' });
      return;
    }

    const { provider, email, name, city, lat, lng } = parsed.data;
    const normalizedEmail = email.toLowerCase().trim();

    if (normalizedEmail === SUPER_ADMIN_EMAIL) {
      await logSecurityAudit({
        req,
        eventType: 'social_login_blocked_super_admin',
        severity: 'critical',
        details: { provider, attemptedEmail: normalizedEmail },
      });
      res.status(403).json({
        error: 'Esta cuenta requiere inicio de sesión con correo y contraseña.',
      });
      return;
    }

    const existing = await query(
      `SELECT id, name, email, avatar_url, phone, address, city, lat, lng, bio, response_rate, avg_response_minutes, wallet_balance, is_verified, auth_provider, role, is_suspended, created_at
       FROM users WHERE LOWER(email) = $1`,
      [normalizedEmail]
    );

    if (existing.rowCount && existing.rowCount > 0) {
      const user = existing.rows[0];
      if (user.role === 'super_admin') {
        res.status(403).json({ error: 'Esta cuenta requiere inicio de sesión con correo y contraseña.' });
        return;
      }
      if (user.is_suspended) {
        res.status(403).json({ error: 'Tu cuenta ha sido suspendida por incumplir las políticas de PublicStore.' });
        return;
      }
      await query('UPDATE users SET last_seen_at = NOW() WHERE id = $1', [user.id]);
      const token = signToken({ id: user.id, email: user.email, name: user.name, role: 'user' });
      res.json({ token, user, is_new: false });
      return;
    }

    const randomPass = await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 10);
    const colorByProvider: Record<string, string> = {
      google: 'EA4335',
      facebook: '1877F2',
      microsoft: '0078D4',
    };
    const avatarUrl = `https://ui-avatars.com/api/?name=${encodeURIComponent(name.trim())}&background=${colorByProvider[provider] || '0D9488'}&color=fff&size=200`;

    const inserted = await query(
      `INSERT INTO users (name, email, password_hash, auth_provider, avatar_url, city, lat, lng, wallet_balance, is_verified, role)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0.00, TRUE, 'user')
       RETURNING id, name, email, avatar_url, phone, address, city, lat, lng, bio, response_rate, avg_response_minutes, wallet_balance, is_verified, auth_provider, role, created_at`,
      [name.trim(), normalizedEmail, randomPass, provider, avatarUrl, city, lat, lng]
    );

    const user = inserted.rows[0];
    const providerLabel =
      provider === 'google' ? 'Google' : provider === 'facebook' ? 'Facebook' : 'Microsoft';

    await query(
      `INSERT INTO notifications (user_id, type, title, body, link)
       VALUES ($1, 'system', $2, 'Tu cuenta y bandeja de entrada cifrada ya están listas en PublicStore.', '/inbox')`,
      [user.id, `Cuenta conectada con ${providerLabel}`]
    ).catch(() => {});

    const token = signToken({ id: user.id, email: user.email, name: user.name });
    res.status(201).json({ token, user, is_new: true });
  } catch (err) {
    console.error('Error en /social:', err);
    res.status(500).json({ error: 'No se pudo iniciar sesión con el proveedor externo.' });
  }
});

// Sesión rápida de Comprador Invitado (chatear sin necesidad de registrarse)
router.post('/guest', async (req, res: Response) => {
  try {
    const rawName = String(req.body.name || '').trim();
    const displayName = rawName.length >= 2 ? rawName.slice(0, 80) : 'Comprador interesado';
    const city = String(req.body.city || 'Hermosillo').trim() || 'Hermosillo';
    const lat = Number(req.body.lat) || 29.0729;
    const lng = Number(req.body.lng) || -110.9559;

    const guestTag = crypto.randomBytes(6).toString('hex');
    const guestEmail = `guest_${guestTag}@guest.publicstore.local`;
    const randomPass = await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 8);
    const avatarUrl = `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=475569&color=fff&size=200`;

    const inserted = await query(
      `INSERT INTO users (name, email, password_hash, auth_provider, is_guest, avatar_url, city, lat, lng, wallet_balance)
       VALUES ($1, $2, $3, 'guest', TRUE, $4, $5, $6, $7, 0.00)
       RETURNING id, name, email, avatar_url, phone, address, city, lat, lng, bio, response_rate, avg_response_minutes, wallet_balance, is_verified, is_guest, auth_provider, created_at`,
      [displayName, guestEmail, randomPass, avatarUrl, city, lat, lng]
    );

    const user = inserted.rows[0];
    const token = signToken({ id: user.id, email: user.email, name: user.name });
    res.status(201).json({ token, user });
  } catch (err) {
    console.error('Error en /guest:', err);
    res.status(500).json({ error: 'No se pudo iniciar el chat como invitado.' });
  }
});

router.post('/login', authRateLimiter, async (req, res: Response) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Correo o contraseña inválidos.' });
      return;
    }

    const { email, password } = parsed.data;
    const result = await query(
      `SELECT id, name, email, password_hash, avatar_url, phone, address, city, lat, lng, bio, response_rate, avg_response_minutes, wallet_balance, is_verified, auth_provider, role, is_suspended, created_at
       FROM users WHERE LOWER(email) = $1`,
      [email.toLowerCase().trim()]
    );

    if (!result.rowCount) {
      await logSecurityAudit({ req, eventType: 'login_failed', severity: 'warning', details: { email } });
      res.status(401).json({ error: 'Credenciales incorrectas.' });
      return;
    }

    const row = result.rows[0];
    if (row.is_suspended) {
      await logSecurityAudit({ req, userId: row.id, eventType: 'login_blocked_suspended', severity: 'warning' });
      res.status(403).json({ error: 'Tu cuenta ha sido suspendida por incumplir las políticas de PublicStore.' });
      return;
    }

    const valid = await bcrypt.compare(password, row.password_hash);
    if (!valid) {
      await logSecurityAudit({ req, userId: row.id, eventType: 'login_wrong_password', severity: 'warning' });
      res.status(401).json({ error: 'Credenciales incorrectas.' });
      return;
    }

    await query('UPDATE users SET last_seen_at = NOW() WHERE id = $1', [row.id]);
    await logSecurityAudit({ req, userId: row.id, eventType: 'login_success' });

    const { password_hash: _, ...user } = row;
    const token = signToken({ id: user.id, email: user.email, name: user.name, role: user.role || 'user' });
    res.json({ token, user });
  } catch (err) {
    console.error('Error en /login:', err);
    res.status(500).json({ error: 'Error al iniciar sesión.' });
  }
});

// ============================================================================
// Recuperación de contraseña ("¿Olvidaste tu contraseña?") — Código 6 dígitos
// ============================================================================
function hashResetCode(code: string): string {
  return crypto.createHash('sha256').update(code.trim()).digest('hex');
}

router.post('/forgot-password', authRateLimiter, async (req, res: Response) => {
  try {
    const email = String(req.body?.email || '').toLowerCase().trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
      return;
    }

    const userRes = await query(
      `SELECT id, name, email, is_suspended, is_guest FROM users WHERE LOWER(email) = $1`,
      [email]
    );

    const genericMsg =
      'Si el correo está registrado en PublicStore, enviamos un código de verificación de 6 dígitos (válido por 15 minutos).';

    if (!userRes.rowCount || userRes.rows[0].is_guest || userRes.rows[0].is_suspended) {
      await logSecurityAudit({
        req,
        eventType: 'password_reset_unknown_email',
        details: { email },
      });
      res.json({ ok: true, message: genericMsg, mail_provider: 'protected' });
      return;
    }

    const user = userRes.rows[0];
    const code = String(crypto.randomInt(100000, 999999));
    const codeHash = hashResetCode(code);

    // Invalidar códigos previos sin usar del mismo usuario
    await query(
      `UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL`,
      [user.id]
    );

    await query(
      `INSERT INTO password_reset_tokens (user_id, code_hash, expires_at)
       VALUES ($1, $2, NOW() + INTERVAL '15 minutes')`,
      [user.id, codeHash]
    );

    const mailResult = await sendPasswordResetEmail({
      to: user.email,
      userName: user.name,
      code,
    });

    await logSecurityAudit({
      req,
      userId: user.id,
      eventType: 'password_reset_requested',
      details: { provider: mailResult.provider },
    });

    res.json({
      ok: true,
      message: genericMsg,
      mail_provider: mailResult.provider,
      ...(mailResult.devCode ? { dev_code: mailResult.devCode } : {}),
    });
  } catch (err) {
    console.error('Error en /forgot-password:', err);
    res.status(500).json({ error: 'No se pudo procesar la recuperación de contraseña.' });
  }
});

router.post('/reset-password', authRateLimiter, async (req, res: Response) => {
  try {
    const email = String(req.body?.email || '').toLowerCase().trim();
    const code = String(req.body?.code || '').replace(/\D/g, '');
    const newPassword = String(req.body?.new_password || '');

    if (!email || code.length !== 6) {
      res.status(400).json({ error: 'Ingresa tu correo y el código de 6 dígitos.' });
      return;
    }
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'La nueva contraseña debe tener al menos 8 caracteres.' });
      return;
    }

    const userRes = await query(`SELECT id, name, email, is_suspended FROM users WHERE LOWER(email) = $1`, [email]);
    if (!userRes.rowCount || userRes.rows[0].is_suspended) {
      res.status(400).json({ error: 'Código inválido o expirado.' });
      return;
    }

    const user = userRes.rows[0];
    const tokenRes = await query(
      `SELECT * FROM password_reset_tokens
       WHERE user_id = $1 AND used_at IS NULL AND expires_at > NOW()
       ORDER BY created_at DESC LIMIT 1`,
      [user.id]
    );

    if (!tokenRes.rowCount) {
      res.status(400).json({ error: 'El código expiró o ya fue utilizado. Solicita uno nuevo.' });
      return;
    }

    const tokenRow = tokenRes.rows[0];
    if (Number(tokenRow.attempts || 0) >= 5) {
      await query('UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1', [tokenRow.id]);
      res.status(429).json({ error: 'Demasiados intentos incorrectos. Solicita un nuevo código.' });
      return;
    }

    const expectedBuf = Buffer.from(tokenRow.code_hash, 'hex');
    const providedBuf = Buffer.from(hashResetCode(code), 'hex');
    const matches =
      expectedBuf.length === providedBuf.length && crypto.timingSafeEqual(expectedBuf, providedBuf);

    if (!matches) {
      await query('UPDATE password_reset_tokens SET attempts = attempts + 1 WHERE id = $1', [tokenRow.id]);
      await logSecurityAudit({
        req,
        userId: user.id,
        eventType: 'password_reset_wrong_code',
        severity: 'warning',
      });
      res.status(400).json({ error: 'Código incorrecto. Verifica los 6 dígitos enviados a tu correo.' });
      return;
    }

    const newHash = await bcrypt.hash(newPassword, 12);
    await query('UPDATE users SET password_hash = $1 WHERE id = $2', [newHash, user.id]);
    await query('UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1', [tokenRow.id]);

    await logSecurityAudit({
      req,
      userId: user.id,
      eventType: 'password_reset_completed',
      severity: 'info',
    });

    await createAndEmitNotification({
      userId: user.id,
      type: 'system',
      title: 'Contraseña actualizada',
      body: 'Tu contraseña se restableció correctamente. Si no fuiste tú, contáctanos de inmediato.',
      link: '/',
    }).catch(() => {});

    res.json({ ok: true, message: '¡Contraseña actualizada! Ya puedes iniciar sesión con tu nueva clave.' });
  } catch (err) {
    console.error('Error en /reset-password:', err);
    res.status(500).json({ error: 'No se pudo restablecer la contraseña.' });
  }
});

// ============================================================================
// OAuth 2.0 real (Google / Microsoft / Facebook) con verificación del proveedor
// ============================================================================
router.get('/oauth-config', (_req, res: Response) => {
  res.json({
    google: {
      enabled: Boolean(process.env.GOOGLE_CLIENT_ID),
      client_id: process.env.GOOGLE_CLIENT_ID || null,
    },
    microsoft: {
      enabled: Boolean(process.env.MICROSOFT_CLIENT_ID),
      client_id: process.env.MICROSOFT_CLIENT_ID || null,
    },
    facebook: {
      enabled: Boolean(process.env.FACEBOOK_APP_ID),
      app_id: process.env.FACEBOOK_APP_ID || null,
    },
    mail_live: Boolean(process.env.RESEND_API_KEY || (process.env.SMTP_HOST && process.env.SMTP_USER)),
  });
});

async function completeVerifiedOAuthLogin(params: {
  req: any;
  provider: 'google' | 'microsoft' | 'facebook';
  email: string;
  name: string;
  avatarUrl?: string;
}) {
  const normalizedEmail = params.email.toLowerCase().trim();
  if (normalizedEmail === SUPER_ADMIN_EMAIL) {
    await logSecurityAudit({
      req: params.req,
      eventType: `oauth_${params.provider}_blocked_super_admin`,
      severity: 'critical',
      details: { email: normalizedEmail },
    });
    throw Object.assign(new Error('Esta cuenta requiere inicio de sesión con correo y contraseña.'), { status: 403 });
  }

  const existing = await query(
    `SELECT id, name, email, avatar_url, phone, address, city, lat, lng, bio, response_rate, avg_response_minutes, wallet_balance, is_verified, auth_provider, role, is_suspended, created_at
     FROM users WHERE LOWER(email) = $1`,
    [normalizedEmail]
  );

  if (existing.rowCount && existing.rowCount > 0) {
    const user = existing.rows[0];
    if (user.role === 'super_admin') {
      throw Object.assign(new Error('Esta cuenta requiere inicio de sesión con correo y contraseña.'), { status: 403 });
    }
    if (user.is_suspended) {
      throw Object.assign(new Error('Tu cuenta ha sido suspendida por incumplir las políticas de PublicStore.'), { status: 403 });
    }
    await query('UPDATE users SET last_seen_at = NOW(), is_verified = TRUE WHERE id = $1', [user.id]);
    await logSecurityAudit({ req: params.req, userId: user.id, eventType: `oauth_${params.provider}_login` });
    const token = signToken({ id: user.id, email: user.email, name: user.name, role: 'user' });
    return { token, user, is_new: false };
  }

  const randomPass = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 12);
  const avatar =
    params.avatarUrl ||
    `https://ui-avatars.com/api/?name=${encodeURIComponent(params.name)}&background=0D9488&color=fff&size=200`;

  const inserted = await query(
    `INSERT INTO users (name, email, password_hash, auth_provider, avatar_url, city, lat, lng, wallet_balance, is_verified, role)
     VALUES ($1, $2, $3, $4, $5, 'Hermosillo', 29.0729, -110.9559, 0.00, TRUE, 'user')
     RETURNING id, name, email, avatar_url, phone, address, city, lat, lng, bio, response_rate, avg_response_minutes, wallet_balance, is_verified, auth_provider, role, created_at`,
    [params.name.slice(0, 120), normalizedEmail, randomPass, params.provider, avatar]
  );

  const user = inserted.rows[0];
  await logSecurityAudit({ req: params.req, userId: user.id, eventType: `oauth_${params.provider}_register` });
  const token = signToken({ id: user.id, email: user.email, name: user.name, role: 'user' });
  return { token, user, is_new: true };
}

router.post('/oauth/google', authRateLimiter, async (req, res: Response) => {
  try {
    const idToken = String(req.body?.id_token || '').trim();
    if (!idToken) {
      res.status(400).json({ error: 'Token de Google requerido.' });
      return;
    }

    const verifyRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
      { signal: AbortSignal.timeout(6000) }
    );
    const data: any = await verifyRes.json();
    if (!verifyRes.ok || !data?.email || data?.email_verified !== 'true') {
      res.status(401).json({ error: 'Token de Google inválido o correo no verificado.' });
      return;
    }
    if (process.env.GOOGLE_CLIENT_ID && data.aud !== process.env.GOOGLE_CLIENT_ID) {
      res.status(401).json({ error: 'El token de Google no corresponde a PublicStore.' });
      return;
    }

    const result = await completeVerifiedOAuthLogin({
      req,
      provider: 'google',
      email: data.email,
      name: data.name || data.email.split('@')[0],
      avatarUrl: data.picture,
    });
    res.json(result);
  } catch (err: any) {
    res.status(err.status || 500).json({ error: err.message || 'No se pudo verificar tu cuenta de Google.' });
  }
});

router.post('/oauth/microsoft', authRateLimiter, async (req, res: Response) => {
  try {
    const accessToken = String(req.body?.access_token || '').trim();
    if (!accessToken) {
      res.status(400).json({ error: 'Token de Microsoft requerido.' });
      return;
    }

    const graphRes = await fetch('https://graph.microsoft.com/v1.0/me', {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(6000),
    });
    const data: any = await graphRes.json();
    const email = data?.mail || data?.userPrincipalName;
    if (!graphRes.ok || !email || !String(email).includes('@')) {
      res.status(401).json({ error: 'Token de Microsoft inválido o expirado.' });
      return;
    }

    const result = await completeVerifiedOAuthLogin({
      req,
      provider: 'microsoft',
      email: String(email),
      name: data.displayName || String(email).split('@')[0],
    });
    res.json(result);
  } catch (err: any) {
    res.status(err.status || 500).json({ error: err.message || 'No se pudo verificar tu cuenta de Microsoft.' });
  }
});

router.post('/oauth/facebook', authRateLimiter, async (req, res: Response) => {
  try {
    const accessToken = String(req.body?.access_token || '').trim();
    if (!accessToken) {
      res.status(400).json({ error: 'Token de Facebook requerido.' });
      return;
    }

    const fbRes = await fetch(
      `https://graph.facebook.com/me?fields=id,name,email,picture.type(large)&access_token=${encodeURIComponent(accessToken)}`,
      { signal: AbortSignal.timeout(6000) }
    );
    const data: any = await fbRes.json();
    if (!fbRes.ok || !data?.email) {
      res.status(401).json({ error: 'Token de Facebook inválido o no se autorizó el permiso de correo.' });
      return;
    }

    const result = await completeVerifiedOAuthLogin({
      req,
      provider: 'facebook',
      email: data.email,
      name: data.name || data.email.split('@')[0],
      avatarUrl: data.picture?.data?.url,
    });
    res.json(result);
  } catch (err: any) {
    res.status(err.status || 500).json({ error: err.message || 'No se pudo verificar tu cuenta de Facebook.' });
  }
});

router.get('/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const result = await query(
      `SELECT u.id, u.name, u.email, u.avatar_url, COALESCE(u.phone, '') AS phone, COALESCE(u.address, '') AS address,
              u.city, u.lat, u.lng, u.bio,
              u.response_rate, u.avg_response_minutes, u.wallet_balance, u.is_verified, u.is_guest,
              COALESCE(u.auth_provider, 'local') AS auth_provider,
              COALESCE(u.role, 'user') AS role, u.created_at,
              COALESCE((SELECT ROUND(AVG(r.rating)::numeric, 1) FROM reviews r WHERE COALESCE(r.reviewee_id, r.seller_id) = u.id), 5.0) AS avg_rating,
              (SELECT COUNT(*)::int FROM reviews r WHERE COALESCE(r.reviewee_id, r.seller_id) = u.id) AS review_count,
              COALESCE((SELECT ROUND(AVG(r.rating)::numeric, 1) FROM reviews r WHERE COALESCE(r.reviewee_id, r.seller_id) = u.id AND COALESCE(r.reviewee_role, 'seller') = 'seller'), 5.0) AS seller_rating,
              (SELECT COUNT(*)::int FROM reviews r WHERE COALESCE(r.reviewee_id, r.seller_id) = u.id AND COALESCE(r.reviewee_role, 'seller') = 'seller') AS seller_reviews_count,
              COALESCE((SELECT ROUND(AVG(r.rating)::numeric, 1) FROM reviews r WHERE r.reviewee_id = u.id AND r.reviewee_role = 'buyer'), 5.0) AS buyer_rating,
              (SELECT COUNT(*)::int FROM reviews r WHERE r.reviewee_id = u.id AND r.reviewee_role = 'buyer') AS buyer_reviews_count
       FROM users u
       WHERE u.id = $1`,
      [req.user!.id]
    );
    if (!result.rowCount) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }
    res.json({ user: result.rows[0] });
  } catch (err) {
    console.error('Error en /me:', err);
    res.status(500).json({ error: 'Error al obtener perfil.' });
  }
});

// Resumen administrativo completo para el Asistente / Motor de Administración
router.get('/account-summary', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const summaryRes = await query(
      `SELECT
         u.name, u.email, u.city, u.bio, u.wallet_balance, u.response_rate,
         COALESCE((SELECT ROUND(AVG(r.rating)::numeric, 1) FROM reviews r WHERE r.seller_id = u.id), 5.0) AS avg_rating,
         (SELECT COUNT(*)::int FROM listings l WHERE l.seller_id = u.id AND l.status = 'active') AS active_listings,
         (SELECT COUNT(*)::int FROM listings l WHERE l.seller_id = u.id AND l.status = 'paused') AS paused_listings,
         (SELECT COUNT(*)::int FROM listings l WHERE l.seller_id = u.id AND l.status = 'sold') AS sold_listings,
         (SELECT COUNT(*)::int FROM saved_listings sl WHERE sl.user_id = u.id) AS saved_count,
         (SELECT COUNT(*)::int FROM conversations c WHERE (c.buyer_id = u.id AND COALESCE(c.buyer_deleted, FALSE) = FALSE) OR (c.seller_id = u.id AND COALESCE(c.seller_deleted, FALSE) = FALSE)) AS chats_count,
         (SELECT COUNT(*)::int FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE (c.buyer_id = u.id OR c.seller_id = u.id) AND m.sender_id != u.id AND m.is_read = FALSE) AS unread_messages,
         (SELECT COUNT(*)::int FROM boost_campaigns bc WHERE bc.seller_id = u.id AND bc.status = 'active' AND bc.ends_at > NOW()) AS active_campaigns,
         (SELECT COUNT(*)::int FROM payment_methods pm WHERE pm.user_id = u.id) AS saved_cards
       FROM users u
       WHERE u.id = $1`,
      [userId]
    );
    res.json({ summary: summaryRes.rows[0] });
  } catch (err) {
    console.error('Error en /account-summary:', err);
    res.status(500).json({ error: 'No se pudo obtener el resumen de cuenta.' });
  }
});

router.put('/me', requireAuth, uploadAvatar.single('avatar'), async (req: AuthRequest, res: Response) => {
  try {
    const { name, email, phone, address, city, bio, lat, lng, remove_avatar } = req.body;
    const uploadedAvatarUrl = req.file ? `/uploads/avatars/${req.file.filename}` : undefined;
    const shouldRemoveAvatar = remove_avatar === true || remove_avatar === 'true';

    const currentRes = await query(
      `SELECT id, name, email, role, avatar_url FROM users WHERE id = $1`,
      [req.user!.id]
    );
    if (!currentRes.rowCount) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }
    const current = currentRes.rows[0];

    let cleanName: string | null = null;
    if (name !== undefined) {
      const trimmed = String(name).trim();
      if (trimmed.length < 2) {
        res.status(400).json({ error: 'El nombre debe tener al menos 2 caracteres.' });
        return;
      }
      cleanName = trimmed.slice(0, 120);
    }

    const effectiveName = cleanName || current.name || 'Usuario';
    const currentAvatar = String(current.avatar_url || '');
    const isUsingInitialsAvatar = !currentAvatar || currentAvatar.includes('ui-avatars.com');

    // 1) Si subió foto real -> guardarla
    // 2) Si pidió quitar foto -> volver a avatar de 2 iniciales
    // 3) Si cambió el nombre y usaba iniciales (sin foto personalizada) -> actualizar automáticamente las 2 letras
    let nextAvatarUrl: string | null = null;
    if (uploadedAvatarUrl) {
      nextAvatarUrl = uploadedAvatarUrl;
    } else if (shouldRemoveAvatar) {
      nextAvatarUrl = buildInitialsAvatarUrl(effectiveName, currentAvatar);
    } else if (cleanName && isUsingInitialsAvatar) {
      nextAvatarUrl = buildInitialsAvatarUrl(cleanName, currentAvatar);
    }

    let cleanEmail: string | null = null;
    if (email !== undefined) {
      const normalized = String(email).toLowerCase().trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
        res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
        return;
      }
      if (normalized !== String(current.email || '').toLowerCase()) {
        if (normalized === SUPER_ADMIN_EMAIL && current.role !== 'super_admin') {
          res.status(409).json({ error: 'Este correo ya está registrado por otra cuenta.' });
          return;
        }
        const conflict = await query(
          `SELECT id FROM users WHERE LOWER(email) = $1 AND id != $2`,
          [normalized, req.user!.id]
        );
        if (conflict.rowCount && conflict.rowCount > 0) {
          res.status(409).json({ error: 'Este correo ya está registrado por otra cuenta.' });
          return;
        }
        cleanEmail = normalized;
      }
    }

    const cleanPhone = phone !== undefined ? String(phone).trim().slice(0, 30) : null;
    const cleanAddress = address !== undefined ? String(address).trim().slice(0, 300) : null;
    const cleanCity = city !== undefined && String(city).trim() ? String(city).trim().slice(0, 120) : null;
    const cleanBio = bio !== undefined ? String(bio).trim().slice(0, 500) : null;

    const result = await query(
      `UPDATE users
       SET name = COALESCE($1, name),
           email = COALESCE($2, email),
           phone = COALESCE($3, phone),
           address = COALESCE($4, address),
           city = COALESCE($5, city),
           bio = COALESCE($6, bio),
           lat = COALESCE($7, lat),
           lng = COALESCE($8, lng),
           avatar_url = COALESCE($9, avatar_url)
       WHERE id = $10
       RETURNING id, name, email, avatar_url, COALESCE(phone, '') AS phone, COALESCE(address, '') AS address,
                 city, lat, lng, bio, response_rate, avg_response_minutes, wallet_balance, is_verified,
                 COALESCE(auth_provider, 'local') AS auth_provider, COALESCE(role, 'user') AS role, created_at`,
      [
        cleanName,
        cleanEmail,
        cleanPhone,
        cleanAddress,
        cleanCity,
        cleanBio,
        lat ? Number(lat) : null,
        lng ? Number(lng) : null,
        nextAvatarUrl,
        req.user!.id,
      ]
    );

    const updatedUser = result.rows[0];
    const token = signToken({
      id: updatedUser.id,
      email: updatedUser.email,
      name: updatedUser.name,
      role: updatedUser.role || 'user',
    });

    emitUserSync(req.user!.id, { scope: 'profile' });
    res.json({ user: updatedUser, token });
  } catch (err) {
    console.error('Error al actualizar perfil:', err);
    res.status(500).json({ error: 'No se pudo actualizar el perfil.' });
  }
});

// Eliminación de cuenta dentro de la app (requisito obligatorio de Apple App Store y Google Play)
router.delete('/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userRes = await query('SELECT id, email, role FROM users WHERE id = $1', [req.user!.id]);
    if (!userRes.rowCount) {
      res.status(404).json({ error: 'Cuenta no encontrada.' });
      return;
    }
    const u = userRes.rows[0];
    if (u.role === 'super_admin' || String(u.email || '').toLowerCase() === SUPER_ADMIN_EMAIL) {
      res.status(403).json({
        error: 'La cuenta principal de Super Administrador no puede eliminarse desde la app por seguridad.',
      });
      return;
    }

    await query(`UPDATE listings SET status = 'deleted' WHERE seller_id = $1`, [u.id]);
    await query(`UPDATE boost_campaigns SET status = 'cancelled' WHERE seller_id = $1 AND status = 'active'`, [u.id]);
    await logSecurityAudit({
      req,
      userId: u.id,
      eventType: 'account_deleted_by_user',
      severity: 'info',
      details: { email: u.email },
    });
    await query('DELETE FROM users WHERE id = $1', [u.id]);

    res.json({ ok: true, message: 'Tu cuenta y tus datos han sido eliminados permanentemente.' });
  } catch (err) {
    console.error('Error en DELETE /auth/me:', err);
    res.status(500).json({ error: 'No se pudo eliminar tu cuenta en este momento.' });
  }
});

// Ruta antigua deshabilitada por seguridad fiscal: usar POST /api/billing/topup (con IVA 16% y rate-limit)
router.post('/wallet/topup', requireAuth, async (_req: AuthRequest, res: Response) => {
  res.status(410).json({
    error: 'Esta ruta fue reemplazada por /api/billing/topup para cumplir con facturación e IVA 16% en México.',
  });
});

// Listar tarjetas guardadas del usuario
router.get('/payment-methods', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const result = await query(
      `SELECT * FROM payment_methods WHERE user_id = $1 ORDER BY is_default DESC, created_at DESC`,
      [req.user!.id]
    );
    res.json({ cards: result.rows });
  } catch (err) {
    console.error('Error en GET /payment-methods:', err);
    res.status(500).json({ error: 'Error al cargar tus tarjetas.' });
  }
});

// Agregar nueva tarjeta
router.post('/payment-methods', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const holderName = String(req.body.holder_name || '').trim();
    const rawNumber = String(req.body.card_number || '').replace(/\D/g, '');
    const expMonth = String(req.body.exp_month || '').padStart(2, '0');
    const expYear = String(req.body.exp_year || '').trim();

    if (holderName.length < 3) {
      res.status(400).json({ error: 'Ingresa el nombre completo del titular.' });
      return;
    }
    if (rawNumber.length < 13 || rawNumber.length > 19) {
      res.status(400).json({ error: 'Número de tarjeta inválido.' });
      return;
    }
    const monthNum = Number(expMonth);
    if (!Number.isInteger(monthNum) || monthNum < 1 || monthNum > 12 || expYear.length < 2) {
      res.status(400).json({ error: 'Fecha de vencimiento inválida.' });
      return;
    }

    let brand = 'Visa';
    if (/^5[1-5]/.test(rawNumber) || /^2[2-7]/.test(rawNumber)) brand = 'Mastercard';
    else if (/^3[47]/.test(rawNumber)) brand = 'American Express';

    const last4 = rawNumber.slice(-4);
    const fullYear = expYear.length === 2 ? `20${expYear}` : expYear;

    const existing = await query('SELECT COUNT(*)::int AS c FROM payment_methods WHERE user_id = $1', [req.user!.id]);
    const isDefault = existing.rows[0].c === 0 || Boolean(req.body.is_default);

    if (isDefault) {
      await query('UPDATE payment_methods SET is_default = FALSE WHERE user_id = $1', [req.user!.id]);
    }

    const inserted = await query(
      `INSERT INTO payment_methods (user_id, brand, holder_name, last4, exp_month, exp_year, is_default)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [req.user!.id, brand, holderName, last4, expMonth, fullYear, isDefault]
    );

    res.status(201).json({ card: inserted.rows[0] });
  } catch (err) {
    console.error('Error en POST /payment-methods:', err);
    res.status(500).json({ error: 'No se pudo guardar la tarjeta.' });
  }
});

// Marcar tarjeta como predeterminada
router.patch('/payment-methods/:id/default', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const owns = await query('SELECT id FROM payment_methods WHERE id = $1 AND user_id = $2', [id, req.user!.id]);
    if (!owns.rowCount) {
      res.status(404).json({ error: 'Tarjeta no encontrada.' });
      return;
    }
    await query('UPDATE payment_methods SET is_default = FALSE WHERE user_id = $1', [req.user!.id]);
    const updated = await query('UPDATE payment_methods SET is_default = TRUE WHERE id = $1 RETURNING *', [id]);
    res.json({ card: updated.rows[0] });
  } catch {
    res.status(500).json({ error: 'No se pudo actualizar la tarjeta predeterminada.' });
  }
});

// Eliminar tarjeta
router.delete('/payment-methods/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    await query('DELETE FROM payment_methods WHERE id = $1 AND user_id = $2', [id, req.user!.id]);
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'No se pudo eliminar la tarjeta.' });
  }
});

router.get('/notifications', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const result = await query(
      `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`,
      [req.user!.id]
    );
    const unread = result.rows.filter((n) => !n.is_read).length;
    res.json({ notifications: result.rows, unread_count: unread });
  } catch (err) {
    console.error('Error en notificaciones:', err);
    res.status(500).json({ error: 'Error al cargar notificaciones.' });
  }
});

router.post('/notifications/read-all', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await query('UPDATE notifications SET is_read = TRUE WHERE user_id = $1', [req.user!.id]);
    emitNotificationSync(req.user!.id, { readAll: true });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Error al marcar notificaciones.' });
  }
});

router.delete('/notifications/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    await query('DELETE FROM notifications WHERE id = $1 AND user_id = $2', [id, req.user!.id]);
    emitNotificationSync(req.user!.id, { deletedId: id });
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'No se pudo eliminar la notificación.' });
  }
});

router.delete('/notifications', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await query('DELETE FROM notifications WHERE user_id = $1', [req.user!.id]);
    emitNotificationSync(req.user!.id, { clearedAll: true });
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'No se pudieron limpiar las notificaciones.' });
  }
});

// ============================================================================
// Web Push Notifications (iPhone PWA, Android PWA y Navegadores Web)
// ============================================================================
router.get('/push/vapid-key', (_req, res: Response) => {
  const publicKey = getVapidPublicKey();
  res.json({ enabled: Boolean(publicKey), publicKey });
});

router.post('/push/subscribe', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const endpoint = String(req.body?.endpoint || '').trim();
    const p256dh = String(req.body?.keys?.p256dh || '').trim();
    const authKey = String(req.body?.keys?.auth || '').trim();

    if (!endpoint.startsWith('https://') || !p256dh || !authKey) {
      res.status(400).json({ error: 'Suscripción push inválida.' });
      return;
    }

    await savePushSubscription({
      userId: req.user!.id,
      endpoint,
      p256dh,
      auth: authKey,
      userAgent: String(req.headers['user-agent'] || ''),
    });

    res.json({ ok: true, message: 'Notificaciones Push activadas en este dispositivo.' });
  } catch (err) {
    console.error('Error en POST /push/subscribe:', err);
    res.status(500).json({ error: 'No se pudo activar las notificaciones Push.' });
  }
});

router.delete('/push/subscribe', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const endpoint = req.body?.endpoint ? String(req.body.endpoint).trim() : undefined;
    await removePushSubscription(req.user!.id, endpoint);
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'No se pudo desactivar las notificaciones Push.' });
  }
});

router.post('/push/test', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const result = await sendWebPushToUser(req.user!.id, {
      title: 'PublicStore · Notificaciones activas',
      body: 'Recibirás avisos al instante según tus preferencias en Configuración.',
      link: '/settings',
      type: 'system',
      force: true,
    });
    res.json({ ok: result.sent > 0, ...result });
  } catch {
    res.status(500).json({ error: 'No se pudo enviar la notificación de prueba.' });
  }
});

router.get('/push/preferences', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const r = await query('SELECT notification_prefs FROM users WHERE id = $1', [req.user!.id]);
    res.json({ preferences: normalizeNotificationPrefs(r.rows[0]?.notification_prefs) });
  } catch {
    res.status(500).json({ error: 'No se pudieron cargar las preferencias de notificación.' });
  }
});

router.put('/push/preferences', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentRes = await query('SELECT notification_prefs FROM users WHERE id = $1', [req.user!.id]);
    const merged = normalizeNotificationPrefs({
      ...(currentRes.rows[0]?.notification_prefs || {}),
      ...(req.body || {}),
    });
    await query('UPDATE users SET notification_prefs = $1::jsonb WHERE id = $2', [
      JSON.stringify(merged),
      req.user!.id,
    ]);
    emitUserSync(req.user!.id, { scope: 'profile' });
    res.json({ preferences: merged });
  } catch {
    res.status(500).json({ error: 'No se pudieron guardar las preferencias de notificación.' });
  }
});

// Extraer IP pública real del visitante detrás de Nginx (evita geolocalizar la IP del servidor VPS)
function extractPublicClientIp(req: AuthRequest): string {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const xReal = String(req.headers['x-real-ip'] || '').trim();
  const raw = (xff || xReal || req.ip || '').replace(/^::ffff:/, '').trim();
  if (
    !raw ||
    raw === '127.0.0.1' ||
    raw === '::1' ||
    raw.startsWith('10.') ||
    raw.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(raw)
  ) {
    return '';
  }
  return raw;
}

// Respaldo de geolocalización por IP del visitante (cuando el navegador no tiene GPS o está en HTTP)
router.get('/geolocate', async (req: AuthRequest, res: Response) => {
  const clientIp = extractPublicClientIp(req);
  const ipWhoUrl = clientIp ? `https://ipwho.is/${encodeURIComponent(clientIp)}` : 'https://ipwho.is/';
  const ipApiUrl = clientIp
    ? `http://ip-api.com/json/${encodeURIComponent(clientIp)}?lang=es`
    : 'http://ip-api.com/json/?lang=es';

  try {
    const r = await fetch(ipWhoUrl, { signal: AbortSignal.timeout(5000) });
    if (r.ok) {
      const data: any = await r.json();
      if (data && data.success !== false && Number.isFinite(Number(data.latitude))) {
        res.json({
          city: data.city || data.region || 'Mi ubicación',
          neighborhood: data.region || '',
          lat: Number(data.latitude),
          lng: Number(data.longitude),
          source: 'ip',
        });
        return;
      }
    }
  } catch {
    // Probar segundo proveedor
  }

  try {
    const r2 = await fetch(ipApiUrl, { signal: AbortSignal.timeout(5000) });
    if (r2.ok) {
      const d2: any = await r2.json();
      if (d2 && d2.status === 'success') {
        res.json({
          city: d2.city || d2.regionName || 'Mi ubicación',
          neighborhood: d2.regionName || '',
          lat: Number(d2.lat),
          lng: Number(d2.lon),
          source: 'ip',
        });
        return;
      }
    }
  } catch {
    // Ignorar
  }

  res.status(503).json({ error: 'No se pudo detectar la ubicación automáticamente.' });
});

// Geocodificación inversa (lat, lng -> ciudad y colonia) con User-Agent válido
router.get('/reverse-geocode', async (req, res: Response) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    res.status(400).json({ error: 'Coordenadas inválidas.' });
    return;
  }

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=14&accept-language=es`;
    const r = await fetch(url, {
      headers: { 'User-Agent': 'PublicStore-Storeplace/1.0 (local-dev)' },
      signal: AbortSignal.timeout(5000),
    });
    if (r.ok) {
      const data: any = await r.json();
      const addr = data?.address || {};
      const city =
        addr.city ||
        addr.town ||
        addr.municipality ||
        addr.village ||
        addr.state ||
        'Mi ubicación';
      const neighborhood = addr.neighbourhood || addr.suburb || addr.quarter || '';
      res.json({ city, neighborhood });
      return;
    }
  } catch {
    // Fallback abajo
  }

  res.json({ city: 'Mi ubicación', neighborhood: '' });
});

// Buscar cualquier ciudad o colonia por nombre
router.get('/search-place', async (req, res: Response) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) {
    res.json({ results: [] });
    return;
  }

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&limit=5&addressdetails=1&accept-language=es`;
    const r = await fetch(url, {
      headers: { 'User-Agent': 'PublicStore-Storeplace/1.0 (local-dev)' },
      signal: AbortSignal.timeout(5000),
    });
    if (r.ok) {
      const rows: any[] = await r.json();
      const results = rows.map((row) => ({
        display_name: row.display_name,
        city:
          row.address?.city ||
          row.address?.town ||
          row.address?.municipality ||
          row.address?.state ||
          row.name ||
          q,
        neighborhood: row.address?.suburb || row.address?.neighbourhood || '',
        lat: Number(row.lat),
        lng: Number(row.lon),
      }));
      res.json({ results });
      return;
    }
  } catch {
    // Ignorar error externo
  }

  res.json({ results: [] });
});

export default router;
