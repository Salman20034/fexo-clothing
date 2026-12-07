import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import { getDb } from './db.ts';
import {
  type AuthRequest,
  getAdminAuthStatus,
  hashPassword,
  optionalAuth,
  requireAdmin,
  requireAuth,
  requirePermission,
  signToken,
  verifyAdminPasscode,
  verifyPassword,
} from './auth.ts';
import { getStorefrontCmsPayload, registerCmsAdminRoutes, registerCmsPublicRoutes } from './cmsRoutes.ts';
import { logActivity, sanitizeUrl } from './cmsUtils.ts';
import { registerEngagementRoutes } from './engagementRoutes.ts';
import {
  attributeOrderToEngagement,
  ensureUserPreferences,
  markCartRecoveredForUser,
  recordProductNotificationEvent,
  syncAbandonedCartForUser,
} from './engagementService.ts';

function getSessionToken(req: Request): string {
  const raw = req.headers['x-session-token'];
  if (typeof raw === 'string' && raw.trim().length >= 8 && raw.trim().length <= 128) {
    return raw.trim();
  }
  return 'guest_default';
}

function getOrCreateCartId(userId: number | undefined, sessionToken: string): number {
  const db = getDb();
  if (userId) {
    const existing = db.prepare('SELECT id FROM carts WHERE user_id = ?').get(userId) as { id: number } | undefined;
    if (existing) return existing.id;
    const res = db.prepare('INSERT INTO carts (user_id, session_token) VALUES (?, NULL)').run(userId);
    return Number(res.lastInsertRowid);
  }
  const existing = db.prepare('SELECT id FROM carts WHERE session_token = ?').get(sessionToken) as { id: number } | undefined;
  if (existing) return existing.id;
  const res = db.prepare('INSERT INTO carts (user_id, session_token) VALUES (NULL, ?)').run(sessionToken);
  return Number(res.lastInsertRowid);
}

function getOrCreateWishlistId(userId: number | undefined, sessionToken: string): number {
  const db = getDb();
  if (userId) {
    const existing = db.prepare('SELECT id FROM wishlists WHERE user_id = ?').get(userId) as { id: number } | undefined;
    if (existing) return existing.id;
    const res = db.prepare('INSERT INTO wishlists (user_id, session_token) VALUES (?, NULL)').run(userId);
    return Number(res.lastInsertRowid);
  }
  const existing = db.prepare('SELECT id FROM wishlists WHERE session_token = ?').get(sessionToken) as { id: number } | undefined;
  if (existing) return existing.id;
  const res = db.prepare('INSERT INTO wishlists (user_id, session_token) VALUES (NULL, ?)').run(sessionToken);
  return Number(res.lastInsertRowid);
}

function mergeGuestStateToUser(userId: number, sessionToken: string) {
  if (!sessionToken || sessionToken === 'guest_default') return;
  const db = getDb();
  const guestCart = db.prepare('SELECT id, coupon_code FROM carts WHERE session_token = ?').get(sessionToken) as
    | { id: number; coupon_code: string }
    | undefined;
  if (guestCart) {
    const userCartId = getOrCreateCartId(userId, sessionToken);
    const guestItems = db.prepare('SELECT variant_id, quantity FROM cart_items WHERE cart_id = ?').all(guestCart.id) as Array<{
      variant_id: number;
      quantity: number;
    }>;
    for (const item of guestItems) {
      db.prepare(
        `INSERT INTO cart_items (cart_id, variant_id, quantity)
         VALUES (?, ?, ?)
         ON CONFLICT(cart_id, variant_id) DO UPDATE SET quantity = quantity + excluded.quantity`
      ).run(userCartId, item.variant_id, item.quantity);
    }
    if (guestCart.coupon_code) {
      db.prepare("UPDATE carts SET coupon_code = ? WHERE id = ? AND (coupon_code IS NULL OR coupon_code = '')").run(
        guestCart.coupon_code,
        userCartId
      );
    }
    db.prepare('DELETE FROM carts WHERE id = ?').run(guestCart.id);
    syncAbandonedCartForUser(userId, userCartId);
  }

  const guestWl = db.prepare('SELECT id FROM wishlists WHERE session_token = ?').get(sessionToken) as { id: number } | undefined;
  if (guestWl) {
    const userWlId = getOrCreateWishlistId(userId, sessionToken);
    const guestItems = db.prepare('SELECT product_id, variant_id FROM wishlist_items WHERE wishlist_id = ?').all(guestWl.id) as Array<{
      product_id: number;
      variant_id: number | null;
    }>;
    for (const item of guestItems) {
      db.prepare(
        `INSERT OR IGNORE INTO wishlist_items (wishlist_id, product_id, variant_id) VALUES (?, ?, ?)`
      ).run(userWlId, item.product_id, item.variant_id);
    }
    db.prepare('DELETE FROM wishlists WHERE id = ?').run(guestWl.id);
  }
}

function computeCartPayload(cartId: number) {
  const db = getDb();
  const cartRow = db.prepare('SELECT id, coupon_code FROM carts WHERE id = ?').get(cartId) as
    | { id: number; coupon_code: string }
    | undefined;

  const items = db
    .prepare(
      `SELECT
         ci.id as item_id,
         ci.variant_id,
         ci.quantity,
         pv.sku,
         p.id as product_id,
         p.name as product_name,
         p.slug as product_slug,
         b.name as brand_name,
         p.base_price as mrp_price,
         COALESCE(pv.price_override, p.selling_price) as unit_price,
         p.discount_pct,
         ps.label as size_label,
         pc.name as colour_name,
         pc.hex_code as colour_hex,
         (inv.stock_on_hand - inv.reserved_stock) as available_stock,
         (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) as image_url,
         (SELECT svg_type FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) as svg_type
       FROM cart_items ci
       JOIN product_variants pv ON pv.id = ci.variant_id
       JOIN products p ON p.id = pv.product_id
       JOIN brands b ON b.id = p.brand_id
       JOIN product_sizes ps ON ps.id = pv.size_id
       JOIN product_colours pc ON pc.id = pv.colour_id
       JOIN inventory inv ON inv.variant_id = pv.id
       WHERE ci.cart_id = ?
       ORDER BY ci.added_at DESC`
    )
    .all(cartId) as Array<{
    item_id: number;
    variant_id: number;
    quantity: number;
    sku: string;
    product_id: number;
    product_name: string;
    product_slug: string;
    brand_name: string;
    mrp_price: number;
    unit_price: number;
    discount_pct: number;
    size_label: string;
    colour_name: string;
    colour_hex: string;
    available_stock: number;
    image_url: string | null;
    svg_type: string | null;
  }>;

  let mrpTotal = 0;
  let subtotal = 0;
  let totalItems = 0;
  for (const it of items) {
    mrpTotal += it.mrp_price * it.quantity;
    subtotal += it.unit_price * it.quantity;
    totalItems += it.quantity;
  }
  const productDiscount = Math.max(0, mrpTotal - subtotal);

  let couponDiscount = 0;
  let appliedCoupon: { code: string; title: string; discount_type: string; discount_value: number } | null = null;
  const code = (cartRow?.coupon_code || '').trim().toUpperCase();
  if (code && subtotal > 0) {
    const coupon = db
      .prepare('SELECT * FROM coupons WHERE UPPER(code) = ? AND active = 1')
      .get(code) as
      | {
          code: string;
          title: string;
          discount_type: string;
          discount_value: number;
          min_order_amount: number;
          max_discount: number;
        }
      | undefined;
    if (coupon && subtotal >= coupon.min_order_amount) {
      appliedCoupon = {
        code: coupon.code,
        title: coupon.title,
        discount_type: coupon.discount_type,
        discount_value: coupon.discount_value,
      };
      if (coupon.discount_type === 'percent') {
        const raw = Math.round((subtotal * coupon.discount_value) / 100);
        couponDiscount = coupon.max_discount > 0 ? Math.min(raw, coupon.max_discount) : raw;
      } else {
        couponDiscount = Math.min(subtotal, coupon.discount_value);
      }
    }
  }

  const afterCoupon = Math.max(0, subtotal - couponDiscount);
  const deliveryFee = afterCoupon === 0 || afterCoupon >= 1999 ? 0 : 99;
  const taxAmount = Math.round(afterCoupon * 0.05); // Included GST breakdown
  const totalPayable = afterCoupon + deliveryFee;

  return {
    items,
    totalItems,
    mrpTotal,
    productDiscount,
    subtotal,
    couponCode: appliedCoupon?.code || '',
    appliedCoupon,
    couponDiscount,
    deliveryFee,
    freeDeliveryThreshold: 1999,
    taxAmount,
    totalPayable,
  };
}

