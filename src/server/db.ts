import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = process.env.VERCEL
  ? path.join('/tmp', 'fexo', 'data')
  : path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'fexo.db');

declare global {
  var _fexoDb: DatabaseSync | undefined;
}

export function getDb(): DatabaseSync {
  if (!global._fexoDb) {
    const db = new DatabaseSync(DB_PATH);
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec('PRAGMA journal_mode = WAL;');
    initializeSchema(db);
    global._fexoDb = db;
  }
  return global._fexoDb;
}

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

function initializeSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
      full_name TEXT NOT NULL,
      phone TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customer_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      gender TEXT DEFAULT '',
      dob TEXT DEFAULT '',
      preferred_size TEXT DEFAULT 'M',
      loyalty_tier TEXT NOT NULL DEFAULT 'Silver',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS addresses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      mobile TEXT NOT NULL,
      email TEXT NOT NULL,
      line1 TEXT NOT NULL,
      line2 TEXT DEFAULT '',
      city TEXT NOT NULL,
      state TEXT NOT NULL,
      pincode TEXT NOT NULL,
      label TEXT NOT NULL DEFAULT 'Home',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT '',
      image_url TEXT DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_nav INTEGER NOT NULL DEFAULT 1,
      seo_title TEXT DEFAULT '',
      seo_description TEXT DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS subcategories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      UNIQUE(category_id, slug)
    );

    CREATE TABLE IF NOT EXISTS brands (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      logo_svg TEXT DEFAULT '',
      logo_url TEXT DEFAULT '',
      banner_url TEXT DEFAULT '',
      description TEXT DEFAULT '',
      tagline TEXT DEFAULT '',
      featured INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS collections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      collection_type TEXT NOT NULL DEFAULT 'featured' CHECK (collection_type IN ('seasonal', 'featured', 'promotional')),
      description TEXT DEFAULT '',
      banner_image TEXT DEFAULT '',
      cta_label TEXT DEFAULT 'Explore Collection',
      target_url TEXT DEFAULT '',
      seo_title TEXT DEFAULT '',
      seo_description TEXT DEFAULT '',
      visible_from TEXT DEFAULT '',
      visible_until TEXT DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sku_prefix TEXT NOT NULL UNIQUE,
      barcode TEXT DEFAULT '',
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      short_description TEXT DEFAULT '',
      description TEXT NOT NULL,
      product_type TEXT NOT NULL DEFAULT 'Apparel',
      category_id INTEGER NOT NULL REFERENCES categories(id),
      subcategory_id INTEGER REFERENCES subcategories(id),
      brand_id INTEGER NOT NULL REFERENCES brands(id),
      collection_id INTEGER REFERENCES collections(id) ON DELETE SET NULL,
      base_price INTEGER NOT NULL,
      selling_price INTEGER NOT NULL,
      discount_pct INTEGER NOT NULL DEFAULT 0,
      cost_price INTEGER NOT NULL DEFAULT 0,
      tax_category TEXT NOT NULL DEFAULT 'Apparel GST 5%',
      currency TEXT NOT NULL DEFAULT 'INR',
      fabric TEXT NOT NULL DEFAULT 'Cotton',
      pattern TEXT NOT NULL DEFAULT 'Solid',
      fit TEXT NOT NULL DEFAULT 'Regular Fit',
      sleeve TEXT NOT NULL DEFAULT '',
      material TEXT NOT NULL DEFAULT '',
      movement TEXT NOT NULL DEFAULT '',
      strap_material TEXT NOT NULL DEFAULT '',
      dial_colour TEXT NOT NULL DEFAULT '',
      fragrance_type TEXT NOT NULL DEFAULT '',
      volume_spec TEXT NOT NULL DEFAULT '',
      occasion TEXT NOT NULL DEFAULT 'Casual wear',
      wash_care TEXT NOT NULL DEFAULT 'Machine wash cold, gentle cycle',
      tags TEXT DEFAULT '',
      is_trending INTEGER NOT NULL DEFAULT 0,
      is_new_arrival INTEGER NOT NULL DEFAULT 0,
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_best_seller INTEGER NOT NULL DEFAULT 0,
      is_recommended INTEGER NOT NULL DEFAULT 0,
      related_product_ids TEXT DEFAULT '[]',
      video_url TEXT DEFAULT '',
      seo_title TEXT DEFAULT '',
      seo_description TEXT DEFAULT '',
      low_stock_threshold INTEGER NOT NULL DEFAULT 5,
      status TEXT NOT NULL DEFAULT 'published',
      rating_avg REAL NOT NULL DEFAULT 4.5,
      rating_count INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS collection_products (
      collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      sort_order INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (collection_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS product_sizes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      label TEXT NOT NULL UNIQUE,
      category_type TEXT NOT NULL DEFAULT 'apparel',
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS product_colours (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      hex_code TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS product_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      colour_id INTEGER REFERENCES product_colours(id) ON DELETE SET NULL,
      url TEXT DEFAULT '',
      svg_type TEXT NOT NULL DEFAULT 'tee',
      angle_label TEXT NOT NULL DEFAULT 'Front',
      alt_text TEXT DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS product_variants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      sku TEXT NOT NULL UNIQUE,
      size_id INTEGER NOT NULL REFERENCES product_sizes(id),
      colour_id INTEGER NOT NULL REFERENCES product_colours(id),
      price_override INTEGER,
      fabric TEXT DEFAULT '',
      fit TEXT DEFAULT '',
      pattern TEXT DEFAULT '',
      variant_image_url TEXT DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      UNIQUE(product_id, size_id, colour_id)
    );

    CREATE TABLE IF NOT EXISTS inventory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      variant_id INTEGER NOT NULL UNIQUE REFERENCES product_variants(id) ON DELETE CASCADE,
      stock_on_hand INTEGER NOT NULL DEFAULT 0,
      reserved_stock INTEGER NOT NULL DEFAULT 0,
      low_stock_threshold INTEGER NOT NULL DEFAULT 5,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS inventory_adjustments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      variant_id INTEGER NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
      delta INTEGER NOT NULL,
      reason TEXT NOT NULL,
      adjusted_by TEXT NOT NULL DEFAULT 'admin',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS carts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      session_token TEXT UNIQUE,
      coupon_code TEXT DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cart_id INTEGER NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
      variant_id INTEGER NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
      quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
      added_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(cart_id, variant_id)
    );

    CREATE TABLE IF NOT EXISTS wishlists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      session_token TEXT UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS wishlist_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      wishlist_id INTEGER NOT NULL REFERENCES wishlists(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      variant_id INTEGER REFERENCES product_variants(id) ON DELETE SET NULL,
      added_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(wishlist_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      guest_email TEXT DEFAULT '',
      address_snapshot_json TEXT NOT NULL,
      subtotal INTEGER NOT NULL,
      discount_total INTEGER NOT NULL DEFAULT 0,
      coupon_code TEXT DEFAULT '',
      coupon_discount INTEGER NOT NULL DEFAULT 0,
      delivery_fee INTEGER NOT NULL DEFAULT 0,
      tax_amount INTEGER NOT NULL DEFAULT 0,
      total_amount INTEGER NOT NULL,
      payment_method TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'paid',
      order_status TEXT NOT NULL DEFAULT 'confirmed' CHECK (order_status IN ('pending', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled', 'return_requested', 'returned')),
      tracking_code TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id),
      variant_id INTEGER NOT NULL REFERENCES product_variants(id),
      sku TEXT NOT NULL,
      product_name TEXT NOT NULL,
      brand_name TEXT NOT NULL,
      size_label TEXT NOT NULL,
      colour_name TEXT NOT NULL,
      unit_price INTEGER NOT NULL,
      mrp_price INTEGER NOT NULL,
      quantity INTEGER NOT NULL,
      line_total INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      gateway TEXT NOT NULL DEFAULT 'razorpay',
      transaction_ref TEXT NOT NULL,
      method TEXT NOT NULL,
      amount INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      status TEXT NOT NULL DEFAULT 'captured',
      last4_masked TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS coupons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      discount_type TEXT NOT NULL CHECK (discount_type IN ('percent', 'flat')),
      discount_value INTEGER NOT NULL,
      min_order_amount INTEGER NOT NULL DEFAULT 0,
      max_discount INTEGER NOT NULL DEFAULT 0,
      scope_type TEXT NOT NULL DEFAULT 'all',
      scope_ids_json TEXT NOT NULL DEFAULT '[]',
      usage_limit INTEGER NOT NULL DEFAULT 0,
      used_count INTEGER NOT NULL DEFAULT 0,
      starts_at TEXT DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      expires_at TEXT DEFAULT '2027-12-31'
    );

    CREATE TABLE IF NOT EXISTS product_reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewer_name TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      title TEXT NOT NULL,
      comment TEXT NOT NULL,
      verified_purchase INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'published',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS returns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reason TEXT NOT NULL,
      request_type TEXT NOT NULL DEFAULT 'return' CHECK (request_type IN ('return', 'exchange')),
      status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'approved', 'picked_up', 'completed', 'rejected')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS refunds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      return_id INTEGER REFERENCES returns(id) ON DELETE SET NULL,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      amount INTEGER NOT NULL,
      method TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processed')),
      reference_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS banners (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      cta_label TEXT NOT NULL,
      cta_href TEXT NOT NULL,
      image_url TEXT NOT NULL,
      mobile_image_url TEXT DEFAULT '',
      text_align TEXT DEFAULT 'left',
      overlay_opacity INTEGER NOT NULL DEFAULT 55,
      banner_height TEXT DEFAULT '620px',
      slot_type TEXT NOT NULL CHECK (slot_type IN ('announcement', 'hero', 'collection', 'promotional')),
      sort_order INTEGER NOT NULL DEFAULT 0,
      starts_at TEXT DEFAULT '',
      ends_at TEXT DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'order',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- CMS, RBAC & ENTERPRISE STOREFRONT TABLES

    CREATE TABLE IF NOT EXISTS admin_roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT '',
      is_system INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_permissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role_id INTEGER NOT NULL REFERENCES admin_roles(id) ON DELETE CASCADE,
      module_key TEXT NOT NULL,
      can_view INTEGER NOT NULL DEFAULT 0,
      can_create INTEGER NOT NULL DEFAULT 0,
      can_edit INTEGER NOT NULL DEFAULT 0,
      can_delete INTEGER NOT NULL DEFAULT 0,
      can_publish INTEGER NOT NULL DEFAULT 0,
      UNIQUE(role_id, module_key)
    );

    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role_id INTEGER NOT NULL REFERENCES admin_roles(id),
      active INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS homepage_sections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      section_key TEXT NOT NULL,
      section_type TEXT NOT NULL,
      title TEXT NOT NULL,
      config_json TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      visible INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published')),
      scheduled_at TEXT DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS website_settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      setting_group TEXT NOT NULL,
      setting_key TEXT NOT NULL UNIQUE,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS theme_settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      state TEXT NOT NULL UNIQUE CHECK (state IN ('draft', 'published')),
      brand_name TEXT NOT NULL DEFAULT 'FEXO',
      logo_url TEXT NOT NULL DEFAULT '/assets/fexo-logo-dark.png',
      logo_dark_url TEXT NOT NULL DEFAULT '/assets/fexo-logo-white.png',
      favicon_url TEXT NOT NULL DEFAULT '/favicon.png',
      tagline TEXT NOT NULL DEFAULT 'FEXO – Redefining Modern Men''s Style.',
      description TEXT NOT NULL DEFAULT 'Contemporary men''s fashion, refined essentials, footwear, watches, grooming, and lifestyle collections.',
      colours_json TEXT NOT NULL,
      typography_json TEXT NOT NULL,
      layout_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS navigation_menus (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      menu_key TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT 'header',
      config_json TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS navigation_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      menu_id INTEGER NOT NULL REFERENCES navigation_menus(id) ON DELETE CASCADE,
      parent_id INTEGER REFERENCES navigation_items(id) ON DELETE CASCADE,
      column_title TEXT DEFAULT '',
      label TEXT NOT NULL,
      href TEXT NOT NULL,
      promo_title TEXT DEFAULT '',
      promo_caption TEXT DEFAULT '',
      promo_image TEXT DEFAULT '',
      promo_href TEXT DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS footer_settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      state TEXT NOT NULL UNIQUE CHECK (state IN ('draft', 'published')),
      logo_url TEXT NOT NULL DEFAULT '/assets/fexo-logo-white.png',
      logo_width INTEGER NOT NULL DEFAULT 132,
      brand_tagline TEXT NOT NULL DEFAULT 'FEXO – Redefining Modern Men''s Style.',
      brand_description TEXT NOT NULL DEFAULT 'Contemporary men''s fashion, refined essentials, footwear, watches, grooming, and lifestyle collections.',
      contact_email TEXT NOT NULL DEFAULT 'concierge@fexo.com',
      contact_phone TEXT NOT NULL DEFAULT '+91 22 4890 1122',
      bg_color TEXT NOT NULL DEFAULT '#111111',
      text_color TEXT NOT NULL DEFAULT '#FFFFFF',
      accent_color TEXT NOT NULL DEFAULT '#C9BBA8',
      font_family TEXT NOT NULL DEFAULT 'Plus Jakarta Sans',
      newsletter_enabled INTEGER NOT NULL DEFAULT 1,
      newsletter_heading TEXT NOT NULL DEFAULT 'Receive Seasonal Lookbooks',
      newsletter_description TEXT NOT NULL DEFAULT 'Early access to new capsule drops, private previews, and member offers.',
      newsletter_placeholder TEXT NOT NULL DEFAULT 'Enter your email address',
      newsletter_button_text TEXT NOT NULL DEFAULT 'Subscribe',
      copyright_text TEXT NOT NULL DEFAULT 'FEXO. All rights reserved.',
      copyright_year TEXT NOT NULL DEFAULT '2026',
      show_payment_icons INTEGER NOT NULL DEFAULT 1,
      payment_methods_json TEXT NOT NULL DEFAULT '["UPI","Visa","Mastercard","RuPay","Net Banking","COD"]',
      show_country_selector INTEGER NOT NULL DEFAULT 1,
      show_currency_selector INTEGER NOT NULL DEFAULT 1,
      default_country TEXT NOT NULL DEFAULT 'India',
      default_currency TEXT NOT NULL DEFAULT 'INR (₹)',
      social_links_json TEXT NOT NULL DEFAULT '[]',
      bottom_links_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS footer_columns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS footer_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      column_id INTEGER NOT NULL REFERENCES footer_columns(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      href TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS website_pages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      hero_subtitle TEXT DEFAULT '',
      hero_image TEXT DEFAULT '',
      content_html TEXT NOT NULL DEFAULT '',
      cta_label TEXT DEFAULT '',
      cta_href TEXT DEFAULT '',
      seo_title TEXT DEFAULT '',
      seo_description TEXT DEFAULT '',
      og_image TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published')),
      scheduled_at TEXT DEFAULT '',
      is_system INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS media_library (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL,
      title TEXT NOT NULL,
      url TEXT NOT NULL UNIQUE,
      mobile_url TEXT DEFAULT '',
      media_type TEXT NOT NULL DEFAULT 'image' CHECK (media_type IN ('image', 'video')),
      mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
      file_size INTEGER NOT NULL DEFAULT 0,
      folder TEXT NOT NULL DEFAULT 'General',
      alt_text TEXT DEFAULT '',
      width INTEGER NOT NULL DEFAULT 0,
      height INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS email_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      template_key TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      subject TEXT NOT NULL,
      heading TEXT NOT NULL,
      body_html TEXT NOT NULL,
      logo_url TEXT NOT NULL DEFAULT '/assets/fexo-logo-dark.png',
      accent_color TEXT NOT NULL DEFAULT '#111111',
      bg_color TEXT NOT NULL DEFAULT '#F5F2EC',
      footer_note TEXT NOT NULL DEFAULT 'FEXO – Redefining Modern Men''s Style. Concierge: concierge@fexo.com',
      active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS seo_settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      state TEXT NOT NULL UNIQUE CHECK (state IN ('draft', 'published')),
      site_title TEXT NOT NULL DEFAULT 'FEXO – Men''s Fashion & Lifestyle',
      site_description TEXT NOT NULL DEFAULT 'FEXO – Redefining Modern Men''s Style. Discover contemporary menswear, footwear, watches, accessories, grooming, and performance essentials.',
      favicon_url TEXT NOT NULL DEFAULT '/favicon.png',
      default_og_image TEXT NOT NULL DEFAULT '/src/assets/images/hero_menswear_formal_1796562232143.jpg',
      canonical_url TEXT NOT NULL DEFAULT 'https://fexo.com',
      robots_txt TEXT NOT NULL DEFAULT 'User-agent: *\nAllow: /\nDisallow: /admin',
      structured_data_json TEXT NOT NULL DEFAULT '{}',
      redirects_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_email TEXT NOT NULL,
      actor_role TEXT NOT NULL DEFAULT 'Super Admin',
      action TEXT NOT NULL,
      module TEXT NOT NULL,
      entity_type TEXT DEFAULT '',
      entity_id TEXT DEFAULT '',
      summary TEXT NOT NULL,
      metadata_json TEXT DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS content_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      scope TEXT NOT NULL DEFAULT 'cms_bundle',
      version_number INTEGER NOT NULL DEFAULT 1,
      label TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'archived')),
      payload_json TEXT NOT NULL,
      created_by TEXT NOT NULL DEFAULT 'admin@fexo.com',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      published_at TEXT DEFAULT ''
    );

    CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
    CREATE INDEX IF NOT EXISTS idx_products_brand ON products(brand_id);
    CREATE INDEX IF NOT EXISTS idx_products_slug ON products(slug);
    CREATE INDEX IF NOT EXISTS idx_variants_product ON product_variants(product_id);
    CREATE INDEX IF NOT EXISTS idx_variants_sku ON product_variants(sku);
    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
    CREATE INDEX IF NOT EXISTS idx_orders_number ON orders(order_number);
    CREATE INDEX IF NOT EXISTS idx_reviews_product ON product_reviews(product_id);
    CREATE INDEX IF NOT EXISTS idx_pages_slug ON website_pages(slug);
    CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_logs(created_at DESC);

    -- CUSTOMER ENGAGEMENT, RETENTION & AUTOMATED NOTIFICATIONS TABLES

    CREATE TABLE IF NOT EXISTS notification_preferences (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      email_enabled INTEGER NOT NULL DEFAULT 1,
      push_enabled INTEGER NOT NULL DEFAULT 0,
      in_app_enabled INTEGER NOT NULL DEFAULT 1,
      sms_enabled INTEGER NOT NULL DEFAULT 0,
      whatsapp_enabled INTEGER NOT NULL DEFAULT 0,
      type_new_arrivals INTEGER NOT NULL DEFAULT 1,
      type_weekly_updates INTEGER NOT NULL DEFAULT 1,
      type_bag_reminders INTEGER NOT NULL DEFAULT 1,
      type_wishlist INTEGER NOT NULL DEFAULT 1,
      type_offers INTEGER NOT NULL DEFAULT 1,
      type_recommendations INTEGER NOT NULL DEFAULT 1,
      marketing_consent INTEGER NOT NULL DEFAULT 0,
      unsubscribed_all INTEGER NOT NULL DEFAULT 0,
      frequency TEXT NOT NULL DEFAULT 'weekly' CHECK (frequency IN ('weekly', 'biweekly', 'important_only')),
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      quiet_hours_start INTEGER NOT NULL DEFAULT 22,
      quiet_hours_end INTEGER NOT NULL DEFAULT 8,
      birthday TEXT NOT NULL DEFAULT '',
      sms_phone TEXT NOT NULL DEFAULT '',
      unsubscribe_token TEXT NOT NULL UNIQUE,
      consent_updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notification_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      channel TEXT NOT NULL DEFAULT 'web_push',
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'revoked')),
      last_used_at TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notification_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      template_key TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'New Arrivals',
      subject TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      body_html TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      cta_label TEXT NOT NULL DEFAULT 'Shop Now',
      cta_href TEXT NOT NULL DEFAULT '/shop',
      channels_json TEXT NOT NULL DEFAULT '["email","in_app","web_push"]',
      active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notification_campaigns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      template_id INTEGER REFERENCES notification_templates(id) ON DELETE SET NULL,
      campaign_type TEXT NOT NULL DEFAULT 'promotional',
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      subject TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      cta_label TEXT NOT NULL DEFAULT 'Shop Now',
      cta_href TEXT NOT NULL DEFAULT '/shop',
      channels_json TEXT NOT NULL DEFAULT '["email","in_app","web_push"]',
      audience_config_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'publishing', 'sent', 'paused', 'cancelled')),
      scheduled_at TEXT DEFAULT '',
      sent_at TEXT DEFAULT '',
      created_by TEXT NOT NULL DEFAULT 'admin@fexo.com',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notification_delivery_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      delivery_uid TEXT NOT NULL UNIQUE,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      campaign_id INTEGER REFERENCES notification_campaigns(id) ON DELETE SET NULL,
      rule_key TEXT NOT NULL DEFAULT '',
      notification_event_id INTEGER,
      channel TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'FEXO Announcements',
      recipient_address TEXT NOT NULL DEFAULT '',
      subject_or_title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'delivered', 'bounced', 'failed', 'skipped', 'suppressed')),
      provider TEXT NOT NULL DEFAULT 'internal',
      provider_message_id TEXT NOT NULL DEFAULT '',
      error_message TEXT NOT NULL DEFAULT '',
      retry_count INTEGER NOT NULL DEFAULT 0,
      max_retries INTEGER NOT NULL DEFAULT 3,
      next_retry_at TEXT DEFAULT '',
      idempotency_key TEXT NOT NULL UNIQUE,
      cta_href TEXT NOT NULL DEFAULT '/shop',
      sent_at TEXT DEFAULT '',
      delivered_at TEXT DEFAULT '',
      clicked_at TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notification_campaign_recipients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_id INTEGER NOT NULL REFERENCES notification_campaigns(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      channel TEXT NOT NULL DEFAULT 'email',
      status TEXT NOT NULL DEFAULT 'queued',
      delivery_log_id INTEGER REFERENCES notification_delivery_logs(id) ON DELETE SET NULL,
      clicked_at TEXT DEFAULT '',
      converted_order_id INTEGER,
      attributed_revenue INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(campaign_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS notification_automation_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rule_key TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      frequency_hours INTEGER NOT NULL DEFAULT 168,
      delay_hours INTEGER NOT NULL DEFAULT 24,
      quiet_hours_start INTEGER NOT NULL DEFAULT 22,
      quiet_hours_end INTEGER NOT NULL DEFAULT 8,
      max_weekly_per_user INTEGER NOT NULL DEFAULT 3,
      config_json TEXT NOT NULL DEFAULT '{}',
      last_run_at TEXT DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customer_segments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      segment_key TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      rules_json TEXT NOT NULL DEFAULT '{}',
      is_system INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customer_interests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      category_slugs_json TEXT NOT NULL DEFAULT '[]',
      brand_slugs_json TEXT NOT NULL DEFAULT '[]',
      style_tags_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS abandoned_cart_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      cart_id INTEGER NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
      items_snapshot_json TEXT NOT NULL DEFAULT '[]',
      item_hash TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'reminded_24h', 'reminded_72h', 'recovered', 'cleared')),
      first_added_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_activity_at TEXT NOT NULL DEFAULT (datetime('now')),
      reminder_24h_sent_at TEXT DEFAULT '',
      reminder_72h_sent_at TEXT DEFAULT '',
      recovered_order_id INTEGER
    );

    CREATE TABLE IF NOT EXISTS notification_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type TEXT NOT NULL,
      entity_type TEXT NOT NULL DEFAULT 'product',
      entity_id INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL DEFAULT '{}',
      processed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_notif_user_created ON notifications(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_delivery_user_created ON notification_delivery_logs(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_delivery_status ON notification_delivery_logs(status, next_retry_at);
    CREATE INDEX IF NOT EXISTS idx_notif_events_proc ON notification_events(processed, created_at ASC);
  `);

  // Safe idempotent column upgrades for pre-existing DBs
  ensureColumn(db, 'users', 'status', `TEXT NOT NULL DEFAULT 'active'`);
  ensureColumn(db, 'categories', 'description', `TEXT DEFAULT ''`);
  ensureColumn(db, 'categories', 'seo_title', `TEXT DEFAULT ''`);
  ensureColumn(db, 'categories', 'seo_description', `TEXT DEFAULT ''`);
  ensureColumn(db, 'categories', 'active', `INTEGER NOT NULL DEFAULT 1`);
  ensureColumn(db, 'brands', 'logo_url', `TEXT DEFAULT ''`);
  ensureColumn(db, 'brands', 'banner_url', `TEXT DEFAULT ''`);
  ensureColumn(db, 'brands', 'description', `TEXT DEFAULT ''`);
  ensureColumn(db, 'brands', 'active', `INTEGER NOT NULL DEFAULT 1`);
  ensureColumn(db, 'products', 'barcode', `TEXT DEFAULT ''`);
  ensureColumn(db, 'products', 'product_type', `TEXT NOT NULL DEFAULT 'Apparel'`);
  ensureColumn(db, 'products', 'short_description', `TEXT DEFAULT ''`);
  ensureColumn(db, 'products', 'cost_price', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn(db, 'products', 'tax_category', `TEXT NOT NULL DEFAULT 'Apparel GST 5%'`);
  ensureColumn(db, 'products', 'currency', `TEXT NOT NULL DEFAULT 'INR'`);
  ensureColumn(db, 'products', 'tags', `TEXT DEFAULT ''`);
  ensureColumn(db, 'products', 'is_best_seller', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn(db, 'products', 'is_recommended', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn(db, 'products', 'related_product_ids', `TEXT DEFAULT '[]'`);
  ensureColumn(db, 'products', 'video_url', `TEXT DEFAULT ''`);
  ensureColumn(db, 'products', 'seo_title', `TEXT DEFAULT ''`);
  ensureColumn(db, 'products', 'seo_description', `TEXT DEFAULT ''`);
  ensureColumn(db, 'products', 'low_stock_threshold', `INTEGER NOT NULL DEFAULT 5`);
  ensureColumn(db, 'products', 'collection_id', `INTEGER`);
  ensureColumn(db, 'products', 'status', `TEXT NOT NULL DEFAULT 'published'`);
  ensureColumn(db, 'products', 'sleeve', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn(db, 'products', 'material', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn(db, 'products', 'movement', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn(db, 'products', 'strap_material', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn(db, 'products', 'dial_colour', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn(db, 'products', 'fragrance_type', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn(db, 'products', 'volume_spec', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn(db, 'product_images', 'alt_text', `TEXT DEFAULT ''`);
  ensureColumn(db, 'product_variants', 'fabric', `TEXT DEFAULT ''`);
  ensureColumn(db, 'product_variants', 'fit', `TEXT DEFAULT ''`);
  ensureColumn(db, 'product_variants', 'pattern', `TEXT DEFAULT ''`);
  ensureColumn(db, 'product_variants', 'variant_image_url', `TEXT DEFAULT ''`);
  ensureColumn(db, 'coupons', 'scope_type', `TEXT NOT NULL DEFAULT 'all'`);
  ensureColumn(db, 'coupons', 'scope_ids_json', `TEXT NOT NULL DEFAULT '[]'`);
  ensureColumn(db, 'coupons', 'usage_limit', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn(db, 'coupons', 'used_count', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn(db, 'coupons', 'starts_at', `TEXT DEFAULT ''`);
  ensureColumn(db, 'product_reviews', 'status', `TEXT NOT NULL DEFAULT 'published'`);
  ensureColumn(db, 'banners', 'mobile_image_url', `TEXT DEFAULT ''`);
  ensureColumn(db, 'banners', 'text_align', `TEXT DEFAULT 'left'`);
  ensureColumn(db, 'banners', 'overlay_opacity', `INTEGER NOT NULL DEFAULT 55`);
  ensureColumn(db, 'banners', 'banner_height', `TEXT DEFAULT '620px'`);
  ensureColumn(db, 'banners', 'starts_at', `TEXT DEFAULT ''`);
  ensureColumn(db, 'banners', 'ends_at', `TEXT DEFAULT ''`);
  ensureColumn(db, 'footer_settings', 'contact_email', `TEXT NOT NULL DEFAULT 'concierge@fexo.com'`);
  ensureColumn(db, 'footer_settings', 'contact_phone', `TEXT NOT NULL DEFAULT '+91 22 4890 1122'`);
  ensureColumn(db, 'notifications', 'category', `TEXT NOT NULL DEFAULT 'Order Updates'`);
  ensureColumn(db, 'notifications', 'product_image', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn(db, 'notifications', 'cta_label', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn(db, 'notifications', 'cta_href', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn(db, 'notifications', 'channel', `TEXT NOT NULL DEFAULT 'in_app'`);
  ensureColumn(db, 'notifications', 'campaign_id', `INTEGER`);
  ensureColumn(db, 'notifications', 'event_key', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn(db, 'notifications', 'metadata_json', `TEXT NOT NULL DEFAULT '{}'`);
}
