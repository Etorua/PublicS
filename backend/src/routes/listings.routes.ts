import { Router, Response } from 'express';
import { query } from '../config/db';
import { AuthRequest, optionalAuth, requireAuth } from '../middleware/auth';
import { uploadListingImages } from '../config/upload';
import { decryptChatText } from '../utils/chatCrypto';
import { createAndEmitNotification, emitMarketplaceSync, emitUserSync } from '../sockets/chat.socket';
import { evaluateListingForFraud } from '../utils/fraudBot';

const router = Router();

// Asegurar columnas de seguimiento de venta, moderación antifraude y categoría de Servicios en bases existentes
query(`
  ALTER TABLE listings
    ADD COLUMN IF NOT EXISTS sold_to_buyer_id UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS sold_channel VARCHAR(30) DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS sold_at TIMESTAMPTZ DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS moderation_status VARCHAR(24) NOT NULL DEFAULT 'approved',
    ADD COLUMN IF NOT EXISTS fraud_score INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS moderation_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS moderation_summary TEXT DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS moderated_at TIMESTAMPTZ DEFAULT NULL
`).catch(() => {});
query(`
  CREATE TABLE IF NOT EXISTS listing_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
    reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason VARCHAR(80) NOT NULL,
    details TEXT DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (listing_id, reporter_id)
  )
`).catch(() => {});
query(`ALTER TABLE categories DROP CONSTRAINT IF EXISTS categories_listing_type_check`).catch(() => {});
query(`ALTER TABLE categories ADD CONSTRAINT categories_listing_type_check CHECK (listing_type IN ('item', 'service', 'vehicle', 'property', 'job'))`).catch(() => {});
query(`ALTER TABLE listings DROP CONSTRAINT IF EXISTS listings_listing_type_check`).catch(() => {});
query(`ALTER TABLE listings ADD CONSTRAINT listings_listing_type_check CHECK (listing_type IN ('item', 'service', 'vehicle', 'property', 'job'))`).catch(() => {});
query(`
  INSERT INTO categories (slug, name, icon, listing_type, sort_order)
  VALUES ('servicios', 'Servicios', 'design_services', 'service', 0)
  ON CONFLICT (slug) DO NOTHING
`).catch(() => {});
query(`
  INSERT INTO categories (slug, name, icon, listing_type, sort_order)
  VALUES ('empleos', 'Empleos', 'badge', 'job', 1)
  ON CONFLICT (slug) DO NOTHING
`).catch(() => {});
// Eliminar categoría "Artículos gratuitos" reasignando cualquier anuncio previo a Hogar
query(`
  UPDATE listings
  SET category_id = (SELECT id FROM categories WHERE slug = 'hogar' LIMIT 1)
  WHERE category_id = (SELECT id FROM categories WHERE slug = 'articulos-gratuitos' LIMIT 1)
`).then(() => query(`DELETE FROM categories WHERE slug = 'articulos-gratuitos'`)).catch(() => {});

// Obtener todas las categorías con conteo de publicaciones activas y aprobadas
router.get('/categories', async (_req, res: Response) => {
  try {
    const result = await query(
      `SELECT c.*,
              COUNT(l.id) FILTER (WHERE l.status = 'active' AND COALESCE(l.moderation_status, 'approved') = 'approved')::int AS active_count
       FROM categories c
       LEFT JOIN listings l ON l.category_id = c.id
       GROUP BY c.id
       ORDER BY c.sort_order ASC`
    );
    res.json({ categories: result.rows });
  } catch (err) {
    console.error('Error en GET /categories:', err);
    res.status(500).json({ error: 'Error al cargar categorías.' });
  }
});

// Pre-revisión en tiempo real con el Bot Antifraude (PublicStore Guard)
router.post('/check-fraud', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const {
      title = '',
      description = '',
      price = 0,
      is_free = false,
      listing_type = 'item',
      brand = '',
      imageCount = 0,
    } = req.body || {};

    const evaluation = evaluateListingForFraud({
      title: String(title),
      description: String(description),
      price: Number(price) || 0,
      is_free: Boolean(is_free),
      listing_type: String(listing_type),
      brand: String(brand),
      imageCount: Number(imageCount) || 0,
    });

    res.json({ moderation: evaluation });
  } catch (err) {
    console.error('Error en POST /listings/check-fraud:', err);
    res.status(500).json({ error: 'Error al ejecutar la revisión antifraude.' });
  }
});

// Re-escanear todas las publicaciones del vendedor con PublicStore Guard
router.post('/rescan-mine', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await query(
      `SELECT l.*,
              (SELECT COUNT(*)::int FROM listing_images li WHERE li.listing_id = l.id) AS image_count,
              (SELECT COUNT(*)::int FROM listing_reports lr WHERE lr.listing_id = l.id) AS reports_count
       FROM listings l
       WHERE l.seller_id = $1 AND l.status != 'deleted'`,
      [req.user!.id]
    );

    let approved = 0;
    let underReview = 0;
    let rejected = 0;

    for (const l of rows.rows) {
      const ev = evaluateListingForFraud({
        title: l.title,
        description: l.description,
        price: Number(l.price) || 0,
        is_free: Boolean(l.is_free),
        listing_type: l.listing_type,
        brand: l.brand,
        imageCount: Number(l.image_count) || 0,
        reportsCount: Number(l.reports_count) || 0,
      });

      const nextStatus =
        ev.status === 'approved'
          ? l.status
          : l.status === 'sold'
            ? 'sold'
            : 'paused';

      await query(
        `UPDATE listings
         SET moderation_status = $1,
             fraud_score = $2,
             moderation_flags = $3::jsonb,
             moderation_summary = $4,
             moderated_at = NOW(),
             status = $5
         WHERE id = $6`,
        [ev.status, ev.score, JSON.stringify(ev.flags), ev.summary, nextStatus, l.id]
      );

      if (ev.status === 'approved') approved++;
      else if (ev.status === 'under_review') underReview++;
      else rejected++;
    }

    res.json({ scanned: rows.rows.length, approved, under_review: underReview, rejected });
  } catch (err) {
    console.error('Error en POST /listings/rescan-mine:', err);
    res.status(500).json({ error: 'No se pudo completar el escaneo antifraude.' });
  }
});

