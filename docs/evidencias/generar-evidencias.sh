#!/usr/bin/env bash
# Genera las evidencias manuales de docs/evidencias contra el stack levantado con compose y los seeds cargados.
# Uso: SEED_DEMO_PASSWORD=<contraseña demo> bash docs/evidencias/generar-evidencias.sh docs/evidencias/salida
set -u
G=http://127.0.0.1:8088/api/v1
OUT=${1:?directorio de salida}
PASSWORD=${SEED_DEMO_PASSWORD:?Configura SEED_DEMO_PASSWORD}
DC="docker compose"
mkdir -p "$OUT"
json() { python -I -c "import sys,json;d=json.load(sys.stdin);print(eval(sys.argv[1]))" "$1"; }
login() { curl -s -X POST $G/auth/login -H 'Content-Type: application/json' \
  -d "{\"identifier\":\"$1\",\"password\":\"$PASSWORD\"}" | json "d['accessToken']"; }
mask() { sed -E 's/eyJ[A-Za-z0-9._-]+/<token-omitido>/g'; }

CLIENT=$(login mgomez)
OPER=$(login amendoza)
LAPTOP=$(curl -s "$G/products/" -H "Authorization: Bearer $CLIENT" | json "[p for p in d if p['sku']=='PROD-001'][0]['id']")
STOCK_BEFORE=$(curl -s "$G/products/$LAPTOP" -H "Authorization: Bearer $CLIENT" | json "d['stock']")

# 1. Flujo real por el gateway, con auditoría y correlación
{
  echo "### Crear orden como CLIENTE (mgomez), X-Request-Id: ev-crear-001"
  echo '$ curl -X POST /api/v1/orders -H "X-Request-Id: ev-crear-001" ...'
  CREATED=$(curl -s -i -X POST $G/orders -H "Authorization: Bearer $CLIENT" -H 'Content-Type: application/json' \
    -H 'X-Request-Id: ev-crear-001' \
    -d "{\"userId\":\"$(curl -s $G/auth/me -H "Authorization: Bearer $CLIENT" | json "d['userId']")\",\"items\":[{\"productId\":\"$LAPTOP\",\"productSku\":\"PROD-001\",\"productName\":\"Laptop\",\"unitPrice\":1200.00,\"quantity\":2}]}")
  echo "$CREATED" | grep -iE '^HTTP|^x-request-id' ; echo "$CREATED" | tail -1
  ORDER=$(echo "$CREATED" | tail -1 | json "d['id']")
  echo
  echo "### Confirmar la orden como OPERADOR (amendoza), X-Request-Id: ev-confirmar-001"
  curl -s -o /dev/null -w 'HTTP %{http_code}\n' -X PATCH $G/orders/$ORDER/status -H "Authorization: Bearer $OPER" \
    -H 'Content-Type: application/json' -H 'X-Request-Id: ev-confirmar-001' -d '{"status":"CONFIRMED"}'
  echo "Stock de PROD-001 antes: $STOCK_BEFORE, después: $(curl -s "$G/products/$LAPTOP" -H "Authorization: Bearer $CLIENT" | json "d['stock']")"
  echo
  echo "### Logs de orders (eventos AUDIT)"
  echo '$ docker compose logs orders | grep AUDIT'
  $DC logs --no-color orders | grep AUDIT | sed -E 's/^orders-1 +\| //' | mask
  echo
  echo "### El CLIENTE intenta cambiar el estado a COMPLETED (E1)"
  curl -s -w '\nHTTP %{http_code}\n' -X PATCH $G/orders/$ORDER/status -H "Authorization: Bearer $CLIENT" \
    -H 'Content-Type: application/json' -d '{"status":"COMPLETED"}'
} > "$OUT/flujo.txt" 2>&1

# 2. Errores sin detalles internos (I2)
{
  echo '$ curl /api/v1/orders/no-es-un-uuid'
  curl -s -w '\nHTTP %{http_code}\n' $G/orders/no-es-un-uuid -H "Authorization: Bearer $CLIENT"
  echo
  echo '$ curl -X POST /api/v1/orders -d "{malformado"'
  curl -s -w '\nHTTP %{http_code}\n' -X POST $G/orders -H "Authorization: Bearer $CLIENT" -H 'Content-Type: application/json' -d '{malformado'
} > "$OUT/errores.txt" 2>&1

# 3. Mínimo privilegio de order_app (E3)
{
  for sql in "SELECT COUNT(*) AS ordenes FROM orders" "DELETE FROM orders" "DROP TABLE orders" \
             "ALTER TABLE orders ADD COLUMN x INT" "CREATE TABLE intruso (id INT)" "SHOW GRANTS"; do
    echo "mysql -u order_app order_db -e \"$sql\""
    $DC exec -T order-db sh -c "MYSQL_PWD=\"\$MYSQL_PASSWORD\" mysql -u order_app order_db -e \"$sql\"" 2>&1 | grep -v "Using a password"
    echo
  done
} > "$OUT/minimo-privilegio.txt" 2>&1

# 4. Rate limit del gateway (D3): 50 POST concurrentes
{
  echo "50 POST /api/v1/orders en paralelo (10 a la vez), conteo por código HTTP:"
  seq 50 | xargs -P 10 -I{} curl -s -o /dev/null -w '%{http_code}\n' -X POST $G/orders \
    -H "Authorization: Bearer $CLIENT" -H 'Content-Type: application/json' -d '{}' | sort | uniq -c
} > "$OUT/rate-limit.txt" 2>&1

echo listo
