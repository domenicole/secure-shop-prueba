# Evidencia del entorno desde cero y de los seeds

Ejecución completa sobre `main`, desde volúmenes vacíos, en el orden que documenta el README:
entorno, seed de usuarios, seed de productos y seed de órdenes. Los ids y las fechas cambian en cada ejecución.

## 1. Entorno desde volúmenes vacíos

```text
$ docker compose down -v
$ docker compose up --build -d --wait
$ docker compose ps
SERVICE      STATUS
frontend     Up 27 seconds (healthy)
gateway      Up 11 seconds (healthy)
order-db     Up 39 seconds (healthy)
orders       Up 21 seconds (healthy)
product-db   Up 39 seconds (healthy)
products     Up 27 seconds (healthy)
users        Up 33 seconds (healthy)
users-db     Up 38 seconds (healthy)
```

Al crear el volumen de `order-db`, MySQL ejecuta `order/db/schema.sql`. Órdenes arranca con `ddl-auto: validate`
sobre ese esquema, sin poder modificarlo:

```text
$ docker compose logs orders | grep "Started OrderApplication"
INFO 1 --- [order] [main] ec.edu.espe.order.OrderApplication : Started OrderApplication in 7.93 seconds
```

## 2. Seed de usuarios y roles

```text
$ docker compose exec -T users node dist/database/seed.js
[DatabaseSeed] Usuario disponible: jperez
[DatabaseSeed] Usuario disponible: mgomez
[DatabaseSeed] Usuario disponible: cvega
[DatabaseSeed] Usuario disponible: amendoza
[DatabaseSeed] Usuario disponible: lcastro
[DatabaseSeed] Usuarios activos en BD: 5
[DatabaseSeed] Roles activos en BD: 3
[DatabaseSeed] Asignaciones usuario-rol: 6
```

## 3. Seed de productos

Se carga al arrancar Productos con `PRODUCT_ENABLE_SEED=true`. Stock inicial de los productos que usa el seed de órdenes:
`PROD-001` 10, `PROD-002` 50 y `PROD-003` 30.

## 4. Seed de órdenes

El seed inicia sesión con los usuarios demo, toma productos y precios del catálogo por SKU y crea las órdenes por la API.

```text
$ docker compose --profile seed run --rm orders-seed
Sesión iniciada: jperez (ADMIN)
Sesión iniciada: amendoza (OPERADOR)
Orden d3309a26-a073-4bf1-b6f7-fad5edf9d6d8 | PENDING | total 1251.8 | creada por jperez
Orden aeab4255-58d1-40be-a440-c6164ecd8a87 | CONFIRMED | total 195 | creada por amendoza
Orden 918e8b3b-781e-412d-811d-2d522e6a0e63 | CANCELLED | total 25.9 | creada por amendoza
Seed de órdenes completado: 3 órdenes para jperez.
```

Una segunda ejecución no duplica datos:

```text
$ docker compose --profile seed run --rm orders-seed
Sesión iniciada: jperez (ADMIN)
Sesión iniciada: amendoza (OPERADOR)
Ya existen 3 órdenes del seed para jperez; no se crean de nuevo.
```

## 5. Coherencia entre servicios

Órdenes e ítems guardados en `order_db`, consultados con la cuenta de la aplicación:

```text
$ docker compose exec order-db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -u order_app order_db -e "SELECT o.order_status, o.total, COUNT(i.id) AS items FROM orders o JOIN order_items i ON i.order_id = o.id GROUP BY o.id ORDER BY o.created_at"'
order_status	total	items
PENDING	1251.80	2
CONFIRMED	195.00	1
CANCELLED	25.90	1
```

Los totales salen de los precios del catálogo: 1200.00 + 2 × 25.90 = 1251.80, 3 × 65.00 = 195.00 y 1 × 25.90 = 25.90.

Stock en `product_db` después del seed. Solo la orden confirmada descontó stock (3 unidades de `PROD-003`):
la pendiente no reserva y la cancelada nunca se confirmó.

```text
$ docker compose exec product-db psql -U product_app -d product_db -c "SELECT sku, stock FROM products WHERE sku IN ('PROD-001','PROD-002','PROD-003') ORDER BY sku"
   sku    | stock
----------+-------
 PROD-001 |    10
 PROD-002 |    50
 PROD-003 |    27
```

## 6. Pruebas automatizadas sobre el mismo commit

```text
$ cd order && mvn -B test
Tests run: 7, Failures: 0, Errors: 0, Skipped: 0 -- in ec.edu.espe.order.IntegrityTests
Tests run: 9, Failures: 0, Errors: 0, Skipped: 0 -- in ec.edu.espe.order.OrderApiTests
Tests run: 1, Failures: 0, Errors: 0, Skipped: 0 -- in ec.edu.espe.order.OrderApplicationTests
Tests run: 5, Failures: 0, Errors: 0, Skipped: 0 -- in ec.edu.espe.order.SecurityControlsTests
Tests run: 22, Failures: 0, Errors: 0, Skipped: 0
BUILD SUCCESS
```

El detalle por prueba está en [`pruebas-automatizadas.md`](pruebas-automatizadas.md) y las evidencias de los
controles sobre el entorno real (auditoría, mínimo privilegio, rate limit) en [`controles-manuales.md`](controles-manuales.md).
