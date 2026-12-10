# Modelado de amenazas STRIDE — Microservicio de Órdenes

## 1. Alcance

El sistema analizado corresponde al microservicio `orders`, desarrollado con Spring Boot 4 y Java, junto con su base de datos `order_db`, que utiliza MySQL 8.4.

Sus principales funciones incluyen crear, consultar, reemplazar, cambiar el estado y eliminar lógicamente órdenes, así como añadir, modificar y quitar ítems. También se encarga de descontar o devolver el stock de los productos al confirmar o cancelar una orden.

Quedan fuera del alcance del análisis la lógica interna de los microservicios de Usuarios (NestJS) y Productos (FastAPI), el frontend y la infraestructura de Render. Estos elementos se consideran únicamente como dependencias del sistema.

## 2. Actores

| Actor | Confianza | Descripción |
|---|---|---|
| Cliente (CLIENTE, VENDEDOR) | Baja | Crea y consulta sus propias órdenes desde el frontend o la API. |
| Operador (OPERADOR) | Media | Gestiona las órdenes de cualquier usuario y confirma o completa pedidos. |
| Administrador (ADMIN) | Media-alta | Tiene los permisos del operador y además elimina órdenes. |
| Atacante externo | Nula | Envía solicitudes sin token, con un token robado o con datos manipulados. |
| Servicio de Usuarios | Verificada en cada llamada | Valida el token (`GET /auth/me`) y la existencia de usuarios. |
| Servicio de Productos | Verificada en cada llamada | Proporciona el precio, el SKU y el stock, y ajusta el stock. |
| API Gateway (Traefik) | Media | Enruta `/api/v1/orders` hacia `orders:8080`. |

## 3. Activos

- A1: Órdenes (`orders`): dueño, estado, total y versión.
- A2: Ítems (`order_items`): producto, precio unitario aplicado, cantidad y subtotal.
- A3: Token JWT del usuario (cabecera `Authorization`).
- A4: Credenciales de la BD (`ORDER_DB_PASSWORD`, `ORDER_DB_ROOT_PASSWORD`) y `JWT_SECRET`.
- A5: Stock de productos (lo modifica Órdenes de forma indirecta).
- A6: Registros de auditoría y `X-Request-Id`.

## 4. Puntos de entrada y dependencias

| Punto de entrada | Exposición | Autenticación |
|---|---|---|
| `/api/v1/orders/**` (vía gateway, puerto 8088) | Pública | Bearer JWT verificado en cada solicitud |
| `/api/v1/health/orders` → `/health` | Pública | Ninguna (no devuelve datos) |
| Puerto MySQL 3306 de `order-db` | Solo en la red interna de Compose | Usuario y contraseña de BD |

| Dependencia | Uso | Comportamiento si falla |
|---|---|---|
| Usuarios `GET /api/v1/auth/me` | Identidad y roles del solicitante | 401 o 403 se propagan; caída o 5xx → **503**. No se procesa la solicitud. |
| Usuarios `GET /api/v1/users/{id}` | Verificar al usuario cuando el staff crea una orden para otra persona | 400 o 404 → **422**. Usuario inactivo → **422**. |
| Productos `GET /api/v1/products/{id}` | Precio, SKU, stock y estado | Producto inexistente → **422**. Caída → **503**. Respuesta incompleta → **502**. En todos los casos no se guarda nada. |
| Productos `POST /api/v1/products/stock/adjust` | Descontar o devolver stock | Si se rechaza, la transacción revierte el cambio de estado. |

## 5. Límites de confianza


- **LC1. Internet ↔ API Gateway:** Solicitudes del cliente con su token. El gateway solo enruta; no se confía en él para autenticar.
- **LC2. Gateway ↔ Órdenes:** Solicitud HTTP con `Authorization` y `X-Request-Id`. `AuthInterceptor` verifica la identidad en cada solicitud (Zero Trust).
- **LC3. Órdenes ↔ Usuarios:** Token reenviado e identidad devuelta. Timeouts, sin redirecciones y validación de la respuesta (`userId` obligatorio).
- **LC4. Órdenes ↔ Productos:** Token reenviado, y precio y stock devueltos. Timeouts y validación de los campos obligatorios del producto.
- **LC5. Órdenes ↔ `order_db`:** SQL por JDBC con el usuario `order_app`. Mínimo privilegio, restricciones de BD y transacciones.
---

