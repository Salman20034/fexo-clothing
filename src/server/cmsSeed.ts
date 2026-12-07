import { getDb } from './db.ts';

export const ADMIN_MODULE_KEYS = [
  'dashboard',
  'website_builder',
  'homepage',
  'products',
  'categories',
  'brands',
  'collections',
  'inventory',
  'orders',
  'customers',
  'coupons',
  'navigation',
  'media',
  'pages',
  'header',
  'footer',
  'theme',
  'reviews',
  'seo',
  'emails',
  'engagement',
  'shipping',
  'payments',
  'tax',
  'users',
  'reports',
  'settings',
  'activity',
] as const;

export function buildCurrentCmsBundle() {
  const db = getDb();
  const theme = db.prepare(`SELECT * FROM theme_settings WHERE state = 'draft'`).get() as Record<string, unknown> | undefined;
  const publishedTheme = db.prepare(`SELECT * FROM theme_settings WHERE state = 'published'`).get() as Record<string, unknown> | undefined;
  const sectionsDraft = db
    .prepare(`SELECT * FROM homepage_sections WHERE status = 'draft' ORDER BY sort_order ASC`)
    .all();
  const sectionsPublished = db
    .prepare(`SELECT * FROM homepage_sections WHERE status = 'published' ORDER BY sort_order ASC`)
    .all();
  const footerDraft = db.prepare(`SELECT * FROM footer_settings WHERE state = 'draft'`).get();
  const footerPublished = db.prepare(`SELECT * FROM footer_settings WHERE state = 'published'`).get();
  const footerColumns = db.prepare(`SELECT * FROM footer_columns ORDER BY sort_order ASC`).all() as Array<{ id: number }>;
  const footerLinks = db.prepare(`SELECT * FROM footer_links ORDER BY sort_order ASC`).all() as Array<{ column_id: number }>;
  const navMenus = db.prepare(`SELECT * FROM navigation_menus`).all() as Array<{ id: number }>;
  const navItems = db.prepare(`SELECT * FROM navigation_items ORDER BY sort_order ASC`).all() as Array<{ menu_id: number }>;
  const seoDraft = db.prepare(`SELECT * FROM seo_settings WHERE state = 'draft'`).get();
  const seoPublished = db.prepare(`SELECT * FROM seo_settings WHERE state = 'published'`).get();
  const settingsRows = db.prepare(`SELECT setting_key, value_json FROM website_settings`).all() as Array<{
    setting_key: string;
    value_json: string;
  }>;

  const settingsMap: Record<string, unknown> = {};
  for (const row of settingsRows) {
    try {
      settingsMap[row.setting_key] = JSON.parse(row.value_json);
    } catch {
      settingsMap[row.setting_key] = row.value_json;
    }
  }

  return {
    themeDraft: theme || publishedTheme,
    themePublished: publishedTheme || theme,
    sectionsDraft,
    sectionsPublished,
    footerDraft: footerDraft || footerPublished,
    footerPublished: footerPublished || footerDraft,
    footerColumns: footerColumns.map((col) => ({
      ...col,
      links: footerLinks.filter((l) => l.column_id === col.id),
    })),
    navigationMenus: navMenus.map((m) => ({
      ...m,
      items: navItems.filter((it) => it.menu_id === m.id),
    })),
    seoDraft: seoDraft || seoPublished,
    seoPublished: seoPublished || seoDraft,
    settings: settingsMap,
  };
}

