# SecureShop: microservicio de Órdenes

SecureShop es una tienda en línea dividida en microservicios, con un API Gateway (Traefik) como punto de entrada:

| Servicio | Tecnología | Base de datos | Responsabilidad |
|---|---|---|---|
| Usuarios (`users`) | NestJS | PostgreSQL (`users_db`) | Registro, login, JWT y roles |
| Productos (`products`) | FastAPI | PostgreSQL (`product_db`) | Catálogo, precios y stock |
| Órdenes (`orders`) | Spring Boot 4, Java 21 | MySQL 8.4 (`order_db`) | Órdenes, ítems y ajuste de stock |
| Gateway (`gateway`) | Traefik | | Enruta `/api/v1/*` y limita la frecuencia de `/api/v1/orders` |

Este repositorio entrega el microservicio de Órdenes, su modelado de amenazas STRIDE y los controles de seguridad
verificables. La matriz completa está en [`docs/STRIDE.md`](docs/STRIDE.md).

## Integrantes y aportes

| Integrante | Aportes |
|---|---|
| Doménica Nicole Villagómez Freire (Dome) | Microservicio de Órdenes: operaciones, JWT verificado en cada solicitud, roles y acceso por orden, precios desde el catálogo y ajuste de stock. Esquema de la BD (`order/db/schema.sql`) con PK, FK, NOT NULL, UNIQUE y CHECK, y cuenta `order_app` con mínimo privilegio. Seed de órdenes por la API. Pruebas de integridad (`IntegrityTests`): validación, restricción directa en la BD, reversión de transacciones y dependencias caídas. README. |
| Saray | Modelado de amenazas STRIDE (`docs/STRIDE.md`). Auditoría (`AuditLogger`) con actor y `requestId`, `RequestIdFilter` contra inyección en logs, errores sin detalles internos y límites de paginación. Rate limit en el gateway. Pruebas de seguridad (`SecurityControlsTests`), `mvn test` en el CI y evidencias sobre el entorno completo. |

## Requisitos

- Docker con Docker Compose v2.
- Para correr las pruebas fuera de Docker: JDK 21 (el proyecto incluye Maven Wrapper).

## Levantar el entorno desde una base vacía

1. Crear el archivo `.env` a partir del ejemplo y reemplazar cada `replace_with_...` por un valor aleatorio:

   ```bash
   cp .env.example .env
   ```

   En `.env` también hay que activar el seed de productos y definir la contraseña de los usuarios demo para el seed de órdenes:

   ```dotenv
   PRODUCT_ENABLE_SEED=true
   SEED_DEMO_PASSWORD=<contraseña demo, ver "Credenciales de demostración">
   ```

   `.env` está en `.gitignore`: los secretos reales nunca se suben al repositorio.

2. Levantar todo desde volúmenes vacíos:

   ```bash
   docker compose down -v
   docker compose up --build -d --wait
   ```

   Al crear el volumen de `order-db`, MySQL ejecuta `order/db/schema.sql` como root: crea las tablas con sus
   restricciones y deja a `order_app` solo con `SELECT, INSERT, UPDATE` (y `DELETE` sobre `order_items`).
   Órdenes arranca con `ddl-auto: validate`, así que no puede modificar el esquema.

3. Comprobar que los servicios responden a través del gateway (`http://localhost:8088`):

   ```bash
   curl http://localhost:8088/api/v1/health
   curl http://localhost:8088/api/v1/health/products
   curl http://localhost:8088/api/v1/health/orders
   ```

## Seeds: orden de ejecución

Los datos son coherentes entre servicios porque cada seed usa los datos reales del anterior.

| Paso | Seed | Comando | Resultado |
|---|---|---|---|
| 1 | Usuarios y roles | `docker compose exec -T users node dist/database/seed.js` | Roles `ADMIN`, `OPERADOR` y `CLIENTE`, y 5 usuarios demo |
| 2 | Productos | Automático al arrancar con `PRODUCT_ENABLE_SEED=true` | Categorías y productos `PROD-001` a `PROD-00x` con precio y stock |
| 3 | Órdenes | `docker compose --profile seed run --rm orders-seed` | 3 órdenes de `jperez`: `PENDING`, `CONFIRMED` y `CANCELLED` |

