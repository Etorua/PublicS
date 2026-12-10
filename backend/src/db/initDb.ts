import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { Client } from 'pg';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const DB_HOST = process.env.DB_HOST || 'localhost';
const DB_PORT = Number(process.env.DB_PORT || 5432);
const DB_NAME = process.env.DB_NAME || 'publicstore';
const DB_USER = process.env.DB_USER || 'postgres';
const DB_PASSWORD = process.env.DB_PASSWORD || 'postgres';

const SUPER_ADMIN_EMAIL = 'eftcampa123@gmail.com';
// Hash bcrypt (cost 12) precalculado para la cuenta Super Admin inicial (sin contraseña en texto plano en Git)
const DEFAULT_SUPER_ADMIN_HASH =
  '$2a$12$sehroPMxF.sSAd5Hmrc2l.fPOq0Oqcaq1mEuMybwjpMxlLMFgl/d6';

async function ensureDatabaseExists() {
  const adminClient = new Client({
    host: DB_HOST,
    port: DB_PORT,
    database: 'postgres',
    user: DB_USER,
    password: DB_PASSWORD,
  });

  await adminClient.connect();
  try {
    const res = await adminClient.query('SELECT 1 FROM pg_database WHERE datname = $1', [DB_NAME]);
    if (res.rowCount === 0) {
      await adminClient.query(`CREATE DATABASE "${DB_NAME}"`);
      console.log(`Base de datos "${DB_NAME}" creada.`);
    } else {
      console.log(`Base de datos "${DB_NAME}" ya existe.`);
    }
  } finally {
    await adminClient.end();
  }
}

async function applyMigrations(client: Client) {
  await client.query(`
    ALTER TABLE categories DROP CONSTRAINT IF EXISTS categories_listing_type_check;
    ALTER TABLE categories ADD CONSTRAINT categories_listing_type_check
      CHECK (listing_type IN ('item', 'service', 'vehicle', 'property', 'job'));

    ALTER TABLE listings DROP CONSTRAINT IF EXISTS listings_listing_type_check;
    ALTER TABLE listings ADD CONSTRAINT listings_listing_type_check
      CHECK (listing_type IN ('item', 'service', 'vehicle', 'property', 'job'));

    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS auth_provider VARCHAR(30) DEFAULT 'local',
      ADD COLUMN IF NOT EXISTS is_guest BOOLEAN DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS phone VARCHAR(30) DEFAULT '',
      ADD COLUMN IF NOT EXISTS address TEXT DEFAULT '',
      ADD COLUMN IF NOT EXISTS role VARCHAR(24) NOT NULL DEFAULT 'user',
      ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS notification_prefs JSONB NOT NULL DEFAULT '{"message":true,"offer":true,"review":true,"boost_active":true,"system":true}'::jsonb;

    ALTER TABLE listings
      ADD COLUMN IF NOT EXISTS sold_to_buyer_id UUID REFERENCES users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS sold_channel VARCHAR(30) DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS sold_at TIMESTAMPTZ DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS moderation_status VARCHAR(24) NOT NULL DEFAULT 'approved',
      ADD COLUMN IF NOT EXISTS fraud_score INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS moderation_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS moderation_summary TEXT DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS moderated_at TIMESTAMPTZ DEFAULT NULL;

    ALTER TABLE conversations
      ADD COLUMN IF NOT EXISTS buyer_deleted BOOLEAN DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS seller_deleted BOOLEAN DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS buyer_archived BOOLEAN DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS seller_archived BOOLEAN DEFAULT FALSE;

    ALTER TABLE messages
      ADD COLUMN IF NOT EXISTS location_lat DOUBLE PRECISION,
      ADD COLUMN IF NOT EXISTS location_lng DOUBLE PRECISION,
      ADD COLUMN IF NOT EXISTS location_label TEXT,
      ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN DEFAULT FALSE;

    ALTER TABLE messages DROP CONSTRAINT IF EXISTS messages_message_type_check;
    ALTER TABLE messages ADD CONSTRAINT messages_message_type_check
      CHECK (message_type IN ('text', 'image', 'offer', 'location', 'system'));

    ALTER TABLE payment_transactions
      ADD COLUMN IF NOT EXISTS subtotal_mxn NUMERIC(10,2),
      ADD COLUMN IF NOT EXISTS iva_mxn NUMERIC(10,2),
      ADD COLUMN IF NOT EXISTS tax_rate NUMERIC(5,4) DEFAULT 0.1600,
      ADD COLUMN IF NOT EXISTS gateway_provider VARCHAR(30) DEFAULT 'mercadopago_mx',
      ADD COLUMN IF NOT EXISTS gateway_payment_id VARCHAR(120),
      ADD COLUMN IF NOT EXISTS sat_product_key VARCHAR(20) DEFAULT '82101603',
      ADD COLUMN IF NOT EXISTS cfdi_status VARCHAR(24) DEFAULT 'not_requested',
      ADD COLUMN IF NOT EXISTS cfdi_uuid VARCHAR(64),
      ADD COLUMN IF NOT EXISTS cfdi_requested_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS fiscal_snapshot JSONB;

    ALTER TABLE reviews
      ADD COLUMN IF NOT EXISTS reviewee_id UUID REFERENCES users(id) ON DELETE CASCADE,
      ADD COLUMN IF NOT EXISTS reviewee_role VARCHAR(16) NOT NULL DEFAULT 'seller',
      ADD COLUMN IF NOT EXISTS conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL;
    ALTER TABLE reviews ALTER COLUMN seller_id DROP NOT NULL;
    ALTER TABLE reviews DROP CONSTRAINT IF EXISTS reviews_listing_id_reviewer_id_key;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_reviews_unique_pair
      ON reviews (listing_id, reviewer_id, reviewee_id);

    CREATE TABLE IF NOT EXISTS payment_methods (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      brand VARCHAR(30) NOT NULL DEFAULT 'Visa',
      last4 VARCHAR(4) NOT NULL,
      holder_name VARCHAR(120) NOT NULL,
      exp_month VARCHAR(2) NOT NULL,
      exp_year VARCHAR(4) NOT NULL,
      is_default BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code_hash VARCHAR(128) NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      used_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS listing_reports (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      reporter_id UUID REFERENCES users(id) ON DELETE SET NULL,
      reason VARCHAR(60) NOT NULL,
      details TEXT DEFAULT '',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS security_audit_logs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID REFERENCES users(id) ON DELETE SET NULL,
      event_type VARCHAR(80) NOT NULL,
      ip_address VARCHAR(80) DEFAULT '',
      user_agent TEXT DEFAULT '',
      details JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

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

    CREATE TABLE IF NOT EXISTS site_visits (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      visitor_id VARCHAR(64) NOT NULL,
      session_id VARCHAR(64) NOT NULL,
      user_id UUID REFERENCES users(id) ON DELETE SET NULL,
      path VARCHAR(220) NOT NULL DEFAULT '/',
      source_label VARCHAR(80) NOT NULL DEFAULT 'Directo',
      referrer VARCHAR(260) DEFAULT '',
      device_type VARCHAR(24) NOT NULL DEFAULT 'web',
      ip_hash VARCHAR(64) DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_site_visits_created ON site_visits(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_site_visits_visitor ON site_visits(visitor_id, created_at DESC);
      user_agent TEXT DEFAULT '',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions(user_id);
  `);
}

