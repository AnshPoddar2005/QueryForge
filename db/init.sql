-- =====================================================================
-- NL-to-SQL Analytics Engine: database bootstrap
-- Runs once as the superuser on first container start.
-- =====================================================================

-- ---------- 1. Business tables ---------------------------------------
CREATE TABLE customers (
    customer_id  INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    full_name    VARCHAR(100) NOT NULL,
    email        VARCHAR(150) NOT NULL UNIQUE,
    city         VARCHAR(80)  NOT NULL,
    country      VARCHAR(60)  NOT NULL,
    segment      VARCHAR(20)  NOT NULL CHECK (segment IN ('CONSUMER', 'SMB', 'ENTERPRISE')),
    signup_date  DATE         NOT NULL
);

CREATE TABLE products (
    product_id  INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        VARCHAR(120)  NOT NULL,
    category    VARCHAR(60)   NOT NULL,
    unit_price  NUMERIC(10,2) NOT NULL CHECK (unit_price > 0),
    unit_cost   NUMERIC(10,2) NOT NULL CHECK (unit_cost > 0)
);

CREATE TABLE orders (
    order_id        INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    customer_id     INT           NOT NULL REFERENCES customers(customer_id),
    order_date      DATE          NOT NULL,
    status          VARCHAR(20)   NOT NULL CHECK (status IN ('PENDING', 'SHIPPED', 'DELIVERED', 'CANCELLED')),
    payment_method  VARCHAR(20)   NOT NULL CHECK (payment_method IN ('CARD', 'PAYPAL', 'BANK_TRANSFER', 'UPI')),
    total_amount    NUMERIC(12,2) NOT NULL DEFAULT 0
);

CREATE TABLE order_items (
    order_item_id  INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id       INT           NOT NULL REFERENCES orders(order_id),
    product_id     INT           NOT NULL REFERENCES products(product_id),
    quantity       INT           NOT NULL CHECK (quantity > 0),
    unit_price     NUMERIC(10,2) NOT NULL,
    subtotal       NUMERIC(12,2) GENERATED ALWAYS AS (quantity * unit_price) STORED
);

CREATE INDEX idx_orders_customer   ON orders(customer_id);
CREATE INDEX idx_orders_date       ON orders(order_date);
CREATE INDEX idx_items_order       ON order_items(order_id);
CREATE INDEX idx_items_product     ON order_items(product_id);

-- ---------- 2. Seed data (15 customers, 16 products, 33 orders, 66 items) ----
INSERT INTO customers (full_name, email, city, country, segment, signup_date) VALUES
('Aarav Mehta',      'aarav.mehta@example.com',      'Mumbai',        'India',          'CONSUMER',   '2025-03-12'),
('Sophie Laurent',   'sophie.laurent@example.com',   'Lyon',          'France',         'CONSUMER',   '2025-04-02'),
('Liam O''Connor',   'liam.oconnor@example.com',     'Dublin',        'Ireland',        'SMB',        '2025-04-18'),
('Priya Nair',       'priya.nair@example.com',       'Bengaluru',     'India',          'CONSUMER',   '2025-05-07'),
('Carlos Ramirez',   'carlos.ramirez@example.com',   'Madrid',        'Spain',          'SMB',        '2025-05-29'),
('Emily Carter',     'emily.carter@example.com',     'Austin',        'United States',  'ENTERPRISE', '2025-06-14'),
('Noah Williams',    'noah.williams@example.com',    'Toronto',       'Canada',         'CONSUMER',   '2025-07-03'),
('Hana Yamamoto',    'hana.yamamoto@example.com',    'Osaka',         'Japan',          'ENTERPRISE', '2025-07-21'),
('Lukas Schneider',  'lukas.schneider@example.com',  'Munich',        'Germany',        'SMB',        '2025-08-09'),
('Olivia Brown',     'olivia.brown@example.com',     'Sydney',        'Australia',      'CONSUMER',   '2025-09-01'),
('Mohammed Al-Farsi','m.alfarsi@example.com',        'Dubai',         'UAE',            'ENTERPRISE', '2025-09-25'),
('Isabella Rossi',   'isabella.rossi@example.com',   'Milan',         'Italy',          'CONSUMER',   '2025-10-11'),
('Ethan Johnson',    'ethan.johnson@example.com',    'Seattle',       'United States',  'SMB',        '2025-11-05'),
('Ananya Das',       'ananya.das@example.com',       'Bhubaneswar',   'India',          'CONSUMER',   '2025-12-02'),
('Mateus Silva',     'mateus.silva@example.com',     'Sao Paulo',     'Brazil',         'CONSUMER',   '2026-01-15');