// Feed principal de Marketplace con filtros, radio geográfico y prioridad a campañas de alcance (Boost)
router.get('/', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const {
      q = '',
      category = '',
      minPrice,
      maxPrice,
      condition = '',
      sort = 'recommended',
      lat,
      lng,
      radiusKm,
      sellerId,
      limit = '40',
      offset = '0',
    } = req.query as Record<string, string>;

    const userLat = lat ? Number(lat) : 19.4326;
    const userLng = lng ? Number(lng) : -99.1332;
    const maxRadius = radiusKm ? Number(radiusKm) : 0; // 0 = sin límite
    const pageLimit = Math.min(Math.max(Number(limit) || 40, 1), 100);
    const pageOffset = Math.max(Number(offset) || 0, 0);

    const conditions: string[] = [
      `l.status IN ('active', 'pending')`,
      `COALESCE(l.moderation_status, 'approved') = 'approved'`,
    ];
    const params: any[] = [userLat, userLng, req.user?.id || null];
    let idx = 4;

    if (q && q.trim()) {
      conditions.push(
        `(l.title ILIKE $${idx} OR l.description ILIKE $${idx} OR l.brand ILIKE $${idx} OR $${idx + 1} = ANY(l.tags))`
      );
      params.push(`%${q.trim()}%`, q.trim().toLowerCase());
      idx += 2;
    }

    if (category && category !== 'all') {
      conditions.push(`c.slug = $${idx}`);
      params.push(category);
      idx++;
    }

    if (minPrice !== undefined && minPrice !== '') {
      conditions.push(`l.price >= $${idx}`);
      params.push(Number(minPrice));
      idx++;
    }

    if (maxPrice !== undefined && maxPrice !== '') {
      conditions.push(`l.price <= $${idx}`);
      params.push(Number(maxPrice));
      idx++;
    }

    if (condition && condition !== 'all') {
      conditions.push(`l.condition = $${idx}`);
      params.push(condition);
      idx++;
    }

    if (sellerId) {
      conditions.push(`l.seller_id = $${idx}`);
      params.push(sellerId);
      idx++;
    }

    if (maxRadius > 0) {
      // Respeta estrictamente el radio elegido por el comprador (al ampliarlo aparecen otras ciudades/estados)
      conditions.push(`haversine_km($1, $2, l.lat, l.lng) <= $${idx}`);
      params.push(maxRadius);
      idx++;
    }

    // Todas las publicaciones impulsadas salen PRIMERO ordenadas de MAYOR a MENOR presupuesto diario y total
    const boostPriorityPrefix = `is_boosted DESC, boost_daily_budget DESC, boost_weight DESC`;
    let orderClause = `${boostPriorityPrefix}, l.renewed_at DESC, l.created_at DESC`;
    if (sort === 'newest') orderClause = `${boostPriorityPrefix}, l.created_at DESC`;
    else if (sort === 'price_asc') orderClause = `${boostPriorityPrefix}, l.price ASC, l.created_at DESC`;
    else if (sort === 'price_desc') orderClause = `${boostPriorityPrefix}, l.price DESC, l.created_at DESC`;
    else if (sort === 'distance') orderClause = `${boostPriorityPrefix}, distance_km ASC`;

    const sql = `
      SELECT
        l.*,
        c.name AS category_name,
        c.slug AS category_slug,
        c.icon AS category_icon,
        u.name AS seller_name,
        u.avatar_url AS seller_avatar,
        u.is_verified AS seller_verified,
        haversine_km($1, $2, l.lat, l.lng) AS distance_km,
        COALESCE(
          (SELECT url FROM listing_images li WHERE li.listing_id = l.id ORDER BY li.is_cover DESC, li.position ASC LIMIT 1),
          'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600&fit=crop'
        ) AS cover_image,
        (SELECT COUNT(*)::int FROM listing_images li WHERE li.listing_id = l.id) AS image_count,
        CASE WHEN $3::uuid IS NOT NULL AND EXISTS (
          SELECT 1 FROM saved_listings sl WHERE sl.user_id = $3::uuid AND sl.listing_id = l.id
        ) THEN TRUE ELSE FALSE END AS is_saved,
        (
          SELECT bc.id FROM boost_campaigns bc
          WHERE bc.listing_id = l.id
            AND bc.status = 'active'
            AND bc.ends_at > NOW()
            AND bc.budget_spent < bc.budget_total
          ORDER BY bc.budget_total DESC LIMIT 1
        ) AS active_campaign_id,
        EXISTS (
          SELECT 1 FROM boost_campaigns bc
          WHERE bc.listing_id = l.id
            AND bc.status = 'active'
            AND bc.ends_at > NOW()
            AND bc.budget_spent < bc.budget_total
        ) AS is_boosted,
        COALESCE((
          SELECT bc.budget_total FROM boost_campaigns bc
          WHERE bc.listing_id = l.id
            AND bc.status = 'active'
            AND bc.ends_at > NOW()
            AND bc.budget_spent < bc.budget_total
          ORDER BY (bc.budget_total / GREATEST(bc.duration_days, 1)) DESC, bc.budget_total DESC LIMIT 1
        ), 0) AS boost_weight,
        COALESCE((
          SELECT ROUND((bc.budget_total / GREATEST(bc.duration_days, 1))::numeric, 2) FROM boost_campaigns bc
          WHERE bc.listing_id = l.id
            AND bc.status = 'active'
            AND bc.ends_at > NOW()
            AND bc.budget_spent < bc.budget_total
          ORDER BY (bc.budget_total / GREATEST(bc.duration_days, 1)) DESC, bc.budget_total DESC LIMIT 1
        ), 0) AS boost_daily_budget
      FROM listings l
      JOIN categories c ON c.id = l.category_id
      JOIN users u ON u.id = l.seller_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY ${orderClause}
      LIMIT $${idx} OFFSET $${idx + 1}
    `;

    params.push(pageLimit, pageOffset);
    const result = await query(sql, params);

    // Registrar impresiones en segundo plano (sin bloquear respuesta)
    const sessionHash = req.user?.id || String(req.headers['x-session-id'] || req.ip || 'anon');
    const items = result.rows;
    if (items.length > 0 && !sellerId) {
      setImmediate(async () => {
        try {
          for (const item of items.slice(0, 20)) {
            if (req.user?.id && item.seller_id === req.user.id) continue;
            const source = item.is_boosted ? 'boosted' : 'organic';
            await query(
              `INSERT INTO listing_events (listing_id, viewer_id, session_hash, event_type, source, campaign_id)
               VALUES ($1, $2, $3, 'impression', $4, $5)`,
              [item.id, req.user?.id || null, sessionHash, source, item.active_campaign_id || null]
            );
            if (item.active_campaign_id) {
              await query(
                `UPDATE boost_campaigns
                 SET impressions_delivered = impressions_delivered + 1,
                     budget_spent = LEAST(budget_total, budget_spent + 0.08),
                     status = CASE WHEN budget_spent + 0.08 >= budget_total THEN 'completed' ELSE status END
                 WHERE id = $1 AND status = 'active'`,
                [item.active_campaign_id]
              );
            }
          }
        } catch {
          // No interrumpir feed si falla el tracking asíncrono
        }
      });
    }

    res.json({ listings: items, total: items.length });
  } catch (err) {
    console.error('Error en GET /listings:', err);
    res.status(500).json({ error: 'Error al cargar el feed de publicaciones.' });
  }
});

