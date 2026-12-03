import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import { query } from '../config/db';
import { AuthRequest, requireAuth } from '../middleware/auth';
import { paymentRateLimiter, logSecurityAudit } from '../middleware/security';
import { createAndEmitNotification, emitUserSync } from '../sockets/chat.socket';

const router = Router();

export const MEXICO_IVA_RATE = 0.16;
export const SAT_AD_SERVICE_KEY = '82101603'; // Clave SAT: Servicios de publicidad por Internet

// Asegurar columnas de cobranza en bases existentes
query(`
  ALTER TABLE payment_transactions
    ADD COLUMN IF NOT EXISTS subtotal_mxn NUMERIC(10,2),
    ADD COLUMN IF NOT EXISTS iva_mxn NUMERIC(10,2),
    ADD COLUMN IF NOT EXISTS tax_rate NUMERIC(5,4) DEFAULT 0.1600,
    ADD COLUMN IF NOT EXISTS gateway_provider VARCHAR(30) DEFAULT 'sandbox_mx',
    ADD COLUMN IF NOT EXISTS gateway_payment_id VARCHAR(120),
    ADD COLUMN IF NOT EXISTS sat_product_key VARCHAR(20) DEFAULT '82101603',
    ADD COLUMN IF NOT EXISTS cfdi_status VARCHAR(24) DEFAULT 'not_requested',
    ADD COLUMN IF NOT EXISTS cfdi_uuid VARCHAR(64),
    ADD COLUMN IF NOT EXISTS cfdi_requested_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS fiscal_snapshot JSONB
`).catch(() => {});

export function calculateMexicanTax(subtotalInput: number) {
  const subtotal = Math.round(Math.max(0, Number(subtotalInput) || 0) * 100) / 100;
  const iva = Math.round(subtotal * MEXICO_IVA_RATE * 100) / 100;
  const total = Math.round((subtotal + iva) * 100) / 100;
  return { subtotal, iva, total, taxRate: MEXICO_IVA_RATE };
}

function getActiveGateway(): { mode: 'mercadopago_mx' | 'stripe_mx' | 'sandbox_mx'; live: boolean; isTestToken: boolean } {
  const mpToken = (process.env.MERCADOPAGO_ACCESS_TOKEN || '').trim();
  const stripeKey = (process.env.STRIPE_SECRET_KEY || '').trim();
  if (mpToken) {
    return {
      mode: 'mercadopago_mx',
      live: true,
      isTestToken: mpToken.startsWith('TEST-') || process.env.MERCADOPAGO_TEST_MODE === 'true',
    };
  }
  if (stripeKey) {
    return {
      mode: 'stripe_mx',
      live: true,
      isTestToken: stripeKey.startsWith('sk_test_'),
    };
  }
  return { mode: 'sandbox_mx', live: false, isTestToken: true };
}