## 6. Matriz de amenazas STRIDE

Las rutas son relativas a `order/src/main/java/ec/edu/espe/order/`. Las pruebas automatizadas están en
`order/src/test/java/ec/edu/espe/order/OrderApiTests.java` (`OrderApiTests`),
`order/src/test/java/ec/edu/espe/order/SecurityControlsTests.java` (`SecurityControlsTests`) y
`order/src/test/java/ec/edu/espe/order/IntegrityTests.java` (`IntegrityTests`).

### S — Suplantación de identidad (Spoofing)

| ID | Categoría STRIDE | Activo u operación | Escenario e impacto | CWE y justificación | Control de mitigación | Evidencia de implementación | Prueba y resultado esperado |
|---|---|---|---|---|---|---|---|
| S1 | Spoofing | A1, todas las operaciones | Un atacante llama a `/orders` sin token o con un JWT falsificado o firmado con otra clave, y opera como un usuario legítimo. | **CWE-287 Improper Authentication**: si el servicio aceptara la petición sin comprobar la autenticidad del token, cualquier persona obtendría una identidad válida. | Cada solicitud exige `Bearer` y el token se valida contra Usuarios (`/auth/me`), que verifica la firma con `JWT_SECRET`. Sin sesión local (Zero Trust). |  `security/AuthInterceptor.java:26-41`, `client/UserClient.java:22-29`, `config/WebConfig.java:18` | `healthIsPublicAndOrdersRequireToken`: `GET /orders` sin token → **401** con `WWW-Authenticate: Bearer`. |
| S2 | Spoofing | A1, `POST /orders` | Un cliente autenticado envía `userId` de otra persona en el cuerpo para crear una orden a su nombre. | **CWE-639 Authorization Bypass Through User-Controlled Key**: el `userId` del cuerpo lo controla el cliente; si se usara como identidad, el cliente podría hacerse pasar por otro usuario. | La identidad sale del token verificado. Si `userId` ≠ usuario autenticado, solo el staff puede continuar y además se verifica que el usuario destino exista y esté activo. |  `controller/OrderController.java:38-43`, `client/UserClient.java:32-38` | `clientsOnlyReachTheirOwnOrders` (l. 119-120): cliente crea una orden a nombre de otro → **403**. |
| S3 | Spoofing | A3, todas las operaciones | Un atacante reutiliza un token robado o expirado de un usuario. | **CWE-613 Insufficient Session Expiration**: un token sin caducidad, o validado una sola vez y guardado en caché, permite suplantar al usuario de forma indefinida. | El JWT expira a los 900 s (Usuarios). Órdenes **no guarda en caché** la validación: consulta `/auth/me` en cada solicitud y un 401 del servicio se propaga. |  `client/Downstream.java:80-82`, `security/AuthInterceptor.java:33`; `ms-users-nestjs/src/auth/auth.module.ts:31` |  `expiredTokenIsRejected`: `UserClient.authenticate` responde 401 → **401** y la tabla `orders` sin cambios. |

### T — Manipulación de datos (Tampering)

