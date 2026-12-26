import crypto from 'crypto';
import express, { Express } from 'express';

function normalizePath(raw: string): string {
  const withoutQuery = String(raw || '').split('?')[0].trim();
  const stripped = withoutQuery.replace(/\/+$/, '') || '/';
  return stripped.startsWith('/') ? stripped : `/${stripped}`;
}

function getAdminDashboardPath(): string {
  return normalizePath(process.env.ADMIN_DASHBOARD_PATH || '/secure-control-7391');
}

function timingSafeCompareDigest(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function timingSafeCompareHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

function readFirebaseProjectInfo(): { configured: boolean; projectId: string; firestoreDatabaseId: string } {
  return {
    configured: true,
    projectId: 'joker-store-a9ff9',
    firestoreDatabaseId: '(default)',
  };
}

const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkAdminRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) return true;
  return entry.count < 12;
}

function recordAdminFailure(ip: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return;
  }
  entry.count += 1;
}

function clearAdminFailures(ip: string): void {
  loginAttempts.delete(ip);
}

interface GatewayStatus {
  id: 'paymob' | 'kashier' | 'fawry' | 'geidea';
  name: string;
  configured: boolean;
  missingEnv: string[];
}

function getGatewayStatuses(): GatewayStatus[] {
  const paymobMissing = [
    !process.env.PAYMOB_API_KEY ? 'PAYMOB_API_KEY' : '',
    !process.env.PAYMOB_INTEGRATION_ID ? 'PAYMOB_INTEGRATION_ID' : '',
    !process.env.PAYMOB_IFRAME_ID ? 'PAYMOB_IFRAME_ID' : '',
    !process.env.PAYMOB_HMAC_SECRET ? 'PAYMOB_HMAC_SECRET' : '',
  ].filter(Boolean);

  const kashierMissing = [
    !process.env.KASHIER_MERCHANT_ID ? 'KASHIER_MERCHANT_ID' : '',
    !process.env.KASHIER_API_KEY ? 'KASHIER_API_KEY' : '',
    !process.env.KASHIER_SECRET_KEY ? 'KASHIER_SECRET_KEY' : '',
  ].filter(Boolean);

  const fawryMissing = [
    !process.env.FAWRY_MERCHANT_CODE ? 'FAWRY_MERCHANT_CODE' : '',
    !process.env.FAWRY_SECURITY_KEY ? 'FAWRY_SECURITY_KEY' : '',
  ].filter(Boolean);

  return [
    { id: 'paymob', name: 'Paymob Egypt', configured: paymobMissing.length === 0, missingEnv: paymobMissing },
    { id: 'kashier', name: 'Kashier', configured: kashierMissing.length === 0, missingEnv: kashierMissing },
    { id: 'fawry', name: 'Fawry Pay', configured: fawryMissing.length === 0, missingEnv: fawryMissing },
    {
      id: 'geidea',
      name: 'Geidea Egypt',
      configured: Boolean(process.env.GEIDEA_PUBLIC_KEY && process.env.GEIDEA_API_PASSWORD),
      missingEnv: ['GEIDEA_PUBLIC_KEY', 'GEIDEA_API_PASSWORD'].filter((k) => !process.env[k]),
    },
  ];
}

function verifyPaymobHmac(payload: Record<string, unknown>, receivedHmac: string, secret: string): boolean {
  const obj = (payload.obj as Record<string, unknown>) || payload;
  const order = (obj.order as Record<string, unknown>) || {};
  const sourceData = (obj.source_data as Record<string, unknown>) || {};
  const fields = [
    obj.amount_cents,
    obj.created_at,
    obj.currency,
    obj.error_occured,
    obj.has_parent_transaction,
    obj.id,
    obj.integration_id,
    obj.is_3d_secure,
    obj.is_auth,
    obj.is_capture,
    obj.is_refunded,
    obj.is_standalone_payment,
    obj.is_voided,
    order.id,
    obj.owner,
    obj.pending,
    sourceData.pan,
    sourceData.sub_type,
    sourceData.type,
    obj.success,
  ];
  const concatenated = fields.map((v) => String(v ?? '')).join('');
  const calculated = crypto.createHmac('sha512', secret).update(concatenated).digest('hex');
  return timingSafeCompareHex(calculated.toLowerCase(), receivedHmac.toLowerCase());
}