async function init() {
  const shouldReset = process.argv.includes('--reset');
  await ensureDatabaseExists();

  const client = new Client({
    host: DB_HOST,
    port: DB_PORT,
    database: DB_NAME,
    user: DB_USER,
    password: DB_PASSWORD,
  });

  await client.connect();
  try {
    const schemaPath = path.resolve(__dirname, '../../../database/schema.sql');
    const seedPath = path.resolve(__dirname, '../../../database/seed.sql');

    const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
    const seedSql = fs.readFileSync(seedPath, 'utf-8');

    await client.query(schemaSql);
    await applyMigrations(client);
    await client.query(seedSql);
    console.log('Esquema, migraciones y categorías oficiales aplicados.');

    if (shouldReset) {
      await client.query(`
        TRUNCATE TABLE
          listing_events,
          reviews,
          messages,
          conversations,
          saved_listings,
          listing_reports,
          listing_images,
          payment_transactions,
          boost_campaigns,
          payment_methods,
          password_reset_tokens,
          notifications,
          security_audit_logs,
          listings,
          users
        RESTART IDENTITY CASCADE;
      `);
      console.log('Base de datos limpiada por completo (--reset).');
    }

    const adminHash = process.env.SUPER_ADMIN_PASSWORD
      ? await bcrypt.hash(process.env.SUPER_ADMIN_PASSWORD, 12)
      : DEFAULT_SUPER_ADMIN_HASH;

    // Asegurar únicamente la cuenta Super Admin autorizada (sistema limpio sin datos demo)
    await client.query(
      `INSERT INTO users (
         name, email, password_hash, avatar_url, city, lat, lng,
         bio, wallet_balance, is_verified, auth_provider, role, is_suspended
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0.00, TRUE, 'local', 'super_admin', FALSE)
       ON CONFLICT (email) DO UPDATE SET
         password_hash = EXCLUDED.password_hash,
         role = 'super_admin',
         is_verified = TRUE,
         is_suspended = FALSE`,
      [
        'Erick Campa',
        SUPER_ADMIN_EMAIL,
        adminHash,
        'https://ui-avatars.com/api/?name=EC&length=2&background=0D9488&color=fff&bold=true&size=256',
        'Hermosillo',
        29.072967,
        -110.955919,
        'Administrador general de PublicStore.',
      ]
    );

    // Garantizar que ninguna otra cuenta tenga permisos de super_admin
    await client.query(
      `UPDATE users SET role = 'user' WHERE LOWER(email) != $1 AND role = 'super_admin'`,
      [SUPER_ADMIN_EMAIL]
    );

    console.log(`Sistema inicializado limpio. Super Admin listo: ${SUPER_ADMIN_EMAIL}`);
  } finally {
    await client.end();
  }
}

init().catch((err) => {
  console.error('Error al inicializar la base de datos:', err);
  process.exit(1);
});
