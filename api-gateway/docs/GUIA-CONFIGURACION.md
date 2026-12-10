# Cómo construir el API Gateway de SecureShop

Traefik recibe las solicitudes en `http://localhost:8088` y las reenvía por la red interna de Docker Compose. El mismo punto de entrada sirve a React, Postman e Insomnia.

~~~text
Navegador / Postman / Insomnia
             |
     localhost:8088 (Traefik)
             |
     Red interna de Compose
       ├── frontend:3000
       ├── users:3001
       ├── products:8000
       └── orders:8080
~~~

## 1. Crear la carpeta y preparar el entorno

Ejecuta estos comandos desde la raíz de SecureShop.

~~~powershell
New-Item -ItemType Directory -Path api-gateway -Force
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
~~~

Configura las contraseñas de las bases y `JWT_SECRET`. Si tus volúmenes ya tienen datos, conserva las credenciales con las que se inicializaron. `GATEWAY_PORT` define el puerto del equipo y vale `8088` por defecto.

## 2. Definir el puerto y la configuración de arranque

Crea [traefik.yml](../traefik.yml) dentro de `api-gateway/`.

~~~yaml
entryPoints:
  web:
    address: ":8088"

providers:
  file:
    filename: /etc/traefik/routes.yml
    watch: false

ping:
  entryPoint: web
~~~

- `entryPoints.web.address` abre el puerto interno `8088`. Las reglas que declaran `entryPoints: [web]` escuchan ahí.
- `providers.file.filename` señala el archivo que contiene las rutas. Con `watch: false`, reconstruye la imagen para incorporar cambios.
- `ping.entryPoint` habilita `GET /ping` en ese puerto para comprobar que Traefik responde.

## 3. Crear las rutas y los destinos

Guarda este contenido en [routes.yml](../routes.yml).

~~~yaml
http:
  routers:
    users:
      entryPoints: [web]
      rule: >-
        Path(`/api/v1/health`) ||
        PathRegexp(`^/api/v1/(auth|users|roles|modulos|menus|user-roles)(/|$)`)
      service: users

    products:
      entryPoints: [web]
      rule: PathRegexp(`^/api/v1/(products|categories|product-categories)(/|$)`)
      service: products

    products-health:
      entryPoints: [web]
      rule: Path(`/api/v1/health/products`)
      middlewares: [products-health-path]
      service: products

    orders:
      entryPoints: [web]
      rule: PathRegexp(`^/api/v1/orders(/|$)`)
      service: orders

    orders-health:
      entryPoints: [web]
      rule: Path(`/api/v1/health/orders`)
      middlewares: [orders-health-path]
      service: orders

    frontend:
      entryPoints: [web]
      rule: PathPrefix(`/`) && !Path(`/api`) && !PathPrefix(`/api/`)
      priority: 1
      service: frontend

  middlewares:
    products-health-path:
      replacePath:
        path: /health
    orders-health-path:
      replacePath:
        path: /health

  services:
    users:
      loadBalancer:
        servers:
          - url: http://users:3001
    products:
      loadBalancer:
        servers:
          - url: http://products:8000
    orders:
      loadBalancer:
        servers:
          - url: http://orders:8080
    frontend:
      loadBalancer:
        servers:
          - url: http://frontend:3000
~~~

1. Cada regla bajo `http.routers` decide qué solicitudes acepta. Por ejemplo, la regla de productos coincide con `/api/v1/products/` y con `/api/v1/products/<id>`.
2. El campo `service` conecta la regla con un destino bajo `http.services`. El nombre `products` en `http://products:8000` se resuelve dentro de la red de Compose.
3. El middleware `products-health-path` reescribe `/api/v1/health/products` a `/health` antes de enviarlo a FastAPI. Las rutas del catálogo conservan su ruta original.
4. La regla del frontend sirve las páginas y sus archivos estáticos. Sus exclusiones reservan `/api` y `/api/...` para las reglas de API. Una ruta de API desconocida devuelve `404`.