INSERT INTO products (name, category, unit_price, unit_cost) VALUES
('Wireless Noise-Cancelling Headphones', 'Electronics',       199.99, 120.00),
('4K Webcam',                            'Electronics',        89.50,  52.00),
('Mechanical Keyboard',                  'Electronics',       129.00,  70.00),
('Smartwatch Series X',                  'Electronics',       249.00, 150.00),
('Espresso Machine',                     'Home & Kitchen',    329.00, 200.00),
('Air Fryer XL',                         'Home & Kitchen',    119.99,  68.00),
('Cast Iron Skillet',                    'Home & Kitchen',     44.95,  22.00),
('Robot Vacuum',                         'Home & Kitchen',    279.00, 170.00),
('Leather Jacket',                       'Fashion',           189.00,  95.00),
('Running Sneakers',                     'Fashion',           109.00,  55.00),
('Denim Jeans',                          'Fashion',            69.90,  30.00),
('Wool Scarf',                           'Fashion',            34.50,  14.00),
('Yoga Mat Pro',                         'Sports & Outdoors',  39.99,  15.00),
('Camping Tent 4-Person',                'Sports & Outdoors', 159.00,  90.00),
('Adjustable Dumbbell Set',              'Sports & Outdoors', 219.00, 130.00),
('Trekking Backpack 50L',                'Sports & Outdoors', 129.50,  65.00);

-- order_id values 1..33 follow insertion order (identity column)
INSERT INTO orders (customer_id, order_date, status, payment_method) VALUES
(1,  '2026-01-05', 'DELIVERED', 'CARD'),
(4,  '2026-01-14', 'DELIVERED', 'UPI'),
(7,  '2026-01-26', 'DELIVERED', 'CARD'),
(2,  '2026-02-03', 'DELIVERED', 'PAYPAL'),
(9,  '2026-02-11', 'DELIVERED', 'BANK_TRANSFER'),
(12, '2026-02-22', 'CANCELLED', 'CARD'),
(3,  '2026-03-02', 'DELIVERED', 'CARD'),
(5,  '2026-03-15', 'DELIVERED', 'PAYPAL'),
(14, '2026-03-27', 'DELIVERED', 'UPI'),
(6,  '2026-04-04', 'DELIVERED', 'BANK_TRANSFER'),
(8,  '2026-04-18', 'DELIVERED', 'CARD'),
(1,  '2026-04-29', 'DELIVERED', 'CARD'),
(10, '2026-05-06', 'DELIVERED', 'PAYPAL'),
(11, '2026-05-19', 'DELIVERED', 'BANK_TRANSFER'),
(15, '2026-05-30', 'DELIVERED', 'CARD'),
(13, '2026-06-08', 'DELIVERED', 'CARD'),
(2,  '2026-06-17', 'DELIVERED', 'PAYPAL'),
(7,  '2026-06-25', 'CANCELLED', 'CARD'),
(4,  '2026-07-03', 'DELIVERED', 'UPI'),
(9,  '2026-07-14', 'DELIVERED', 'BANK_TRANSFER'),
(5,  '2026-07-28', 'DELIVERED', 'CARD'),
(12, '2026-08-05', 'DELIVERED', 'PAYPAL'),
(3,  '2026-08-16', 'DELIVERED', 'CARD'),
(6,  '2026-08-24', 'DELIVERED', 'BANK_TRANSFER'),
(14, '2026-09-02', 'DELIVERED', 'UPI'),
(8,  '2026-09-13', 'DELIVERED', 'CARD'),
(10, '2026-09-27', 'DELIVERED', 'PAYPAL'),
(1,  '2026-10-06', 'DELIVERED', 'CARD'),
(11, '2026-10-15', 'SHIPPED',   'BANK_TRANSFER'),
(15, '2026-10-29', 'DELIVERED', 'CARD'),
(13, '2026-11-04', 'SHIPPED',   'CARD'),
(2,  '2026-11-12', 'SHIPPED',   'PAYPAL'),
(7,  '2026-11-21', 'PENDING',   'CARD');

