-- ============================================================================
-- PublicStore - Esquema PostgreSQL (Clon de Facebook Marketplace)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Función Haversine para calcular distancia en kilómetros entre dos coordenadas
CREATE OR REPLACE FUNCTION haversine_km(
    lat1 DOUBLE PRECISION,
    lng1 DOUBLE PRECISION,
    lat2 DOUBLE PRECISION,
    lng2 DOUBLE PRECISION
) RETURNS DOUBLE PRECISION AS $$
DECLARE
    r CONSTANT DOUBLE PRECISION := 6371.0;
    dlat DOUBLE PRECISION;
    dlng DOUBLE PRECISION;
    a DOUBLE PRECISION;
    c DOUBLE PRECISION;
BEGIN
    IF lat1 IS NULL OR lng1 IS NULL OR lat2 IS NULL OR lng2 IS NULL THEN
        RETURN 99999;
    END IF;
    dlat := RADIANS(lat2 - lat1);
    dlng := RADIANS(lng2 - lng1);
    a := POWER(SIN(dlat / 2.0), 2)
         + COS(RADIANS(lat1)) * COS(RADIANS(lat2)) * POWER(SIN(dlng / 2.0), 2);
    c := 2.0 * ASIN(SQRT(LEAST(1.0, a)));
    RETURN ROUND((r * c)::NUMERIC, 2)::DOUBLE PRECISION;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- ============================================================================
-- 1. USUARIOS
-- ============================================================================
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(120) NOT NULL,
    email VARCHAR(180) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    auth_provider VARCHAR(30) DEFAULT 'local',
    avatar_url TEXT,
    phone VARCHAR(30) DEFAULT '',
    address TEXT DEFAULT '',
    city VARCHAR(120) DEFAULT 'Ciudad de México',
    lat DOUBLE PRECISION DEFAULT 19.4326,
    lng DOUBLE PRECISION DEFAULT -99.1332,
    bio TEXT DEFAULT '',
    response_rate INTEGER DEFAULT 95 CHECK (response_rate BETWEEN 0 AND 100),
    avg_response_minutes INTEGER DEFAULT 15,
    wallet_balance NUMERIC(12, 2) DEFAULT 500.00,
    is_verified BOOLEAN DEFAULT FALSE,
    last_seen_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- 2. CATEGORÍAS
-- ============================================================================
CREATE TABLE IF NOT EXISTS categories (
    id SERIAL PRIMARY KEY,
    slug VARCHAR(60) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    icon VARCHAR(50) NOT NULL,
    listing_type VARCHAR(20) NOT NULL DEFAULT 'item'
        CHECK (listing_type IN ('item', 'service', 'vehicle', 'property', 'job')),
    sort_order INTEGER DEFAULT 0
);

-- ============================================================================
-- 3. PUBLICACIONES (LISTINGS)
-- ============================================================================
CREATE TABLE IF NOT EXISTS listings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category_id INTEGER NOT NULL REFERENCES categories(id),
    listing_type VARCHAR(20) NOT NULL DEFAULT 'item'
        CHECK (listing_type IN ('item', 'service', 'vehicle', 'property', 'job')),
    title VARCHAR(180) NOT NULL,
    price NUMERIC(12, 2) NOT NULL DEFAULT 0,
    is_free BOOLEAN NOT NULL DEFAULT FALSE,
    currency VARCHAR(10) NOT NULL DEFAULT 'MXN',
    condition VARCHAR(30) NOT NULL DEFAULT 'used_good'
        CHECK (condition IN ('new', 'used_like_new', 'used_good', 'used_fair')),
    description TEXT NOT NULL DEFAULT '',
    brand VARCHAR(100) DEFAULT '',
    tags TEXT[] DEFAULT '{}',
    availability VARCHAR(20) NOT NULL DEFAULT 'single'
        CHECK (availability IN ('single', 'in_stock')),
    stock_qty INTEGER NOT NULL DEFAULT 1,
    delivery_options JSONB NOT NULL DEFAULT '{"public_meetup": true, "door_pickup": false, "door_dropoff": false, "shipping": false}'::jsonb,
    extra_attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
    hide_from_friends BOOLEAN NOT NULL DEFAULT FALSE,
    city VARCHAR(120) NOT NULL DEFAULT 'Ciudad de México',
    neighborhood VARCHAR(120) DEFAULT '',
    lat DOUBLE PRECISION NOT NULL DEFAULT 19.4326,
    lng DOUBLE PRECISION NOT NULL DEFAULT -99.1332,
    status VARCHAR(20) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'pending', 'sold', 'paused', 'deleted')),
    sold_to_buyer_id UUID REFERENCES users(id) ON DELETE SET NULL,
    sold_channel VARCHAR(30) DEFAULT NULL
        CHECK (sold_channel IS NULL OR sold_channel IN ('platform_contact', 'outside', 'unspecified')),
    sold_at TIMESTAMPTZ DEFAULT NULL,
    renewed_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_listings_seller ON listings(seller_id);
