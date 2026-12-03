import { Router, Response } from 'express';
import { query } from '../config/db';
import { AuthRequest, requireAuth } from '../middleware/auth';
import { paymentRateLimiter, logSecurityAudit } from '../middleware/security';
import { createAndEmitNotification, emitMarketplaceSync, emitUserSync } from '../sockets/chat.socket';
import { calculateMexicanTax, MEXICO_IVA_RATE, SAT_AD_SERVICE_KEY } from './billing.routes';

const router = Router();

function getPriorityTier(dailyBudget: number): { code: string; label: string; rank_note: string } {
  if (dailyBudget >= 150) {
    return {
      code: 'top',
      label: 'Top · Primeros lugares',
      rank_note: 'Prioridad máxima: aparece antes que campañas de menor presupuesto y publicaciones orgánicas.',
    };
  }
  if (dailyBudget >= 50) {
    return {
      code: 'high',
      label: 'Prioridad Alta',
      rank_note: 'Sale en los primeros lugares del feed ordenado de mayor a menor presupuesto diario.',
    };
  }
  return {
    code: 'standard',
    label: 'Impulso Estándar',
    rank_note: 'Siempre aparece por encima de las publicaciones orgánicas (ordenadas según presupuesto).',
  };
}

const CITY_AUDIENCE_MAP: Record<string, number> = {
  'hermosillo': 950000,
  'ciudad de mexico': 9200000,
  'cdmx': 9200000,
  'guadalajara': 5200000,
  'monterrey': 5300000,
  'puebla': 3200000,
  'tijuana': 2000000,
  'leon': 1700000,
  'ciudad juarez': 1500000,
  'queretaro': 1100000,
  'mexicali': 1050000,
  'culiacan': 1000000,
  'merida': 1000000,
  'chihuahua': 930000,
  'san luis potosi': 910000,
  'aguascalientes': 950000,
  'saltillo': 880000,
  'cancun': 900000,
  'morelia': 850000,
  'ciudad obregon': 440000,
  'nogales': 270000,
  'guaymas': 160000,
  'navojoa': 165000,
  'bogota': 7900000,
  'buenos aires': 3100000,
  'madrid': 3300000,
};

function getCityAudience(cityName: string): number {
  const normalized = (cityName || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  if (CITY_AUDIENCE_MAP[normalized]) return CITY_AUDIENCE_MAP[normalized];
  for (const [key, pop] of Object.entries(CITY_AUDIENCE_MAP)) {
    if (normalized.includes(key) || key.includes(normalized)) return pop;
  }
  return 550000;
}

function estimateReach(budget: number, durationDays: number, cityName = 'Ciudad de México') {
  const cityAudience = getCityAudience(cityName);
  const rawMin = Math.max(40, Math.round(budget * 10));
  const rawMax = Math.max(110, Math.round(budget * 26));
  // El alcance siempre se acota a la audiencia disponible en la ciudad
  const minTotal = Math.min(rawMin, Math.round(cityAudience * 0.45));
  const maxTotal = Math.min(rawMax, Math.round(cityAudience * 0.75));
  const dailyMin = Math.max(35, Math.round(minTotal / Math.max(1, durationDays)));
  const dailyMax = Math.max(95, Math.round(maxTotal / Math.max(1, durationDays)));
  const estimatedClicksMin = Math.max(3, Math.round(minTotal * 0.07));
  const estimatedClicksMax = Math.max(9, Math.round(maxTotal * 0.13));
  return {
    city: cityName,
    city_audience: cityAudience,
    total_reach_min: minTotal,
    total_reach_max: maxTotal,
    daily_reach_min: dailyMin,
    daily_reach_max: dailyMax,
    estimated_clicks_min: estimatedClicksMin,
    estimated_clicks_max: estimatedClicksMax,
    radius_km: 40,
    is_nationwide: false,
  };
}

// Simulador de alcance estimado + desglose fiscal mexicano (IVA 16%) + nivel de prioridad
router.get('/estimate', (req, res: Response) => {
  const budget = Math.max(5, Number(req.query.budget) || 15);
  const days = Math.min(30, Math.max(1, Number(req.query.days) || 3));
  const city = String(req.query.city || 'Ciudad de México').trim() || 'Ciudad de México';
  const dailyBudget = Number((budget / days).toFixed(2));
  const tax = calculateMexicanTax(budget);

  res.json({
    budget,
    daily_budget: dailyBudget,
    days,
    subtotal_mxn: tax.subtotal,
    iva_mxn: tax.iva,
    total_with_iva_mxn: tax.total,
    iva_rate: MEXICO_IVA_RATE,
    priority: getPriorityTier(dailyBudget),
    ...estimateReach(budget, days, city),
  });
});

// Listar campañas y pagos del vendedor
router.get('/mine', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const campaignsRes = await query(
      `SELECT bc.*,
              l.title AS listing_title,
              l.price AS listing_price,
              l.status AS listing_status,
              GREATEST(
                (SELECT COUNT(DISTINCT le.session_hash)::int FROM listing_events le WHERE le.campaign_id = bc.id AND le.event_type IN ('impression', 'click')),
                ROUND(bc.impressions_delivered * 0.72)::int
              ) AS people_reached,
              COALESCE(
                (SELECT url FROM listing_images li WHERE li.listing_id = l.id ORDER BY li.is_cover DESC, li.position ASC LIMIT 1),
                ''
              ) AS listing_image
       FROM boost_campaigns bc
       JOIN listings l ON l.id = bc.listing_id
       WHERE bc.seller_id = $1
       ORDER BY bc.created_at DESC`,
      [req.user!.id]
    );

    const paymentsRes = await query(
      `SELECT pt.*, bc.duration_days, bc.target_city
       FROM payment_transactions pt
       LEFT JOIN boost_campaigns bc ON bc.id = pt.campaign_id
       WHERE pt.user_id = $1
       ORDER BY pt.created_at DESC
       LIMIT 30`,
      [req.user!.id]
    );

    const walletRes = await query('SELECT wallet_balance FROM users WHERE id = $1', [req.user!.id]);

    res.json({
      campaigns: campaignsRes.rows,
      payments: paymentsRes.rows,
      wallet_balance: Number(walletRes.rows[0]?.wallet_balance || 0),
    });
  } catch (err) {
    console.error('Error en GET /boosts/mine:', err);
    res.status(500).json({ error: 'Error al cargar tus campañas de alcance.' });
  }
});