// Helper idempotente para acreditar un pago aprobado de Mercado Pago (Webhook o retorno)
async function creditApprovedMercadoPagoPayment(mpPayment: any, req?: Request): Promise<{
  credited: boolean;
  alreadyProcessed: boolean;
  walletBalance?: number;
  receiptCode?: string;
}> {
  if (!mpPayment || mpPayment.status !== 'approved') {
    return { credited: false, alreadyProcessed: false };
  }

  const gatewayPaymentId = `mp_${mpPayment.id}`;
  const existing = await query(
    'SELECT id, receipt_code FROM payment_transactions WHERE gateway_payment_id = $1',
    [gatewayPaymentId]
  );
  if (existing.rowCount && existing.rowCount > 0) {
    return { credited: false, alreadyProcessed: true, receiptCode: existing.rows[0].receipt_code };
  }

  let ref: any = {};
  try {
    ref = JSON.parse(String(mpPayment.external_reference || '{}'));
  } catch {
    return { credited: false, alreadyProcessed: false };
  }

  const userId = String(ref.user_id || '').trim();
  const subtotal = Number(ref.subtotal || 0);
  const iva = Number(ref.iva || 0);
  const total = Number(mpPayment.transaction_amount || ref.total || subtotal + iva);
  if (!userId || !Number.isFinite(subtotal) || subtotal <= 0) {
    return { credited: false, alreadyProcessed: false };
  }

  const updatedUser = await query(
    'UPDATE users SET wallet_balance = wallet_balance + $1 WHERE id = $2 RETURNING wallet_balance',
    [subtotal, userId]
  );
  if (!updatedUser.rowCount) {
    return { credited: false, alreadyProcessed: false };
  }

  const receiptCode = `PS-MP-${String(mpPayment.id).slice(-7)}`;
  const methodType = String(mpPayment.payment_type_id || 'mercadopago');
  const last4 = mpPayment.card?.last_four_digits ? String(mpPayment.card.last_four_digits).slice(-4) : null;

  await query(
    `INSERT INTO payment_transactions (
       user_id, amount, subtotal_mxn, iva_mxn, tax_rate, currency,
       payment_method, card_last4, gateway_provider, gateway_payment_id, sat_product_key,
       status, receipt_code, description
     ) VALUES ($1,$2,$3,$4,$5,'MXN',$6,$7,'mercadopago_mx',$8,$9,'paid',$10,$11)`,
    [
      userId,
      total,
      subtotal,
      iva,
      MEXICO_IVA_RATE,
      methodType,
      last4,
      gatewayPaymentId,
      SAT_AD_SERVICE_KEY,
      receiptCode,
      `Crédito publicitario Mercado Pago ($${subtotal.toFixed(2)} + IVA $${iva.toFixed(2)} MXN)`,
    ]
  );

  await logSecurityAudit({
    req,
    userId,
    eventType: 'mercadopago_payment_approved',
    details: { mpPaymentId: mpPayment.id, subtotal, iva, total, methodType, receiptCode },
  });

  await createAndEmitNotification({
    userId,
    type: 'system',
    title: 'Pago confirmado con Mercado Pago',
    body: `Se acreditaron $${subtotal.toLocaleString('es-MX')} MXN a tu crédito publicitario (Folio ${receiptCode}).`,
    link: '/seller/finances',
  }).catch(() => {});

  emitUserSync(userId, { scope: 'wallet' });

  return {
    credited: true,
    alreadyProcessed: false,
    walletBalance: Number(updatedUser.rows[0].wallet_balance),
    receiptCode,
  };
}

// Configuración pública de cobranza (Mercado Pago / Stripe / Sandbox)
router.get('/config', (_req: Request, res: Response) => {
  const gw = getActiveGateway();

  res.json({
    country: 'MX',
    currency: 'MXN',
    iva_rate: MEXICO_IVA_RATE,
    gateway_mode: gw.mode,
    gateway_live: gw.live,
    gateway_test_mode: gw.isTestToken,
    accepted_methods: ['Mercado Pago (Tarjeta, SPEI, OXXO y saldo MP)'],
    legal_compliance: {
      ley_fintech_notice:
        'El saldo adquirido es Crédito Publicitario Prepagado de uso exclusivo para impulsar publicaciones en PublicStore. No es cuenta bancaria ni dinero transferible o retirable en efectivo.',
      profeco_notice:
        'Todos los precios muestran Subtotal, IVA (16%) y Total en Pesos Mexicanos (MXN) antes de confirmar el pago.',
    },
  });
});