| ID | Categoría STRIDE | Activo u operación | Escenario e impacto | CWE y justificación | Control de mitigación | Evidencia de implementación | Prueba y resultado esperado |
|---|---|---|---|---|---|---|---|
| T1 | Tampering | A2, creación y edición de ítems | El cliente modifica `unitPrice` (por ejemplo, 0.01) o el `productSku` en la petición para pagar menos. | **CWE-602 Client-Side Enforcement of Server-Side Security**: si se confiara en el precio enviado por el cliente, la regla de precio dependería de un dato que el atacante controla. | Precio y SKU se toman del catálogo (Productos). Si no coinciden → 409. Subtotal y total se calculan en el servidor con `BigDecimal`. El precio aplicado se guarda en el ítem. |  `service/impl/OrderServiceImpl.java:282-295`, `:297-311` | `pricesComeFromTheCatalog`: precio 0.01 → **409**. Cantidad mayor que el stock → **409**. |
| T2 | Tampering | A2, cantidades y montos | Se envían cantidades cero o negativas, montos que desbordan `DECIMAL(14,2)` o un INSERT directo en la BD con `quantity = 0`. | **CWE-20 Improper Input Validation** (y CWE-190): sin validar los rangos, se guardarían órdenes con totales negativos o desbordados. | Backend: `@Min(1) @Max(100)`, `@Digits`, `@NotEmpty` y tope `MAX_AMOUNT`. BD: `CHECK (quantity > 0)`, `CHECK (unit_price >= 0)`, `CHECK (subtotal >= 0)`, `CHECK (total >= 0)` (defensa en profundidad). | `dto/CreateOrderItemRequest.java:27-35`, `dto/CreateOrderRequest.java:26-28`, `service/impl/OrderServiceImpl.java:313-318` · `order/db/schema.sql:27` (`chk_orders_total`), `order/db/schema.sql:50-52` (`chk_items_quantity`, `chk_items_unit_price`, `chk_items_subtotal`) · `entity/OrderItem.java:20-22` y `entity/Order.java:22` (`@Check` con los mismos nombres, para que la BD de pruebas tenga las restricciones) | `IntegrityTests.invalidDataIsRejectedAndNothingIsSaved`: `quantity = 0`, `quantity = -3`, `items = []`, `unitPrice = -1.00` y sin `userId` → **400** y `count(orders)` y `count(order_items)` sin cambios. `IntegrityTests.databaseRejectsNonPositiveQuantity`: INSERT directo en `order_items` con `quantity = 0` → **`DataIntegrityViolationException` por `chk_items_quantity`** y conteos sin cambios. Evidencia en MySQL: el mismo INSERT con `order_app` → **ERROR 3819 (Check constraint `chk_items_quantity` is violated)**. |
| T3 | Tampering | A1, estado y concurrencia | Dos peticiones modifican la misma orden al mismo tiempo (se pierde una actualización), o alguien intenta pasar de `COMPLETED` a `PENDING`. | **CWE-362 Race Condition**: sin control de versión, la última escritura sobrescribe a la anterior y deja totales o estados incoherentes. | Bloqueo optimista con `@Version` (409 si hay conflicto). Máquina de estados con transiciones cerradas. |  `entity/Order.java:50-52`, `exception/ApiExceptionHandler.java:40-44`, `service/impl/OrderServiceImpl.java:37-41`, `:231-249` | `statusFollowsAllowedTransitions`: `PENDING → COMPLETED` → **409**. Cancelar una orden ya confirmada (como cliente) → **409**. |
| T4 | Tampering | A1, A2 y A5: escritura atómica | Un fallo a mitad de la operación (producto inexistente en el 2.º ítem, Productos caído al confirmar) deja una orden sin ítems o con el stock descontado pero la orden sin confirmar. | **CWE-460 Improper Cleanup on Thrown Exception**: si una excepción no revierte lo que ya se escribió, quedan registros parciales. | Orden e ítems se guardan en **una sola transacción** (`@Transactional`) con FK y cascada. El ajuste de stock se hace dentro de la transacción y, si falla, revierte el cambio de estado. |  `service/impl/OrderServiceImpl.java:47-68`, `:239-248`; `entity/OrderItem.java:34-38` (FK `fk_items_order`) · `order/db/schema.sql:46-49` (PK, FK `fk_items_order` y `uq_order_item` en la BD) | `orderStaysPendingWhenStockCannotBeDiscounted`: Productos rechaza → **409** y la orden sigue `PENDING`. `IntegrityTests.createRollsBackWhenSecondItemFails`: el 2.º producto no existe → **422** y `count(orders)` y `count(order_items)` sin cambios. `IntegrityTests.createRollsBackWhenDatabaseFailsAfterInsert`: la orden y sus 2 ítems se escriben con `flush` y luego falla la transacción → **409**; dentro de la transacción había 2 ítems más y al terminar los conteos vuelven a los iniciales. `IntegrityTests.validOrderIsSavedWithItsItems`: creación válida → **201**, 1 orden y 2 ítems más. |

### R — Repudio (Repudiation)

