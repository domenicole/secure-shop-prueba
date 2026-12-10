-- ============================================================
-- Esquema del microservicio de órdenes (MySQL 8.4)
--
-- Lo ejecuta root una sola vez, desde /docker-entrypoint-initdb.d,
-- cuando el volumen de datos está vacío. La aplicación arranca con
-- ddl-auto: validate, así que este archivo es la única fuente del esquema.
--
-- Amenazas que cubre (docs/STRIDE.md):
--   T2  CHECK de cantidades y montos (defensa en profundidad).
--   E3  order_app con mínimo privilegio: sin DDL ni DROP.
-- ============================================================

USE order_db;

CREATE TABLE IF NOT EXISTS orders (
    id            CHAR(36)      NOT NULL,
    user_id       CHAR(36)      NOT NULL,
    order_status  VARCHAR(20)   NOT NULL,
    observations  VARCHAR(500)  NULL,
    total         DECIMAL(14,2) NOT NULL,
    version       INT           NOT NULL,
    created_at    DATETIME(6)   NOT NULL,
    updated_at    DATETIME(6)   NOT NULL,
    deleted_at    DATETIME(6)   NULL,

    CONSTRAINT pk_orders PRIMARY KEY (id),
    CONSTRAINT chk_orders_total   CHECK (total >= 0),
    CONSTRAINT chk_orders_status  CHECK (order_status IN ('PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED')),
    CONSTRAINT chk_orders_version CHECK (version >= 0),

    INDEX idx_order_user_id    (user_id),
    INDEX idx_order_status     (order_status),
    INDEX idx_order_created_at (created_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS order_items (
    id            CHAR(36)      NOT NULL,
    order_id      CHAR(36)      NOT NULL,
    product_id    CHAR(36)      NOT NULL,
    product_name  VARCHAR(150)  NOT NULL,
    product_sku   VARCHAR(50)   NOT NULL,
    unit_price    DECIMAL(14,2) NOT NULL,
    quantity      INT           NOT NULL,
    subtotal      DECIMAL(14,2) NOT NULL,

    CONSTRAINT pk_order_items PRIMARY KEY (id),
    CONSTRAINT fk_items_order FOREIGN KEY (order_id) REFERENCES orders (id)
        ON UPDATE RESTRICT ON DELETE RESTRICT,
    CONSTRAINT uq_order_item UNIQUE (order_id, product_id),
    CONSTRAINT chk_items_quantity   CHECK (quantity > 0),
    CONSTRAINT chk_items_unit_price CHECK (unit_price >= 0),
    CONSTRAINT chk_items_subtotal   CHECK (subtotal >= 0),

    INDEX idx_order_item_product_id (product_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- ============================================================
-- Mínimo privilegio para la cuenta de la aplicación (E3)
--
-- La imagen de MySQL crea MYSQL_USER con ALL PRIVILEGES sobre
-- MYSQL_DATABASE antes de correr este script; aquí se le quitan.
-- orders no tiene DELETE porque se borra de forma lógica (deleted_at).
-- order_items sí lo necesita: reemplazar la orden o quitar un ítem
-- elimina la fila (orphanRemoval en Order.items).
-- ============================================================

REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'order_app'@'%';

GRANT SELECT, INSERT, UPDATE         ON order_db.orders      TO 'order_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON order_db.order_items TO 'order_app'@'%';

FLUSH PRIVILEGES;