// Recarga de Crédito Publicitario con Mercado Pago Checkout Pro (o Sandbox local)
router.post('/topup', requireAuth, paymentRateLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const subtotalInput = Number(req.body?.amount);
    const paymentMethod = String(req.body?.payment_method || 'mercadopago');
    const cardLast4 = String(req.body?.cardLast4 || '4242').replace(/\D/g, '').slice(-4) || '4242';

    if (!Number.isFinite(subtotalInput) || subtotalInput < 10 || subtotalInput > 50000) {
      res.status(400).json({
        error: 'El monto de Crédito Publicitario debe ser entre $10 y $50,000 MXN (antes de IVA).',
      });
      return;
    }

    const tax = calculateMexicanTax(subtotalInput);
    const gw = getActiveGateway();
    const isProd = process.env.NODE_ENV === 'production';

    // En producción NUNCA se permiten cobros simulados sin pasarela real configurada
    if (isProd && !gw.live) {
      res.status(503).json({
        error: 'Configura MERCADOPAGO_ACCESS_TOKEN en el servidor para habilitar cobros reales.',
      });
      return;
    }

    // 1. MERCADO PAGO CHECKOUT PRO REAL (Tarjetas, SPEI, OXXO, saldo Mercado Pago)
    if (gw.mode === 'mercadopago_mx') {
      const mpToken = process.env.MERCADOPAGO_ACCESS_TOKEN!.trim();
      const frontendUrl = (process.env.FRONTEND_URL || 'https://publicstore.com.mx').replace(/\/$/, '');
      const isHttps = frontendUrl.startsWith('https://');

      const prefBody: any = {
        items: [
          {
            id: 'publicstore-ad-credit',
            title: `Crédito publicitario PublicStore ($${tax.subtotal.toFixed(2)} + IVA)`,
            description: 'Crédito prepagado para impulsar publicaciones en PublicStore',
            quantity: 1,
            currency_id: 'MXN',
            unit_price: tax.total,
          },
        ],
        payer: {
          email: req.user!.email,
          name: req.user!.name,
        },
        external_reference: JSON.stringify({
          user_id: req.user!.id,
          subtotal: tax.subtotal,
          iva: tax.iva,
          total: tax.total,
        }),
        back_urls: {
          success: `${frontendUrl}/seller/finances?payment=success`,
          failure: `${frontendUrl}/seller/finances?payment=failure`,
          pending: `${frontendUrl}/seller/finances?payment=pending`,
        },
        statement_descriptor: 'PUBLICSTORE',
      };

      if (isHttps) {
        prefBody.auto_return = 'approved';
        prefBody.notification_url = `${frontendUrl}/api/billing/webhook/mercadopago`;
      }

      const mpRes = await fetch('https://api.mercadopago.com/checkout/preferences', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${mpToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(prefBody),
      });
      const mpData: any = await mpRes.json();
      if (!mpRes.ok) {
        console.error('Error creando preferencia Mercado Pago:', mpData);
        res.status(502).json({
          error: mpData?.message || 'No se pudo conectar con Mercado Pago. Verifica tu Access Token.',
        });
        return;
      }

      const checkoutUrl = mpToken.startsWith('TEST-')
        ? mpData.sandbox_init_point || mpData.init_point
        : mpData.init_point;

      await logSecurityAudit({
        req,
        userId: req.user!.id,
        eventType: 'mercadopago_checkout_created',
        details: { preferenceId: mpData.id, ...tax },
      });

      res.json({
        checkout_url: checkoutUrl,
        preference_id: mpData.id,
        gateway_provider: 'mercadopago_mx',
        tax,
      });
      return;
    }

    // 2. STRIPE MÉXICO (respaldo opcional si se configura STRIPE_SECRET_KEY)
    if (gw.mode === 'stripe_mx') {
      const frontendUrl = (process.env.FRONTEND_URL || 'https://publicstore.com.mx').replace(/\/$/, '');
      const bodyParams = new URLSearchParams({
        mode: 'payment',
        success_url: `${frontendUrl}/seller/finances?payment=success`,
        cancel_url: `${frontendUrl}/seller/finances?payment=cancelled`,
        'line_items[0][price_data][currency]': 'mxn',
        'line_items[0][price_data][unit_amount]': String(Math.round(tax.total * 100)),
        'line_items[0][price_data][product_data][name]': 'Crédito Publicitario PublicStore (IVA 16% incluido)',
        'line_items[0][quantity]': '1',
        'metadata[user_id]': req.user!.id,
        'metadata[subtotal_mxn]': String(tax.subtotal),
        'metadata[iva_mxn]': String(tax.iva),
      });

      const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: bodyParams.toString(),
      });
      const stripeData: any = await stripeRes.json();
      if (!stripeRes.ok) {
        res.status(502).json({ error: stripeData?.error?.message || 'Error al conectar con Stripe México.' });
        return;
      }

      res.json({
        checkout_url: stripeData.url,
        gateway_provider: 'stripe_mx',
        tax,
      });
      return;
    }

    // 3. MODO PRUEBAS LOCAL (solo en desarrollo cuando aún no se pega MERCADOPAGO_ACCESS_TOKEN)
    const updatedUser = await query(
      'UPDATE users SET wallet_balance = wallet_balance + $1 WHERE id = $2 RETURNING wallet_balance',
      [tax.subtotal, req.user!.id]
    );

    const receiptCode = `PS-MX-${Date.now().toString().slice(-7)}`;
    const methodLabel =
      paymentMethod === 'spei'
        ? 'spei_mx'
        : paymentMethod === 'oxxo'
          ? 'oxxo_pay'
          : paymentMethod === 'mercadopago'
            ? 'mercadopago_test'
            : 'card_3ds';

    const txRes = await query(
      `INSERT INTO payment_transactions (
         user_id, amount, subtotal_mxn, iva_mxn, tax_rate, currency,
         payment_method, card_last4, gateway_provider, sat_product_key,
         status, receipt_code, description
       ) VALUES (
         $1, $2, $3, $4, $5, 'MXN',
         $6, $7, 'sandbox_mx', $8,
         'paid', $9, $10
       ) RETURNING *`,
      [
        req.user!.id,
        tax.total,
        tax.subtotal,
        tax.iva,
        MEXICO_IVA_RATE,
        methodLabel,
        methodLabel === 'card_3ds' ? cardLast4 : null,
        SAT_AD_SERVICE_KEY,
        receiptCode,
        `Crédito publicitario ($${tax.subtotal.toFixed(2)} + IVA $${tax.iva.toFixed(2)} MXN)`,
      ]
    );

    await logSecurityAudit({
      req,
      userId: req.user!.id,
      eventType: 'ad_credit_topup_sandbox',
      details: { receiptCode, ...tax, methodLabel },
    });

    await createAndEmitNotification({
      userId: req.user!.id,
      type: 'system',
      title: 'Crédito publicitario abonado',
      body: `Se acreditaron $${tax.subtotal.toLocaleString('es-MX')} MXN (Total con IVA: $${tax.total.toLocaleString('es-MX')} MXN · Folio ${receiptCode}).`,
      link: '/seller/finances',
    }).catch(() => {});

    emitUserSync(req.user!.id, { scope: 'wallet' });

    res.json({
      wallet_balance: Number(updatedUser.rows[0].wallet_balance),
      receipt_code: receiptCode,
      transaction: txRes.rows[0],
      tax,
    });
  } catch (err) {
    console.error('Error en POST /billing/topup:', err);
    res.status(500).json({ error: 'No se pudo procesar el cobro de crédito publicitario.' });
  }
});