export function createApiRouter() {
  const router = express.Router();
  router.use(optionalAuth);

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // ---------------------------------------------------------------------------
  // BOOTSTRAP & TAXONOMY
  // ---------------------------------------------------------------------------
  router.get('/bootstrap', (_req, res) => {
    const db = getDb();
    const categories = db
      .prepare('SELECT id, name, slug, description, image_url, sort_order, is_nav, seo_title, seo_description FROM categories WHERE active = 1 ORDER BY sort_order ASC')
      .all() as Array<{ id: number; name: string; slug: string; description: string; image_url: string; sort_order: number; is_nav: number; seo_title: string; seo_description: string }>;

    const subcategories = db
      .prepare('SELECT id, category_id, name, slug, sort_order FROM subcategories ORDER BY sort_order ASC')
      .all() as Array<{ id: number; category_id: number; name: string; slug: string; sort_order: number }>;

    const categoriesWithSubs = categories.map((c) => ({
      ...c,
      subcategories: subcategories.filter((s) => s.category_id === c.id),
    }));

    const brands = db.prepare('SELECT id, name, slug, logo_url, banner_url, description, tagline, featured FROM brands WHERE active = 1 ORDER BY name ASC').all();
    const banners = db.prepare('SELECT * FROM banners WHERE active = 1 ORDER BY sort_order ASC').all();
    const coupons = db
      .prepare('SELECT code, title, discount_type, discount_value, min_order_amount FROM coupons WHERE active = 1')
      .all();

    res.json({
      categories: categoriesWithSubs,
      brands,
      banners,
      coupons,
      popularSearches: ['Charcoal Suit', 'Chronograph Watch', 'Oud Eau de Parfum', 'Court Sneakers', 'Linen Overshirt', 'Raw Silk Bandhgala'],
      cms: getStorefrontCmsPayload('published'),
    });
  });

  // ---------------------------------------------------------------------------
  // PRODUCT CATALOG, FILTERS, SORTING, AUTOCOMPLETE & DETAILS
  // ---------------------------------------------------------------------------
  router.get('/products/suggest', (req, res) => {
    const q = String(req.query.q || '').trim();
    const db = getDb();
    if (!q) {
      res.json({ products: [], brands: [], categories: [], collections: [] });
      return;
    }
    const like = `%${q}%`;
    const products = db
      .prepare(
        `SELECT p.id, p.name, p.slug, p.selling_price, b.name as brand_name, c.name as category_name
         FROM products p
         JOIN brands b ON b.id = p.brand_id
         JOIN categories c ON c.id = p.category_id
         LEFT JOIN subcategories sc ON sc.id = p.subcategory_id
         WHERE p.active = 1 AND p.status = 'published'
           AND (p.name LIKE ? OR b.name LIKE ? OR c.name LIKE ? OR sc.name LIKE ? OR p.fabric LIKE ? OR p.material LIKE ? OR p.fragrance_type LIKE ? OR p.occasion LIKE ? OR p.tags LIKE ?)
         ORDER BY p.is_trending DESC, p.rating_avg DESC
         LIMIT 6`
      )
      .all(like, like, like, like, like, like, like, like, like);
    const brands = db.prepare('SELECT id, name, slug FROM brands WHERE active = 1 AND name LIKE ? LIMIT 4').all(like);
    const categories = db
      .prepare('SELECT id, name, slug FROM categories WHERE active = 1 AND name LIKE ? LIMIT 4')
      .all(like);
    const collections = db
      .prepare('SELECT id, name, slug FROM collections WHERE active = 1 AND name LIKE ? LIMIT 4')
      .all(like);

    res.json({ products, brands, categories, collections });
  });

  router.get('/products', (req, res) => {
    const db = getDb();
    const {
      category = '',
      subcategory = '',
      brand = '',
      minPrice = '',
      maxPrice = '',
      minDiscount = '',
      size = '',
      colour = '',
      fabric = '',
      pattern = '',
      fit = '',
      sleeve = '',
      material = '',
      movement = '',
      strap_material = '',
      dial_colour = '',
      fragrance_type = '',
      occasion = '',
      inStock = '',
      minRating = '',
      trending = '',
      newArrival = '',
      bestSeller = '',
      collection = '',
      slugs = '',
      search = '',
      sort = 'recommended',
      page = '1',
      limit = '12',
    } = req.query as Record<string, string>;

    const where: string[] = [`p.active = 1`, `p.status = 'published'`];
    const params: Array<string | number> = [];

    if (collection) {
      where.push(
        `EXISTS (SELECT 1 FROM collection_products cp JOIN collections cl ON cl.id = cp.collection_id WHERE cp.product_id = p.id AND cl.slug = ? AND cl.active = 1)`
      );
      params.push(collection);
    }

    if (slugs) {
      const slugList = slugs.split(',').map((s) => s.trim()).filter(Boolean);
      if (slugList.length > 0) {
        where.push(`p.slug IN (${slugList.map(() => '?').join(',')})`);
        params.push(...slugList);
      }
    }

    if (category && category !== 'all') {
      if (category === 'new-arrivals') {
        where.push('p.is_new_arrival = 1');
      } else if (category === 'sale') {
        where.push('p.discount_pct >= 25');
      } else if (category === 'collections') {
        where.push(`EXISTS (SELECT 1 FROM collection_products cp WHERE cp.product_id = p.id)`);
      } else if (category.includes(',')) {
        const catSlugs = category.split(',').map((s) => s.trim()).filter(Boolean);
        if (catSlugs.length > 0) {
          where.push(`c.slug IN (${catSlugs.map(() => '?').join(',')})`);
          params.push(...catSlugs);
        }
      } else {
        where.push('c.slug = ?');
        params.push(category);
      }
    }

    if (subcategory) {
      const subList = subcategory.split(',').map((s) => s.trim()).filter(Boolean);
      if (subList.length > 1) {
        where.push(`(${subList.map(() => '(sc.slug = ? OR LOWER(sc.name) = LOWER(?))').join(' OR ')})`);
        for (const subItem of subList) {
          params.push(subItem, subItem);
        }
      } else {
        where.push('(sc.slug = ? OR LOWER(sc.name) = LOWER(?))');
        params.push(subcategory, subcategory);
      }
    }

    if (brand) {
      const brandList = brand.split(',').map((s) => s.trim()).filter(Boolean);
      if (brandList.length > 0) {
        where.push(`b.slug IN (${brandList.map(() => '?').join(',')})`);
        params.push(...brandList);
      }
    }

    if (minPrice && !Number.isNaN(Number(minPrice))) {
      where.push('p.selling_price >= ?');
      params.push(Number(minPrice));
    }
    if (maxPrice && !Number.isNaN(Number(maxPrice))) {
      where.push('p.selling_price <= ?');
      params.push(Number(maxPrice));
    }
    if (minDiscount && !Number.isNaN(Number(minDiscount))) {
      where.push('p.discount_pct >= ?');
      params.push(Number(minDiscount));
    }
    if (fabric) {
      where.push('LOWER(p.fabric) LIKE LOWER(?)');
      params.push(`%${fabric}%`);
    }
    if (pattern) {
      where.push('LOWER(p.pattern) = LOWER(?)');
      params.push(pattern);
    }
    if (fit) {
      where.push('LOWER(p.fit) = LOWER(?)');
      params.push(fit);
    }
    if (sleeve) {
      where.push('LOWER(p.sleeve) = LOWER(?)');
      params.push(sleeve);
    }
    if (material) {
      where.push('LOWER(p.material) LIKE LOWER(?)');
      params.push(`%${material}%`);
    }
    if (movement) {
      where.push('LOWER(p.movement) = LOWER(?)');
      params.push(movement);
    }
    if (strap_material) {
      where.push('LOWER(p.strap_material) LIKE LOWER(?)');
      params.push(`%${strap_material}%`);
    }
    if (dial_colour) {
      where.push('LOWER(p.dial_colour) = LOWER(?)');
      params.push(dial_colour);
    }
    if (fragrance_type) {
      where.push('LOWER(p.fragrance_type) LIKE LOWER(?)');
      params.push(`%${fragrance_type}%`);
    }
    if (occasion) {
      where.push('LOWER(p.occasion) = LOWER(?)');
      params.push(occasion);
    }
    if (minRating && !Number.isNaN(Number(minRating))) {
      where.push('p.rating_avg >= ?');
      params.push(Number(minRating));
    }
    if (trending === '1' || trending === 'true') {
      where.push('p.is_trending = 1');
    }
    if (newArrival === '1' || newArrival === 'true') {
      where.push('p.is_new_arrival = 1');
    }
    if (bestSeller === '1' || bestSeller === 'true') {
      where.push('(p.is_best_seller = 1 OR p.is_trending = 1)');
    }
    if (search.trim()) {
      const s = `%${search.trim()}%`;
      where.push('(p.name LIKE ? OR p.description LIKE ? OR b.name LIKE ? OR c.name LIKE ? OR sc.name LIKE ? OR p.occasion LIKE ? OR p.fabric LIKE ? OR p.material LIKE ? OR p.fragrance_type LIKE ? OR p.tags LIKE ?)');
      params.push(s, s, s, s, s, s, s, s, s, s);
    }

    if (size) {
      const szList = size.split(',').map((x) => x.trim()).filter(Boolean);
      if (szList.length > 0) {
        where.push(
          `EXISTS (SELECT 1 FROM product_variants pv2 JOIN product_sizes ps2 ON ps2.id = pv2.size_id WHERE pv2.product_id = p.id AND ps2.label IN (${szList.map(() => '?').join(',')}))`
        );
        params.push(...szList);
      }
    }

    if (colour) {
      const colList = colour.split(',').map((x) => x.trim()).filter(Boolean);
      if (colList.length > 0) {
        where.push(
          `EXISTS (SELECT 1 FROM product_variants pv3 JOIN product_colours pc3 ON pc3.id = pv3.colour_id WHERE pv3.product_id = p.id AND pc3.name IN (${colList.map(() => '?').join(',')}))`
        );
        params.push(...colList);
      }
    }

    if (inStock === '1' || inStock === 'true') {
      where.push(
        `EXISTS (SELECT 1 FROM product_variants pv4 JOIN inventory inv4 ON inv4.variant_id = pv4.id WHERE pv4.product_id = p.id AND (inv4.stock_on_hand - inv4.reserved_stock) > 0)`
      );
    }

    let orderBy = 'p.is_featured DESC, p.is_trending DESC, p.id DESC';
    switch (sort) {
      case 'newest':
        orderBy = 'p.is_new_arrival DESC, p.created_at DESC, p.id DESC';
        break;
      case 'popularity':
        orderBy = 'p.is_trending DESC, p.is_best_seller DESC, p.rating_count DESC, p.rating_avg DESC';
        break;
      case 'price_asc':
        orderBy = 'p.selling_price ASC';
        break;
      case 'price_desc':
        orderBy = 'p.selling_price DESC';
        break;
      case 'rating':
        orderBy = 'p.rating_avg DESC, p.rating_count DESC';
        break;
      case 'discount':
        orderBy = 'p.discount_pct DESC';
        break;
      default:
        orderBy = 'p.is_featured DESC, p.is_trending DESC, p.id ASC';
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(48, Math.max(1, Number(limit) || 12));
    const offset = (pageNum - 1) * limitNum;

    const whereSql = where.join(' AND ');
    const countRow = db
      .prepare(
        `SELECT COUNT(DISTINCT p.id) as total
         FROM products p
         JOIN categories c ON c.id = p.category_id
         LEFT JOIN subcategories sc ON sc.id = p.subcategory_id
         JOIN brands b ON b.id = p.brand_id
         WHERE ${whereSql}`
      )
      .get(...params) as { total: number };

    const rows = db
      .prepare(
        `SELECT
           p.id, p.sku_prefix, p.name, p.slug, p.product_type, p.base_price, p.selling_price, p.discount_pct,
           p.fabric, p.pattern, p.fit, p.sleeve, p.material, p.movement, p.strap_material, p.dial_colour,
           p.fragrance_type, p.volume_spec, p.occasion, p.is_trending, p.is_new_arrival, p.is_best_seller,
           p.rating_avg, p.rating_count,
           c.name as category_name, c.slug as category_slug,
           sc.name as subcategory_name,
           b.name as brand_name, b.slug as brand_slug,
           (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) as primary_image,
           (SELECT svg_type FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) as svg_type,
           COALESCE((SELECT SUM(inv.stock_on_hand - inv.reserved_stock) FROM product_variants pv JOIN inventory inv ON inv.variant_id = pv.id WHERE pv.product_id = p.id), 0) as total_stock
         FROM products p
         JOIN categories c ON c.id = p.category_id
         LEFT JOIN subcategories sc ON sc.id = p.subcategory_id
         JOIN brands b ON b.id = p.brand_id
         WHERE ${whereSql}
         ORDER BY ${orderBy}
         LIMIT ? OFFSET ?`
      )
      .all(...params, limitNum, offset) as Array<Record<string, unknown>>;

    // Attach available sizes & colours per product card
    const enriched = rows.map((row) => {
      const variants = db
        .prepare(
          `SELECT pv.id as variant_id, pv.sku, ps.label as size, pc.name as colour, pc.hex_code as hex,
                  (inv.stock_on_hand - inv.reserved_stock) as stock
           FROM product_variants pv
           JOIN product_sizes ps ON ps.id = pv.size_id
           JOIN product_colours pc ON pc.id = pv.colour_id
           JOIN inventory inv ON inv.variant_id = pv.id
           WHERE pv.product_id = ? AND pv.active = 1
           ORDER BY ps.sort_order ASC`
        )
        .all(Number(row.id)) as Array<{
        variant_id: number;
        sku: string;
        size: string;
        colour: string;
        hex: string;
        stock: number;
      }>;

      const sizes = Array.from(new Set(variants.filter((v) => v.stock > 0).map((v) => v.size)));
      const colours = Array.from(
        new Map(variants.map((v) => [v.colour, { name: v.colour, hex: v.hex }])).values()
      );
      const defaultVariant = variants.find((v) => v.stock > 0) || variants[0] || null;
      return {
        ...row,
        sizes,
        colours,
        default_variant_id: defaultVariant?.variant_id ?? null,
      };
    });

    // Category-aware facets for left filter panel
    const facetScopeWhere =
      category && category !== 'all' && category !== 'new-arrivals' && category !== 'sale' && category !== 'collections' && !category.includes(',')
        ? `p.active = 1 AND p.status = 'published' AND c.slug = ?`
        : `p.active = 1 AND p.status = 'published'`;
    const facetParams =
      category && category !== 'all' && category !== 'new-arrivals' && category !== 'sale' && category !== 'collections' && !category.includes(',')
        ? [category]
        : [];

    const distinctCol = (col: string) =>
      db
        .prepare(
          `SELECT DISTINCT p.${col} as val FROM products p JOIN categories c ON c.id = p.category_id WHERE ${facetScopeWhere} AND TRIM(COALESCE(p.${col}, '')) != '' ORDER BY p.${col} ASC`
        )
        .all(...facetParams) as Array<{ val: string }>;

    const facets = {
      brands: db.prepare('SELECT id, name, slug FROM brands WHERE active = 1 ORDER BY name ASC').all(),
      sizes: db.prepare('SELECT label, category_type FROM product_sizes ORDER BY sort_order ASC').all(),
      colours: db.prepare('SELECT name, hex_code FROM product_colours ORDER BY name ASC').all(),
      subcategories:
        facetParams.length > 0
          ? db
              .prepare(
                `SELECT sc.id, sc.name, sc.slug FROM subcategories sc JOIN categories c ON c.id = sc.category_id WHERE c.slug = ? ORDER BY sc.sort_order ASC`
              )
              .all(...facetParams)
          : db.prepare(`SELECT id, name, slug FROM subcategories ORDER BY sort_order ASC`).all(),
      fabrics: distinctCol('fabric').map((r) => ({ fabric: r.val })),
      patterns: distinctCol('pattern').map((r) => ({ pattern: r.val })),
      fits: distinctCol('fit').map((r) => ({ fit: r.val })),
      sleeves: distinctCol('sleeve').map((r) => ({ sleeve: r.val })),
      materials: distinctCol('material').map((r) => ({ material: r.val })),
      movements: distinctCol('movement').map((r) => ({ movement: r.val })),
      strapMaterials: distinctCol('strap_material').map((r) => ({ strap_material: r.val })),
      dialColours: distinctCol('dial_colour').map((r) => ({ dial_colour: r.val })),
      fragranceTypes: distinctCol('fragrance_type').map((r) => ({ fragrance_type: r.val })),
      occasions: distinctCol('occasion').map((r) => ({ occasion: r.val })),
    };

    res.json({
      products: enriched,
      total: countRow.total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.max(1, Math.ceil(countRow.total / limitNum)),
      facets,
    });
  });

  router.get('/products/:slug', (req, res) => {
    const db = getDb();
    const { slug } = req.params;
    const product = db
      .prepare(
        `SELECT p.*, c.name as category_name, c.slug as category_slug,
                sc.name as subcategory_name, sc.slug as subcategory_slug,
                b.name as brand_name, b.slug as brand_slug, b.tagline as brand_tagline
         FROM products p
         JOIN categories c ON c.id = p.category_id
         LEFT JOIN subcategories sc ON sc.id = p.subcategory_id
         JOIN brands b ON b.id = p.brand_id
         WHERE p.slug = ? AND p.active = 1`
      )
      .get(slug) as Record<string, unknown> | undefined;

    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    // Never expose internal purchase cost to customer-facing responses
    delete product.cost_price;

    const productId = Number(product.id);
    const images = db
      .prepare('SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order ASC')
      .all(productId);

    const variants = db
      .prepare(
        `SELECT pv.id, pv.sku, pv.price_override, pv.active,
                ps.id as size_id, ps.label as size_label, ps.sort_order as size_order,
                pc.id as colour_id, pc.name as colour_name, pc.hex_code as colour_hex,
                inv.stock_on_hand, inv.reserved_stock, (inv.stock_on_hand - inv.reserved_stock) as available_stock
         FROM product_variants pv
         JOIN product_sizes ps ON ps.id = pv.size_id
         JOIN product_colours pc ON pc.id = pv.colour_id
         JOIN inventory inv ON inv.variant_id = pv.id
         WHERE pv.product_id = ? AND pv.active = 1
         ORDER BY pc.id ASC, ps.sort_order ASC`
      )
      .all(productId);

    const reviews = db
      .prepare(
        `SELECT id, reviewer_name, rating, title, comment, verified_purchase, created_at
         FROM product_reviews
         WHERE product_id = ? AND status = 'published'
         ORDER BY created_at DESC`
      )
      .all(productId);

    const related = db
      .prepare(
        `SELECT p.id, p.name, p.slug, p.base_price, p.selling_price, p.discount_pct, p.rating_avg,
                b.name as brand_name,
                (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) as primary_image,
                (SELECT svg_type FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) as svg_type
         FROM products p
         JOIN brands b ON b.id = p.brand_id
         WHERE p.category_id = ? AND p.id != ? AND p.active = 1
         ORDER BY p.is_trending DESC
         LIMIT 4`
      )
      .all(Number(product.category_id), productId);

    const similar = db
      .prepare(
        `SELECT p.id, p.name, p.slug, p.base_price, p.selling_price, p.discount_pct, p.rating_avg,
                b.name as brand_name,
                (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) as primary_image,
                (SELECT svg_type FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) as svg_type
         FROM products p
         JOIN brands b ON b.id = p.brand_id
         WHERE p.occasion = ? AND p.id != ? AND p.active = 1
         ORDER BY p.rating_avg DESC
         LIMIT 4`
      )
      .all(String(product.occasion), productId);

    res.json({ product, images, variants, reviews, related, similar });
  });

  router.get('/pincode/:code', (req, res) => {
    const code = String(req.params.code || '').trim();
    if (!/^[1-9][0-9]{5}$/.test(code)) {
      res.status(400).json({ error: 'Please enter a valid 6-digit Indian PIN code.' });
      return;
    }
    const firstDigit = Number(code[0]);
    const metro = ['1', '4', '5', '6'].includes(String(firstDigit));
    const days = metro ? 2 : 4;
    const deliveryDate = new Date(Date.now() + days * 86400000).toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
    res.json({
      serviceable: true,
      pincode: code,
      estimatedDays: days,
      deliveryBy: deliveryDate,
      codAvailable: true,
      expressEligible: metro,
    });
  });

  router.post('/products/:id/reviews', requireAuth, (req: AuthRequest, res) => {
    const productId = Number(req.params.id);
    const { rating, title, comment } = req.body as { rating?: number; title?: string; comment?: string };
    const r = Number(rating);
    if (!Number.isInteger(r) || r < 1 || r > 5 || !title?.trim() || !comment?.trim()) {
      res.status(400).json({ error: 'Rating (1-5), title, and review comment are required.' });
      return;
    }
    const db = getDb();
    const user = db.prepare('SELECT full_name FROM users WHERE id = ?').get(req.user!.userId) as
      | { full_name: string }
      | undefined;

    db.prepare(
      `INSERT INTO product_reviews (product_id, user_id, reviewer_name, rating, title, comment, verified_purchase)
       VALUES (?, ?, ?, ?, ?, ?, 1)`
    ).run(productId, req.user!.userId, user?.full_name || 'Verified Customer', r, title.trim(), comment.trim());

    const stats = db
      .prepare('SELECT AVG(rating) as avg_r, COUNT(*) as cnt FROM product_reviews WHERE product_id = ?')
      .get(productId) as { avg_r: number; cnt: number };

    db.prepare('UPDATE products SET rating_avg = ?, rating_count = ? WHERE id = ?').run(
      Number(stats.avg_r.toFixed(1)),
      stats.cnt,
      productId
    );
    res.status(201).json({ ok: true, rating_avg: Number(stats.avg_r.toFixed(1)), rating_count: stats.cnt });
  });

  // ---------------------------------------------------------------------------
  // CUSTOMER AUTH & PROFILE
  // ---------------------------------------------------------------------------
  router.post('/auth/register', (req, res) => {
    const { fullName, email, password, phone = '', marketingConsent = false } = req.body as {
      fullName?: string;
      email?: string;
      password?: string;
      phone?: string;
      marketingConsent?: boolean;
    };
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!fullName?.trim() || !cleanEmail || !password || password.length < 6) {
      res.status(400).json({ error: 'Full name, valid email, and password (min 6 chars) are required.' });
      return;
    }
    const db = getDb();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const result = db
      .prepare('INSERT INTO users (email, password_hash, role, full_name, phone) VALUES (?, ?, ?, ?, ?)')
      .run(cleanEmail, hashPassword(password), 'customer', fullName.trim(), phone.trim());
    const userId = Number(result.lastInsertRowid);
    db.prepare('INSERT INTO customer_profiles (user_id) VALUES (?)').run(userId);
    ensureUserPreferences(userId, { marketingConsent: Boolean(marketingConsent), phone: phone.trim() });
    db.prepare(
      `INSERT INTO notifications (user_id, title, message, type, category, cta_label, cta_href, channel)
       VALUES (?, ?, ?, ?, 'FEXO Announcements', 'Explore New Arrivals', '/shop/new-arrivals', 'in_app')`
    ).run(
      userId,
      'Welcome to FEXO',
      "FEXO – Redefining Modern Men's Style. Enjoy complimentary shipping above ₹1,999 and 10% off with code FEXO10.",
      'promo'
    );

    mergeGuestStateToUser(userId, getSessionToken(req));
    const token = signToken({ userId, email: cleanEmail, role: 'customer' });
    res.status(201).json({
      token,
      user: { id: userId, email: cleanEmail, fullName: fullName.trim(), phone: phone.trim(), role: 'customer' },
    });
  });

  router.post('/auth/login', (req, res) => {
    const { email, password } = req.body as { email?: string; password?: string };
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const db = getDb();
    const user = db
      .prepare('SELECT id, email, password_hash, role, full_name, phone FROM users WHERE email = ?')
      .get(cleanEmail) as
      | { id: number; email: string; password_hash: string; role: 'customer' | 'admin'; full_name: string; phone: string }
      | undefined;

    if (!user || !verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    mergeGuestStateToUser(user.id, getSessionToken(req));
    const token = signToken({ userId: user.id, email: user.email, role: user.role });
    res.json({
      token,
      user: { id: user.id, email: user.email, fullName: user.full_name, phone: user.phone, role: user.role },
    });
  });

  router.get('/auth/me', requireAuth, (req: AuthRequest, res) => {
    const db = getDb();
    const user = db
      .prepare(
        `SELECT u.id, u.email, u.role, u.full_name, u.phone, u.created_at,
                cp.gender, cp.dob, cp.preferred_size, cp.loyalty_tier
         FROM users u
         LEFT JOIN customer_profiles cp ON cp.user_id = u.id
         WHERE u.id = ?`
      )
      .get(req.user!.userId);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ user });
  });

  router.patch('/auth/profile', requireAuth, (req: AuthRequest, res) => {
    const { fullName, phone, gender, dob, preferredSize } = req.body as Record<string, string>;
    const db = getDb();
    if (fullName?.trim()) {
      db.prepare('UPDATE users SET full_name = ?, phone = ? WHERE id = ?').run(
        fullName.trim(),
        (phone || '').trim(),
        req.user!.userId
      );
    }
    db.prepare(
      `INSERT INTO customer_profiles (user_id, gender, dob, preferred_size, updated_at)
       VALUES (?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         gender = excluded.gender,
         dob = excluded.dob,
         preferred_size = excluded.preferred_size,
         updated_at = datetime('now')`
    ).run(req.user!.userId, gender || '', dob || '', preferredSize || 'M');
    res.json({ ok: true });
  });

  router.post('/auth/change-password', requireAuth, (req: AuthRequest, res) => {
    const { currentPassword, newPassword } = req.body as { currentPassword?: string; newPassword?: string };
    if (!currentPassword || !newPassword || newPassword.length < 6) {
      res.status(400).json({ error: 'Current password and new password (min 6 chars) are required.' });
      return;
    }
    const db = getDb();
    const user = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.userId) as
      | { password_hash: string }
      | undefined;
    if (!user || !verifyPassword(currentPassword, user.password_hash)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), req.user!.userId);
    res.json({ ok: true });
  });

  router.get('/auth/addresses', requireAuth, (req: AuthRequest, res) => {
    const db = getDb();
    const addresses = db
      .prepare('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC')
      .all(req.user!.userId);
    res.json({ addresses });
  });

  router.post('/auth/addresses', requireAuth, (req: AuthRequest, res) => {
    const { fullName, mobile, email, line1, line2 = '', city, state, pincode, label = 'Home', isDefault = false } =
      req.body as Record<string, string | boolean>;
    if (!String(fullName || '').trim() || !String(mobile || '').trim() || !String(line1 || '').trim() || !String(city || '').trim() || !String(state || '').trim() || !/^[1-9][0-9]{5}$/.test(String(pincode || '').trim())) {
      res.status(400).json({ error: 'Complete address with a valid 6-digit PIN code is required.' });
      return;
    }
    const db = getDb();
    if (isDefault) {
      db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(req.user!.userId);
    }
    const result = db
      .prepare(
        `INSERT INTO addresses (user_id, full_name, mobile, email, line1, line2, city, state, pincode, label, is_default)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.user!.userId,
        String(fullName).trim(),
        String(mobile).trim(),
        String(email || req.user!.email).trim(),
        String(line1).trim(),
        String(line2 || '').trim(),
        String(city).trim(),
        String(state).trim(),
        String(pincode).trim(),
        String(label || 'Home'),
        isDefault ? 1 : 0
      );
    res.status(201).json({ id: Number(result.lastInsertRowid) });
  });

  router.patch('/auth/addresses/:id/default', requireAuth, (req: AuthRequest, res) => {
    const db = getDb();
    const id = Number(req.params.id);
    db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(req.user!.userId);
    db.prepare('UPDATE addresses SET is_default = 1 WHERE id = ? AND user_id = ?').run(id, req.user!.userId);
    res.json({ ok: true });
  });

  router.delete('/auth/addresses/:id', requireAuth, (req: AuthRequest, res) => {
    const db = getDb();
    db.prepare('DELETE FROM addresses WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user!.userId);
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // CART & WISHLIST
  // ---------------------------------------------------------------------------
  router.get('/cart', (req: AuthRequest, res) => {
    const cartId = getOrCreateCartId(req.user?.userId, getSessionToken(req));
    res.json(computeCartPayload(cartId));
  });

  router.post('/cart/items', (req: AuthRequest, res) => {
    const { variantId, quantity = 1 } = req.body as { variantId?: number; quantity?: number };
    const vId = Number(variantId);
    const qty = Math.max(1, Math.min(10, Number(quantity) || 1));
    if (!vId) {
      res.status(400).json({ error: 'Please select a size and colour before adding to bag.' });
      return;
    }
    const db = getDb();
    const inv = db
      .prepare('SELECT (stock_on_hand - reserved_stock) as available FROM inventory WHERE variant_id = ?')
      .get(vId) as { available: number } | undefined;
    if (!inv || inv.available < qty) {
      res.status(400).json({ error: inv && inv.available > 0 ? `Only ${inv.available} left in stock.` : 'Selected variant is out of stock.' });
      return;
    }
    const cartId = getOrCreateCartId(req.user?.userId, getSessionToken(req));
    const existing = db
      .prepare('SELECT id, quantity FROM cart_items WHERE cart_id = ? AND variant_id = ?')
      .get(cartId, vId) as { id: number; quantity: number } | undefined;

    if (existing) {
      const nextQty = existing.quantity + qty;
      if (nextQty > inv.available) {
        res.status(400).json({ error: `Maximum ${inv.available} units available for this variant.` });
        return;
      }
      db.prepare('UPDATE cart_items SET quantity = ? WHERE id = ?').run(nextQty, existing.id);
    } else {
      db.prepare('INSERT INTO cart_items (cart_id, variant_id, quantity) VALUES (?, ?, ?)').run(cartId, vId, qty);
    }
    if (req.user?.userId) syncAbandonedCartForUser(req.user.userId, cartId);
    res.json(computeCartPayload(cartId));
  });

  router.patch('/cart/items/:itemId', (req: AuthRequest, res) => {
    const itemId = Number(req.params.itemId);
    const qty = Number((req.body as { quantity?: number }).quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 10) {
      res.status(400).json({ error: 'Quantity must be between 1 and 10.' });
      return;
    }
    const cartId = getOrCreateCartId(req.user?.userId, getSessionToken(req));
    const db = getDb();
    const row = db
      .prepare(
        `SELECT ci.id, (inv.stock_on_hand - inv.reserved_stock) as available
         FROM cart_items ci
         JOIN inventory inv ON inv.variant_id = ci.variant_id
         WHERE ci.id = ? AND ci.cart_id = ?`
      )
      .get(itemId, cartId) as { id: number; available: number } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Cart item not found.' });
      return;
    }
    if (qty > row.available) {
      res.status(400).json({ error: `Only ${row.available} left in stock.` });
      return;
    }
    db.prepare('UPDATE cart_items SET quantity = ? WHERE id = ?').run(qty, itemId);
    if (req.user?.userId) syncAbandonedCartForUser(req.user.userId, cartId);
    res.json(computeCartPayload(cartId));
  });

  router.delete('/cart/items/:itemId', (req: AuthRequest, res) => {
    const cartId = getOrCreateCartId(req.user?.userId, getSessionToken(req));
    const db = getDb();
    db.prepare('DELETE FROM cart_items WHERE id = ? AND cart_id = ?').run(Number(req.params.itemId), cartId);
    if (req.user?.userId) syncAbandonedCartForUser(req.user.userId, cartId);
    res.json(computeCartPayload(cartId));
  });

  router.post('/cart/coupon', (req: AuthRequest, res) => {
    const code = String((req.body as { code?: string }).code || '').trim().toUpperCase();
    const cartId = getOrCreateCartId(req.user?.userId, getSessionToken(req));
    const db = getDb();
    const coupon = db.prepare('SELECT * FROM coupons WHERE UPPER(code) = ? AND active = 1').get(code) as
      | { code: string; min_order_amount: number }
      | undefined;
    if (!coupon) {
      res.status(404).json({ error: 'Invalid or expired coupon code.' });
      return;
    }
    const current = computeCartPayload(cartId);
    if (current.subtotal < coupon.min_order_amount) {
      res.status(400).json({ error: `Minimum order value of ₹${coupon.min_order_amount} required for ${coupon.code}.` });
      return;
    }
    db.prepare('UPDATE carts SET coupon_code = ? WHERE id = ?').run(coupon.code, cartId);
    res.json(computeCartPayload(cartId));
  });

  router.delete('/cart/coupon', (req: AuthRequest, res) => {
    const cartId = getOrCreateCartId(req.user?.userId, getSessionToken(req));
    getDb().prepare("UPDATE carts SET coupon_code = '' WHERE id = ?").run(cartId);
    res.json(computeCartPayload(cartId));
  });

  router.get('/wishlist', (req: AuthRequest, res) => {
    const wishlistId = getOrCreateWishlistId(req.user?.userId, getSessionToken(req));
    const db = getDb();
    const items = db
      .prepare(
        `SELECT wi.id as wishlist_item_id, wi.product_id, wi.variant_id,
                p.name, p.slug, p.base_price, p.selling_price, p.discount_pct, p.rating_avg,
                b.name as brand_name,
                (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) as primary_image,
                (SELECT svg_type FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) as svg_type,
                COALESCE((SELECT SUM(inv.stock_on_hand - inv.reserved_stock) FROM product_variants pv JOIN inventory inv ON inv.variant_id = pv.id WHERE pv.product_id = p.id), 0) as total_stock
         FROM wishlist_items wi
         JOIN products p ON p.id = wi.product_id
         JOIN brands b ON b.id = p.brand_id
         WHERE wi.wishlist_id = ?
         ORDER BY wi.added_at DESC`
      )
      .all(wishlistId);
    res.json({ items });
  });

  router.post('/wishlist/toggle', (req: AuthRequest, res) => {
    const { productId, variantId = null } = req.body as { productId?: number; variantId?: number | null };
    const pId = Number(productId);
    if (!pId) {
      res.status(400).json({ error: 'Product ID required.' });
      return;
    }
    const wishlistId = getOrCreateWishlistId(req.user?.userId, getSessionToken(req));
    const db = getDb();
    const existing = db
      .prepare('SELECT id FROM wishlist_items WHERE wishlist_id = ? AND product_id = ?')
      .get(wishlistId, pId) as { id: number } | undefined;

    let saved = false;
    if (existing) {
      db.prepare('DELETE FROM wishlist_items WHERE id = ?').run(existing.id);
      saved = false;
    } else {
      db.prepare('INSERT INTO wishlist_items (wishlist_id, product_id, variant_id) VALUES (?, ?, ?)').run(
        wishlistId,
        pId,
        variantId
      );
      saved = true;
    }
    const countRow = db
      .prepare('SELECT COUNT(*) as cnt FROM wishlist_items WHERE wishlist_id = ?')
      .get(wishlistId) as { cnt: number };
    res.json({ saved, count: countRow.cnt });
  });

  router.post('/wishlist/move-to-bag/:productId', (req: AuthRequest, res) => {
    const pId = Number(req.params.productId);
    const { variantId } = req.body as { variantId?: number };
    const db = getDb();
    let vId = Number(variantId);
    if (!vId) {
      const firstAvail = db
        .prepare(
          `SELECT pv.id FROM product_variants pv
           JOIN inventory inv ON inv.variant_id = pv.id
           WHERE pv.product_id = ? AND (inv.stock_on_hand - inv.reserved_stock) > 0
           LIMIT 1`
        )
        .get(pId) as { id: number } | undefined;
      if (!firstAvail) {
        res.status(400).json({ error: 'This product is currently out of stock.' });
        return;
      }
      vId = firstAvail.id;
    }
    const cartId = getOrCreateCartId(req.user?.userId, getSessionToken(req));
    db.prepare(
      `INSERT INTO cart_items (cart_id, variant_id, quantity) VALUES (?, ?, 1)
       ON CONFLICT(cart_id, variant_id) DO UPDATE SET quantity = quantity + 1`
    ).run(cartId, vId);
    const wishlistId = getOrCreateWishlistId(req.user?.userId, getSessionToken(req));
    db.prepare('DELETE FROM wishlist_items WHERE wishlist_id = ? AND product_id = ?').run(wishlistId, pId);
    if (req.user?.userId) syncAbandonedCartForUser(req.user.userId, cartId);
    res.json({ ok: true, cart: computeCartPayload(cartId) });
  });

  // ---------------------------------------------------------------------------
  // CHECKOUT, RAZORPAY & ORDERS
  // ---------------------------------------------------------------------------
  router.get('/checkout/payment-config', (_req, res) => {
    const keyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
    res.json({
      razorpayEnabled: Boolean(keyId && keySecret),
      razorpayKeyId: keyId,
      supportedMethods: ['UPI', 'Credit Card', 'Debit Card', 'Net Banking', 'Cash on Delivery'],
    });
  });

  router.post('/checkout/razorpay-order', async (req: AuthRequest, res) => {
    const cartId = getOrCreateCartId(req.user?.userId, getSessionToken(req));
    const cart = computeCartPayload(cartId);
    if (cart.items.length === 0) {
      res.status(400).json({ error: 'Your shopping bag is empty.' });
      return;
    }
    const keyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';

    if (keyId && keySecret) {
      try {
        const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
        const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: cart.totalPayable * 100,
            currency: 'INR',
            receipt: `rcpt_${Date.now()}`,
          }),
        });
        if (!rzpRes.ok) {
          throw new Error(`Razorpay returned ${rzpRes.status}`);
        }
        const rzpOrder = (await rzpRes.json()) as { id: string; amount: number; currency: string };
        res.json({ mode: 'live', orderId: rzpOrder.id, amount: rzpOrder.amount, currency: rzpOrder.currency, keyId });
        return;
      } catch (err) {
        console.error('Razorpay API call failed:', err);
        res.status(502).json({ error: 'Unable to initialize Razorpay order. Please try Cash on Delivery or try again.' });
        return;
      }
    }

    // Verified checkout intent when live Razorpay credentials aren't configured
    res.json({
      mode: 'verified_checkout',
      orderId: `order_fexo_${crypto.randomBytes(6).toString('hex')}`,
      amount: cart.totalPayable * 100,
      currency: 'INR',
    });
  });

  router.post('/orders', (req: AuthRequest, res) => {
    const {
      address,
      paymentMethod,
      paymentDetails = {},
    } = req.body as {
      address?: {
        fullName?: string;
        mobile?: string;
        email?: string;
        line1?: string;
        line2?: string;
        city?: string;
        state?: string;
        pincode?: string;
      };
      paymentMethod?: string;
      paymentDetails?: {
        upiId?: string;
        last4?: string;
        bankName?: string;
        razorpayOrderId?: string;
        razorpayPaymentId?: string;
        razorpaySignature?: string;
      };
    };

    if (
      !address?.fullName?.trim() ||
      !/^[6-9][0-9]{9}$/.test((address.mobile || '').trim()) ||
      !address.email?.trim() ||
      !address.line1?.trim() ||
      !address.city?.trim() ||
      !address.state?.trim() ||
      !/^[1-9][0-9]{5}$/.test((address.pincode || '').trim())
    ) {
      res.status(400).json({ error: 'Please provide a complete delivery address with a valid 10-digit mobile and 6-digit PIN code.' });
      return;
    }

    const allowedMethods = ['UPI', 'Credit Card', 'Debit Card', 'Net Banking', 'Cash on Delivery'];
    if (!paymentMethod || !allowedMethods.includes(paymentMethod)) {
      res.status(400).json({ error: 'Please select a valid payment method.' });
      return;
    }

    if (paymentMethod === 'UPI' && paymentDetails.upiId && !/^[\w.-]+@[\w.-]+$/.test(paymentDetails.upiId.trim())) {
      res.status(400).json({ error: 'Please enter a valid UPI ID (e.g., name@okaxis).' });
      return;
    }

    // Verify Razorpay signature if live keys are configured and online method used
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
    if (keySecret && paymentMethod !== 'Cash on Delivery' && paymentDetails.razorpayPaymentId) {
      const hmac = crypto
        .createHmac('sha256', keySecret)
        .update(`${paymentDetails.razorpayOrderId}|${paymentDetails.razorpayPaymentId}`)
        .digest('hex');
      if (hmac !== paymentDetails.razorpaySignature) {
        res.status(400).json({ error: 'Payment signature verification failed.' });
        return;
      }
    }

    const db = getDb();
    const cartId = getOrCreateCartId(req.user?.userId, getSessionToken(req));
    const cart = computeCartPayload(cartId);
    if (cart.items.length === 0) {
      res.status(400).json({ error: 'Your shopping bag is empty.' });
      return;
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      // Re-verify inventory inside transaction lock
      for (const item of cart.items) {
        const inv = db
          .prepare('SELECT stock_on_hand, reserved_stock FROM inventory WHERE variant_id = ?')
          .get(item.variant_id) as { stock_on_hand: number; reserved_stock: number };
        if (!inv || inv.stock_on_hand - inv.reserved_stock < item.quantity) {
          throw new Error(`Insufficient stock for ${item.product_name} (${item.size_label}).`);
        }
      }

      const orderNumber = `FEXO-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
      const trackingCode = `FEXOTRK${Math.floor(1000000 + Math.random() * 9000000)}`;
      const paymentStatus = paymentMethod === 'Cash on Delivery' ? 'cod_pending' : 'paid';

      const orderRes = db
        .prepare(
          `INSERT INTO orders (
             order_number, user_id, guest_email, address_snapshot_json,
             subtotal, discount_total, coupon_code, coupon_discount,
             delivery_fee, tax_amount, total_amount,
             payment_method, payment_status, order_status, tracking_code
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?)`
        )
        .run(
          orderNumber,
          req.user?.userId ?? null,
          address.email.trim().toLowerCase(),
          JSON.stringify(address),
          cart.subtotal,
          cart.productDiscount,
          cart.couponCode,
          cart.couponDiscount,
          cart.deliveryFee,
          cart.taxAmount,
          cart.totalPayable,
          paymentMethod,
          paymentStatus,
          trackingCode
        );
      const orderId = Number(orderRes.lastInsertRowid);

      const insertItem = db.prepare(
        `INSERT INTO order_items (
           order_id, product_id, variant_id, sku, product_name, brand_name,
           size_label, colour_name, unit_price, mrp_price, quantity, line_total
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const decInv = db.prepare(
        `UPDATE inventory SET stock_on_hand = stock_on_hand - ?, updated_at = datetime('now') WHERE variant_id = ?`
      );
      const logAdj = db.prepare(
        `INSERT INTO inventory_adjustments (variant_id, delta, reason, adjusted_by) VALUES (?, ?, ?, ?)`
      );

      for (const item of cart.items) {
        insertItem.run(
          orderId,
          item.product_id,
          item.variant_id,
          item.sku,
          item.product_name,
          item.brand_name,
          item.size_label,
          item.colour_name,
          item.unit_price,
          item.mrp_price,
          item.quantity,
          item.unit_price * item.quantity
        );
        decInv.run(item.quantity, item.variant_id);
        logAdj.run(item.variant_id, -item.quantity, `Order ${orderNumber}`, address.email.trim());
      }

      const txRef = paymentDetails.razorpayPaymentId || `pay_${crypto.randomBytes(6).toString('hex')}`;
      const maskedLast4 = (paymentDetails.last4 || '').replace(/\D/g, '').slice(-4);
      db.prepare(
        `INSERT INTO payments (order_id, gateway, transaction_ref, method, amount, status, last4_masked)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        orderId,
        keySecret ? 'razorpay' : 'fexo_pay',
        txRef,
        paymentMethod,
        cart.totalPayable,
        paymentMethod === 'Cash on Delivery' ? 'pending' : 'captured',
        maskedLast4
      );

      if (req.user?.userId) {
        db.prepare(
          `INSERT INTO notifications (user_id, title, message, type, category, cta_label, cta_href, channel)
           VALUES (?, ?, ?, ?, 'Order Updates', 'Track Order', '/account', 'in_app')`
        ).run(
          req.user.userId,
          `Order ${orderNumber} Confirmed`,
          `Your order of ₹${cart.totalPayable.toLocaleString('en-IN')} is confirmed and being prepared.`,
          'order'
        );
      }

      db.prepare('DELETE FROM cart_items WHERE cart_id = ?').run(cartId);
      db.prepare("UPDATE carts SET coupon_code = '' WHERE id = ?").run(cartId);
      db.exec('COMMIT');

      if (req.user?.userId) {
        markCartRecoveredForUser(req.user.userId, orderId);
        attributeOrderToEngagement(req.user.userId, orderId, cart.totalPayable);
      }

      res.status(201).json({
        order: {
          id: orderId,
          order_number: orderNumber,
          tracking_code: trackingCode,
          total_amount: cart.totalPayable,
          payment_method: paymentMethod,
          payment_status: paymentStatus,
          order_status: 'confirmed',
          items: cart.items,
          address,
        },
      });
    } catch (err: unknown) {
      db.exec('ROLLBACK');
      const msg = err instanceof Error ? err.message : 'Unable to place order.';
      res.status(400).json({ error: msg });
    }
  });

  router.get('/orders', requireAuth, (req: AuthRequest, res) => {
    const db = getDb();
    const orders = db
      .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC')
      .all(req.user!.userId) as Array<Record<string, unknown>>;

    const enriched = orders.map((o) => ({
      ...o,
      address: JSON.parse(String(o.address_snapshot_json || '{}')),
      items: db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(Number(o.id)),
      returns: db.prepare('SELECT * FROM returns WHERE order_id = ?').all(Number(o.id)),
    }));
    res.json({ orders: enriched });
  });

  router.get('/orders/:orderNumber', (req: AuthRequest, res) => {
    const db = getDb();
    const order = db
      .prepare('SELECT * FROM orders WHERE order_number = ?')
      .get(req.params.orderNumber) as Record<string, unknown> | undefined;
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.user_id && req.user?.role !== 'admin' && req.user?.userId !== Number(order.user_id)) {
      res.status(403).json({ error: 'Access denied for this order.' });
      return;
    }
    const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(Number(order.id));
    const payment = db.prepare('SELECT method, status, transaction_ref, last4_masked, created_at FROM payments WHERE order_id = ?').get(Number(order.id));
    res.json({
      order: {
        ...order,
        address: JSON.parse(String(order.address_snapshot_json || '{}')),
        items,
        payment,
      },
    });
  });

  router.post('/orders/:id/cancel', requireAuth, (req: AuthRequest, res) => {
    const orderId = Number(req.params.id);
    const db = getDb();
    const order = db
      .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
      .get(orderId, req.user!.userId) as { id: number; order_status: string; order_number: string; total_amount: number; payment_method: string; payment_status: string } | undefined;

    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (!['pending', 'confirmed', 'packed'].includes(order.order_status)) {
      res.status(400).json({ error: 'Orders already shipped or delivered cannot be cancelled directly.' });
      return;
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(`UPDATE orders SET order_status = 'cancelled', updated_at = datetime('now') WHERE id = ?`).run(orderId);
      const items = db.prepare('SELECT variant_id, quantity FROM order_items WHERE order_id = ?').all(orderId) as Array<{
        variant_id: number;
        quantity: number;
      }>;
      for (const it of items) {
        db.prepare(`UPDATE inventory SET stock_on_hand = stock_on_hand + ?, updated_at = datetime('now') WHERE variant_id = ?`).run(
          it.quantity,
          it.variant_id
        );
        db.prepare(`INSERT INTO inventory_adjustments (variant_id, delta, reason, adjusted_by) VALUES (?, ?, ?, ?)`).run(
          it.variant_id,
          it.quantity,
          `Cancelled order ${order.order_number}`,
          req.user!.email
        );
      }
      if (order.payment_status === 'paid') {
        db.prepare(
          `INSERT INTO refunds (order_id, amount, method, status, reference_id) VALUES (?, ?, ?, 'processed', ?)`
        ).run(orderId, order.total_amount, order.payment_method, `rfnd_${crypto.randomBytes(5).toString('hex')}`);
      }
      db.exec('COMMIT');
      res.json({ ok: true });
    } catch {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Could not cancel order.' });
    }
  });

  router.post('/orders/:id/return', requireAuth, (req: AuthRequest, res) => {
    const orderId = Number(req.params.id);
    const { reason, requestType = 'return' } = req.body as { reason?: string; requestType?: 'return' | 'exchange' };
    if (!reason?.trim()) {
      res.status(400).json({ error: 'Please specify a reason for return or exchange.' });
      return;
    }
    const db = getDb();
    const order = db
      .prepare('SELECT id, order_status FROM orders WHERE id = ? AND user_id = ?')
      .get(orderId, req.user!.userId) as { id: number; order_status: string } | undefined;
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.order_status !== 'delivered') {
      res.status(400).json({ error: 'Return or exchange can only be requested after delivery.' });
      return;
    }
    db.prepare('INSERT INTO returns (order_id, user_id, reason, request_type) VALUES (?, ?, ?, ?)').run(
      orderId,
      req.user!.userId,
      reason.trim(),
      requestType === 'exchange' ? 'exchange' : 'return'
    );
    db.prepare(`UPDATE orders SET order_status = 'return_requested', updated_at = datetime('now') WHERE id = ?`).run(orderId);
    res.status(201).json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // ADMIN AUTH & DASHBOARD
  // ---------------------------------------------------------------------------
  router.get('/admin/auth/status', (_req, res) => {
    res.json(getAdminAuthStatus());
  });

  router.post('/admin/auth/claim', (req, res) => {
    const status = getAdminAuthStatus();
    if (status.configured) {
      res.status(409).json({ error: 'Admin passcode is already configured. Please sign in.' });
      return;
    }
    const { passcode, email = 'admin@fexo.com' } = req.body as { passcode?: string; email?: string };
    if (!passcode || passcode.length < 6) {
      res.status(400).json({ error: 'Please choose an admin passcode of at least 6 characters.' });
      return;
    }
    const db = getDb();
    const hashed = hashPassword(passcode);
    db.prepare(
      `INSERT INTO app_settings (key, value) VALUES ('admin_passcode_hash', ?)
       ON CONFLICT(key) DO NOTHING`
    ).run(hashed);

    const token = signToken({ userId: 0, email: email.trim(), role: 'admin', roleId: 1, roleName: 'Super Admin' }, 24);
    logActivity({ userId: 0, email: email.trim(), role: 'admin', roleId: 1, roleName: 'Super Admin', exp: 0 }, 'claim', 'users', 'Claimed first-run Super Admin passcode');
    res.status(201).json({ token, admin: { email: email.trim(), role: 'admin', roleId: 1, roleName: 'Super Admin' } });
  });

  router.post('/admin/auth/login', (req, res) => {
    const status = getAdminAuthStatus();
    if (!status.configured) {
      res.status(400).json({ error: 'Admin passcode has not been set up yet.' });
      return;
    }
    const { passcode } = req.body as { passcode?: string };
    if (!passcode || !verifyAdminPasscode(passcode)) {
      res.status(401).json({ error: 'Invalid admin passcode.' });
      return;
    }
    const token = signToken({ userId: 0, email: 'admin@fexo.com', role: 'admin', roleId: 1, roleName: 'Super Admin' }, 24);
    logActivity({ userId: 0, email: 'admin@fexo.com', role: 'admin', roleId: 1, roleName: 'Super Admin', exp: 0 }, 'login', 'users', 'Super Admin signed in via passcode');
    res.json({ token, admin: { email: 'admin@fexo.com', role: 'admin', roleId: 1, roleName: 'Super Admin' } });
  });

  router.get('/admin/overview', requirePermission('dashboard', 'view'), (_req, res) => {
    const db = getDb();
    const orderStats = db
      .prepare(
        `SELECT
           COUNT(*) as totalOrders,
           COALESCE(SUM(CASE WHEN order_status != 'cancelled' THEN total_amount ELSE 0 END), 0) as totalRevenue,
           COALESCE(SUM(CASE WHEN order_status IN ('pending', 'confirmed', 'packed', 'shipped') THEN 1 ELSE 0 END), 0) as pendingOrders,
           COALESCE(SUM(CASE WHEN order_status = 'delivered' THEN 1 ELSE 0 END), 0) as deliveredOrders,
           COALESCE(SUM(CASE WHEN order_status = 'cancelled' THEN 1 ELSE 0 END), 0) as cancelledOrders,
           COALESCE(SUM(CASE WHEN order_status IN ('return_requested', 'returned') THEN 1 ELSE 0 END), 0) as returnRequests
         FROM orders`
      )
      .get() as Record<string, number>;

    const totalCustomers = (db.prepare(`SELECT COUNT(*) as cnt FROM users WHERE role = 'customer'`).get() as { cnt: number }).cnt;
    const totalProducts = (db.prepare('SELECT COUNT(*) as cnt FROM products WHERE active = 1').get() as { cnt: number }).cnt;
    const unitsSold = (
      db
        .prepare(
          `SELECT COALESCE(SUM(oi.quantity), 0) as cnt FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.order_status != 'cancelled'`
        )
        .get() as { cnt: number }
    ).cnt;

    const validOrdersCount = Math.max(1, orderStats.totalOrders - orderStats.cancelledOrders);
    const averageOrderValue = Math.round(orderStats.totalRevenue / validOrdersCount);

    const dailySales = db
      .prepare(
        `SELECT DATE(created_at) as day, COUNT(*) as orders, COALESCE(SUM(total_amount), 0) as revenue
         FROM orders
         WHERE order_status != 'cancelled'
         GROUP BY DATE(created_at)
         ORDER BY day ASC
         LIMIT 14`
      )
      .all();

    const monthlyRevenue = db
      .prepare(
        `SELECT strftime('%Y-%m', created_at) as month, COALESCE(SUM(total_amount), 0) as revenue, COUNT(*) as orders
         FROM orders
         WHERE order_status != 'cancelled'
         GROUP BY strftime('%Y-%m', created_at)
         ORDER BY month ASC
         LIMIT 12`
      )
      .all();

    const categorySales = db
      .prepare(
        `SELECT c.name as category, COALESCE(SUM(oi.line_total), 0) as revenue, COALESCE(SUM(oi.quantity), 0) as units
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         JOIN products p ON p.id = oi.product_id
         JOIN categories c ON c.id = p.category_id
         WHERE o.order_status != 'cancelled'
         GROUP BY c.id
         ORDER BY revenue DESC`
      )
      .all();

    const topProducts = db
      .prepare(
        `SELECT p.id, p.name, b.name as brand_name, COALESCE(SUM(oi.quantity), 0) as units_sold, COALESCE(SUM(oi.line_total), 0) as revenue
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         JOIN products p ON p.id = oi.product_id
         JOIN brands b ON b.id = p.brand_id
         WHERE o.order_status != 'cancelled'
         GROUP BY p.id
         ORDER BY units_sold DESC, revenue DESC
         LIMIT 5`
      )
      .all();

    const statusDistribution = db
      .prepare('SELECT order_status as status, COUNT(*) as count FROM orders GROUP BY order_status')
      .all();

    res.json({
      kpis: {
        totalSales: unitsSold,
        totalOrders: orderStats.totalOrders,
        totalCustomers,
        totalProducts,
        pendingOrders: orderStats.pendingOrders,
        deliveredOrders: orderStats.deliveredOrders,
        cancelledOrders: orderStats.cancelledOrders,
        returnRequests: orderStats.returnRequests,
        totalRevenue: orderStats.totalRevenue,
        averageOrderValue,
      },
      charts: {
        dailySales,
        monthlyRevenue,
        categorySales,
        topProducts,
        statusDistribution,
      },
    });
  });

  router.get('/admin/products', requirePermission('products', 'view'), (_req, res) => {
    const db = getDb();
    const products = db
      .prepare(
        `SELECT p.*, c.name as category_name, sc.name as subcategory_name, b.name as brand_name,
                COALESCE((SELECT SUM(inv.stock_on_hand) FROM product_variants pv JOIN inventory inv ON inv.variant_id = pv.id WHERE pv.product_id = p.id), 0) as total_stock
         FROM products p
         JOIN categories c ON c.id = p.category_id
         LEFT JOIN subcategories sc ON sc.id = p.subcategory_id
         JOIN brands b ON b.id = p.brand_id
         ORDER BY p.id DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const withVariants = products.map((p) => ({
      ...p,
      variants: db
        .prepare(
          `SELECT pv.id, pv.sku, pv.price_override, ps.label as size, pc.name as colour, pc.hex_code,
                  inv.stock_on_hand, inv.reserved_stock
           FROM product_variants pv
           JOIN product_sizes ps ON ps.id = pv.size_id
           JOIN product_colours pc ON pc.id = pv.colour_id
           JOIN inventory inv ON inv.variant_id = pv.id
           WHERE pv.product_id = ?`
        )
        .all(Number(p.id)),
      images: db.prepare('SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order ASC').all(Number(p.id)),
    }));
    res.json({ products: withVariants });
  });

  router.post('/admin/products', requirePermission('products', 'create'), (req, res) => {
    const {
      name,
      skuPrefix,
      description,
      productType = 'Clothing',
      categoryId,
      subcategoryId = null,
      brandId,
      basePrice,
      sellingPrice,
      costPrice = 0,
      fabric = '100% Cotton',
      pattern = 'Solid',
      fit = 'Regular Fit',
      sleeve = '',
      material = '',
      movement = '',
      strapMaterial = '',
      dialColour = '',
      fragranceType = '',
      volumeSpec = '',
      occasion = 'Casual wear',
      washCare = 'Machine wash cold gentle',
      tags = '',
      svgType = 'tee',
      imageUrl = '',
      images,
      sizes = ['S', 'M', 'L'],
      colours = ['Obsidian Black'],
      initialStock = 10,
      isTrending = false,
      isNewArrival = true,
      isBestSeller = false,
    } = req.body as Record<string, unknown>;

    if (!String(name || '').trim() || !String(skuPrefix || '').trim() || !categoryId || !brandId) {
      res.status(400).json({ error: 'Name, SKU prefix, category, and brand are required.' });
      return;
    }

    const db = getDb();
    const mrp = Math.max(1, Number(basePrice) || 1999);
    const price = Math.max(1, Math.min(mrp, Number(sellingPrice) || mrp));
    const purchaseCost = Math.max(0, Number(costPrice ?? (req.body as Record<string, unknown>)?.cost_price) || 0);
    const discountPct = Math.round(((mrp - price) / mrp) * 100);
    const slug = `${String(name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')}-${Date.now().toString().slice(-4)}`;

    db.exec('BEGIN IMMEDIATE');
    try {
      const pRes = db
        .prepare(
          `INSERT INTO products (
             sku_prefix, name, slug, description, product_type, category_id, subcategory_id, brand_id,
             base_price, selling_price, discount_pct, cost_price, fabric, pattern, fit,
             sleeve, material, movement, strap_material, dial_colour, fragrance_type, volume_spec,
             occasion, wash_care, tags, is_trending, is_new_arrival, is_best_seller, is_featured, active
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`
        )
        .run(
          String(skuPrefix).trim().toUpperCase(),
          String(name).trim(),
          slug,
          String(description || "Tailored contemporary men's fashion piece crafted for comfort and clean form.").trim(),
          String(productType || 'Clothing'),
          Number(categoryId),
          subcategoryId ? Number(subcategoryId) : null,
          Number(brandId),
          mrp,
          price,
          discountPct,
          purchaseCost,
          String(fabric),
          String(pattern),
          String(fit),
          String(sleeve || ''),
          String(material || ''),
          String(movement || ''),
          String(strapMaterial || ''),
          String(dialColour || ''),
          String(fragranceType || ''),
          String(volumeSpec || ''),
          String(occasion),
          String(washCare),
          String(tags || ''),
          isTrending ? 1 : 0,
          isNewArrival ? 1 : 0,
          isBestSeller ? 1 : 0
        );
      const productId = Number(pRes.lastInsertRowid);

      const customImages = Array.isArray(images)
        ? images
            .map((im) => {
              const row = im as Record<string, unknown>;
              return {
                url: sanitizeUrl(String(row?.url || ''), ''),
                svgType: String(row?.svg_type || svgType || 'tee'),
                angleLabel: String(row?.angle_label || '').trim(),
                altText: String(row?.alt_text || '').trim(),
              };
            })
            .filter((im) => im.url)
        : [];

      if (customImages.length > 0) {
        const insImg = db.prepare(
          `INSERT INTO product_images (product_id, url, svg_type, angle_label, alt_text, sort_order) VALUES (?, ?, ?, ?, ?, ?)`
        );
        customImages.forEach((im, idx) => {
          insImg.run(
            productId,
            im.url,
            im.svgType,
            im.angleLabel || (idx === 0 ? 'Front Studio' : `Angle ${idx + 1}`),
            im.altText || String(name).trim(),
            idx + 1
          );
        });
      } else {
        db.prepare(
          `INSERT INTO product_images (product_id, url, svg_type, angle_label, alt_text, sort_order) VALUES (?, ?, ?, 'Front Studio', ?, 1)`
        ).run(productId, sanitizeUrl(String(imageUrl || ''), ''), String(svgType || 'tee'), String(name).trim());
        db.prepare(
          `INSERT INTO product_images (product_id, url, svg_type, angle_label, alt_text, sort_order) VALUES (?, '', ?, 'Detail View', ?, 2)`
        ).run(productId, String(svgType || 'tee'), String(name).trim());
      }

      const szArr = Array.isArray(sizes) && sizes.length > 0 ? sizes : ['M'];
      const colArr = Array.isArray(colours) && colours.length > 0 ? colours : ['Obsidian Black'];

      for (const colName of colArr) {
        const colRow = db.prepare('SELECT id FROM product_colours WHERE name = ?').get(String(colName)) as
          | { id: number }
          | undefined;
        if (!colRow) continue;
        for (const szLabel of szArr) {
          const szRow = db.prepare('SELECT id FROM product_sizes WHERE label = ?').get(String(szLabel)) as
            | { id: number }
            | undefined;
          if (!szRow) continue;
          const sku = `${String(skuPrefix).trim().toUpperCase()}-${String(colName).slice(0, 3).toUpperCase()}-${String(szLabel).replace(/\s+/g, '')}`;
          const vRes = db
            .prepare('INSERT INTO product_variants (product_id, sku, size_id, colour_id) VALUES (?, ?, ?, ?)')
            .run(productId, sku, szRow.id, colRow.id);
          db.prepare('INSERT INTO inventory (variant_id, stock_on_hand, reserved_stock) VALUES (?, ?, 0)').run(
            Number(vRes.lastInsertRowid),
            Math.max(0, Number(initialStock) || 10)
          );
        }
      }
      db.exec('COMMIT');
      if (isNewArrival && Number(initialStock || 10) > 0) {
        recordProductNotificationEvent('new_arrival', productId, { name: String(name).trim() });
      }
      res.status(201).json({ id: productId, slug });
    } catch (err: unknown) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create product.' });
    }
  });

  router.put('/admin/products/:id', requirePermission('products', 'edit'), (req, res) => {
    const productId = Number(req.params.id);
    const {
      name,
      basePrice,
      sellingPrice,
      description,
      active,
      isTrending,
      isNewArrival,
      occasion,
      sleeve = '',
      material = '',
      movement = '',
      strapMaterial = '',
      dialColour = '',
      fragranceType = '',
      volumeSpec = '',
    } = req.body as Record<string, unknown>;
    const db = getDb();
    const mrp = Math.max(1, Number(basePrice) || 1999);
    const price = Math.max(1, Math.min(mrp, Number(sellingPrice) || mrp));
    const discountPct = Math.round(((mrp - price) / mrp) * 100);
    const prev = db.prepare(`SELECT selling_price, is_new_arrival FROM products WHERE id = ?`).get(productId) as
      | { selling_price: number; is_new_arrival: number }
      | undefined;

    db.prepare(
      `UPDATE products
       SET name = ?, base_price = ?, selling_price = ?, discount_pct = ?, description = ?,
           active = ?, is_trending = ?, is_new_arrival = ?, occasion = ?,
           sleeve = ?, material = ?, movement = ?, strap_material = ?, dial_colour = ?, fragrance_type = ?, volume_spec = ?
       WHERE id = ?`
    ).run(
      String(name || '').trim(),
      mrp,
      price,
      discountPct,
      String(description || '').trim(),
      active === false ? 0 : 1,
      isTrending ? 1 : 0,
      isNewArrival ? 1 : 0,
      String(occasion || 'Casual wear'),
      String(sleeve || ''),
      String(material || ''),
      String(movement || ''),
      String(strapMaterial || ''),
      String(dialColour || ''),
      String(fragranceType || ''),
      String(volumeSpec || ''),
      productId
    );
    if (active !== false && prev) {
      if (isNewArrival && prev.is_new_arrival !== 1) {
        recordProductNotificationEvent('new_arrival', productId);
      }
      if (price < prev.selling_price && ((prev.selling_price - price) / prev.selling_price) * 100 >= 5) {
        recordProductNotificationEvent('price_drop', productId, { previousPrice: prev.selling_price, newPrice: price });
      }
    }
    res.json({ ok: true });
  });

  router.delete('/admin/products/:id', requirePermission('products', 'delete'), (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const refs = (db.prepare('SELECT COUNT(*) as cnt FROM order_items WHERE product_id = ?').get(id) as { cnt: number }).cnt;
    if (refs === 0) {
      db.prepare('DELETE FROM products WHERE id = ?').run(id);
      res.json({ ok: true, mode: 'deleted' });
    } else {
      db.prepare("UPDATE products SET active = 0, status = 'draft' WHERE id = ?").run(id);
      res.json({ ok: true, mode: 'archived' });
    }
  });

  router.get('/admin/categories', requirePermission('categories', 'view'), (_req, res) => {
    const db = getDb();
    const categories = db.prepare('SELECT * FROM categories ORDER BY sort_order ASC').all() as Array<{ id: number }>;
    const subs = db.prepare('SELECT * FROM subcategories ORDER BY sort_order ASC').all() as Array<{ category_id: number }>;
    res.json({
      categories: categories.map((c) => ({ ...c, subcategories: subs.filter((s) => s.category_id === c.id) })),
    });
  });

  router.post('/admin/categories', requirePermission('categories', 'create'), (req, res) => {
    const { name, imageUrl = '', isNav = true } = req.body as { name?: string; imageUrl?: string; isNav?: boolean };
    if (!name?.trim()) {
      res.status(400).json({ error: 'Category name required.' });
      return;
    }
    const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const result = getDb()
      .prepare('INSERT INTO categories (name, slug, image_url, sort_order, is_nav) VALUES (?, ?, ?, 99, ?)')
      .run(name.trim().toUpperCase(), slug, imageUrl, isNav ? 1 : 0);
    res.status(201).json({ id: Number(result.lastInsertRowid) });
  });

  router.post('/admin/subcategories', requirePermission('categories', 'create'), (req, res) => {
    const { categoryId, name } = req.body as { categoryId?: number; name?: string };
    if (!categoryId || !name?.trim()) {
      res.status(400).json({ error: 'Category and subcategory name required.' });
      return;
    }
    const slug = `${categoryId}-${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    const result = getDb()
      .prepare('INSERT INTO subcategories (category_id, name, slug, sort_order) VALUES (?, ?, ?, 99)')
      .run(Number(categoryId), name.trim(), slug);
    res.status(201).json({ id: Number(result.lastInsertRowid) });
  });

  router.get('/admin/brands', requirePermission('brands', 'view'), (_req, res) => {
    res.json({ brands: getDb().prepare('SELECT * FROM brands ORDER BY name ASC').all() });
  });

  router.post('/admin/brands', requirePermission('brands', 'create'), (req, res) => {
    const { name, tagline = '', featured = true } = req.body as { name?: string; tagline?: string; featured?: boolean };
    if (!name?.trim()) {
      res.status(400).json({ error: 'Brand name required.' });
      return;
    }
    const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const result = getDb()
      .prepare('INSERT INTO brands (name, slug, tagline, featured) VALUES (?, ?, ?, ?)')
      .run(name.trim().toUpperCase(), slug, tagline.trim(), featured ? 1 : 0);
    res.status(201).json({ id: Number(result.lastInsertRowid) });
  });

  router.put('/admin/brands/:id', requirePermission('brands', 'edit'), (req, res) => {
    const { name, tagline, logoUrl, bannerUrl, description, featured, active } = req.body as {
      name?: string; tagline?: string; logoUrl?: string; bannerUrl?: string; description?: string; featured?: boolean; active?: boolean;
    };
    getDb()
      .prepare('UPDATE brands SET name = ?, tagline = ?, logo_url = ?, banner_url = ?, description = ?, featured = ?, active = ? WHERE id = ?')
      .run(
        String(name || '').trim().toUpperCase(),
        String(tagline || '').trim(),
        String(logoUrl || '').trim(),
        String(bannerUrl || '').trim(),
        String(description || '').trim(),
        featured ? 1 : 0,
        active === false ? 0 : 1,
        Number(req.params.id)
      );
    res.json({ ok: true });
  });

  router.get('/admin/orders', requirePermission('orders', 'view'), (_req, res) => {
    const db = getDb();
    const orders = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all() as Array<Record<string, unknown>>;
    const enriched = orders.map((o) => ({
      ...o,
      address: JSON.parse(String(o.address_snapshot_json || '{}')),
      items: db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(Number(o.id)),
      returns: db.prepare('SELECT * FROM returns WHERE order_id = ?').all(Number(o.id)),
      refunds: db.prepare('SELECT * FROM refunds WHERE order_id = ?').all(Number(o.id)),
    }));
    res.json({ orders: enriched });
  });

  router.patch('/admin/orders/:id/status', requirePermission('orders', 'edit'), (req, res) => {
    const orderId = Number(req.params.id);
    const { orderStatus, returnAction } = req.body as { orderStatus?: string; returnAction?: 'approve' | 'complete' | 'reject' };
    const db = getDb();
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as
      | { id: number; order_number: string; total_amount: number; payment_method: string; user_id: number | null }
      | undefined;
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    if (orderStatus) {
      db.prepare(`UPDATE orders SET order_status = ?, updated_at = datetime('now') WHERE id = ?`).run(orderStatus, orderId);
      if (order.user_id) {
        db.prepare(
          `INSERT INTO notifications (user_id, title, message, type, category, cta_label, cta_href, channel)
           VALUES (?, ?, ?, ?, 'Order Updates', 'Track Order', '/account', 'in_app')`
        ).run(
          order.user_id,
          `Order ${order.order_number} Updated`,
          `Your order status is now: ${orderStatus.replace('_', ' ')}.`,
          'order'
        );
      }
    }

    if (returnAction) {
      const retStatus = returnAction === 'approve' ? 'approved' : returnAction === 'complete' ? 'completed' : 'rejected';
      db.prepare('UPDATE returns SET status = ? WHERE order_id = ?').run(retStatus, orderId);
      if (returnAction === 'complete') {
        db.prepare(`UPDATE orders SET order_status = 'returned', updated_at = datetime('now') WHERE id = ?`).run(orderId);
        db.prepare(
          `INSERT INTO refunds (order_id, amount, method, status, reference_id) VALUES (?, ?, ?, 'processed', ?)`
        ).run(orderId, order.total_amount, order.payment_method, `rfnd_${crypto.randomBytes(5).toString('hex')}`);
      }
    }
    res.json({ ok: true });
  });

  router.get('/admin/customers', requirePermission('customers', 'view'), (_req, res) => {
    const db = getDb();
    const customers = db
      .prepare(
        `SELECT u.id, u.email, u.full_name, u.phone, u.status, u.created_at,
                cp.loyalty_tier, cp.preferred_size,
                COUNT(o.id) as order_count,
                COALESCE(SUM(CASE WHEN o.order_status != 'cancelled' THEN o.total_amount ELSE 0 END), 0) as lifetime_spend
         FROM users u
         LEFT JOIN customer_profiles cp ON cp.user_id = u.id
         LEFT JOIN orders o ON o.user_id = u.id
         WHERE u.role = 'customer'
         GROUP BY u.id
         ORDER BY lifetime_spend DESC`
      )
      .all();
    res.json({ customers });
  });

  router.get('/admin/inventory', requirePermission('inventory', 'view'), (_req, res) => {
    const db = getDb();
    const variants = db
      .prepare(
        `SELECT pv.id as variant_id, pv.sku, p.id as product_id, p.name as product_name, b.name as brand_name,
                ps.label as size, pc.name as colour,
                inv.stock_on_hand, inv.reserved_stock, inv.low_stock_threshold,
                (inv.stock_on_hand - inv.reserved_stock) as available_stock,
                inv.updated_at
         FROM product_variants pv
         JOIN products p ON p.id = pv.product_id
         JOIN brands b ON b.id = p.brand_id
         JOIN product_sizes ps ON ps.id = pv.size_id
         JOIN product_colours pc ON pc.id = pv.colour_id
         JOIN inventory inv ON inv.variant_id = pv.id
         ORDER BY available_stock ASC, p.name ASC`
      )
      .all();

    const adjustments = db
      .prepare(
        `SELECT ia.*, pv.sku, p.name as product_name
         FROM inventory_adjustments ia
         JOIN product_variants pv ON pv.id = ia.variant_id
         JOIN products p ON p.id = pv.product_id
         ORDER BY ia.created_at DESC
         LIMIT 25`
      )
      .all();

    res.json({ variants, adjustments });
  });

  router.post('/admin/inventory/adjust', requirePermission('inventory', 'edit'), (req, res) => {
    const { variantId, delta, reason = 'Manual stock adjustment' } = req.body as {
      variantId?: number;
      delta?: number;
      reason?: string;
    };
    const vId = Number(variantId);
    const d = Number(delta);
    if (!vId || !Number.isInteger(d) || d === 0) {
      res.status(400).json({ error: 'Valid variant ID and non-zero integer delta required.' });
      return;
    }
    const db = getDb();
    const prevInv = db
      .prepare(
        `SELECT pv.product_id, (inv.stock_on_hand - inv.reserved_stock) as avail
         FROM product_variants pv JOIN inventory inv ON inv.variant_id = pv.id
         WHERE pv.id = ?`
      )
      .get(vId) as { product_id: number; avail: number } | undefined;
    db.prepare(
      `UPDATE inventory SET stock_on_hand = MAX(0, stock_on_hand + ?), updated_at = datetime('now') WHERE variant_id = ?`
    ).run(d, vId);
    db.prepare('INSERT INTO inventory_adjustments (variant_id, delta, reason, adjusted_by) VALUES (?, ?, ?, ?)').run(
      vId,
      d,
      String(reason).trim(),
      'admin'
    );
    if (prevInv && prevInv.avail <= 0 && prevInv.avail + d > 0) {
      recordProductNotificationEvent('back_in_stock', prevInv.product_id, { variantId: vId });
    }
    res.json({ ok: true });
  });

  router.get('/admin/promotions', requirePermission('coupons', 'view'), (_req, res) => {
    const db = getDb();
    res.json({
      coupons: db.prepare('SELECT * FROM coupons ORDER BY id DESC').all(),
      banners: db.prepare('SELECT * FROM banners ORDER BY slot_type ASC, sort_order ASC').all(),
    });
  });

  router.post('/admin/coupons', requirePermission('coupons', 'create'), (req, res) => {
    const { code, title, discountType = 'percent', discountValue, minOrderAmount = 999, maxDiscount = 1500 } =
      req.body as Record<string, unknown>;
    if (!String(code || '').trim() || !String(title || '').trim() || !Number(discountValue)) {
      res.status(400).json({ error: 'Coupon code, title, and discount value required.' });
      return;
    }
    const result = getDb()
      .prepare(
        `INSERT INTO coupons (code, title, discount_type, discount_value, min_order_amount, max_discount, active)
         VALUES (?, ?, ?, ?, ?, ?, 1)`
      )
      .run(
        String(code).trim().toUpperCase(),
        String(title).trim(),
        discountType === 'flat' ? 'flat' : 'percent',
        Number(discountValue),
        Number(minOrderAmount) || 0,
        Number(maxDiscount) || 0
      );
    res.status(201).json({ id: Number(result.lastInsertRowid) });
  });

  router.patch('/admin/coupons/:id', requirePermission('coupons', 'edit'), (req, res) => {
    const { active } = req.body as { active?: boolean };
    getDb().prepare('UPDATE coupons SET active = ? WHERE id = ?').run(active ? 1 : 0, Number(req.params.id));
    res.json({ ok: true });
  });

  router.post('/admin/banners', requirePermission('homepage', 'create'), (req, res) => {
    const { title, subtitle, ctaLabel, ctaHref, imageUrl = '', slotType = 'announcement' } =
      req.body as Record<string, string>;
    if (!title?.trim()) {
      res.status(400).json({ error: 'Banner title is required.' });
      return;
    }
    const result = getDb()
      .prepare(
        `INSERT INTO banners (title, subtitle, cta_label, cta_href, image_url, slot_type, sort_order, active)
         VALUES (?, ?, ?, ?, ?, ?, 1, 1)`
      )
      .run(
        title.trim(),
        (subtitle || '').trim(),
        (ctaLabel || 'Shop Now').trim(),
        (ctaHref || '/shop').trim(),
        imageUrl.trim(),
        slotType
      );
    res.status(201).json({ id: Number(result.lastInsertRowid) });
  });

  router.patch('/admin/banners/:id', requirePermission('homepage', 'edit'), (req, res) => {
    const { active } = req.body as { active?: boolean };
    getDb().prepare('UPDATE banners SET active = ? WHERE id = ?').run(active ? 1 : 0, Number(req.params.id));
    res.json({ ok: true });
  });

  router.get('/admin/reports', requirePermission('reports', 'view'), (req, res) => {
    const type = String(req.query.type || 'sales');
    const db = getDb();
    let rows: Array<Record<string, unknown>> = [];
    if (type === 'products') {
      rows = db
        .prepare(
          `SELECT p.sku_prefix, p.name, b.name as brand, c.name as category, p.selling_price, p.discount_pct,
                  COALESCE(SUM(oi.quantity), 0) as units_sold, COALESCE(SUM(oi.line_total), 0) as revenue
           FROM products p
           JOIN brands b ON b.id = p.brand_id
           JOIN categories c ON c.id = p.category_id
           LEFT JOIN order_items oi ON oi.product_id = p.id
           GROUP BY p.id ORDER BY revenue DESC`
        )
        .all() as Array<Record<string, unknown>>;
    } else if (type === 'customers') {
      rows = db
        .prepare(
          `SELECT u.full_name, u.email, u.phone, COUNT(o.id) as orders, COALESCE(SUM(o.total_amount), 0) as total_spend
           FROM users u LEFT JOIN orders o ON o.user_id = u.id
           WHERE u.role = 'customer' GROUP BY u.id ORDER BY total_spend DESC`
        )
        .all() as Array<Record<string, unknown>>;
    } else if (type === 'inventory') {
      rows = db
        .prepare(
          `SELECT pv.sku, p.name, ps.label as size, pc.name as colour, inv.stock_on_hand, inv.reserved_stock,
                  (inv.stock_on_hand - inv.reserved_stock) as available
           FROM product_variants pv
           JOIN products p ON p.id = pv.product_id
           JOIN product_sizes ps ON ps.id = pv.size_id
           JOIN product_colours pc ON pc.id = pv.colour_id
           JOIN inventory inv ON inv.variant_id = pv.id
           ORDER BY available ASC`
        )
        .all() as Array<Record<string, unknown>>;
    } else {
      rows = db
        .prepare(
          `SELECT order_number, order_status, payment_method, payment_status, subtotal, coupon_discount, delivery_fee, total_amount, created_at
           FROM orders ORDER BY created_at DESC`
        )
        .all() as Array<Record<string, unknown>>;
    }
    res.json({ type, rows });
  });

  registerCmsPublicRoutes(router);
  registerCmsAdminRoutes(router);
  registerEngagementRoutes(router);

  return router;
}
