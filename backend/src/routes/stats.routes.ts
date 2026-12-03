import { Router, Response } from 'express';
import { query } from '../config/db';
import { AuthRequest, requireAuth } from '../middleware/auth';

const router = Router();

// Estadísticas completas del vendedor (estilo Facebook Marketplace Insights)
router.get('/seller', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const days = [7, 14, 30].includes(Number(req.query.days)) ? Number(req.query.days) : 14;
    const sellerId = req.user!.id;

    // 1. KPIs del periodo actual vs periodo anterior
    const kpiQuery = `
      WITH current_period AS (
        SELECT le.*
        FROM listing_events le
        JOIN listings l ON l.id = le.listing_id
        WHERE l.seller_id = $1
          AND le.created_at >= NOW() - ($2::int * INTERVAL '1 day')
      ),
      prev_period AS (
        SELECT le.*
        FROM listing_events le
        JOIN listings l ON l.id = le.listing_id
        WHERE l.seller_id = $1
          AND le.created_at >= NOW() - ($2::int * 2 * INTERVAL '1 day')
          AND le.created_at < NOW() - ($2::int * INTERVAL '1 day')
      )
      SELECT
        -- Periodo actual
        (SELECT COUNT(*)::int FROM current_period WHERE event_type = 'impression') AS impressions,
        (SELECT COUNT(*)::int FROM current_period WHERE event_type = 'impression' AND source = 'organic') AS organic_impressions,
        (SELECT COUNT(*)::int FROM current_period WHERE event_type = 'impression' AND source = 'boosted') AS boosted_impressions,
        (SELECT COUNT(DISTINCT session_hash)::int FROM current_period WHERE event_type IN ('impression', 'click')) AS total_reach,
        (SELECT COUNT(DISTINCT session_hash)::int FROM current_period WHERE event_type IN ('impression', 'click') AND source = 'organic') AS organic_reach,
        (SELECT COUNT(DISTINCT session_hash)::int FROM current_period WHERE event_type IN ('impression', 'click') AND source = 'boosted') AS boosted_reach,
        (SELECT COUNT(*)::int FROM current_period WHERE event_type = 'click') AS clicks,
        (SELECT COUNT(*)::int FROM current_period WHERE event_type = 'save') AS saves,
        (SELECT COUNT(*)::int FROM current_period WHERE event_type = 'share') AS shares,
        (SELECT COUNT(*)::int FROM current_period WHERE event_type = 'message_start') AS messages_started,
        -- Periodo anterior (para delta %)
        (SELECT COUNT(*)::int FROM prev_period WHERE event_type = 'impression') AS prev_impressions,
        (SELECT COUNT(DISTINCT session_hash)::int FROM prev_period WHERE event_type IN ('impression', 'click')) AS prev_reach,
        (SELECT COUNT(*)::int FROM prev_period WHERE event_type = 'click') AS prev_clicks,
        (SELECT COUNT(*)::int FROM prev_period WHERE event_type = 'save') AS prev_saves,
        (SELECT COUNT(*)::int FROM prev_period WHERE event_type = 'message_start') AS prev_messages_started
    `;

    const kpiRes = await query(kpiQuery, [sellerId, days]);
    const kpi = kpiRes.rows[0];

    const calcDelta = (curr: number, prev: number) => {
      if (prev === 0) return curr > 0 ? 100 : 0;
      return Math.round(((curr - prev) / prev) * 100);
    };

    // 2. Serie diaria para gráficas (Chart.js)
    const seriesRes = await query(
      `WITH dates AS (
         SELECT generate_series(
           CURRENT_DATE - ($2::int - 1),
           CURRENT_DATE,
           INTERVAL '1 day'
         )::date AS day
       ),
       ev AS (
         SELECT DATE(le.created_at) AS day, le.event_type, le.source, le.session_hash
         FROM listing_events le
         JOIN listings l ON l.id = le.listing_id
         WHERE l.seller_id = $1
           AND le.created_at >= CURRENT_DATE - ($2::int - 1)
       )
       SELECT
         TO_CHAR(d.day, 'YYYY-MM-DD') AS date,
         TO_CHAR(d.day, 'DD Mon') AS label,
         COUNT(ev.event_type) FILTER (WHERE ev.event_type = 'impression' AND ev.source = 'organic')::int AS organic_impressions,
         COUNT(ev.event_type) FILTER (WHERE ev.event_type = 'impression' AND ev.source = 'boosted')::int AS boosted_impressions,
         COUNT(ev.event_type) FILTER (WHERE ev.event_type = 'click')::int AS clicks,
         COUNT(ev.event_type) FILTER (WHERE ev.event_type = 'save')::int AS saves,
         COUNT(ev.event_type) FILTER (WHERE ev.event_type = 'message_start')::int AS messages,
         COUNT(DISTINCT ev.session_hash) FILTER (WHERE ev.event_type IN ('impression', 'click'))::int AS reach
       FROM dates d
       LEFT JOIN ev ON ev.day = d.day
       GROUP BY d.day
       ORDER BY d.day ASC`,
      [sellerId, days]
    );

    // 3. Desglose por publicación
    const perListingRes = await query(
      `SELECT l.id, l.title, l.price, l.is_free, l.status, l.created_at,
              COALESCE(
                (SELECT url FROM listing_images li WHERE li.listing_id = l.id ORDER BY li.is_cover DESC, li.position ASC LIMIT 1),
                ''
              ) AS cover_image,
              COUNT(le.id) FILTER (WHERE le.event_type = 'impression' AND le.created_at >= NOW() - ($2::int * INTERVAL '1 day'))::int AS impressions,
              COUNT(le.id) FILTER (WHERE le.event_type = 'impression' AND le.source = 'boosted' AND le.created_at >= NOW() - ($2::int * INTERVAL '1 day'))::int AS boosted_impressions,
              COUNT(DISTINCT le.session_hash) FILTER (WHERE le.event_type IN ('impression','click') AND le.created_at >= NOW() - ($2::int * INTERVAL '1 day'))::int AS reach,
              COUNT(le.id) FILTER (WHERE le.event_type = 'click' AND le.created_at >= NOW() - ($2::int * INTERVAL '1 day'))::int AS clicks,
              COUNT(le.id) FILTER (WHERE le.event_type = 'save' AND le.created_at >= NOW() - ($2::int * INTERVAL '1 day'))::int AS saves,
              COUNT(le.id) FILTER (WHERE le.event_type = 'message_start' AND le.created_at >= NOW() - ($2::int * INTERVAL '1 day'))::int AS chats,
              EXISTS (
                SELECT 1 FROM boost_campaigns bc WHERE bc.listing_id = l.id AND bc.status = 'active' AND bc.ends_at > NOW()
              ) AS is_boosted
       FROM listings l
       LEFT JOIN listing_events le ON le.listing_id = l.id
       WHERE l.seller_id = $1 AND l.status != 'deleted'
       GROUP BY l.id
       ORDER BY clicks DESC, impressions DESC`,
      [sellerId, days]
    );

    // 4. Resumen de cuenta, contactos y ventas confirmadas (contactos vs. por fuera)
    const summaryRes = await query(
      `SELECT
         (SELECT COUNT(*)::int FROM listings WHERE seller_id = $1 AND status = 'active') AS active_listings,
         (SELECT COUNT(*)::int FROM listings WHERE seller_id = $1 AND status = 'sold') AS sold_listings,
         (SELECT COUNT(*)::int FROM listings WHERE seller_id = $1 AND status = 'sold' AND sold_channel = 'platform_contact') AS sold_to_contacts,
         (SELECT COUNT(*)::int FROM listings WHERE seller_id = $1 AND status = 'sold' AND sold_channel = 'outside') AS sold_outside,
         (SELECT COUNT(DISTINCT buyer_id)::int FROM conversations WHERE seller_id = $1) AS total_contacts,
         (SELECT COALESCE(SUM(budget_total), 0)::numeric(12,2) FROM boost_campaigns WHERE seller_id = $1) AS total_boost_invested,
         (SELECT COALESCE(SUM(budget_spent), 0)::numeric(12,2) FROM boost_campaigns WHERE seller_id = $1) AS total_boost_spent,
         (SELECT COUNT(*)::int FROM boost_campaigns WHERE seller_id = $1 AND status = 'active' AND ends_at > NOW()) AS active_campaigns,
         (SELECT response_rate FROM users WHERE id = $1) AS response_rate,
         (SELECT COALESCE(ROUND(AVG(rating)::numeric, 1), 5.0) FROM reviews WHERE seller_id = $1) AS avg_rating`,
      [sellerId]
    );

    const ctr =
      kpi.impressions > 0 ? Number(((kpi.clicks / kpi.impressions) * 100).toFixed(1)) : 0;
    const chatRate =
      kpi.clicks > 0 ? Number(((kpi.messages_started / kpi.clicks) * 100).toFixed(1)) : 0;

    res.json({
      days,
      kpis: {
        impressions: kpi.impressions,
        organic_impressions: kpi.organic_impressions,
        boosted_impressions: kpi.boosted_impressions,
        impressions_delta: calcDelta(kpi.impressions, kpi.prev_impressions),
        total_reach: kpi.total_reach,
        organic_reach: kpi.organic_reach,
        boosted_reach: kpi.boosted_reach,
        reach_delta: calcDelta(kpi.total_reach, kpi.prev_reach),
        clicks: kpi.clicks,
        clicks_delta: calcDelta(kpi.clicks, kpi.prev_clicks),
        saves: kpi.saves,
        saves_delta: calcDelta(kpi.saves, kpi.prev_saves),
        shares: kpi.shares,
        messages_started: kpi.messages_started,
        messages_delta: calcDelta(kpi.messages_started, kpi.prev_messages_started),
        ctr,
        chat_rate: chatRate,
      },
      summary: summaryRes.rows[0],
      daily_series: seriesRes.rows,
      listings_performance: perListingRes.rows,
    });
  } catch (err) {
    console.error('Error en GET /stats/seller:', err);
    res.status(500).json({ error: 'Error al calcular las estadísticas del vendedor.' });
  }
});

export default router;
