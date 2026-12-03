import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { Request } from 'express';
import { query } from '../config/db';

const SUPER_ADMIN_EMAIL = (process.env.SUPER_ADMIN_EMAIL || 'eftcampa123@gmail.com').toLowerCase().trim();

// Asegurar tabla de auditoría de ciberseguridad y rol exclusivo de Super Admin
query(`
  ALTER TABLE users
    ADD COLUMN IF NOT EXISTS role VARCHAR(20) NOT NULL DEFAULT 'user',
    ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN NOT NULL DEFAULT FALSE
`).then(async () => {
  // Revocar permisos administrativos a cualquier otra cuenta que no sea el Super Admin autorizado
  await query(
    `UPDATE users SET role = 'user' WHERE LOWER(email) != $1 AND role IN ('admin', 'super_admin')`,
    [SUPER_ADMIN_EMAIL]
  );
  await query(
    `UPDATE users SET role = 'super_admin', is_verified = TRUE WHERE LOWER(email) = $1`,
    [SUPER_ADMIN_EMAIL]
  );
}).catch(() => {});

query(`
  CREATE TABLE IF NOT EXISTS security_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    event_type VARCHAR(60) NOT NULL,
    severity VARCHAR(20) NOT NULL DEFAULT 'info',
    ip_address VARCHAR(64) DEFAULT '',
    user_agent VARCHAR(240) DEFAULT '',
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )
`).catch(() => {});

// Cabeceras HTTP de ciberseguridad (XSS, Clickjacking, HSTS, NoSniff)
export const securityHeaders = helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: false,
});

// Límite general contra abuso / scraping masivo / DDoS básico
export const globalApiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas solicitudes desde tu IP. Intenta nuevamente en unos minutos.' },
});

// Protección anti fuerza bruta en inicio de sesión y registro
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiados intentos de acceso. Espera 15 minutos por seguridad.' },
});

// Protección estricta en endpoints de cobranza y pagos
export const paymentRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Límite de operaciones de pago alcanzado temporalmente por seguridad.' },
});

export async function logSecurityAudit(params: {
  req?: Request;
  userId?: string | null;
  eventType: string;
  severity?: 'info' | 'warning' | 'critical';
  details?: Record<string, any>;
}) {
  try {
    const ip =
      String(params.req?.headers['x-forwarded-for'] || params.req?.socket?.remoteAddress || '')
        .split(',')[0]
        .trim()
        .slice(0, 64);
    const ua = String(params.req?.headers['user-agent'] || '').slice(0, 240);
    await query(
      `INSERT INTO security_audit_logs (user_id, event_type, severity, ip_address, user_agent, details)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        params.userId || null,
        params.eventType,
        params.severity || 'info',
        ip,
        ua,
        JSON.stringify(params.details || {}),
      ]
    );
  } catch {
    // Nunca interrumpir flujo principal si falla log
  }
}
