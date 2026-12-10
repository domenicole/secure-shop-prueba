import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client } from 'google-auth-library';
import { randomBytes } from 'node:crypto';

function encodeBody(content: string): string {
  return Buffer.from(content, 'utf8').toString('base64').match(/.{1,76}/g)!.join('\r\n');
}

function securityEmail(sender: string, recipient: string, value: string, reset = false, event?: string): string {
  const boundary = 'secureshop-' + randomBytes(16).toString('hex');
  const title = event ?? (reset ? 'Contraseña restablecida' : 'Verifica tu inicio de sesión');
  const label = event ? 'Cambio registrado' : reset ? 'Tu nueva contraseña' : 'Tu código de verificación';
  const instruction = event ? 'Se registró un cambio en tu cuenta de SecureShop.' : reset ? 'Usa esta contraseña para iniciar sesión en SecureShop.' : 'Ingresa este código en la pantalla de verificación de SecureShop.';
  const note = event ? 'Si reconoces esta actividad, puedes ignorar este correo.' : reset ? 'Cambia la contraseña desde tu perfil después de iniciar sesión.' : 'El código vence en <strong>5 minutos</strong> y solo se puede usar una vez.';
  const footer = event ? 'Si no reconoces el cambio, comunícate con el administrador de SecureShop.' : reset ? 'Si no solicitaste el restablecimiento, comunícate con el administrador de SecureShop.' : 'Si no solicitaste este código, puedes ignorar este correo.';
  const subject = Buffer.from('SecureShop | ' + (event ?? (reset ? 'Contraseña restablecida' : 'Código de verificación'))).toString('base64');
  const plainText = [
    title,
    '',
    `${label}: ${value}`,
    '',
    note.replace(/<\/?strong>/g, ''),
    footer,
  ].join('\r\n');

  const html = `<!doctype html>
<html lang="es">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background-color:#f3f4f8;color:#17213a;font-family:Arial,Helvetica,sans-serif">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f3f4f8">
    <tr><td align="center" style="padding:32px 16px">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0"
          style="max-width:520px;background-color:#ffffff;border:1px solid #e2e6f0;border-radius:16px">
        <tr><td style="padding:24px 28px;background-color:#29245f;border-radius:15px 15px 0 0;color:#ffffff;font-size:22px;font-weight:bold">
          SecureShop
        </td></tr>
        <tr><td style="padding:28px">
          <h1 style="margin:0 0 12px;font-size:25px;line-height:1.25;color:#17213a">${title}</h1>
          <p style="margin:0 0 22px;font-size:15px;line-height:1.6;color:#46516a">
            ${instruction}
          </p>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
            <tr><td align="center" style="padding:18px 12px;background-color:#eeedff;border:1px solid #dedbff;border-radius:10px">
              <p style="margin:0 0 7px;color:#40378c;font-size:13px;font-weight:bold">${label}</p>
              <p style="margin:0;padding-left:5px;color:#312778;font-family:Consolas,'Courier New',monospace;font-size:${event ? 16 : reset ? 22 : 36}px;font-weight:bold;line-height:1.2;letter-spacing:${event ? 0 : reset ? 1 : 5}px;overflow-wrap:anywhere">${value}</p>
            </td></tr>
          </table>
          <p style="margin:18px 0 0;color:#46516a;font-size:14px;line-height:1.6">
            ${note}
          </p>
        </td></tr>
        <tr><td style="padding:17px 28px;border-top:1px solid #e2e6f0;color:#46516a;font-size:13px;line-height:1.6">
          ${footer}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  return [
    `From: SecureShop <${sender}>`,
    `To: ${recipient}`,
    `Subject: =?UTF-8?B?${subject}?=`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    encodeBody(plainText),
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    encodeBody(html),
    `--${boundary}--`,
    '',
  ].join('\r\n');
}

@Injectable()
export class GmailSender {
  private readonly client: OAuth2Client;

  constructor(private readonly config: ConfigService) {
    this.client = new OAuth2Client({
      clientId: config.get<string>('GOOGLE_CLIENT_ID'),
      clientSecret: config.get<string>('GOOGLE_CLIENT_SECRET'),
    });
    this.client.setCredentials({ refresh_token: config.get<string>('GMAIL_REFRESH_TOKEN') });
  }

  async sendCode(email: string, code: string) {
    if (!/^\d{6}$/.test(code)) throw new ServiceUnavailableException('Código de correo inválido');
    return this.send(email, code, false);
  }

  async sendResetPassword(email: string, password: string) {
    if (!/^[a-zA-Z0-9!@#%+=?_*-]{10,128}$/.test(password)) {
      throw new ServiceUnavailableException('No se pudo preparar la contraseña');
    }
    return this.send(email, password, true);
  }

  isConfigured(): boolean {
    return Boolean(this.config.get('GMAIL_SENDER_EMAIL') && this.config.get('GMAIL_REFRESH_TOKEN'));
  }

  sendAccountNotice(email: string, event: string) {
    const safeEvent = event.replace(/[<>&"']/g, '');
    return this.send(email, safeEvent, false, safeEvent);
  }

  private async send(email: string, value: string, reset: boolean, event?: string) {
    const sender = this.config.get<string>('GMAIL_SENDER_EMAIL');
    if (!sender || !this.config.get<string>('GMAIL_REFRESH_TOKEN') || /[\r\n]/.test(email)) {
      throw new ServiceUnavailableException('El envío de códigos por correo no está disponible');
    }

    try {
      await this.client.request({
        url: 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
        method: 'POST',
        data: { raw: Buffer.from(securityEmail(sender, email, value, reset, event)).toString('base64url') },
        timeout: 10000,
      });
    } catch {
      throw new ServiceUnavailableException('No se pudo enviar el correo. Intenta nuevamente más tarde');
    }
  }
}
