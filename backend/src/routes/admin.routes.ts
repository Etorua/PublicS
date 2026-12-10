import { Router, Response } from 'express';
import { query } from '../config/db';
import { AuthRequest, requireAdmin } from '../middleware/auth';
import { logSecurityAudit } from '../middleware/security';
import { createAndEmitNotification } from '../sockets/chat.socket';

const router = Router();

// Pulso completo del mercado, ingresos fiscales, moderación y ciberseguridad (solo Admin)
router.get('/overview', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const days = Math.min(90, Math.max(7, Number(req.query.days) || 14));

    const [
      usersKpi,
      listingsKpi,
      revenueKpi,
      topCategories,
      topCities,
      dailySeries,
      moderationQueue,
      recentPayments,
      auditLogs,
      trafficKpis,
      trafficDaily,
      trafficSources,
      trafficDevices,
      trafficTopPages,
    ] = await Promise.all([
      query(`
        SELECT
          COUNT(*)::int AS total_users,
          COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::int AS new_users_7d,
          COUNT(*) FILTER (WHERE is_suspended = TRUE)::int AS suspended_users,
          COALESCE(SUM(wallet_balance), 0)::numeric(12,2) AS total_ad_credit_balance
        FROM users WHERE COALESCE(is_guest, FALSE) = FALSE
      `),
      query(`
        SELECT
          COUNT(*) FILTER (WHERE status != 'deleted')::int AS total_listings,
          COUNT(*) FILTER (WHERE status = 'active' AND COALESCE(moderation_status, 'approved') = 'approved')::int AS active_listings,
          COUNT(*) FILTER (WHERE status = 'sold')::int AS sold_listings,
          COUNT(*) FILTER (WHERE status = 'sold' AND sold_channel = 'platform_contact')::int AS sold_in_platform,
          COUNT(*) FILTER (WHERE moderation_status = 'under_review' AND status != 'deleted')::int AS under_review_count,
          COUNT(*) FILTER (WHERE moderation_status = 'rejected' AND status != 'deleted')::int AS rejected_count,
          (SELECT COUNT(*)::int FROM conversations) AS total_conversations,
          (SELECT COUNT(*)::int FROM boost_campaigns WHERE status = 'active' AND ends_at > NOW()) AS active_boosts
        FROM listings
      `),
      query(`
        SELECT
          COUNT(*)::int AS total_transactions,
          COALESCE(SUM(amount), 0)::numeric(12,2) AS gross_revenue_mxn,
          COALESCE(SUM(COALESCE(subtotal_mxn, ROUND(amount / 1.16, 2))), 0)::numeric(12,2) AS net_subtotal_mxn,
          COALESCE(SUM(COALESCE(iva_mxn, ROUND(amount - (amount / 1.16), 2))), 0)::numeric(12,2) AS iva_collected_mxn,
          COUNT(*) FILTER (WHERE cfdi_status = 'requested')::int AS cfdi_pending_count
        FROM payment_transactions
        WHERE status = 'paid'
      `),
      query(`
        SELECT
          c.name,
          c.slug,
          COUNT(DISTINCT l.id) FILTER (WHERE l.status = 'active' AND COALESCE(l.moderation_status,'approved')='approved')::int AS active_count,
          COUNT(DISTINCT l.id) FILTER (WHERE l.status = 'sold')::int AS sold_count,
          COUNT(DISTINCT conv.id)::int AS chats_count,
          COUNT(DISTINCT le.id) FILTER (WHERE le.event_type = 'click')::int AS clicks_count
        FROM categories c
        LEFT JOIN listings l ON l.category_id = c.id AND l.status != 'deleted'
        LEFT JOIN conversations conv ON conv.listing_id = l.id
        LEFT JOIN listing_events le ON le.listing_id = l.id AND le.created_at >= NOW() - ($1::int * INTERVAL '1 day')
        GROUP BY c.id
        ORDER BY (COUNT(DISTINCT conv.id) * 5 + COUNT(DISTINCT le.id) + COUNT(DISTINCT l.id) * 2) DESC
        LIMIT 8
      `, [days]),
      query(`
        SELECT
          COALESCE(NULLIF(TRIM(city), ''), 'Sin ciudad') AS city,
          COUNT(*)::int AS listings_count,
          COUNT(*) FILTER (WHERE status = 'sold')::int AS sold_count
        FROM listings
        WHERE status != 'deleted'
        GROUP BY COALESCE(NULLIF(TRIM(city), ''), 'Sin ciudad')
        ORDER BY listings_count DESC
        LIMIT 8
      `),
      query(`
        WITH days_seq AS (
          SELECT generate_series(
            CURRENT_DATE - ($1::int - 1),
            CURRENT_DATE,
            INTERVAL '1 day'
          )::date AS day
        )
        SELECT
          d.day::text AS day,
          COALESCE((SELECT COUNT(*)::int FROM listings l WHERE l.created_at::date = d.day AND l.status != 'deleted'), 0) AS new_listings,
          COALESCE((SELECT COUNT(*)::int FROM conversations c WHERE c.created_at::date = d.day), 0) AS new_chats,
          COALESCE((SELECT SUM(amount)::numeric(12,2) FROM payment_transactions p WHERE p.created_at::date = d.day AND p.status = 'paid'), 0) AS revenue_mxn
        FROM days_seq d
        ORDER BY d.day ASC
      `, [days]),
      query(`
        SELECT
          l.id, l.title, l.price, l.currency, l.city, l.listing_type, l.status,
          l.moderation_status, l.fraud_score, l.moderation_flags, l.moderation_summary, l.created_at,
          u.id AS seller_id, u.name AS seller_name, u.email AS seller_email, u.is_suspended AS seller_suspended,
          (SELECT COUNT(*)::int FROM listing_reports lr WHERE lr.listing_id = l.id) AS reports_count
        FROM listings l
        JOIN users u ON u.id = l.seller_id
        WHERE l.status != 'deleted'
          AND (l.moderation_status != 'approved' OR EXISTS (SELECT 1 FROM listing_reports lr WHERE lr.listing_id = l.id))
        ORDER BY l.fraud_score DESC, l.created_at DESC
        LIMIT 30
      `),
      query(`
        SELECT
          p.id, p.amount, p.subtotal_mxn, p.iva_mxn, p.currency, p.payment_method, p.gateway_provider,
          p.receipt_code, p.description, p.cfdi_status, p.cfdi_uuid, p.fiscal_snapshot, p.created_at,
          u.name AS user_name, u.email AS user_email
        FROM payment_transactions p
        JOIN users u ON u.id = p.user_id
        ORDER BY p.created_at DESC
        LIMIT 25
      `),
      query(`
        SELECT s.*, u.name AS user_name, u.email AS user_email
        FROM security_audit_logs s
        LEFT JOIN users u ON u.id = s.user_id
        ORDER BY s.created_at DESC
        LIMIT 30
      `),
      query(`
        SELECT
          COUNT(DISTINCT visitor_id) FILTER (WHERE created_at >= NOW() - INTERVAL '5 minutes')::int AS active_now,
          COUNT(DISTINCT visitor_id) FILTER (WHERE created_at >= CURRENT_DATE)::int AS today_visitors,
          COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE)::int AS today_views,
          COUNT(DISTINCT visitor_id) FILTER (WHERE created_at >= NOW() - ($1::int * INTERVAL '1 day'))::int AS period_visitors,
          COUNT(DISTINCT session_id) FILTER (WHERE created_at >= NOW() - ($1::int * INTERVAL '1 day'))::int AS period_sessions,
          COUNT(*) FILTER (WHERE created_at >= NOW() - ($1::int * INTERVAL '1 day'))::int AS period_views,
          COUNT(DISTINCT visitor_id)::int AS all_time_visitors,
          COUNT(*)::int AS all_time_views
        FROM site_visits
      `, [days]),
      query(`
        WITH days_seq AS (
          SELECT generate_series(
            CURRENT_DATE - ($1::int - 1),
            CURRENT_DATE,
            INTERVAL '1 day'
          )::date AS day
        )
        SELECT
          d.day::text AS day,
          COALESCE((SELECT COUNT(DISTINCT v.visitor_id)::int FROM site_visits v WHERE v.created_at::date = d.day), 0) AS unique_visitors,
          COALESCE((SELECT COUNT(DISTINCT v.session_id)::int FROM site_visits v WHERE v.created_at::date = d.day), 0) AS sessions,
          COALESCE((SELECT COUNT(*)::int FROM site_visits v WHERE v.created_at::date = d.day), 0) AS page_views
        FROM days_seq d
        ORDER BY d.day ASC
      `, [days]),
      query(`
        SELECT
          source_label AS source,
          COUNT(DISTINCT visitor_id)::int AS visitors,
          COUNT(*)::int AS views
        FROM site_visits
        WHERE created_at >= NOW() - ($1::int * INTERVAL '1 day')
        GROUP BY source_label
        ORDER BY visitors DESC, views DESC
        LIMIT 8
      `, [days]),
      query(`
        SELECT
          device_type AS device,
          COUNT(DISTINCT visitor_id)::int AS visitors,
          COUNT(*)::int AS views
        FROM site_visits
        WHERE created_at >= NOW() - ($1::int * INTERVAL '1 day')
        GROUP BY device_type
        ORDER BY visitors DESC, views DESC
      `, [days]),
      query(`
        SELECT
          v.path,
          COALESCE(
            MAX(l.title),
            CASE
              WHEN v.path = '/' THEN 'Inicio / Explorar todo'
              WHEN v.path = '/create' THEN 'Crear publicación'
              WHEN v.path = '/inbox' THEN 'Chats y mensajes'
              WHEN v.path = '/saved' THEN 'Guardados'
              WHEN v.path = '/settings' THEN 'Configuración'
              WHEN v.path = '/privacidad' THEN 'Política de privacidad'
              WHEN v.path = '/terminos' THEN 'Términos y condiciones'
              ELSE v.path
            END
          ) AS label,
          COUNT(DISTINCT v.visitor_id)::int AS visitors,
          COUNT(*)::int AS views
        FROM site_visits v
        LEFT JOIN listings l ON v.path LIKE '/item/%' AND l.id::text = SUBSTRING(v.path FROM 7)
        WHERE v.created_at >= NOW() - ($1::int * INTERVAL '1 day')
        GROUP BY v.path
        ORDER BY views DESC
        LIMIT 10
      `, [days]),
    ]);

    res.json({
      days,
      kpis: {
        ...usersKpi.rows[0],
        ...listingsKpi.rows[0],
        ...revenueKpi.rows[0],
      },
      traffic: {
        kpis: trafficKpis.rows[0] || {
          active_now: 0,
          today_visitors: 0,
          today_views: 0,
          period_visitors: 0,
          period_sessions: 0,
          period_views: 0,
          all_time_visitors: 0,
          all_time_views: 0,
        },
        daily_series: trafficDaily.rows,
        sources: trafficSources.rows,
        devices: trafficDevices.rows,
        top_pages: trafficTopPages.rows,
      },
      top_categories: topCategories.rows,
      top_cities: topCities.rows,
      daily_series: dailySeries.rows,
      moderation_queue: moderationQueue.rows,
      recent_payments: recentPayments.rows,
      audit_logs: auditLogs.rows,
    });
  } catch (err) {
    console.error('Error en GET /admin/overview:', err);
    res.status(500).json({ error: 'No se pudo cargar el panel de administración.' });
  }
});

