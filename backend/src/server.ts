import http from 'http';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { uploadsRoot } from './config/upload';
import { initChatSocket } from './sockets/chat.socket';
import authRoutes from './routes/auth.routes';
import listingsRoutes from './routes/listings.routes';
import conversationsRoutes from './routes/conversations.routes';
import statsRoutes from './routes/stats.routes';
import boostsRoutes from './routes/boosts.routes';
import billingRoutes from './routes/billing.routes';
import adminRoutes from './routes/admin.routes';
import { securityHeaders, globalApiLimiter } from './middleware/security';
import { query } from './config/db';
import { renderItemPageWithOg } from './utils/ogPreview';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:4200';

const app = express();
const server = http.createServer(app);

app.set('trust proxy', 1);
app.use(securityHeaders);
const ALLOWED_ORIGINS = [
  FRONTEND_URL,
  'https://publicstore.com.mx',
  'https://www.publicstore.com.mx',
  'http://localhost:4200',
  'http://127.0.0.1:4200',
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
  'http://10.0.2.2',
  'http://10.0.2.2:4200',
];

app.use(
  cors({
    origin: ALLOWED_ORIGINS,
    credentials: true,
  })
);
app.use('/api', globalApiLimiter);
app.use(
  express.json({
    limit: '2mb',
    verify: (req: any, _res, buf) => {
      req.rawBody = buf.toString('utf8');
    },
  })
);
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Servir archivos subidos con cabeceras seguras (impide ejecución de scripts en /uploads)
app.use('/uploads', (_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; sandbox");
  next();
}, express.static(uploadsRoot));

// Health check
app.get('/api/health', async (_req, res) => {
  try {
    await query('SELECT 1');
    res.json({ status: 'ok', database: 'connected', timestamp: new Date().toISOString() });
  } catch (err: any) {
    res.status(500).json({ status: 'error', database: 'disconnected', message: err.message });
  }
});

// Rutas principales
app.use('/api/auth', authRoutes);
app.use('/api/listings', listingsRoutes);
app.use('/api/conversations', conversationsRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/boosts', boostsRoutes);
app.use('/api/billing', billingRoutes);
app.use('/api/admin', adminRoutes);

// Meta Open Graph dinámica para enlaces compartidos de publicaciones (/item/:id) en WhatsApp, Facebook, etc.
app.get('/item/:id', async (req, res, next) => {
  try {
    const rawHost = String(req.get('host') || 'publicstore.com.mx');
    const origin = rawHost.includes('publicstore.com.mx')
      ? 'https://publicstore.com.mx'
      : `${req.get('x-forwarded-proto') || req.protocol || 'http'}://${rawHost}`;
    const html = await renderItemPageWithOg(String(req.params.id || ''), origin);
    if (!html) {
      next();
      return;
    }
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.type('text/html; charset=utf-8').send(html);
  } catch (err) {
    next(err);
  }
});

// Manejo global de errores (oculta detalles internos sensibles en producción)
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Error global:', err);
  const status = err.status || 400;
  const isProd = process.env.NODE_ENV === 'production';
  res.status(status).json({
    error: isProd && status >= 500 ? 'Ocurrió un error interno en el servidor.' : (err.message || 'Ocurrió un error interno en el servidor.'),
  });
});

// Advertencia de ciberseguridad si en producción faltan claves fuertes
if (process.env.NODE_ENV === 'production') {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.includes('change_in_prod')) {
    console.error('⚠️ ALERTA DE SEGURIDAD: Configura un JWT_SECRET aleatorio fuerte en producción.');
  }
  if (!process.env.CHAT_ENCRYPTION_KEY || process.env.CHAT_ENCRYPTION_KEY.length < 32) {
    console.error('⚠️ ALERTA DE SEGURIDAD: Configura CHAT_ENCRYPTION_KEY fuerte en producción.');
  }
}

// Inicializar Socket.IO para chat en tiempo real
initChatSocket(server, FRONTEND_URL);

server.listen(PORT, () => {
  console.log(`🚀 PublicStore API + Socket.IO corriendo en http://localhost:${PORT}`);
  console.log(`📁 Carpeta de imágenes: ${path.resolve(uploadsRoot)}`);
});
