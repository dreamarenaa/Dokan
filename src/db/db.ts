import pkg from 'pg';
const { Pool } = pkg;

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.error('❌ ERROR: DATABASE_URL environment variable is not set.');
}

// Keep database connection usage explicit and configurable for small single-server
// installations. Pool limits must be coordinated with PostgreSQL's max_connections.
function positiveIntegerEnv(name: string, fallback: number, maximum: number) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value > 0 ? Math.min(value, maximum) : fallback;
}

// Configure SSL explicitly for hosted PostgreSQL. Local PostgreSQL stays unencrypted
// on the private host/network unless DATABASE_SSL is enabled.
const useSsl = process.env.DATABASE_SSL === 'true' || Boolean(
  connectionString && (connectionString.includes('sslmode=require') || connectionString.includes('supabase.co'))
);

export const pool = new Pool({
  connectionString: connectionString || '',
  ssl: useSsl ? { rejectUnauthorized: true } : undefined,
  max: positiveIntegerEnv('DB_POOL_MAX', 10, 50),
  idleTimeoutMillis: positiveIntegerEnv('DB_IDLE_TIMEOUT_MS', 10_000, 300_000),
  connectionTimeoutMillis: positiveIntegerEnv('DB_CONNECTION_TIMEOUT_MS', 5_000, 120_000),
});

pool.on('error', (err) => {
  console.error('Unexpected error on idle PostgreSQL client:', err);
});

