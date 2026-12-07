import crypto from 'node:crypto';
import fs from 'node:fs';
import type { SQLInputValue } from 'node:sqlite';
import express from 'express';
import { getDb } from './db.ts';
import {
  type AuthRequest,
  hasAdminPermission,
  hashPassword,
  requireAdmin,
  requirePermission,
  signToken,
  verifyPassword,
} from './auth.ts';
import { ADMIN_MODULE_KEYS, buildCurrentCmsBundle } from './cmsSeed.ts';
import {
  findMediaUsages,
  logActivity,
  resolveUploadPath,
  sanitizeHtml,
  sanitizeUploadFilename,
  sanitizeUrl,
} from './cmsUtils.ts';
import { recordProductNotificationEvent } from './engagementService.ts';

function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function isValidContactEmail(email: string): boolean {
  return !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isValidContactPhone(phone: string): boolean {
  if (!phone) return true;
  const digits = phone.replace(/\D/g, '');
  return /^[+\d][\d\s().-]{4,24}$/.test(phone) && digits.length >= 5;
}

function syncGeneralConfigContact(contactEmail: string, contactPhone: string) {
  const db = getDb();
  const row = db.prepare(`SELECT value_json FROM website_settings WHERE setting_key = 'general_config'`).get() as
    | { value_json: string }
    | undefined;
  const current = parseJsonSafe<Record<string, unknown>>(row?.value_json, {
    storeName: 'FEXO',
    supportEmail: 'concierge@fexo.com',
    supportPhone: '+91 22 4890 1122',
    supportHours: 'Monday to Saturday, 10:00 AM – 7:00 PM IST',
    currencyCode: 'INR',
    currencySymbol: '₹',
    orderPrefix: 'FX-2026-',
    maintenanceMode: false,
  });
  const next = {
    ...current,
    supportEmail: contactEmail,
    supportPhone: contactPhone,
  };
  db.prepare(
    `INSERT INTO website_settings (setting_group, setting_key, value_json, updated_at)
     VALUES ('general', 'general_config', ?, datetime('now'))
     ON CONFLICT(setting_key) DO UPDATE SET value_json = excluded.value_json, updated_at = datetime('now')`
  ).run(JSON.stringify(next));
}

export function getStorefrontCmsPayload(mode: 'published' | 'draft' = 'published') {
  const db = getDb();
  const nowIso = new Date().toISOString();

  const themeRow =
    (db.prepare(`SELECT * FROM theme_settings WHERE state = ?`).get(mode) as Record<string, unknown> | undefined) ||
    (db.prepare(`SELECT * FROM theme_settings WHERE state = 'published'`).get() as Record<string, unknown> | undefined);

  const headerKey = mode === 'draft' ? 'header_config_draft' : 'header_config_published';
  const headerRow = db.prepare(`SELECT value_json FROM website_settings WHERE setting_key = ?`).get(headerKey) as
    | { value_json: string }
    | undefined;

  const settingsRows = db
    .prepare(`SELECT setting_key, value_json FROM website_settings WHERE setting_group IN ('shipping', 'payment', 'tax', 'general')`)
    .all() as Array<{ setting_key: string; value_json: string }>;
  const settings: Record<string, unknown> = {};
  for (const r of settingsRows) {
    settings[r.setting_key] = parseJsonSafe(r.value_json, {});
  }

  const navMenus = db.prepare(`SELECT * FROM navigation_menus ORDER BY id ASC`).all() as Array<{
    id: number;
    menu_key: string;
    name: string;
    location: string;
    config_json: string;
  }>;
  const navItems = db
    .prepare(`SELECT * FROM navigation_items WHERE enabled = 1 ORDER BY sort_order ASC, id ASC`)
    .all() as Array<Record<string, unknown>>;

  const footerRow =
    (db.prepare(`SELECT * FROM footer_settings WHERE state = ?`).get(mode) as Record<string, unknown> | undefined) ||
    (db.prepare(`SELECT * FROM footer_settings WHERE state = 'published'`).get() as Record<string, unknown> | undefined);
  const footerColumns = db
    .prepare(`SELECT * FROM footer_columns WHERE enabled = 1 ORDER BY sort_order ASC, id ASC`)
    .all() as Array<{ id: number; title: string; sort_order: number; enabled: number }>;
  const footerLinks = db
    .prepare(`SELECT * FROM footer_links WHERE enabled = 1 ORDER BY sort_order ASC, id ASC`)
    .all() as Array<{ id: number; column_id: number; label: string; href: string; sort_order: number; enabled: number }>;

  const rawSections = db
    .prepare(`SELECT * FROM homepage_sections WHERE status = ? ORDER BY sort_order ASC, id ASC`)
    .all(mode) as Array<Record<string, unknown>>;

  const homepageSections = rawSections
    .filter((sec) => {
      if (Number(sec.visible) !== 1) return false;
      const sched = String(sec.scheduled_at || '').trim();
      if (mode === 'published' && sched && sched > nowIso) return false;
      return true;
    })
    .map((sec) => ({
      ...sec,
      config: parseJsonSafe<Record<string, unknown>>(sec.config_json, {}),
    }));

  const seoRow =
    (db.prepare(`SELECT * FROM seo_settings WHERE state = ?`).get(mode) as Record<string, unknown> | undefined) ||
    (db.prepare(`SELECT * FROM seo_settings WHERE state = 'published'`).get() as Record<string, unknown> | undefined);

  const collections = db
    .prepare(`SELECT * FROM collections WHERE active = 1 ORDER BY sort_order ASC, id ASC`)
    .all() as Array<Record<string, unknown>>;

  const pagesSummary = db
    .prepare(`SELECT id, title, slug, status FROM website_pages WHERE status = 'published' ORDER BY id ASC`)
    .all();

  return {
    mode,
    theme: themeRow
      ? {
          brandName: String(themeRow.brand_name || 'FEXO'),
          logoUrl: String(themeRow.logo_url || '/assets/fexo-logo-dark.png'),
          logoDarkUrl: String(themeRow.logo_dark_url || '/assets/fexo-logo-white.png'),
          faviconUrl: String(themeRow.favicon_url || '/favicon.png'),
          tagline: String(themeRow.tagline || "FEXO – Redefining Modern Men's Style."),
          description: String(themeRow.description || ''),
          colours: parseJsonSafe<Record<string, string>>(themeRow.colours_json, {}),
          typography: parseJsonSafe<Record<string, string>>(themeRow.typography_json, {}),
          layout: parseJsonSafe<Record<string, string>>(themeRow.layout_json, {}),
        }
      : null,
    headerConfig: parseJsonSafe<Record<string, unknown>>(headerRow?.value_json, {}),
    navigationMenus: navMenus.map((m) => ({
      ...m,
      config: parseJsonSafe(m.config_json, {}),
      items: navItems.filter((it) => Number(it.menu_id) === m.id),
    })),
    footer: footerRow
      ? {
          ...footerRow,
          paymentMethods: parseJsonSafe<string[]>(footerRow.payment_methods_json, []),
          socialLinks: parseJsonSafe<Array<{ platform: string; handle: string; url: string; enabled: boolean }>>(
            footerRow.social_links_json,
            []
          ),
          bottomLinks: parseJsonSafe<Array<{ label: string; href: string }>>(footerRow.bottom_links_json, []),
          columns: footerColumns.map((c) => ({
            ...c,
            links: footerLinks.filter((l) => l.column_id === c.id),
          })),
        }
      : null,
    homepageSections,
    seo: seoRow
      ? {
          ...seoRow,
          structuredData: parseJsonSafe(seoRow.structured_data_json, {}),
          redirects: parseJsonSafe(seoRow.redirects_json, []),
        }
      : null,
    collections,
    pagesSummary,
    settings,
  };
}

export function registerCmsPublicRoutes(router: express.Router) {
  router.get('/cms/preview', requireAdmin, (_req, res) => {
    res.json(getStorefrontCmsPayload('draft'));
  });

  router.get('/pages/:slug', (req: AuthRequest, res) => {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const isPreview = req.query.preview === 'draft' && req.user?.role === 'admin';
    const row = getDb()
      .prepare(`SELECT * FROM website_pages WHERE slug = ?`)
      .get(slug) as Record<string, unknown> | undefined;

    if (!row || (!isPreview && row.status !== 'published')) {
      res.status(404).json({ error: 'Page not found.' });
      return;
    }
    const sched = String(row.scheduled_at || '').trim();
    if (!isPreview && sched && sched > new Date().toISOString()) {
      res.status(404).json({ error: 'Page not yet published.' });
      return;
    }
    res.json({ page: row });
  });

  router.get('/collections/:slug', (req, res) => {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const db = getDb();
    const col = db.prepare(`SELECT * FROM collections WHERE slug = ? AND active = 1`).get(slug) as
      | Record<string, unknown>
      | undefined;
    if (!col) {
      res.status(404).json({ error: 'Collection not found.' });
      return;
    }
    const products = db
      .prepare(
        `SELECT p.id, p.sku_prefix, p.name, p.slug, p.product_type, p.base_price, p.selling_price, p.discount_pct,
                p.fabric, p.pattern, p.fit, p.sleeve, p.material, p.movement, p.strap_material, p.dial_colour,
                p.fragrance_type, p.volume_spec, p.occasion, p.is_trending, p.is_new_arrival, p.is_best_seller,
                p.rating_avg, p.rating_count, c.name as category_name, c.slug as category_slug,
                b.name as brand_name, b.slug as brand_slug,
                (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) as primary_image,
                (SELECT svg_type FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) as svg_type
         FROM collection_products cp
         JOIN products p ON p.id = cp.product_id
         JOIN categories c ON c.id = p.category_id
         JOIN brands b ON b.id = p.brand_id
         WHERE cp.collection_id = ? AND p.active = 1
         ORDER BY cp.sort_order ASC`
      )
      .all(Number(col.id));
    res.json({ collection: col, products });
  });
}

export function registerCmsAdminRoutes(router: express.Router) {
  // ---------------------------------------------------------------------------
  // MULTI-USER ADMIN LOGIN + RBAC PROFILE + GLOBAL SEARCH
  // ---------------------------------------------------------------------------
  router.post('/admin/auth/user-login', (req, res) => {
    const { email, password } = req.body as { email?: string; password?: string };
    if (!email?.trim() || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const db = getDb();
    const adminUser = db
      .prepare(
        `SELECT au.*, ar.name as role_name
         FROM admin_users au
         JOIN admin_roles ar ON ar.id = au.role_id
         WHERE LOWER(au.email) = LOWER(?) AND au.active = 1`
      )
      .get(email.trim()) as
      | { id: number; email: string; full_name: string; password_hash: string; role_id: number; role_name: string }
      | undefined;

    if (!adminUser || !verifyPassword(password, adminUser.password_hash)) {
      res.status(401).json({ error: 'Invalid admin credentials or inactive account.' });
      return;
    }

    db.prepare(`UPDATE admin_users SET last_login_at = datetime('now') WHERE id = ?`).run(adminUser.id);
    const token = signToken(
      {
        userId: adminUser.id,
        email: adminUser.email,
        role: 'admin',
        roleId: adminUser.role_id,
        roleName: adminUser.role_name,
      },
      24
    );
    logActivity(
      { userId: adminUser.id, email: adminUser.email, role: 'admin', roleId: adminUser.role_id, roleName: adminUser.role_name, exp: 0 },
      'login',
      'users',
      `Admin signed in (${adminUser.role_name})`
    );
    res.json({
      token,
      admin: {
        id: adminUser.id,
        email: adminUser.email,
        fullName: adminUser.full_name,
        role: 'admin',
        roleId: adminUser.role_id,
        roleName: adminUser.role_name,
      },
    });
  });

  router.get('/admin/me', requireAdmin, (req: AuthRequest, res) => {
    const payload = req.user!;
    const db = getDb();
    const permMap: Record<string, { view: boolean; create: boolean; edit: boolean; delete: boolean; publish: boolean }> = {};
    for (const mod of ADMIN_MODULE_KEYS) {
      permMap[mod] = {
        view: hasAdminPermission(payload, mod, 'view'),
        create: hasAdminPermission(payload, mod, 'create'),
        edit: hasAdminPermission(payload, mod, 'edit'),
        delete: hasAdminPermission(payload, mod, 'delete'),
        publish: hasAdminPermission(payload, mod, 'publish'),
      };
    }
    const recentLogs = db
      .prepare(`SELECT id, actor_email, action, module, summary, created_at FROM activity_logs ORDER BY id DESC LIMIT 8`)
      .all();
    res.json({
      admin: {
        email: payload.email,
        roleId: payload.roleId || 1,
        roleName: payload.roleName || 'Super Admin',
      },
      permissions: permMap,
      notifications: recentLogs,
    });
  });

  router.get('/admin/search', requireAdmin, (req, res) => {
    const q = String(req.query.q || '').trim();
    if (!q) {
      res.json({ products: [], orders: [], customers: [], pages: [], collections: [] });
      return;
    }
    const like = `%${q}%`;
    const db = getDb();
    res.json({
      products: db.prepare(`SELECT id, name, sku_prefix, selling_price, status FROM products WHERE name LIKE ? OR sku_prefix LIKE ? LIMIT 6`).all(like, like),
      orders: db.prepare(`SELECT id, order_number, guest_email, total_amount, order_status FROM orders WHERE order_number LIKE ? OR guest_email LIKE ? LIMIT 6`).all(like, like),
      customers: db.prepare(`SELECT id, full_name, email FROM users WHERE role = 'customer' AND (full_name LIKE ? OR email LIKE ?) LIMIT 6`).all(like, like),
      pages: db.prepare(`SELECT id, title, slug, status FROM website_pages WHERE title LIKE ? OR slug LIKE ? LIMIT 5`).all(like, like),
      collections: db.prepare(`SELECT id, name, slug FROM collections WHERE name LIKE ? LIMIT 5`).all(like),
    });
  });

  // ---------------------------------------------------------------------------
  // EXTENDED ANALYTICS (10 KPIs + 6 CHARTS)
  // ---------------------------------------------------------------------------
  router.get('/admin/analytics', requirePermission('dashboard', 'view'), (_req, res) => {
    const db = getDb();
    const orderStats = db
      .prepare(
        `SELECT
           COUNT(*) as totalOrders,
           COALESCE(SUM(CASE WHEN order_status != 'cancelled' THEN total_amount ELSE 0 END), 0) as totalRevenue,
           COALESCE(SUM(CASE WHEN order_status IN ('pending', 'confirmed', 'packed', 'shipped') THEN 1 ELSE 0 END), 0) as pendingOrders,
           COALESCE(SUM(CASE WHEN order_status = 'delivered' THEN 1 ELSE 0 END), 0) as completedOrders,
           COALESCE(SUM(CASE WHEN order_status = 'cancelled' THEN 1 ELSE 0 END), 0) as cancelledOrders,
           COALESCE(SUM(CASE WHEN order_status IN ('return_requested', 'returned') THEN 1 ELSE 0 END), 0) as returnRequests
         FROM orders`
      )
      .get() as Record<string, number>;

    const totalCustomers = (db.prepare(`SELECT COUNT(*) as cnt FROM users WHERE role = 'customer'`).get() as { cnt: number }).cnt;
    const totalProducts = (db.prepare(`SELECT COUNT(*) as cnt FROM products WHERE active = 1`).get() as { cnt: number }).cnt;
    const lowStockProducts = (
      db
        .prepare(
          `SELECT COUNT(DISTINCT pv.product_id) as cnt
           FROM product_variants pv
           JOIN inventory inv ON inv.variant_id = pv.id
           WHERE (inv.stock_on_hand - inv.reserved_stock) > 0
             AND (inv.stock_on_hand - inv.reserved_stock) <= inv.low_stock_threshold`
        )
        .get() as { cnt: number }
    ).cnt;
    const outOfStockProducts = (
      db
        .prepare(
          `SELECT COUNT(DISTINCT pv.product_id) as cnt
           FROM product_variants pv
           JOIN inventory inv ON inv.variant_id = pv.id
           WHERE (inv.stock_on_hand - inv.reserved_stock) <= 0`
        )
        .get() as { cnt: number }
    ).cnt;

    const cartSessions = Math.max(
      orderStats.totalOrders + 4,
      (db.prepare(`SELECT COUNT(*) as cnt FROM carts`).get() as { cnt: number }).cnt + orderStats.totalOrders
    );
    const conversionRate = Number(((orderStats.totalOrders / cartSessions) * 100).toFixed(1));
    const validOrders = Math.max(1, orderStats.totalOrders - orderStats.cancelledOrders);
    const averageOrderValue = Math.round(orderStats.totalRevenue / validOrders);

    const dailyRevenue = db
      .prepare(
        `SELECT DATE(created_at) as day, COUNT(*) as orders, COALESCE(SUM(total_amount), 0) as revenue
         FROM orders WHERE order_status != 'cancelled'
         GROUP BY DATE(created_at) ORDER BY day ASC LIMIT 14`
      )
      .all();

    const monthlyRevenue = db
      .prepare(
        `SELECT strftime('%Y-%m', created_at) as month, COALESCE(SUM(total_amount), 0) as revenue, COUNT(*) as orders
         FROM orders WHERE order_status != 'cancelled'
         GROUP BY strftime('%Y-%m', created_at) ORDER BY month ASC LIMIT 12`
      )
      .all();

    const orderTrends = db
      .prepare(
        `SELECT DATE(created_at) as day,
                COUNT(*) as total,
                SUM(CASE WHEN order_status = 'delivered' THEN 1 ELSE 0 END) as completed,
                SUM(CASE WHEN order_status = 'cancelled' THEN 1 ELSE 0 END) as cancelled
         FROM orders GROUP BY DATE(created_at) ORDER BY day ASC LIMIT 14`
      )
      .all();

    const bestSellingProducts = db
      .prepare(
        `SELECT p.id, p.name, b.name as brand_name, COALESCE(SUM(oi.quantity), 0) as units_sold, COALESCE(SUM(oi.line_total), 0) as revenue
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         JOIN products p ON p.id = oi.product_id
         JOIN brands b ON b.id = p.brand_id
         WHERE o.order_status != 'cancelled'
         GROUP BY p.id ORDER BY units_sold DESC, revenue DESC LIMIT 6`
      )
      .all();

    const categoryWiseSales = db
      .prepare(
        `SELECT c.name as category, COALESCE(SUM(oi.line_total), 0) as revenue, COALESCE(SUM(oi.quantity), 0) as units
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         JOIN products p ON p.id = oi.product_id
         JOIN categories c ON c.id = p.category_id
         WHERE o.order_status != 'cancelled'
         GROUP BY c.id ORDER BY revenue DESC`
      )
      .all();

    const customerGrowth = db
      .prepare(
        `SELECT DATE(created_at) as day, COUNT(*) as new_customers
         FROM users WHERE role = 'customer'
         GROUP BY DATE(created_at) ORDER BY day ASC LIMIT 14`
      )
      .all();

    res.json({
      kpis: {
        totalRevenue: orderStats.totalRevenue,
        totalOrders: orderStats.totalOrders,
        totalProducts,
        totalCustomers,
        pendingOrders: orderStats.pendingOrders,
        completedOrders: orderStats.completedOrders,
        lowStockProducts,
        outOfStockProducts,
        averageOrderValue,
        conversionRate,
        cancelledOrders: orderStats.cancelledOrders,
        returnRequests: orderStats.returnRequests,
      },
      charts: {
        dailyRevenue,
        monthlyRevenue,
        orderTrends,
        bestSellingProducts,
        categoryWiseSales,
        customerGrowth,
      },
    });
  });

  // ---------------------------------------------------------------------------
  // WEBSITE BUILDER: DRAFT, LIVE COMPARE, PUBLISH & VERSION ROLLBACK
  // ---------------------------------------------------------------------------
  router.get('/admin/builder/state', requirePermission('website_builder', 'view'), (_req, res) => {
    const db = getDb();
    const draft = getStorefrontCmsPayload('draft');
    const live = getStorefrontCmsPayload('published');
    const versions = db
      .prepare(
        `SELECT id, scope, version_number, label, status, created_by, created_at, published_at
         FROM content_versions ORDER BY id DESC LIMIT 25`
      )
      .all();

    const diffs: Array<{ area: string; summary: string }> = [];
    if (JSON.stringify(draft.theme) !== JSON.stringify(live.theme)) {
      diffs.push({ area: 'Theme & Branding', summary: 'Brand logo, palette, typography, or layout tokens modified in draft.' });
    }
    if (JSON.stringify(draft.headerConfig) !== JSON.stringify(live.headerConfig)) {
      diffs.push({ area: 'Header & Announcement', summary: 'Header geometry, colours, search settings, or announcements modified.' });
    }
    if (JSON.stringify(draft.homepageSections) !== JSON.stringify(live.homepageSections)) {
      diffs.push({
        area: 'Homepage Layout',
        summary: `Draft has ${draft.homepageSections.length} visible section(s); live has ${live.homepageSections.length} visible section(s).`,
      });
    }
    if (JSON.stringify(draft.footer) !== JSON.stringify(live.footer)) {
      diffs.push({ area: 'Footer & Newsletter', summary: 'Footer branding, newsletter copy, social links, or colours updated.' });
    }
    if (JSON.stringify(draft.seo) !== JSON.stringify(live.seo)) {
      diffs.push({ area: 'Global SEO', summary: 'Site title, meta description, canonical URL, or redirects modified.' });
    }

    res.json({
      draft,
      live,
      diffs,
      hasUnpublishedChanges: diffs.length > 0,
      versions,
    });
  });

  router.post('/admin/builder/publish', requirePermission('website_builder', 'publish'), (req: AuthRequest, res) => {
    const { label } = (req.body || {}) as { label?: string };
    const db = getDb();
    db.exec('BEGIN IMMEDIATE');
    try {
      // 1. Publish Homepage Sections
      db.prepare(`DELETE FROM homepage_sections WHERE status = 'published'`).run();
      const draftSections = db
        .prepare(`SELECT section_key, section_type, title, config_json, sort_order, visible, scheduled_at FROM homepage_sections WHERE status = 'draft' ORDER BY sort_order ASC`)
        .all() as Array<Record<string, SQLInputValue>>;
      const insSec = db.prepare(
        `INSERT INTO homepage_sections (section_key, section_type, title, config_json, sort_order, visible, status, scheduled_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'published', ?, datetime('now'))`
      );
      for (const s of draftSections) {
        insSec.run(s.section_key, s.section_type, s.title, s.config_json, s.sort_order, s.visible, s.scheduled_at || '');
      }

      // 2. Publish Theme
      const draftTheme = db.prepare(`SELECT * FROM theme_settings WHERE state = 'draft'`).get() as Record<string, SQLInputValue> | undefined;
      if (draftTheme) {
        db.prepare(
          `UPDATE theme_settings
           SET brand_name = ?, logo_url = ?, logo_dark_url = ?, favicon_url = ?, tagline = ?, description = ?,
               colours_json = ?, typography_json = ?, layout_json = ?, updated_at = datetime('now')
           WHERE state = 'published'`
        ).run(
          draftTheme.brand_name,
          draftTheme.logo_url,
          draftTheme.logo_dark_url,
          draftTheme.favicon_url,
          draftTheme.tagline,
          draftTheme.description,
          draftTheme.colours_json,
          draftTheme.typography_json,
          draftTheme.layout_json
        );
      }

      // 3. Publish Header Config
      const draftHeader = db.prepare(`SELECT value_json FROM website_settings WHERE setting_key = 'header_config_draft'`).get() as
        | { value_json: string }
        | undefined;
      if (draftHeader) {
        db.prepare(
          `INSERT INTO website_settings (setting_group, setting_key, value_json, updated_at)
           VALUES ('header', 'header_config_published', ?, datetime('now'))
           ON CONFLICT(setting_key) DO UPDATE SET value_json = excluded.value_json, updated_at = datetime('now')`
        ).run(draftHeader.value_json);
      }

      // 4. Publish Footer Settings
      const draftFooter = db.prepare(`SELECT * FROM footer_settings WHERE state = 'draft'`).get() as Record<string, SQLInputValue> | undefined;
      if (draftFooter) {
        db.prepare(
          `UPDATE footer_settings
           SET logo_url = ?, logo_width = ?, brand_tagline = ?, brand_description = ?, contact_email = ?, contact_phone = ?,
               bg_color = ?, text_color = ?, accent_color = ?, font_family = ?, newsletter_enabled = ?, newsletter_heading = ?,
               newsletter_description = ?, newsletter_placeholder = ?, newsletter_button_text = ?, copyright_text = ?,
               copyright_year = ?, show_payment_icons = ?, payment_methods_json = ?, show_country_selector = ?,
               show_currency_selector = ?, default_country = ?, default_currency = ?, social_links_json = ?,
               bottom_links_json = ?, updated_at = datetime('now')
           WHERE state = 'published'`
        ).run(
          draftFooter.logo_url,
          draftFooter.logo_width,
          draftFooter.brand_tagline,
          draftFooter.brand_description,
          String(draftFooter.contact_email ?? ''),
          String(draftFooter.contact_phone ?? ''),
          draftFooter.bg_color,
          draftFooter.text_color,
          draftFooter.accent_color,
          draftFooter.font_family,
          draftFooter.newsletter_enabled,
          draftFooter.newsletter_heading,
          draftFooter.newsletter_description,
          draftFooter.newsletter_placeholder,
          draftFooter.newsletter_button_text,
          draftFooter.copyright_text,
          draftFooter.copyright_year,
          draftFooter.show_payment_icons,
          draftFooter.payment_methods_json,
          draftFooter.show_country_selector,
          draftFooter.show_currency_selector,
          draftFooter.default_country,
          draftFooter.default_currency,
          draftFooter.social_links_json,
          draftFooter.bottom_links_json
        );
        syncGeneralConfigContact(String(draftFooter.contact_email ?? ''), String(draftFooter.contact_phone ?? ''));
      }

      // 5. Publish SEO Settings
      const draftSeo = db.prepare(`SELECT * FROM seo_settings WHERE state = 'draft'`).get() as Record<string, SQLInputValue> | undefined;
      if (draftSeo) {
        db.prepare(
          `UPDATE seo_settings
           SET site_title = ?, site_description = ?, favicon_url = ?, default_og_image = ?,
               canonical_url = ?, robots_txt = ?, structured_data_json = ?, redirects_json = ?, updated_at = datetime('now')
           WHERE state = 'published'`
        ).run(
          draftSeo.site_title,
          draftSeo.site_description,
          draftSeo.favicon_url,
          draftSeo.default_og_image,
          draftSeo.canonical_url,
          draftSeo.robots_txt,
          draftSeo.structured_data_json,
          draftSeo.redirects_json
        );
      }

      // 6. Save immutable Content Version snapshot
      const maxVer = (db.prepare(`SELECT COALESCE(MAX(version_number), 0) as mv FROM content_versions`).get() as { mv: number }).mv;
      const nextVer = maxVer + 1;
      const bundle = buildCurrentCmsBundle();
      const verLabel = (label || `v${nextVer} · Published Snapshot`).trim();
      db.prepare(`UPDATE content_versions SET status = 'archived' WHERE status = 'published'`).run();
      const verRes = db
        .prepare(
          `INSERT INTO content_versions (scope, version_number, label, status, payload_json, created_by, published_at)
           VALUES ('cms_bundle', ?, ?, 'published', ?, ?, datetime('now'))`
        )
        .run(nextVer, verLabel, JSON.stringify(bundle), req.user?.email || 'admin@fexo.com');

      db.exec('COMMIT');
      logActivity(req.user, 'publish', 'website_builder', `Published storefront ${verLabel}`, 'content_versions', String(verRes.lastInsertRowid));
      res.json({ ok: true, versionNumber: nextVer, label: verLabel });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to publish storefront changes.' });
    }
  });

  router.post('/admin/builder/discard-draft', requirePermission('website_builder', 'edit'), (req: AuthRequest, res) => {
    const db = getDb();
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(`DELETE FROM homepage_sections WHERE status = 'draft'`).run();
      const pubSecs = db
        .prepare(`SELECT section_key, section_type, title, config_json, sort_order, visible, scheduled_at FROM homepage_sections WHERE status = 'published'`)
        .all() as Array<Record<string, SQLInputValue>>;
      const ins = db.prepare(
        `INSERT INTO homepage_sections (section_key, section_type, title, config_json, sort_order, visible, status, scheduled_at)
         VALUES (?, ?, ?, ?, ?, ?, 'draft', ?)`
      );
      for (const s of pubSecs) {
        ins.run(s.section_key, s.section_type, s.title, s.config_json, s.sort_order, s.visible, s.scheduled_at || '');
      }

      const pubTheme = db.prepare(`SELECT * FROM theme_settings WHERE state = 'published'`).get() as Record<string, SQLInputValue> | undefined;
      if (pubTheme) {
        db.prepare(
          `UPDATE theme_settings SET brand_name = ?, logo_url = ?, logo_dark_url = ?, favicon_url = ?, tagline = ?, description = ?, colours_json = ?, typography_json = ?, layout_json = ? WHERE state = 'draft'`
        ).run(pubTheme.brand_name, pubTheme.logo_url, pubTheme.logo_dark_url, pubTheme.favicon_url, pubTheme.tagline, pubTheme.description, pubTheme.colours_json, pubTheme.typography_json, pubTheme.layout_json);
      }

      const pubHeader = db.prepare(`SELECT value_json FROM website_settings WHERE setting_key = 'header_config_published'`).get() as { value_json: string } | undefined;
      if (pubHeader) {
        db.prepare(`UPDATE website_settings SET value_json = ? WHERE setting_key = 'header_config_draft'`).run(pubHeader.value_json);
      }

      const pubFooter = db.prepare(`SELECT * FROM footer_settings WHERE state = 'published'`).get() as Record<string, SQLInputValue> | undefined;
      if (pubFooter) {
        db.prepare(
          `UPDATE footer_settings SET logo_url = ?, logo_width = ?, brand_tagline = ?, brand_description = ?, contact_email = ?, contact_phone = ?, bg_color = ?, text_color = ?, accent_color = ?, font_family = ?, newsletter_enabled = ?, newsletter_heading = ?, newsletter_description = ?, newsletter_placeholder = ?, newsletter_button_text = ?, copyright_text = ?, copyright_year = ?, show_payment_icons = ?, payment_methods_json = ?, show_country_selector = ?, show_currency_selector = ?, default_country = ?, default_currency = ?, social_links_json = ?, bottom_links_json = ? WHERE state = 'draft'`
        ).run(
          pubFooter.logo_url, pubFooter.logo_width, pubFooter.brand_tagline, pubFooter.brand_description,
          String(pubFooter.contact_email ?? ''), String(pubFooter.contact_phone ?? ''),
          pubFooter.bg_color, pubFooter.text_color,
          pubFooter.accent_color, pubFooter.font_family, pubFooter.newsletter_enabled, pubFooter.newsletter_heading, pubFooter.newsletter_description,
          pubFooter.newsletter_placeholder, pubFooter.newsletter_button_text, pubFooter.copyright_text, pubFooter.copyright_year,
          pubFooter.show_payment_icons, pubFooter.payment_methods_json, pubFooter.show_country_selector, pubFooter.show_currency_selector,
          pubFooter.default_country, pubFooter.default_currency, pubFooter.social_links_json, pubFooter.bottom_links_json
        );
        syncGeneralConfigContact(String(pubFooter.contact_email ?? ''), String(pubFooter.contact_phone ?? ''));
      }

      const pubSeo = db.prepare(`SELECT * FROM seo_settings WHERE state = 'published'`).get() as Record<string, SQLInputValue> | undefined;
      if (pubSeo) {
        db.prepare(
          `UPDATE seo_settings SET site_title = ?, site_description = ?, favicon_url = ?, default_og_image = ?, canonical_url = ?, robots_txt = ?, structured_data_json = ?, redirects_json = ? WHERE state = 'draft'`
        ).run(pubSeo.site_title, pubSeo.site_description, pubSeo.favicon_url, pubSeo.default_og_image, pubSeo.canonical_url, pubSeo.robots_txt, pubSeo.structured_data_json, pubSeo.redirects_json);
      }
      db.exec('COMMIT');
      logActivity(req.user, 'discard_draft', 'website_builder', 'Discarded unpublished storefront draft changes');
      res.json({ ok: true });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to discard draft.' });
    }
  });

  router.post('/admin/builder/rollback/:versionId', requirePermission('website_builder', 'publish'), (req: AuthRequest, res) => {
    const verId = Number(req.params.versionId);
    const db = getDb();
    const ver = db.prepare(`SELECT * FROM content_versions WHERE id = ?`).get(verId) as
      | { id: number; version_number: number; label: string; payload_json: string }
      | undefined;
    if (!ver) {
      res.status(404).json({ error: 'Version snapshot not found.' });
      return;
    }
    const bundle = parseJsonSafe<Record<string, unknown>>(ver.payload_json, {});
    db.exec('BEGIN IMMEDIATE');
    try {
      const sections = (bundle.sectionsPublished || bundle.sectionsDraft) as Array<Record<string, SQLInputValue>> | undefined;
      if (Array.isArray(sections)) {
        db.prepare(`DELETE FROM homepage_sections`).run();
        const ins = db.prepare(
          `INSERT INTO homepage_sections (section_key, section_type, title, config_json, sort_order, visible, status, scheduled_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const s of sections) {
          ins.run(s.section_key, s.section_type, s.title, s.config_json, s.sort_order, s.visible, 'published', s.scheduled_at || '');
          ins.run(s.section_key, s.section_type, s.title, s.config_json, s.sort_order, s.visible, 'draft', s.scheduled_at || '');
        }
      }

      const theme = (bundle.themePublished || bundle.themeDraft) as Record<string, SQLInputValue> | undefined;
      if (theme) {
        for (const st of ['published', 'draft']) {
          db.prepare(
            `UPDATE theme_settings SET brand_name = ?, logo_url = ?, logo_dark_url = ?, favicon_url = ?, tagline = ?, description = ?, colours_json = ?, typography_json = ?, layout_json = ? WHERE state = ?`
          ).run(theme.brand_name, theme.logo_url, theme.logo_dark_url, theme.favicon_url, theme.tagline, theme.description, theme.colours_json, theme.typography_json, theme.layout_json, st);
        }
      }

      const settings = bundle.settings as Record<string, unknown> | undefined;
      if (settings?.header_config_published) {
        const hdr = JSON.stringify(settings.header_config_published);
        db.prepare(`UPDATE website_settings SET value_json = ? WHERE setting_key IN ('header_config_published', 'header_config_draft')`).run(hdr);
      }

      const footer = (bundle.footerPublished || bundle.footerDraft) as Record<string, SQLInputValue> | undefined;
      if (footer) {
        const snapGeneral = (settings?.general_config || {}) as Record<string, unknown>;
        const snapEmail = String(footer.contact_email ?? snapGeneral.supportEmail ?? 'concierge@fexo.com');
        const snapPhone = String(footer.contact_phone ?? snapGeneral.supportPhone ?? '+91 22 4890 1122');
        for (const st of ['published', 'draft']) {
          db.prepare(
            `UPDATE footer_settings SET logo_url = ?, logo_width = ?, brand_tagline = ?, brand_description = ?, contact_email = ?, contact_phone = ?, bg_color = ?, text_color = ?, accent_color = ?, font_family = ?, newsletter_enabled = ?, newsletter_heading = ?, newsletter_description = ?, newsletter_placeholder = ?, newsletter_button_text = ?, copyright_text = ?, copyright_year = ?, show_payment_icons = ?, payment_methods_json = ?, show_country_selector = ?, show_currency_selector = ?, default_country = ?, default_currency = ?, social_links_json = ?, bottom_links_json = ? WHERE state = ?`
          ).run(
            footer.logo_url, footer.logo_width, footer.brand_tagline, footer.brand_description, snapEmail, snapPhone, footer.bg_color, footer.text_color,
            footer.accent_color, footer.font_family, footer.newsletter_enabled, footer.newsletter_heading, footer.newsletter_description,
            footer.newsletter_placeholder, footer.newsletter_button_text, footer.copyright_text, footer.copyright_year,
            footer.show_payment_icons, footer.payment_methods_json, footer.show_country_selector, footer.show_currency_selector,
            footer.default_country, footer.default_currency, footer.social_links_json, footer.bottom_links_json, st
          );
        }
        syncGeneralConfigContact(snapEmail, snapPhone);
      }

      db.prepare(`UPDATE content_versions SET status = 'archived' WHERE status = 'published'`).run();
      db.prepare(`UPDATE content_versions SET status = 'published', published_at = datetime('now') WHERE id = ?`).run(ver.id);
      db.exec('COMMIT');
      logActivity(req.user, 'rollback', 'website_builder', `Rolled back storefront to ${ver.label}`, 'content_versions', String(ver.id));
      res.json({ ok: true, restored: ver.label });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Rollback failed.' });
    }
  });

  // ---------------------------------------------------------------------------
  // HOMEPAGE BUILDER & BANNERS
  // ---------------------------------------------------------------------------
  router.get('/admin/homepage/sections', requirePermission('homepage', 'view'), (req, res) => {
    const status = req.query.status === 'published' ? 'published' : 'draft';
    const rows = getDb()
      .prepare(`SELECT * FROM homepage_sections WHERE status = ? ORDER BY sort_order ASC, id ASC`)
      .all(status) as Array<Record<string, unknown>>;
    res.json({
      sections: rows.map((r) => ({ ...r, config: parseJsonSafe(r.config_json, {}) })),
    });
  });

  router.post('/admin/homepage/sections', requirePermission('homepage', 'create'), (req: AuthRequest, res) => {
    const { sectionType, title, config = {}, visible = true, scheduledAt = '' } = req.body as {
      sectionType?: string;
      title?: string;
      config?: Record<string, unknown>;
      visible?: boolean;
      scheduledAt?: string;
    };
    if (!sectionType || !title?.trim()) {
      res.status(400).json({ error: 'Section type and title are required.' });
      return;
    }
    const db = getDb();
    const maxOrder = (
      db.prepare(`SELECT COALESCE(MAX(sort_order), 0) as mo FROM homepage_sections WHERE status = 'draft'`).get() as { mo: number }
    ).mo;
    const safeCfg = { ...config };
    if (typeof safeCfg.html === 'string') {
      safeCfg.html = sanitizeHtml(safeCfg.html);
    }
    const key = `${sectionType}_${Date.now().toString(36)}`;
    const r = db
      .prepare(
        `INSERT INTO homepage_sections (section_key, section_type, title, config_json, sort_order, visible, status, scheduled_at)
         VALUES (?, ?, ?, ?, ?, ?, 'draft', ?)`
      )
      .run(key, sectionType, title.trim(), JSON.stringify(safeCfg), maxOrder + 1, visible ? 1 : 0, scheduledAt);
    logActivity(req.user, 'create', 'homepage', `Added draft homepage section "${title.trim()}"`, 'homepage_sections', String(r.lastInsertRowid));
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.put('/admin/homepage/sections/:id', requirePermission('homepage', 'edit'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const { title, config, visible, scheduledAt } = req.body as {
      title?: string;
      config?: Record<string, unknown>;
      visible?: boolean;
      scheduledAt?: string;
    };
    const db = getDb();
    const existing = db.prepare(`SELECT * FROM homepage_sections WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Homepage section not found.' });
      return;
    }
    const nextCfg = config ? { ...config } : parseJsonSafe<Record<string, unknown>>(existing.config_json, {});
    if (typeof nextCfg.html === 'string') {
      nextCfg.html = sanitizeHtml(nextCfg.html);
    }
    db.prepare(
      `UPDATE homepage_sections SET title = ?, config_json = ?, visible = ?, scheduled_at = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(
      title?.trim() || String(existing.title),
      JSON.stringify(nextCfg),
      visible === undefined ? Number(existing.visible) : visible ? 1 : 0,
      scheduledAt === undefined ? String(existing.scheduled_at || '') : String(scheduledAt),
      id
    );
    logActivity(req.user, 'edit', 'homepage', `Updated draft section "${title || existing.title}"`, 'homepage_sections', String(id));
    res.json({ ok: true });
  });

  router.post('/admin/homepage/sections/:id/duplicate', requirePermission('homepage', 'create'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare(`SELECT * FROM homepage_sections WHERE id = ?`).get(id) as Record<string, SQLInputValue> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Section not found.' });
      return;
    }
    const maxOrder = (
      db.prepare(`SELECT COALESCE(MAX(sort_order), 0) as mo FROM homepage_sections WHERE status = 'draft'`).get() as { mo: number }
    ).mo;
    const r = db
      .prepare(
        `INSERT INTO homepage_sections (section_key, section_type, title, config_json, sort_order, visible, status, scheduled_at)
         VALUES (?, ?, ?, ?, ?, ?, 'draft', ?)`
      )
      .run(
        `${existing.section_key}_copy_${Date.now().toString(36)}`,
        existing.section_type,
        `${existing.title} (Copy)`,
        existing.config_json,
        maxOrder + 1,
        existing.visible,
        existing.scheduled_at || ''
      );
    logActivity(req.user, 'duplicate', 'homepage', `Duplicated section "${existing.title}"`, 'homepage_sections', String(r.lastInsertRowid));
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.post('/admin/homepage/sections/reorder', requirePermission('homepage', 'edit'), (req: AuthRequest, res) => {
    const { orderedIds } = req.body as { orderedIds?: number[] };
    if (!Array.isArray(orderedIds)) {
      res.status(400).json({ error: 'orderedIds array required.' });
      return;
    }
    const db = getDb();
    const stmt = db.prepare(`UPDATE homepage_sections SET sort_order = ?, updated_at = datetime('now') WHERE id = ? AND status = 'draft'`);
    orderedIds.forEach((secId, idx) => stmt.run(idx + 1, Number(secId)));
    logActivity(req.user, 'reorder', 'homepage', `Reordered ${orderedIds.length} draft homepage sections`);
    res.json({ ok: true });
  });

  router.delete('/admin/homepage/sections/:id', requirePermission('homepage', 'delete'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    getDb().prepare(`DELETE FROM homepage_sections WHERE id = ? AND status = 'draft'`).run(id);
    logActivity(req.user, 'delete', 'homepage', `Deleted draft homepage section #${id}`, 'homepage_sections', String(id));
    res.json({ ok: true });
  });

  router.post('/admin/homepage/sections/bulk', requirePermission('homepage', 'edit'), (req: AuthRequest, res) => {
    const { ids, action } = req.body as { ids?: number[]; action?: 'show' | 'hide' | 'delete' };
    const cleanIds = Array.isArray(ids) ? ids.map(Number).filter((n) => n > 0) : [];
    if (cleanIds.length === 0 || !action) {
      res.status(400).json({ error: 'Select at least one section and action.' });
      return;
    }
    if (action === 'delete' && !hasAdminPermission(req.user!, 'homepage', 'delete')) {
      res.status(403).json({ error: 'Permission denied: cannot delete homepage sections.' });
      return;
    }
    const db = getDb();
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const id of cleanIds) {
        if (action === 'show') db.prepare(`UPDATE homepage_sections SET visible = 1 WHERE id = ? AND status = 'draft'`).run(id);
        else if (action === 'hide') db.prepare(`UPDATE homepage_sections SET visible = 0 WHERE id = ? AND status = 'draft'`).run(id);
        else if (action === 'delete') db.prepare(`DELETE FROM homepage_sections WHERE id = ? AND status = 'draft'`).run(id);
      }
      db.exec('COMMIT');
      logActivity(req.user, 'bulk_edit', 'homepage', `Executed bulk "${action}" on ${cleanIds.length} homepage sections`);
      res.json({ ok: true, count: cleanIds.length });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Bulk action failed.' });
    }
  });

  router.put('/admin/banners/:id', requirePermission('homepage', 'edit'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const { title, subtitle, ctaLabel, ctaHref, imageUrl, mobileImageUrl, textAlign, overlayOpacity, bannerHeight, slotType, sortOrder, active, startsAt, endsAt } =
      req.body as Record<string, unknown>;
    getDb()
      .prepare(
        `UPDATE banners SET title = ?, subtitle = ?, cta_label = ?, cta_href = ?, image_url = ?, mobile_image_url = ?,
         text_align = ?, overlay_opacity = ?, banner_height = ?, slot_type = ?, sort_order = ?, active = ?, starts_at = ?, ends_at = ? WHERE id = ?`
      )
      .run(
        String(title || '').trim(),
        String(subtitle || '').trim(),
        String(ctaLabel || 'Explore').trim(),
        sanitizeUrl(String(ctaHref || '/shop')),
        sanitizeUrl(String(imageUrl || ''), ''),
        sanitizeUrl(String(mobileImageUrl || ''), ''),
        String(textAlign || 'left'),
        Number(overlayOpacity ?? 55),
        String(bannerHeight || '620px'),
        String(slotType || 'hero'),
        Number(sortOrder ?? 1),
        active === false ? 0 : 1,
        String(startsAt || ''),
        String(endsAt || ''),
        id
      );
    logActivity(req.user, 'edit', 'homepage', `Updated banner #${id}`, 'banners', String(id));
    res.json({ ok: true });
  });

  router.delete('/admin/banners/:id', requirePermission('homepage', 'delete'), (req: AuthRequest, res) => {
    getDb().prepare(`DELETE FROM banners WHERE id = ?`).run(Number(req.params.id));
    logActivity(req.user, 'delete', 'homepage', `Deleted banner #${req.params.id}`);
    res.json({ ok: true });
  });

  router.post('/admin/banners/bulk', requirePermission('homepage', 'edit'), (req: AuthRequest, res) => {
    const { ids, action } = req.body as { ids?: number[]; action?: 'activate' | 'deactivate' | 'delete' };
    const cleanIds = Array.isArray(ids) ? ids.map(Number).filter((n) => n > 0) : [];
    if (cleanIds.length === 0 || !action) {
      res.status(400).json({ error: 'Select at least one banner and action.' });
      return;
    }
    if (action === 'delete' && !hasAdminPermission(req.user!, 'homepage', 'delete')) {
      res.status(403).json({ error: 'Permission denied: cannot delete banners.' });
      return;
    }
    const db = getDb();
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const id of cleanIds) {
        if (action === 'activate') db.prepare(`UPDATE banners SET active = 1 WHERE id = ?`).run(id);
        else if (action === 'deactivate') db.prepare(`UPDATE banners SET active = 0 WHERE id = ?`).run(id);
        else if (action === 'delete') db.prepare(`DELETE FROM banners WHERE id = ?`).run(id);
      }
      db.exec('COMMIT');
      logActivity(req.user, 'bulk_edit', 'homepage', `Executed bulk "${action}" on ${cleanIds.length} banners`);
      res.json({ ok: true, count: cleanIds.length });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Bulk action failed.' });
    }
  });

  // ---------------------------------------------------------------------------
  // HEADER & MEGA MENU NAVIGATION
  // ---------------------------------------------------------------------------
  router.get('/admin/header', requirePermission('header', 'view'), (_req, res) => {
    const row = getDb().prepare(`SELECT value_json FROM website_settings WHERE setting_key = 'header_config_draft'`).get() as
      | { value_json: string }
      | undefined;
    res.json({ headerConfig: parseJsonSafe(row?.value_json, {}) });
  });

  router.put('/admin/header', requirePermission('header', 'edit'), (req: AuthRequest, res) => {
    const cfg = req.body as Record<string, unknown>;
    getDb()
      .prepare(
        `INSERT INTO website_settings (setting_group, setting_key, value_json, updated_at)
         VALUES ('header', 'header_config_draft', ?, datetime('now'))
         ON CONFLICT(setting_key) DO UPDATE SET value_json = excluded.value_json, updated_at = datetime('now')`
      )
      .run(JSON.stringify(cfg));
    logActivity(req.user, 'edit', 'header', 'Updated draft header & announcement settings');
    res.json({ ok: true });
  });

  router.get('/admin/navigation', requirePermission('navigation', 'view'), (_req, res) => {
    const db = getDb();
    const menus = db.prepare(`SELECT * FROM navigation_menus ORDER BY id ASC`).all() as Array<{ id: number }>;
    const items = db.prepare(`SELECT * FROM navigation_items ORDER BY sort_order ASC, id ASC`).all() as Array<{ menu_id: number }>;
    res.json({
      menus: menus.map((m) => ({ ...m, items: items.filter((i) => i.menu_id === m.id) })),
    });
  });

  router.post('/admin/navigation/items', requirePermission('navigation', 'create'), (req: AuthRequest, res) => {
    const { menuId = 1, parentId = null, columnTitle = '', label, href = '/shop', promoTitle = '', promoCaption = '', promoImage = '', promoHref = '', enabled = true } =
      req.body as Record<string, unknown>;
    if (!String(label || '').trim()) {
      res.status(400).json({ error: 'Menu item label is required.' });
      return;
    }
    const db = getDb();
    const maxOrder = (
      db.prepare(`SELECT COALESCE(MAX(sort_order), 0) as mo FROM navigation_items WHERE menu_id = ?`).get(Number(menuId)) as { mo: number }
    ).mo;
    const r = db
      .prepare(
        `INSERT INTO navigation_items (menu_id, parent_id, column_title, label, href, promo_title, promo_caption, promo_image, promo_href, sort_order, enabled)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        Number(menuId),
        parentId ? Number(parentId) : null,
        String(columnTitle || ''),
        String(label).trim(),
        sanitizeUrl(String(href || '/shop')),
        String(promoTitle || ''),
        String(promoCaption || ''),
        sanitizeUrl(String(promoImage || ''), ''),
        sanitizeUrl(String(promoHref || ''), ''),
        maxOrder + 1,
        enabled ? 1 : 0
      );
    logActivity(req.user, 'create', 'navigation', `Added menu item "${String(label).trim()}"`, 'navigation_items', String(r.lastInsertRowid));
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.put('/admin/navigation/items/:id', requirePermission('navigation', 'edit'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const { label, href, columnTitle, promoTitle, promoCaption, promoImage, promoHref, enabled } = req.body as Record<string, unknown>;
    getDb()
      .prepare(
        `UPDATE navigation_items SET label = ?, href = ?, column_title = ?, promo_title = ?, promo_caption = ?, promo_image = ?, promo_href = ?, enabled = ? WHERE id = ?`
      )
      .run(
        String(label || '').trim(),
        sanitizeUrl(String(href || '/shop')),
        String(columnTitle || ''),
        String(promoTitle || ''),
        String(promoCaption || ''),
        sanitizeUrl(String(promoImage || ''), ''),
        sanitizeUrl(String(promoHref || ''), ''),
        enabled === false ? 0 : 1,
        id
      );
    logActivity(req.user, 'edit', 'navigation', `Updated menu item #${id}`);
    res.json({ ok: true });
  });

  router.post('/admin/navigation/reorder', requirePermission('navigation', 'edit'), (req: AuthRequest, res) => {
    const { orderedIds } = req.body as { orderedIds?: number[] };
    if (!Array.isArray(orderedIds)) {
      res.status(400).json({ error: 'orderedIds array required.' });
      return;
    }
    const stmt = getDb().prepare(`UPDATE navigation_items SET sort_order = ? WHERE id = ?`);
    orderedIds.forEach((id, idx) => stmt.run(idx + 1, Number(id)));
    logActivity(req.user, 'reorder', 'navigation', 'Reordered navigation items');
    res.json({ ok: true });
  });

  router.delete('/admin/navigation/items/:id', requirePermission('navigation', 'delete'), (req: AuthRequest, res) => {
    getDb().prepare(`DELETE FROM navigation_items WHERE id = ?`).run(Number(req.params.id));
    logActivity(req.user, 'delete', 'navigation', `Removed navigation item #${req.params.id}`);
    res.json({ ok: true });
  });

  router.post('/admin/navigation/items/bulk', requirePermission('navigation', 'edit'), (req: AuthRequest, res) => {
    const { ids, action } = req.body as { ids?: number[]; action?: 'enable' | 'disable' | 'delete' };
    const cleanIds = Array.isArray(ids) ? ids.map(Number).filter((n) => n > 0) : [];
    if (cleanIds.length === 0 || !action) {
      res.status(400).json({ error: 'Select at least one navigation item and action.' });
      return;
    }
    if (action === 'delete' && !hasAdminPermission(req.user!, 'navigation', 'delete')) {
      res.status(403).json({ error: 'Permission denied: cannot delete navigation items.' });
      return;
    }
    const db = getDb();
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const id of cleanIds) {
        if (action === 'enable') db.prepare(`UPDATE navigation_items SET enabled = 1 WHERE id = ?`).run(id);
        else if (action === 'disable') db.prepare(`UPDATE navigation_items SET enabled = 0 WHERE id = ?`).run(id);
        else if (action === 'delete') db.prepare(`DELETE FROM navigation_items WHERE id = ?`).run(id);
      }
      db.exec('COMMIT');
      logActivity(req.user, 'bulk_edit', 'navigation', `Executed bulk "${action}" on ${cleanIds.length} navigation items`);
      res.json({ ok: true, count: cleanIds.length });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Bulk action failed.' });
    }
  });

  // ---------------------------------------------------------------------------
  // FOOTER MANAGEMENT
  // ---------------------------------------------------------------------------
  router.get('/admin/footer', requirePermission('footer', 'view'), (_req, res) => {
    const db = getDb();
    const settings = db.prepare(`SELECT * FROM footer_settings WHERE state = 'draft'`).get() as Record<string, unknown>;
    const columns = db.prepare(`SELECT * FROM footer_columns ORDER BY sort_order ASC, id ASC`).all() as Array<{ id: number }>;
    const links = db.prepare(`SELECT * FROM footer_links ORDER BY sort_order ASC, id ASC`).all() as Array<{ column_id: number }>;
    res.json({
      settings: {
        ...settings,
        paymentMethods: parseJsonSafe(settings?.payment_methods_json, []),
        socialLinks: parseJsonSafe(settings?.social_links_json, []),
        bottomLinks: parseJsonSafe(settings?.bottom_links_json, []),
      },
      columns: columns.map((c) => ({ ...c, links: links.filter((l) => l.column_id === c.id) })),
    });
  });

  router.put('/admin/footer', requirePermission('footer', 'edit'), (req: AuthRequest, res) => {
    const b = req.body as Record<string, unknown>;
    const contactEmail = String(b.contact_email ?? '').trim();
    const contactPhone = String(b.contact_phone ?? '').trim();
    if (!isValidContactEmail(contactEmail)) {
      res.status(400).json({ error: 'Please enter a valid contact email address.' });
      return;
    }
    if (!isValidContactPhone(contactPhone)) {
      res.status(400).json({ error: 'Please enter a valid contact phone number (at least 5 digits).' });
      return;
    }
    getDb()
      .prepare(
        `UPDATE footer_settings SET
         logo_url = ?, logo_width = ?, brand_tagline = ?, brand_description = ?, contact_email = ?, contact_phone = ?, bg_color = ?, text_color = ?,
         accent_color = ?, font_family = ?, newsletter_enabled = ?, newsletter_heading = ?, newsletter_description = ?,
         newsletter_placeholder = ?, newsletter_button_text = ?, copyright_text = ?, copyright_year = ?,
         show_payment_icons = ?, payment_methods_json = ?, show_country_selector = ?, show_currency_selector = ?,
         default_country = ?, default_currency = ?, social_links_json = ?, bottom_links_json = ?, updated_at = datetime('now')
         WHERE state = 'draft'`
      )
      .run(
        sanitizeUrl(String(b.logo_url || '/assets/fexo-logo-white.png')),
        Number(b.logo_width || 136),
        String(b.brand_tagline || ''),
        String(b.brand_description || ''),
        contactEmail,
        contactPhone,
        String(b.bg_color || '#111111'),
        String(b.text_color || '#FFFFFF'),
        String(b.accent_color || '#C9BBA8'),
        String(b.font_family || 'Plus Jakarta Sans'),
        b.newsletter_enabled === false || b.newsletter_enabled === 0 ? 0 : 1,
        String(b.newsletter_heading || ''),
        String(b.newsletter_description || ''),
        String(b.newsletter_placeholder || ''),
        String(b.newsletter_button_text || 'Subscribe'),
        String(b.copyright_text || ''),
        String(b.copyright_year || '2026'),
        b.show_payment_icons === false || b.show_payment_icons === 0 ? 0 : 1,
        JSON.stringify(b.paymentMethods || []),
        b.show_country_selector === false || b.show_country_selector === 0 ? 0 : 1,
        b.show_currency_selector === false || b.show_currency_selector === 0 ? 0 : 1,
        String(b.default_country || 'India'),
        String(b.default_currency || 'INR (₹)'),
        JSON.stringify(b.socialLinks || []),
        JSON.stringify(b.bottomLinks || []),
      );
    syncGeneralConfigContact(contactEmail, contactPhone);
    logActivity(req.user, 'edit', 'footer', 'Updated draft footer branding, contact details, newsletter, social links & styles');
    res.json({ ok: true });
  });

  router.post('/admin/footer/columns', requirePermission('footer', 'create'), (req: AuthRequest, res) => {
    const { title } = req.body as { title?: string };
    if (!title?.trim()) {
      res.status(400).json({ error: 'Column title required.' });
      return;
    }
    const db = getDb();
    const maxO = (db.prepare(`SELECT COALESCE(MAX(sort_order), 0) as mo FROM footer_columns`).get() as { mo: number }).mo;
    const r = db.prepare(`INSERT INTO footer_columns (title, sort_order, enabled) VALUES (?, ?, 1)`).run(title.trim(), maxO + 1);
    logActivity(req.user, 'create', 'footer', `Added footer column "${title.trim()}"`);
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.put('/admin/footer/columns/:id', requirePermission('footer', 'edit'), (req, res) => {
    const { title, enabled } = req.body as { title?: string; enabled?: boolean };
    getDb()
      .prepare(`UPDATE footer_columns SET title = ?, enabled = ? WHERE id = ?`)
      .run(String(title || '').trim(), enabled === false ? 0 : 1, Number(req.params.id));
    res.json({ ok: true });
  });

  router.delete('/admin/footer/columns/:id', requirePermission('footer', 'delete'), (req, res) => {
    getDb().prepare(`DELETE FROM footer_columns WHERE id = ?`).run(Number(req.params.id));
    res.json({ ok: true });
  });

  router.post('/admin/footer/links', requirePermission('footer', 'create'), (req, res) => {
    const { columnId, label, href } = req.body as { columnId?: number; label?: string; href?: string };
    if (!columnId || !label?.trim()) {
      res.status(400).json({ error: 'Column ID and link label required.' });
      return;
    }
    const db = getDb();
    const maxO = (db.prepare(`SELECT COALESCE(MAX(sort_order), 0) as mo FROM footer_links WHERE column_id = ?`).get(Number(columnId)) as { mo: number }).mo;
    const r = db
      .prepare(`INSERT INTO footer_links (column_id, label, href, sort_order, enabled) VALUES (?, ?, ?, ?, 1)`)
      .run(Number(columnId), label.trim(), sanitizeUrl(href || '/'), maxO + 1);
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.put('/admin/footer/links/:id', requirePermission('footer', 'edit'), (req, res) => {
    const { label, href, enabled } = req.body as { label?: string; href?: string; enabled?: boolean };
    getDb()
      .prepare(`UPDATE footer_links SET label = ?, href = ?, enabled = ? WHERE id = ?`)
      .run(String(label || '').trim(), sanitizeUrl(href || '/'), enabled === false ? 0 : 1, Number(req.params.id));
    res.json({ ok: true });
  });

  router.post('/admin/footer/links/reorder', requirePermission('footer', 'edit'), (req, res) => {
    const { orderedIds } = req.body as { orderedIds?: number[] };
    if (!Array.isArray(orderedIds)) {
      res.status(400).json({ error: 'orderedIds array required.' });
      return;
    }
    const stmt = getDb().prepare(`UPDATE footer_links SET sort_order = ? WHERE id = ?`);
    orderedIds.forEach((id, idx) => stmt.run(idx + 1, Number(id)));
    res.json({ ok: true });
  });

  router.delete('/admin/footer/links/:id', requirePermission('footer', 'delete'), (req, res) => {
    getDb().prepare(`DELETE FROM footer_links WHERE id = ?`).run(Number(req.params.id));
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // THEME & BRANDING SETTINGS
  // ---------------------------------------------------------------------------
  router.get('/admin/theme', requirePermission('theme', 'view'), (_req, res) => {
    const row = getDb().prepare(`SELECT * FROM theme_settings WHERE state = 'draft'`).get() as Record<string, unknown>;
    res.json({
      theme: {
        brandName: row.brand_name,
        logoUrl: row.logo_url,
        logoDarkUrl: row.logo_dark_url,
        faviconUrl: row.favicon_url,
        tagline: row.tagline,
        description: row.description,
        colours: parseJsonSafe(row.colours_json, {}),
        typography: parseJsonSafe(row.typography_json, {}),
        layout: parseJsonSafe(row.layout_json, {}),
      },
    });
  });

  router.put('/admin/theme', requirePermission('theme', 'edit'), (req: AuthRequest, res) => {
    const b = req.body as Record<string, unknown>;
    getDb()
      .prepare(
        `UPDATE theme_settings
         SET brand_name = ?, logo_url = ?, logo_dark_url = ?, favicon_url = ?, tagline = ?, description = ?,
             colours_json = ?, typography_json = ?, layout_json = ?, updated_at = datetime('now')
         WHERE state = 'draft'`
      )
      .run(
        String(b.brandName || 'FEXO'),
        sanitizeUrl(String(b.logoUrl || '/assets/fexo-logo-dark.png')),
        sanitizeUrl(String(b.logoDarkUrl || '/assets/fexo-logo-white.png')),
        sanitizeUrl(String(b.faviconUrl || '/favicon.png')),
        String(b.tagline || ''),
        String(b.description || ''),
        JSON.stringify(b.colours || {}),
        JSON.stringify(b.typography || {}),
        JSON.stringify(b.layout || {})
      );
    logActivity(req.user, 'edit', 'theme', 'Updated draft theme colours, typography & brand identity');
    res.json({ ok: true });
  });

  router.post('/admin/theme/reset', requirePermission('theme', 'edit'), (req: AuthRequest, res) => {
    const coloursJson = JSON.stringify({
      primary: '#111111', secondary: '#F5F2EC', background: '#FFFFFF', text: '#111111',
      mutedText: '#52525B', accent: '#C9BBA8', accentDeep: '#8A7356', buttonBg: '#111111', buttonText: '#FFFFFF', border: '#E8E8E8',
    });
    const typographyJson = JSON.stringify({
      headingFont: 'Cormorant Garamond', bodyFont: 'Plus Jakarta Sans', navFont: 'Plus Jakarta Sans',
      monoFont: 'JetBrains Mono', h1Size: '60px', bodySize: '15px', navSize: '12px', headingWeight: '600', letterSpacing: '0.02em',
    });
    const layoutJson = JSON.stringify({
      maxContentWidth: '1440px', sectionSpacing: '56px', productCardStyle: 'editorial-clean',
      buttonRadius: '4px', borderRadius: '6px', headerLayout: 'classic-centered', footerLayout: '5-column-dark',
    });
    getDb()
      .prepare(
        `UPDATE theme_settings
         SET brand_name = 'FEXO', logo_url = '/assets/fexo-logo-dark.png', logo_dark_url = '/assets/fexo-logo-white.png',
             favicon_url = '/favicon.png', tagline = 'FEXO – Redefining Modern Men''s Style.',
             description = 'Contemporary men''s fashion, footwear, horology, accessories, grooming, and performance essentials.',
             colours_json = ?, typography_json = ?, layout_json = ?, updated_at = datetime('now')
         WHERE state = 'draft'`
      )
      .run(coloursJson, typographyJson, layoutJson);
    logActivity(req.user, 'reset', 'theme', 'Reset draft theme to official FEXO defaults');
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // ENTERPRISE PRODUCT, VARIANT, IMAGE & BULK OPERATIONS
  // ---------------------------------------------------------------------------
  router.put('/admin/products/:id/full', requirePermission('products', 'edit'), (req: AuthRequest, res) => {
    const productId = Number(req.params.id);
    const b = req.body as Record<string, unknown>;
    const db = getDb();
    const mrp = Math.max(1, Number(b.base_price ?? b.basePrice) || 1999);
    const price = Math.max(1, Math.min(mrp, Number(b.selling_price ?? b.sellingPrice) || mrp));
    const discountPct = Math.round(((mrp - price) / mrp) * 100);
    const isPublished = (b.status ?? 'published') === 'published' && b.active !== 0 && b.active !== false;

    const prevProd = db
      .prepare(`SELECT selling_price, is_new_arrival, status, active FROM products WHERE id = ?`)
      .get(productId) as { selling_price: number; is_new_arrival: number; status: string; active: number } | undefined;

    db.prepare(
      `UPDATE products SET
        name = ?, slug = ?, sku_prefix = ?, barcode = ?, brand_id = ?, category_id = ?, subcategory_id = ?,
        collection_id = ?, product_type = ?, short_description = ?, description = ?, status = ?, active = ?,
        base_price = ?, selling_price = ?, discount_pct = ?, cost_price = ?, tax_category = ?, currency = ?,
        fabric = ?, pattern = ?, fit = ?, sleeve = ?, material = ?, movement = ?, strap_material = ?,
        dial_colour = ?, fragrance_type = ?, volume_spec = ?, occasion = ?, wash_care = ?, tags = ?,
        is_featured = ?, is_new_arrival = ?, is_trending = ?, is_best_seller = ?, is_recommended = ?,
        related_product_ids = ?, video_url = ?, seo_title = ?, seo_description = ?, low_stock_threshold = ?
       WHERE id = ?`
    ).run(
      String(b.name || '').trim(),
      String(b.slug || '').trim().toLowerCase(),
      String(b.sku_prefix || '').trim().toUpperCase(),
      String(b.barcode || ''),
      Number(b.brand_id),
      Number(b.category_id),
      b.subcategory_id ? Number(b.subcategory_id) : null,
      b.collection_id ? Number(b.collection_id) : null,
      String(b.product_type || 'Clothing'),
      String(b.short_description || ''),
      String(b.description || ''),
      isPublished ? 'published' : 'draft',
      isPublished ? 1 : 0,
      mrp,
      price,
      discountPct,
      Number(b.cost_price || 0),
      String(b.tax_category || 'Apparel GST 5%'),
      String(b.currency || 'INR'),
      String(b.fabric || 'Cotton'),
      String(b.pattern || 'Solid'),
      String(b.fit || 'Regular Fit'),
      String(b.sleeve || ''),
      String(b.material || ''),
      String(b.movement || ''),
      String(b.strap_material || ''),
      String(b.dial_colour || ''),
      String(b.fragrance_type || ''),
      String(b.volume_spec || ''),
      String(b.occasion || 'Casual wear'),
      String(b.wash_care || ''),
      String(b.tags || ''),
      b.is_featured ? 1 : 0,
      b.is_new_arrival ? 1 : 0,
      b.is_trending ? 1 : 0,
      b.is_best_seller ? 1 : 0,
      b.is_recommended ? 1 : 0,
      JSON.stringify(b.related_product_ids || []),
      sanitizeUrl(String(b.video_url || ''), ''),
      String(b.seo_title || ''),
      String(b.seo_description || ''),
      Number(b.low_stock_threshold || 5),
      productId
    );

    if (isPublished && prevProd) {
      if (b.is_new_arrival && (prevProd.is_new_arrival !== 1 || prevProd.active !== 1 || prevProd.status !== 'published')) {
        recordProductNotificationEvent('new_arrival', productId, { name: String(b.name || '') });
      }
      if (price < prevProd.selling_price && ((prevProd.selling_price - price) / prevProd.selling_price) * 100 >= 5) {
        recordProductNotificationEvent('price_drop', productId, { previousPrice: prevProd.selling_price, newPrice: price });
      }
    }

    logActivity(req.user, 'edit', 'products', `Updated product "${String(b.name || productId)}"`, 'products', String(productId));
    res.json({ ok: true });
  });

  router.post('/admin/products/:id/duplicate', requirePermission('products', 'create'), (req: AuthRequest, res) => {
    const productId = Number(req.params.id);
    const db = getDb();
    const src = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId) as Record<string, SQLInputValue> | undefined;
    if (!src) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const suffix = Date.now().toString(36).slice(-4).toUpperCase();
    db.exec('BEGIN IMMEDIATE');
    try {
      const r = db
        .prepare(
          `INSERT INTO products (
             sku_prefix, barcode, name, slug, short_description, description, product_type,
             category_id, subcategory_id, brand_id, collection_id, base_price, selling_price, discount_pct,
             cost_price, tax_category, currency, fabric, pattern, fit, sleeve, material, movement, strap_material,
             dial_colour, fragrance_type, volume_spec, occasion, wash_care, tags,
             is_trending, is_new_arrival, is_featured, is_best_seller, is_recommended, status, active
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', 0)`
        )
        .run(
          `${src.sku_prefix}-${suffix}`,
          src.barcode || '',
          `${src.name} (Copy)`,
          `${src.slug}-copy-${suffix.toLowerCase()}`,
          src.short_description || '',
          src.description,
          src.product_type || 'Clothing',
          src.category_id,
          src.subcategory_id,
          src.brand_id,
          src.collection_id,
          src.base_price,
          src.selling_price,
          src.discount_pct,
          src.cost_price || 0,
          src.tax_category || 'Apparel GST 5%',
          src.currency || 'INR',
          src.fabric,
          src.pattern,
          src.fit,
          src.sleeve || '',
          src.material || '',
          src.movement || '',
          src.strap_material || '',
          src.dial_colour || '',
          src.fragrance_type || '',
          src.volume_spec || '',
          src.occasion,
          src.wash_care,
          src.tags || '',
          src.is_trending,
          src.is_new_arrival,
          src.is_featured,
          src.is_best_seller || 0,
          src.is_recommended || 0
        );
      const newId = Number(r.lastInsertRowid);
      const imgs = db.prepare(`SELECT * FROM product_images WHERE product_id = ?`).all(productId) as Array<Record<string, SQLInputValue>>;
      const insImg = db.prepare(`INSERT INTO product_images (product_id, colour_id, url, svg_type, angle_label, alt_text, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)`);
      for (const im of imgs) {
        insImg.run(newId, im.colour_id, im.url, im.svg_type, im.angle_label, im.alt_text || '', im.sort_order);
      }
      const vars = db.prepare(`SELECT pv.*, inv.stock_on_hand FROM product_variants pv JOIN inventory inv ON inv.variant_id = pv.id WHERE pv.product_id = ?`).all(productId) as Array<Record<string, SQLInputValue>>;
      const insVar = db.prepare(`INSERT INTO product_variants (product_id, sku, size_id, colour_id, price_override, fabric, fit, pattern, variant_image_url, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`);
      const insInv = db.prepare(`INSERT INTO inventory (variant_id, stock_on_hand, reserved_stock) VALUES (?, ?, 0)`);
      for (const v of vars) {
        const vr = insVar.run(newId, `${v.sku}-${suffix}`, v.size_id, v.colour_id, v.price_override, v.fabric || '', v.fit || '', v.pattern || '', v.variant_image_url || '');
        insInv.run(Number(vr.lastInsertRowid), Number(v.stock_on_hand || 0));
      }
      db.exec('COMMIT');
      logActivity(req.user, 'duplicate', 'products', `Duplicated product "${src.name}"`, 'products', String(newId));
      res.status(201).json({ id: newId });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to duplicate product.' });
    }
  });

  router.put('/admin/products/:id/images', requirePermission('products', 'edit'), (req: AuthRequest, res) => {
    const productId = Number(req.params.id);
    const { images } = req.body as {
      images?: Array<{ url: string; svg_type?: string; angle_label?: string; alt_text?: string; sort_order?: number }>;
    };
    if (!Array.isArray(images)) {
      res.status(400).json({ error: 'images array required.' });
      return;
    }
    const db = getDb();
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(`DELETE FROM product_images WHERE product_id = ?`).run(productId);
      const ins = db.prepare(
        `INSERT INTO product_images (product_id, url, svg_type, angle_label, alt_text, sort_order) VALUES (?, ?, ?, ?, ?, ?)`
      );
      images.forEach((im, idx) => {
        ins.run(productId, sanitizeUrl(im.url || '', ''), im.svg_type || 'tee', im.angle_label || `Angle ${idx + 1}`, im.alt_text || '', idx + 1);
      });
      db.exec('COMMIT');
      logActivity(req.user, 'edit', 'products', `Updated gallery images for product #${productId}`);
      res.json({ ok: true });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Image update failed.' });
    }
  });

  router.put('/admin/variants/:variantId', requirePermission('products', 'edit'), (req: AuthRequest, res) => {
    const variantId = Number(req.params.variantId);
    const { sku, price_override, fabric, fit, pattern, variant_image_url, stock_on_hand, active } = req.body as Record<string, unknown>;
    const db = getDb();
    db.prepare(
      `UPDATE product_variants SET sku = ?, price_override = ?, fabric = ?, fit = ?, pattern = ?, variant_image_url = ?, active = ? WHERE id = ?`
    ).run(
      String(sku || '').trim().toUpperCase(),
      price_override === null || price_override === '' ? null : Number(price_override),
      String(fabric || ''),
      String(fit || ''),
      String(pattern || ''),
      sanitizeUrl(String(variant_image_url || ''), ''),
      active === false || active === 0 ? 0 : 1,
      variantId
    );
    if (stock_on_hand !== undefined) {
      const prevInv = db
        .prepare(
          `SELECT pv.product_id, (inv.stock_on_hand - inv.reserved_stock) as avail
           FROM product_variants pv JOIN inventory inv ON inv.variant_id = pv.id
           WHERE pv.id = ?`
        )
        .get(variantId) as { product_id: number; avail: number } | undefined;
      db.prepare(`UPDATE inventory SET stock_on_hand = MAX(0, ?), updated_at = datetime('now') WHERE variant_id = ?`).run(
        Number(stock_on_hand),
        variantId
      );
      if (prevInv && prevInv.avail <= 0 && Number(stock_on_hand) > 0) {
        recordProductNotificationEvent('back_in_stock', prevInv.product_id, { variantId });
      }
    }
    logActivity(req.user, 'edit', 'products', `Updated variant #${variantId}`);
    res.json({ ok: true });
  });

  router.post('/admin/products/bulk-action', requirePermission('products', 'edit'), (req: AuthRequest, res) => {
    const { productIds, action, value } = req.body as {
      productIds?: number[];
      action?: 'publish' | 'unpublish' | 'price_percent' | 'stock_set' | 'archive' | 'delete';
      value?: number;
    };
    if (!Array.isArray(productIds) || productIds.length === 0 || !action) {
      res.status(400).json({ error: 'Select at least one product and action.' });
      return;
    }
    if (action === 'delete' && !hasAdminPermission(req.user!, 'products', 'delete')) {
      res.status(403).json({ error: 'Permission denied: cannot delete products.' });
      return;
    }
    const db = getDb();
    db.exec('BEGIN IMMEDIATE');
    try {
      let deletedCount = 0;
      let archivedCount = 0;
      for (const rawId of productIds) {
        const id = Number(rawId);
        if (action === 'publish') {
          db.prepare(`UPDATE products SET active = 1, status = 'published' WHERE id = ?`).run(id);
          const p = db.prepare(`SELECT is_new_arrival FROM products WHERE id = ?`).get(id) as { is_new_arrival: number } | undefined;
          if (p?.is_new_arrival === 1) {
            recordProductNotificationEvent('new_arrival', id);
          }
        } else if (action === 'unpublish' || action === 'archive') {
          db.prepare(`UPDATE products SET active = 0, status = 'draft' WHERE id = ?`).run(id);
        } else if (action === 'delete') {
          const refs = (db.prepare(`SELECT COUNT(*) as cnt FROM order_items WHERE product_id = ?`).get(id) as { cnt: number }).cnt;
          if (refs === 0) {
            db.prepare(`DELETE FROM products WHERE id = ?`).run(id);
            deletedCount++;
          } else {
            db.prepare(`UPDATE products SET active = 0, status = 'draft' WHERE id = ?`).run(id);
            archivedCount++;
          }
        } else if (action === 'price_percent' && Number.isFinite(Number(value))) {
          const prod = db.prepare(`SELECT base_price, selling_price FROM products WHERE id = ?`).get(id) as
            | { base_price: number; selling_price: number }
            | undefined;
          if (prod) {
            const nextPrice = Math.max(99, Math.round(prod.selling_price * (1 + Number(value) / 100)));
            const nextBase = Math.max(prod.base_price, nextPrice);
            const disc = Math.round(((nextBase - nextPrice) / nextBase) * 100);
            db.prepare(`UPDATE products SET base_price = ?, selling_price = ?, discount_pct = ? WHERE id = ?`).run(nextBase, nextPrice, disc, id);
            if (Number(value) <= -5) {
              recordProductNotificationEvent('price_drop', id, { previousPrice: prod.selling_price, newPrice: nextPrice });
            }
          }
        } else if (action === 'stock_set' && Number.isFinite(Number(value))) {
          db.prepare(
            `UPDATE inventory SET stock_on_hand = MAX(0, ?), updated_at = datetime('now')
             WHERE variant_id IN (SELECT id FROM product_variants WHERE product_id = ?)`
          ).run(Number(value), id);
          if (Number(value) > 0) {
            recordProductNotificationEvent('back_in_stock', id);
          }
        }
      }
      db.exec('COMMIT');
      logActivity(req.user, 'bulk_edit', 'products', `Executed bulk "${action}" on ${productIds.length} products`);
      res.json({ ok: true, count: productIds.length, deletedCount, archivedCount });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Bulk action failed.' });
    }
  });

  router.post('/admin/products/bulk-csv', requirePermission('products', 'create'), (req: AuthRequest, res) => {
    const { rows } = req.body as {
      rows?: Array<{
        name: string;
        sku_prefix: string;
        category?: string;
        brand?: string;
        base_price: number;
        selling_price: number;
        fabric?: string;
        occasion?: string;
        stock?: number;
      }>;
    };
    if (!Array.isArray(rows) || rows.length === 0) {
      res.status(400).json({ error: 'No CSV rows provided.' });
      return;
    }
    const db = getDb();
    const defaultCat = (db.prepare(`SELECT id FROM categories ORDER BY id ASC LIMIT 1`).get() as { id: number }).id;
    const defaultBrand = (db.prepare(`SELECT id FROM brands ORDER BY id ASC LIMIT 1`).get() as { id: number }).id;
    const defaultSize = (db.prepare(`SELECT id FROM product_sizes WHERE label = 'M'`).get() as { id: number } | undefined)?.id || 1;
    const defaultCol = (db.prepare(`SELECT id FROM product_colours LIMIT 1`).get() as { id: number } | undefined)?.id || 1;

    let created = 0;
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const r of rows) {
        if (!r.name?.trim() || !r.sku_prefix?.trim()) continue;
        const catRow = r.category
          ? (db.prepare(`SELECT id FROM categories WHERE LOWER(name) = LOWER(?)`).get(r.category.trim()) as { id: number } | undefined)
          : undefined;
        const brandRow = r.brand
          ? (db.prepare(`SELECT id FROM brands WHERE LOWER(name) = LOWER(?)`).get(r.brand.trim()) as { id: number } | undefined)
          : undefined;
        const mrp = Math.max(1, Number(r.base_price) || 1999);
        const price = Math.max(1, Math.min(mrp, Number(r.selling_price) || mrp));
        const disc = Math.round(((mrp - price) / mrp) * 100);
        const slug = `${r.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${Date.now().toString(36).slice(-4)}`;
        const pRes = db
          .prepare(
            `INSERT INTO products (sku_prefix, name, slug, description, category_id, brand_id, base_price, selling_price, discount_pct, fabric, occasion, active, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'published')`
          )
          .run(
            r.sku_prefix.trim().toUpperCase(),
            r.name.trim(),
            slug,
            `Imported FEXO product: ${r.name.trim()}`,
            catRow?.id || defaultCat,
            brandRow?.id || defaultBrand,
            mrp,
            price,
            disc,
            r.fabric || '100% Cotton',
            r.occasion || 'Casual wear'
          );
        const prodId = Number(pRes.lastInsertRowid);
        db.prepare(`INSERT INTO product_images (product_id, url, svg_type, angle_label, sort_order) VALUES (?, '', 'tee', 'Studio Front', 1)`).run(prodId);
        const vr = db.prepare(`INSERT INTO product_variants (product_id, sku, size_id, colour_id) VALUES (?, ?, ?, ?)`).run(prodId, `${r.sku_prefix.trim().toUpperCase()}-M`, defaultSize, defaultCol);
        db.prepare(`INSERT INTO inventory (variant_id, stock_on_hand, reserved_stock) VALUES (?, ?, 0)`).run(Number(vr.lastInsertRowid), Math.max(0, Number(r.stock) || 12));
        created++;
      }
      db.exec('COMMIT');
      logActivity(req.user, 'bulk_csv', 'products', `Imported ${created} product(s) via bulk CSV upload`);
      res.status(201).json({ ok: true, created });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: err instanceof Error ? err.message : 'CSV import failed.' });
    }
  });

  // ---------------------------------------------------------------------------
  // CATEGORIES, BRANDS & COLLECTIONS
  // ---------------------------------------------------------------------------
  router.put('/admin/categories/:id', requirePermission('categories', 'edit'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const { name, description, imageUrl, sortOrder, isNav, seoTitle, seoDescription, active } = req.body as Record<string, unknown>;
    getDb()
      .prepare(
        `UPDATE categories SET name = ?, description = ?, image_url = ?, sort_order = ?, is_nav = ?, seo_title = ?, seo_description = ?, active = ? WHERE id = ?`
      )
      .run(
        String(name || '').trim().toUpperCase(),
        String(description || ''),
        sanitizeUrl(String(imageUrl || ''), ''),
        Number(sortOrder ?? 0),
        isNav === false ? 0 : 1,
        String(seoTitle || ''),
        String(seoDescription || ''),
        active === false ? 0 : 1,
        id
      );
    logActivity(req.user, 'edit', 'categories', `Updated category #${id}`);
    res.json({ ok: true });
  });

  router.delete('/admin/categories/:id', requirePermission('categories', 'delete'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const refs = (db.prepare(`SELECT COUNT(*) as cnt FROM products WHERE category_id = ?`).get(id) as { cnt: number }).cnt;
    if (refs === 0) {
      db.prepare(`DELETE FROM categories WHERE id = ?`).run(id);
      logActivity(req.user, 'delete', 'categories', `Deleted category #${id}`);
      res.json({ ok: true, mode: 'deleted' });
    } else {
      db.prepare(`UPDATE categories SET active = 0, is_nav = 0 WHERE id = ?`).run(id);
      logActivity(req.user, 'delete', 'categories', `Disabled category #${id} (has ${refs} products)`);
      res.json({ ok: true, mode: 'disabled' });
    }
  });

  router.post('/admin/categories/bulk', requirePermission('categories', 'edit'), (req: AuthRequest, res) => {
    const { ids, action } = req.body as { ids?: number[]; action?: 'activate' | 'disable' | 'delete' };
    const cleanIds = Array.isArray(ids) ? ids.map(Number).filter((n) => n > 0) : [];
    if (cleanIds.length === 0 || !action) {
      res.status(400).json({ error: 'Select at least one category and action.' });
      return;
    }
    if (action === 'delete' && !hasAdminPermission(req.user!, 'categories', 'delete')) {
      res.status(403).json({ error: 'Permission denied: cannot delete categories.' });
      return;
    }
    const db = getDb();
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const id of cleanIds) {
        if (action === 'activate') db.prepare(`UPDATE categories SET active = 1 WHERE id = ?`).run(id);
        else if (action === 'disable') db.prepare(`UPDATE categories SET active = 0, is_nav = 0 WHERE id = ?`).run(id);
        else if (action === 'delete') {
          const refs = (db.prepare(`SELECT COUNT(*) as cnt FROM products WHERE category_id = ?`).get(id) as { cnt: number }).cnt;
          if (refs === 0) db.prepare(`DELETE FROM categories WHERE id = ?`).run(id);
          else db.prepare(`UPDATE categories SET active = 0, is_nav = 0 WHERE id = ?`).run(id);
        }
      }
      db.exec('COMMIT');
      logActivity(req.user, 'bulk_edit', 'categories', `Executed bulk "${action}" on ${cleanIds.length} categories`);
      res.json({ ok: true, count: cleanIds.length });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Bulk action failed.' });
    }
  });

  router.delete('/admin/subcategories/:id', requirePermission('categories', 'delete'), (req, res) => {
    getDb().prepare(`DELETE FROM subcategories WHERE id = ?`).run(Number(req.params.id));
    res.json({ ok: true });
  });

  router.delete('/admin/brands/:id', requirePermission('brands', 'delete'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const refs = (db.prepare(`SELECT COUNT(*) as cnt FROM products WHERE brand_id = ?`).get(id) as { cnt: number }).cnt;
    if (refs === 0) {
      db.prepare(`DELETE FROM brands WHERE id = ?`).run(id);
      logActivity(req.user, 'delete', 'brands', `Deleted brand #${id}`);
      res.json({ ok: true, mode: 'deleted' });
    } else {
      db.prepare(`UPDATE brands SET active = 0 WHERE id = ?`).run(id);
      logActivity(req.user, 'delete', 'brands', `Unpublished brand #${id} (has ${refs} products)`);
      res.json({ ok: true, mode: 'disabled' });
    }
  });

  router.post('/admin/brands/bulk', requirePermission('brands', 'edit'), (req: AuthRequest, res) => {
    const { ids, action } = req.body as { ids?: number[]; action?: 'activate' | 'disable' | 'feature' | 'unfeature' | 'delete' };
    const cleanIds = Array.isArray(ids) ? ids.map(Number).filter((n) => n > 0) : [];
    if (cleanIds.length === 0 || !action) {
      res.status(400).json({ error: 'Select at least one brand and action.' });
      return;
    }
    if (action === 'delete' && !hasAdminPermission(req.user!, 'brands', 'delete')) {
      res.status(403).json({ error: 'Permission denied: cannot delete brands.' });
      return;
    }
    const db = getDb();
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const id of cleanIds) {
        if (action === 'activate') db.prepare(`UPDATE brands SET active = 1 WHERE id = ?`).run(id);
        else if (action === 'disable') db.prepare(`UPDATE brands SET active = 0 WHERE id = ?`).run(id);
        else if (action === 'feature') db.prepare(`UPDATE brands SET featured = 1 WHERE id = ?`).run(id);
        else if (action === 'unfeature') db.prepare(`UPDATE brands SET featured = 0 WHERE id = ?`).run(id);
        else if (action === 'delete') {
          const refs = (db.prepare(`SELECT COUNT(*) as cnt FROM products WHERE brand_id = ?`).get(id) as { cnt: number }).cnt;
          if (refs === 0) db.prepare(`DELETE FROM brands WHERE id = ?`).run(id);
          else db.prepare(`UPDATE brands SET active = 0 WHERE id = ?`).run(id);
        }
      }
      db.exec('COMMIT');
      logActivity(req.user, 'bulk_edit', 'brands', `Executed bulk "${action}" on ${cleanIds.length} brands`);
      res.json({ ok: true, count: cleanIds.length });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Bulk action failed.' });
    }
  });

  router.get('/admin/collections', requirePermission('collections', 'view'), (_req, res) => {
    const db = getDb();
    const collections = db.prepare(`SELECT * FROM collections ORDER BY sort_order ASC, id DESC`).all() as Array<{ id: number }>;
    const mappings = db.prepare(`SELECT collection_id, product_id FROM collection_products`).all() as Array<{
      collection_id: number;
      product_id: number;
    }>;
    res.json({
      collections: collections.map((c) => ({
        ...c,
        productIds: mappings.filter((m) => m.collection_id === c.id).map((m) => m.product_id),
      })),
    });
  });

  router.post('/admin/collections', requirePermission('collections', 'create'), (req: AuthRequest, res) => {
    const b = req.body as Record<string, unknown>;
    if (!String(b.name || '').trim()) {
      res.status(400).json({ error: 'Collection name required.' });
      return;
    }
    const slug = String(b.slug || b.name).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const db = getDb();
    const r = db
      .prepare(
        `INSERT INTO collections (name, slug, collection_type, description, banner_image, cta_label, target_url, seo_title, seo_description, visible_from, visible_until, sort_order, active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        String(b.name).trim(),
        slug,
        String(b.collection_type || 'featured'),
        String(b.description || ''),
        sanitizeUrl(String(b.banner_image || ''), ''),
        String(b.cta_label || 'Explore Collection'),
        sanitizeUrl(String(b.target_url || `/collection/${slug}`)),
        String(b.seo_title || ''),
        String(b.seo_description || ''),
        String(b.visible_from || ''),
        String(b.visible_until || ''),
        Number(b.sort_order || 1),
        b.active === false ? 0 : 1
      );
    const collId = Number(r.lastInsertRowid);
    if (Array.isArray(b.productIds)) {
      const ins = db.prepare(`INSERT OR IGNORE INTO collection_products (collection_id, product_id, sort_order) VALUES (?, ?, ?)`);
      b.productIds.forEach((pid, idx) => ins.run(collId, Number(pid), idx + 1));
    }
    logActivity(req.user, 'create', 'collections', `Created collection "${String(b.name).trim()}"`, 'collections', String(collId));
    res.status(201).json({ id: collId });
  });

  router.put('/admin/collections/:id', requirePermission('collections', 'edit'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const b = req.body as Record<string, unknown>;
    const db = getDb();
    db.prepare(
      `UPDATE collections SET name = ?, collection_type = ?, description = ?, banner_image = ?, cta_label = ?, target_url = ?, seo_title = ?, seo_description = ?, visible_from = ?, visible_until = ?, active = ? WHERE id = ?`
    ).run(
      String(b.name || '').trim(),
      String(b.collection_type || 'featured'),
      String(b.description || ''),
      sanitizeUrl(String(b.banner_image || ''), ''),
      String(b.cta_label || 'Explore Collection'),
      sanitizeUrl(String(b.target_url || '')),
      String(b.seo_title || ''),
      String(b.seo_description || ''),
      String(b.visible_from || ''),
      String(b.visible_until || ''),
      b.active === false ? 0 : 1,
      id
    );
    if (Array.isArray(b.productIds)) {
      db.prepare(`DELETE FROM collection_products WHERE collection_id = ?`).run(id);
      const ins = db.prepare(`INSERT OR IGNORE INTO collection_products (collection_id, product_id, sort_order) VALUES (?, ?, ?)`);
      b.productIds.forEach((pid, idx) => ins.run(id, Number(pid), idx + 1));
    }
    logActivity(req.user, 'edit', 'collections', `Updated collection #${id}`);
    res.json({ ok: true });
  });

  router.delete('/admin/collections/:id', requirePermission('collections', 'delete'), (req: AuthRequest, res) => {
    getDb().prepare(`DELETE FROM collections WHERE id = ?`).run(Number(req.params.id));
    logActivity(req.user, 'delete', 'collections', `Deleted collection #${req.params.id}`);
    res.json({ ok: true });
  });

  router.post('/admin/collections/bulk', requirePermission('collections', 'edit'), (req: AuthRequest, res) => {
    const { ids, action } = req.body as { ids?: number[]; action?: 'publish' | 'unpublish' | 'delete' };
    const cleanIds = Array.isArray(ids) ? ids.map(Number).filter((n) => n > 0) : [];
    if (cleanIds.length === 0 || !action) {
      res.status(400).json({ error: 'Select at least one collection and action.' });
      return;
    }
    if (action === 'delete' && !hasAdminPermission(req.user!, 'collections', 'delete')) {
      res.status(403).json({ error: 'Permission denied: cannot delete collections.' });
      return;
    }
    const db = getDb();
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const id of cleanIds) {
        if (action === 'publish') db.prepare(`UPDATE collections SET active = 1 WHERE id = ?`).run(id);
        else if (action === 'unpublish') db.prepare(`UPDATE collections SET active = 0 WHERE id = ?`).run(id);
        else if (action === 'delete') db.prepare(`DELETE FROM collections WHERE id = ?`).run(id);
      }
      db.exec('COMMIT');
      logActivity(req.user, 'bulk_edit', 'collections', `Executed bulk "${action}" on ${cleanIds.length} collections`);
      res.json({ ok: true, count: cleanIds.length });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Bulk action failed.' });
    }
  });

  // ---------------------------------------------------------------------------
  // MEDIA LIBRARY (UPLOAD WITH PATH CONFINEMENT + USAGE TRACKING)
  // ---------------------------------------------------------------------------
  router.get('/admin/media', requirePermission('media', 'view'), (_req, res) => {
    const rows = getDb().prepare(`SELECT * FROM media_library ORDER BY id DESC`).all() as Array<Record<string, unknown>>;
    const enriched = rows.map((m) => ({
      ...m,
      usedIn: findMediaUsages(String(m.url)),
    }));
    res.json({ media: enriched });
  });

  router.post('/admin/media/upload', requirePermission('media', 'create'), (req: AuthRequest, res) => {
    const { filename, title, dataBase64, url, mobileUrl = '', mediaType = 'image', folder = 'General', altText = '' } =
      req.body as Record<string, string>;

    let finalUrl = url ? sanitizeUrl(url, '') : '';
    let mimeType = mediaType === 'video' ? 'video/mp4' : 'image/png';
    let fileSize = 0;
    let storedFilename = filename || `asset_${Date.now()}`;

    if (dataBase64 && dataBase64.startsWith('data:')) {
      const match = dataBase64.match(/^data:([^;]+);base64,(.+)$/);
      if (!match) {
        res.status(400).json({ error: 'Invalid base64 media payload.' });
        return;
      }
      mimeType = match[1];
      if (!mimeType.startsWith('image/') && !mimeType.startsWith('video/')) {
        res.status(400).json({ error: 'Only image and video uploads are supported.' });
        return;
      }
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length > 8 * 1024 * 1024) {
        res.status(400).json({ error: 'File exceeds 8 MB upload limit.' });
        return;
      }
      fileSize = buffer.length;
      storedFilename = sanitizeUploadFilename(filename || `upload.${mimeType.split('/')[1] || 'png'}`);
      const targetPath = resolveUploadPath(storedFilename);
      fs.writeFileSync(targetPath, buffer);
      finalUrl = `/uploads/${storedFilename}`;
    }

    if (!finalUrl) {
      res.status(400).json({ error: 'Provide either a file upload or a valid media URL.' });
      return;
    }

    const r = getDb()
      .prepare(
        `INSERT INTO media_library (filename, title, url, mobile_url, media_type, mime_type, file_size, folder, alt_text)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        storedFilename,
        (title || storedFilename).trim(),
        finalUrl,
        sanitizeUrl(mobileUrl, ''),
        mimeType.startsWith('video/') || mediaType === 'video' ? 'video' : 'image',
        mimeType,
        fileSize,
        folder || 'General',
        altText || ''
      );
    logActivity(req.user, 'upload', 'media', `Uploaded media asset "${title || storedFilename}"`, 'media_library', String(r.lastInsertRowid));
    res.status(201).json({ id: Number(r.lastInsertRowid), url: finalUrl });
  });

  router.put('/admin/media/:id', requirePermission('media', 'edit'), (req, res) => {
    const { title, folder, alt_text, mobile_url } = req.body as Record<string, string>;
    getDb()
      .prepare(`UPDATE media_library SET title = ?, folder = ?, alt_text = ?, mobile_url = ? WHERE id = ?`)
      .run((title || '').trim(), folder || 'General', alt_text || '', sanitizeUrl(mobile_url || '', ''), Number(req.params.id));
    res.json({ ok: true });
  });

  router.delete('/admin/media/:id', requirePermission('media', 'delete'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const asset = db.prepare(`SELECT * FROM media_library WHERE id = ?`).get(id) as { id: number; url: string; title: string } | undefined;
    if (!asset) {
      res.status(404).json({ error: 'Media asset not found.' });
      return;
    }
    const usages = findMediaUsages(asset.url);
    if (usages.length > 0 && req.query.force !== 'true') {
      res.status(409).json({
        error: `Asset is currently used in: ${usages.join(', ')}. Unlink references before deleting.`,
        usages,
      });
      return;
    }
    db.prepare(`DELETE FROM media_library WHERE id = ?`).run(id);
    logActivity(req.user, 'delete', 'media', `Deleted media asset "${asset.title}"`);
    res.json({ ok: true });
  });

  router.post('/admin/media/bulk', requirePermission('media', 'edit'), (req: AuthRequest, res) => {
    const { ids, action, folder, force } = req.body as { ids?: number[]; action?: 'move_folder' | 'delete'; folder?: string; force?: boolean };
    const cleanIds = Array.isArray(ids) ? ids.map(Number).filter((n) => n > 0) : [];
    if (cleanIds.length === 0 || !action) {
      res.status(400).json({ error: 'Select at least one media asset and action.' });
      return;
    }
    if (action === 'delete' && !hasAdminPermission(req.user!, 'media', 'delete')) {
      res.status(403).json({ error: 'Permission denied: cannot delete media.' });
      return;
    }
    const db = getDb();
    let skipped = 0;
    let processed = 0;
    for (const id of cleanIds) {
      if (action === 'move_folder') {
        db.prepare(`UPDATE media_library SET folder = ? WHERE id = ?`).run((folder || 'General').trim() || 'General', id);
        processed++;
      } else if (action === 'delete') {
        const asset = db.prepare(`SELECT url FROM media_library WHERE id = ?`).get(id) as { url: string } | undefined;
        if (!asset) continue;
        const usages = findMediaUsages(asset.url);
        if (usages.length > 0 && !force) {
          skipped++;
          continue;
        }
        db.prepare(`DELETE FROM media_library WHERE id = ?`).run(id);
        processed++;
      }
    }
    logActivity(req.user, 'bulk_edit', 'media', `Executed bulk "${action}" on ${processed} media assets`);
    res.json({ ok: true, processed, skipped });
  });

  // ---------------------------------------------------------------------------
  // CONTENT & PAGES MANAGEMENT
  // ---------------------------------------------------------------------------
  router.get('/admin/pages', requirePermission('pages', 'view'), (_req, res) => {
    res.json({ pages: getDb().prepare(`SELECT * FROM website_pages ORDER BY id ASC`).all() });
  });

  router.post('/admin/pages', requirePermission('pages', 'create'), (req: AuthRequest, res) => {
    const b = req.body as Record<string, string>;
    if (!b.title?.trim()) {
      res.status(400).json({ error: 'Page title is required.' });
      return;
    }
    const slug = (b.slug || b.title).trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
    const r = getDb()
      .prepare(
        `INSERT INTO website_pages (title, slug, hero_subtitle, hero_image, content_html, cta_label, cta_href, seo_title, seo_description, og_image, status, scheduled_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        b.title.trim(),
        slug,
        b.hero_subtitle || '',
        sanitizeUrl(b.hero_image || '', ''),
        sanitizeHtml(b.content_html || ''),
        b.cta_label || '',
        sanitizeUrl(b.cta_href || '', ''),
        b.seo_title || `${b.title.trim()} | FEXO`,
        b.seo_description || '',
        sanitizeUrl(b.og_image || '', ''),
        b.status === 'draft' ? 'draft' : 'published',
        b.scheduled_at || ''
      );
    logActivity(req.user, 'create', 'pages', `Created page "${b.title.trim()}" (/${slug})`, 'website_pages', String(r.lastInsertRowid));
    res.status(201).json({ id: Number(r.lastInsertRowid), slug });
  });

  router.put('/admin/pages/:id', requirePermission('pages', 'edit'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const b = req.body as Record<string, string>;
    const slug = (b.slug || b.title || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
    getDb()
      .prepare(
        `UPDATE website_pages SET title = ?, slug = ?, hero_subtitle = ?, hero_image = ?, content_html = ?,
         cta_label = ?, cta_href = ?, seo_title = ?, seo_description = ?, og_image = ?, status = ?, scheduled_at = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        (b.title || '').trim(),
        slug,
        b.hero_subtitle || '',
        sanitizeUrl(b.hero_image || '', ''),
        sanitizeHtml(b.content_html || ''),
        b.cta_label || '',
        sanitizeUrl(b.cta_href || '', ''),
        b.seo_title || '',
        b.seo_description || '',
        sanitizeUrl(b.og_image || '', ''),
        b.status === 'draft' ? 'draft' : 'published',
        b.scheduled_at || '',
        id
      );
    logActivity(req.user, 'edit', 'pages', `Updated page "${b.title || slug}"`, 'website_pages', String(id));
    res.json({ ok: true });
  });

  router.delete('/admin/pages/:id', requirePermission('pages', 'delete'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    getDb().prepare(`DELETE FROM website_pages WHERE id = ?`).run(id);
    logActivity(req.user, 'delete', 'pages', `Deleted page #${id}`);
    res.json({ ok: true });
  });

  router.post('/admin/pages/bulk', requirePermission('pages', 'edit'), (req: AuthRequest, res) => {
    const { ids, action } = req.body as { ids?: number[]; action?: 'publish' | 'draft' | 'delete' };
    const cleanIds = Array.isArray(ids) ? ids.map(Number).filter((n) => n > 0) : [];
    if (cleanIds.length === 0 || !action) {
      res.status(400).json({ error: 'Select at least one page and action.' });
      return;
    }
    if (action === 'delete' && !hasAdminPermission(req.user!, 'pages', 'delete')) {
      res.status(403).json({ error: 'Permission denied: cannot delete pages.' });
      return;
    }
    const db = getDb();
    let processed = 0;
    let skippedSystem = 0;
    for (const id of cleanIds) {
      if (action === 'publish') {
        db.prepare(`UPDATE website_pages SET status = 'published', updated_at = datetime('now') WHERE id = ?`).run(id);
        processed++;
      } else if (action === 'draft') {
        db.prepare(`UPDATE website_pages SET status = 'draft', updated_at = datetime('now') WHERE id = ?`).run(id);
        processed++;
      } else if (action === 'delete') {
        const pg = db.prepare(`SELECT is_system FROM website_pages WHERE id = ?`).get(id) as { is_system: number } | undefined;
        if (pg?.is_system) {
          skippedSystem++;
          continue;
        }
        db.prepare(`DELETE FROM website_pages WHERE id = ?`).run(id);
        processed++;
      }
    }
    logActivity(req.user, 'bulk_edit', 'pages', `Executed bulk "${action}" on ${processed} pages`);
    res.json({ ok: true, processed, skippedSystem });
  });

  // ---------------------------------------------------------------------------
  // REVIEWS, CUSTOMERS, COUPONS, SEO, EMAILS, SETTINGS, ROLES & LOGS
  // ---------------------------------------------------------------------------
  router.get('/admin/reviews', requirePermission('reviews', 'view'), (_req, res) => {
    const rows = getDb()
      .prepare(
        `SELECT pr.*, p.name as product_name, p.slug as product_slug
         FROM product_reviews pr JOIN products p ON p.id = pr.product_id
         ORDER BY pr.created_at DESC`
      )
      .all();
    res.json({ reviews: rows });
  });

  router.patch('/admin/reviews/:id', requirePermission('reviews', 'edit'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const { status, rating, title, comment, reviewer_name } = req.body as {
      status?: 'published' | 'hidden';
      rating?: number;
      title?: string;
      comment?: string;
      reviewer_name?: string;
    };
    const db = getDb();
    const existing = db.prepare(`SELECT * FROM product_reviews WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Review not found.' });
      return;
    }
    const nextRating = rating !== undefined ? Math.min(5, Math.max(1, Math.round(Number(rating) || 5))) : Number(existing.rating);
    const nextStatus = status !== undefined ? (status === 'hidden' ? 'hidden' : 'published') : String(existing.status || 'published');
    db.prepare(`UPDATE product_reviews SET status = ?, rating = ?, title = ?, comment = ?, reviewer_name = ? WHERE id = ?`).run(
      nextStatus,
      nextRating,
      title !== undefined ? String(title).trim() : String(existing.title || ''),
      comment !== undefined ? String(comment).trim() : String(existing.comment || ''),
      reviewer_name !== undefined ? String(reviewer_name).trim() : String(existing.reviewer_name || ''),
      id
    );
    logActivity(req.user, 'moderate', 'reviews', `Updated review #${id}`);
    res.json({ ok: true });
  });

  router.delete('/admin/reviews/:id', requirePermission('reviews', 'delete'), (req: AuthRequest, res) => {
    getDb().prepare(`DELETE FROM product_reviews WHERE id = ?`).run(Number(req.params.id));
    logActivity(req.user, 'delete', 'reviews', `Deleted review #${req.params.id}`);
    res.json({ ok: true });
  });

  router.post('/admin/reviews/bulk', requirePermission('reviews', 'edit'), (req: AuthRequest, res) => {
    const { ids, action } = req.body as { ids?: number[]; action?: 'publish' | 'hide' | 'delete' };
    const cleanIds = Array.isArray(ids) ? ids.map(Number).filter((n) => n > 0) : [];
    if (cleanIds.length === 0 || !action) {
      res.status(400).json({ error: 'Select at least one review and action.' });
      return;
    }
    if (action === 'delete' && !hasAdminPermission(req.user!, 'reviews', 'delete')) {
      res.status(403).json({ error: 'Permission denied: cannot delete reviews.' });
      return;
    }
    const db = getDb();
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const id of cleanIds) {
        if (action === 'publish') db.prepare(`UPDATE product_reviews SET status = 'published' WHERE id = ?`).run(id);
        else if (action === 'hide') db.prepare(`UPDATE product_reviews SET status = 'hidden' WHERE id = ?`).run(id);
        else if (action === 'delete') db.prepare(`DELETE FROM product_reviews WHERE id = ?`).run(id);
      }
      db.exec('COMMIT');
      logActivity(req.user, 'bulk_edit', 'reviews', `Executed bulk "${action}" on ${cleanIds.length} reviews`);
      res.json({ ok: true, count: cleanIds.length });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Bulk action failed.' });
    }
  });

  router.get('/admin/customers/:id', requirePermission('customers', 'view'), (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const customer = db
      .prepare(`SELECT u.id, u.email, u.full_name, u.phone, u.status, u.created_at, cp.loyalty_tier, cp.preferred_size FROM users u LEFT JOIN customer_profiles cp ON cp.user_id = u.id WHERE u.id = ?`)
      .get(id);
    const addresses = db.prepare(`SELECT * FROM addresses WHERE user_id = ?`).all(id);
    const orders = db.prepare(`SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC`).all(id);
    res.json({ customer, addresses, orders });
  });

  router.patch('/admin/customers/:id', requirePermission('customers', 'edit'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const { full_name, email, phone, status, loyalty_tier, preferred_size } = req.body as {
      full_name?: string;
      email?: string;
      phone?: string;
      status?: string;
      loyalty_tier?: string;
      preferred_size?: string;
    };
    const db = getDb();
    const existing = db.prepare(`SELECT id, email, full_name, phone, status FROM users WHERE id = ?`).get(id) as
      | { id: number; email: string; full_name: string; phone: string; status: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }
    const nextEmail = email !== undefined ? email.trim().toLowerCase() : existing.email;
    const nextName = full_name !== undefined ? full_name.trim() : existing.full_name;
    const nextPhone = phone !== undefined ? phone.trim() : existing.phone;
    const nextStatus = status !== undefined ? (status === 'blocked' ? 'blocked' : 'active') : existing.status;

    try {
      db.prepare(`UPDATE users SET full_name = ?, email = ?, phone = ?, status = ? WHERE id = ?`).run(
        nextName || existing.full_name,
        nextEmail || existing.email,
        nextPhone,
        nextStatus,
        id
      );
    } catch {
      res.status(409).json({ error: 'Email already belongs to another customer.' });
      return;
    }

    if (loyalty_tier !== undefined || preferred_size !== undefined) {
      const prof = db.prepare(`SELECT loyalty_tier, preferred_size FROM customer_profiles WHERE user_id = ?`).get(id) as
        | { loyalty_tier: string; preferred_size: string }
        | undefined;
      if (prof) {
        db.prepare(`UPDATE customer_profiles SET loyalty_tier = ?, preferred_size = ? WHERE user_id = ?`).run(
          loyalty_tier ?? prof.loyalty_tier,
          preferred_size ?? prof.preferred_size,
          id
        );
      } else {
        db.prepare(`INSERT INTO customer_profiles (user_id, loyalty_tier, preferred_size) VALUES (?, ?, ?)`).run(
          id,
          loyalty_tier || 'Silver',
          preferred_size || 'M'
        );
      }
    }
    logActivity(req.user, 'edit', 'customers', `Updated customer #${id}`);
    res.json({ ok: true });
  });

  router.delete('/admin/customers/:id', requirePermission('customers', 'delete'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    getDb().prepare(`DELETE FROM users WHERE id = ?`).run(id);
    logActivity(req.user, 'delete', 'customers', `Deleted customer #${id}`);
    res.json({ ok: true });
  });

  router.post('/admin/customers/bulk', requirePermission('customers', 'edit'), (req: AuthRequest, res) => {
    const { ids, action, value } = req.body as { ids?: number[]; action?: 'activate' | 'block' | 'tier' | 'delete'; value?: string };
    const cleanIds = Array.isArray(ids) ? ids.map(Number).filter((n) => n > 0) : [];
    if (cleanIds.length === 0 || !action) {
      res.status(400).json({ error: 'Select at least one customer and action.' });
      return;
    }
    if (action === 'delete' && !hasAdminPermission(req.user!, 'customers', 'delete')) {
      res.status(403).json({ error: 'Permission denied: cannot delete customers.' });
      return;
    }
    const db = getDb();
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const id of cleanIds) {
        if (action === 'activate') db.prepare(`UPDATE users SET status = 'active' WHERE id = ?`).run(id);
        else if (action === 'block') db.prepare(`UPDATE users SET status = 'blocked' WHERE id = ?`).run(id);
        else if (action === 'tier' && value) {
          db.prepare(
            `INSERT INTO customer_profiles (user_id, loyalty_tier) VALUES (?, ?)
             ON CONFLICT(user_id) DO UPDATE SET loyalty_tier = excluded.loyalty_tier`
          ).run(id, value);
        } else if (action === 'delete') {
          db.prepare(`DELETE FROM users WHERE id = ?`).run(id);
        }
      }
      db.exec('COMMIT');
      logActivity(req.user, 'bulk_edit', 'customers', `Executed bulk "${action}" on ${cleanIds.length} customers`);
      res.json({ ok: true, count: cleanIds.length });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Bulk action failed.' });
    }
  });

  router.put('/admin/orders/:id', requirePermission('orders', 'edit'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const { orderStatus, paymentStatus, trackingCode, guestEmail, address } = req.body as {
      orderStatus?: string;
      paymentStatus?: string;
      trackingCode?: string;
      guestEmail?: string;
      address?: Record<string, unknown>;
    };
    const db = getDb();
    const existing = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const nextAddressJson = address ? JSON.stringify(address) : String(existing.address_snapshot_json || '{}');
    db.prepare(
      `UPDATE orders SET order_status = ?, payment_status = ?, tracking_code = ?, guest_email = ?, address_snapshot_json = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(
      orderStatus || String(existing.order_status),
      paymentStatus || String(existing.payment_status),
      trackingCode !== undefined ? trackingCode.trim() : String(existing.tracking_code || ''),
      guestEmail !== undefined ? guestEmail.trim() : String(existing.guest_email || ''),
      nextAddressJson,
      id
    );
    logActivity(req.user, 'edit', 'orders', `Updated order #${id}`);
    res.json({ ok: true });
  });

  router.delete('/admin/orders/:id', requirePermission('orders', 'delete'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    getDb().prepare(`DELETE FROM orders WHERE id = ?`).run(id);
    logActivity(req.user, 'delete', 'orders', `Deleted order #${id}`);
    res.json({ ok: true });
  });

  router.post('/admin/orders/bulk', requirePermission('orders', 'edit'), (req: AuthRequest, res) => {
    const { ids, action, value } = req.body as { ids?: number[]; action?: 'status' | 'delete'; value?: string };
    const cleanIds = Array.isArray(ids) ? ids.map(Number).filter((n) => n > 0) : [];
    if (cleanIds.length === 0 || !action) {
      res.status(400).json({ error: 'Select at least one order and action.' });
      return;
    }
    if (action === 'delete' && !hasAdminPermission(req.user!, 'orders', 'delete')) {
      res.status(403).json({ error: 'Permission denied: cannot delete orders.' });
      return;
    }
    const db = getDb();
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const id of cleanIds) {
        if (action === 'status' && value) {
          db.prepare(`UPDATE orders SET order_status = ?, updated_at = datetime('now') WHERE id = ?`).run(value, id);
        } else if (action === 'delete') {
          db.prepare(`DELETE FROM orders WHERE id = ?`).run(id);
        }
      }
      db.exec('COMMIT');
      logActivity(req.user, 'bulk_edit', 'orders', `Executed bulk "${action}" on ${cleanIds.length} orders`);
      res.json({ ok: true, count: cleanIds.length });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Bulk action failed.' });
    }
  });

  router.put('/admin/inventory/:variantId', requirePermission('inventory', 'edit'), (req: AuthRequest, res) => {
    const variantId = Number(req.params.variantId);
    const { stock_on_hand, low_stock_threshold, reason } = req.body as {
      stock_on_hand?: number;
      low_stock_threshold?: number;
      reason?: string;
    };
    const db = getDb();
    const inv = db.prepare(`SELECT stock_on_hand, low_stock_threshold FROM inventory WHERE variant_id = ?`).get(variantId) as
      | { stock_on_hand: number; low_stock_threshold: number }
      | undefined;
    if (!inv) {
      res.status(404).json({ error: 'Inventory record not found.' });
      return;
    }
    const nextStock = stock_on_hand !== undefined ? Math.max(0, Number(stock_on_hand)) : inv.stock_on_hand;
    const nextThresh = low_stock_threshold !== undefined ? Math.max(0, Number(low_stock_threshold)) : inv.low_stock_threshold;
    const delta = nextStock - inv.stock_on_hand;
    db.prepare(`UPDATE inventory SET stock_on_hand = ?, low_stock_threshold = ?, updated_at = datetime('now') WHERE variant_id = ?`).run(
      nextStock,
      nextThresh,
      variantId
    );
    if (delta !== 0) {
      db.prepare(`INSERT INTO inventory_adjustments (variant_id, delta, reason, adjusted_by) VALUES (?, ?, ?, ?)`).run(
        variantId,
        delta,
        reason || 'Manual admin edit',
        req.user?.email || 'admin'
      );
    }
    logActivity(req.user, 'edit', 'inventory', `Updated inventory for variant #${variantId}`);
    res.json({ ok: true });
  });

  router.post('/admin/inventory/bulk', requirePermission('inventory', 'edit'), (req: AuthRequest, res) => {
    const { variantIds, action, value, reason } = req.body as {
      variantIds?: number[];
      action?: 'set' | 'adjust' | 'zero';
      value?: number;
      reason?: string;
    };
    const cleanIds = Array.isArray(variantIds) ? variantIds.map(Number).filter((n) => n > 0) : [];
    if (cleanIds.length === 0 || !action) {
      res.status(400).json({ error: 'Select at least one variant and action.' });
      return;
    }
    const db = getDb();
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const vid of cleanIds) {
        const inv = db.prepare(`SELECT stock_on_hand FROM inventory WHERE variant_id = ?`).get(vid) as { stock_on_hand: number } | undefined;
        if (!inv) continue;
        const target =
          action === 'zero'
            ? 0
            : action === 'set'
              ? Math.max(0, Number(value) || 0)
              : Math.max(0, inv.stock_on_hand + (Number(value) || 0));
        const delta = target - inv.stock_on_hand;
        db.prepare(`UPDATE inventory SET stock_on_hand = ?, updated_at = datetime('now') WHERE variant_id = ?`).run(target, vid);
        if (delta !== 0) {
          db.prepare(`INSERT INTO inventory_adjustments (variant_id, delta, reason, adjusted_by) VALUES (?, ?, ?, ?)`).run(
            vid,
            delta,
            reason || `Bulk ${action}`,
            req.user?.email || 'admin'
          );
        }
      }
      db.exec('COMMIT');
      logActivity(req.user, 'bulk_edit', 'inventory', `Executed bulk "${action}" on ${cleanIds.length} variants`);
      res.json({ ok: true, count: cleanIds.length });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Bulk inventory update failed.' });
    }
  });

  router.put('/admin/coupons/:id', requirePermission('coupons', 'edit'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const b = req.body as Record<string, unknown>;
    getDb()
      .prepare(
        `UPDATE coupons SET code = ?, title = ?, discount_type = ?, discount_value = ?, min_order_amount = ?, max_discount = ?,
         scope_type = ?, scope_ids_json = ?, usage_limit = ?, starts_at = ?, expires_at = ?, active = ? WHERE id = ?`
      )
      .run(
        String(b.code || '').trim().toUpperCase(),
        String(b.title || '').trim(),
        b.discount_type === 'flat' ? 'flat' : 'percent',
        Number(b.discount_value || 10),
        Number(b.min_order_amount || 0),
        Number(b.max_discount || 0),
        String(b.scope_type || 'all'),
        JSON.stringify(b.scope_ids || []),
        Number(b.usage_limit || 0),
        String(b.starts_at || ''),
        String(b.expires_at || '2027-12-31'),
        b.active === false || b.active === 0 ? 0 : 1,
        id
      );
    logActivity(req.user, 'edit', 'coupons', `Updated coupon ${String(b.code || id)}`);
    res.json({ ok: true });
  });

  router.delete('/admin/coupons/:id', requirePermission('coupons', 'delete'), (req: AuthRequest, res) => {
    getDb().prepare(`DELETE FROM coupons WHERE id = ?`).run(Number(req.params.id));
    logActivity(req.user, 'delete', 'coupons', `Deleted coupon #${req.params.id}`);
    res.json({ ok: true });
  });

  router.post('/admin/coupons/bulk', requirePermission('coupons', 'edit'), (req: AuthRequest, res) => {
    const { ids, action } = req.body as { ids?: number[]; action?: 'activate' | 'deactivate' | 'delete' };
    const cleanIds = Array.isArray(ids) ? ids.map(Number).filter((n) => n > 0) : [];
    if (cleanIds.length === 0 || !action) {
      res.status(400).json({ error: 'Select at least one coupon and action.' });
      return;
    }
    if (action === 'delete' && !hasAdminPermission(req.user!, 'coupons', 'delete')) {
      res.status(403).json({ error: 'Permission denied: cannot delete coupons.' });
      return;
    }
    const db = getDb();
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const id of cleanIds) {
        if (action === 'activate') db.prepare(`UPDATE coupons SET active = 1 WHERE id = ?`).run(id);
        else if (action === 'deactivate') db.prepare(`UPDATE coupons SET active = 0 WHERE id = ?`).run(id);
        else if (action === 'delete') db.prepare(`DELETE FROM coupons WHERE id = ?`).run(id);
      }
      db.exec('COMMIT');
      logActivity(req.user, 'bulk_edit', 'coupons', `Executed bulk "${action}" on ${cleanIds.length} coupons`);
      res.json({ ok: true, count: cleanIds.length });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Bulk action failed.' });
    }
  });

  router.get('/admin/seo', requirePermission('seo', 'view'), (_req, res) => {
    const seo = getDb().prepare(`SELECT * FROM seo_settings WHERE state = 'draft'`).get() as Record<string, unknown>;
    res.json({
      seo: {
        ...seo,
        structuredData: parseJsonSafe(seo?.structured_data_json, {}),
        redirects: parseJsonSafe(seo?.redirects_json, []),
      },
    });
  });

  router.put('/admin/seo', requirePermission('seo', 'edit'), (req: AuthRequest, res) => {
    const b = req.body as Record<string, unknown>;
    getDb()
      .prepare(
        `UPDATE seo_settings SET site_title = ?, site_description = ?, favicon_url = ?, default_og_image = ?,
         canonical_url = ?, robots_txt = ?, structured_data_json = ?, redirects_json = ?, updated_at = datetime('now')
         WHERE state = 'draft'`
      )
      .run(
        String(b.site_title || ''),
        String(b.site_description || ''),
        sanitizeUrl(String(b.favicon_url || '/favicon.png')),
        sanitizeUrl(String(b.default_og_image || '')),
        sanitizeUrl(String(b.canonical_url || 'https://fexo.com')),
        String(b.robots_txt || ''),
        typeof b.structuredData === 'string' ? b.structuredData : JSON.stringify(b.structuredData || {}),
        JSON.stringify(b.redirects || [])
      );
    logActivity(req.user, 'edit', 'seo', 'Updated draft SEO configuration & redirects');
    res.json({ ok: true });
  });

  router.get('/admin/emails', requirePermission('emails', 'view'), (_req, res) => {
    res.json({ templates: getDb().prepare(`SELECT * FROM email_templates ORDER BY id ASC`).all() });
  });

  router.put('/admin/emails/:id', requirePermission('emails', 'edit'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const b = req.body as Record<string, unknown>;
    getDb()
      .prepare(
        `UPDATE email_templates SET subject = ?, heading = ?, body_html = ?, logo_url = ?, accent_color = ?, bg_color = ?, footer_note = ?, active = ?, updated_at = datetime('now') WHERE id = ?`
      )
      .run(
        String(b.subject || '').trim(),
        String(b.heading || '').trim(),
        sanitizeHtml(String(b.body_html || '')),
        sanitizeUrl(String(b.logo_url || '/assets/fexo-logo-dark.png')),
        String(b.accent_color || '#111111'),
        String(b.bg_color || '#F5F2EC'),
        String(b.footer_note || ''),
        b.active === false || b.active === 0 ? 0 : 1,
        id
      );
    logActivity(req.user, 'edit', 'emails', `Updated email template #${id}`);
    res.json({ ok: true });
  });

  router.post('/admin/emails/:id/test', requirePermission('emails', 'edit'), (req: AuthRequest, res) => {
    const { toEmail } = req.body as { toEmail?: string };
    const tpl = getDb().prepare(`SELECT name, subject FROM email_templates WHERE id = ?`).get(Number(req.params.id)) as
      | { name: string; subject: string }
      | undefined;
    if (!tpl) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }
    logActivity(req.user, 'test_email', 'emails', `Dispatched preview test of "${tpl.name}" to ${toEmail || req.user?.email}`);
    res.json({ ok: true, message: `Preview email "${tpl.subject}" queued for ${toEmail || req.user?.email}.` });
  });

  router.get('/admin/settings', requireAdmin, (_req, res) => {
    const rows = getDb()
      .prepare(`SELECT setting_group, setting_key, value_json FROM website_settings WHERE setting_group IN ('shipping', 'payment', 'tax', 'general')`)
      .all() as Array<{ setting_group: string; setting_key: string; value_json: string }>;
    const settings: Record<string, unknown> = {};
    for (const r of rows) settings[r.setting_key] = parseJsonSafe(r.value_json, {});
    // Never expose raw server gateway secrets — only masked availability booleans
    settings.gatewaySecrets = {
      razorpayKeyIdConfigured: Boolean(process.env.RAZORPAY_KEY_ID),
      razorpaySecretConfigured: Boolean(process.env.RAZORPAY_KEY_SECRET),
    };
    res.json({ settings });
  });

  router.put('/admin/settings/:key', requireAdmin, (req: AuthRequest, res) => {
    const key = String(req.params.key);
    const allowedMap: Record<string, string> = {
      shipping_config: 'shipping',
      payment_config: 'payment',
      tax_config: 'tax',
      general_config: 'general',
    };
    const moduleKey = allowedMap[key];
    if (!moduleKey) {
      res.status(400).json({ error: 'Unsupported settings key.' });
      return;
    }
    const permMod = moduleKey === 'payment' ? 'payments' : moduleKey;
    if (!hasAdminPermission(req.user!, permMod, 'edit')) {
      res.status(403).json({ error: `Permission denied for ${permMod} settings.` });
      return;
    }
    const bodyPayload = { ...((req.body || {}) as Record<string, unknown>) };
    if (key === 'general_config') {
      const supportEmail = String(bodyPayload.supportEmail ?? '').trim();
      const supportPhone = String(bodyPayload.supportPhone ?? '').trim();
      if (!isValidContactEmail(supportEmail)) {
        res.status(400).json({ error: 'Please enter a valid Support Email address.' });
        return;
      }
      if (!isValidContactPhone(supportPhone)) {
        res.status(400).json({ error: 'Please enter a valid Support Phone number (at least 5 digits).' });
        return;
      }
      bodyPayload.supportEmail = supportEmail;
      bodyPayload.supportPhone = supportPhone;
    }

    const db = getDb();
    db.prepare(
      `INSERT INTO website_settings (setting_group, setting_key, value_json, updated_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(setting_key) DO UPDATE SET value_json = excluded.value_json, updated_at = datetime('now')`
    ).run(moduleKey, key, JSON.stringify(bodyPayload));

    if (key === 'general_config') {
      db.prepare(
        `UPDATE footer_settings SET contact_email = ?, contact_phone = ?, updated_at = datetime('now')`
      ).run(String(bodyPayload.supportEmail ?? ''), String(bodyPayload.supportPhone ?? ''));
    }

    logActivity(req.user, 'edit', permMod, `Updated ${moduleKey} configuration`);
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // ROLES, PERMISSIONS & ADMIN USERS
  // ---------------------------------------------------------------------------
  router.get('/admin/roles', requirePermission('users', 'view'), (_req, res) => {
    const db = getDb();
    const roles = db.prepare(`SELECT * FROM admin_roles ORDER BY id ASC`).all() as Array<{ id: number }>;
    const perms = db.prepare(`SELECT * FROM admin_permissions`).all() as Array<{ role_id: number }>;
    const users = db
      .prepare(`SELECT au.id, au.email, au.full_name, au.role_id, ar.name as role_name, au.active, au.last_login_at, au.created_at FROM admin_users au JOIN admin_roles ar ON ar.id = au.role_id ORDER BY au.id ASC`)
      .all();
    res.json({
      roles: roles.map((r) => ({ ...r, permissions: perms.filter((p) => p.role_id === r.id) })),
      users,
      moduleKeys: ADMIN_MODULE_KEYS,
    });
  });

  router.put('/admin/roles/:id/permissions', requirePermission('users', 'edit'), (req: AuthRequest, res) => {
    const roleId = Number(req.params.id);
    if (roleId === 1) {
      res.status(400).json({ error: 'Super Admin permissions are locked.' });
      return;
    }
    const { permissions } = req.body as {
      permissions?: Array<{ module_key: string; can_view: boolean; can_create: boolean; can_edit: boolean; can_delete: boolean; can_publish: boolean }>;
    };
    if (!Array.isArray(permissions)) {
      res.status(400).json({ error: 'permissions array required.' });
      return;
    }
    const db = getDb();
    const stmt = db.prepare(
      `INSERT INTO admin_permissions (role_id, module_key, can_view, can_create, can_edit, can_delete, can_publish)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(role_id, module_key) DO UPDATE SET
         can_view = excluded.can_view, can_create = excluded.can_create, can_edit = excluded.can_edit,
         can_delete = excluded.can_delete, can_publish = excluded.can_publish`
    );
    for (const p of permissions) {
      stmt.run(roleId, p.module_key, p.can_view ? 1 : 0, p.can_create ? 1 : 0, p.can_edit ? 1 : 0, p.can_delete ? 1 : 0, p.can_publish ? 1 : 0);
    }
    logActivity(req.user, 'edit', 'users', `Updated RBAC permission matrix for role #${roleId}`);
    res.json({ ok: true });
  });

  router.post('/admin/users', requirePermission('users', 'create'), (req: AuthRequest, res) => {
    const { email, fullName, password, roleId } = req.body as { email?: string; fullName?: string; password?: string; roleId?: number };
    if (!email?.trim() || !fullName?.trim() || !password || password.length < 6 || !roleId) {
      res.status(400).json({ error: 'Valid name, email, role, and 6+ char password required.' });
      return;
    }
    try {
      const r = getDb()
        .prepare(`INSERT INTO admin_users (email, full_name, password_hash, role_id, active) VALUES (?, ?, ?, ?, 1)`)
        .run(email.trim().toLowerCase(), fullName.trim(), hashPassword(password), Number(roleId));
      logActivity(req.user, 'create', 'users', `Created admin user ${email.trim().toLowerCase()}`, 'admin_users', String(r.lastInsertRowid));
      res.status(201).json({ id: Number(r.lastInsertRowid) });
    } catch {
      res.status(409).json({ error: 'An admin user with this email already exists.' });
    }
  });

  router.patch('/admin/users/:id', requirePermission('users', 'edit'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const { fullName, email, password, roleId, active } = req.body as {
      fullName?: string;
      email?: string;
      password?: string;
      roleId?: number;
      active?: boolean;
    };
    const db = getDb();
    const existing = db.prepare(`SELECT id, full_name, email FROM admin_users WHERE id = ?`).get(id) as
      | { id: number; full_name: string; email: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Admin account not found.' });
      return;
    }
    try {
      if (fullName !== undefined || email !== undefined) {
        db.prepare(`UPDATE admin_users SET full_name = ?, email = ? WHERE id = ?`).run(
          fullName !== undefined ? fullName.trim() : existing.full_name,
          email !== undefined ? email.trim().toLowerCase() : existing.email,
          id
        );
      }
    } catch {
      res.status(409).json({ error: 'An admin user with this email already exists.' });
      return;
    }
    if (password && password.length >= 6) {
      db.prepare(`UPDATE admin_users SET password_hash = ? WHERE id = ?`).run(hashPassword(password), id);
    }
    if (roleId) db.prepare(`UPDATE admin_users SET role_id = ? WHERE id = ?`).run(Number(roleId), id);
    if (active !== undefined) db.prepare(`UPDATE admin_users SET active = ? WHERE id = ?`).run(active ? 1 : 0, id);
    logActivity(req.user, 'edit', 'users', `Updated admin account #${id}`);
    res.json({ ok: true });
  });

  router.delete('/admin/users/:id', requirePermission('users', 'delete'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (req.user?.userId === id) {
      res.status(400).json({ error: 'You cannot delete the currently signed-in account.' });
      return;
    }
    getDb().prepare(`DELETE FROM admin_users WHERE id = ?`).run(id);
    logActivity(req.user, 'delete', 'users', `Deleted admin account #${id}`);
    res.json({ ok: true });
  });

  router.post('/admin/users/bulk', requirePermission('users', 'edit'), (req: AuthRequest, res) => {
    const { ids, action } = req.body as { ids?: number[]; action?: 'activate' | 'disable' | 'delete' };
    const cleanIds = Array.isArray(ids) ? ids.map(Number).filter((n) => n > 0) : [];
    if (cleanIds.length === 0 || !action) {
      res.status(400).json({ error: 'Select at least one admin user and action.' });
      return;
    }
    if (action === 'delete' && !hasAdminPermission(req.user!, 'users', 'delete')) {
      res.status(403).json({ error: 'Permission denied: cannot delete admin users.' });
      return;
    }
    const db = getDb();
    let processed = 0;
    for (const id of cleanIds) {
      if (action === 'activate') {
        db.prepare(`UPDATE admin_users SET active = 1 WHERE id = ?`).run(id);
        processed++;
      } else if (action === 'disable') {
        if (req.user?.userId === id) continue;
        db.prepare(`UPDATE admin_users SET active = 0 WHERE id = ?`).run(id);
        processed++;
      } else if (action === 'delete') {
        if (req.user?.userId === id) continue;
        db.prepare(`DELETE FROM admin_users WHERE id = ?`).run(id);
        processed++;
      }
    }
    logActivity(req.user, 'bulk_edit', 'users', `Executed bulk "${action}" on ${processed} admin users`);
    res.json({ ok: true, processed });
  });

  router.get('/admin/activity-logs', requirePermission('activity', 'view'), (_req, res) => {
    res.json({
      logs: getDb().prepare(`SELECT * FROM activity_logs ORDER BY id DESC LIMIT 120`).all(),
    });
  });

  // Also add invoice JSON endpoint for orders
  router.get('/admin/orders/:id/invoice', requirePermission('orders', 'view'), (req, res) => {
    const orderId = Number(req.params.id);
    const db = getDb();
    const order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as Record<string, unknown> | undefined;
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const items = db.prepare(`SELECT * FROM order_items WHERE order_id = ?`).all(orderId);
    const generalRow = db.prepare(`SELECT value_json FROM website_settings WHERE setting_key = 'general_config'`).get() as
      | { value_json: string }
      | undefined;
    const generalCfg = parseJsonSafe<Record<string, unknown>>(generalRow?.value_json, {});
    res.json({
      invoiceNumber: `INV-${order.order_number}`,
      order: { ...order, address: parseJsonSafe(order.address_snapshot_json, {}) },
      items,
      seller: {
        name: String(generalCfg.storeName || 'FEXO'),
        supportEmail: String(generalCfg.supportEmail || 'concierge@fexo.com'),
        supportPhone: String(generalCfg.supportPhone || '+91 22 4890 1122'),
      },
    });
  });

  // ---------------------------------------------------------------------------
  // SITEMAP XML PREVIEW
  // ---------------------------------------------------------------------------
  router.get('/sitemap.xml', (_req, res) => {
    const db = getDb();
    const seo = db.prepare(`SELECT canonical_url FROM seo_settings WHERE state = 'published'`).get() as { canonical_url?: string } | undefined;
    const base = (seo?.canonical_url || 'https://fexo.com').replace(/\/$/, '');
    const cats = db.prepare(`SELECT slug FROM categories WHERE active = 1`).all() as Array<{ slug: string }>;
    const prods = db.prepare(`SELECT slug FROM products WHERE active = 1`).all() as Array<{ slug: string }>;
    const pages = db.prepare(`SELECT slug FROM website_pages WHERE status = 'published'`).all() as Array<{ slug: string }>;
    const urls = [
      `${base}/`,
      `${base}/shop`,
      ...cats.map((c) => `${base}/shop/${c.slug}`),
      ...prods.map((p) => `${base}/product/${p.slug}`),
      ...pages.map((p) => `${base}/page/${p.slug}`),
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map((u) => `  <url><loc>${u}</loc></url>`)
      .join('\n')}\n</urlset>`;
    res.type('application/xml').send(xml);
  });
}