Traefik reenvía el encabezado `Authorization`. El microservicio de usuarios mantiene el login, MFA y la emisión de JWT. Cada aplicación conserva sus propias comprobaciones de permisos. [Configuración de rutas por archivo de Traefik](https://doc.traefik.io/traefik/reference/dynamic-configuration/file/)

## 4. Crear el Dockerfile y construir la imagen

Agrega el [Dockerfile](../Dockerfile) dentro de `api-gateway/`.

~~~dockerfile
FROM traefik:v3.6

COPY traefik.yml /etc/traefik/traefik.yml
COPY routes.yml /etc/traefik/routes.yml
~~~

`FROM` selecciona la imagen base de Traefik. Cada `COPY` incorpora uno de los archivos YAML a la imagen. Puedes construir solo el gateway desde la raíz con este comando.

~~~powershell
docker build -t secureshop-gateway ./api-gateway
~~~

## 5. Integrar el gateway en el Compose global

Agrega `gateway` bajo `services` en [compose.yaml](../../compose.yaml). Si la clave `services` ya existe, agrega el bloque dentro de ella.

~~~yaml
services:
  gateway:
    build: ./api-gateway
    ports:
      - "127.0.0.1:${GATEWAY_PORT:-8088}:8088"
    depends_on:
      frontend:
        condition: service_healthy
      users:
        condition: service_healthy
      products:
        condition: service_healthy
      orders:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "traefik", "healthcheck", "--ping"]
      interval: 10s
      timeout: 4s
      retries: 5
~~~

- `build` apunta al directorio del gateway y usa su Dockerfile.
- `ports` publica el puerto interno `8088` en el puerto del equipo. La dirección `127.0.0.1` limita el acceso al entorno local.
- `depends_on` espera a que el frontend y las tres API estén saludables.
- `healthcheck` consulta el `/ping` interno mediante el comando de Traefik.

Retira los bloques `ports` de `frontend`, `users`, `products` y `orders` en el Compose global. Conserva sus puertos internos y chequeos de salud. Configura el argumento del build del frontend para que React consulte el mismo origen por el que se sirve la interfaz.

~~~yaml
build:
  context: ./sakai-react
  args:
    NEXT_PUBLIC_USERS_API_URL: /api/v1
~~~

## 6. Levantar y verificar

~~~powershell
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
curl.exe -f http://localhost:8088/ping
curl.exe -f http://localhost:8088/api/v1/health
curl.exe -f http://localhost:8088/api/v1/health/products
curl.exe -f http://localhost:8088/api/v1/health/orders
~~~

Las cuatro solicitudes deben responder con `200`. Las rutas de pedidos requieren un token Bearer. Abre [SecureShop](http://localhost:8088/auth/login) para probar la interfaz. Si obtienes `502`, revisa `docker compose logs --tail 100 gateway users products orders frontend` y comprueba que el nombre y el puerto interno del destino coincidan con Compose.

## 7. Habilitar el retorno de Google OAuth

Si usas Google, registra `http://localhost:8088/api/v1/auth/google/callback` como URI de redireccionamiento autorizado del cliente OAuth en Google Cloud. Usa el mismo host y puerto al abrir la aplicación y en estas variables. Si configuraste otro puerto, sustitúyelo en los tres lugares.

```dotenv
AUTH_FRONTEND_URL=http://localhost:8088
GOOGLE_REDIRECT_URI=http://localhost:8088/api/v1/auth/google/callback
```

Si ya tenías un `CORS_ORIGINS` explícito para la URL anterior, actualízalo también. Después de editar `.env`, aplica el cambio con `docker compose up -d --wait`. Usuarios conserva la gestión de OAuth, JWT, roles y MFA. Traefik reenvía el encabezado `Authorization` a los servicios.

El gateway actual está configurado para uso local. Pedidos valida el JWT contra Usuarios y comprueba el precio y el SKU de cada ítem contra Productos.

## 8. Preparar los datos iniciales

Si la base está vacía, ejecuta los seeds desde la raíz. En una base con cambios que quieras conservar, evita volver a ejecutar el seed de usuarios porque puede restaurar las cuentas de demostración.

```powershell
docker compose exec -T users node dist/database/seed.js
docker compose exec -T products python -m app.db.seed
```

Sigue la [guía de endpoints para Postman e Insomnia](GUIA-ENDPOINTS.md) para obtener un token y probar cada servicio.