// Decisión manual de moderación del administrador (aprobar / rechazar / eliminar)
router.patch('/listings/:id/moderate', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const action = String(req.body?.action || ''); // 'approve' | 'reject' | 'delete'
    const note = String(req.body?.note || '').trim();

    const itemRes = await query('SELECT id, seller_id, title FROM listings WHERE id = $1', [id]);
    if (!itemRes.rowCount) {
      res.status(404).json({ error: 'Publicación no encontrada.' });
      return;
    }
    const item = itemRes.rows[0];

    if (action === 'approve') {
      await query(
        `UPDATE listings
         SET moderation_status = 'approved',
             fraud_score = 0,
             moderation_flags = '[]'::jsonb,
             moderation_summary = $1,
             status = 'active',
             moderated_at = NOW()
         WHERE id = $2`,
        [note || 'Aprobada manualmente por el equipo de PublicStore.', id]
      );
      await createAndEmitNotification({
        userId: item.seller_id,
        type: 'system',
        title: 'Publicación aprobada',
        body: `"${item.title}" fue revisada y aprobada por administración. ¡Ya está visible en Storeplace!`,
        link: `/item/${id}`,
      }).catch(() => {});
    } else if (action === 'reject') {
      await query(
        `UPDATE listings
         SET moderation_status = 'rejected',
             moderation_summary = $1,
             status = 'paused',
             moderated_at = NOW()
         WHERE id = $2`,
        [note || 'Bloqueada por administración por incumplir las políticas de PublicStore.', id]
      );
    } else if (action === 'delete') {
      await query(`UPDATE listings SET status = 'deleted', moderation_status = 'rejected' WHERE id = $1`, [id]);
    } else {
      res.status(400).json({ error: 'Acción inválida.' });
      return;
    }

    await logSecurityAudit({
      req,
      userId: req.user!.id,
      eventType: `admin_moderate_${action}`,
      details: { listingId: id, title: item.title, note },
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('Error en PATCH /admin/listings/:id/moderate:', err);
    res.status(500).json({ error: 'No se pudo actualizar la moderación.' });
  }
});