| ID | Categoría STRIDE | Activo u operación | Escenario e impacto | CWE y justificación | Control de mitigación | Evidencia de implementación | Prueba y resultado esperado |
|---|---|---|---|---|---|---|---|
| R1 | Repudiation | A1 y A6: crear, cambiar estado, eliminar | Un cliente niega haber cancelado una orden, o un operador niega haberla confirmado, y no hay registro de quién lo hizo. | **CWE-778 Insufficient Logging**: sin eventos de auditoría que incluyan al actor, no se puede demostrar quién hizo la acción. | Log de auditoría estructurado por evento: `action`, `orderId`, `actorId`, `roles`, `status` anterior y nuevo, `requestId`. El borrado es lógico (`deleted_at`) y conserva la orden. |  `service/impl/OrderServiceImpl.java:191-200` (borrado lógico) ·  `audit/AuditLogger.java:20-35`, `controller/OrderController.java:45`, `:94`, `:133` |  `auditLogRecordsActorAndRequestId`: al cancelar una orden, el log contiene `action=ORDER_STATUS_CHANGED`, el `actorId` y el `requestId` enviado. |
| R2 | Repudiation | A5 y A6: ajuste de stock entre servicios | No se puede relacionar el descuento de stock en Productos con la orden y el usuario que lo provocaron. | **CWE-223 Omission of Security-relevant Information**: si falta un identificador común, los eventos de cada servicio no se pueden correlacionar para reconstruir lo ocurrido. | `X-Request-Id` se recibe (o se genera) y se propaga a Usuarios y Productos. Se incluye en cada log de auditoría. |  `client/Downstream.java:65-73` (propagación) · `security/RequestIdFilter.java:30-35` (genera el id y lo añade al MDC) · `application.yaml:16` (`requestId` en cada línea de log) |  Evidencia manual (`docs/evidencias/controles-manuales.md`, sección 1): cada evento de auditoría de `orders` lleva el `requestId` recibido, que también se devuelve en la cabecera `X-Request-Id`. |
| R3 | Repudiation | A6, integridad de los logs | Un atacante envía un `X-Request-Id` con saltos de línea (`\r\n`) para insertar entradas falsas en el log y ocultar o fabricar acciones. | **CWE-117 Improper Output Neutralization for Logs**: si un valor que controla el atacante se escribe sin neutralizar, puede falsificar registros de auditoría. | El `X-Request-Id` solo se acepta si cumple el patrón `[A-Za-z0-9-]{1,64}`; si no lo cumple, se reemplaza por un UUID nuevo. |  `security/RequestIdFilter.java:25`, `:30-35`; `client/Downstream.java:69-72` (solo reenvía el id validado) |  `maliciousRequestIdIsReplaced`: `X-Request-Id: abc\r\nFAKE` → el log no contiene `FAKE` y usa un UUID válido. |

### I — Divulgación de información (Information Disclosure)

| ID | Categoría STRIDE | Activo u operación | Escenario e impacto | CWE y justificación | Control de mitigación | Evidencia de implementación | Prueba y resultado esperado |
|---|---|---|---|---|---|---|---|
| I1 | Info. Disclosure | A1, `GET /orders/{id}` y listados | Un cliente prueba UUID de órdenes ajenas o usa la diferencia entre 403 y 404 para saber qué órdenes existen. | **CWE-639 Authorization Bypass Through User-Controlled Key** y **CWE-204 Observable Response Discrepancy**: el id de la URL lo controla el cliente, y una respuesta distinta para "ajena" y "no existe" revela información. | Se comprueba el dueño de **cada** orden concreta. Una orden ajena responde **404**, igual que una inexistente. El listado de un cliente se filtra por su `userId`. |  `controller/OrderController.java:136-143`, `:49-54`, `:61-63` | `clientsOnlyReachTheirOwnOrders`: otro cliente pide la orden → **404**. Su listado devuelve 0 elementos. Consultar `/user/{otro}` → **403**. |
| I2 | Info. Disclosure | A4, respuestas de error | Un error de BD o de una dependencia devuelve una traza, el SQL o los nombres de tablas y restricciones al cliente. | **CWE-209 Generation of Error Message Containing Sensitive Information**: los mensajes detallados ayudan a preparar ataques posteriores (SQLi, enumeración). | `@RestControllerAdvice` con mensajes genéricos. `DataIntegrityViolationException` → 409 sin detalle. Errores de dependencias → 502 o 503 genéricos. |  `exception/ApiExceptionHandler.java:22-51`, `client/Downstream.java:116-123` · `spring.web.error.include-stacktrace: never` en `application.yaml:4-8` |  `integrityErrorHidesDatabaseDetails`: forzar una violación de `uq_order_item` → **409**, y el cuerpo no contiene `SQL`, `uq_` ni `Exception`. |
| I3 | Info. Disclosure | A3 y A4: logs y repositorio | El token `Authorization` o las contraseñas terminan en los logs o en el repositorio público. | **CWE-532 Insertion of Sensitive Information into Log File** (y CWE-798 Use of Hard-coded Credentials): cualquiera con acceso a los logs o al repositorio podría reutilizarlos. | Los secretos solo se leen del entorno (`${VAR:?}` obligatorio en Compose) y `.env.example` contiene valores de ejemplo. El log de auditoría **no** incluye cabeceras ni cuerpos. |  `compose.yaml` (servicio `orders`), `.env.example`, `.gitignore` (`.env`) ·  `audit/AuditLogger.java:33-35` |  `auditLogNeverContainsToken`: el log capturado no contiene `Bearer` ni el token. CI: `docker compose --env-file .env.example config` funciona sin secretos reales. |