// Mis publicaciones (vendedor autenticado)
router.get('/mine', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const result = await query(
      `SELECT l.*,
              c.name AS category_name,
              c.slug AS category_slug,
              COALESCE(
                (SELECT url FROM listing_images li WHERE li.listing_id = l.id ORDER BY li.is_cover DESC, li.position ASC LIMIT 1),
                ''
              ) AS cover_image,
              (SELECT COUNT(*)::int FROM listing_events le WHERE le.listing_id = l.id AND le.event_type = 'impression') AS impressions,
              (SELECT COUNT(*)::int FROM listing_events le WHERE le.listing_id = l.id AND le.event_type = 'click') AS clicks,
              (SELECT COUNT(*)::int FROM saved_listings sl WHERE sl.listing_id = l.id) AS saves,
              (SELECT COUNT(*)::int FROM conversations cv WHERE cv.listing_id = l.id) AS chats_count,
              EXISTS (
                SELECT 1 FROM boost_campaigns bc
                WHERE bc.listing_id = l.id AND bc.status = 'active' AND bc.ends_at > NOW()
              ) AS is_boosted,
              (
                SELECT json_build_object(
                  'id', bc.id,
                  'budget_total', bc.budget_total,
                  'budget_spent', bc.budget_spent,
                  'impressions_delivered', bc.impressions_delivered,
                  'clicks_delivered', bc.clicks_delivered,
                  'ends_at', bc.ends_at,
                  'status', bc.status
                )
                FROM boost_campaigns bc
                WHERE bc.listing_id = l.id AND bc.status = 'active' AND bc.ends_at > NOW()
                ORDER BY bc.created_at DESC LIMIT 1
              ) AS active_boost
       FROM listings l
       JOIN categories c ON c.id = l.category_id
       WHERE l.seller_id = $1 AND l.status != 'deleted'
       ORDER BY l.created_at DESC`,
      [req.user!.id]
    );
    res.json({ listings: result.rows });
  } catch (err) {
    console.error('Error en GET /listings/mine:', err);
    res.status(500).json({ error: 'Error al obtener tus publicaciones.' });
  }
});

// Mis publicaciones guardadas
router.get('/saved', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const result = await query(
      `SELECT l.*,
              c.name AS category_name,
              u.name AS seller_name,
              u.avatar_url AS seller_avatar,
              TRUE AS is_saved,
              COALESCE(
                (SELECT url FROM listing_images li WHERE li.listing_id = l.id ORDER BY li.is_cover DESC, li.position ASC LIMIT 1),
                ''
              ) AS cover_image
       FROM saved_listings sl
       JOIN listings l ON l.id = sl.listing_id
       JOIN categories c ON c.id = l.category_id
       JOIN users u ON u.id = l.seller_id
       WHERE sl.user_id = $1 AND l.status != 'deleted'
       ORDER BY sl.created_at DESC`,
      [req.user!.id]
    );
    res.json({ listings: result.rows });
  } catch (err) {
    console.error('Error en GET /listings/saved:', err);
    res.status(500).json({ error: 'Error al cargar artículos guardados.' });
  }
});