// Verificación inmediata al volver de Mercado Pago (?payment=success&payment_id=...)
router.post('/mercadopago/verify', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const paymentId = String(req.body?.payment_id || '').replace(/\D/g, '');
    const mpToken = (process.env.MERCADOPAGO_ACCESS_TOKEN || '').trim();
    if (!paymentId || !mpToken) {
      res.status(400).json({ error: 'Parámetros de verificación inválidos.' });
      return;
    }

    const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
      headers: { Authorization: `Bearer ${mpToken}` },
      signal: AbortSignal.timeout(8000),
    });
    const mpPayment: any = await mpRes.json();
    if (!mpRes.ok) {
      res.status(400).json({ error: 'No se pudo validar el pago en Mercado Pago.' });
      return;
    }

    const result = await creditApprovedMercadoPagoPayment(mpPayment, req);
    const balRes = await query('SELECT wallet_balance FROM users WHERE id = $1', [req.user!.id]);

    res.json({
      ok: mpPayment.status === 'approved',
      payment_status: mpPayment.status,
      credited: result.credited,
      already_processed: result.alreadyProcessed,
      receipt_code: result.receiptCode,
      wallet_balance: Number(balRes.rows[0]?.wallet_balance || 0),
    });
  } catch (err) {
    console.error('Error en /billing/mercadopago/verify:', err);
    res.status(500).json({ error: 'No se pudo verificar el pago.' });
  }
});

