import { createHash, randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { parseEnv } from 'node:util';
import { OAuth2Client } from 'google-auth-library';

const envFile = new URL('../../.env', import.meta.url);
const local = parseEnv(await readFile(envFile, 'utf8'));
if (!local.GOOGLE_CLIENT_ID || !local.GOOGLE_CLIENT_SECRET || !local.GOOGLE_REDIRECT_URI) {
  throw new Error('Completa la configuración del cliente Google en el .env de la raíz.');
}
const client = new OAuth2Client({
  clientId: local.GOOGLE_CLIENT_ID,
  clientSecret: local.GOOGLE_CLIENT_SECRET,
  redirectUri: local.GOOGLE_REDIRECT_URI,
});
const state = 'gmail.' + randomBytes(24).toString('base64url');
const verifier = randomBytes(32).toString('base64url');
const terminal = createInterface({ input: process.stdin, output: process.stdout });
try {
  const sender = (await terminal.question('Dirección Gmail que enviará los códigos: ')).trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(sender)) throw new Error('Dirección de correo inválida.');
  const authorization = client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    login_hint: sender,
    scope: ['openid', 'email', 'https://www.googleapis.com/auth/gmail.send'],
    state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  });
  console.log(authorization);
  const redirected = new URL((await terminal.question('Pega aquí la URL completa después de autorizar: ')).trim());
  const expected = new URL(local.GOOGLE_REDIRECT_URI);
  if (redirected.origin !== expected.origin || redirected.pathname !== expected.pathname ||
      redirected.searchParams.get('state') !== state || !redirected.searchParams.has('code')) {
    throw new Error('El retorno de Google no coincide con esta solicitud de autorización.');
  }

  let tokens;
  let identity;
  try {
    ({ tokens } = await client.getToken({ code: redirected.searchParams.get('code'), codeVerifier: verifier }));
    identity = (await client.verifyIdToken({ idToken: tokens.id_token, audience: local.GOOGLE_CLIENT_ID })).getPayload();
  } catch {
    throw new Error('Google no permitió intercambiar el código. Ejecuta nuevamente la autorización.');
  }
  if (!tokens.refresh_token || !identity?.email_verified || identity.email?.toLowerCase() !== sender) {
    throw new Error('Google no devolvió autorización offline para la cuenta remitente indicada.');
  }

  let configuration = (await readFile(envFile, 'utf8')).trimEnd();
  for (const [key, value] of Object.entries({
    GMAIL_SENDER_EMAIL: sender,
    GMAIL_REFRESH_TOKEN: tokens.refresh_token,
    EMAIL_MFA_ENABLED: 'true',
  })) {
    const setting = key + '=' + JSON.stringify(value);
    const oldSetting = new RegExp('^' + key + '=.*$', 'm');
    configuration = oldSetting.test(configuration) ? configuration.replace(oldSetting, () => setting) : configuration + '\n' + setting;
  }
  await writeFile(envFile, configuration + '\n', { mode: 0o600 });
  console.log('Autorización guardada. Recrea el contenedor users para activar los códigos por correo.');
} finally {
  terminal.close();
}