// Perfil público de un vendedor
router.get('/seller/:sellerId', async (req, res: Response) => {
  try {
    const { sellerId } = req.params;
    const sellerRes = await query(
      `SELECT u.id, u.name, u.avatar_url, u.city, u.bio, u.response_rate, u.avg_response_minutes, u.is_verified, u.created_at,
              COALESCE(ROUND(AVG(r.rating)::numeric, 1), 5.0) AS avg_rating,
              COUNT(DISTINCT r.id)::int AS review_count,
              (SELECT COUNT(*)::int FROM listings l WHERE l.seller_id = u.id AND l.status = 'sold') AS sold_count
       FROM users u
       LEFT JOIN reviews r ON r.seller_id = u.id
       WHERE u.id = $1
       GROUP BY u.id`,
      [sellerId]
    );
    if (!sellerRes.rowCount) {
      res.status(404).json({ error: 'Vendedor no encontrado.' });
      return;
    }

    const reviewsRes = await query(
      `SELECT r.*, u.name AS reviewer_name, u.avatar_url AS reviewer_avatar
       FROM reviews r
       JOIN users u ON u.id = r.reviewer_id
       WHERE r.seller_id = $1
       ORDER BY r.created_at DESC LIMIT 20`,
      [sellerId]
    );

    res.json({ seller: sellerRes.rows[0], reviews: reviewsRes.rows });
  } catch (err) {
    res.status(500).json({ error: 'Error al cargar el perfil del vendedor.' });
  }
});

// Detalle de una publicación (registra evento 'click' para estadísticas)
router.get('/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const userLat = req.query.lat ? Number(req.query.lat) : 19.4326;
    const userLng = req.query.lng ? Number(req.query.lng) : -99.1332;

    const result = await query(
      `SELECT l.*,
              c.name AS category_name,
              c.slug AS category_slug,
              c.icon AS category_icon,
              u.name AS seller_name,
              u.avatar_url AS seller_avatar,
              u.city AS seller_city,
              u.bio AS seller_bio,
              u.response_rate AS seller_response_rate,
              u.avg_response_minutes AS seller_avg_response_minutes,
              u.is_verified AS seller_verified,
              u.created_at AS seller_joined_at,
              COALESCE((SELECT ROUND(AVG(r.rating)::numeric, 1) FROM reviews r WHERE r.seller_id = u.id), 5.0) AS seller_rating,
              (SELECT COUNT(*)::int FROM reviews r WHERE r.seller_id = u.id) AS seller_reviews_count,
              haversine_km($2, $3, l.lat, l.lng) AS distance_km,
              CASE WHEN $4::uuid IS NOT NULL AND EXISTS (
                SELECT 1 FROM saved_listings sl WHERE sl.user_id = $4::uuid AND sl.listing_id = l.id
              ) THEN TRUE ELSE FALSE END AS is_saved,
              (SELECT COUNT(*)::int FROM saved_listings sl WHERE sl.listing_id = l.id) AS saves_count,
              (SELECT COUNT(*)::int FROM listing_events le WHERE le.listing_id = l.id AND le.event_type = 'click') AS views_count,
              (
                SELECT bc.id FROM boost_campaigns bc
                WHERE bc.listing_id = l.id AND bc.status = 'active' AND bc.ends_at > NOW() AND bc.budget_spent < bc.budget_total
                ORDER BY bc.budget_total DESC LIMIT 1
              ) AS active_campaign_id,
              EXISTS (
                SELECT 1 FROM boost_campaigns bc
                WHERE bc.listing_id = l.id AND bc.status = 'active' AND bc.ends_at > NOW() AND bc.budget_spent < bc.budget_total
              ) AS is_boosted
       FROM listings l
       JOIN categories c ON c.id = l.category_id
       JOIN users u ON u.id = l.seller_id
       WHERE l.id = $1 AND l.status != 'deleted'`,
      [id, userLat, userLng, req.user?.id || null]
    );

    if (!result.rowCount) {
      res.status(404).json({ error: 'Publicación no encontrada.' });
      return;
    }

    const listing = result.rows[0];
    const isOwner = Boolean(req.user?.id && listing.seller_id === req.user.id);
    if (listing.moderation_status && listing.moderation_status !== 'approved' && !isOwner) {
      res.status(404).json({ error: 'Esta publicación se encuentra en revisión por políticas de seguridad.' });
      return;
    }

    const imagesRes = await query(
      `SELECT id, url, position, is_cover FROM listing_images WHERE listing_id = $1 ORDER BY is_cover DESC, position ASC`,
      [id]
    );

    // Registrar clic/vista de detalle si el visitante no es el propio vendedor
    if (!req.user || req.user.id !== listing.seller_id) {
      const source = listing.is_boosted ? 'boosted' : 'organic';
      const sessionHash = req.user?.id || String(req.headers['x-session-id'] || req.ip || 'anon');
      await query(
        `INSERT INTO listing_events (listing_id, viewer_id, session_hash, event_type, source, campaign_id)
         VALUES ($1, $2, $3, 'click', $4, $5)`,
        [listing.id, req.user?.id || null, sessionHash, source, listing.active_campaign_id || null]
      );
      if (listing.active_campaign_id) {
        await query(
          `UPDATE boost_campaigns
           SET clicks_delivered = clicks_delivered + 1,
               budget_spent = LEAST(budget_total, budget_spent + 0.85),
               status = CASE WHEN budget_spent + 0.85 >= budget_total THEN 'completed' ELSE status END
           WHERE id = $1 AND status = 'active'`,
          [listing.active_campaign_id]
        );
      }
    }

    res.json({ listing: { ...listing, images: imagesRes.rows } });
  } catch (err) {
    console.error('Error en GET /listings/:id:', err);
    res.status(500).json({ error: 'Error al cargar el detalle de la publicación.' });
  }
});