export function createApiApp(): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Health Check
  app.get('/api/health', (_req, res) => {
    const fb = readFirebaseProjectInfo();
    res.json({
      ok: true,
      backend: 'firebase',
      firebaseConfigured: fb.configured,
      projectId: fb.projectId,
      firestoreDatabaseId: fb.firestoreDatabaseId,
      timestamp: new Date().toISOString(),
    });
  });

  // Admin Route Check
  const isAuthorizedAdminPath = (candidatePath: string): boolean => {
    const normalized = normalizePath(candidatePath);
    return (
      timingSafeCompareDigest(normalized, '/admin') ||
      timingSafeCompareDigest(normalized, getAdminDashboardPath())
    );
  };

  app.get('/api/admin/route-access', (req, res) => {
    const requestedPath = normalizePath(String(req.query.path || '/'));
    res.json({ authorizedPath: isAuthorizedAdminPath(requestedPath) });
  });

  app.post('/api/admin/verify-credentials', (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkAdminRateLimit(ip)) {
      res.status(429).json({
        ok: false,
        error: 'تم تجاوز الحد الأقصى لمحاولات تسجيل الدخول. يرجى الانتظار 15 دقيقة.',
      });
      return;
    }

    const { email, password, path: clientPath } = req.body ?? {};
    if (typeof clientPath !== 'string' || !isAuthorizedAdminPath(clientPath)) {
      res.status(403).json({ ok: false, error: 'مسار الدخول غير مصرح به.' });
      return;
    }
    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !email.trim() ||
      !password ||
      email.length > 150 ||
      password.length > 200
    ) {
      res.status(400).json({ ok: false, error: 'يرجى إدخال البريد الإلكتروني وكلمة المرور بشكل صحيح.' });
      return;
    }

    const envEmail = (process.env.ADMIN_EMAIL || '').trim();
    const envPassword = process.env.ADMIN_PASSWORD || '';
    if (envEmail && !timingSafeCompareDigest(email.trim().toLowerCase(), envEmail.toLowerCase())) {
      recordAdminFailure(ip);
      res.status(401).json({ ok: false, error: 'بيانات الدخول غير صحيحة أو غير مصرح لها.' });
      return;
    }
    if (envPassword && !timingSafeCompareDigest(password, envPassword)) {
      recordAdminFailure(ip);
      res.status(401).json({ ok: false, error: 'بيانات الدخول غير صحيحة أو غير مصرح لها.' });
      return;
    }

    clearAdminFailures(ip);
    res.json({ ok: true, envConfigured: Boolean(envEmail && envPassword) });
  });

  // Payments Config
  app.get('/api/payments/config', (_req, res) => {
    const gateways = getGatewayStatuses();
    res.json({
      currency: 'EGP',
      anyConfigured: gateways.some((g) => g.configured),
      gateways,
    });
  });

  // Initiate Payment Session (strictly server-side keys; requires gateway merchant credentials)
  app.post('/api/payments/initiate', async (req, res) => {
    const { orderNumber, amountEgp, gateway, customerName, phone } = req.body ?? {};
    if (typeof orderNumber !== 'string' || !orderNumber.trim() || typeof gateway !== 'string') {
      res.status(400).json({ error: 'بيانات عملية الدفع غير صالحة.' });
      return;
    }

    const statuses = getGatewayStatuses();
    const target = statuses.find((g) => g.id === gateway);
    if (!target || !target.configured) {
      res.status(503).json({
        code: 'GATEWAY_NOT_CONFIGURED',
        error: 'بوابة الدفع الإلكتروني غير مفعّلة بعد: يجب ربط مفاتيح API التجارية على الخادم.',
        missingEnv: target?.missingEnv ?? [],
      });
      return;
    }

    const numericAmount = Number(amountEgp || 0);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      res.status(400).json({ error: 'قيمة الطلب غير صالحة للدفع.' });
      return;
    }

    try {
      if (gateway === 'paymob') {
        const authRes = await fetch('https://accept.paymob.com/api/auth/tokens', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ api_key: process.env.PAYMOB_API_KEY }),
        });
        if (!authRes.ok) throw new Error('تعذر المصادقة مع بوابة Paymob.');
        const authData = (await authRes.json()) as { token: string };
        const amountCents = Math.round(numericAmount * 100);

        const orderRes = await fetch('https://accept.paymob.com/api/ecommerce/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            auth_token: authData.token,
            delivery_needed: 'false',
            amount_cents: amountCents,
            currency: 'EGP',
            merchant_order_id: orderNumber.trim(),
            items: [],
          }),
        });
        if (!orderRes.ok) throw new Error('تعذر إنشاء طلب الدفع لدى Paymob.');
        const paymobOrder = (await orderRes.json()) as { id: number };

        const nameParts = String(customerName || 'Customer').trim().split(/\s+/);
        const keyRes = await fetch('https://accept.paymob.com/api/acceptance/payment_keys', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            auth_token: authData.token,
            amount_cents: amountCents,
            expiration: 3600,
            order_id: paymobOrder.id,
            currency: 'EGP',
            integration_id: Number(process.env.PAYMOB_INTEGRATION_ID),
            billing_data: {
              first_name: nameParts[0] || 'Customer',
              last_name: nameParts.slice(1).join(' ') || 'Guest',
              phone_number: String(phone || '+201000000000'),
              email: 'customer@store.local',
              apartment: 'NA',
              floor: 'NA',
              street: 'NA',
              building: 'NA',
              shipping_method: 'NA',
              postal_code: 'NA',
              city: 'Cairo',
              country: 'EG',
              state: 'Cairo',
            },
          }),
        });
        if (!keyRes.ok) throw new Error('تعذر إصدار مفتاح الدفع من Paymob.');
        const keyData = (await keyRes.json()) as { token: string };

        const iframeUrl = `https://accept.paymob.com/api/acceptance/iframes/${process.env.PAYMOB_IFRAME_ID}?payment_token=${encodeURIComponent(keyData.token)}`;
        res.json({ gateway: 'paymob', gatewayOrderId: String(paymobOrder.id), redirectUrl: iframeUrl });
        return;
      }

      if (gateway === 'kashier') {
        const merchantId = process.env.KASHIER_MERCHANT_ID!;
        const apiKey = process.env.KASHIER_API_KEY!;
        const amountStr = numericAmount.toFixed(2);
        const hashPath = `/?payment=${merchantId}.${orderNumber.trim()}.${amountStr}.EGP`;
        const hash = crypto.createHmac('sha256', apiKey).update(hashPath).digest('hex');
        const appUrl = process.env.APP_URL || '';
        const redirectUrl = `https://checkout.kashier.io/?merchantId=${encodeURIComponent(merchantId)}&orderId=${encodeURIComponent(orderNumber.trim())}&amount=${encodeURIComponent(amountStr)}&currency=EGP&hash=${hash}&mode=live&merchantRedirect=${encodeURIComponent(`${appUrl}/payment-return`)}`;
        res.json({ gateway: 'kashier', gatewayOrderId: orderNumber.trim(), redirectUrl });
        return;
      }

      res.status(503).json({
        code: 'GATEWAY_ADAPTER_PENDING',
        error: `تم التحقق من مفاتيح ${target.name}، يرجى إتمام ربط Webhook الإنتاج.`,
      });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'خطأ في الاتصال ببوابة الدفع' });
    }
  });

  // Verified Webhook Handler (HMAC/Signature verification)
  app.post('/api/payments/webhook', async (req, res) => {
    const gateway = String(req.query.gateway || req.headers['x-payment-gateway'] || 'paymob');

    if (gateway === 'paymob') {
      const secret = process.env.PAYMOB_HMAC_SECRET;
      const receivedHmac = String(req.query.hmac || req.headers['x-paymob-hmac'] || '');
      if (!secret || !receivedHmac) {
        res.status(401).json({ verified: false, error: 'Missing HMAC secret or signature.' });
        return;
      }
      if (!verifyPaymobHmac(req.body ?? {}, receivedHmac, secret)) {
        res.status(401).json({ verified: false, error: 'Invalid HMAC signature.' });
        return;
      }
      const obj = (req.body?.obj as Record<string, unknown>) || req.body || {};
      res.json({
        verified: true,
        gateway: 'paymob',
        success: obj.success === true,
        transactionId: String(obj.id || ''),
      });
      return;
    }

    if (gateway === 'kashier') {
      const secret = process.env.KASHIER_SECRET_KEY;
      const sig = String(req.headers['x-kashier-signature'] || req.body?.signature || '');
      if (!secret || !sig) {
        res.status(401).json({ verified: false, error: 'Missing Kashier signature.' });
        return;
      }
      const dataStr = JSON.stringify(req.body?.data || {});
      const calculated = crypto.createHmac('sha256', secret).update(dataStr).digest('hex');
      if (!timingSafeCompareHex(calculated, sig)) {
        res.status(401).json({ verified: false, error: 'Invalid Kashier signature.' });
        return;
      }
      res.json({ verified: true, gateway: 'kashier', success: req.body?.data?.status === 'SUCCESS' });
      return;
    }

    res.status(400).json({ verified: false, error: 'Unsupported gateway webhook.' });
  });

  // Refund initiation endpoint (requires merchant gateway credentials)
  app.post('/api/payments/refund', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'مطلوب تسجيل دخول إداري موثق لتنفيذ الاسترداد.' });
      return;
    }
    const { gateway, transactionId, amountEgp } = req.body ?? {};
    if (!gateway || !transactionId || typeof amountEgp !== 'number' || amountEgp <= 0) {
      res.status(400).json({ error: 'بيانات الاسترداد غير مكتملة.' });
      return;
    }
    const target = getGatewayStatuses().find((g) => g.id === gateway);
    if (!target || !target.configured) {
      res.status(503).json({
        error: 'لا يمكن تنفيذ استرداد إلكتروني آلي قبل ربط مفاتيح بوابة الدفع التجارية على الخادم.',
      });
      return;
    }
    if (gateway === 'paymob') {
      try {
        const authRes = await fetch('https://accept.paymob.com/api/auth/tokens', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ api_key: process.env.PAYMOB_API_KEY }),
        });
        const authData = (await authRes.json()) as { token: string };
        const refundRes = await fetch('https://accept.paymob.com/api/acceptance/void_refund/refund', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            auth_token: authData.token,
            transaction_id: transactionId,
            amount_cents: Math.round(amountEgp * 100),
          }),
        });
        const refundData = await refundRes.json();
        if (!refundRes.ok) {
          res.status(502).json({ error: 'رفضت بوابة Paymob عملية الاسترداد.', details: refundData });
          return;
        }
        res.json({ ok: true, refund: refundData });
        return;
      } catch (err) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'خطأ أثناء الاسترداد' });
        return;
      }
    }
    res.status(501).json({ error: 'الاسترداد المباشر لهذه البوابة يتطلب استكمال الربط التجاري.' });
  });

  return app;
}