### D — Denegación de servicio (Denial of Service)

| ID | Categoría STRIDE | Activo u operación | Escenario e impacto | CWE y justificación | Control de mitigación | Evidencia de implementación | Prueba y resultado esperado |
|---|---|---|---|---|---|---|---|
| D1 | DoS | A7, llamadas a Usuarios y Productos | Productos o Usuarios responden muy lento o no responden. Los hilos de Órdenes se quedan bloqueados y el servicio deja de atender. | **CWE-400 Uncontrolled Resource Consumption**: sin timeouts, una dependencia lenta agota el pool de hilos de Órdenes. | Timeout de conexión de 2 s y de lectura de 3 s, sin seguir redirecciones. Caída o 5xx → **503** inmediato. La orden **no se guarda**. |  `client/Downstream.java:28-37`, `:92-97` | `IntegrityTests.productServiceDownReturns503AndSavesNothing`: `ProductClient.find` lanza 503 → **503** y `count(orders)` y `count(order_items)` sin cambios. |
| D2 | DoS | A7, `POST`/`PUT` y listados | Se envía una orden con miles de ítems, observaciones enormes o `?size=100000` en el listado, lo que satura la memoria y la BD. | **CWE-770 Allocation of Resources Without Limits or Throttling**: sin límites de tamaño, una sola petición consume recursos sin control. | Máximo 100 ítems, cantidad ≤ 100 y observaciones ≤ 500 caracteres. Paginación con 20 por defecto y  tope `max-page-size: 100`. |  `dto/CreateOrderRequest.java:23-28`, `service/impl/OrderServiceImpl.java:36`, `:145-148` ·  `spring.data.web.pageable.max-page-size` en `application.yaml:12` | `IntegrityTests.oversizedOrderIsRejected`: 101 ítems, `quantity = 101` u `observations` de 501 caracteres → **400** y `count(orders)` y `count(order_items)` sin cambios. |
| D3 | DoS | A5 y A7: creación masiva | Un cliente automatiza la creación de miles de órdenes `PENDING`, llena la BD y genera una llamada a Productos por cada ítem. | **CWE-799 Improper Control of Interaction Frequency**: sin un límite de frecuencia, un usuario válido puede abusar de una operación legítima. | Límite de frecuencia en el gateway para `/api/v1/orders` (middleware `rateLimit` de Traefik). La verificación de stock por ítem impide reservar más de lo disponible. |  `service/impl/OrderServiceImpl.java:262-273` (stock) ·  `api-gateway/routes.yml:24`, `:40-44` (`rateLimit`) |  Evidencia manual (`docs/evidencias/controles-manuales.md`, sección 4): 50 `POST` seguidos → aparecen respuestas **429** del gateway. |

### E — Elevación de privilegios (Elevation of Privilege)