export async function runMigrations() {
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Create schema_migrations table
      await client.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          version INT PRIMARY KEY,
          applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // Check if migration 001 has been applied
      const res = await client.query('SELECT version FROM schema_migrations WHERE version = 1');
      const rows = res.rows as any[];
      if (rows.length === 0) {
        console.log('Applying Migration 001: Initial schema (users & stores)...');

        // Create users table
        await client.query(`
          CREATE TABLE IF NOT EXISTS users (
            id SERIAL PRIMARY KEY,
            telegram_id VARCHAR(255) UNIQUE NOT NULL,
            username VARCHAR(255),
            first_name VARCHAR(255),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);

        // Create stores table with foreign key and unique slug constraint
        await client.query(`
          CREATE TABLE IF NOT EXISTS stores (
            id SERIAL PRIMARY KEY,
            owner_id INTEGER NOT NULL REFERENCES users(id),
            name VARCHAR(255) NOT NULL,
            slug VARCHAR(255) UNIQUE NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);

        // Record migration version 1
        await client.query('INSERT INTO schema_migrations (version) VALUES (1)');
        console.log('Migration 001 applied successfully.');
      } else {
        console.log('Database schema is up to date (Migration 001 already applied).');
      }

      // Check if migration 002 has been applied
      const res2 = await client.query('SELECT version FROM schema_migrations WHERE version = 2');
      const rows2 = res2.rows as any[];
      if (rows2.length === 0) {
        console.log('Applying Migration 002: shipping_methods table...');

        await client.query(`
          CREATE TABLE IF NOT EXISTS shipping_methods (
            id SERIAL PRIMARY KEY,
            store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
            name VARCHAR(255) NOT NULL,
            price INTEGER NOT NULL CHECK (price >= 0 AND price <= 1000000000),
            delivery_time VARCHAR(100) NOT NULL,
            is_active BOOLEAN NOT NULL DEFAULT true,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
          )
        `);

        await client.query(`
          CREATE INDEX IF NOT EXISTS idx_shipping_methods_store_id ON shipping_methods(store_id)
        `);

        await client.query('INSERT INTO schema_migrations (version) VALUES (2)');
        console.log('Migration 002 applied successfully.');
      } else {
        console.log('Database schema is up to date (Migration 002 already applied).');
      }

      // Check if migration 003 has been applied
      const res3 = await client.query('SELECT version FROM schema_migrations WHERE version = 3');
      const rows3 = res3.rows as any[];
      if (rows3.length === 0) {
        console.log('Applying Migration 003: products table...');

        await client.query(`
          CREATE TABLE IF NOT EXISTS products (
            id SERIAL PRIMARY KEY,
            store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
            name VARCHAR(255) NOT NULL,
            tag VARCHAR(100) NOT NULL,
            purchase_price INTEGER NOT NULL CHECK (purchase_price >= 0 AND purchase_price <= 1000000000),
            sale_price INTEGER NOT NULL CHECK (sale_price >= 0 AND sale_price <= 1000000000),
            description TEXT NULL,
            stock INTEGER NOT NULL CHECK (stock >= 0 AND stock <= 1000000000),
            telegram_photo_file_id TEXT NULL,
            telegram_photo_file_unique_id TEXT NULL,
            is_active BOOLEAN NOT NULL DEFAULT true,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
          )
        `);

        await client.query(`
          CREATE INDEX IF NOT EXISTS idx_products_store_id ON products(store_id)
        `);

        await client.query('INSERT INTO schema_migrations (version) VALUES (3)');
        console.log('Migration 003 applied successfully.');
      } else {
        console.log('Database schema is up to date (Migration 003 already applied).');
      }

      // Check if migration 004 has been applied
      const res4 = await client.query('SELECT version FROM schema_migrations WHERE version = 4');
      const rows4 = res4.rows as any[];
      if (rows4.length === 0) {
        console.log('Applying Migration 004: product_shipping_methods table...');

        await client.query(`
          CREATE TABLE IF NOT EXISTS product_shipping_methods (
            product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
            shipping_method_id INTEGER NOT NULL REFERENCES shipping_methods(id) ON DELETE CASCADE,
            PRIMARY KEY (product_id, shipping_method_id)
          )
        `);

        await client.query(`
          CREATE INDEX IF NOT EXISTS idx_product_shipping_methods_shipping_method_id ON product_shipping_methods(shipping_method_id)
        `);

        await client.query('INSERT INTO schema_migrations (version) VALUES (4)');
        console.log('Migration 004 applied successfully.');
      } else {
        console.log('Database schema is up to date (Migration 004 already applied).');
      }

      // Check if migration 005 has been applied
      const res5 = await client.query('SELECT version FROM schema_migrations WHERE version = 5');
      const rows5 = res5.rows as any[];
      if (rows5.length === 0) {
        console.log('Applying Migration 005: product public_id, shipping_mode, and product_images table...');

        // 1. Add public_id column safely
        await client.query(`
          ALTER TABLE products ADD COLUMN IF NOT EXISTS public_id TEXT
        `);
        // Backfill any existing products with a unique public_id
        await client.query(`
          UPDATE products SET public_id = gen_random_uuid()::text WHERE public_id IS NULL OR public_id = ''
        `);
        // Make public_id NOT NULL and UNIQUE
        await client.query(`
          ALTER TABLE products ALTER COLUMN public_id SET DEFAULT gen_random_uuid()::text;
          ALTER TABLE products ALTER COLUMN public_id SET NOT NULL
        `);
        await client.query(`
          DO $$ 
          BEGIN
            IF NOT EXISTS (
              SELECT 1 FROM pg_constraint WHERE conname = 'products_public_id_key'
            ) THEN
              ALTER TABLE products ADD CONSTRAINT products_public_id_key UNIQUE (public_id);
            END IF;
          END $$;
        `);

        // 2. Add shipping_mode column safely with CHECK constraint
        await client.query(`
          ALTER TABLE products ADD COLUMN IF NOT EXISTS shipping_mode VARCHAR(30)
        `);
        await client.query(`
          UPDATE products SET shipping_mode = 'ALL_ACTIVE' WHERE shipping_mode IS NULL OR shipping_mode = ''
        `);
        await client.query(`
          ALTER TABLE products ALTER COLUMN shipping_mode SET NOT NULL
        `);
        await client.query(`
          DO $$
          BEGIN
            IF NOT EXISTS (
              SELECT 1 FROM pg_constraint WHERE conname = 'chk_products_shipping_mode'
            ) THEN
              ALTER TABLE products ADD CONSTRAINT chk_products_shipping_mode CHECK (shipping_mode IN ('ALL_ACTIVE', 'SELECTED'));
            END IF;
          END $$;
        `);

        // 3. Create product_images table
        await client.query(`
          CREATE TABLE IF NOT EXISTS product_images (
            id SERIAL PRIMARY KEY,
            product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
            telegram_file_id TEXT NOT NULL,
            telegram_file_unique_id TEXT NOT NULL,
            sort_order INTEGER NOT NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(product_id, sort_order)
          )
        `);

        await client.query(`
          CREATE INDEX IF NOT EXISTS idx_product_images_product_id ON product_images(product_id)
        `);

        await client.query('INSERT INTO schema_migrations (version) VALUES (5)');
        console.log('Migration 005 applied successfully.');
      } else {
        console.log('Database schema is up to date (Migration 005 already applied).');
      }

      // Check if migration 006 has been applied
      const res6 = await client.query('SELECT version FROM schema_migrations WHERE version = 6');
      const rows6 = res6.rows as any[];
      if (rows6.length === 0) {
        console.log('Applying Migration 006: customer_profiles and customer_addresses tables...');

        await client.query(`
          CREATE TABLE IF NOT EXISTS customer_profiles (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            full_name TEXT NULL,
            mobile TEXT NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT customer_profiles_user_id_key UNIQUE (user_id)
          )
        `);

        await client.query(`
          CREATE TABLE IF NOT EXISTS customer_addresses (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            recipient_name TEXT NULL,
            mobile TEXT NULL,
            province TEXT NULL,
            city TEXT NULL,
            postal_address TEXT NOT NULL,
            postal_code TEXT NULL,
            is_default BOOLEAN NOT NULL DEFAULT FALSE,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
          )
        `);

        await client.query(`
          CREATE INDEX IF NOT EXISTS idx_customer_addresses_user_id ON customer_addresses(user_id)
        `);

        await client.query(`
          CREATE UNIQUE INDEX IF NOT EXISTS idx_customer_addresses_single_default ON customer_addresses(user_id) WHERE is_default = TRUE
        `);

        // Test the default invariant inside a SAVEPOINT that rolls back test data
        await client.query('SAVEPOINT migration_006_test');
        try {
          const testUserRes = await client.query(`
            INSERT INTO users (telegram_id, username, first_name)
            VALUES ('test_migration_006_user', 'test_user', 'Test')
            RETURNING id
          `);
          const testUserId = testUserRes.rows[0].id;

          await client.query(`
            INSERT INTO customer_addresses (user_id, title, postal_address, is_default)
            VALUES ($1, 'Home', 'Address 1', FALSE), ($1, 'Work', 'Address 2', FALSE)
          `, [testUserId]);

          await client.query(`
            UPDATE customer_addresses SET is_default = TRUE WHERE user_id = $1 AND title = 'Home'
          `, [testUserId]);

          let failedAsExpected = false;
          try {
            await client.query(`
              INSERT INTO customer_addresses (user_id, title, postal_address, is_default)
              VALUES ($1, 'Other', 'Address 3', TRUE)
            `, [testUserId]);
          } catch (err: any) {
            failedAsExpected = true;
            console.log('Default address invariant test passed: second default correctly rejected:', err.message);
          }

          if (!failedAsExpected) {
            throw new Error('Invariant test failed: second default address was allowed!');
          }
        } finally {
          await client.query('ROLLBACK TO SAVEPOINT migration_006_test');
        }

        await client.query('INSERT INTO schema_migrations (version) VALUES (6)');
        console.log('Migration 006 applied successfully.');
      } else {
        console.log('Database schema is up to date (Migration 006 already applied).');
      }

      // Check if migration 007 has been applied
      const res7 = await client.query('SELECT version FROM schema_migrations WHERE version = 7');
      const rows7 = res7.rows as any[];
      if (rows7.length === 0) {
        console.log('Applying Migration 007: Finalizing customer profile and address required schema...');

        const profCountRes = await client.query('SELECT COUNT(*) as cnt FROM customer_profiles');
        const addrCountRes = await client.query('SELECT COUNT(*) as cnt FROM customer_addresses');
        const profCount = parseInt(profCountRes.rows[0].cnt, 10);
        const addrCount = parseInt(addrCountRes.rows[0].cnt, 10);
        console.log(`Migration 007 inspection: customer_profiles row count = ${profCount}, customer_addresses row count = ${addrCount}`);

        await client.query(`
          ALTER TABLE customer_profiles ADD COLUMN IF NOT EXISTS birthday DATE
        `);

        if (profCount === 0) {
          await client.query(`ALTER TABLE customer_profiles ALTER COLUMN full_name SET NOT NULL`);
          await client.query(`ALTER TABLE customer_profiles ALTER COLUMN mobile SET NOT NULL`);
          await client.query(`ALTER TABLE customer_profiles ALTER COLUMN birthday SET NOT NULL`);
        } else {
          await client.query(`ALTER TABLE customer_profiles ALTER COLUMN full_name SET NOT NULL`).catch(e => console.log('Notice on full_name NOT NULL:', e.message));
          await client.query(`ALTER TABLE customer_profiles ALTER COLUMN mobile SET NOT NULL`).catch(e => console.log('Notice on mobile NOT NULL:', e.message));
          await client.query(`ALTER TABLE customer_profiles ALTER COLUMN birthday SET NOT NULL`).catch(e => console.log('Notice on birthday NOT NULL:', e.message));
        }

        if (addrCount === 0) {
          await client.query(`ALTER TABLE customer_addresses ALTER COLUMN recipient_name SET NOT NULL`);
          await client.query(`ALTER TABLE customer_addresses ALTER COLUMN mobile SET NOT NULL`);
          await client.query(`ALTER TABLE customer_addresses ALTER COLUMN province SET NOT NULL`);
          await client.query(`ALTER TABLE customer_addresses ALTER COLUMN city SET NOT NULL`);
          await client.query(`ALTER TABLE customer_addresses ALTER COLUMN postal_code SET NOT NULL`);
        } else {
          await client.query(`ALTER TABLE customer_addresses ALTER COLUMN recipient_name SET NOT NULL`).catch(e => console.log('Notice on recipient_name NOT NULL:', e.message));
          await client.query(`ALTER TABLE customer_addresses ALTER COLUMN mobile SET NOT NULL`).catch(e => console.log('Notice on mobile NOT NULL:', e.message));
          await client.query(`ALTER TABLE customer_addresses ALTER COLUMN province SET NOT NULL`).catch(e => console.log('Notice on province NOT NULL:', e.message));
          await client.query(`ALTER TABLE customer_addresses ALTER COLUMN city SET NOT NULL`).catch(e => console.log('Notice on city NOT NULL:', e.message));
          await client.query(`ALTER TABLE customer_addresses ALTER COLUMN postal_code SET NOT NULL`).catch(e => console.log('Notice on postal_code NOT NULL:', e.message));
        }

        await client.query('INSERT INTO schema_migrations (version) VALUES (7)');
        console.log('Migration 007 applied successfully.');
      } else {
        console.log('Database schema is up to date (Migration 007 already applied).');
      }

      // Check if migration 008 has been applied
      const res8 = await client.query('SELECT version FROM schema_migrations WHERE version = 8');
      const rows8 = res8.rows as any[];
      if (rows8.length === 0) {
        console.log('Applying Migration 008: carts and cart_items foundation...');

        await client.query(`
          CREATE TABLE IF NOT EXISTS carts (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
            status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
          )
        `);

        await client.query(`
          CREATE TABLE IF NOT EXISTS cart_items (
            id SERIAL PRIMARY KEY,
            cart_id INTEGER NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
            product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
            quantity INTEGER NOT NULL CHECK (quantity > 0),
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT cart_items_cart_product_key UNIQUE (cart_id, product_id)
          )
        `);

        await client.query(`
          CREATE INDEX IF NOT EXISTS idx_carts_user_store ON carts(user_id, store_id)
        `);

        await client.query(`
          CREATE UNIQUE INDEX IF NOT EXISTS idx_carts_single_active_per_store ON carts(user_id, store_id) WHERE status = 'ACTIVE'
        `);

        await client.query(`
          CREATE INDEX IF NOT EXISTS idx_cart_items_cart_id ON cart_items(cart_id)
        `);

        await client.query(`
          CREATE INDEX IF NOT EXISTS idx_cart_items_product_id ON cart_items(product_id)
        `);

        await client.query('INSERT INTO schema_migrations (version) VALUES (8)');
        console.log('Migration 008 applied successfully.');
      } else {
        console.log('Database schema is up to date (Migration 008 already applied).');
      }

      // Check if migration 009 has been applied
      const res9 = await client.query('SELECT version FROM schema_migrations WHERE version = 9');
      const rows9 = res9.rows as any[];
      if (rows9.length === 0) {
        console.log('Applying Migration 009: product_images image_data BYTEA column...');

        await client.query(`
          ALTER TABLE product_images ADD COLUMN IF NOT EXISTS image_data BYTEA NULL
        `);

        await client.query('INSERT INTO schema_migrations (version) VALUES (9)');
        console.log('Migration 009 applied successfully.');
      } else {
        console.log('Database schema is up to date (Migration 009 already applied).');
      }

      // Check if migration 010 has been applied
      const res10 = await client.query('SELECT version FROM schema_migrations WHERE version = 10');
      const rows10 = res10.rows as any[];
      if (rows10.length === 0) {
        console.log('Applying Migration 010: product options and sellable variants...');

        // Option definitions belong to a product (e.g. Color, Size).
        await client.query(`
          CREATE TABLE IF NOT EXISTS product_options (
            id SERIAL PRIMARY KEY,
            product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
            name VARCHAR(100) NOT NULL,
            sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT product_options_product_name_key UNIQUE (product_id, name),
            CONSTRAINT product_options_product_sort_key UNIQUE (product_id, sort_order)
          )
        `);

        // Values belong to one option (e.g. Blue belongs to Color).
        await client.query(`
          CREATE TABLE IF NOT EXISTS product_option_values (
            id SERIAL PRIMARY KEY,
            option_id INTEGER NOT NULL REFERENCES product_options(id) ON DELETE CASCADE,
            value VARCHAR(120) NOT NULL,
            sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT product_option_values_option_value_key UNIQUE (option_id, value),
            CONSTRAINT product_option_values_option_sort_key UNIQUE (option_id, sort_order)
          )
        `);

        // Every product has at least one sellable variant. Products without visible
        // options use a hidden/default variant, so Cart/Order code has one model.
        // Monetary columns are stored in TOMAN.
        await client.query(`
          CREATE TABLE IF NOT EXISTS product_variants (
            id SERIAL PRIMARY KEY,
            product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
            public_id TEXT NOT NULL DEFAULT gen_random_uuid()::text UNIQUE,
            purchase_price INTEGER NOT NULL CHECK (purchase_price >= 0 AND purchase_price <= 1000000000),
            sale_price INTEGER NOT NULL CHECK (sale_price > 0 AND sale_price <= 1000000000),
            stock INTEGER NOT NULL CHECK (stock >= 0 AND stock <= 1000000000),
            is_default BOOLEAN NOT NULL DEFAULT FALSE,
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
          )
        `);

        // A real sellable path is represented only by the values actually selected
        // for that variant. We intentionally do not generate a Cartesian matrix.
        await client.query(`
          CREATE TABLE IF NOT EXISTS product_variant_values (
            variant_id INTEGER NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
            option_value_id INTEGER NOT NULL REFERENCES product_option_values(id) ON DELETE CASCADE,
            PRIMARY KEY (variant_id, option_value_id)
          )
        `);

        await client.query(`CREATE INDEX IF NOT EXISTS idx_product_options_product_id ON product_options(product_id)`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_product_option_values_option_id ON product_option_values(option_id)`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_product_variants_product_id ON product_variants(product_id)`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_product_variant_values_value_id ON product_variant_values(option_value_id)`);
        await client.query(`
          CREATE UNIQUE INDEX IF NOT EXISTS idx_product_variants_single_default
          ON product_variants(product_id) WHERE is_default = TRUE
        `);

        // Preserve every existing product exactly as it behaves today by creating a
        // hidden/default sellable variant from its current price and stock.
        await client.query(`
          INSERT INTO product_variants (product_id, purchase_price, sale_price, stock, is_default, is_active)
          SELECT p.id, p.purchase_price, p.sale_price, p.stock, TRUE, p.is_active
          FROM products p
          WHERE NOT EXISTS (
            SELECT 1 FROM product_variants pv WHERE pv.product_id = p.id
          )
        `);

        // Cart now resolves to a concrete sellable variant. Keep product_id during
        // the transition because existing Telegram behavior still reads it.
        await client.query(`ALTER TABLE cart_items ADD COLUMN IF NOT EXISTS variant_id INTEGER NULL`);
        await client.query(`
          DO $$
          BEGIN
            IF NOT EXISTS (
              SELECT 1 FROM pg_constraint WHERE conname = 'cart_items_variant_id_fkey'
            ) THEN
              ALTER TABLE cart_items
              ADD CONSTRAINT cart_items_variant_id_fkey
              FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE RESTRICT;
            END IF;
          END $$;
        `);
        await client.query(`
          UPDATE cart_items ci
          SET variant_id = pv.id
          FROM product_variants pv
          WHERE pv.product_id = ci.product_id
            AND pv.is_default = TRUE
            AND ci.variant_id IS NULL
        `);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_cart_items_variant_id ON cart_items(variant_id)`);

        // Replace the old product-only uniqueness with variant-aware uniqueness.
        await client.query(`ALTER TABLE cart_items DROP CONSTRAINT IF EXISTS cart_items_cart_product_key`);
        await client.query(`
          CREATE UNIQUE INDEX IF NOT EXISTS idx_cart_items_cart_variant_unique
          ON cart_items(cart_id, variant_id)
          WHERE variant_id IS NOT NULL
        `);

        await client.query('INSERT INTO schema_migrations (version) VALUES (10)');
        console.log('Migration 010 applied successfully.');
      } else {
        console.log('Database schema is up to date (Migration 010 already applied).');
      }


      // Migration 011: bot-first commerce platform foundation
      const res11 = await client.query('SELECT version FROM schema_migrations WHERE version = 11');
      if (res11.rows.length === 0) {
        console.log('Applying Migration 011: orders, integrations, subscriptions and web auth...');
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS description TEXT NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS payment_card_number TEXT NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS payment_card_holder TEXT NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS cod_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS low_stock_threshold INTEGER NOT NULL DEFAULT 3`);
        await client.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'PUBLISHED'`);
        await client.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS low_stock_threshold INTEGER NULL`);
        await client.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS compare_at_price INTEGER NULL`);
        await client.query(`CREATE TABLE IF NOT EXISTS orders (
          id BIGSERIAL PRIMARY KEY, public_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
          store_id INTEGER NOT NULL REFERENCES stores(id), user_id INTEGER NOT NULL REFERENCES users(id),
          status VARCHAR(30) NOT NULL DEFAULT 'PLACED', payment_method VARCHAR(20) NOT NULL,
          payment_status VARCHAR(30) NOT NULL DEFAULT 'PENDING', subtotal INTEGER NOT NULL CHECK(subtotal>=0),
          shipping_total INTEGER NOT NULL DEFAULT 0 CHECK(shipping_total>=0), discount_total INTEGER NOT NULL DEFAULT 0 CHECK(discount_total>=0),
          total INTEGER NOT NULL CHECK(total>=0), recipient_name TEXT NOT NULL, recipient_mobile TEXT NOT NULL,
          province TEXT, city TEXT, postal_address TEXT NOT NULL, postal_code TEXT,
          shipping_method_id INTEGER REFERENCES shipping_methods(id), shipping_method_name TEXT, shipping_delivery_time TEXT,
          customer_note TEXT, tracking_code TEXT, tracking_url TEXT, shipped_at TIMESTAMP, cancelled_at TIMESTAMP,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_orders_store_created ON orders(store_id, created_at DESC)`);
        await client.query(`CREATE TABLE IF NOT EXISTS order_activity_events (
          id BIGSERIAL PRIMARY KEY, order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
          event_type TEXT NOT NULL, actor_type TEXT NOT NULL DEFAULT 'SYSTEM',
          actor_user_id INTEGER NULL, details JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_order_activity_events_order ON order_activity_events(order_id,created_at DESC)`);
        await client.query(`CREATE TABLE IF NOT EXISTS order_items (
          id BIGSERIAL PRIMARY KEY, order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          product_id INTEGER REFERENCES products(id), variant_id BIGINT REFERENCES product_variants(id), product_name TEXT NOT NULL,
          options_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb, purchase_price INTEGER NOT NULL DEFAULT 0,
          sale_price INTEGER NOT NULL, quantity INTEGER NOT NULL CHECK(quantity>0), line_total INTEGER NOT NULL CHECK(line_total>=0)
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS payment_receipts (
          id BIGSERIAL PRIMARY KEY, order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          telegram_file_id TEXT, file_data BYTEA, status VARCHAR(20) NOT NULL DEFAULT 'PENDING', seller_note TEXT,
          reviewed_at TIMESTAMP, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS bot_integrations (
          id BIGSERIAL PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
          channel VARCHAR(20) NOT NULL CHECK(channel IN ('TELEGRAM','BALE')), token_ciphertext TEXT NOT NULL,
          bot_username TEXT, is_active BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(store_id, channel)
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS subscriptions (
          id BIGSERIAL PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
          plan VARCHAR(20) NOT NULL DEFAULT 'NOVPA', status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
          starts_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, ends_at TIMESTAMP NULL,
          amount_toman INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS web_login_codes (
          id BIGSERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          code_hash TEXT NOT NULL, expires_at TIMESTAMP NOT NULL, consumed_at TIMESTAMP, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS web_sessions (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token_hash TEXT NOT NULL UNIQUE, expires_at TIMESTAMP NOT NULL, revoked_at TIMESTAMP, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS audit_logs (
          id BIGSERIAL PRIMARY KEY, actor_user_id INTEGER REFERENCES users(id), store_id INTEGER REFERENCES stores(id),
          action TEXT NOT NULL, entity_type TEXT, entity_id TEXT, metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(11)`);
      }

      const res12 = await client.query('SELECT version FROM schema_migrations WHERE version = 12');
      if (res12.rows.length === 0) {
        console.log('Applying Migration 012: seller web credentials...');
        await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS seller_username VARCHAR(120) NULL`);
        await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS seller_password_hash TEXT NULL`);
        await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_seller_username_unique ON users(LOWER(seller_username)) WHERE seller_username IS NOT NULL`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(12)`);
      }

      const res13 = await client.query('SELECT version FROM schema_migrations WHERE version = 13');
      if (res13.rows.length === 0) {
        console.log('Applying Migration 013: multiple store payment cards...');
        await client.query(`CREATE TABLE IF NOT EXISTS store_payment_cards (
          id BIGSERIAL PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
          card_number VARCHAR(32) NOT NULL, card_holder TEXT NOT NULL, is_active BOOLEAN NOT NULL DEFAULT true,
          sort_order INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`INSERT INTO store_payment_cards(store_id,card_number,card_holder,sort_order)
          SELECT id,payment_card_number,COALESCE(payment_card_holder,''),0 FROM stores
          WHERE payment_card_number IS NOT NULL AND payment_card_number<>''
          AND NOT EXISTS(SELECT 1 FROM store_payment_cards c WHERE c.store_id=stores.id)`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(13)`);
      }


      const res14 = await client.query('SELECT version FROM schema_migrations WHERE version = 14');
      if (res14.rows.length === 0) {
        console.log('Applying Migration 014: FAQs and discount codes...');
        await client.query(`CREATE TABLE IF NOT EXISTS store_faqs (id BIGSERIAL PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE, question TEXT NOT NULL, answer TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
        await client.query(`CREATE TABLE IF NOT EXISTS discount_codes (id BIGSERIAL PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE, code VARCHAR(64) NOT NULL, discount_type VARCHAR(16) NOT NULL CHECK(discount_type IN ('PERCENT','FIXED')), value BIGINT NOT NULL CHECK(value>0), is_active BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(store_id,code))`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(14)`);
      }

      // Migration 015: growth subscription purchases + discount expiry
      const res15 = await client.query('SELECT version FROM schema_migrations WHERE version = 15');
      if (res15.rows.length === 0) {
        console.log('Applying Migration 015: growth subscription purchases and discount expiry...');
        await client.query(`ALTER TABLE discount_codes ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP NULL`);
        await client.query(`ALTER TABLE discount_codes ALTER COLUMN value TYPE BIGINT USING value::BIGINT`);
        await client.query(`CREATE TABLE IF NOT EXISTS subscription_purchase_requests (
          id BIGSERIAL PRIMARY KEY,
          store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
          plan VARCHAR(20) NOT NULL DEFAULT 'ROSHD',
          amount_toman INTEGER NOT NULL,
          receipt_data BYTEA NOT NULL,
          receipt_mime VARCHAR(100) NOT NULL DEFAULT 'image/jpeg',
          status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED')),
          reviewed_at TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_subscription_purchase_store ON subscription_purchase_requests(store_id,created_at DESC)`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(15)`);
      }

      const res16 = await client.query('SELECT version FROM schema_migrations WHERE version = 16');
      if (res16.rows.length === 0) {
        console.log('Applying Migration 016: unlimited variant stock...');
        await client.query(`ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS unlimited_stock BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(16)`);
      }


      const res17 = await client.query('SELECT version FROM schema_migrations WHERE version = 17');
      if (res17.rows.length === 0) {
        console.log('Applying Migration 017: temporary web product image uploads...');
        await client.query(`CREATE TABLE IF NOT EXISTS web_product_uploads (
          token UUID PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          mime VARCHAR(32) NOT NULL CHECK(mime IN ('image/jpeg','image/png','image/webp')),
          file_data BYTEA NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_web_product_uploads_created_at ON web_product_uploads(created_at)`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(17)`);
      }


      const res18 = await client.query('SELECT version FROM schema_migrations WHERE version = 18');
      if (res18.rows.length === 0) {
        console.log('Applying Migration 018: disk-backed web product images...');
        await client.query(`ALTER TABLE web_product_uploads ALTER COLUMN file_data DROP NOT NULL`);
        await client.query(`ALTER TABLE web_product_uploads ADD COLUMN IF NOT EXISTS storage_path TEXT NULL`);
        await client.query(`ALTER TABLE web_product_uploads ADD COLUMN IF NOT EXISTS original_name TEXT NULL`);
        await client.query(`ALTER TABLE web_product_uploads ADD COLUMN IF NOT EXISTS file_size BIGINT NULL`);
        await client.query(`ALTER TABLE product_images ADD COLUMN IF NOT EXISTS storage_path TEXT NULL`);
        await client.query(`ALTER TABLE product_images ADD COLUMN IF NOT EXISTS mime VARCHAR(32) NULL`);
        await client.query(`ALTER TABLE product_images ADD COLUMN IF NOT EXISTS original_name TEXT NULL`);
        await client.query(`ALTER TABLE product_images ADD COLUMN IF NOT EXISTS file_size BIGINT NULL`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(18)`);
      }


      // Migration 019: customer growth, engagement, store rules, fees and notification core
      const res19 = await client.query('SELECT version FROM schema_migrations WHERE version = 19');
      if (res19.rows.length === 0) {
        console.log('Applying Migration 019: growth and customer experience foundation...');
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS discounts_enabled BOOLEAN NOT NULL DEFAULT true`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS tax_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS tax_percent NUMERIC(5,2) NOT NULL DEFAULT 0`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS service_fee_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS service_fee_type VARCHAR(16) NOT NULL DEFAULT 'FIXED'`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS service_fee_value INTEGER NOT NULL DEFAULT 0`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS birthday_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS birthday_message TEXT NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS birthday_reward_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS birthday_reward_type VARCHAR(16) NOT NULL DEFAULT 'PERCENT'`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS birthday_reward_value INTEGER NOT NULL DEFAULT 0`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS birthday_reward_days INTEGER NOT NULL DEFAULT 7`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS points_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS points_spend_toman INTEGER NOT NULL DEFAULT 100000`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS points_earned INTEGER NOT NULL DEFAULT 1`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS point_value_toman INTEGER NOT NULL DEFAULT 1000`);
        await client.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS tax_total INTEGER NOT NULL DEFAULT 0`);
        await client.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS service_fee_total INTEGER NOT NULL DEFAULT 0`);
        await client.query(`ALTER TABLE discount_codes ADD COLUMN IF NOT EXISTS scope VARCHAR(16) NOT NULL DEFAULT 'ALL'`);
        await client.query(`CREATE TABLE IF NOT EXISTS discount_code_products (
          discount_code_id BIGINT NOT NULL REFERENCES discount_codes(id) ON DELETE CASCADE,
          product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
          PRIMARY KEY(discount_code_id,product_id)
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS store_rules (
          id BIGSERIAL PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
          title TEXT NOT NULL, description TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS customer_store_loyalty (
          store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          points_balance INTEGER NOT NULL DEFAULT 0 CHECK(points_balance>=0), updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY(store_id,user_id)
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS loyalty_ledger (
          id BIGSERIAL PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, order_id BIGINT REFERENCES orders(id) ON DELETE SET NULL,
          entry_type VARCHAR(24) NOT NULL, points INTEGER NOT NULL, idempotency_key TEXT NOT NULL UNIQUE,
          metadata JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS notifications (
          id BIGSERIAL PRIMARY KEY, store_id INTEGER REFERENCES stores(id) ON DELETE CASCADE, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
          audience VARCHAR(16) NOT NULL CHECK(audience IN ('SELLER','CUSTOMER')), event_type VARCHAR(64) NOT NULL,
          title TEXT NOT NULL, body TEXT NULL, target_path TEXT NULL, entity_type TEXT NULL, entity_id TEXT NULL,
          is_read BOOLEAN NOT NULL DEFAULT false, metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_notifications_store_unread ON notifications(store_id,is_read,created_at DESC)`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_reviews (
          id BIGSERIAL PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
          product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          order_item_id BIGINT REFERENCES order_items(id) ON DELETE SET NULL, rating SMALLINT NOT NULL CHECK(rating BETWEEN 1 AND 5),
          body TEXT NULL, is_verified_purchase BOOLEAN NOT NULL DEFAULT true, is_visible BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(user_id,product_id,order_item_id)
        )`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_product_reviews_product ON product_reviews(product_id,is_visible,created_at DESC)`);
        await client.query(`CREATE TABLE IF NOT EXISTS wishlists (
          store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY(user_id,product_id)
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS stock_watchers (
          store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, notified_at TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(user_id,product_id)
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_questions (
          id BIGSERIAL PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
          product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          question TEXT NOT NULL, is_visible BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_answers (
          id BIGSERIAL PRIMARY KEY, question_id BIGINT NOT NULL REFERENCES product_questions(id) ON DELETE CASCADE,
          user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, seller_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          answer TEXT NOT NULL, is_seller BOOLEAN NOT NULL DEFAULT false, is_verified_buyer BOOLEAN NOT NULL DEFAULT false,
          is_visible BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_answer_helpful (
          answer_id BIGINT NOT NULL REFERENCES product_answers(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(answer_id,user_id)
        )`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(19)`);
      }


      // Migration 020: repair/verify growth foundation for databases where version 019 may already be occupied
      const res20 = await client.query('SELECT version FROM schema_migrations WHERE version = 20');
      if (res20.rows.length === 0) {
        console.log('Applying Migration 020: verifying growth and customer experience foundation...');
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS discounts_enabled BOOLEAN NOT NULL DEFAULT true`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS tax_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS tax_percent NUMERIC(5,2) NOT NULL DEFAULT 0`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS service_fee_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS service_fee_type VARCHAR(16) NOT NULL DEFAULT 'FIXED'`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS service_fee_value INTEGER NOT NULL DEFAULT 0`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS birthday_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS birthday_message TEXT NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS birthday_reward_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS birthday_reward_type VARCHAR(16) NOT NULL DEFAULT 'PERCENT'`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS birthday_reward_value INTEGER NOT NULL DEFAULT 0`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS birthday_reward_days INTEGER NOT NULL DEFAULT 7`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS points_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS points_spend_toman INTEGER NOT NULL DEFAULT 100000`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS points_earned INTEGER NOT NULL DEFAULT 1`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS point_value_toman INTEGER NOT NULL DEFAULT 1000`);
        await client.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS tax_total INTEGER NOT NULL DEFAULT 0`);
        await client.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS service_fee_total INTEGER NOT NULL DEFAULT 0`);
        await client.query(`ALTER TABLE discount_codes ADD COLUMN IF NOT EXISTS scope VARCHAR(16) NOT NULL DEFAULT 'ALL'`);
        await client.query(`CREATE TABLE IF NOT EXISTS discount_code_products (
          discount_code_id BIGINT NOT NULL REFERENCES discount_codes(id) ON DELETE CASCADE,
          product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
          PRIMARY KEY(discount_code_id,product_id)
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS store_rules (
          id BIGSERIAL PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
          title TEXT NOT NULL, description TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS customer_store_loyalty (
          store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          points_balance INTEGER NOT NULL DEFAULT 0 CHECK(points_balance>=0), updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY(store_id,user_id)
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS loyalty_ledger (
          id BIGSERIAL PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, order_id BIGINT REFERENCES orders(id) ON DELETE SET NULL,
          entry_type VARCHAR(24) NOT NULL, points INTEGER NOT NULL, idempotency_key TEXT NOT NULL UNIQUE,
          metadata JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS notifications (
          id BIGSERIAL PRIMARY KEY, store_id INTEGER REFERENCES stores(id) ON DELETE CASCADE, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
          audience VARCHAR(16) NOT NULL CHECK(audience IN ('SELLER','CUSTOMER')), event_type VARCHAR(64) NOT NULL,
          title TEXT NOT NULL, body TEXT NULL, target_path TEXT NULL, entity_type TEXT NULL, entity_id TEXT NULL,
          is_read BOOLEAN NOT NULL DEFAULT false, metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_notifications_store_unread ON notifications(store_id,is_read,created_at DESC)`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_reviews (
          id BIGSERIAL PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
          product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          order_item_id BIGINT REFERENCES order_items(id) ON DELETE SET NULL, rating SMALLINT NOT NULL CHECK(rating BETWEEN 1 AND 5),
          body TEXT NULL, is_verified_purchase BOOLEAN NOT NULL DEFAULT true, is_visible BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(user_id,product_id,order_item_id)
        )`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_product_reviews_product ON product_reviews(product_id,is_visible,created_at DESC)`);
        await client.query(`CREATE TABLE IF NOT EXISTS wishlists (
          store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY(user_id,product_id)
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS stock_watchers (
          store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, notified_at TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(user_id,product_id)
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_questions (
          id BIGSERIAL PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
          product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          question TEXT NOT NULL, is_visible BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_answers (
          id BIGSERIAL PRIMARY KEY, question_id BIGINT NOT NULL REFERENCES product_questions(id) ON DELETE CASCADE,
          user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, seller_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          answer TEXT NOT NULL, is_seller BOOLEAN NOT NULL DEFAULT false, is_verified_buyer BOOLEAN NOT NULL DEFAULT false,
          is_visible BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_answer_helpful (
          answer_id BIGINT NOT NULL REFERENCES product_answers(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(answer_id,user_id)
        )`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(20)`);
      }


      // Migration 021: seller operations, messaging, payment-provider configuration and feedback
      const res21 = await client.query('SELECT version FROM schema_migrations WHERE version = 21');
      if (res21.rows.length === 0) {
        console.log('Applying Migration 021: seller operations and provider foundation...');
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS gift_wrap_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS gift_wrap_price INTEGER NOT NULL DEFAULT 0`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS sms_balance INTEGER NOT NULL DEFAULT 0`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS seller_mobile VARCHAR(32) NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS logo_url TEXT NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS cover_url TEXT NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS slogan TEXT NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS phone_1 VARCHAR(32) NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS phone_2 VARCHAR(32) NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS mobile_1 VARCHAR(32) NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS mobile_2 VARCHAR(32) NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS physical_address TEXT NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS latitude NUMERIC(10,7) NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS longitude NUMERIC(10,7) NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS social_links JSONB NOT NULL DEFAULT '{}'::jsonb`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS working_hours JSONB NOT NULL DEFAULT '{}'::jsonb`);
        await client.query(`ALTER TABLE store_rules ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true`);
        await client.query(`ALTER TABLE store_faqs ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true`);
        await client.query(`CREATE TABLE IF NOT EXISTS payment_provider_connections (
          id BIGSERIAL PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
          category VARCHAR(16) NOT NULL CHECK(category IN ('ONLINE','INSTALLMENT')),
          provider VARCHAR(64) NOT NULL, is_enabled BOOLEAN NOT NULL DEFAULT false,
          status VARCHAR(24) NOT NULL DEFAULT 'NOT_CONFIGURED', credentials JSONB NOT NULL DEFAULT '{}'::jsonb,
          last_tested_at TIMESTAMP NULL, last_error TEXT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(store_id,category,provider)
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS sms_preferences (
          store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE, event_type VARCHAR(64) NOT NULL,
          is_enabled BOOLEAN NOT NULL DEFAULT false, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY(store_id,event_type)
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS sms_ledger (
          id BIGSERIAL PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
          event_type VARCHAR(64) NOT NULL, recipient VARCHAR(32) NULL, credits INTEGER NOT NULL DEFAULT 1,
          status VARCHAR(24) NOT NULL, provider_message_id TEXT NULL, metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS sms_credit_purchases (
          id BIGSERIAL PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
          package_messages INTEGER NOT NULL, amount_toman INTEGER NOT NULL, receipt_path TEXT NULL,
          status VARCHAR(24) NOT NULL DEFAULT 'PENDING', created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          reviewed_at TIMESTAMP NULL
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS seller_suggestions (
          id BIGSERIAL PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, suggestion TEXT NOT NULL,
          contact_id TEXT NULL, contact_channel VARCHAR(16) NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(21)`);
      }

      // Migration 022: persisted seller dashboard preferences
      const res22 = await client.query('SELECT version FROM schema_migrations WHERE version = 22');
      if (res22.rows.length === 0) {
        console.log('Applying Migration 022: seller dashboard preferences...');
        await client.query(`ALTER TABLE stores ALTER COLUMN low_stock_threshold SET DEFAULT 4`);
        await client.query(`UPDATE stores SET low_stock_threshold=4 WHERE low_stock_threshold=3`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS dashboard_recent_orders_limit INTEGER NOT NULL DEFAULT 5`);
        await client.query(`ALTER TABLE stores DROP CONSTRAINT IF EXISTS stores_dashboard_recent_orders_limit_check`);
        await client.query(`ALTER TABLE stores ADD CONSTRAINT stores_dashboard_recent_orders_limit_check CHECK (dashboard_recent_orders_limit BETWEEN 1 AND 10)`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(22)`);
      }

      // Migration 023: reconcile dashboard preferences after historical v22 collision
      const res23 = await client.query('SELECT version FROM schema_migrations WHERE version = 23');
      if (res23.rows.length === 0) {
        console.log('Applying Migration 023: reconcile seller dashboard preferences...');
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS low_stock_threshold INTEGER NOT NULL DEFAULT 4`);
        await client.query(`ALTER TABLE stores ALTER COLUMN low_stock_threshold SET DEFAULT 4`);
        await client.query(`UPDATE stores SET low_stock_threshold=4 WHERE low_stock_threshold=3`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS dashboard_recent_orders_limit INTEGER NOT NULL DEFAULT 5`);
        await client.query(`ALTER TABLE stores DROP CONSTRAINT IF EXISTS stores_dashboard_recent_orders_limit_check`);
        await client.query(`ALTER TABLE stores ADD CONSTRAINT stores_dashboard_recent_orders_limit_check CHECK (dashboard_recent_orders_limit BETWEEN 1 AND 10)`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(23)`);
      }

      // Migration 024: seller internal order notes
      const res24 = await client.query('SELECT version FROM schema_migrations WHERE version = 24');
      if (res24.rows.length === 0) {
        console.log('Applying Migration 024: seller internal order notes...');
        await client.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS internal_note TEXT NULL`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(24)`);
      }

      // Migration 025: lightweight return-customer eligibility
      const res25 = await client.query('SELECT version FROM schema_migrations WHERE version = 25');
      if (res25.rows.length === 0) {
        console.log('Applying Migration 025: return-customer eligibility...');
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS return_customers_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS return_after_days INTEGER NOT NULL DEFAULT 90`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS return_discount_code TEXT NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS return_discount_type VARCHAR(16) NOT NULL DEFAULT 'PERCENT'`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS return_discount_value INTEGER NOT NULL DEFAULT 0`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS return_reward_days INTEGER NOT NULL DEFAULT 7`);
        await client.query(`CREATE TABLE IF NOT EXISTS return_customer_eligibility (
          store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          eligible_from TIMESTAMP NOT NULL, expires_at TIMESTAMP NOT NULL,
          used_at TIMESTAMP NULL, cycle_last_purchase TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY(store_id,user_id)
        )`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_return_customer_active ON return_customer_eligibility(store_id,expires_at,used_at)`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(25)`);
      }


      // Migration 026: production review lifecycle (reply, helpful, report, moderation audit, customer storefront sessions)
      const res26 = await client.query('SELECT version FROM schema_migrations WHERE version = 26');
      if (res26.rows.length === 0) {
        console.log('Applying Migration 026: review lifecycle...');
        await client.query(`ALTER TABLE product_reviews ADD COLUMN IF NOT EXISTS hidden_reason TEXT NULL`);
        await client.query(`ALTER TABLE product_reviews ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMP NULL`);
        await client.query(`ALTER TABLE product_reviews ADD COLUMN IF NOT EXISTS hidden_by_user_id INTEGER NULL REFERENCES users(id) ON DELETE SET NULL`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_review_replies (
          review_id BIGINT PRIMARY KEY REFERENCES product_reviews(id) ON DELETE CASCADE,
          seller_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          body TEXT NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_review_helpful (
          review_id BIGINT NOT NULL REFERENCES product_reviews(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(review_id,user_id)
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_review_reports (
          id BIGSERIAL PRIMARY KEY, review_id BIGINT NOT NULL REFERENCES product_reviews(id) ON DELETE CASCADE,
          reporter_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, reason TEXT NOT NULL,
          status VARCHAR(16) NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','RESOLVED','DISMISSED')),
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, resolved_at TIMESTAMP NULL
        )`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_review_reports_open ON product_review_reports(review_id,status,created_at DESC)`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_review_moderation_audit (
          id BIGSERIAL PRIMARY KEY, review_id BIGINT NOT NULL REFERENCES product_reviews(id) ON DELETE CASCADE,
          actor_type VARCHAR(16) NOT NULL CHECK(actor_type IN ('SELLER','ADMIN')), actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          action VARCHAR(16) NOT NULL CHECK(action IN ('HIDE','RESTORE')), reason TEXT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS customer_web_sessions (
          id BIGSERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token_hash TEXT NOT NULL UNIQUE, expires_at TIMESTAMP NOT NULL, revoked_at TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_customer_web_sessions_user ON customer_web_sessions(user_id,expires_at DESC)`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(26)`);
      }

      // Migration 027: repair/guarantee review lifecycle schema for deployments upgraded from older Dokan builds
      const res27 = await client.query('SELECT version FROM schema_migrations WHERE version = 27');
      if (res27.rows.length === 0) {
        console.log('Applying Migration 027: review schema compatibility repair...');
        await client.query(`ALTER TABLE product_reviews ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP`);
        await client.query(`ALTER TABLE product_reviews ADD COLUMN IF NOT EXISTS hidden_reason TEXT NULL`);
        await client.query(`ALTER TABLE product_reviews ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMP NULL`);
        await client.query(`ALTER TABLE product_reviews ADD COLUMN IF NOT EXISTS hidden_by_user_id INTEGER NULL REFERENCES users(id) ON DELETE SET NULL`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_review_replies (
          review_id BIGINT PRIMARY KEY REFERENCES product_reviews(id) ON DELETE CASCADE,
          seller_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          body TEXT NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_review_helpful (
          review_id BIGINT NOT NULL REFERENCES product_reviews(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(review_id,user_id)
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_review_reports (
          id BIGSERIAL PRIMARY KEY, review_id BIGINT NOT NULL REFERENCES product_reviews(id) ON DELETE CASCADE,
          reporter_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, reason TEXT NOT NULL,
          status VARCHAR(16) NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','RESOLVED','DISMISSED')),
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, resolved_at TIMESTAMP NULL
        )`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_review_reports_open ON product_review_reports(review_id,status,created_at DESC)`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_review_moderation_audit (
          id BIGSERIAL PRIMARY KEY, review_id BIGINT NOT NULL REFERENCES product_reviews(id) ON DELETE CASCADE,
          actor_type VARCHAR(16) NOT NULL CHECK(actor_type IN ('SELLER','ADMIN')), actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          action VARCHAR(16) NOT NULL CHECK(action IN ('HIDE','RESTORE')), reason TEXT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(27)`);
      }


      // Migration 028: authoritative review-schema reconciliation.
      // Historical builds could record v26/v27 while missing one or more review tables;
      // this migration intentionally re-runs idempotent DDL and verifies the critical reply table.
      const res28 = await client.query('SELECT version FROM schema_migrations WHERE version = 28');
      if (res28.rows.length === 0) {
        console.log('Applying Migration 028: authoritative review schema reconciliation...');
        await client.query(`ALTER TABLE product_reviews ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP`);
        await client.query(`ALTER TABLE product_reviews ADD COLUMN IF NOT EXISTS hidden_reason TEXT NULL`);
        await client.query(`ALTER TABLE product_reviews ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMP NULL`);
        await client.query(`ALTER TABLE product_reviews ADD COLUMN IF NOT EXISTS hidden_by_user_id INTEGER NULL REFERENCES users(id) ON DELETE SET NULL`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_review_replies (
          review_id BIGINT PRIMARY KEY REFERENCES product_reviews(id) ON DELETE CASCADE,
          seller_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          body TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_review_helpful (
          review_id BIGINT NOT NULL REFERENCES product_reviews(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY(review_id,user_id)
        )`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_review_reports (
          id BIGSERIAL PRIMARY KEY,
          review_id BIGINT NOT NULL REFERENCES product_reviews(id) ON DELETE CASCADE,
          reporter_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          reason TEXT NOT NULL,
          status VARCHAR(16) NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','RESOLVED','DISMISSED')),
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          resolved_at TIMESTAMP NULL
        )`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_review_reports_open ON product_review_reports(review_id,status,created_at DESC)`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_review_moderation_audit (
          id BIGSERIAL PRIMARY KEY,
          review_id BIGINT NOT NULL REFERENCES product_reviews(id) ON DELETE CASCADE,
          actor_type VARCHAR(16) NOT NULL CHECK(actor_type IN ('SELLER','ADMIN')),
          actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          action VARCHAR(16) NOT NULL CHECK(action IN ('HIDE','RESTORE')),
          reason TEXT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        const reviewReplyCheck = await client.query(`SELECT to_regclass('public.product_review_replies') AS relation_name`);
        if (!reviewReplyCheck.rows[0]?.relation_name) throw new Error('Migration 028 verification failed: product_review_replies was not created');
        await client.query(`INSERT INTO schema_migrations(version) VALUES(28)`);
        console.log('Migration 028 applied successfully.');
      } else {
        console.log('Database schema is up to date (Migration 028 already applied).');
      }

      // Migration 029: production Q&A lifecycle and reconciliation
      const res29 = await client.query('SELECT version FROM schema_migrations WHERE version = 29');
      if (res29.rows.length === 0) {
        console.log('Applying Migration 029: Q&A lifecycle reconciliation...');
        await client.query(`CREATE TABLE IF NOT EXISTS product_questions (
          id BIGSERIAL PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
          product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          question TEXT NOT NULL, is_visible BOOLEAN NOT NULL DEFAULT true, hidden_reason TEXT NULL, hidden_at TIMESTAMP NULL,
          hidden_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`ALTER TABLE product_questions ADD COLUMN IF NOT EXISTS hidden_reason TEXT NULL`);
        await client.query(`ALTER TABLE product_questions ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMP NULL`);
        await client.query(`ALTER TABLE product_questions ADD COLUMN IF NOT EXISTS hidden_by_user_id INTEGER NULL REFERENCES users(id) ON DELETE SET NULL`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_answers (
          id BIGSERIAL PRIMARY KEY, question_id BIGINT NOT NULL REFERENCES product_questions(id) ON DELETE CASCADE,
          user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, seller_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
          answer TEXT NOT NULL, is_seller BOOLEAN NOT NULL DEFAULT false, is_verified_buyer BOOLEAN NOT NULL DEFAULT false,
          is_visible BOOLEAN NOT NULL DEFAULT true, hidden_reason TEXT NULL, hidden_at TIMESTAMP NULL,
          hidden_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`ALTER TABLE product_answers ADD COLUMN IF NOT EXISTS hidden_reason TEXT NULL`);
        await client.query(`ALTER TABLE product_answers ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMP NULL`);
        await client.query(`ALTER TABLE product_answers ADD COLUMN IF NOT EXISTS hidden_by_user_id INTEGER NULL REFERENCES users(id) ON DELETE SET NULL`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_answer_helpful (answer_id BIGINT NOT NULL REFERENCES product_answers(id) ON DELETE CASCADE,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(answer_id,user_id))`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_qa_reports (id BIGSERIAL PRIMARY KEY,question_id BIGINT REFERENCES product_questions(id) ON DELETE CASCADE,answer_id BIGINT REFERENCES product_answers(id) ON DELETE CASCADE,reporter_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,reason TEXT NOT NULL,status VARCHAR(16) NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','RESOLVED','DISMISSED')),created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,resolved_at TIMESTAMP NULL,CHECK((question_id IS NOT NULL) <> (answer_id IS NOT NULL)))`);
        await client.query(`CREATE TABLE IF NOT EXISTS product_qa_moderation_audit (id BIGSERIAL PRIMARY KEY,question_id BIGINT REFERENCES product_questions(id) ON DELETE CASCADE,answer_id BIGINT REFERENCES product_answers(id) ON DELETE CASCADE,actor_type VARCHAR(16) NOT NULL CHECK(actor_type IN ('SELLER','ADMIN')),actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,action VARCHAR(16) NOT NULL CHECK(action IN ('HIDE','RESTORE')),reason TEXT NULL,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,CHECK((question_id IS NOT NULL) <> (answer_id IS NOT NULL)))`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_questions_store_visible ON product_questions(store_id,is_visible,created_at DESC)`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_answers_question_visible ON product_answers(question_id,is_visible,created_at DESC)`);
        const qaCheck=await client.query(`SELECT to_regclass('public.product_questions') q,to_regclass('public.product_answers') a,to_regclass('public.product_qa_reports') r`);
        if(!qaCheck.rows[0]?.q||!qaCheck.rows[0]?.a||!qaCheck.rows[0]?.r) throw new Error('Migration 029 verification failed');
        await client.query(`INSERT INTO schema_migrations(version) VALUES(29)`);
        console.log('Migration 029 applied successfully.');
      } else console.log('Database schema is up to date (Migration 029 already applied).');

      // Migration 030: customer club reconciliation (birthday infinity + return message + checkout point snapshots)
      const res30 = await client.query('SELECT version FROM schema_migrations WHERE version = 30');
      if (res30.rows.length === 0) {
        console.log('Applying Migration 030: customer club reconciliation...');
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS birthday_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS birthday_message TEXT NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS birthday_reward_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS birthday_reward_type VARCHAR(16) NOT NULL DEFAULT 'PERCENT'`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS birthday_reward_value INTEGER NOT NULL DEFAULT 0`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS birthday_reward_days INTEGER NOT NULL DEFAULT 7`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS points_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS points_spend_toman INTEGER NOT NULL DEFAULT 100000`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS points_earned INTEGER NOT NULL DEFAULT 1`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS point_value_toman INTEGER NOT NULL DEFAULT 1000`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS return_customers_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS return_after_days INTEGER NOT NULL DEFAULT 90`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS return_discount_code TEXT NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS return_discount_type VARCHAR(16) NOT NULL DEFAULT 'PERCENT'`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS return_discount_value INTEGER NOT NULL DEFAULT 0`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS return_reward_days INTEGER NOT NULL DEFAULT 7`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS return_message TEXT NULL`);
        await client.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS loyalty_points_used INTEGER NOT NULL DEFAULT 0`);
        await client.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS loyalty_discount_total INTEGER NOT NULL DEFAULT 0`);
        await client.query(`CREATE TABLE IF NOT EXISTS customer_store_loyalty (store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,points_balance INTEGER NOT NULL DEFAULT 0 CHECK(points_balance>=0),updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(store_id,user_id))`);
        await client.query(`CREATE TABLE IF NOT EXISTS loyalty_ledger (id BIGSERIAL PRIMARY KEY,store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,order_id BIGINT REFERENCES orders(id) ON DELETE SET NULL,entry_type VARCHAR(24) NOT NULL,points INTEGER NOT NULL,idempotency_key TEXT NOT NULL UNIQUE,metadata JSONB NOT NULL DEFAULT '{}'::jsonb,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
        await client.query(`CREATE TABLE IF NOT EXISTS return_customer_eligibility (store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,eligible_from TIMESTAMP NOT NULL,expires_at TIMESTAMP NOT NULL,used_at TIMESTAMP NULL,cycle_last_purchase TIMESTAMP NULL,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(store_id,user_id))`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(30)`);
        console.log('Migration 030 applied successfully.');
      } else console.log('Database schema is up to date (Migration 030 already applied).');

      // Migration 031: discount lifecycle + optional return-customer reward
      const res31 = await client.query('SELECT version FROM schema_migrations WHERE version = 31');
      if (res31.rows.length === 0) {
        console.log('Applying Migration 031: discount lifecycle reconciliation...');
        await client.query(`ALTER TABLE discount_codes ADD COLUMN IF NOT EXISTS duration_days INTEGER NOT NULL DEFAULT 0`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS return_reward_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount_code TEXT NULL`);
        await client.query(`UPDATE stores SET return_reward_enabled=true WHERE COALESCE(NULLIF(TRIM(return_discount_code),''),'')<>'' OR return_discount_value>0`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_discount_codes_store_active_expiry ON discount_codes(store_id,is_active,expires_at)`);
        const discountCheck=await client.query(`SELECT to_regclass('public.discount_codes') d,to_regclass('public.discount_code_products') p`);
        if(!discountCheck.rows[0]?.d||!discountCheck.rows[0]?.p) throw new Error('Migration 031 verification failed');
        await client.query(`INSERT INTO schema_migrations(version) VALUES(31)`);
        console.log('Migration 031 applied successfully.');
      } else console.log('Database schema is up to date (Migration 031 already applied).');

      // Migration 032: payment availability + online provider snapshot
      const res32 = await client.query('SELECT version FROM schema_migrations WHERE version = 32');
      if (res32.rows.length === 0) {
        console.log('Applying Migration 032: payment availability reconciliation...');
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS online_payments_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_provider VARCHAR(64) NULL`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(32)`);
        console.log('Migration 032 applied successfully.');
      } else console.log('Database schema is up to date (Migration 032 already applied).');

      // Migration 033: gift-wrap order snapshot
      const res33 = await client.query('SELECT version FROM schema_migrations WHERE version = 33');
      if (res33.rows.length === 0) {
        console.log('Applying Migration 033: gift-wrap order snapshot...');
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS gift_wrap_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS gift_wrap_price INTEGER NOT NULL DEFAULT 0`);
        await client.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS gift_wrap_total INTEGER NOT NULL DEFAULT 0`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(33)`);
        console.log('Migration 033 applied successfully.');
      }

      // Migration 034: repair fee settings columns for databases where an older migration marker exists
      const res34 = await client.query('SELECT version FROM schema_migrations WHERE version = 34');
      if (res34.rows.length === 0) {
        console.log('Applying Migration 034: fee settings schema repair...');
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS tax_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS tax_percent NUMERIC(5,2) NOT NULL DEFAULT 0`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS service_fee_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS service_fee_type VARCHAR(16) NOT NULL DEFAULT 'FIXED'`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS service_fee_value INTEGER NOT NULL DEFAULT 0`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS gift_wrap_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS gift_wrap_price INTEGER NOT NULL DEFAULT 0`);
        const feeCheck=await client.query(`SELECT tax_enabled,tax_percent,service_fee_enabled,service_fee_type,service_fee_value,gift_wrap_enabled,gift_wrap_price FROM stores LIMIT 0`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(34)`);
        console.log('Migration 034 applied successfully.');
      }

      // Migration 035: complete optional store profile
      const res35 = await client.query('SELECT version FROM schema_migrations WHERE version = 35');
      if (res35.rows.length === 0) {
        console.log('Applying Migration 035: complete store profile...');
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS tagline TEXT NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS phone_landline_1 VARCHAR(32) NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS phone_landline_2 VARCHAR(32) NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS phone_mobile_1 VARCHAR(32) NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS phone_mobile_2 VARCHAR(32) NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS physical_address TEXT NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS working_hours JSONB NOT NULL DEFAULT '{}'::jsonb`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS social_instagram TEXT NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS social_telegram TEXT NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS social_whatsapp TEXT NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS social_rubika TEXT NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS social_bale TEXT NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS social_eitaa TEXT NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS logo_path TEXT NULL`);
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS cover_path TEXT NULL`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(35)`);
        console.log('Migration 035 applied successfully.');
      }

      const res37 = await client.query('SELECT version FROM schema_migrations WHERE version = 37');
      if (res37.rows.length === 0) {
        console.log('Applying Migration 037: watermark and affiliate settings...');
        await client.query(`ALTER TABLE stores ADD COLUMN IF NOT EXISTS watermark_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`CREATE TABLE IF NOT EXISTS affiliate_settings (store_id INTEGER PRIMARY KEY REFERENCES stores(id) ON DELETE CASCADE, enabled BOOLEAN NOT NULL DEFAULT false, commission_percent NUMERIC(5,2) NOT NULL DEFAULT 10, cookie_days INTEGER NOT NULL DEFAULT 30, clicks BIGINT NOT NULL DEFAULT 0, orders BIGINT NOT NULL DEFAULT 0, commission_total BIGINT NOT NULL DEFAULT 0, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(37)`);
        console.log('Migration 037 applied successfully.');
      }

      // Migration 038: per-product and per-image watermark settings
      const res38 = await client.query('SELECT version FROM schema_migrations WHERE version = 38');
      if (!res38.rows.length) {
        await client.query(`ALTER TABLE products ADD COLUMN IF NOT EXISTS watermark_enabled BOOLEAN NOT NULL DEFAULT false`);
        await client.query(`ALTER TABLE product_images ADD COLUMN IF NOT EXISTS watermark_enabled BOOLEAN NOT NULL DEFAULT true`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(38)`);
      }
      // Platform referral accounting: append-only earnings and payout reservations.
      if (!(await client.query('SELECT 1 FROM schema_migrations WHERE version=39')).rowCount) {
        await client.query(`CREATE TABLE IF NOT EXISTS platform_affiliate_accounts (
          store_id INTEGER PRIMARY KEY REFERENCES stores(id) ON DELETE CASCADE,
          iban VARCHAR(26), payout_cycle VARCHAR(12) NOT NULL DEFAULT 'MONTHLY',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT payout_cycle_valid CHECK(payout_cycle IN ('WEEKLY','BIWEEKLY','MONTHLY')))`);
        await client.query(`CREATE TABLE IF NOT EXISTS platform_affiliate_referrals (
          referred_store_id INTEGER PRIMARY KEY REFERENCES stores(id) ON DELETE CASCADE,
          referrer_store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT no_self_referral CHECK(referred_store_id<>referrer_store_id))`);
        await client.query(`CREATE TABLE IF NOT EXISTS platform_affiliate_earnings (
          id BIGSERIAL PRIMARY KEY, referrer_store_id INTEGER NOT NULL REFERENCES stores(id),
          referred_store_id INTEGER NOT NULL REFERENCES stores(id),
          purchase_request_id INTEGER NOT NULL UNIQUE REFERENCES subscription_purchase_requests(id),
          gross_toman BIGINT NOT NULL CHECK(gross_toman>0),
          commission_toman BIGINT NOT NULL CHECK(commission_toman>0),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
        await client.query(`CREATE TABLE IF NOT EXISTS platform_affiliate_payouts (
          id BIGSERIAL PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id),
          amount_toman BIGINT NOT NULL CHECK(amount_toman>0),
          iban VARCHAR(26) NOT NULL, cycle VARCHAR(12) NOT NULL,
          status VARCHAR(12) NOT NULL DEFAULT 'PENDING',
          requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), processed_at TIMESTAMPTZ,
          tracking_code TEXT, CONSTRAINT payout_status_valid CHECK(status IN ('PENDING','PAID','REJECTED')))`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(39)`);
      }
      // Migration 040: independent platform marketers, immutable per-payment split.
      if (!(await client.query('SELECT 1 FROM schema_migrations WHERE version=40')).rowCount) {
        await client.query(`CREATE TABLE IF NOT EXISTS platform_marketers (
          id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL, username VARCHAR(40) UNIQUE NOT NULL,
          password_hash TEXT NOT NULL, referral_code VARCHAR(32) UNIQUE NOT NULL,
          discount_percent INTEGER NOT NULL DEFAULT 0 CHECK(discount_percent BETWEEN 0 AND 50),
          code_expires_at TIMESTAMPTZ, iban VARCHAR(26), enabled BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
        await client.query(`CREATE TABLE IF NOT EXISTS platform_marketer_sessions (
          id BIGSERIAL PRIMARY KEY, affiliate_id BIGINT NOT NULL REFERENCES platform_marketers(id) ON DELETE CASCADE,
          token_hash CHAR(64) UNIQUE NOT NULL, expires_at TIMESTAMPTZ NOT NULL)`);
        await client.query(`CREATE TABLE IF NOT EXISTS platform_marketer_referrals (
          referred_store_id INTEGER PRIMARY KEY REFERENCES stores(id) ON DELETE CASCADE,
          marketer_id BIGINT NOT NULL REFERENCES platform_marketers(id),
          discount_percent INTEGER NOT NULL CHECK(discount_percent BETWEEN 0 AND 50),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
        await client.query(`ALTER TABLE subscription_purchase_requests ADD COLUMN IF NOT EXISTS base_price_toman BIGINT`);
        await client.query(`ALTER TABLE subscription_purchase_requests ADD COLUMN IF NOT EXISTS discount_toman BIGINT NOT NULL DEFAULT 0`);
        await client.query(`ALTER TABLE subscription_purchase_requests ADD COLUMN IF NOT EXISTS marketer_id BIGINT REFERENCES platform_marketers(id)`);
        await client.query(`ALTER TABLE subscription_purchase_requests ADD COLUMN IF NOT EXISTS marketer_commission_toman BIGINT NOT NULL DEFAULT 0`);
        await client.query(`CREATE TABLE IF NOT EXISTS platform_marketer_earnings (
          id BIGSERIAL PRIMARY KEY, marketer_id BIGINT NOT NULL REFERENCES platform_marketers(id),
          referred_store_id INTEGER NOT NULL REFERENCES stores(id),
          purchase_request_id BIGINT NOT NULL UNIQUE REFERENCES subscription_purchase_requests(id),
          commission_toman BIGINT NOT NULL CHECK(commission_toman>=0),
          discount_toman BIGINT NOT NULL CHECK(discount_toman>=0),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
        await client.query(`CREATE TABLE IF NOT EXISTS platform_marketer_payouts (
          id BIGSERIAL PRIMARY KEY, marketer_id BIGINT NOT NULL REFERENCES platform_marketers(id),
          amount_toman BIGINT NOT NULL CHECK(amount_toman>0), iban VARCHAR(26) NOT NULL,
          status VARCHAR(12) NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','PAID','REJECTED')),
          requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), processed_at TIMESTAMPTZ,
          tracking_code TEXT)`);
        await client.query('INSERT INTO schema_migrations(version) VALUES(40)');
      }
      // Migration 041: independent, immutable affiliate campaign codes.
      if (!(await client.query('SELECT 1 FROM schema_migrations WHERE version=41')).rowCount) {
        await client.query(`CREATE TABLE IF NOT EXISTS platform_marketer_codes (
          id BIGSERIAL PRIMARY KEY, marketer_id BIGINT NOT NULL REFERENCES platform_marketers(id) ON DELETE CASCADE,
          code VARCHAR(32) NOT NULL UNIQUE,
          label VARCHAR(80) NOT NULL,
          discount_percent INTEGER NOT NULL CHECK(discount_percent BETWEEN 0 AND 50),
          expires_at TIMESTAMPTZ,
          enabled BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
        await client.query(`ALTER TABLE platform_marketer_referrals ADD COLUMN IF NOT EXISTS campaign_code_id BIGINT REFERENCES platform_marketer_codes(id)`);
        await client.query('INSERT INTO schema_migrations(version) VALUES(41)');
      }
      // Migration 042: optional payout card number (IBAN remains required for settlement).
      if (!(await client.query('SELECT 1 FROM schema_migrations WHERE version=42')).rowCount) {
        await client.query(`ALTER TABLE platform_affiliate_accounts ADD COLUMN IF NOT EXISTS card_number VARCHAR(16)`);
        await client.query('INSERT INTO schema_migrations(version) VALUES(42)');
      }
      // Migration 043: seller-owned subscription referral campaigns.
      if (!(await client.query('SELECT 1 FROM schema_migrations WHERE version=43')).rowCount) {
        await client.query(`CREATE TABLE IF NOT EXISTS platform_seller_codes (
          id BIGSERIAL PRIMARY KEY, store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
          code VARCHAR(32) NOT NULL UNIQUE, label VARCHAR(80) NOT NULL,
          discount_percent INTEGER NOT NULL CHECK(discount_percent BETWEEN 0 AND 50),
          expires_at TIMESTAMPTZ, enabled BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
        await client.query(`ALTER TABLE platform_affiliate_referrals ADD COLUMN IF NOT EXISTS campaign_code_id BIGINT REFERENCES platform_seller_codes(id)`);
        await client.query(`ALTER TABLE platform_affiliate_referrals ADD COLUMN IF NOT EXISTS discount_percent INTEGER NOT NULL DEFAULT 0 CHECK(discount_percent BETWEEN 0 AND 50)`);
        await client.query(`ALTER TABLE subscription_purchase_requests ADD COLUMN IF NOT EXISTS seller_referrer_store_id INTEGER REFERENCES stores(id)`);
        await client.query(`ALTER TABLE subscription_purchase_requests ADD COLUMN IF NOT EXISTS seller_commission_toman BIGINT NOT NULL DEFAULT 0`);
        await client.query('INSERT INTO schema_migrations(version) VALUES(43)');
      }
      if (!(await client.query('SELECT 1 FROM schema_migrations WHERE version=44')).rowCount) {
        await client.query(`ALTER TABLE platform_seller_codes ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ`);
        await client.query('INSERT INTO schema_migrations(version) VALUES(44)');
      }
      // Customer notes are private to each store and never exposed to storefront APIs.
      if (!(await client.query('SELECT 1 FROM schema_migrations WHERE version=45')).rowCount) {
        await client.query(`CREATE TABLE IF NOT EXISTS seller_customer_notes (
          store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          note TEXT NOT NULL DEFAULT '',
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY(store_id,user_id),
          CONSTRAINT seller_customer_notes_length CHECK (char_length(note)<=4000)
        )`);
        await client.query('INSERT INTO schema_migrations(version) VALUES(45)');
      }
      if (!(await client.query('SELECT 1 FROM schema_migrations WHERE version=46')).rowCount) {
        await client.query(`CREATE TABLE customer_login_codes (
          phone TEXT PRIMARY KEY, digest TEXT NOT NULL, challenge TEXT NOT NULL,
          requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), expires_at TIMESTAMPTZ NOT NULL,
          attempts INT NOT NULL DEFAULT 0, consumed_at TIMESTAMPTZ
        );
        CREATE TABLE customer_login_requests (
          source TEXT NOT NULL, phone TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX customer_login_requests_source_time ON customer_login_requests(source,created_at);
        CREATE INDEX customer_login_requests_phone_time ON customer_login_requests(phone,created_at);
        CREATE INDEX customer_login_requests_time ON customer_login_requests(created_at);
        CREATE TABLE customer_login_accounts (
          user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          phone TEXT NOT NULL UNIQUE, birthdate JSONB
        );
        CREATE TABLE customer_favorite_products (
          user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          product_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
          PRIMARY KEY(user_id,product_id)
        )`);
        await client.query('INSERT INTO schema_migrations(version) VALUES(46)');
      }
      if (!(await client.query('SELECT 1 FROM schema_migrations WHERE version=47')).rowCount) {
        await client.query(`CREATE TABLE web_checkout_requests (
          request_hash TEXT PRIMARY KEY,
          order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          guest_session BOOLEAN NOT NULL DEFAULT FALSE
        )`);
        await client.query('INSERT INTO schema_migrations(version) VALUES(47)');
      }
      if (!(await client.query('SELECT 1 FROM schema_migrations WHERE version=48')).rowCount) {
        await client.query('CREATE INDEX IF NOT EXISTS idx_orders_store_recipient_mobile ON orders(store_id,recipient_mobile)');
        await client.query('INSERT INTO schema_migrations(version) VALUES(48)');
      }
      if (!(await client.query('SELECT 1 FROM schema_migrations WHERE version=49')).rowCount) {
        await client.query(`CREATE TABLE IF NOT EXISTS bot_conversation_state (
          session_key TEXT PRIMARY KEY, state JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '30 days'
        )`);
        await client.query('CREATE INDEX IF NOT EXISTS idx_bot_conversation_state_expiry ON bot_conversation_state(expires_at)');
        await client.query("CREATE INDEX IF NOT EXISTS idx_products_public_catalog_created ON products(created_at DESC,id DESC) WHERE status='PUBLISHED' AND is_active=true");
        await client.query("CREATE INDEX IF NOT EXISTS idx_products_store_catalog_created ON products(store_id,created_at DESC,id DESC) WHERE status='PUBLISHED' AND is_active=true");
        await client.query('CREATE INDEX IF NOT EXISTS idx_product_variants_product_active ON product_variants(product_id,is_active)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_product_images_product_sort ON product_images(product_id,sort_order,id)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_product_reviews_visible_product ON product_reviews(product_id,created_at DESC) WHERE is_visible=true');
        await client.query('CREATE INDEX IF NOT EXISTS idx_order_items_product_order ON order_items(product_id,order_id)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_web_product_uploads_created ON web_product_uploads(created_at)');
        await client.query('CREATE INDEX IF NOT EXISTS idx_product_images_storage_path ON product_images(storage_path) WHERE storage_path IS NOT NULL');
        await client.query('INSERT INTO schema_migrations(version) VALUES(49)');
      }
      if (!(await client.query('SELECT 1 FROM schema_migrations WHERE version=50')).rowCount) {
        await client.query(`CREATE TABLE IF NOT EXISTS customer_web_sessions (
          id BIGSERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token_hash TEXT NOT NULL UNIQUE, expires_at TIMESTAMP NOT NULL, revoked_at TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
        await client.query(`CREATE INDEX IF NOT EXISTS idx_customer_web_sessions_user ON customer_web_sessions(user_id,expires_at DESC)`);
        await client.query('INSERT INTO schema_migrations(version) VALUES(50)');
      }
      if (!(await client.query('SELECT 1 FROM schema_migrations WHERE version=51')).rowCount) {
        await client.query(`CREATE TABLE IF NOT EXISTS customer_login_codes (
          phone TEXT PRIMARY KEY, digest TEXT NOT NULL, challenge TEXT NOT NULL,
          requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), expires_at TIMESTAMPTZ NOT NULL,
          attempts INT NOT NULL DEFAULT 0, consumed_at TIMESTAMPTZ
        );
        CREATE TABLE IF NOT EXISTS customer_login_requests (
          source TEXT NOT NULL, phone TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS customer_login_requests_source_time ON customer_login_requests(source,created_at);
        CREATE INDEX IF NOT EXISTS customer_login_requests_phone_time ON customer_login_requests(phone,created_at);
        CREATE INDEX IF NOT EXISTS customer_login_requests_time ON customer_login_requests(created_at);
        CREATE TABLE IF NOT EXISTS customer_login_accounts (
          user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          phone TEXT NOT NULL UNIQUE, birthdate JSONB
        );
        CREATE TABLE IF NOT EXISTS customer_favorite_products (
          user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          product_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
          PRIMARY KEY(user_id,product_id)
        )`);
        await client.query('INSERT INTO schema_migrations(version) VALUES(51)');
      }
      await client.query('COMMIT');
    } catch (err: any) {
      await client.query('ROLLBACK');
      console.error('Database migration error:', err.message);
      throw err;
      // Migration 036: SMS credit purchase receipt payload
      const res36 = await client.query('SELECT version FROM schema_migrations WHERE version = 36');
      if (res36.rows.length === 0) {
        console.log('Applying Migration 036: SMS purchase receipts...');
        await client.query(`ALTER TABLE sms_credit_purchases ADD COLUMN IF NOT EXISTS receipt_data BYTEA NULL`);
        await client.query(`ALTER TABLE sms_credit_purchases ADD COLUMN IF NOT EXISTS receipt_mime VARCHAR(64) NULL`);
        await client.query(`INSERT INTO schema_migrations(version) VALUES(36)`);
        console.log('Migration 036 applied successfully.');
      }

    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('❌ CRITICAL: Failed to connect to PostgreSQL database via DATABASE_URL.');
    console.error('Error details:', err.message);
    // No fallback database or PGlite as requested.
    throw err;
  }
}