// Crear nueva publicación con múltiples fotos (multipart/form-data)
router.post(
  '/',
  requireAuth,
  uploadListingImages.array('images', 10),
  async (req: AuthRequest, res: Response) => {
    try {
      const {
        title,
        price = '0',
        is_free = 'false',
        currency = 'MXN',
        category_id,
        listing_type = 'item',
        condition = 'used_good',
        description = '',
        brand = '',
        tags = '[]',
        availability = 'single',
        stock_qty = '1',
        delivery_options = '{}',
        extra_attributes = '{}',
        hide_from_friends = 'false',
        city = 'Ciudad de México',
        neighborhood = '',
        lat = '19.4326',
        lng = '-99.1332',
        cover_index = '0',
        external_images = '[]',
      } = req.body;

      if (!title || String(title).trim().length < 3) {
        res.status(400).json({ error: 'El título debe tener al menos 3 caracteres.' });
        return;
      }

      const isFreeBool = is_free === true || is_free === 'true';
      const parsedPrice = isFreeBool ? 0 : Math.max(0, Number(price) || 0);
      const parsedTags: string[] = typeof tags === 'string' ? JSON.parse(tags || '[]') : Array.isArray(tags) ? tags : [];
      const parsedDelivery = typeof delivery_options === 'string' ? JSON.parse(delivery_options || '{}') : delivery_options;
      const parsedExtra = typeof extra_attributes === 'string' ? JSON.parse(extra_attributes || '{}') : extra_attributes;
      const parsedExternalImages: string[] =
        typeof external_images === 'string' ? JSON.parse(external_images || '[]') : [];

      const files = (req.files as Express.Multer.File[]) || [];
      const imageUrls = [
        ...files.map((f) => `/uploads/listings/${f.filename}`),
        ...parsedExternalImages.filter((u) => typeof u === 'string' && u.startsWith('http')),
      ];

      // Revisión automática del Bot Antifraude (PublicStore Guard)
      const dupRes = await query(
        `SELECT COUNT(*)::int AS c FROM listings
         WHERE seller_id = $1 AND LOWER(TRIM(title)) = LOWER($2)
           AND status != 'deleted' AND created_at >= NOW() - INTERVAL '24 hours'`,
        [req.user!.id, String(title).trim()]
      );
      const evaluation = evaluateListingForFraud({
        title: String(title).trim(),
        description: String(description).trim(),
        price: parsedPrice,
        is_free: isFreeBool,
        listing_type,
        brand: String(brand).trim(),
        imageCount: imageUrls.length,
        duplicateRecentCount: Number(dupRes.rows[0]?.c || 0),
      });

      const initialStatus = evaluation.status === 'approved' ? 'active' : 'paused';

      const inserted = await query(
        `INSERT INTO listings (
           seller_id, category_id, listing_type, title, price, is_free, currency,
           condition, description, brand, tags, availability, stock_qty,
           delivery_options, extra_attributes, hide_from_friends,
           city, neighborhood, lat, lng, status,
           moderation_status, fraud_score, moderation_flags, moderation_summary, moderated_at
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,
           $22,$23,$24::jsonb,$25,NOW()
         ) RETURNING *`,
        [
          req.user!.id,
          Number(category_id) || 4,
          listing_type,
          String(title).trim(),
          parsedPrice,
          isFreeBool,
          currency,
          condition,
          String(description).trim(),
          String(brand).trim(),
          parsedTags.map((t) => String(t).trim().toLowerCase()).filter(Boolean).slice(0, 10),
          availability,
          Math.max(1, Number(stock_qty) || 1),
          JSON.stringify(parsedDelivery),
          JSON.stringify(parsedExtra),
          hide_from_friends === true || hide_from_friends === 'true',
          city,
          neighborhood,
          Number(lat) || 19.4326,
          Number(lng) || -99.1332,
          initialStatus,
          evaluation.status,
          evaluation.score,
          JSON.stringify(evaluation.flags),
          evaluation.summary,
        ]
      );

      const listing = inserted.rows[0];
      const coverIdx = Math.max(0, Number(cover_index) || 0);

      const savedImages = [];
      for (let i = 0; i < imageUrls.length; i++) {
        const imgRes = await query(
          `INSERT INTO listing_images (listing_id, url, position, is_cover)
           VALUES ($1, $2, $3, $4) RETURNING *`,
          [listing.id, imageUrls[i], i, i === coverIdx]
        );
        savedImages.push(imgRes.rows[0]);
      }

      if (evaluation.status !== 'approved') {
        await createAndEmitNotification({
          userId: req.user!.id,
          type: 'system',
          title:
            evaluation.status === 'rejected'
              ? 'Publicación bloqueada por políticas'
              : 'Publicación en revisión antifraude',
          body: `"${listing.title}" fue detenida por PublicStore Guard (riesgo ${evaluation.score}/100). Revísala en Tus publicaciones.`,
          link: '/seller/listings',
        }).catch(() => {});
      }

      emitMarketplaceSync({ action: 'created', listingId: listing.id });
      emitUserSync(req.user!.id, { scope: 'listings' });

      res.status(201).json({ listing: { ...listing, images: savedImages }, moderation: evaluation });
    } catch (err) {
      console.error('Error en POST /listings:', err);
      res.status(500).json({ error: 'Error al crear la publicación.' });
    }
  }
);

