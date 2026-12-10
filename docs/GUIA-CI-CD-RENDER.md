# CI/CD de SecureShop con GitHub Actions y Render

## Qué sucede con un cambio local

1. Guardas tus cambios en un commit y lo envías a GitHub. Si trabajas en otra rama, abre un pull request hacia `main`.
2. GitHub Actions construye las imágenes de las cuatro aplicaciones y del gateway, levanta los servicios con bases de datos temporales, crea el rol `CLIENTE` y consulta las rutas HTTP de cada aplicación a través del gateway.
3. Una vez conectado el repositorio a Render, un push o merge a `main` permite desplegar los servicios afectados cuando GitHub aprueba las comprobaciones. Los servicios ignoran las ramas de los pull requests. [Despliegues y comprobaciones de CI en Render](https://render.com/docs/deploys#integrating-with-ci)

Los contenedores de CI se eliminan al finalizar el trabajo. Los archivos `.env` y los cambios que siguen en tu equipo se quedan en el entorno local.

## 1. Preparar el entorno en Render

Abre **New → Blueprint** en Render y selecciona `agcudco/secure-shop` mediante la conexión de GitHub. Usa la rama `main` y el archivo `render.yaml` de la raíz. El Blueprint declara cuatro instancias Starter y dos bases Render Postgres de pago en Oregón. Revisa el importe antes de aplicar. Productos y pedidos se ejecutan en la red privada. [Blueprints de Render](https://render.com/docs/infrastructure-as-code)

Pedidos necesita una instancia MySQL accesible desde Render, una base de datos existente y un usuario con permisos sobre esa base. Usa la configuración TLS que indique el proveedor. Los volúmenes de Docker Compose de tu PC no se copian al entorno de Render.

## 2. Configurar las variables

Introduce los valores en el panel de Render. En las URL, reemplaza los dominios de ejemplo por los dominios que Render asigne a tus servicios o por tus dominios personalizados.

| Servicio | Variable | Valor |
| --- | --- | --- |
| Frontend | `NEXT_PUBLIC_USERS_API_URL` | `https://secure-shop-users.onrender.com/api/v1` |
| Usuarios | `CORS_ORIGINS`, `AUTH_FRONTEND_URL` | `https://secure-shop-frontend.onrender.com`, sin barra final, en cada variable |
| Usuarios | `GOOGLE_REDIRECT_URI` | `https://secure-shop-users.onrender.com/api/v1/auth/google/callback` |
| Usuarios | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Credenciales del cliente OAuth para el entorno desplegado |
| Usuarios | `GMAIL_SENDER_EMAIL`, `GMAIL_REFRESH_TOKEN` | Correo remitente y token autorizado para enviar con Gmail |
| Productos | `USER_SERVICE_URL` | `https://secure-shop-users.onrender.com`, sin el sufijo `/api/v1` |
| Pedidos | `SPRING_DATASOURCE_URL` | Por ejemplo, `jdbc:mysql://HOST:3306/order_db?sslMode=VERIFY_IDENTITY`, según el proveedor |
| Pedidos | `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD` | Usuario y contraseña de MySQL |
| Pedidos | `USER_SERVICE_URL` | La misma URL que en Productos |
| Pedidos | `PRODUCT_SERVICE_URL` | Dirección interna que Render muestra para `secure-shop-products`, con `http://` y el puerto `8000` |

Agrega la misma URL de callback a los URI de redirección autorizados del cliente en Google Cloud. El token de Gmail debe corresponder a la cuenta remitente y al cliente OAuth configurado. El Blueprint activa MFA por correo, genera `JWT_SECRET` y conecta los servicios a sus bases PostgreSQL. El primer despliegue de usuarios crea el rol `CLIENTE` para habilitar el registro.

Si corriges `NEXT_PUBLIC_USERS_API_URL` tras el primer despliegue, selecciona **Save, rebuild, and deploy** para reconstruir el frontend con la URL corregida. [Variables de Docker en Render](https://render.com/docs/docker#environment-variable-translation)

## 3. Enviar y comprobar un cambio

Desde la rama `main` actualizada, agrega los archivos de tu cambio y publícalo.

```powershell
git status --short
git add -- ruta/al/archivo
git commit -m "Describe el cambio"
git push origin main
```

1. Abre [Actions de SecureShop](https://github.com/agcudco/secure-shop/actions) y comprueba que **Build and smoke test** termine correctamente.
2. En Render, entra a **Events** del servicio actualizado y verifica que el despliegue quede **Live** con el mismo commit. Si el primer despliegue quedó pendiente, revisa primero las variables y la conexión con GitHub.
3. Abre la URL pública del frontend en `/auth/login` y comprueba el cambio. Para validar la configuración de correo, regístrate con un buzón de prueba y completa el inicio de sesión con el código recibido.