// Comprar alcance / Impulsar una publicación
router.post('/', requireAuth, paymentRateLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const {
      listing_id,
      budget_total,
      duration_days = 5,
      payment_method = 'wallet', // 'wallet' | 'card_simulated'
      card_last4 = '4242',
    } = req.body;

    const budget = Number(budget_total);
    const days = Number(duration_days);

    if (!listing_id) {
      res.status(400).json({ error: 'Debes seleccionar una publicación para impulsar.' });
      return;
    }
    if (!Number.isInteger(days) || days < 1 || days > 30) {
      res.status(400).json({ error: 'La duración debe ser entre 1 y 30 días.' });
      return;
    }
    const dailyRate = budget / days;
    if (!Number.isFinite(budget) || dailyRate < 5 || dailyRate > 300) {
      res.status(400).json({ error: 'El presupuesto diario debe estar entre $5 y $300 MXN por día.' });
      return;
    }

    const listingRes = await query(
      'SELECT id, seller_id, title, status, moderation_status, city, lat, lng FROM listings WHERE id = $1',
      [listing_id]
    );
    if (!listingRes.rowCount) {
      res.status(404).json({ error: 'Publicación no encontrada.' });
      return;
    }
    const listing = listingRes.rows[0];
    if (listing.seller_id !== req.user!.id) {
      res.status(403).json({ error: 'Solo puedes impulsar tus propias publicaciones.' });
      return;
    }
    if (listing.status === 'sold' || listing.status === 'deleted') {
      res.status(400).json({ error: 'No puedes impulsar una publicación vendida o eliminada.' });
      return;
    }
    if (listing.moderation_status && listing.moderation_status !== 'approved') {
      res.status(400).json({
        error: 'No puedes impulsar una publicación retenida por PublicStore Guard. Corrígela primero en Tus publicaciones.',
      });
      return;
    }

    const tax = calculateMexicanTax(budget);

    // En producción no permitir cobros simulados con tarjeta (debe pagar con Crédito Publicitario recargado vía pasarela)
    if (process.env.NODE_ENV === 'production' && payment_method !== 'wallet') {
      res.status(400).json({
        error: 'En producción recarga primero tu Crédito Publicitario en Finanzas mediante pasarela segura.',
      });
      return;
    }

    // Deducción atómica contra condiciones de carrera (TOCTOU / doble gasto)
    if (payment_method === 'wallet') {
      const deducted = await query(
        `UPDATE users
         SET wallet_balance = wallet_balance - $1
         WHERE id = $2 AND wallet_balance >= $1
         RETURNING wallet_balance`,
        [budget, req.user!.id]
      );
      if (!deducted.rowCount) {
        const userRes = await query('SELECT wallet_balance FROM users WHERE id = $1', [req.user!.id]);
        const balance = Number(userRes.rows[0]?.wallet_balance || 0);
        res.status(400).json({
          error: `Crédito publicitario insuficiente ($${balance.toFixed(2)} MXN). Recarga tu crédito en Finanzas.`,
        });
        return;
      }
    }

    const est = estimateReach(budget, days, listing.city || 'Ciudad de México');

    const campaignRes = await query(
      `INSERT INTO boost_campaigns (
         listing_id, seller_id, budget_total, budget_spent, duration_days,
         target_city, target_lat, target_lng, target_radius_km, is_nationwide,
         estimated_reach_min, estimated_reach_max, status, starts_at, ends_at
       ) VALUES (
         $1, $2, $3, 0, $4,
         $5, $6, $7, $8, $9,
         $10, $11, 'active', NOW(), NOW() + ($4::int * INTERVAL '1 day')
       ) RETURNING *`,
      [
        listing_id,
        req.user!.id,
        budget,
        days,
        listing.city || 'Ciudad de México',
        Number(listing.lat) || 19.4326,
        Number(listing.lng) || -99.1332,
        est.radius_km,
        est.is_nationwide,
        est.total_reach_min,
        est.total_reach_max,
      ]
    );

    const campaign = campaignRes.rows[0];
    const receiptCode = `PS-BST-${Date.now().toString().slice(-7)}`;
    // Si paga con crédito prepagado, el IVA ya se cobró al recargar el crédito; si paga directo con tarjeta, se cobra Subtotal + 16% IVA
    const chargedTotal = payment_method === 'wallet' ? tax.subtotal : tax.total;
    const chargedIva = payment_method === 'wallet' ? 0 : tax.iva;
    const gatewayProvider = process.env.STRIPE_SECRET_KEY ? 'stripe_mx' : 'sandbox_mx';

    const paymentRes = await query(
      `INSERT INTO payment_transactions (
         user_id, campaign_id, amount, subtotal_mxn, iva_mxn, tax_rate, currency,
         payment_method, card_last4, gateway_provider, sat_product_key, status, receipt_code, description
       ) VALUES ($1, $2, $3, $4, $5, $6, 'MXN', $7, $8, $9, $10, 'paid', $11, $12) RETURNING *`,
      [
        req.user!.id,
        campaign.id,
        chargedTotal,
        tax.subtotal,
        chargedIva,
        MEXICO_IVA_RATE,
        payment_method === 'wallet' ? 'ad_credit' : 'card_3ds',
        payment_method === 'wallet' ? null : String(card_last4).slice(-4),
        gatewayProvider,
        SAT_AD_SERVICE_KEY,
        receiptCode,
        `Impulso "${listing.title.slice(0, 48)}" (${days} días · $${(budget / days).toFixed(0)}/día)`,
      ]
    );

    await logSecurityAudit({
      req,
      userId: req.user!.id,
      eventType: 'boost_campaign_created',
      details: { campaignId: campaign.id, budget, days, chargedTotal, receiptCode },
    });

    await createAndEmitNotification({
      userId: req.user!.id,
      type: 'boost_active',
      title: '¡Campaña de alcance activada!',
      body: `"${listing.title}" ahora está impulsada con un alcance estimado de ${est.total_reach_min.toLocaleString('es-MX')} a ${est.total_reach_max.toLocaleString('es-MX')} personas.`,
      link: '/seller/boosts',
    });

    const walletUpdated = await query('SELECT wallet_balance FROM users WHERE id = $1', [req.user!.id]);

    emitMarketplaceSync({ action: 'boosted', listingId: listing.id });
    emitUserSync(req.user!.id, { scope: 'wallet' });

    res.status(201).json({
      campaign,
      payment: paymentRes.rows[0],
      wallet_balance: Number(walletUpdated.rows[0]?.wallet_balance || 0),
    });
  } catch (err) {
    console.error('Error en POST /boosts:', err);
    res.status(500).json({ error: 'No se pudo activar la campaña de alcance.' });
  }
});