// Actualizar publicación
router.put(
  '/:id',
  requireAuth,
  uploadListingImages.array('images', 10),
  async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;
      const existing = await query('SELECT seller_id FROM listings WHERE id = $1', [id]);
      if (!existing.rowCount) {
        res.status(404).json({ error: 'Publicación no encontrada.' });
        return;
      }
      if (existing.rows[0].seller_id !== req.user!.id) {
        res.status(403).json({ error: 'No tienes permiso para editar esta publicación.' });
        return;
      }

      const {
        title,
        price,
        is_free,
        category_id,
        condition,
        description,
        brand,
        city,
        neighborhood,
        lat,
        lng,
        status,
      } = req.body;

      const updated = await query(
        `UPDATE listings
         SET title = COALESCE($1, title),
             price = COALESCE($2, price),
             is_free = COALESCE($3, is_free),
             category_id = COALESCE($4, category_id),
             condition = COALESCE($5, condition),
             description = COALESCE($6, description),
             brand = COALESCE($7, brand),
             city = COALESCE($8, city),
             neighborhood = COALESCE($9, neighborhood),
             lat = COALESCE($10, lat),
             lng = COALESCE($11, lng),
             status = COALESCE($12, status),
             updated_at = NOW()
         WHERE id = $13
         RETURNING *`,
        [
          title || null,
          price !== undefined ? Number(price) : null,
          is_free !== undefined ? is_free === true || is_free === 'true' : null,
          category_id ? Number(category_id) : null,
          condition || null,
          description !== undefined ? description : null,
          brand !== undefined ? brand : null,
          city || null,
          neighborhood !== undefined ? neighborhood : null,
          lat ? Number(lat) : null,
          lng ? Number(lng) : null,
          status || null,
          id,
        ]
      );

      const files = (req.files as Express.Multer.File[]) || [];
      if (files.length > 0) {
        const countRes = await query('SELECT COUNT(*)::int AS c FROM listing_images WHERE listing_id = $1', [id]);
        let pos = countRes.rows[0].c;
        for (const f of files) {
          await query(
            `INSERT INTO listing_images (listing_id, url, position, is_cover) VALUES ($1, $2, $3, $4)`,
            [id, `/uploads/listings/${f.filename}`, pos, pos === 0]
          );
          pos++;
        }
      }

      // Re-evaluación automática con PublicStore Guard al editar
      const currentItem = updated.rows[0];
      const imgCountRes = await query('SELECT COUNT(*)::int AS c FROM listing_images WHERE listing_id = $1', [id]);
      const repCountRes = await query('SELECT COUNT(*)::int AS c FROM listing_reports WHERE listing_id = $1', [id]);
      const evaluation = evaluateListingForFraud({
        title: currentItem.title,
        description: currentItem.description,
        price: Number(currentItem.price) || 0,
        is_free: Boolean(currentItem.is_free),
        listing_type: currentItem.listing_type,
        brand: currentItem.brand,
        imageCount: Number(imgCountRes.rows[0]?.c || 0),
        reportsCount: Number(repCountRes.rows[0]?.c || 0),
      });

      const resolvedStatus =
        evaluation.status === 'approved'
          ? currentItem.status === 'paused'
            ? 'active'
            : currentItem.status
          : currentItem.status === 'sold'
            ? 'sold'
            : 'paused';

      const moderatedRes = await query(
        `UPDATE listings
         SET moderation_status = $1,
             fraud_score = $2,
             moderation_flags = $3::jsonb,
             moderation_summary = $4,
             moderated_at = NOW(),
             status = $5
         WHERE id = $6
         RETURNING *`,
        [
          evaluation.status,
          evaluation.score,
          JSON.stringify(evaluation.flags),
          evaluation.summary,
          resolvedStatus,
          id,
        ]
      );

      emitMarketplaceSync({ action: 'updated', listingId: String(id) });
      emitUserSync(req.user!.id, { scope: 'listings' });

      res.json({ listing: moderatedRes.rows[0], moderation: evaluation });
    } catch (err) {
      console.error('Error en PUT /listings/:id:', err);
      res.status(500).json({ error: 'Error al actualizar la publicación.' });
    }
  }
);

// Re-escanear una publicación individual con PublicStore Guard
router.post('/:id/rescan', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const itemRes = await query(
      `SELECT l.*,
              (SELECT COUNT(*)::int FROM listing_images li WHERE li.listing_id = l.id) AS image_count,
              (SELECT COUNT(*)::int FROM listing_reports lr WHERE lr.listing_id = l.id) AS reports_count
       FROM listings l WHERE l.id = $1`,
      [id]
    );
    if (!itemRes.rowCount) {
      res.status(404).json({ error: 'Publicación no encontrada.' });
      return;
    }
    const l = itemRes.rows[0];
    if (l.seller_id !== req.user!.id) {
      res.status(403).json({ error: 'No autorizado.' });
      return;
    }

    const evaluation = evaluateListingForFraud({
      title: l.title,
      description: l.description,
      price: Number(l.price) || 0,
      is_free: Boolean(l.is_free),
      listing_type: l.listing_type,
      brand: l.brand,
      imageCount: Number(l.image_count) || 0,
      reportsCount: Number(l.reports_count) || 0,
    });

    const nextStatus =
      evaluation.status === 'approved'
        ? l.status === 'paused'
          ? 'active'
          : l.status
        : l.status === 'sold'
          ? 'sold'
          : 'paused';

    const updated = await query(
      `UPDATE listings
       SET moderation_status = $1,
           fraud_score = $2,
           moderation_flags = $3::jsonb,
           moderation_summary = $4,
           moderated_at = NOW(),
           status = $5
       WHERE id = $6
       RETURNING *`,
      [evaluation.status, evaluation.score, JSON.stringify(evaluation.flags), evaluation.summary, nextStatus, id]
    );

    res.json({ listing: updated.rows[0], moderation: evaluation });
  } catch (err) {
    console.error('Error en POST /listings/:id/rescan:', err);
    res.status(500).json({ error: 'Error al re-escanear la publicación.' });
  }
});

