import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { query } from '../config/db';
import { logSecurityAudit } from './security';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role?: 'user' | 'super_admin';
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

const JWT_SECRET = process.env.JWT_SECRET || 'publicstore_super_secret_jwt_key_change_in_prod_2026';
export const SUPER_ADMIN_EMAIL = (process.env.SUPER_ADMIN_EMAIL || 'eftcampa123@gmail.com').toLowerCase().trim();

export function signToken(user: AuthUser): string {
  const expiresIn = (process.env.JWT_EXPIRES_IN || '7d') as jwt.SignOptions['expiresIn'];
  return jwt.sign(
    { id: user.id, email: user.email, name: user.name, role: user.role || 'user' },
    JWT_SECRET,
    { expiresIn }
  );
}

export function verifyToken(token: string): AuthUser {
  return jwt.verify(token, JWT_SECRET) as AuthUser;
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Debes iniciar sesión para realizar esta acción.' });
    return;
  }

  try {
    const token = header.slice(7);
    const decoded = verifyToken(token);
    const statusCheck = await query('SELECT is_suspended FROM users WHERE id = $1', [decoded.id]);
    if (!statusCheck.rowCount || statusCheck.rows[0].is_suspended) {
      res.status(403).json({ error: 'Tu cuenta fue suspendida o ya no existe.' });
      return;
    }
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Sesión inválida o expirada. Inicia sesión nuevamente.' });
  }
}

export async function requireAdmin(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Acceso exclusivo para Super Administrador.' });
    return;
  }

  try {
    const token = header.slice(7);
    const decoded = verifyToken(token);
    const dbCheck = await query('SELECT email, role, is_suspended FROM users WHERE id = $1', [decoded.id]);
    const row = dbCheck.rows[0];
    const isAuthorizedSuperAdmin =
      Boolean(row) &&
      !row.is_suspended &&
      row.role === 'super_admin' &&
      String(row.email || '').toLowerCase().trim() === SUPER_ADMIN_EMAIL;

    if (!isAuthorizedSuperAdmin) {
      await logSecurityAudit({
        req,
        userId: decoded.id,
        eventType: 'unauthorized_super_admin_attempt',
        severity: 'warning',
        details: { attemptedEmail: row?.email || decoded.email, path: req.originalUrl },
      });
      res.status(403).json({ error: 'Acceso denegado. Solo el Super Administrador autorizado tiene acceso total.' });
      return;
    }
    req.user = { ...decoded, role: 'super_admin' };
    next();
  } catch {
    res.status(401).json({ error: 'Sesión inválida o expirada.' });
  }
}

export function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    try {
      req.user = verifyToken(header.slice(7));
    } catch {
      // Ignorar token inválido en rutas públicas
    }
  }
  next();
}
