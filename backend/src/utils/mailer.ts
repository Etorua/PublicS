import nodemailer from 'nodemailer';

export interface MailResult {
  delivered: boolean;
  provider: 'resend' | 'smtp' | 'dev_console';
  devCode?: string;
}

/**
 * Envía el código de recuperación de contraseña de 6 dígitos con diseño oficial de PublicStore.
 * Soporta Resend API (RESEND_API_KEY) o SMTP estándar (Gmail, Outlook, Brevo, Zoho, Hostinger).
 * En entorno local sin SMTP configurado, registra el código de forma segura para pruebas.
 */
export async function sendPasswordResetEmail(params: {
  to: string;
  userName: string;
  code: string;
}): Promise<MailResult> {
  const fromEmail = process.env.MAIL_FROM || 'PublicStore <no-reply@publicstore.com.mx>';
  const subject = `${params.code} es tu código de recuperación — PublicStore`;
  const html = `
    <div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#f4f6f8;color:#0f172a;">
      <div style="background:#ffffff;border-radius:16px;padding:28px;border:1px solid #e2e8f0;">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:18px;">
          <div style="width:36px;height:36px;border-radius:10px;background:#101B2D;color:#14b8a6;font-weight:800;font-size:16px;line-height:36px;text-align:center;">PS</div>
          <div>
            <div style="font-weight:800;font-size:17px;color:#0f172a;">PublicStore</div>
            <div style="font-size:10px;letter-spacing:2px;color:#0d9488;font-weight:700;">STOREPLACE</div>
          </div>
        </div>
        <h2 style="margin:0 0 8px;font-size:20px;color:#0f172a;">Recuperación de contraseña</h2>
        <p style="margin:0 0 18px;font-size:14px;color:#475569;line-height:1.5;">
          Hola <strong>${params.userName}</strong>, recibimos una solicitud para restablecer la contraseña de tu cuenta en PublicStore.
          Usa este código de un solo uso (expira en <strong>15 minutos</strong>):
        </p>
        <div style="background:#e6f7f5;border:1px solid #99f6e4;border-radius:12px;padding:18px;text-align:center;margin-bottom:18px;">
          <span style="font-size:32px;font-weight:800;letter-spacing:8px;color:#0f766e;">${params.code}</span>
        </div>
        <p style="margin:0;font-size:12.5px;color:#64748b;line-height:1.5;">
          Si no solicitaste este cambio, puedes ignorar este correo de forma segura. Tu contraseña actual no cambiará.
        </p>
      </div>
    </div>
  `;

  // Opción 1: Resend API (recomendado en producción)
  if (process.env.RESEND_API_KEY) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [params.to],
        subject,
        html,
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Error enviando correo con Resend: ${errText}`);
    }
    return { delivered: true, provider: 'resend' };
  }

  // Opción 2: SMTP estándar (Gmail App Password, Outlook, Brevo, Hostinger, etc.)
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT || 587) === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
    await transporter.sendMail({
      from: fromEmail,
      to: params.to,
      subject,
      html,
    });
    return { delivered: true, provider: 'smtp' };
  }

  // Modo desarrollo local sin credenciales de correo configuradas aún
  console.log(`\n📧 [PublicStore Mailer · Modo Desarrollo]`);
  console.log(`   Para: ${params.to}`);
  console.log(`   Código de recuperación (15 min): ${params.code}\n`);

  const isProd = process.env.NODE_ENV === 'production';
  return {
    delivered: false,
    provider: 'dev_console',
    devCode: isProd ? undefined : params.code,
  };
}