| ID | Categoría STRIDE | Activo u operación | Escenario e impacto | CWE y justificación | Control de mitigación | Evidencia de implementación | Prueba y resultado esperado |
|---|---|---|---|---|---|---|---|
| E1 | Elevation | A1 y A5: `PATCH /{id}/status` | Un cliente confirma o completa su propia orden. Eso dispara el descuento de stock, que es una acción reservada al staff. | **CWE-285 Improper Authorization**: si se valida la autenticación pero no el rol para esa acción, el cliente ejecuta operaciones de operador. | El cliente solo puede pasar a `CANCELLED` y solo desde `PENDING`. `CONFIRMED` y `COMPLETED` exigen OPERADOR o ADMIN. Productos también exige rol de staff para `/stock/adjust`. |  `controller/OrderController.java:81-95`, `security/AuthenticatedUser.java:20-23`; `product-service/app/api/v1/endpoints/products.py:99-101` | `statusFollowsAllowedTransitions` (l. 131): cliente pide `CONFIRMED` → **403**. |
| E2 | Elevation | A1, `DELETE /{id}` | Un OPERADOR o un cliente elimina órdenes para ocultar operaciones. | **CWE-862 Missing Authorization**: si la operación destructiva no comprueba el rol, la puede ejecutar cualquier usuario autenticado. | Solo ADMIN puede borrar, y solo órdenes `PENDING` o `CANCELLED`. El borrado es lógico. |  `controller/OrderController.java:125-134`, `service/impl/OrderServiceImpl.java:191-200` | `onlyAdminSoftDeletes`: OPERADOR → **403**. ADMIN → **204** y luego `GET` → **404**. |
| E3 | Elevation | A1, A2 y A4: cuenta de BD | Con una SQLi o una RCE en la aplicación, el atacante usa la cuenta de BD para `DROP TABLE`, `ALTER` o leer otras bases, porque `order_app` es dueña del esquema (`ddl-auto: update`). | **CWE-250 Execution with Unnecessary Privileges**: una cuenta con más permisos de los necesarios amplía el daño de cualquier otra vulnerabilidad. | **Mínimo privilegio**: se le revocan a `order_app` los permisos que la imagen de MySQL le da por defecto. Queda con `SELECT, INSERT, UPDATE` sobre `orders`, que se borra de forma lógica, y con `SELECT, INSERT, UPDATE, DELETE` sobre `order_items`, porque reemplazar una orden o quitar un ítem elimina la fila. No tiene DDL. El esquema lo crea `schema.sql` con root y la aplicación arranca con `ddl-auto: validate`. El contenedor corre como usuario no root. Las consultas son parametrizadas con JPA. | `order/Dockerfile:18` (`USER app`), repositorios JPA · `order/db/schema.sql:67-70` (REVOKE y GRANT), `compose.yaml:42` (script en `initdb.d`, ejecutado por root), `compose.yaml:108` (`ddl-auto: validate`) | Evidencia manual (`docs/evidencias/controles-manuales.md`, sección 3): `docker compose exec order-db mysql -u order_app -p -e "DROP TABLE order_db.orders"` → **ERROR 1142 (DROP command denied)**. `DELETE FROM order_db.orders` → **ERROR 1142 (DELETE command denied)**. |


### 6.1 Controles que cubren varias amenazas

- **`AuthInterceptor` + `UserClient.authenticate`:** Se aplica frente a S1 y S3 porque verifica la identidad en cada solicitud. También permite controlar E1 y E2 mediante los roles devueltos por la autenticación, sin confiar en datos proporcionados por el cliente.

- **`requireAccess` (dueño de la orden):** Se aplica frente a S2 e I1. Impide que un usuario acceda o modifique órdenes ajenas y evita revelar si estas existen.

- **`@Transactional` + FK:** Se aplica frente a T4 y E1. Evita escrituras parciales y garantiza que, si Productos rechaza un ajuste de stock durante una transición válida, el cambio de estado de la orden se revierta.

- **Log de auditoría con `requestId`:** Se aplica frente a R1, R2, R3 e I3. Permite identificar al actor, correlacionar solicitudes entre servicios, neutralizar el `requestId` proporcionado externamente y evitar registrar información secreta.
---



## 7. Referencias

- Microsoft. *The STRIDE Threat Model.*
- MITRE. *Common Weakness Enumeration (CWE).* https://cwe.mitre.org
- NIST SP 800-207. *Zero Trust Architecture.*
- NIST SP 800-218. *Secure Software Development Framework (SSDF).*
