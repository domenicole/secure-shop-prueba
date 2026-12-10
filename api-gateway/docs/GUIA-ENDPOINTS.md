# Probar SecureShop con Postman e Insomnia

Esta guía usa el gateway local `http://localhost:8088`. Si aún no levantaste el proyecto o necesitas cargar los datos iniciales, sigue la [guía de configuración](GUIA-CONFIGURACION.md).

## 1. Preparar el cliente

| Variable | Valor inicial |
| --- | --- |
| `base_url` | `http://localhost:8088` |
| `identifier` | `jperez` para las operaciones de administrador |
| `password` | Contraseña por defecto de la cuenta, según la tabla que sigue |
| `mfa_code` | Código recibido por correo o el `DEMO_ACCESS_CODE` local cuando el login devuelve `method: "demo"` |
| `challenge_id`, `access_token` | Se completan con las respuestas del login |
| `user_id`, `role_id`, `modulo_id`, `product_id`, `category_id` | Se completan con los UUID devueltos por las consultas |

- **Postman:** crea una colección y un entorno con esas variables. Usa `{{base_url}}` en las URL. En las peticiones protegidas selecciona **Authorization → Bearer Token** e ingresa `{{access_token}}`. Para enviar JSON elige **Body → raw → JSON**.
- **Insomnia:** crea una colección y un entorno con las mismas claves. Inserta las variables desde el autocompletado del editor de URL y del cuerpo, por ejemplo `{{ _.base_url }}` y `{{ _.access_token }}`. En las peticiones protegidas elige **Auth → Bearer Token**. Para enviar JSON elige **Body → JSON**.

Los ejemplos usan la sintaxis de Postman. En Insomnia inserta las variables equivalentes. Mantén las contraseñas, los códigos y los tokens en tu entorno local al compartir la colección.

### Cuentas y catálogo inicial

Puedes usar el nombre de usuario o el correo como `identifier`. Estas son las credenciales de demostración que carga el [seed de usuarios](../../ms-users-nestjs/src/database/seed.ts).

| Usuario | Correo | Contraseña por defecto | Roles |
| --- | --- | --- | --- |
| `jperez` | `jperez@example.com` | `ClaveSegura2026!` | ADMIN |
| `amendoza` | `amendoza@example.com` | `ClaveSegura2026!` | OPERADOR |
| `cvega` | `cvega@example.com` | `ClaveSegura2026!` | OPERADOR, CLIENTE |
| `mgomez` | `mgomez@example.com` | `ClaveSegura2026!` | CLIENTE |
| `lcastro` | `lcastro@example.com` | `ClaveSegura2026!` | CLIENTE |

Si el login devuelve `method: "demo"`, usa como segundo factor el valor de `DEMO_ACCESS_CODE` de tu `.env` local.

Busca los productos por sus SKU `PROD-001` a `PROD-005`, por ejemplo `PROD-001` es Laptop Lenovo ThinkPad. El catálogo incluye las categorías `TEC`, `PER`, `ACC`, `RED` y `ALM`. Los identificadores se generan en cada base de datos. Copia los del entorno que estás usando.

## 2. Comprobar que el gateway responde

| Método | Ruta | Resultado esperado |
| --- | --- | --- |
| GET | `/ping` | `200 OK` de Traefik |
| GET | `/auth/login` | `200` y el HTML de React |
| GET | `/api/v1/health` | `200` de usuarios |
| GET | `/api/v1/health/products` | `200` de productos |
| GET | `/api/v1/health/orders` | `200` de pedidos |
| GET | `/api/v1/inexistente` | `404` |

## 3. Iniciar sesión y copiar el token

Envía **POST `{{base_url}}/api/v1/auth/login`** con este JSON.

```json
{
  "identifier": "{{identifier}}",
  "password": "{{password}}"
}
```

La respuesta es `200`. Si contiene `accessToken`, guárdalo como `access_token`. Si contiene `requiresEmailCode: true`, guarda `challengeId` como `challenge_id` y envía **POST `{{base_url}}/api/v1/auth/email-code/verify`** con este JSON.

```json
{
  "challengeId": "{{challenge_id}}",
  "code": "{{mfa_code}}"
}
```

