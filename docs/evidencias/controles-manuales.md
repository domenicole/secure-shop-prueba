# Evidencias de controles verificados sobre el entorno completo

Estas evidencias complementan las pruebas automatizadas (`OrderApiTests` y `SecurityControlsTests`). Verifican
los controles que dependen de la infraestructura real: gateway, MySQL y la comunicación entre servicios.

Entorno: `docker compose up --build` desde volúmenes vacíos, con el seed de usuarios
(`docker compose exec users node dist/database/seed.js`) y el de productos (`PRODUCT_ENABLE_SEED=true`).
Todas las solicitudes pasan por el gateway (`http://localhost:8088`). Los tokens se omiten.

Para reproducirlas: `SEED_DEMO_PASSWORD=<contraseña demo> bash docs/evidencias/generar-evidencias.sh <directorio-de-salida>`.

## 1. Flujo real con auditoría y correlación (R1, R2, T1, E1)

El cliente `mgomez` crea una orden y el operador `amendoza` la confirma. Cada solicitud lleva su propio `X-Request-Id`.

```
POST /api/v1/orders            X-Request-Id: ev-crear-001       → HTTP 201, X-Request-Id: ev-crear-001
PATCH /api/v1/orders/{id}/status  {"status":"CONFIRMED"}  X-Request-Id: ev-confirmar-001  → HTTP 200
Stock de PROD-001 antes: 10, después: 8
```

El precio unitario guardado (`1200.00`) y el subtotal (`2400.00`) los calcula el servidor a partir del catálogo.

Eventos de auditoría en los logs de `orders` (`docker compose logs orders | grep AUDIT`):

```
2026-12-10T16:57:27.306Z  INFO 1 --- [order] [io-8080-exec-10] [ev-crear-001] AUDIT : action=ORDER_CREATED orderId=eb27984d-21ea-4384-91e2-84fdfb578e22 ownerId=7a28ab1b-a81d-4ee3-8fe5-8b899eb3be57 status=PENDING total=2400.00 actorId=7a28ab1b-a81d-4ee3-8fe5-8b899eb3be57 roles=[CLIENTE] requestId=ev-crear-001
2026-12-10T16:58:47.652Z  INFO 1 --- [order] [nio-8080-exec-9] [ev-confirmar-001] AUDIT : action=ORDER_STATUS_CHANGED orderId=eb27984d-21ea-4384-91e2-84fdfb578e22 from=PENDING to=CONFIRMED actorId=5b0638d2-071e-433b-af29-7bf011440a43 roles=[OPERADOR] requestId=ev-confirmar-001
```

Búsqueda de tokens en todo el log de `orders` (I3):

```
$ docker compose logs orders | grep -ciE "bearer|eyJ"
0
```

El cliente intenta pasar su orden a `COMPLETED` (E1):

```
{"error":"Forbidden","fieldErrors":{},"message":"Solo puede cancelar sus órdenes","path":"/api/v1/orders/eb27984d-21ea-4384-91e2-84fdfb578e22/status","status":403,"timestamp":"2026-12-10T16:57:29.049239001Z"}
HTTP 403
```

## 2. Errores sin detalles internos (I2)

```
$ curl /api/v1/orders/no-es-un-uuid
{"error":"Bad Request","fieldErrors":{},"message":"JSON, tipo de dato o UUID inválido","path":"/api/v1/orders/no-es-un-uuid","status":400,"timestamp":"2026-12-10T16:57:29.119034422Z"}
HTTP 400

$ curl -X POST /api/v1/orders -d "{malformado"
{"error":"Bad Request","fieldErrors":{},"message":"JSON, tipo de dato o UUID inválido","path":"/api/v1/orders","status":400,"timestamp":"2026-12-10T16:57:29.193287184Z"}
HTTP 400
```

Ninguna respuesta incluye la traza, el nombre de la excepción ni el SQL.

## 3. Mínimo privilegio de la cuenta `order_app` (E3)

Se ejecuta dentro del contenedor `order-db` con las credenciales de la aplicación:

```
mysql -u order_app order_db -e "SELECT COUNT(*) AS ordenes FROM orders"
ordenes
1

mysql -u order_app order_db -e "DELETE FROM orders"
ERROR 1142 (42000) at line 1: DELETE command denied to user 'order_app'@'localhost' for table 'orders'

mysql -u order_app order_db -e "DROP TABLE orders"
ERROR 1142 (42000) at line 1: DROP command denied to user 'order_app'@'localhost' for table 'orders'

mysql -u order_app order_db -e "ALTER TABLE orders ADD COLUMN x INT"
ERROR 1142 (42000) at line 1: ALTER command denied to user 'order_app'@'localhost' for table 'orders'

mysql -u order_app order_db -e "CREATE TABLE intruso (id INT)"
ERROR 1142 (42000) at line 1: CREATE command denied to user 'order_app'@'localhost' for table 'intruso'

mysql -u order_app order_db -e "SHOW GRANTS"
Grants for order_app@%
GRANT USAGE ON *.* TO `order_app`@`%`
GRANT SELECT, INSERT, UPDATE, DELETE ON `order_db`.`order_items` TO `order_app`@`%`
GRANT SELECT, INSERT, UPDATE ON `order_db`.`orders` TO `order_app`@`%`
```

## 4. Límite de frecuencia en el gateway (D3)

50 `POST /api/v1/orders` en paralelo (10 a la vez) con un cuerpo vacío. Las que pasan el límite llegan al servicio
y se rechazan por validación (400). El resto las corta el gateway (429) antes de llegar a Órdenes.

```
     36 400
     14 429
```