// Reportar una publicación por posible fraude (dispara re-evaluación automática del Bot)
router.post('/:id/report', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const reason = String(req.body?.reason || 'Posible fraude o estafa').slice(0, 80);
    const details = String(req.body?.details || '').slice(0, 500);

    const itemRes = await query(
      `SELECT l.*,
              (SELECT COUNT(*)::int FROM listing_images li WHERE li.listing_id = l.id) AS image_count
       FROM listings l WHERE l.id = $1 AND l.status != 'deleted'`,
      [id]
    );
    if (!itemRes.rowCount) {
      res.status(404).json({ error: 'Publicación no encontrada.' });
      return;
    }
    const l = itemRes.rows[0];
    if (l.seller_id === req.user!.id) {
      res.status(400).json({ error: 'No puedes reportar tu propia publicación.' });
      return;
    }

    await query(
      `INSERT INTO listing_reports (listing_id, reporter_id, reason, details)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (listing_id, reporter_id)
       DO UPDATE SET reason = EXCLUDED.reason, details = EXCLUDED.details, created_at = NOW()`,
      [id, req.user!.id, reason, details]
    );

    const repCountRes = await query('SELECT COUNT(*)::int AS c FROM listing_reports WHERE listing_id = $1', [id]);
    const reportsCount = Number(repCountRes.rows[0]?.c || 1);

    const evaluation = evaluateListingForFraud({
      title: l.title,
      description: l.description,
      price: Number(l.price) || 0,
      is_free: Boolean(l.is_free),
      listing_type: l.listing_type,
      brand: l.brand,
      imageCount: Number(l.image_count) || 0,
      reportsCount,
    });

    if (evaluation.status !== 'approved') {
      await query(
        `UPDATE listings
         SET moderation_status = $1,
             fraud_score = $2,
             moderation_flags = $3::jsonb,
             moderation_summary = $4,
             moderated_at = NOW(),
             status = CASE WHEN status = 'sold' THEN 'sold' ELSE 'paused' END
         WHERE id = $5`,
        [evaluation.status, evaluation.score, JSON.stringify(evaluation.flags), evaluation.summary, id]
      );

      await createAndEmitNotification({
        userId: l.seller_id,
        type: 'system',
        title: 'Publicación pausada por reportes de fraude',
        body: `PublicStore Guard pausó "${l.title}" para revisión tras recibir reportes de la comunidad.`,
        link: '/seller/listings',
      }).catch(() => {});
    }

    res.json({
      ok: true,
      reports_count: reportsCount,
      moderation_status: evaluation.status,
      message:
        evaluation.status !== 'approved'
          ? 'Gracias por tu reporte. PublicStore Guard puso esta publicación en revisión automáticamente.'
          : 'Gracias por reportar. PublicStore Guard registró tu reporte y mantiene esta publicación bajo vigilancia.',
    });
  } catch (err) {
    console.error('Error en POST /listings/:id/report:', err);
    res.status(500).json({ error: 'No se pudo enviar el reporte.' });
  }
});

// Obtener las personas que se pusieron en contacto por una publicación (para elegir a quién se vendió)
router.get('/:id/contacts', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const owns = await query('SELECT seller_id FROM listings WHERE id = $1', [id]);
    if (!owns.rowCount || owns.rows[0].seller_id !== req.user!.id) {
      res.status(403).json({ error: 'No autorizado.' });
      return;
    }

    const contactsRes = await query(
      `SELECT c.id AS conversation_id,
              c.buyer_id,
              u.name AS buyer_name,
              u.avatar_url AS buyer_avatar,
              c.last_message_preview,
              c.last_message_at
       FROM conversations c
       JOIN users u ON u.id = c.buyer_id
       WHERE c.listing_id = $1
       ORDER BY c.last_message_at DESC`,
      [id]
    );

    const contacts = contactsRes.rows.map((r) => ({
      ...r,
      last_message_preview: decryptChatText(r.last_message_preview),
    }));

    res.json({ contacts });
  } catch (err) {
    console.error('Error en GET /listings/:id/contacts:', err);
    res.status(500).json({ error: 'No se pudieron cargar los contactos de esta publicación.' });
  }
});