CREATE INDEX IF NOT EXISTS idx_listings_category ON listings(category_id);
CREATE INDEX IF NOT EXISTS idx_listings_status ON listings(status);
CREATE INDEX IF NOT EXISTS idx_listings_price ON listings(price);
CREATE INDEX IF NOT EXISTS idx_listings_created ON listings(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_listings_search ON listings
    USING GIN (to_tsvector('spanish', COALESCE(title, '') || ' ' || COALESCE(description, '') || ' ' || COALESCE(brand, '')));

-- ============================================================================
-- 4. IMÁGENES DE PUBLICACIONES
-- ============================================================================
CREATE TABLE IF NOT EXISTS listing_images (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
    url TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    is_cover BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_listing_images_listing ON listing_images(listing_id, position);

-- ============================================================================
-- 5. PUBLICACIONES GUARDADAS (FAVORITOS)
-- ============================================================================
CREATE TABLE IF NOT EXISTS saved_listings (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (user_id, listing_id)
);

-- ============================================================================
-- 6. CONVERSACIONES (CHAT MARKETPLACE)
-- ============================================================================
CREATE TABLE IF NOT EXISTS conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
    buyer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    last_message_preview TEXT DEFAULT '',
    last_message_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (listing_id, buyer_id)
);

CREATE INDEX IF NOT EXISTS idx_conversations_buyer ON conversations(buyer_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_seller ON conversations(seller_id, last_message_at DESC);

-- ============================================================================
-- 7. MENSAJES DEL CHAT
-- ============================================================================
CREATE TABLE IF NOT EXISTS messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    message_type VARCHAR(20) NOT NULL DEFAULT 'text'
        CHECK (message_type IN ('text', 'image', 'offer', 'system')),
    content TEXT NOT NULL DEFAULT '',
    image_url TEXT,
    offer_amount NUMERIC(12, 2),
    offer_status VARCHAR(20)
        CHECK (offer_status IS NULL OR offer_status IN ('pending', 'accepted', 'declined')),
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_messages_unread ON messages(conversation_id, is_read) WHERE is_read = FALSE;

-- ============================================================================
-- 8. CAMPAÑAS DE IMPULSO / COMPRA DE ALCANCE (BOOST)
-- ============================================================================
CREATE TABLE IF NOT EXISTS boost_campaigns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
    seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    budget_total NUMERIC(12, 2) NOT NULL CHECK (budget_total > 0),
    budget_spent NUMERIC(12, 2) NOT NULL DEFAULT 0,
    duration_days INTEGER NOT NULL CHECK (duration_days BETWEEN 1 AND 30),
    target_city VARCHAR(120) NOT NULL DEFAULT 'Ciudad de México',
    target_lat DOUBLE PRECISION NOT NULL DEFAULT 19.4326,
    target_lng DOUBLE PRECISION NOT NULL DEFAULT -99.1332,
    target_radius_km INTEGER NOT NULL DEFAULT 40,
    is_nationwide BOOLEAN NOT NULL DEFAULT FALSE,
    estimated_reach_min INTEGER NOT NULL DEFAULT 500,
    estimated_reach_max INTEGER NOT NULL DEFAULT 1500,
    impressions_delivered INTEGER NOT NULL DEFAULT 0,
    clicks_delivered INTEGER NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'paused', 'completed', 'cancelled')),
    starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ends_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_boost_active ON boost_campaigns(status, ends_at) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_boost_listing ON boost_campaigns(listing_id);
CREATE INDEX IF NOT EXISTS idx_boost_seller ON boost_campaigns(seller_id, created_at DESC);

-- ============================================================================
-- 9. TRANSACCIONES DE PAGO (COMPRA DE ALCANCE / RECARGAS)
-- ============================================================================
CREATE TABLE IF NOT EXISTS payment_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    campaign_id UUID REFERENCES boost_campaigns(id) ON DELETE SET NULL,
    amount NUMERIC(12, 2) NOT NULL,
    currency VARCHAR(10) NOT NULL DEFAULT 'MXN',
    payment_method VARCHAR(30) NOT NULL DEFAULT 'card_simulated'
        CHECK (payment_method IN ('card_simulated', 'wallet', 'stripe', 'mercadopago')),
    card_last4 VARCHAR(4),
    status VARCHAR(20) NOT NULL DEFAULT 'paid'
        CHECK (status IN ('paid', 'pending', 'failed', 'refunded')),
    receipt_code VARCHAR(40) NOT NULL UNIQUE,
    description TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_user ON payment_transactions(user_id, created_at DESC);

-- ============================================================================
-- 9B. MÉTODOS DE PAGO / TARJETAS GUARDADAS (FINANZAS)
-- ============================================================================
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
);

CREATE INDEX IF NOT EXISTS idx_payment_methods_user ON payment_methods(user_id, is_default DESC, created_at DESC);

-- ============================================================================
-- 10. EVENTOS DE ESTADÍSTICAS Y ALCANCE (INSIGHTS)
-- ============================================================================
CREATE TABLE IF NOT EXISTS listing_events (
    id BIGSERIAL PRIMARY KEY,
    listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
    viewer_id UUID REFERENCES users(id) ON DELETE SET NULL,
    session_hash VARCHAR(80) NOT NULL DEFAULT 'anon',
    event_type VARCHAR(20) NOT NULL
        CHECK (event_type IN ('impression', 'click', 'save', 'share', 'message_start')),
    source VARCHAR(20) NOT NULL DEFAULT 'organic'
        CHECK (source IN ('organic', 'boosted')),
    campaign_id UUID REFERENCES boost_campaigns(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_events_listing_date ON listing_events(listing_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_events_type_date ON listing_events(event_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_events_campaign ON listing_events(campaign_id) WHERE campaign_id IS NOT NULL;

-- ============================================================================
-- 11. RESEÑAS / CALIFICACIONES DE VENDEDORES
-- ============================================================================
CREATE TABLE IF NOT EXISTS reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    listing_id UUID REFERENCES listings(id) ON DELETE SET NULL,
    reviewer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (listing_id, reviewer_id)
);

-- ============================================================================
-- 12. NOTIFICACIONES
-- ============================================================================
CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type VARCHAR(30) NOT NULL
        CHECK (type IN ('message', 'offer', 'boost_active', 'boost_completed', 'review', 'listing_saved', 'system')),
    title VARCHAR(160) NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    link TEXT DEFAULT '',
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at DESC);
