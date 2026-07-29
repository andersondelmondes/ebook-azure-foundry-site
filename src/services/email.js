const { Resend } = require('resend');
const config = require('../config');
const { businessLog, logger } = require('../logger');

let resend;
if (config.email.resendApiKey) {
  resend = new Resend(config.email.resendApiKey);
}

function renderWelcomeHtml({ name, downloadUrl, orderId, publicUrl }) {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="font-family: 'Inter', system-ui, sans-serif; background:#f3f2f1; color:#201f1e; margin:0; padding:24px 0;">
  <div style="max-width:560px; margin:0 auto; background:#ffffff; border-radius:16px; padding:40px 32px;">
    <div style="text-align:center; margin-bottom:32px;">
      <span style="display:inline-block; background:#00D4AA; color:#0A2540; font-weight:700; padding:6px 12px; border-radius:8px; letter-spacing:0.05em;">DATA SQUAD</span>
    </div>
    <h1 style="font-size:24px; line-height:1.3; margin:0 0 16px;">Obrigado pela compra, ${name}!</h1>
    <p style="font-size:16px; line-height:1.6; color:#605e5c;">
      Seu ebook <strong>Azure Foundry AI — Guia para Certificacao AI-901</strong> esta pronto para download.
    </p>

    <div style="text-align:center; margin:32px 0;">
      <a href="${downloadUrl}" style="display:inline-block; background:#00D4AA; color:#0A2540; font-weight:700; text-decoration:none; padding:14px 32px; border-radius:12px; font-size:16px;">Baixar meu ebook</a>
    </div>

    <p style="font-size:13px; color:#605e5c; margin-top:24px;">
      O link expira em ${config.download.expiryHours}h e permite ate ${config.download.maxUses} downloads.
      Se precisar regerar: <a href="${publicUrl}/api/download/regenerate" style="color:#635BFF;">solicite um novo link</a>.
    </p>

    <hr style="border:0; border-top:1px solid #edebe9; margin:32px 0;">
    <p style="font-size:13px; color:#605e5c;">
      Pedido: <code style="font-family:'JetBrains Mono', monospace;">${orderId}</code><br/>
      Qualquer duvida, responda este email.
    </p>
    <p style="font-size:12px; color:#888988; margin-top:24px;">
      &copy; 2026 Rodolfo Barbosa / Data Squad. Todos os direitos reservados.
    </p>
  </div>
</body>
</html>`;
}

class EmailService {
  async sendWelcome({ name, email, downloadUrl, orderId }) {
    const html = renderWelcomeHtml({ name, downloadUrl, orderId, publicUrl: config.publicUrl });
    const subject = 'Seu ebook Azure Foundry AI chegou!';

    if (!resend) {
      logger.warn('email.no_provider', { reason: 'RESEND_API_KEY ausente — logando ao inves de enviar' });
      businessLog.warn('emailFailed', { recipient: email, template: 'welcome', reason: 'no_provider' });
      return { id: 'mock', status: 'skipped' };
    }

    try {
      const result = await resend.emails.send({
        from: config.email.from,
        to: email,
        subject,
        html,
        tags: [{ name: 'type', value: 'welcome' }],
      });
      businessLog.info('emailSent', { recipient: email, template: 'welcome', messageId: result.id });
      return result;
    } catch (err) {
      businessLog.error('emailFailed', { recipient: email, template: 'welcome', error: err.message });
      throw err;
    }
  }
}

module.exports = new EmailService();