El seed de órdenes (`order/seed/seed-orders.mjs`) no escribe directamente en `order_db`. Inicia sesión con `jperez`
y con el operador `amendoza`, busca los productos por SKU en Productos y crea las órdenes con `POST /api/v1/orders`.
Así pasa por las mismas validaciones que cualquier cliente. Si se ejecuta otra vez, detecta sus órdenes y no las duplica.

Salida esperada:

```text
Sesión iniciada: jperez (ADMIN)
Sesión iniciada: amendoza (OPERADOR)
Orden <uuid> | PENDING | total 1251.8 | creada por jperez
Orden <uuid> | CONFIRMED | total 195 | creada por amendoza
Orden <uuid> | CANCELLED | total 25.9 | creada por amendoza
Seed de órdenes completado: 3 órdenes para jperez.
```

## Credenciales de demostración

Solo existen después de correr el seed de usuarios y sirven únicamente para desarrollo y pruebas. Todos los usuarios demo
comparten la contraseña definida en `ms-users-nestjs/src/database/seed.ts` (campo `password`).

| Usuario | Roles | Uso en Órdenes |
|---|---|---|
| `jperez` | ADMIN | Gestiona todas las órdenes y es el único que puede eliminarlas (borrado lógico) |
| `amendoza` | OPERADOR | Gestiona las órdenes de cualquier usuario, confirma y completa |
| `cvega` | CLIENTE, OPERADOR | Cliente y operador a la vez |
| `mgomez` | CLIENTE | Crea y consulta solo sus propias órdenes |
| `lcastro` | CLIENTE | Crea y consulta solo sus propias órdenes |

## Endpoints de Órdenes

Todos requieren `Authorization: Bearer <token>`. El token se valida contra Usuarios en cada solicitud.

| Método y ruta | Roles | Regla |
|---|---|---|
| `POST /api/v1/orders` | Todos | Un cliente solo crea órdenes a su nombre; el staff puede crear para otro usuario activo |
| `GET /api/v1/orders` | Todos | El cliente ve sus órdenes; el staff ve todas. Paginado, máximo 100 por página |
| `GET /api/v1/orders/user/{userId}` | Dueño o staff | |
| `GET /api/v1/orders/{id}` | Dueño o staff | Una orden ajena responde 404, igual que una inexistente |
| `PUT /api/v1/orders/{id}` | Dueño o staff | Solo órdenes `PENDING` |
| `PATCH /api/v1/orders/{id}/status` | Cliente: solo `CANCELLED`. Staff: transiciones válidas | Confirmar descuenta stock; cancelar una orden confirmada lo devuelve |
| `POST /api/v1/orders/{id}/items` | Dueño o staff | Solo órdenes `PENDING` |
| `PATCH /api/v1/orders/{id}/items/{itemId}` | Dueño o staff | Cambia la cantidad |
| `DELETE /api/v1/orders/{id}/items/{itemId}` | Dueño o staff | La orden debe conservar al menos un ítem |
| `DELETE /api/v1/orders/{id}` | ADMIN | Borrado lógico, solo `PENDING` o `CANCELLED` |

## Ejemplos de solicitudes

Iniciar sesión y guardar el token:

```bash
curl -s -X POST http://localhost:8088/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"identifier":"mgomez","password":"<contraseña demo>"}'
```

```json
{
  "accessToken": "<jwt>",
  "tokenType": "Bearer",
  "expiresIn": 900,
  "user": { "id": "<uuid de mgomez>", "username": "mgomez", "email": "mgomez@example.com", "roles": ["CLIENTE"] }
}
```

Crear una orden. El precio y el SKU se comparan con el catálogo; el subtotal y el total los calcula el servidor:

```bash
curl -s -X POST http://localhost:8088/api/v1/orders \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "X-Request-Id: demo-crear-001" \
  -d '{
        "userId": "<uuid de mgomez>",
        "observations": "Entrega en oficina",
        "items": [
          { "productId": "<uuid de PROD-001>", "productSku": "PROD-001", "productName": "Laptop",
            "unitPrice": 1200.00, "quantity": 1 },
          { "productId": "<uuid de PROD-002>", "productSku": "PROD-002", "productName": "Mouse",
            "unitPrice": 25.90, "quantity": 2 }
        ]
      }'
```

`HTTP 201 Created`