// Editar una campaña existente (presupuesto, días o estado; cobertura calculada automáticamente)
router.put('/:id', requireAuth, paymentRateLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const existingRes = await query(
      `SELECT bc.*, l.title AS listing_title, l.city AS listing_city, l.lat AS listing_lat, l.lng AS listing_lng
       FROM boost_campaigns bc
       JOIN listings l ON l.id = bc.listing_id
       WHERE bc.id = $1`,
      [id]
    );

    if (!existingRes.rowCount) {
      res.status(404).json({ error: 'Campaña no encontrada.' });
      return;
    }

    const existing = existingRes.rows[0];
    if (existing.seller_id !== req.user!.id) {
      res.status(403).json({ error: 'No autorizado.' });
      return;
    }

    const durationDays = Number(req.body.duration_days ?? existing.duration_days);
    const budgetTotal = Number(req.body.budget_total ?? existing.budget_total);
    const nextStatus = ['active', 'paused', 'cancelled'].includes(req.body.status)
      ? req.body.status
      : existing.status;

    if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 30) {
      res.status(400).json({ error: 'La duración debe ser entre 1 y 30 días.' });
      return;
    }

    const dailyRate = budgetTotal / durationDays;
    if (!Number.isFinite(budgetTotal) || dailyRate < 5 || dailyRate > 300) {
      res.status(400).json({ error: 'El presupuesto diario debe estar entre $5 y $300 MXN por día.' });
      return;
    }

    const spent = Number(existing.budget_spent || 0);
    if (budgetTotal < spent) {
      res.status(400).json({
        error: `El presupuesto total no puede ser menor a lo ya consumido ($${spent.toFixed(2)} MXN).`,
      });
      return;
    }

    // Calcular diferencia de presupuesto respecto al total anterior y ajustar cartera atómicamente
    const diff = Number((budgetTotal - Number(existing.budget_total)).toFixed(2));
    if (diff > 0) {
      const deducted = await query(
        `UPDATE users
         SET wallet_balance = wallet_balance - $1
         WHERE id = $2 AND wallet_balance >= $1
         RETURNING wallet_balance`,
        [diff, req.user!.id]
      );
      if (!deducted.rowCount) {
        const userRes = await query('SELECT wallet_balance FROM users WHERE id = $1', [req.user!.id]);
        const balance = Number(userRes.rows[0]?.wallet_balance || 0);
        res.status(400).json({
          error: `Crédito insuficiente para ampliar el presupuesto en $${diff.toFixed(2)} MXN (disponible: $${balance.toFixed(2)}). Recarga en Finanzas.`,
        });
        return;
      }
      const receiptCode = `PS-ADJ-${Date.now().toString().slice(-7)}`;
      await query(
        `INSERT INTO payment_transactions (user_id, campaign_id, amount, currency, payment_method, status, receipt_code, description)
         VALUES ($1, $2, $3, 'MXN', 'wallet', 'paid', $4, $5)`,
        [
          req.user!.id,
          id,
          diff,
          receiptCode,
          `Ampliación de presupuesto "${existing.listing_title.slice(0, 45)}"`,
        ]
      );
    } else if (diff < 0) {
      const refund = Math.abs(diff);
      await query('UPDATE users SET wallet_balance = wallet_balance + $1 WHERE id = $2', [refund, req.user!.id]);
    }

    const est = estimateReach(budgetTotal, durationDays, existing.listing_city || existing.target_city);

    const updatedRes = await query(
      `UPDATE boost_campaigns
       SET budget_total = $1,
           duration_days = $2,
           target_city = $3,
           target_lat = $4,
           target_lng = $5,
           target_radius_km = $6,
           is_nationwide = $7,
           estimated_reach_min = $8,
           estimated_reach_max = $9,
           status = $10,
           ends_at = GREATEST(NOW() + INTERVAL '1 day', starts_at + ($2::int * INTERVAL '1 day'))
       WHERE id = $11
       RETURNING *`,
      [
        budgetTotal,
        durationDays,
        existing.listing_city || existing.target_city,
        Number(existing.listing_lat) || existing.target_lat,
        Number(existing.listing_lng) || existing.target_lng,
        est.radius_km,
        est.is_nationwide,
        est.total_reach_min,
        est.total_reach_max,
        nextStatus,
        id,
      ]
    );

    const walletUpdated = await query('SELECT wallet_balance FROM users WHERE id = $1', [req.user!.id]);

    emitMarketplaceSync({ action: 'boosted', listingId: existing.listing_id });
    emitUserSync(req.user!.id, { scope: 'wallet' });

    res.json({
      campaign: {
        ...updatedRes.rows[0],
        listing_title: existing.listing_title,
      },
      wallet_balance: Number(walletUpdated.rows[0]?.wallet_balance || 0),
    });
  } catch (err) {
    console.error('Error en PUT /boosts/:id:', err);
    res.status(500).json({ error: 'No se pudo actualizar la campaña.' });
  }
});

// Pausar, reanudar o cancelar campaña
router.patch('/:id/status', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    if (!['active', 'paused', 'cancelled'].includes(status)) {
      res.status(400).json({ error: 'Estado de campaña inválido.' });
      return;
    }

    const existing = await query('SELECT seller_id FROM boost_campaigns WHERE id = $1', [id]);
    if (!existing.rowCount || existing.rows[0].seller_id !== req.user!.id) {
      res.status(403).json({ error: 'No autorizado.' });
      return;
    }

    const updated = await query(
      `UPDATE boost_campaigns SET status = $1 WHERE id = $2 RETURNING *`,
      [status, id]
    );

    emitMarketplaceSync({ action: 'boosted', listingId: updated.rows[0]?.listing_id });
    emitUserSync(req.user!.id, { scope: 'boosts' });

    res.json({ campaign: updated.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Error al actualizar la campaña.' });
  }
});

export default router;