// Suspender / reactivar cuenta sospechosa de fraude
router.patch('/users/:id/suspend', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const suspend = Boolean(req.body?.suspend);
    if (id === req.user!.id) {
      res.status(400).json({ error: 'No puedes suspender tu propia cuenta de administrador.' });
      return;
    }
    await query('UPDATE users SET is_suspended = $1 WHERE id = $2', [suspend, id]);
    if (suspend) {
      await query(`UPDATE listings SET status = 'paused' WHERE seller_id = $1 AND status = 'active'`, [id]);
    }
    await logSecurityAudit({
      req,
      userId: req.user!.id,
      eventType: suspend ? 'admin_user_suspended' : 'admin_user_reactivated',
      severity: suspend ? 'warning' : 'info',
      details: { targetUserId: id },
    });
    res.json({ ok: true, suspended: suspend });
  } catch {
    res.status(500).json({ error: 'No se pudo actualizar el estado del usuario.' });
  }
});

// Marcar solicitud de factura CFDI 4.0 como timbrada (con folio fiscal UUID del SAT)
router.patch('/payments/:id/cfdi', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const uuid = String(req.body?.cfdi_uuid || '').trim();
    const updated = await query(
      `UPDATE payment_transactions
       SET cfdi_status = 'issued',
           cfdi_uuid = $1
       WHERE id = $2
       RETURNING *`,
      [uuid || `CFDI-${Date.now()}`, id]
    );
    if (!updated.rowCount) {
      res.status(404).json({ error: 'Transacción no encontrada.' });
      return;
    }
    await createAndEmitNotification({
      userId: updated.rows[0].user_id,
      type: 'system',
      title: 'Factura CFDI 4.0 emitida',
      body: `Tu factura del folio ${updated.rows[0].receipt_code} fue timbrada (UUID: ${updated.rows[0].cfdi_uuid}).`,
      link: '/seller/finances',
    }).catch(() => {});
    res.json({ transaction: updated.rows[0] });
  } catch {
    res.status(500).json({ error: 'No se pudo actualizar el estado del CFDI.' });
  }
});

export default router;