-- (order_id, product_id, quantity): unit_price is snapshotted from products
INSERT INTO order_items (order_id, product_id, quantity, unit_price)
SELECT v.o, v.p, v.q, p.unit_price
FROM (VALUES
 (1,1,1),(1,13,2),   (2,5,1),(2,7,2),    (3,9,1),(3,12,2),   (4,4,1),(4,3,1),
 (5,10,2),(5,11,1),  (6,8,1),(6,6,1),    (7,2,1),(7,16,1),   (8,14,1),(8,13,1),
 (9,15,1),(9,1,1),   (10,6,2),(10,7,1),  (11,12,3),(11,9,1), (12,3,2),(12,2,1),
 (13,10,1),(13,11,2),(14,5,1),(14,6,1),  (15,16,1),(15,14,1),(16,13,3),(16,15,1),
 (17,4,2),(17,1,1),  (18,8,1),(18,7,2),  (19,9,2),(19,10,1), (20,15,1),(20,16,2),
 (21,1,2),(21,3,1),  (22,6,1),(22,5,1),  (23,11,2),(23,12,2),(24,14,2),(24,13,2),
 (25,2,2),(25,4,1),  (26,8,1),(26,6,2),  (27,10,2),(27,9,1), (28,16,1),(28,15,1),
 (29,3,1),(29,1,1),  (30,5,1),(30,7,3),  (31,12,2),(31,11,1),(32,13,2),(32,14,1),
 (33,4,1),(33,2,2)
) AS v(o, p, q)
JOIN products p ON p.product_id = v.p
ORDER BY v.o, v.p;

UPDATE orders o
SET total_amount = (SELECT COALESCE(SUM(subtotal), 0) FROM order_items i WHERE i.order_id = o.order_id);

-- ---------- 3. Audit table (writable, kept OUT of the analytics role's reach) ----
CREATE TABLE query_audit_logs (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    question           TEXT         NOT NULL,
    generated_sql      TEXT,
    status             VARCHAR(10)  NOT NULL CHECK (status IN ('SUCCESS', 'BLOCKED', 'FAILED')),
    error_message      TEXT,
    execution_time_ms  INT,
    row_count          INT,
    cache_hit          BOOLEAN      NOT NULL DEFAULT FALSE,
    retry_count        SMALLINT     NOT NULL DEFAULT 0,
    client_ip          VARCHAR(45),
    created_at         TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_created_at ON query_audit_logs (created_at DESC);

-- ---------- 4. Least-privilege roles --------------------------------------------
-- DEV-ONLY passwords. Override via secrets in any real deployment.

-- 4a. Read-only role used to execute AI-generated SQL
CREATE ROLE analytics_reader LOGIN PASSWORD 'reader_pass' NOSUPERUSER NOCREATEDB NOCREATEROLE CONNECTION LIMIT 20;

-- Defense in depth at the role level: even if the app guardrail failed,
-- the session is read-only and every statement is capped at 5 seconds.
ALTER ROLE analytics_reader SET default_transaction_read_only = on;
ALTER ROLE analytics_reader SET statement_timeout = '5s';

GRANT USAGE ON SCHEMA public TO analytics_reader;   -- needed to resolve table names
GRANT SELECT ON customers, products, orders, order_items TO analytics_reader;
-- Deliberately NOT granted: INSERT/UPDATE/DELETE/TRUNCATE, CREATE, and any access to query_audit_logs.

-- 4b. Narrow writer role for the audit DataSource
CREATE ROLE audit_writer LOGIN PASSWORD 'audit_pass' NOSUPERUSER NOCREATEDB NOCREATEROLE;
GRANT USAGE ON SCHEMA public TO audit_writer;
GRANT SELECT, INSERT ON query_audit_logs TO audit_writer;   -- no UPDATE/DELETE: logs are append-only