Guarda el `accessToken` de la segunda respuesta y el `user.id` como `user_id`. El desafío vence a los cinco minutos. Cuando `method` es `demo`, el código de prueba se obtiene de la configuración local. Cuando es `email`, se obtiene del buzón de la cuenta. Para el flujo interactivo de Google usa el [inicio de sesión](http://localhost:8088/auth/login). En los clientes HTTP puedes inspeccionar el `302` de `GET /api/v1/auth/google` desactivando el seguimiento de redirecciones.

## 4. Probar usuarios, roles y menús

Agrega el token Bearer a estas solicitudes. Empieza con `jperez`.

| Método | Ruta | Qué comprobar |
| --- | --- | --- |
| GET | `/api/v1/auth/me` | Identidad y roles del token |
| GET | `/api/v1/users/me` | Perfil y roles del usuario actual |
| GET | `/api/v1/users?page=1&limit=5` | Lista para ADMIN u OPERADOR |
| GET | `/api/v1/roles?page=1&limit=5` | Copia el `id` de un rol como `role_id` |
| GET | `/api/v1/menus/mis-roles` | Roles y menús del usuario conectado |
| GET | `/api/v1/roles/{{role_id}}/menu` | Árbol del rol, cuando tiene menú asignado |
| GET | `/api/v1/roles/{{role_id}}/modulos` | Módulos asociados al rol |
| GET | `/api/v1/modulos?page=1&limit=5` | Copia un `id` como `modulo_id` |
| GET | `/api/v1/modulos/{{modulo_id}}/menus` | Menús del módulo |
| GET | `/api/v1/user-roles/user/{{user_id}}` | Asignaciones del usuario consultado |
| PATCH | `/api/v1/roles/{{role_id}}` | Actualización de foto como ADMIN |
| PATCH | `/api/v1/users/{{user_id}}/password` | Restablecimiento administrativo. Devuelve `204` si llega a completarse. Usa una cuenta de pruebas con acceso a su buzón |
| POST | `/api/v1/auth/logout` | `204`. Hazlo después de las demás pruebas porque invalida la sesión |

Para la foto, selecciona **Body → form-data** en Postman o **Multipart Form** en Insomnia. Agrega el campo de tipo archivo `imagen` y selecciona un PNG, JPEG o WebP de hasta 1 MB. Deja que el cliente construya `Content-Type` con el límite multipart.

Para probar el registro público, envía **POST `{{base_url}}/api/v1/users/register`** sin token. La cuenta se crea con el rol CLIENTE. Usa una cédula y un teléfono de diez dígitos que puedas usar para pruebas y un buzón al que tengas acceso si MFA está habilitado. La contraseña debe tener al menos 12 caracteres y coincidir con `confirmPassword`.

```json
{
  "nombres": "Ana Prueba",
  "apellidos": "Sierra Norte",
  "cedula": "0123456789",
  "fechaNacimiento": "1995-05-20",
  "email": "{{test_email}}",
  "telefono": "0990000001",
  "password": "{{test_password}}",
  "confirmPassword": "{{test_password}}"
}
```

## 5. Probar productos y categorías

Envía el token Bearer también a FastAPI. Usa la barra final de las rutas de colección.

| Método | Ruta | Qué comprobar |
| --- | --- | --- |
| GET | `/api/v1/products/?page=1&limit=5` | Lista del catálogo. Copia un `id` como `product_id` |
| GET | `/api/v1/products/{{product_id}}` | Producto por UUID |
| GET | `/api/v1/categories/?page=1&limit=5` | Categorías. Copia un `id` como `category_id` |
| GET | `/api/v1/categories/{{category_id}}` | Categoría por UUID |
| GET | `/api/v1/product-categories/?page=1&limit=5` | Relaciones del catálogo |
| GET | `/api/v1/product-categories/by-product/{{product_id}}` | Categorías asociadas a un producto |
| GET | `/api/v1/product-categories/by-category/{{category_id}}` | Productos asociados a una categoría |
| POST | `/api/v1/products/` | `201` para ADMIN u OPERADOR |
| POST | `/api/v1/categories/` | `201` para ADMIN u OPERADOR |
| POST | `/api/v1/product-categories/` | `201` para una relación nueva, como ADMIN u OPERADOR |
| POST | `/api/v1/products/stock/adjust` | `204` como ADMIN u OPERADOR, con `{"items":[{"product_id":"{{product_id}}","delta":-1}]}` |

Ejemplo para crear un producto. Usa un SKU distinto en cada ejecución.

```json
{
  "sku": "PRUEBA-API-001",
  "nombre": "Mouse de prueba",
  "precio_venta": 19.90,
  "stock": 12,
  "stock_minimo": 2
}
```

Para crear una categoría puedes enviar `{"codigo":"QA-API","nombre":"Categoría de prueba"}`. Para vincularla al producto envía `{"product_id":"{{product_id}}","category_id":"{{category_id}}"}` usando los UUID recién creados.

Prueba también `GET /api/v1/products/` sin token y espera `401`. Con la cuenta `mgomez`, la lectura debe funcionar y crear un producto debe devolver `403`.

## 6. Probar pedidos

Pedidos exige el token Bearer. ADMIN y OPERADOR gestionan cualquier pedido; CLIENTE solo los suyos. Para crear uno, envía **POST `{{base_url}}/api/v1/orders`** con el UUID del usuario y los datos de un producto obtenido en el paso anterior.

```json
{
  "userId": "{{user_id}}",
  "observations": "Pedido de prueba desde el gateway",
  "items": [
    {
      "productId": "{{product_id}}",
      "productSku": "PROD-001",
      "productName": "Laptop Lenovo ThinkPad",
      "unitPrice": 1200.00,
      "quantity": 1
    }
  ]
}
```

`productSku` y `unitPrice` deben coincidir con `sku` y `precio_venta` del catálogo (de lo contrario, `409`). El nombre se toma del catálogo. Espera `201` y guarda `id` como `order_id` e `items[0].id` como `item_id`.

| Método | Ruta | Cuerpo | Quién |
| --- | --- | --- | --- |
| GET | `/api/v1/orders?page=0&size=5` | | Todos; CLIENTE ve solo los suyos |
| GET | `/api/v1/orders/user/{{user_id}}` | | Dueño, ADMIN, OPERADOR |
| GET | `/api/v1/orders/{{order_id}}` | | Dueño, ADMIN, OPERADOR |
| PUT | `/api/v1/orders/{{order_id}}` | `observations` e `items` como al crear | Dueño, ADMIN, OPERADOR |
| PATCH | `/api/v1/orders/{{order_id}}/status` | `{"status":"CONFIRMED"}` | ADMIN, OPERADOR; el dueño solo puede cancelar |
| POST | `/api/v1/orders/{{order_id}}/items` | Un ítem como los de `items` | Dueño, ADMIN, OPERADOR |
| PATCH | `/api/v1/orders/{{order_id}}/items/{{item_id}}` | `{"quantity":2}` | Dueño, ADMIN, OPERADOR |
| DELETE | `/api/v1/orders/{{order_id}}/items/{{item_id}}` | | Dueño, ADMIN, OPERADOR |
| DELETE | `/api/v1/orders/{{order_id}}` | | ADMIN (`204`, borrado lógico) |

Los ítems y las observaciones solo se pueden modificar en estado `PENDING`. Los cambios de estado válidos son `PENDING` → `CONFIRMED` o `CANCELLED`, y `CONFIRMED` → `COMPLETED` o `CANCELLED`. Solo se eliminan pedidos `PENDING` o `CANCELLED`. Confirmar un pedido descuenta el stock de todos sus ítems (o de ninguno, con `409` si no alcanza) y cancelar un pedido confirmado lo devuelve.

## 7. Interpretar errores comunes

| Código | Qué revisar |
| --- | --- |
| `400` o `422` | Formato del JSON, UUID, campos obligatorios y tipos de datos |
| `401` | Credenciales, token Bearer, sesión vencida o desafío MFA |
| `403` | Rol requerido para la operación |
| `404` | Ruta, UUID o barra final de la colección |
| `409` | SKU, código u otra clave que ya existe |
| `429` | Límite de intentos de la ruta |
| `502` o `503` | Estado del backend con `docker compose ps` y `docker compose logs --tail 100 gateway users products orders` |