// Webhook oficial de Mercado Pago (URL: https://publicstore.com.mx/api/billing/webhook/mercadopago)
router.post('/webhook/mercadopago', async (req: Request, res: Response) => {
  try {
    const mpToken = (process.env.MERCADOPAGO_ACCESS_TOKEN || '').trim();
    if (!mpToken) {
      res.status(200).json({ ignored: true });
      return;
    }

    const topic = String(req.body?.type || req.body?.topic || req.query?.type || req.query?.topic || '');
    const dataId = String(
      req.body?.data?.id || req.query?.['data.id'] || req.query?.id || ''
    ).replace(/\D/g, '');

    // Verificación opcional de firma HMAC x-signature si se configuró MERCADOPAGO_WEBHOOK_SECRET
    const webhookSecret = (process.env.MERCADOPAGO_WEBHOOK_SECRET || '').trim();
    if (webhookSecret && dataId) {
      const xSig = String(req.headers['x-signature'] || '');
      const xReqId = String(req.headers['x-request-id'] || '');
      const parts = Object.fromEntries(xSig.split(',').map((s) => s.trim().split('=')));
      const ts = parts['ts'] || '';
      const v1 = parts['v1'] || '';
      const manifest = `id:${dataId};request-id:${xReqId};ts:${ts};`;
      const expected = crypto.createHmac('sha256', webhookSecret).update(manifest).digest('hex');
      const a = Buffer.from(v1, 'utf8');
      const b = Buffer.from(expected, 'utf8');
      if (!v1 || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        await logSecurityAudit({
          req,
          eventType: 'mercadopago_webhook_invalid_signature',
          severity: 'critical',
          details: { dataId },
        });
        res.status(401).json({ error: 'Firma de Mercado Pago inválida.' });
        return;
      }
    }

    if (topic === 'payment' && dataId) {
      // Consultar el pago directamente a la API oficial de Mercado Pago (jamás confiar solo en el body)
      const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${dataId}`, {
        headers: { Authorization: `Bearer ${mpToken}` },
        signal: AbortSignal.timeout(8000),
      });
      if (mpRes.ok) {
        const mpPayment: any = await mpRes.json();
        await creditApprovedMercadoPagoPayment(mpPayment, req);
      }
    }

    res.status(200).json({ received: true });
  } catch (err) {
    console.error('Error en webhook Mercado Pago:', err);
    res.status(500).json({ error: 'Error procesando webhook de Mercado Pago.' });
  }
});

// Webhook firmado para Stripe México (respaldo opcional)
router.post('/webhook/stripe', async (req: Request, res: Response) => {
  try {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    const sigHeader = String(req.headers['stripe-signature'] || '');
    if (!secret) {
      res.status(503).json({ error: 'STRIPE_WEBHOOK_SECRET no configurado.' });
      return;
    }

    const parts = Object.fromEntries(sigHeader.split(',').map((p) => p.split('=')));
    const timestamp = parts['t'];
    const v1 = parts['v1'];
    const rawPayload = (req as any).rawBody || JSON.stringify(req.body);
    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${timestamp}.${rawPayload}`)
      .digest('hex');

    const v1Buf = Buffer.from(v1 || '', 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (!v1 || v1Buf.length !== expBuf.length || !crypto.timingSafeEqual(v1Buf, expBuf)) {
      await logSecurityAudit({
        req,
        eventType: 'stripe_webhook_invalid_signature',
        severity: 'critical',
      });
      res.status(400).json({ error: 'Firma de webhook inválida.' });
      return;
    }

    const event = req.body;
    if (event?.type === 'checkout.session.completed') {
      const session = event.data?.object;
      const userId = session?.metadata?.user_id;
      const subtotal = Number(session?.metadata?.subtotal_mxn || 0);
      const iva = Number(session?.metadata?.iva_mxn || 0);
      const total = Math.round((subtotal + iva) * 100) / 100;
      const paymentId = String(session?.payment_intent || session?.id || '');

      if (userId && subtotal > 0 && paymentId) {
        const dup = await query('SELECT 1 FROM payment_transactions WHERE gateway_payment_id = $1', [paymentId]);
        if (!dup.rowCount) {
          await query('UPDATE users SET wallet_balance = wallet_balance + $1 WHERE id = $2', [subtotal, userId]);
          const receiptCode = `PS-ST-${Date.now().toString().slice(-7)}`;
          await query(
            `INSERT INTO payment_transactions (
               user_id, amount, subtotal_mxn, iva_mxn, tax_rate, currency,
               payment_method, gateway_provider, gateway_payment_id, sat_product_key,
               status, receipt_code, description
             ) VALUES ($1,$2,$3,$4,$5,'MXN','stripe_checkout','stripe_mx',$6,$7,'paid',$8,$9)`,
            [
              userId,
              total,
              subtotal,
              iva,
              MEXICO_IVA_RATE,
              paymentId,
              SAT_AD_SERVICE_KEY,
              receiptCode,
              `Crédito publicitario Stripe México ($${subtotal.toFixed(2)} + IVA $${iva.toFixed(2)} MXN)`,
            ]
          );
          await createAndEmitNotification({
            userId,
            type: 'system',
            title: 'Pago confirmado (Stripe México)',
            body: `Se acreditaron $${subtotal.toLocaleString('es-MX')} MXN a tu crédito publicitario.`,
            link: '/seller/finances',
          }).catch(() => {});
        }
      }
    }

    res.json({ received: true });
  } catch (err) {
    console.error('Error en webhook Stripe:', err);
    res.status(500).json({ error: 'Error procesando webhook.' });
  }
});

export default router;
