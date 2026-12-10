# Guía de Docker y Docker Compose para SecureShop

Para levantar y probar la configuración actual, sigue la [guía del API Gateway](../api-gateway/docs/GUIA-CONFIGURACION.md). Los bloques de abajo describen la configuración anterior, que publicaba los puertos de cada aplicación por separado.

## 1. Identifica los siete servicios

| Servicio Compose | Carpeta o motor | Puerto en el anfitrión |
|---|---|---|
| `frontend` | `sakai-react`, Next.js | `127.0.0.1:3000` |
| `users` | `ms-users-nestjs`, NestJS | `127.0.0.1:3001` |
| `products` | `product-service`, FastAPI | `127.0.0.1:8000` |
| `orders` | `order`, Spring Boot | `127.0.0.1:8080` |
| `users-db` | PostgreSQL 18 | Red interna |
| `product-db` | PostgreSQL 16 | Red interna |
| `order-db` | MySQL 8.4 | Red interna |

El Dockerfile define una imagen. Compose construye las imágenes de las aplicaciones, usa imágenes oficiales para las bases de datos y coordina los contenedores, la red, los volúmenes y el orden de arranque.

## 2. Crea los cuatro Dockerfiles

Crea un archivo `Dockerfile`, sin extensión, en cada carpeta indicada. En un Dockerfile con varias etapas, `AS build` nombra la etapa de compilación y `COPY --from=build` transfiere sus archivos a la imagen final. `EXPOSE` documenta el puerto interno. `ports` en Compose lo publica en el equipo anfitrión. [Referencia de Dockerfile](https://docs.docker.com/reference/dockerfile/) · [Compilaciones en varias etapas](https://docs.docker.com/build/building/multi-stage/)

### Usuarios · `ms-users-nestjs/Dockerfile`

~~~dockerfile
FROM node:24-bookworm-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci
COPY nest-cli.json tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build && test -f dist/database/seed.js && npm prune --omit=dev

FROM node:24-bookworm-slim
WORKDIR /app

COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist

USER node
EXPOSE 3001
CMD ["node", "dist/main.js"]
~~~

| Línea | Qué hace |
|---:|---|
| 1 | Inicia la etapa `build` con Node.js 24 y Debian Bookworm slim. |
| 2 | Establece `/app` como directorio de trabajo. |
| 4 | Copia los manifiestos antes del código para reutilizar la caché de dependencias. |
| 5 | Instala las versiones fijadas en el lockfile, incluidas las herramientas necesarias para compilar. |
| 6 | Copia la configuración de NestJS y TypeScript. |
| 7 | Copia el código fuente a `/app/src`. |
| 8 | Compila, comprueba que existe el seed y quita las dependencias de desarrollo. Los `&&` detienen la cadena si un comando falla. |
| 10 | Inicia la imagen final con una base independiente de Node.js 24. |
| 11 | Establece `/app` en la etapa final. |
| 13 | Copia el manifiesto de la etapa de compilación. |
| 14 | Copia las dependencias de ejecución desde la etapa de compilación. |
| 15 | Copia el JavaScript compilado, incluido el seed. |
| 17 | Ejecuta la aplicación con el usuario `node`. |
| 18 | Documenta el puerto interno `3001`. |
| 19 | Arranca el servicio ejecutando `dist/main.js`. |

### Catálogo · `product-service/Dockerfile`

~~~dockerfile
FROM python:3.12-slim
WORKDIR /app

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
RUN useradd --system app

USER app
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
~~~

| Línea | Qué hace |
|---:|---|
| 1 | Usa Python 3.12 en una imagen reducida. |
| 2 | Establece `/app` como directorio de trabajo. |
| 4 | Emite logs de Python sin búfer y evita generar archivos `.pyc`. |
| 6 | Copia primero el archivo con las dependencias de Python. |
| 7 | Instala las dependencias indicadas y evita guardar la caché de descargas de pip. |
| 8 | Copia el paquete de FastAPI a `/app/app`. |
| 9 | Crea la cuenta de sistema `app`. |
| 11 | Ejecuta el servicio con esa cuenta. |
| 12 | Documenta el puerto interno `8000`. |
| 13 | Inicia Uvicorn con la instancia `app` del módulo `app.main` y escucha en todas las interfaces del contenedor. |

### Pedidos · `order/Dockerfile`

~~~dockerfile
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /app

COPY pom.xml ./
COPY src ./src
RUN mvn -B -DskipTests package

FROM eclipse-temurin:21-jre
WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --no-create-home app

COPY --from=build /app/target/order-0.0.1-SNAPSHOT.jar /app/order.jar

USER app
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/order.jar"]
~~~

| Línea | Qué hace |
|---:|---|
| 1 | Prepara la etapa `build` con Maven 3.9 y JDK Temurin 21. |
| 2 | Establece `/app` para compilar. |
| 4 | Copia el manifiesto de Maven. |
| 5 | Copia el código fuente y los recursos. |
| 6 | Empaqueta el JAR en modo por lotes y omite la ejecución de pruebas durante el empaquetado. |
| 8 | Prepara la etapa final con el entorno Java 21. |
| 9 | Establece `/app` para la ejecución. |
| 11 | Actualiza el índice de paquetes. La barra inversa continúa la instrucción en la siguiente línea. |
| 12 | Instala `curl` para el chequeo HTTP sin paquetes recomendados adicionales. |
| 13 | Quita el índice de paquetes dentro de la misma capa. |
| 14 | Crea la cuenta de sistema `app` sin directorio personal. |
| 16 | Copia el JAR generado por Maven y lo renombra a `order.jar`. |
| 18 | Ejecuta Java con la cuenta `app`. |
| 19 | Documenta el puerto interno `8080`. |
| 20 | Inicia el JAR con Java como proceso principal. |

### Frontend · `sakai-react/Dockerfile`

~~~dockerfile
FROM node:24-bookworm-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
ARG NEXT_PUBLIC_USERS_API_URL=http://localhost:3001/api/v1
ENV NEXT_PUBLIC_USERS_API_URL=${NEXT_PUBLIC_USERS_API_URL} NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app

ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public

USER node
EXPOSE 3000
CMD ["node", "server.js"]
~~~

| Línea | Qué hace |
|---:|---|
| 1 | Inicia la etapa `build` de Next.js con Node.js 24. |
| 2 | Establece `/app` como contexto de trabajo dentro de la imagen. |
| 4 | Copia los manifiestos de npm antes del código. |
| 5 | Instala las dependencias fijadas por el lockfile. |
| 7 | Copia el proyecto al contenedor respetando `.dockerignore`. |
| 8 | Declara la URL pública de Usuarios como argumento de compilación. |
| 9 | Entrega esa URL a Next.js y desactiva la telemetría de compilación. |
| 10 | Compila la aplicación. `next.config.js` habilita `output: standalone`. |
| 12 | Inicia una etapa de ejecución independiente con Node.js 24. |
| 13 | Establece `/app` para el servidor final. |
| 15 | Selecciona producción, desactiva telemetría y hace que Next.js escuche en `0.0.0.0:3000`. |
| 16 | Copia el servidor standalone con propiedad del usuario `node`. |
| 17 | Copia JavaScript, CSS y otros recursos de la compilación. |
| 18 | Copia los archivos que Next.js sirve desde `public`. |
| 20 | Ejecuta el servidor como `node`. |
| 21 | Documenta el puerto interno `3000`. |
| 22 | Arranca el servidor standalone mediante `server.js`. |

## 3. Prepara los contextos de construcción

Cada carpeta de aplicación tiene su propio archivo `.dockerignore`. Conserva las exclusiones del proyecto para que Docker use archivos fuente y dependencias de las imágenes.

- **Usuarios.** `.git`, `.env`, `.env.*`, `node_modules`, `dist`, `coverage`, `*.tsbuildinfo`.

- **Catálogo.** `.git`, `.env`, `.env.*`, `.venv`, `**/__pycache__`, `**/*.pyc`, `.pytest_cache`.

- **Pedidos.** `.git`, `.env`, `.env.*`, `target`, `.idea`.

- **Frontend.** `.git`, `.env`, `.env.*`, `node_modules`, `.next`, `out`, `*.tsbuildinfo`.

`.git` excluye el historial. `.env` y `.env.*` excluyen configuración local y secretos. Las demás entradas excluyen dependencias instaladas en el equipo, resultados de compilación, cachés o archivos del IDE. Estos patrones se aplican dentro del contexto de cada servicio.

## 4. Crea `compose.yaml` en la raíz

El siguiente bloque contiene el Compose actual con comentarios encima de cada línea. La sangría mantiene cada opción en el servicio que le corresponde. `${VAR:-valor}` usa un valor predeterminado, `${VAR:?mensaje}` exige un valor y `$$` deja un signo de dólar para que el shell del contenedor expanda la variable en un chequeo. [Interpolación](https://docs.docker.com/reference/compose-file/interpolation/) · [Orden de arranque](https://docs.docker.com/compose/how-tos/startup-order/)

~~~yaml
# Fija el nombre del proyecto y el prefijo de sus recursos.
name: secureshop

# Abre la lista de servicios que orquesta Compose.
services:
  # Declara PostgreSQL para Usuarios.
  users-db:
    # Usa la imagen oficial postgres:18-alpine.
    image: postgres:18-alpine
    # Define las variables que recibe el contenedor al ejecutar.
    environment:
      # Configura la base inicial al crear un volumen vacío.
      POSTGRES_DB: users_db
      # Configura el usuario inicial de PostgreSQL.
      POSTGRES_USER: users_app
      # Exige la contraseña inicial de PostgreSQL desde .env.
      POSTGRES_PASSWORD: ${USERS_DB_PASSWORD:?Configura USERS_DB_PASSWORD en .env}
    # Abre los montajes persistentes de esta base.
    volumes:
      # Monta el volumen declarado en la ruta de datos de esta imagen.
      - users-data:/var/lib/postgresql
    # Abre la configuración del chequeo de salud.
    healthcheck:
      # Usa pg_isready por TCP para comprobar que PostgreSQL de Usuarios acepta conexiones.
      test: ["CMD-SHELL", "pg_isready -h 127.0.0.1 -U \"$$POSTGRES_USER\" -d \"$$POSTGRES_DB\""]
      # Indica cuánto esperar entre chequeos.
      interval: 5s
      # Limita cuánto puede durar un chequeo.
      timeout: 3s
      # Fija el número de fallos consecutivos que marcan el servicio como no saludable.
      retries: 20

  # Declara PostgreSQL para Catálogo.
  product-db:
    # Usa la imagen oficial postgres:16-alpine.
    image: postgres:16-alpine
    # Define las variables que recibe el contenedor al ejecutar.
    environment:
      # Configura la base inicial al crear un volumen vacío.
      POSTGRES_DB: product_db
      # Configura el usuario inicial de PostgreSQL.
      POSTGRES_USER: product_app
      # Exige la contraseña inicial de PostgreSQL desde .env.
      POSTGRES_PASSWORD: ${PRODUCT_DB_PASSWORD:?Configura PRODUCT_DB_PASSWORD en .env}
    # Abre los montajes persistentes de esta base.
    volumes:
      # Monta el volumen declarado en la ruta de datos de esta imagen.
      - product-data:/var/lib/postgresql/data
    # Abre la configuración del chequeo de salud.
    healthcheck:
      # Usa pg_isready por TCP para comprobar que PostgreSQL de Catálogo acepta conexiones.
      test: ["CMD-SHELL", "pg_isready -h 127.0.0.1 -U \"$$POSTGRES_USER\" -d \"$$POSTGRES_DB\""]
      # Indica cuánto esperar entre chequeos.
      interval: 5s
      # Limita cuánto puede durar un chequeo.
      timeout: 3s
      # Fija el número de fallos consecutivos que marcan el servicio como no saludable.
      retries: 20

  # Declara MySQL para Pedidos.
  order-db:
    # Usa la imagen oficial mysql:8.4.
    image: mysql:8.4
    # Define las variables que recibe el contenedor al ejecutar.
    environment:
      # Configura la base inicial de Pedidos.
      MYSQL_DATABASE: order_db
      # Configura la cuenta de aplicación para Spring Boot.
      MYSQL_USER: order_app
      # Exige la contraseña de la cuenta de aplicación de MySQL.
      MYSQL_PASSWORD: ${ORDER_DB_PASSWORD:?Configura ORDER_DB_PASSWORD en .env}
      # Exige una contraseña separada para el administrador de MySQL.
      MYSQL_ROOT_PASSWORD: ${ORDER_DB_ROOT_PASSWORD:?Configura ORDER_DB_ROOT_PASSWORD en .env}
    # Abre los montajes persistentes de esta base.
    volumes:
      # Monta el volumen declarado en la ruta de datos de esta imagen.
      - order-data:/var/lib/mysql
    # Abre la configuración del chequeo de salud.
    healthcheck:
      # Ejecuta SELECT 1 por TCP con la cuenta de aplicación y la contraseña del contenedor.
      test: ["CMD-SHELL", "MYSQL_PWD=\"$$MYSQL_PASSWORD\" mysql --protocol=tcp -h 127.0.0.1 -u \"$$MYSQL_USER\" \"$$MYSQL_DATABASE\" -e 'SELECT 1'"]
      # Indica cuánto esperar entre chequeos.
      interval: 5s
      # Limita cuánto puede durar un chequeo.
      timeout: 4s
      # Concede tiempo de arranque durante el cual los fallos iniciales no cuentan.
      start_period: 30s
      # Fija el número de fallos consecutivos que marcan el servicio como no saludable.
      retries: 20

  # Declara la API de Usuarios.
  users:
    # Configura la compilación de la imagen desde el Dockerfile de la aplicación.
    build: ./ms-users-nestjs
    # Define las variables que recibe el contenedor al ejecutar.
    environment:
      # Selecciona el entorno de NestJS. El valor local por defecto es development.
      NODE_ENV: ${USERS_NODE_ENV:-development}
      # Fija el puerto de NestJS dentro del contenedor.
      PORT: 3001
      # Indica qué orígenes del navegador pueden llamar a Usuarios.
      CORS_ORIGINS: ${CORS_ORIGINS:-http://localhost:${FRONTEND_PORT:-3000},http://127.0.0.1:${FRONTEND_PORT:-3000}}
      # Usa el nombre DNS interno de la base en la red de Compose.
      DB_HOST: users-db
      # Usa el puerto interno de PostgreSQL.
      DB_PORT: 5432
      # Indica el nombre de la base de Usuarios.
      DB_DATABASE: users_db
      # Indica la cuenta PostgreSQL que usa NestJS.
      DB_USERNAME: users_app
      # Entrega a la API la misma contraseña requerida por su base.
      DB_PASSWORD: ${USERS_DB_PASSWORD:?Configura USERS_DB_PASSWORD en .env}
      # Exige la clave con la que Usuarios firma sus JWT.
      JWT_SECRET: ${JWT_SECRET:?Configura JWT_SECRET en .env}
      # Pasa al backend el identificador OAuth opcional.
      GOOGLE_CLIENT_ID: ${GOOGLE_CLIENT_ID:-}
      # Pasa al backend el secreto OAuth opcional.
      GOOGLE_CLIENT_SECRET: ${GOOGLE_CLIENT_SECRET:-}
      # Fija el callback. La URL debe ser la misma que esté autorizada en Google.
      GOOGLE_REDIRECT_URI: ${GOOGLE_REDIRECT_URI:-http://localhost:3001/api/v1/auth/google/callback}
      # Indica adónde vuelve el navegador después del flujo con Google.
      AUTH_FRONTEND_URL: ${AUTH_FRONTEND_URL:-http://localhost:3000}
      # Indica la cuenta remitente de Gmail.
      GMAIL_SENDER_EMAIL: ${GMAIL_SENDER_EMAIL:-}
      # Permite al backend renovar la autorización de Gmail.
      GMAIL_REFRESH_TOKEN: ${GMAIL_REFRESH_TOKEN:-}
      # Pasa el código opcional de seis dígitos para cuentas del seed en desarrollo.
      DEMO_ACCESS_CODE: ${DEMO_ACCESS_CODE:-}
      # Controla si se solicita la verificación por correo.
      EMAIL_MFA_ENABLED: ${EMAIL_MFA_ENABLED:-false}
    # Abre las publicaciones de puertos en la máquina anfitriona.
    ports:
      # Publica el puerto interno 3001 solo en la interfaz local. El puerto externo se puede cambiar en .env.
      - "127.0.0.1:${USERS_PORT:-3001}:3001"
    # Declara las dependencias de arranque de este servicio.
    depends_on:
      # Identifica users-db como dependencia de este servicio.
      users-db:
        # Espera a que la dependencia inmediatamente superior pase su chequeo.
        condition: service_healthy
    # Abre la configuración del chequeo de salud.
    healthcheck:
      # Node consulta el endpoint de salud de Usuarios y devuelve un error si falla.
      test: ["CMD", "node", "-e", "fetch('http://127.0.0.1:3001/api/v1/health').then(r => { if (!r.ok) process.exit(1) }).catch(() => process.exit(1))"]
      # Indica cuánto esperar entre chequeos.
      interval: 15s
      # Limita cuánto puede durar un chequeo.
      timeout: 5s
      # Concede tiempo de arranque durante el cual los fallos iniciales no cuentan.
      start_period: 20s
      # Fija el número de fallos consecutivos que marcan el servicio como no saludable.
      retries: 5

  # Declara la API de Catálogo.
  products:
    # Configura la compilación de la imagen desde el Dockerfile de la aplicación.
    build: ./product-service
    # Define las variables que recibe el contenedor al ejecutar.
    environment:
      # Usa el nombre DNS interno de la base en la red de Compose.
      DB_HOST: product-db
      # Usa el puerto interno de PostgreSQL.
      DB_PORT: 5432
      # Indica el nombre de la base de Catálogo.
      DB_NAME: product_db
      # Indica la cuenta PostgreSQL que usa FastAPI.
      DB_USER: product_app
      # Entrega a la API la misma contraseña requerida por su base.
      DB_PASSWORD: ${PRODUCT_DB_PASSWORD:?Configura PRODUCT_DB_PASSWORD en .env}
      # Hace que Catálogo consulte Usuarios por su nombre DNS y puerto internos.
      USER_SERVICE_URL: http://users:3001
      # Controla la carga inicial de datos del Catálogo.
      ENABLE_SEED: ${PRODUCT_ENABLE_SEED:-false}
    # Abre las publicaciones de puertos en la máquina anfitriona.
    ports:
      # Publica el puerto interno 8000 solo en la interfaz local. El puerto externo se puede cambiar en .env.
      - "127.0.0.1:${PRODUCT_PORT:-8000}:8000"
    # Declara las dependencias de arranque de este servicio.
    depends_on:
      # Identifica product-db como dependencia de este servicio.
      product-db:
        # Espera a que la dependencia inmediatamente superior pase su chequeo.
        condition: service_healthy
      # Identifica users como dependencia de este servicio.
      users:
        # Espera a que la dependencia inmediatamente superior pase su chequeo.
        condition: service_healthy
    # Abre la configuración del chequeo de salud.
    healthcheck:
      # Python consulta /health con un límite de tres segundos.
      test: ["CMD", "python", "-c", "from urllib.request import urlopen; urlopen('http://127.0.0.1:8000/health', timeout=3).close()"]
      # Indica cuánto esperar entre chequeos.
      interval: 15s
      # Limita cuánto puede durar un chequeo.
      timeout: 5s
      # Concede tiempo de arranque durante el cual los fallos iniciales no cuentan.
      start_period: 15s
      # Fija el número de fallos consecutivos que marcan el servicio como no saludable.
      retries: 5

  # Declara la API de Pedidos.
  orders:
    # Configura la compilación de la imagen desde el Dockerfile de la aplicación.
    build: ./order
    # Define las variables que recibe el contenedor al ejecutar.
    environment:
      # Conecta Spring Boot a MySQL y permite solicitar la clave pública del servidor durante la autenticación.
      SPRING_DATASOURCE_URL: jdbc:mysql://order-db:3306/order_db?allowPublicKeyRetrieval=true
      # Indica qué cuenta MySQL usa Spring Boot.
      SPRING_DATASOURCE_USERNAME: order_app
      # Entrega a Spring Boot la contraseña de la cuenta de aplicación de MySQL.
      SPRING_DATASOURCE_PASSWORD: ${ORDER_DB_PASSWORD:?Configura ORDER_DB_PASSWORD en .env}
      # Pide a Hibernate actualizar el esquema al arrancar en este entorno de desarrollo.
      SPRING_JPA_HIBERNATE_DDL_AUTO: update
    # Abre las publicaciones de puertos en la máquina anfitriona.
    ports:
      # Publica el puerto interno 8080 solo en la interfaz local. El puerto externo se puede cambiar en .env.
      - "127.0.0.1:${ORDER_PORT:-8080}:8080"
    # Declara las dependencias de arranque de este servicio.
    depends_on:
      # Identifica order-db como dependencia de este servicio.
      order-db:
        # Espera a que la dependencia inmediatamente superior pase su chequeo.
        condition: service_healthy
    # Abre la configuración del chequeo de salud.
    healthcheck:
      # curl consulta el listado de pedidos con tamaño de página uno y rechaza errores HTTP.
      test: ["CMD", "curl", "--fail", "--silent", "http://127.0.0.1:8080/api/v1/orders?size=1"]
      # Indica cuánto esperar entre chequeos.
      interval: 15s
      # Limita cuánto puede durar un chequeo.
      timeout: 5s
      # Concede tiempo de arranque durante el cual los fallos iniciales no cuentan.
      start_period: 30s
      # Fija el número de fallos consecutivos que marcan el servicio como no saludable.
      retries: 5

  # Declara la aplicación web.
  frontend:
    # Configura la compilación de la imagen desde el Dockerfile de la aplicación.
    build:
      # Selecciona la carpeta del frontend como contexto de compilación.
      context: ./sakai-react
      # Abre los argumentos que Compose pasa a la compilación del frontend.
      args:
        # Incorpora al frontend la URL de Usuarios que puede alcanzar el navegador.
        NEXT_PUBLIC_USERS_API_URL: ${NEXT_PUBLIC_USERS_API_URL:-http://localhost:${USERS_PORT:-3001}/api/v1}
    # Abre las publicaciones de puertos en la máquina anfitriona.
    ports:
      # Publica el puerto interno 3000 solo en la interfaz local. El puerto externo se puede cambiar en .env.
      - "127.0.0.1:${FRONTEND_PORT:-3000}:3000"
    # Declara las dependencias de arranque de este servicio.
    depends_on:
      # Identifica users como dependencia de este servicio.
      users:
        # Espera a que la dependencia inmediatamente superior pase su chequeo.
        condition: service_healthy
    # Abre la configuración del chequeo de salud.
    healthcheck:
      # Node comprueba la página de inicio de sesión de Next.js.
      test: ["CMD", "node", "-e", "fetch('http://127.0.0.1:3000/auth/login').then(r => { if (!r.ok) process.exit(1) }).catch(() => process.exit(1))"]
      # Indica cuánto esperar entre chequeos.
      interval: 15s
      # Limita cuánto puede durar un chequeo.
      timeout: 5s
      # Concede tiempo de arranque durante el cual los fallos iniciales no cuentan.
      start_period: 15s
      # Fija el número de fallos consecutivos que marcan el servicio como no saludable.
      retries: 5

# Declara los volúmenes persistentes del proyecto.
volumes:
  # Declara el volumen con nombre de PostgreSQL 18.
  users-data:
  # Declara el volumen con nombre de PostgreSQL 16.
  product-data:
  # Declara el volumen con nombre de MySQL.
  order-data:
~~~

## 5. Configura el entorno

En PowerShell, comprueba que Docker Desktop esté iniciado y que Compose esté disponible.

~~~powershell
docker version
docker compose version
if (-not (Test-Path -LiteralPath .env)) {
    Copy-Item -LiteralPath .env.example -Destination .env
}
~~~

`docker version` comprueba el cliente y el motor. `docker compose version` comprueba el complemento. La condición copia el ejemplo solo cuando falta `.env`.

Abre `.env` y configura estos valores con credenciales nuevas. Mantén los secretos en el entorno del backend y fuera del código del navegador.

| Variable | Qué configura |
|---|---|
| `USERS_DB_PASSWORD` | PostgreSQL de Usuarios y su conexión desde NestJS. |
| `PRODUCT_DB_PASSWORD` | PostgreSQL de Catálogo y su conexión desde FastAPI. |
| `ORDER_DB_PASSWORD` | Cuenta de aplicación MySQL y conexión de Spring Boot. |
| `ORDER_DB_ROOT_PASSWORD` | Cuenta administradora de MySQL. |
| `JWT_SECRET` | Firma de las sesiones. SecureShop requiere al menos 32 caracteres. |

Las imágenes de base de datos aplican los datos iniciales cuando el volumen está vacío. Cambiar una contraseña en `.env` con una base existente también requiere actualizar la contraseña en el motor. Los puertos externos se pueden cambiar en `.env`. Si cambias `NEXT_PUBLIC_USERS_API_URL`, reconstruye el frontend porque Next.js incorpora ese valor en el código del navegador durante la compilación. [Variables de entorno en Next.js](https://nextjs.org/docs/app/guides/environment-variables)

## 6. Valida y levanta los servicios

~~~powershell
docker compose config --quiet
docker compose config --services
docker compose up -d --build --wait --wait-timeout 180
docker compose ps
~~~

| Línea | Qué hace |
|---:|---|
| 1 | Valida la configuración sin imprimir los secretos interpolados. |
| 2 | Enumera los siete servicios. |
| 3 | Construye las imágenes locales, inicia los contenedores en segundo plano y espera hasta 180 segundos a que estén listos. |
| 4 | Muestra los estados de salud y los puertos publicados. |

En desarrollo puedes cargar cuentas de demostración después de que Usuarios esté saludable. El seed puede actualizar registros de demostración que ya existan. [Referencia de docker compose up](https://docs.docker.com/reference/cli/docker/compose/up/)

~~~powershell
docker compose exec -T users node dist/database/seed.js
~~~

`exec` ejecuta un comando en el contenedor iniciado. `-T` desactiva la terminal interactiva. `users` selecciona el contenedor de Usuarios y Node ejecuta el seed compilado.

## 7. Comprueba los endpoints

~~~powershell
curl.exe -fsS -o NUL -w "%{http_code}
" "http://localhost:3000/auth/login"
curl.exe -fsS -o NUL -w "%{http_code}
" "http://localhost:3001/api/v1/health"
curl.exe -fsS -o NUL -w "%{http_code}
" "http://localhost:8000/health"
curl.exe -fsS -o NUL -w "%{http_code}
" "http://localhost:8080/api/v1/orders?size=1"
~~~

Las líneas verifican, en orden, el frontend, Usuarios, Catálogo y Pedidos. `-f` hace que curl devuelva error ante una respuesta HTTP fallida. `-sS` oculta el progreso y conserva los errores, `-o NUL` descarta el cuerpo y `-w` imprime el código. Con los puertos predeterminados, espera `200` en las cuatro comprobaciones.

## 8. Revisa logs, reconstruye o detén el entorno

~~~powershell
docker compose logs --tail 80 users
docker compose logs -f frontend
docker compose up -d --build --wait frontend
docker compose stop
docker compose down
~~~

| Línea | Qué hace |
|---:|---|
| 1 | Muestra las últimas 80 líneas del servicio de Usuarios. |
| 2 | Sigue los logs del frontend hasta que presiones Ctrl+C. |
| 3 | Reconstruye y actualiza el frontend, con sus dependencias disponibles. |
| 4 | Detiene los contenedores y los conserva para volver a iniciarlos. |
| 5 | Retira los contenedores y la red del proyecto. Conserva los volúmenes declarados. |

Si falla la conexión con el motor, inicia Docker Desktop y comprueba que `docker version` incluya `Server`. Si falla un chequeo de salud, revisa los logs del contenedor y sus dependencias. Para mantener los datos, conserva los volúmenes. `docker compose down -v` elimina los volúmenes del proyecto.