// Cambiar estado rápido (Vendido con comprador / Pendiente / Activo / Pausado / Eliminado) o Renovar
router.patch('/:id/status', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { status, renew, sold_to_buyer_id, sold_channel } = req.body;

    const existing = await query('SELECT seller_id, title FROM listings WHERE id = $1', [id]);
    if (!existing.rowCount || existing.rows[0].seller_id !== req.user!.id) {
      res.status(403).json({ error: 'No autorizado.' });
      return;
    }

    if (renew) {
      const resRenew = await query(
        `UPDATE listings SET renewed_at = NOW(), status = 'active', sold_to_buyer_id = NULL, sold_channel = NULL, sold_at = NULL, updated_at = NOW() WHERE id = $1 RETURNING *`,
        [id]
      );
      res.json({ listing: resRenew.rows[0] });
      return;
    }

    const allowed = ['active', 'pending', 'sold', 'paused', 'deleted'];
    if (!allowed.includes(status)) {
      res.status(400).json({ error: 'Estado inválido.' });
      return;
    }

    let updated;
    if (status === 'sold') {
      const channel =
        sold_to_buyer_id
          ? 'platform_contact'
          : ['platform_contact', 'outside', 'unspecified'].includes(sold_channel)
            ? sold_channel
            : 'unspecified';

      updated = await query(
        `UPDATE listings
         SET status = 'sold',
             sold_to_buyer_id = $1,
             sold_channel = $2,
             sold_at = NOW(),
             updated_at = NOW()
         WHERE id = $3
         RETURNING *`,
        [sold_to_buyer_id || null, channel, id]
      );

      if (sold_to_buyer_id) {
        await createAndEmitNotification({
          userId: sold_to_buyer_id,
          type: 'system',
          title: '¡Compra confirmada!',
          body: `El vendedor marcó "${existing.rows[0].title}" como vendido para ti. ¡Ya puedes calificar tu experiencia!`,
          link: `/item/${id}`,
        }).catch(() => {});
      }
    } else if (status === 'active') {
      const modCheck = await query('SELECT moderation_status FROM listings WHERE id = $1', [id]);
      const currentMod = modCheck.rows[0]?.moderation_status;
      if (currentMod && currentMod !== 'approved') {
        res.status(400).json({
          error: 'Esta publicación está retenida por PublicStore Guard. Edítala para cumplir nuestras políticas antes de activarla.',
        });
        return;
      }
      updated = await query(
        `UPDATE listings
         SET status = 'active',
             sold_to_buyer_id = NULL,
             sold_channel = NULL,
             sold_at = NULL,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [id]
      );
    } else {
      updated = await query(
        `UPDATE listings SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
        [status, id]
      );
    }

    if (status === 'sold' || status === 'deleted') {
      await query(
        `UPDATE boost_campaigns SET status = 'completed' WHERE listing_id = $1 AND status = 'active'`,
        [id]
      );
    }

    emitMarketplaceSync({ action: status === 'deleted' ? 'deleted' : 'status', listingId: String(id) });
    emitUserSync(req.user!.id, { scope: 'listings' });

    res.json({ listing: updated.rows[0] });
  } catch (err) {
    console.error('Error en PATCH /listings/:id/status:', err);
    res.status(500).json({ error: 'No se pudo actualizar el estado.' });
  }
});

// Guardar / quitar de favoritos (registra evento 'save')
router.post('/:id/save', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const exists = await query(
      'SELECT 1 FROM saved_listings WHERE user_id = $1 AND listing_id = $2',
      [req.user!.id, id]
    );

    if (exists.rowCount && exists.rowCount > 0) {
      await query('DELETE FROM saved_listings WHERE user_id = $1 AND listing_id = $2', [req.user!.id, id]);
      emitUserSync(req.user!.id, { scope: 'saved' });
      res.json({ saved: false });
      return;
    }

    await query('INSERT INTO saved_listings (user_id, listing_id) VALUES ($1, $2)', [req.user!.id, id]);

    const cmp = await query(
      `SELECT id FROM boost_campaigns WHERE listing_id = $1 AND status = 'active' AND ends_at > NOW() LIMIT 1`,
      [id]
    );
    await query(
      `INSERT INTO listing_events (listing_id, viewer_id, session_hash, event_type, source, campaign_id)
       VALUES ($1, $2, $3, 'save', $4, $5)`,
      [id, req.user!.id, req.user!.id, cmp.rowCount ? 'boosted' : 'organic', cmp.rows[0]?.id || null]
    );

    emitUserSync(req.user!.id, { scope: 'saved' });
    res.json({ saved: true });
  } catch (err) {
    res.status(500).json({ error: 'Error al guardar publicación.' });
  }
});

// Registrar evento de compartir
router.post('/:id/share', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    await query(
      `INSERT INTO listing_events (listing_id, viewer_id, session_hash, event_type, source)
       VALUES ($1, $2, $3, 'share', 'organic')`,
      [id, req.user?.id || null, req.user?.id || String(req.ip || 'anon')]
    );
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Error al registrar compartido.' });
  }
});

// Dejar calificación al vendedor
router.post('/:id/reviews', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const rating = Number(req.body.rating);
    const comment = String(req.body.comment || '').trim();

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      res.status(400).json({ error: 'La calificación debe estar entre 1 y 5 estrellas.' });
      return;
    }

    const listingRes = await query('SELECT seller_id, title FROM listings WHERE id = $1', [id]);
    if (!listingRes.rowCount) {
      res.status(404).json({ error: 'Publicación no encontrada.' });
      return;
    }

    const sellerId = listingRes.rows[0].seller_id;
    if (sellerId === req.user!.id) {
      res.status(400).json({ error: 'No puedes calificarte a ti mismo.' });
      return;
    }

    const inserted = await query(
      `INSERT INTO reviews (listing_id, reviewer_id, seller_id, reviewee_id, reviewee_role, rating, comment)
       VALUES ($1, $2, $3, $3, 'seller', $4, $5)
       ON CONFLICT (listing_id, reviewer_id, reviewee_id)
       DO UPDATE SET rating = EXCLUDED.rating, comment = EXCLUDED.comment, created_at = NOW()
       RETURNING *`,
      [id, req.user!.id, sellerId, rating, comment]
    );

    await createAndEmitNotification({
      userId: sellerId,
      type: 'review',
      title: 'Nueva calificación recibida',
      body: `${req.user!.name} te calificó con ${rating}★ en "${listingRes.rows[0].title}"`,
      link: '/seller/listings',
    });

    emitUserSync(sellerId, { scope: 'profile' });
    emitUserSync(req.user!.id, { scope: 'profile' });

    res.status(201).json({ review: inserted.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'No se pudo guardar la calificación.' });
  }
});

export default router;
