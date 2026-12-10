// Seed de órdenes de ejemplo.
//
// No escribe en order_db: inicia sesión con usuarios demo y crea las órdenes
// por la API, así que los usuarios, productos y precios salen de sus servicios
// y los datos quedan coherentes entre microservicios.
//
// Uso: docker compose --profile seed run --rm orders-seed
// Requiere que antes se hayan cargado los seeds de usuarios y de productos.

import { randomUUID } from 'node:crypto';

const API_URL = (process.env.API_URL ?? 'http://gateway:8088').replace(/\/+$/, '');
const ADMIN_USER = process.env.SEED_ADMIN_USER ?? 'jperez';
const OPERATOR_USER = process.env.SEED_OPERATOR_USER ?? 'amendoza';
const PASSWORD = process.env.SEED_DEMO_PASSWORD;
const DEMO_ACCESS_CODE = process.env.DEMO_ACCESS_CODE ?? '';

// Marca para reconocer las órdenes del seed y no duplicarlas al repetirlo.
const MARK = 'Seed demo';

// Órdenes de ejemplo. "as" indica quién la crea y "then" el estado final.
const ORDERS = [
  {
    as: 'admin',
    observations: `${MARK}: pedido pendiente del cliente`,
    items: [{ sku: 'PROD-001', quantity: 1 }, { sku: 'PROD-002', quantity: 2 }],
  },
  {
    as: 'operator',
    observations: `${MARK}: pedido confirmado por el operador`,
    items: [{ sku: 'PROD-003', quantity: 3 }],
    then: 'CONFIRMED',
  },
  {
    as: 'operator',
    observations: `${MARK}: pedido cancelado`,
    items: [{ sku: 'PROD-002', quantity: 1 }],
    then: 'CANCELLED',
  },
];

class ApiError extends Error {
  constructor(method, path, status, body) {
    super(`${method} ${path} -> ${status} ${body}`);
    this.status = status;
  }
}

async function api(method, path, { token, body } = {}) {
  const headers = { Accept: 'application/json', 'X-Request-Id': `seed-${randomUUID()}` };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  const text = await response.text();
  if (!response.ok) throw new ApiError(method, path, response.status, text.slice(0, 300));
  return text ? JSON.parse(text) : null;
}

async function login(identifier) {
  let session = await api('POST', '/api/v1/auth/login', { body: { identifier, password: PASSWORD } });

  if (session.requiresEmailCode) {
    if (session.method !== 'demo' || !/^[0-9]{6}$/.test(DEMO_ACCESS_CODE)) {
      throw new Error(`${identifier} requiere código por correo; configure DEMO_ACCESS_CODE o EMAIL_MFA_ENABLED=false`);
    }
    session = await api('POST', '/api/v1/auth/email-code/verify', {
      body: { challengeId: session.challengeId, code: DEMO_ACCESS_CODE },
    });
  }
  if (!session.accessToken || !session.user?.id) {
    throw new Error(`Respuesta de login incompleta para ${identifier}`);
  }
  console.log(`Sesión iniciada: ${identifier} (${session.user.roles.join(', ')})`);
  return { token: session.accessToken, user: session.user };
}

async function catalogBySku(token) {
  const products = await api('GET', '/api/v1/products/?limit=100', { token });
  const bySku = new Map(products.filter(p => p.estado).map(p => [p.sku, p]));

  const missing = [...new Set(ORDERS.flatMap(o => o.items.map(i => i.sku)))].filter(sku => !bySku.has(sku));
  if (missing.length) {
    throw new Error(`Faltan productos activos en el catálogo: ${missing.join(', ')}. `
      + 'Cargue antes el seed de productos (PRODUCT_ENABLE_SEED=true).');
  }
  return bySku;
}

async function existingSeedOrders(token, userId) {
  const page = await api('GET', `/api/v1/orders/user/${userId}?size=100`, { token });
  return page.content.filter(o => o.observations?.startsWith(MARK));
}

function toItem(product, quantity) {
  return {
    productId: product.id,
    productSku: product.sku,
    productName: product.nombre,
    unitPrice: product.precio_venta,
    quantity,
  };
}

async function main() {
  if (!PASSWORD) throw new Error('Configure SEED_DEMO_PASSWORD');

  const sessions = { admin: await login(ADMIN_USER), operator: await login(OPERATOR_USER) };
  const customer = sessions.admin.user;

  const already = await existingSeedOrders(sessions.admin.token, customer.id);
  if (already.length) {
    console.log(`Ya existen ${already.length} órdenes del seed para ${customer.username}; no se crean de nuevo.`);
    return;
  }

  const catalog = await catalogBySku(sessions.operator.token);

  for (const spec of ORDERS) {
    const { token } = sessions[spec.as];
    let order = await api('POST', '/api/v1/orders', {
      token,
      body: {
        userId: customer.id,
        observations: spec.observations,
        items: spec.items.map(i => toItem(catalog.get(i.sku), i.quantity)),
      },
    });
    if (spec.then) {
      order = await api('PATCH', `/api/v1/orders/${order.id}/status`, { token, body: { status: spec.then } });
    }
    console.log(`Orden ${order.id} | ${order.status} | total ${order.total} | creada por ${sessions[spec.as].user.username}`);
  }
  console.log(`Seed de órdenes completado: ${ORDERS.length} órdenes para ${customer.username}.`);
}

main().catch(error => {
  console.error(`Seed de órdenes falló: ${error.message}`);
  process.exit(1);
});