export function seedEnterpriseCms() {
  const db = getDb();

  // 1. Seed Roles & Permissions
  const roleCount = (db.prepare('SELECT COUNT(*) as cnt FROM admin_roles').get() as { cnt: number }).cnt;
  if (roleCount === 0) {
    const rolesSpec = [
      {
        name: 'Super Admin',
        slug: 'super-admin',
        description: 'Unrestricted access to every store, CMS, publishing, security, and financial configuration.',
        modules: '*' as const,
      },
      {
        name: 'Store Manager',
        slug: 'store-manager',
        description: 'Oversees men’s catalog, orders, inventory, promotions, analytics, and store operations.',
        modules: ['dashboard', 'products', 'categories', 'brands', 'collections', 'inventory', 'orders', 'customers', 'coupons', 'reviews', 'engagement', 'reports', 'shipping', 'activity'],
      },
      {
        name: 'Product Manager',
        slug: 'product-manager',
        description: 'Manages products, variants, pricing, categories, brands, collections, and media assets.',
        modules: ['dashboard', 'products', 'categories', 'brands', 'collections', 'media', 'reviews'],
      },
      {
        name: 'Inventory Manager',
        slug: 'inventory-manager',
        description: 'Controls variant stock levels, thresholds, adjustments, and stock reports.',
        modules: ['dashboard', 'inventory', 'products', 'reports'],
      },
      {
        name: 'Order Manager',
        slug: 'order-manager',
        description: 'Processes orders, shipping status, returns, refunds, and customer lookups.',
        modules: ['dashboard', 'orders', 'customers', 'shipping', 'reports'],
      },
      {
        name: 'Content Manager',
        slug: 'content-manager',
        description: 'Designs homepage sections, header/mega menus, footer, pages, media library, and SEO.',
        modules: ['dashboard', 'website_builder', 'homepage', 'navigation', 'media', 'pages', 'header', 'footer', 'theme', 'seo'],
      },
      {
        name: 'Marketing Manager',
        slug: 'marketing-manager',
        description: 'Manages coupons, promotional banners, collections, email templates, automated campaigns, and SEO.',
        modules: ['dashboard', 'collections', 'coupons', 'homepage', 'emails', 'engagement', 'seo', 'reports'],
      },
    ];

    const insertRole = db.prepare('INSERT INTO admin_roles (name, slug, description, is_system) VALUES (?, ?, ?, 1)');
    const insertPerm = db.prepare(
      `INSERT INTO admin_permissions (role_id, module_key, can_view, can_create, can_edit, can_delete, can_publish)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );

    for (const r of rolesSpec) {
      const res = insertRole.run(r.name, r.slug, r.description);
      const roleId = Number(res.lastInsertRowid);
      for (const mod of ADMIN_MODULE_KEYS) {
        const allow = r.modules === '*' || r.modules.includes(mod);
        const canPublish = r.modules === '*' || (r.slug === 'content-manager' || r.slug === 'store-manager') ? (allow ? 1 : 0) : 0;
        insertPerm.run(roleId, mod, allow ? 1 : 0, allow ? 1 : 0, allow ? 1 : 0, r.slug === 'super-admin' || allow ? (allow ? 1 : 0) : 0, canPublish);
      }
    }
  }

  // 2. Fallback Men's Collections if seed.ts did not already populate them
  const collCount = (db.prepare('SELECT COUNT(*) as cnt FROM collections').get() as { cnt: number }).cnt;
  if (collCount === 0) {
    const collectionsData = [
      {
        name: 'Casual Collection',
        slug: 'casual-collection',
        type: 'featured',
        description: 'Effortless everyday staples in organic linen, pima cotton, and relaxed denim.',
        banner_image: '/src/assets/images/cat_menswear_studio_1796490703099.jpg',
        cta_label: 'Shop Casual',
        target_url: '/collection/casual-collection',
        sort_order: 1,
      },
      {
        name: 'Office Collection',
        slug: 'office-collection',
        type: 'featured',
        description: 'Crisp non-iron poplins, Italian wool trousers, and leather dress shoes.',
        banner_image: '/src/assets/images/hero_menswear_formal_1796562232143.jpg',
        cta_label: 'Shop Office',
        target_url: '/collection/office-collection',
        sort_order: 2,
      },
      {
        name: 'Premium Collection',
        slug: 'premium-collection',
        type: 'featured',
        description: 'Limited-run cashmere blends, Swiss-inspired watches, and calfskin craft.',
        banner_image: '/src/assets/images/cat_watches_studio_1796562231433.jpg',
        cta_label: 'Explore Premium',
        target_url: '/collection/premium-collection',
        sort_order: 3,
      },
      {
        name: 'Wedding Collection',
        slug: 'wedding-collection',
        type: 'seasonal',
        description: 'Handloom ivory bandhgalas, silk kurtas, and hand-stitched mojari loafers.',
        banner_image: '/src/assets/images/cat_mens_ethnic_studio_1796562233485.jpg',
        cta_label: 'Shop Wedding',
        target_url: '/collection/wedding-collection',
        sort_order: 4,
      },
    ];
    const insertColl = db.prepare(
      `INSERT INTO collections (name, slug, collection_type, description, banner_image, cta_label, target_url, seo_title, seo_description, sort_order, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );
    for (const c of collectionsData) {
      insertColl.run(c.name, c.slug, c.type, c.description, c.banner_image, c.cta_label, c.target_url, `${c.name} | FEXO`, c.description, c.sort_order);
    }
  }

  // 3. Seed Theme Settings (Draft + Published)
  const themeCount = (db.prepare('SELECT COUNT(*) as cnt FROM theme_settings').get() as { cnt: number }).cnt;
  if (themeCount === 0) {
    const coloursJson = JSON.stringify({
      primary: '#111111',
      secondary: '#F5F2EC',
      background: '#FFFFFF',
      text: '#111111',
      mutedText: '#52525B',
      accent: '#C9BBA8',
      accentDeep: '#8A7356',
      buttonBg: '#111111',
      buttonText: '#FFFFFF',
      border: '#E8E8E8',
    });
    const typographyJson = JSON.stringify({
      headingFont: 'Cormorant Garamond',
      bodyFont: 'Plus Jakarta Sans',
      navFont: 'Plus Jakarta Sans',
      monoFont: 'JetBrains Mono',
      h1Size: '60px',
      bodySize: '15px',
      navSize: '11px',
      headingWeight: '600',
      letterSpacing: '0.02em',
    });
    const layoutJson = JSON.stringify({
      maxContentWidth: '1440px',
      sectionSpacing: '56px',
      productCardStyle: 'editorial-clean',
      buttonRadius: '4px',
      borderRadius: '6px',
      headerLayout: 'classic-centered',
      footerLayout: '5-column-dark',
    });
    const insertTheme = db.prepare(
      `INSERT INTO theme_settings (state, brand_name, logo_url, logo_dark_url, favicon_url, tagline, description, colours_json, typography_json, layout_json)
       VALUES (?, 'FEXO', '/assets/fexo-logo-dark.png', '/assets/fexo-logo-white.png', '/favicon.png',
               'FEXO – Redefining Modern Men''s Style.',
               'Contemporary men''s fashion, footwear, horology, accessories, grooming, and performance essentials.',
               ?, ?, ?)`
    );
    insertTheme.run('published', coloursJson, typographyJson, layoutJson);
    insertTheme.run('draft', coloursJson, typographyJson, layoutJson);
  }

  // 4. Seed Website Settings (Header, Shipping, Payment, Tax, General)
  const wsCount = (db.prepare('SELECT COUNT(*) as cnt FROM website_settings').get() as { cnt: number }).cnt;
  if (wsCount === 0) {
    const defaults: Array<{ group: string; key: string; value: Record<string, unknown> }> = [
      {
        group: 'header',
        key: 'header_config_published',
        value: {
          logoUrl: '/assets/fexo-logo-dark.png',
          logoWidth: 108,
          logoHeight: 38,
          logoPosition: 'left',
          bgColor: '#FFFFFF',
          textColor: '#111111',
          headerHeight: 68,
          navFont: 'Plus Jakarta Sans',
          navFontSize: 11,
          searchPlaceholder: 'Search shirts, sneakers, watches, oud...',
          searchWidth: 236,
          searchHeight: 36,
          showSearch: true,
          showProfileIcon: true,
          showWishlistIcon: true,
          showBagIcon: true,
          iconColor: '#111111',
          iconSize: 20,
          stickyHeader: true,
          mobileCompactLogo: true,
          announcementEnabled: true,
          announcementBg: '#111111',
          announcementTextColor: '#F5F2EC',
          announcementMessages: [
            {
              text: 'FEXO – Redefining Modern Men’s Style · Complimentary shipping above ₹1,999 · Code: FEXO10',
              href: '/shop/new-arrivals',
            },
            {
              text: 'New Season 2026 Tailoring, Watches & Oud Grooming Live · 10% Off with FEXO10',
              href: '/shop/clothing',
            },
          ],
        },
      },
      {
        group: 'shipping',
        key: 'shipping_config',
        value: {
          standardFee: 99,
          freeShippingThreshold: 1999,
          expressFee: 199,
          codEnabled: true,
          codFee: 0,
          metroEstimate: '2–3 business days',
          standardEstimate: '3–5 business days',
          providers: ['FEXO Express Air', 'BlueDart Surface', 'Delhivery Direct'],
          zones: [
            { name: 'Metro Cities (Mumbai, Delhi NCR, Bengaluru, Hyderabad)', rate: 99, days: '2–3 days', cod: true },
            { name: 'Tier 1 & Tier 2 Cities', rate: 99, days: '3–5 days', cod: true },
            { name: 'Remote & North-East PINs', rate: 149, days: '5–7 days', cod: false },
          ],
        },
      },
      {
        group: 'payment',
        key: 'payment_config',
        value: {
          gatewayName: 'FEXO Verified Checkout',
          mode: 'sandbox',
          upiEnabled: true,
          cardsEnabled: true,
          netBankingEnabled: true,
          codEnabled: true,
          autoCapture: true,
          currency: 'INR',
        },
      },
      {
        group: 'tax',
        key: 'tax_config',
        value: {
          taxEnabled: true,
          pricesIncludeTax: true,
          defaultTaxLabel: 'GST',
          defaultRatePct: 5,
          highValueThreshold: 1000,
          highValueRatePct: 12,
          showTaxBreakdownInCart: true,
          showTaxOnInvoice: true,
          categories: [
            { name: 'Apparel GST 5%', rate: 5 },
            { name: 'Luxury Apparel GST 12%', rate: 12 },
            { name: 'Footwear & Leather GST 12%', rate: 12 },
            { name: 'Accessories & Watches GST 18%', rate: 18 },
            { name: 'Grooming & Fragrance GST 18%', rate: 18 },
          ],
        },
      },
      {
        group: 'general',
        key: 'general_config',
        value: {
          storeName: 'FEXO',
          supportEmail: 'concierge@fexo.com',
          supportPhone: '+91 22 4890 1122',
          supportHours: 'Monday to Saturday, 10:00 AM – 7:00 PM IST',
          currencyCode: 'INR',
          currencySymbol: '₹',
          orderPrefix: 'FX-2026-',
          maintenanceMode: false,
        },
      },
    ];
    const insertWS = db.prepare('INSERT INTO website_settings (setting_group, setting_key, value_json) VALUES (?, ?, ?)');
    for (const d of defaults) {
      insertWS.run(d.group, d.key, JSON.stringify(d.value));
      if (d.key === 'header_config_published') {
        insertWS.run('header', 'header_config_draft', JSON.stringify(d.value));
      }
    }
  }

  // 5. Seed 14 Men-Only Homepage Sections (Draft & Published) matching the 15-section flow
  const hpCount = (db.prepare('SELECT COUNT(*) as cnt FROM homepage_sections').get() as { cnt: number }).cnt;
  if (hpCount === 0) {
    const defaultSections = [
      {
        section_key: 'hero_campaign',
        section_type: 'hero_banner',
        title: 'Hero Banner Carousel',
        sort_order: 1,
        visible: 1,
        config: {
          eyebrow: 'FEXO / NEW SEASON 2026',
          heading: 'DRESS BEYOND ORDINARY.',
          subheading: 'Contemporary men’s fashion, precision footwear, horology, and grooming engineered for modern style.',
          primaryCtaText: 'SHOP MEN',
          primaryCtaHref: '/shop/clothing',
          secondaryCtaText: 'EXPLORE COLLECTION',
          secondaryCtaHref: '/shop/collections',
          desktopImage: '/src/assets/images/hero_menswear_formal_1796562232143.jpg',
          mobileImage: '/src/assets/images/hero_menswear_formal_1796562232143.jpg',
          textAlign: 'left',
          overlayOpacity: 58,
          bannerHeight: '640px',
          useHeroSlides: true,
        },
      },
      {
        section_key: 'shop_by_category',
        section_type: 'shop_by_category',
        title: 'Shop by Category',
        sort_order: 2,
        visible: 1,
        config: {
          heading: 'Shop by Category',
          subheading: 'Curated departments built exclusively for the modern man',
          columns: 6,
          items: [
            { title: 'Clothing', subtitle: 'Suits, Shirts, Tees & Denim', href: '/shop/clothing', image: '/src/assets/images/cat_menswear_studio_1796490703099.jpg' },
            { title: 'Footwear', subtitle: 'Sneakers, Loafers & Boots', href: '/shop/footwear', image: '/src/assets/images/cat_footwear_studio_1796490703264.jpg' },
            { title: 'Watches', subtitle: 'Chronographs & Smartwatches', href: '/shop/watches', image: '/src/assets/images/cat_watches_studio_1796562231433.jpg' },
            { title: 'Accessories', subtitle: 'Wallets, Belts & Eyewear', href: '/shop/accessories', image: '/src/assets/images/cat_accessories_studio_1796490703894.jpg' },
            { title: 'Grooming', subtitle: 'Oud Perfumes & Beard Care', href: '/shop/grooming', image: '/src/assets/images/cat_grooming_studio_1796562230990.jpg' },
            { title: 'Sports & Lifestyle', subtitle: 'Gym Wear & Active Gear', href: '/shop/sports-lifestyle', image: '/src/assets/images/cat_sportswear_studio_1796562231001.jpg' },
          ],
        },
      },
      {
        section_key: 'new_arrivals',
        section_type: 'new_arrivals',
        title: 'New Arrivals',
        sort_order: 3,
        visible: 1,
        config: {
          eyebrow: 'Season 2026 Drop',
          heading: 'New Arrivals',
          viewAllLabel: 'View All New Arrivals',
          viewAllHref: '/shop/new-arrivals',
          productCount: 4,
          mode: 'new_arrivals',
        },
      },
      {
        section_key: 'trending_mens_fashion',
        section_type: 'featured_products',
        title: "Trending Men's Fashion",
        sort_order: 4,
        visible: 1,
        config: {
          eyebrow: 'Most Wanted Now',
          heading: "Trending Men's Fashion",
          mode: 'trending',
          productCount: 4,
          viewAllLabel: 'Explore Trending',
          viewAllHref: '/shop/clothing?sort=popularity',
          backgroundColor: '#F5F2EC',
        },
      },
      {
        section_key: 'best_sellers',
        section_type: 'best_sellers',
        title: 'Best-Selling Products',
        sort_order: 5,
        visible: 1,
        config: {
          eyebrow: 'House Icons',
          heading: 'Best-Selling Products',
          mode: 'best_sellers',
          productCount: 4,
          viewAllLabel: 'Shop All Icons',
          viewAllHref: '/shop?sort=rating',
        },
      },
      {
        section_key: 'premium_clothing',
        section_type: 'category_showcase',
        title: 'Premium Clothing Collection',
        sort_order: 6,
        visible: 1,
        config: {
          eyebrow: 'Tailoring & Shirts',
          heading: 'Premium Clothing Collection',
          subheading: 'Double-breasted virgin wool suiting, European flax linen, and pima cotton layers.',
          categorySlug: 'clothing',
          productCount: 4,
          viewAllLabel: 'Shop Men’s Clothing',
          viewAllHref: '/shop/clothing',
          editorialImage: '/src/assets/images/cat_menswear_studio_1796490703099.jpg',
          backgroundColor: '#F5F2EC',
        },
      },
      {
        section_key: 'footwear_collection',
        section_type: 'category_showcase',
        title: 'Footwear Collection',
        sort_order: 7,
        visible: 1,
        config: {
          eyebrow: 'Calfskin & Performance',
          heading: 'Footwear Collection',
          subheading: 'Minimalist court sneakers, suede penny loafers, Oxfords, and Goodyear-welted boots.',
          categorySlug: 'footwear',
          productCount: 4,
          viewAllLabel: 'Explore Footwear',
          viewAllHref: '/shop/footwear',
          editorialImage: '/src/assets/images/cat_footwear_studio_1796490703264.jpg',
        },
      },
      {
        section_key: 'watches_accessories',
        section_type: 'category_showcase',
        title: 'Watches & Accessories',
        sort_order: 8,
        visible: 1,
        config: {
          eyebrow: 'Horology & Leather Goods',
          heading: 'Watches & Accessories',
          subheading: '316L stainless steel chronographs, full-grain wallets, Italian belts, and titanium eyewear.',
          categorySlug: 'watches,accessories',
          productCount: 4,
          viewAllLabel: 'Shop Watches & Accessories',
          viewAllHref: '/shop/watches',
          editorialImage: '/src/assets/images/cat_watches_studio_1796562231433.jpg',
          backgroundColor: '#F5F2EC',
        },
      },
      {
        section_key: 'grooming_fragrance',
        section_type: 'category_showcase',
        title: 'Grooming & Fragrance',
        sort_order: 9,
        visible: 1,
        config: {
          eyebrow: 'FEXO Groom Atelier',
          heading: 'Grooming & Fragrance',
          subheading: 'Small-batch smoked oud Eau de Parfum, botanical cleansers, and cold-pressed beard rituals.',
          categorySlug: 'grooming',
          productCount: 3,
          viewAllLabel: 'Explore Grooming',
          viewAllHref: '/shop/grooming',
          editorialImage: '/src/assets/images/cat_grooming_studio_1796562230990.jpg',
        },
      },
      {
        section_key: 'sports_lifestyle',
        section_type: 'category_showcase',
        title: 'Sports & Lifestyle',
        sort_order: 10,
        visible: 1,
        config: {
          eyebrow: 'Performance Engineering',
          heading: 'Sports & Lifestyle',
          subheading: 'Moisture-wicking seamless gym wear, compression sets, and Weekender travel gear.',
          categorySlug: 'sports-lifestyle',
          productCount: 4,
          viewAllLabel: 'Shop Sports & Lifestyle',
          viewAllHref: '/shop/sports-lifestyle',
          editorialImage: '/src/assets/images/cat_sportswear_studio_1796562231001.jpg',
          backgroundColor: '#F5F2EC',
        },
      },
      {
        section_key: 'seasonal_campaigns',
        section_type: 'brand_collections',
        title: 'Seasonal Campaigns',
        sort_order: 11,
        visible: 1,
        config: {
          eyebrow: 'Editorial Capsules',
          heading: 'Seasonal Campaigns',
          cards: [
            {
              title: 'Winter Tailoring Edit',
              description: 'Italian virgin wool overcoats, Savile double-breasted suiting, and Chelsea boots.',
              cta: 'Explore Winter Collection',
              href: '/collection/winter-collection',
              image: '/src/assets/images/hero_autumn_editorial_1796490701991.jpg',
            },
            {
              title: 'Urban Streetwear',
              description: 'Boxy technical overshirts, heavyweight hoodies, and minimalist court sneakers.',
              cta: 'Shop Streetwear',
              href: '/collection/streetwear',
              image: '/src/assets/images/hero_menswear_streetwear_1796562230128.jpg',
            },
            {
              title: 'Wedding & Heritage',
              description: 'Handwoven raw silk ivory bandhgalas, velvet blazers, and festive mojaris.',
              cta: 'Explore Wedding Edit',
              href: '/collection/wedding-collection',
              image: '/src/assets/images/cat_mens_ethnic_studio_1796562233485.jpg',
            },
          ],
        },
      },
      {
        section_key: 'exclusive_fexo',
        section_type: 'promotional_offers',
        title: 'Exclusive FEXO Collection',
        sort_order: 12,
        visible: 1,
        config: {
          leftHeading: 'Shop by Men’s Occasion',
          leftSubheading: 'Curated silhouettes tailored to every calendar moment',
          rightHeading: 'Exclusive FEXO Collection',
          rightSubheading: 'Signature capsules and privileged wardrobe tiers',
          occasions: [
            { name: 'Casual wear', label: 'Casual Collection', desc: 'Effortless daily linen, polos & relaxed denim', href: '/collection/casual-collection' },
            { name: 'Office wear', label: 'Office Collection', desc: 'Non-iron poplins, merino trousers & Oxfords', href: '/collection/office-collection' },
            { name: 'Party wear', label: 'Party Wear', desc: 'Velvet blazers, silk shirts & smoked oud', href: '/collection/party-wear' },
            { name: 'Wedding collection', label: 'Wedding Collection', desc: 'Raw silk bandhgalas & handloom kurtas', href: '/collection/wedding-collection' },
            { name: 'Sportswear', label: 'Sports & Active', desc: 'Seamless performance tees & training gear', href: '/shop/sports-lifestyle' },
          ],
          exclusives: [
            { title: 'FEXO Premium Collection', subtitle: 'Super 120s merino suits, 316L chronographs & calfskin', href: '/collection/premium-collection' },
            { title: 'Everyday Staples Under ₹2,499', subtitle: 'Supima cotton tees, knit polos & grooming essentials', href: '/shop?maxPrice=2499' },
            { title: 'Summer Linen & Resort Edit', subtitle: 'European flax shirts, chinos & Italian acetate frames', href: '/collection/summer-collection' },
            { title: 'Season End Archive', subtitle: 'Privileged seasonal reductions of 25% or more', href: '/shop/sale' },
          ],
        },
      },
      {
        section_key: 'featured_labels',
        section_type: 'brand_directory',
        title: 'FEXO House Labels',
        sort_order: 13,
        visible: 1,
        config: {
          heading: 'FEXO House Labels',
          subheading: 'Explore dedicated men’s design divisions across tailoring, footwear, watches, and grooming',
        },
      },
      {
        section_key: 'newsletter',
        section_type: 'newsletter',
        title: 'Newsletter Subscription',
        sort_order: 14,
        visible: 1,
        config: {
          eyebrow: 'FEXO – Redefining Modern Men’s Style.',
          heading: 'Receive Seasonal Lookbooks',
          description: 'Early access to new menswear capsules, limited horology drops, and private member previews.',
          placeholder: 'Enter your email address',
          buttonText: 'Subscribe',
        },
      },
    ];

    const insertSec = db.prepare(
      `INSERT INTO homepage_sections (section_key, section_type, title, config_json, sort_order, visible, status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (const s of defaultSections) {
      const cfg = JSON.stringify(s.config);
      insertSec.run(s.section_key, s.section_type, s.title, cfg, s.sort_order, s.visible, 'published');
      insertSec.run(s.section_key, s.section_type, s.title, cfg, s.sort_order, s.visible, 'draft');
    }
  }

  // 6. Seed Exact 9 Men-Only Navigation Menus & Multi-Column Mega Menus
  const navCount = (db.prepare('SELECT COUNT(*) as cnt FROM navigation_menus').get() as { cnt: number }).cnt;
  if (navCount === 0) {
    const mRes = db
      .prepare(`INSERT INTO navigation_menus (menu_key, name, location, config_json) VALUES ('primary_header', 'Primary Men Header Navigation', 'header', '{}')`)
      .run();
    const menuId = Number(mRes.lastInsertRowid);

    const topSpecs = [
      {
        label: 'NEW ARRALS',
        href: '/shop/new-arrivals',
        promoTitle: 'New Season 2026 Menswear',
        promoCaption: 'Fresh arrivals across tailoring, outerwear, watches, and footwear.',
        promoImage: '/src/assets/images/hero_menswear_streetwear_1796562230128.jpg',
        promoHref: '/shop/new-arrivals',
        groups: [],
      },
      {
        label: 'CLOTHING',
        href: '/shop/clothing',
        promoTitle: 'Architectural Men’s Apparel',
        promoCaption: 'Super 120s merino suits, European linen shirts, knit polos, and relaxed denim.',
        promoImage: '/src/assets/images/cat_menswear_studio_1796490703099.jpg',
        promoHref: '/shop/clothing',
        groups: [
          { col: 'Topwear', items: ['T-shirts', 'Polo T-shirts', 'Casual Shirts', 'Formal Shirts', 'Jackets', 'Hoodies', 'Sweatshirts'] },
          { col: 'Bottomwear', items: ['Jeans', 'Trousers', 'Chinos', 'Shorts'] },
          { col: 'Tailoring & Heritage', items: ['Blazers', 'Suits', 'Ethnic Wear', 'Innerwear'] },
        ],
      },
      {
        label: 'FOOTWEAR',
        href: '/shop/footwear',
        promoTitle: 'Hand-Finished Men’s Footwear',
        promoCaption: 'Italian calfskin court sneakers, suede penny loafers, Oxfords, and Chelsea boots.',
        promoImage: '/src/assets/images/cat_footwear_studio_1796490703264.jpg',
        promoHref: '/shop/footwear',
        groups: [
          { col: 'Sneakers & Casual', items: ['Sneakers', 'Casual Shoes', 'Sports Shoes', 'Slides', 'Sandals'] },
          { col: 'Dress & Boots', items: ['Formal Shoes', 'Loafers', 'Boots'] },
        ],
      },
      {
        label: 'ACCESSORIES',
        href: '/shop/accessories',
        promoTitle: 'Full-Grain Carry & Accents',
        promoCaption: 'RFID bifold wallets, reversible leather belts, polarized eyewear, and travel bags.',
        promoImage: '/src/assets/images/cat_accessories_studio_1796490703894.jpg',
        promoHref: '/shop/accessories',
        groups: [
          { col: 'Leather & Finishing', items: ['Wallets', 'Belts', 'Sunglasses', 'Caps', 'Ties', 'Jewellery'] },
          { col: 'Bags & Travel', items: ['Backpacks', 'Messenger Bags', 'Travel Bags'] },
        ],
      },
      {
        label: 'WATCHES',
        href: '/shop/watches',
        promoTitle: 'FEXO Horology Division',
        promoCaption: 'Sapphire crystal automatic chronographs, tactical digital watches, and AMOLED smartwatches.',
        promoImage: '/src/assets/images/cat_watches_studio_1796562231433.jpg',
        promoHref: '/shop/watches',
        groups: [
          { col: 'Timepieces', items: ['Analog Watches', 'Digital Watches', 'Smartwatches', 'Watch Accessories'] },
        ],
      },
      {
        label: 'GROOMING',
        href: '/shop/grooming',
        promoTitle: 'FEXO Groom & Apothecary',
        promoCaption: 'Smoked oud Eau de Parfum, peptide skincare, and cold-pressed cedarwood beard care.',
        promoImage: '/src/assets/images/cat_grooming_studio_1796562230990.jpg',
        promoHref: '/shop/grooming',
        groups: [
          { col: 'Fragrance & Skin', items: ['Perfumes', 'Deodorants', 'Skincare'] },
          { col: 'Beard & Hair Rituals', items: ['Beard Care', 'Hair Care', 'Grooming Kits'] },
        ],
      },
      {
        label: 'SPORTS & LIFESTYLE',
        href: '/shop/sports-lifestyle',
        promoTitle: 'FEXO Athletic Performance',
        promoCaption: 'Seamless sweat-wicking training tops, compression gear, and cabin travel essentials.',
        promoImage: '/src/assets/images/cat_sportswear_studio_1796562231001.jpg',
        promoHref: '/shop/sports-lifestyle',
        groups: [
          { col: 'Training & Active', items: ['Gym Wear', 'Sportswear', 'Activewear'] },
          { col: 'Gear & Transit', items: ['Fitness Accessories', 'Travel Essentials'] },
        ],
      },
      {
        label: 'COLLECTIONS',
        href: '/shop/collections',
        promoTitle: 'Curated Men’s Capsules',
        promoCaption: 'Shop complete wardrobe edits designed for office, streetwear, party, and wedding occasions.',
        promoImage: '/src/assets/images/cat_mens_ethnic_studio_1796562233485.jpg',
        promoHref: '/shop/collections',
        groups: [
          { col: 'Wardrobe Edits', items: ['Casual Collection', 'Office Collection', 'Premium Collection', 'Party Wear'] },
          { col: 'Seasonal & Occasion', items: ['Wedding Collection', 'Streetwear', 'Summer Collection', 'Winter Collection'] },
        ],
      },
      {
        label: 'SALE',
        href: '/shop/sale',
        promoTitle: '',
        promoCaption: '',
        promoImage: '',
        promoHref: '',
        groups: [],
      },
    ];

    const insertNavItem = db.prepare(
      `INSERT INTO navigation_items (menu_id, parent_id, column_title, label, href, promo_title, promo_caption, promo_image, promo_href, sort_order, enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );

    topSpecs.forEach((top, idx) => {
      const parentRes = insertNavItem.run(
        menuId,
        null,
        '',
        top.label,
        top.href,
        top.promoTitle,
        top.promoCaption,
        top.promoImage,
        top.promoHref,
        idx + 1
      );
      const parentId = Number(parentRes.lastInsertRowid);
      let subOrder = 1;
      for (const grp of top.groups) {
        for (const item of grp.items) {
          const itemHref =
            top.label === 'COLLECTIONS'
              ? `/collection/${item.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
              : `${top.href}?subcategory=${encodeURIComponent(item)}`;
          insertNavItem.run(
            menuId,
            parentId,
            grp.col,
            item,
            itemHref,
            '',
            '',
            '',
            '',
            subOrder++
          );
        }
      }
    });
  }

  // 7. Seed Footer Settings, Columns & Links
  const footerCount = (db.prepare('SELECT COUNT(*) as cnt FROM footer_settings').get() as { cnt: number }).cnt;
  if (footerCount === 0) {
    const socialJson = JSON.stringify([
      { platform: 'Instagram', handle: '@fexomen', url: 'https://instagram.com/fexoclothing', enabled: true },
      { platform: 'Facebook', handle: 'FEXO Men', url: 'https://facebook.com/fexoclothing', enabled: true },
      { platform: 'YouTube', handle: 'FEXO Studio', url: 'https://youtube.com/@fexoclothing', enabled: true },
      { platform: 'Pinterest', handle: 'FEXO Lookbook', url: 'https://pinterest.com/fexoclothing', enabled: true },
    ]);
    const bottomLinksJson = JSON.stringify([
      { label: 'Privacy Policy', href: '/page/privacy-policy' },
      { label: 'Terms & Conditions', href: '/page/terms-and-conditions' },
      { label: 'Admin Portal', href: '/admin' },
    ]);
    const insertFooter = db.prepare(
      `INSERT INTO footer_settings (
        state, logo_url, logo_width, brand_tagline, brand_description, contact_email, contact_phone, bg_color, text_color, accent_color,
        font_family, newsletter_enabled, newsletter_heading, newsletter_description, newsletter_placeholder,
        newsletter_button_text, copyright_text, copyright_year, show_payment_icons, payment_methods_json,
        show_country_selector, show_currency_selector, default_country, default_currency, social_links_json, bottom_links_json
      ) VALUES (?, '/assets/fexo-logo-white.png', 136, 'FEXO – Redefining Modern Men''s Style.',
        'Exclusively curated men''s clothing, footwear, watches, accessories, grooming, and performance lifestyle essentials.',
        'concierge@fexo.com', '+91 22 4890 1122',
        '#111111', '#FFFFFF', '#C9BBA8', 'Plus Jakarta Sans', 1, 'Receive Seasonal Lookbooks',
        'Early access to new menswear capsules, horology drops, and private member offers.', 'Enter your email address',
        'Subscribe', 'FEXO. All rights reserved.', '2026', 1,
        '["UPI","Visa","Mastercard","RuPay","Net Banking","Cash on Delivery"]', 1, 1, 'India', 'INR (₹)', ?, ?)`
    );
    insertFooter.run('published', socialJson, bottomLinksJson);
    insertFooter.run('draft', socialJson, bottomLinksJson);

    const colsSpec = [
      {
        title: 'ABOUT FEXO',
        links: [
          { label: 'About Us', href: '/page/about-us' },
          { label: 'Our Story', href: '/page/our-story' },
          { label: 'Careers', href: '/page/careers' },
          { label: 'Contact Us', href: '/page/contact-us' },
        ],
      },
      {
        title: 'CUSTOMER SERVICE',
        links: [
          { label: 'Help Centre', href: '/page/faq' },
          { label: 'Shipping Policy', href: '/page/shipping-policy' },
          { label: 'Returns & Exchanges', href: '/page/return-policy' },
          { label: 'Order Tracking', href: '/account' },
          { label: 'FAQs', href: '/page/faq' },
        ],
      },
      {
        title: 'LEGAL',
        links: [
          { label: 'Privacy Policy', href: '/page/privacy-policy' },
          { label: 'Terms & Conditions', href: '/page/terms-and-conditions' },
          { label: 'Refund Policy', href: '/page/refund-policy' },
          { label: 'Cookie Policy', href: '/page/privacy-policy' },
        ],
      },
      {
        title: 'SHOP DEPARTMENTS',
        links: [
          { label: 'Clothing', href: '/shop/clothing' },
          { label: 'Footwear', href: '/shop/footwear' },
          { label: 'Watches', href: '/shop/watches' },
          { label: 'Accessories', href: '/shop/accessories' },
          { label: 'Grooming', href: '/shop/grooming' },
          { label: 'Sports & Lifestyle', href: '/shop/sports-lifestyle' },
          { label: 'Admin Portal', href: '/admin' },
        ],
      },
    ];
    const insertCol = db.prepare('INSERT INTO footer_columns (title, sort_order, enabled) VALUES (?, ?, 1)');
    const insertLink = db.prepare('INSERT INTO footer_links (column_id, label, href, sort_order, enabled) VALUES (?, ?, ?, ?, 1)');
    colsSpec.forEach((c, cIdx) => {
      const r = insertCol.run(c.title, cIdx + 1);
      const colId = Number(r.lastInsertRowid);
      c.links.forEach((l, lIdx) => {
        insertLink.run(colId, l.label, l.href, lIdx + 1);
      });
    });
  }

  // 8. Seed Default Website Pages (Men's Positioning)
  const pagesCount = (db.prepare('SELECT COUNT(*) as cnt FROM website_pages').get() as { cnt: number }).cnt;
  if (pagesCount === 0) {
    const pagesSpec = [
      {
        title: 'About Us',
        slug: 'about-us',
        subtitle: "FEXO – Redefining Modern Men's Style.",
        html: `<p>FEXO is an exclusively men’s fashion and lifestyle destination uniting tailored apparel, architectural footwear, precision horology, leather accessories, apothecary grooming, and technical activewear.</p><p>Every release balances clean international silhouettes with breathable natural fabrics and enduring everyday craft.</p>`,
        ctaLabel: 'Explore New Arrivals',
        ctaHref: '/shop/new-arrivals',
      },
      {
        title: 'Contact Us',
        slug: 'contact-us',
        subtitle: 'Client Concierge & Order Support',
        html: `<p>For live dispatch tracking, sizing consultations, tailoring advice, or return pickups, connect with our Client Concierge team using the verified channels above or manage active orders directly inside your Account Dashboard.</p>`,
        ctaLabel: 'Track Your Order',
        ctaHref: '/account',
      },
      {
        title: 'Our Story',
        slug: 'our-story',
        subtitle: 'Modern Masculinity Meets Architectural Tailoring',
        html: `<p>Built around minimalist international menswear principles, FEXO pairs neutral palettes with disciplined construction, structured shoulders, full-grain leathers, and refined grooming formulas.</p>`,
        ctaLabel: 'Shop Men’s Clothing',
        ctaHref: '/shop/clothing',
      },
      {
        title: 'Privacy Policy',
        slug: 'privacy-policy',
        subtitle: 'Data Protection & Customer Privacy',
        html: `<p>FEXO respects your privacy and collects only the details required to fulfil orders, provide tracking notifications, and tailor sizing recommendations.</p><p>Raw card credentials are never stored on FEXO servers; payments are handled via tokenised verification.</p>`,
        ctaLabel: '',
        ctaHref: '',
      },
      {
        title: 'Terms & Conditions',
        slug: 'terms-and-conditions',
        subtitle: 'Platform Usage & Order Terms',
        html: `<p>All product prices displayed on FEXO are in INR and inclusive of applicable taxes unless stated otherwise. Promotional coupon codes apply once per order subject to minimum cart thresholds.</p>`,
        ctaLabel: '',
        ctaHref: '',
      },
      {
        title: 'Shipping Policy',
        slug: 'shipping-policy',
        subtitle: 'Complimentary Express Delivery Above ₹1,999',
        html: `<p>Orders above ₹1,999 qualify for complimentary express courier shipping across India. Orders under ₹1,999 carry a flat ₹99 standard delivery fee.</p><p>Metro deliveries arrive within 2–3 business days; standard nationwide dispatches arrive in 3–5 business days.</p>`,
        ctaLabel: 'Shop Now',
        ctaHref: '/shop/clothing',
      },
      {
        title: 'Return Policy',
        slug: 'return-policy',
        subtitle: '14-Day Hassle-Free Returns & Size Exchanges',
        html: `<p>Unworn garments, footwear, and boxed watches with original FEXO tags and packaging may be returned or exchanged within 14 days of delivery at zero pickup cost. Opened grooming fragrances are non-returnable for hygiene safety.</p>`,
        ctaLabel: 'Manage Returns',
        ctaHref: '/account',
      },
      {
        title: 'Refund Policy',
        slug: 'refund-policy',
        subtitle: '48-Hour Refund Processing',
        html: `<p>Once returned items pass quality inspection at our fulfilment centre, refunds are initiated to your original payment method (or bank account for COD orders) within 48 hours.</p>`,
        ctaLabel: '',
        ctaHref: '',
      },
      {
        title: 'Frequently Asked Questions',
        slug: 'faq',
        subtitle: 'Sizing, Delivery, Watches & Returns',
        html: `<p><strong>How do I track my FEXO order?</strong> Sign in to your Account Dashboard to view real-time carrier tracking milestones.</p><p><strong>Do watches carry warranty?</strong> Every FEXO Horology timepiece carries a 2-year movement warranty.</p><p><strong>Can I exchange shoe or apparel sizes?</strong> Yes, complimentary size exchanges are available within 14 days of delivery.</p>`,
        ctaLabel: 'Browse Catalog',
        ctaHref: '/shop/clothing',
      },
      {
        title: 'Careers',
        slug: 'careers',
        subtitle: 'Join the FEXO Menswear Atelier & Engineering Team',
        html: `<p>We are building a modern men’s lifestyle house powered by tailoring craftsmanship, visual direction, and resilient digital commerce. Send your portfolio to concierge@fexo.com.</p>`,
        ctaLabel: 'Contact Us',
        ctaHref: '/page/contact-us',
      },
    ];
    const insertPage = db.prepare(
      `INSERT INTO website_pages (title, slug, hero_subtitle, content_html, cta_label, cta_href, seo_title, seo_description, status, is_system)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'published', 1)`
    );
    for (const p of pagesSpec) {
      insertPage.run(p.title, p.slug, p.subtitle, p.html, p.ctaLabel, p.ctaHref, `${p.title} | FEXO`, p.subtitle);
    }
  } else {
    db.prepare(`UPDATE website_pages SET content_html = ?, updated_at = datetime('now') WHERE slug = 'contact-us' AND content_html LIKE '<p><strong>Client Concierge Email:</strong> concierge@fexo.com</p>%'`).run(
      '<p>For live dispatch tracking, sizing consultations, tailoring advice, or return pickups, connect with our Client Concierge team using the verified channels above or manage active orders directly inside your Account Dashboard.</p>'
    );
  }

  // 9. Seed Media Library from Men-Only Project Assets
  const mediaCount = (db.prepare('SELECT COUNT(*) as cnt FROM media_library').get() as { cnt: number }).cnt;
  if (mediaCount === 0) {
    const assetsSpec = [
      { filename: 'fexo-logo-dark.png', title: 'FEXO Official Logo (Dark)', url: '/assets/fexo-logo-dark.png', folder: 'Brand Logos', alt: 'FEXO Clothing Beyond Ordinary dark logo' },
      { filename: 'fexo-logo-white.png', title: 'FEXO Official Logo (White)', url: '/assets/fexo-logo-white.png', folder: 'Brand Logos', alt: 'FEXO Clothing Beyond Ordinary white logo' },
      { filename: 'favicon.png', title: 'FEXO Favicon', url: '/favicon.png', folder: 'Brand Logos', alt: 'FEXO icon' },
      { filename: 'hero_menswear_formal.jpg', title: 'Hero Men’s Formal Tailoring Campaign', url: '/src/assets/images/hero_menswear_formal_1796562232143.jpg', folder: 'Hero Campaigns', alt: 'FEXO male model in charcoal double-breasted wool suit' },
      { filename: 'hero_menswear_streetwear.jpg', title: 'Hero Men’s Streetwear Capsule', url: '/src/assets/images/hero_menswear_streetwear_1796562230128.jpg', folder: 'Hero Campaigns', alt: 'FEXO male model in olive overshirt and court sneakers' },
      { filename: 'hero_autumn_editorial.jpg', title: 'Hero Winter Wool Outerwear', url: '/src/assets/images/hero_autumn_editorial_1796490701991.jpg', folder: 'Hero Campaigns', alt: 'FEXO male models in charcoal wool trench coats' },
      { filename: 'cat_menswear_studio.jpg', title: 'Men’s Clothing Studio Editorial', url: '/src/assets/images/cat_menswear_studio_1796490703099.jpg', folder: 'Categories', alt: 'FEXO Men’s Clothing studio collection' },
      { filename: 'cat_footwear_studio.jpg', title: 'Men’s Footwear Studio Editorial', url: '/src/assets/images/cat_footwear_studio_1796490703264.jpg', folder: 'Categories', alt: 'FEXO Men’s Footwear leather collection' },
      { filename: 'cat_accessories_studio.jpg', title: 'Men’s Accessories Studio Editorial', url: '/src/assets/images/cat_accessories_studio_1796490703894.jpg', folder: 'Categories', alt: 'FEXO Men’s Accessories leather and eyewear' },
      { filename: 'cat_watches_studio.jpg', title: 'Men’s Chronograph Horology', url: '/src/assets/images/cat_watches_studio_1796562231433.jpg', folder: 'Categories', alt: 'FEXO Men’s automatic chronograph timepiece' },
      { filename: 'cat_grooming_studio.jpg', title: 'Men’s Grooming & Oud Fragrance', url: '/src/assets/images/cat_grooming_studio_1796562230990.jpg', folder: 'Categories', alt: 'FEXO Men’s smoked glass oud fragrance and beard care' },
      { filename: 'cat_sportswear_studio.jpg', title: 'Men’s Sports & Activewear', url: '/src/assets/images/cat_sportswear_studio_1796562231001.jpg', folder: 'Categories', alt: 'FEXO Men’s technical athletic activewear' },
      { filename: 'cat_mens_ethnic_studio.jpg', title: 'Men’s Wedding & Bandhgala Edit', url: '/src/assets/images/cat_mens_ethnic_studio_1796562233485.jpg', folder: 'Categories', alt: 'FEXO Men’s ivory raw silk bandhgala jacket' },
    ];
    const insertMedia = db.prepare(
      `INSERT INTO media_library (filename, title, url, media_type, mime_type, file_size, folder, alt_text)
       VALUES (?, ?, ?, 'image', ?, 128000, ?, ?)`
    );
    for (const m of assetsSpec) {
      insertMedia.run(m.filename, m.title, m.url, m.filename.endsWith('.png') ? 'image/png' : 'image/jpeg', m.folder, m.alt);
    }
  }

  // 10. Seed Email Templates
  const emailCount = (db.prepare('SELECT COUNT(*) as cnt FROM email_templates').get() as { cnt: number }).cnt;
  if (emailCount === 0) {
    const templates = [
      { key: 'registration_confirmation', name: 'Registration Confirmation', subject: "Welcome to FEXO – Redefining Modern Men's Style", heading: 'Welcome to FEXO', body: '<p>Hi {{customer_name}},</p><p>Thank you for creating your FEXO account. Explore our latest men’s tailoring, footwear, horology, and grooming releases.</p>' },
      { key: 'order_confirmation', name: 'Order Confirmation', subject: 'FEXO Order {{order_number}} Confirmed', heading: 'Order Confirmed', body: '<p>Hi {{customer_name}},</p><p>We have received your order <strong>{{order_number}}</strong> totalling <strong>{{total_amount}}</strong>. Our fulfilment team is preparing your items for dispatch.</p>' },
      { key: 'payment_confirmation', name: 'Payment Confirmation', subject: 'Payment Receipt for {{order_number}}', heading: 'Payment Received', body: '<p>Hi {{customer_name}},</p><p>Your payment of <strong>{{total_amount}}</strong> via {{payment_method}} has been verified successfully.</p>' },
      { key: 'order_dispatch', name: 'Order Dispatch', subject: 'Your FEXO Order {{order_number}} Has Shipped', heading: 'On Its Way', body: '<p>Hi {{customer_name}},</p><p>Your parcel has been dispatched. Track your shipment using tracking reference <strong>{{tracking_code}}</strong>.</p>' },
      { key: 'order_delivery', name: 'Order Delivery', subject: 'Delivered: FEXO Order {{order_number}}', heading: 'Order Delivered', body: '<p>Hi {{customer_name}},</p><p>Your FEXO order <strong>{{order_number}}</strong> has been delivered. Enjoy your new pieces!</p>' },
      { key: 'order_cancellation', name: 'Order Cancellation', subject: 'Cancellation Confirmed — {{order_number}}', heading: 'Order Cancelled', body: '<p>Hi {{customer_name}},</p><p>Your order <strong>{{order_number}}</strong> has been cancelled as requested, and reserved stock has been released.</p>' },
      { key: 'return_confirmation', name: 'Return Confirmation', subject: 'Return Request Received for {{order_number}}', heading: 'Return Initiated', body: '<p>Hi {{customer_name}},</p><p>We have scheduled pickup for your return request on order <strong>{{order_number}}</strong>.</p>' },
      { key: 'refund_confirmation', name: 'Refund Confirmation', subject: 'Refund Processed for {{order_number}}', heading: 'Refund Processed', body: '<p>Hi {{customer_name}},</p><p>A refund of <strong>{{total_amount}}</strong> for order <strong>{{order_number}}</strong> has been initiated to your original payment method.</p>' },
      { key: 'password_reset', name: 'Password Reset', subject: 'FEXO Account Security — Password Update', heading: 'Password Reset Request', body: '<p>Hi {{customer_name}},</p><p>Use your verification link to reset your FEXO account password. If you did not request this, please contact concierge@fexo.com.</p>' },
    ];
    const insertEmail = db.prepare(
      `INSERT INTO email_templates (template_key, name, subject, heading, body_html) VALUES (?, ?, ?, ?, ?)`
    );
    for (const t of templates) {
      insertEmail.run(t.key, t.name, t.subject, t.heading, t.body);
    }
  }

  // 11. Seed SEO Settings (Draft + Published)
  const seoCount = (db.prepare('SELECT COUNT(*) as cnt FROM seo_settings').get() as { cnt: number }).cnt;
  if (seoCount === 0) {
    const sdJson = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'FEXO',
      slogan: "FEXO – Redefining Modern Men's Style.",
      url: 'https://fexo.com',
      logo: '/assets/fexo-logo-dark.png',
    });
    const redirectsJson = JSON.stringify([
      { from: '/shop/men', to: '/shop/clothing', status: 301 },
      { from: '/old-collection', to: '/shop/new-arrivals', status: 301 },
    ]);
    const insertSeo = db.prepare(
      `INSERT INTO seo_settings (state, site_title, site_description, favicon_url, default_og_image, canonical_url, robots_txt, structured_data_json, redirects_json)
       VALUES (?, 'FEXO – Men''s Fashion & Lifestyle', 'FEXO – Redefining Modern Men''s Style. Discover contemporary menswear, footwear, watches, accessories, grooming, and performance essentials.',
       '/favicon.png', '/src/assets/images/hero_menswear_formal_1796562232143.jpg', 'https://fexo.com', 'User-agent: *\nAllow: /\nDisallow: /admin', ?, ?)`
    );
    insertSeo.run('published', sdJson, redirectsJson);
    insertSeo.run('draft', sdJson, redirectsJson);
  }

  // 12. Initial Published Content Version Snapshot
  const verCount = (db.prepare('SELECT COUNT(*) as cnt FROM content_versions').get() as { cnt: number }).cnt;
  if (verCount === 0) {
    const bundle = buildCurrentCmsBundle();
    db.prepare(
      `INSERT INTO content_versions (scope, version_number, label, status, payload_json, created_by, published_at)
       VALUES ('cms_bundle', 1, 'v1 · FEXO Men''s Lifestyle Launch', 'published', ?, 'system', datetime('now'))`
    ).run(JSON.stringify(bundle));
    db.prepare(
      `INSERT INTO activity_logs (actor_email, actor_role, action, module, entity_type, entity_id, summary)
       VALUES ('system', 'Super Admin', 'bootstrap', 'website_builder', 'content_versions', '1', 'Initialized FEXO Men''s Lifestyle CMS v1 configuration')`
    ).run();
  }
}

export const seedCmsIfNeeded = seedEnterpriseCms;