```json
{
  "id": "<uuid de la orden>",
  "userId": "<uuid de mgomez>",
  "status": "PENDING",
  "observations": "Entrega en oficina",
  "total": 1251.80,
  "items": [
    { "id": "<uuid>", "productId": "<uuid de PROD-001>", "productName": "Laptop", "productSku": "PROD-001",
      "unitPrice": 1200.00, "quantity": 1, "subtotal": 1200.00 },
    { "id": "<uuid>", "productId": "<uuid de PROD-002>", "productName": "Mouse", "productSku": "PROD-002",
      "unitPrice": 25.90, "quantity": 2, "subtotal": 51.80 }
  ],
  "version": 0,
  "createdAt": "<fecha>",
  "updatedAt": "<fecha>"
}
```

Los ids de los productos se obtienen con `GET /api/v1/products/` usando el mismo token.

Respuestas de rechazo (en todos los casos no se guarda nada):

| Solicitud | Respuesta |
|---|---|
| Sin token: `curl -i http://localhost:8088/api/v1/orders` | `401` con `WWW-Authenticate: Bearer` |
| `quantity: 0` o `items: []` | `400` con `fieldErrors` |
| `unitPrice: 0.01` (distinto del catálogo) | `409` "El SKU o el precio no coinciden con el catálogo" |
| Un producto que no existe | `422` |
| Cliente crea una orden con el `userId` de otra persona | `403` |
| Cliente consulta una orden ajena | `404` |
| Cliente pide `{"status":"CONFIRMED"}` | `403` |
| Productos caído | `503` |
| Más de 10 solicitudes por segundo a `/api/v1/orders` (ráfaga de 20) | `429` del gateway |

Confirmar una orden como operador (descuenta el stock en Productos):

```bash
curl -s -X PATCH http://localhost:8088/api/v1/orders/<id>/status \
  -H "Authorization: Bearer $TOKEN_OPERADOR" \
  -H "Content-Type: application/json" \
  -d '{"status":"CONFIRMED"}'
```

`HTTP 200` con `"status": "CONFIRMED"` y `version` incrementada.

## Pruebas automatizadas

```bash
cd order
./mvnw test
```

En Windows: `mvnw.cmd test`. Sin JDK 21 instalado, con Docker:

```bash
docker run --rm -v "$PWD/order:/app" -w /app maven:3.9-eclipse-temurin-21 mvn -B test
```

| Clase | Qué verifica |
|---|---|
| `OrderApiTests` | Operaciones, roles, acceso por orden, precios del catálogo, transiciones de estado y stock |
| `SecurityControlsTests` | Token expirado, auditoría con actor y `requestId`, sin tokens en logs, `X-Request-Id` malicioso, errores sin detalles de BD |
| `IntegrityTests` | Creación válida, datos inválidos sin escrituras, CHECK aplicado directamente en la BD, reversión de transacciones y Productos caído |

Las pruebas de `IntegrityTests` y `SecurityControlsTests` que rechazan una operación comprueban después que la base de datos no cambió.
El CI (`.github/workflows/ci.yml`) ejecuta estas pruebas en cada pull request, antes de integrar. El build y la prueba del entorno con Compose corren al integrar en `main`.

## Restricción de la base de datos verificada a mano

Con el entorno levantado, la cuenta de la aplicación no puede borrar tablas ni insertar cantidades inválidas:

```bash
docker compose exec order-db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -u order_app order_db -e "DROP TABLE orders"'
# ERROR 1142 (42000): DROP command denied to user 'order_app'@'localhost' for table 'orders'
```

## Seguridad

- Matriz STRIDE con 19 amenazas, CWE, controles, evidencias y pruebas: [`docs/STRIDE.md`](docs/STRIDE.md).
- Evidencias: resultado de las pruebas automatizadas en [`docs/evidencias/pruebas-automatizadas.md`](docs/evidencias/pruebas-automatizadas.md) y controles verificados sobre el entorno completo en [`docs/evidencias/controles-manuales.md`](docs/evidencias/controles-manuales.md).
- Zero Trust: la identidad sale del token verificado en cada solicitud, nunca del cuerpo.
- Mínimo privilegio: roles por operación y cuenta `order_app` sin DDL.
- Defensa en profundidad: validaciones en el backend y CHECK, FK y UNIQUE en la BD.
- Shift Left: pruebas de seguridad e integridad en el CI antes de integrar.
