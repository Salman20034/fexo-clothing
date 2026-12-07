import crypto from 'node:crypto';
import { getDb } from './db.ts';

export function seedEngagementSystem() {
  const db = getDb();

  // 1. Ensure RBAC permissions include 'engagement' across all existing & newly seeded roles
  const roles = db.prepare('SELECT id, slug FROM admin_roles').all() as Array<{ id: number; slug: string }>;
  const insertPerm = db.prepare(
    `INSERT OR IGNORE INTO admin_permissions (role_id, module_key, can_view, can_create, can_edit, can_delete, can_publish)
     VALUES (?, 'engagement', ?, ?, ?, ?, ?)`
  );
  for (const r of roles) {
    const allowed = ['super-admin', 'store-manager', 'marketing-manager'].includes(r.slug) ? 1 : 0;
    const canPublish = ['super-admin', 'store-manager', 'marketing-manager'].includes(r.slug) ? 1 : 0;
    insertPerm.run(r.id, allowed, allowed, allowed, allowed, canPublish);
  }

  // 2. Ensure Global Marketing Automation Kill Switch exists in website_settings
  db.prepare(
    `INSERT OR IGNORE INTO website_settings (setting_group, setting_key, value_json)
     VALUES ('engagement', 'marketing_automation_kill_switch', ?)`
  ).run(JSON.stringify({ enabled: false, updatedAt: new Date().toISOString() }));

  // 3. Ensure existing customers have notification_preferences and customer_interests rows
  const customers = db
    .prepare(`SELECT id, email, phone FROM users WHERE role = 'customer'`)
    .all() as Array<{ id: number; email: string; phone: string }>;

  const insPref = db.prepare(
    `INSERT OR IGNORE INTO notification_preferences (
       user_id, email_enabled, push_enabled, in_app_enabled, sms_enabled, whatsapp_enabled,
       type_new_arrivals, type_weekly_updates, type_bag_reminders, type_wishlist, type_offers, type_recommendations,
       marketing_consent, unsubscribed_all, frequency, timezone, quiet_hours_start, quiet_hours_end,
       sms_phone, unsubscribe_token
     ) VALUES (?, 1, 0, 1, 0, 0, 1, 1, 1, 1, 1, 1, ?, 0, 'weekly', 'Asia/Kolkata', 22, 8, ?, ?)`
  );
  const insInterest = db.prepare(
    `INSERT OR IGNORE INTO customer_interests (user_id, category_slugs_json, brand_slugs_json, style_tags_json)
     VALUES (?, ?, ?, ?)`
  );

  for (const c of customers) {
    const token = crypto.randomBytes(24).toString('hex');
    const isDemoOptedIn = c.email === 'arjun.mehta@example.com' ? 1 : 0;
    insPref.run(c.id, isDemoOptedIn, c.phone || '', token);
    insInterest.run(
      c.id,
      JSON.stringify(['clothing', 'footwear', 'watches']),
      JSON.stringify(['fexo-essential', 'fexo-noir']),
      JSON.stringify(['tailored', 'minimalist', 'evening'])
    );
  }

  // 4. Seed all 8 Notification & Email Templates
  const templates = [
    {
      template_key: 'weekly_new_arrivals',
      name: 'Weekly New Arrivals Digest',
      category: 'New Arrivals',
      subject: "Fresh Arrivals This Week at FEXO — Curated Men's Edit",
      title: 'New Arrivals Curated For You',
      message: "Discover the latest tailored menswear, footwear, watches, and grooming additions selected around your style preferences.",
      body_html: `<p style="margin:0 0 14px;color:#3f3f46;font-size:14px;line-height:1.6;">New additions have arrived at FEXO. Explore contemporary silhouettes and crafted essentials tailored to your wardrobe preferences.</p>`,
      image_url: '/src/assets/images/hero_menswear_formal_1796562232143.jpg',
      cta_label: 'Explore New Arrivals',
      cta_href: '/shop/new-arrivals',
      channels_json: JSON.stringify(['email', 'in_app', 'web_push']),
    },
    {
      template_key: 'abandoned_bag_reminder',
      name: 'Shopping Bag Reminder (24h / 72h)',
      category: 'Shopping Bag',
      subject: 'Your FEXO Shopping Bag Is Ready',
      title: 'Your FEXO Bag Is Waiting',
      message: 'Pieces you selected are still available in your shopping bag. Complete your order seamlessly when you are ready.',
      body_html: `<p style="margin:0 0 14px;color:#3f3f46;font-size:14px;line-height:1.6;">You left selected items in your FEXO shopping bag. Each item below remains verified in stock.</p>`,
      image_url: '/src/assets/images/cat_menswear_studio_1796490703099.jpg',
      cta_label: 'View Bag',
      cta_href: '/bag',
      channels_json: JSON.stringify(['email', 'in_app', 'web_push']),
    },
    {
      template_key: 'wishlist_reminder',
      name: 'Wishlist Edit Reminder',
      category: 'Wishlist',
      subject: 'Your Saved FEXO Wishlist Pieces',
      title: 'Revisit Your Saved Styles',
      message: 'Your saved FEXO wardrobe pieces remain available. Inspect fit details, colourways, and complete your selection.',
      body_html: `<p style="margin:0 0 14px;color:#3f3f46;font-size:14px;line-height:1.6;">We checked stock on the pieces saved to your FEXO wishlist so you never miss your size.</p>`,
      image_url: '/src/assets/images/cat_watches_studio_1796562231433.jpg',
      cta_label: 'View Wishlist',
      cta_href: '/wishlist',
      channels_json: JSON.stringify(['email', 'in_app', 'web_push']),
    },
    {
      template_key: 'personalized_collection',
      name: 'Personalized Collection Recommendation',
      category: 'Offers',
      subject: "FEXO Edit: Curated Men's Wardrobe Collections",
      title: 'Curated For Your Wardrobe',
      message: "Refined selections from FEXO's Office, Casual, and Heritage collections aligned with your preferred categories.",
      body_html: `<p style="margin:0 0 14px;color:#3f3f46;font-size:14px;line-height:1.6;">Explore signature pieces from collections matching your past browsing and wardrobe interests.</p>`,
      image_url: '/src/assets/images/hero_autumn_editorial_1796490701991.jpg',
      cta_label: 'Explore Collections',
      cta_href: '/collection/office-collection',
      channels_json: JSON.stringify(['email', 'in_app', 'web_push']),
    },
    {
      template_key: 'promotional_campaign',
      name: 'FEXO Promotional Campaign',
      category: 'Offers',
      subject: 'Private Preview: FEXO Seasonal Men’s Edit',
      title: 'FEXO Seasonal Edit Is Live',
      message: 'Explore seasonal tailoring, full-grain footwear, and small-batch grooming highlights across the FEXO storefront.',
      body_html: `<p style="margin:0 0 14px;color:#3f3f46;font-size:14px;line-height:1.6;">Discover our latest seasonal selections crafted with Italian wool, organic linen, and full-grain calfskin.</p>`,
      image_url: '/src/assets/images/hero_menswear_streetwear_1796562230128.jpg',
      cta_label: 'Shop The Edit',
      cta_href: '/shop',
      channels_json: JSON.stringify(['email', 'in_app', 'web_push']),
    },
    {
      template_key: 'back_in_stock',
      name: 'Back-in-Stock Alert',
      category: 'Wishlist',
      subject: 'Back in Stock at FEXO',
      title: 'Back In Stock In Your Size',
      message: 'An item you saved or showed interest in has been restocked in FEXO inventory.',
      body_html: `<p style="margin:0 0 14px;color:#3f3f46;font-size:14px;line-height:1.6;">Good news — inventory has been replenished for a FEXO piece matching your saved items.</p>`,
      image_url: '/src/assets/images/cat_footwear_studio_1796490703264.jpg',
      cta_label: 'Shop Now',
      cta_href: '/shop',
      channels_json: JSON.stringify(['email', 'in_app', 'web_push']),
    },
    {
      template_key: 'price_drop',
      name: 'Price Drop Alert',
      category: 'Offers',
      subject: 'Price Update On Your FEXO Selection',
      title: 'New Price On Saved FEXO Style',
      message: 'A FEXO piece in your bag or wishlist is now available at an updated price.',
      body_html: `<p style="margin:0 0 14px;color:#3f3f46;font-size:14px;line-height:1.6;">A piece you saved has a newly updated price on FEXO.</p>`,
      image_url: '/src/assets/images/cat_menswear_studio_1796490703099.jpg',
      cta_label: 'View Updated Price',
      cta_href: '/shop/sale',
      channels_json: JSON.stringify(['email', 'in_app', 'web_push']),
    },
    {
      template_key: 'birthday_offer',
      name: 'Birthday Privilege Offer',
      category: 'Offers',
      subject: 'A Birthday Privilege From FEXO',
      title: 'Happy Birthday From FEXO',
      message: 'Celebrate your birthday month with FEXO. Enjoy complimentary priority dispatch and curated wardrobe picks.',
      body_html: `<p style="margin:0 0 14px;color:#3f3f46;font-size:14px;line-height:1.6;">Wishing you a distinguished year ahead from the entire FEXO atelier.</p>`,
      image_url: '/src/assets/images/cat_watches_studio_1796562231433.jpg',
      cta_label: 'Claim Privilege',
      cta_href: '/shop',
      channels_json: JSON.stringify(['email', 'in_app']),
    },
  ];

  const insTpl = db.prepare(
    `INSERT OR IGNORE INTO notification_templates
     (template_key, name, category, subject, title, message, body_html, image_url, cta_label, cta_href, channels_json, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  );
  for (const t of templates) {
    insTpl.run(
      t.template_key,
      t.name,
      t.category,
      t.subject,
      t.title,
      t.message,
      t.body_html,
      t.image_url,
      t.cta_label,
      t.cta_href,
      t.channels_json
    );
  }

  // 5. Seed Automation Rules
  const rules = [
    {
      rule_key: 'weekly_digest',
      name: 'Weekly Personalized Customer Digest',
      description: 'Sends at most 1 combined personalized update every 7 days following priority order: New Arrivals -> Bag -> Wishlist -> Collections -> General Edit.',
      enabled: 1,
      frequency_hours: 168,
      delay_hours: 0,
      max_weekly_per_user: 3,
      config_json: JSON.stringify({ maxProductsPerDigest: 4, includeNewArrivalsDays: 14 }),
    },
    {
      rule_key: 'abandoned_bag_24h',
      name: 'Shopping Bag Reminder (24 Hours)',
      description: 'Reminds opted-in customers 24 hours after adding items if they have not checked out and stock remains available.',
      enabled: 1,
      frequency_hours: 24,
      delay_hours: 24,
      max_weekly_per_user: 3,
      config_json: JSON.stringify({ verifyStock: true }),
    },
    {
      rule_key: 'abandoned_bag_72h',
      name: 'Shopping Bag Follow-Up (72 Hours)',
      description: 'Second reminder 72 hours after bag activity if the same items remain in bag and no order has been placed.',
      enabled: 1,
      frequency_hours: 72,
      delay_hours: 72,
      max_weekly_per_user: 3,
      config_json: JSON.stringify({ verifyStock: true }),
    },
    {
      rule_key: 'new_arrival_grouping',
      name: 'New Arrival Smart Grouping',
      description: 'Detects newly published products in Admin and groups them into targeted campaigns by customer category & brand interests without per-item spam.',
      enabled: 1,
      frequency_hours: 24,
      delay_hours: 1,
      max_weekly_per_user: 3,
      config_json: JSON.stringify({ batchWindowMinutes: 60 }),
    },
    {
      rule_key: 'back_in_stock',
      name: 'Back-in-Stock Alerts',
      description: 'Notifies customers who wishlisted or previously viewed a restocked product when inventory returns above zero.',
      enabled: 1,
      frequency_hours: 12,
      delay_hours: 0,
      max_weekly_per_user: 4,
      config_json: JSON.stringify({}),
    },
    {
      rule_key: 'price_drop',
      name: 'Price Drop Alerts',
      description: 'Notifies customers when an item in their shopping bag or wishlist receives a verified selling price reduction.',
      enabled: 1,
      frequency_hours: 12,
      delay_hours: 0,
      max_weekly_per_user: 4,
      config_json: JSON.stringify({ minDropPercent: 5 }),
    },
    {
      rule_key: 'birthday_offer',
      name: 'Birthday Milestone Offer',
      description: 'Sends a celebratory FEXO wardrobe privilege email & in-app note on the customer birthday.',
      enabled: 1,
      frequency_hours: 8760,
      delay_hours: 0,
      max_weekly_per_user: 4,
      config_json: JSON.stringify({}),
    },
  ];

  const insRule = db.prepare(
    `INSERT OR IGNORE INTO notification_automation_rules
     (rule_key, name, description, enabled, frequency_hours, delay_hours, quiet_hours_start, quiet_hours_end, max_weekly_per_user, config_json)
     VALUES (?, ?, ?, ?, ?, ?, 22, 8, ?, ?)`
  );
  for (const r of rules) {
    insRule.run(
      r.rule_key,
      r.name,
      r.description,
      r.enabled,
      r.frequency_hours,
      r.delay_hours,
      r.max_weekly_per_user,
      r.config_json
    );
  }

  // 6. Seed System Customer Segments
  const segments = [
    { segment_key: 'all_opted_in', name: 'All Opted-In Customers', description: 'Every active customer with valid marketing consent and non-unsubscribed status.', rules_json: JSON.stringify({ type: 'all' }) },
    { segment_key: 'new_customers', name: 'New Customers (30d)', description: 'Registered within the past 30 days.', rules_json: JSON.stringify({ type: 'new', days: 30 }) },
    { segment_key: 'active_customers', name: 'Active Customers', description: 'Placed an order or updated shopping bag within the last 30 days.', rules_json: JSON.stringify({ type: 'active', days: 30 }) },
    { segment_key: 'returning_customers', name: 'Returning Customers', description: 'Customers with 2 or more completed non-cancelled orders.', rules_json: JSON.stringify({ type: 'returning', minOrders: 2 }) },
    { segment_key: 'inactive_customers', name: 'Inactive / Lapsed Customers', description: 'Registered over 30 days ago with zero orders in the last 60 days.', rules_json: JSON.stringify({ type: 'inactive', days: 60 }) },
    { segment_key: 'bag_abandoners', name: 'Shopping Bag Abandoners', description: 'Customers with active unpurchased items remaining in their shopping bag.', rules_json: JSON.stringify({ type: 'bag_abandoners' }) },
    { segment_key: 'wishlist_holders', name: 'Wishlist Collectors', description: 'Customers who currently save products in their wishlist.', rules_json: JSON.stringify({ type: 'wishlist_holders' }) },
    { segment_key: 'frequent_buyers', name: 'Frequent Buyers (VIP)', description: 'Customers with 3+ completed orders or lifetime spend above ₹15,000.', rules_json: JSON.stringify({ type: 'frequent', minOrders: 3 }) },
    { segment_key: 'interest_clothing', name: 'Interest: Clothing', description: 'Customers interested in or purchasing from Men’s Clothing.', rules_json: JSON.stringify({ type: 'category_interest', categorySlug: 'clothing' }) },
    { segment_key: 'interest_footwear', name: 'Interest: Footwear', description: 'Customers interested in or purchasing from Men’s Footwear.', rules_json: JSON.stringify({ type: 'category_interest', categorySlug: 'footwear' }) },
    { segment_key: 'interest_watches', name: 'Interest: Watches', description: 'Customers interested in or purchasing from Horology & Watches.', rules_json: JSON.stringify({ type: 'category_interest', categorySlug: 'watches' }) },
    { segment_key: 'interest_accessories', name: 'Interest: Accessories', description: 'Customers interested in or purchasing from Men’s Accessories.', rules_json: JSON.stringify({ type: 'category_interest', categorySlug: 'accessories' }) },
    { segment_key: 'interest_grooming', name: 'Interest: Grooming', description: 'Customers interested in or purchasing from Men’s Grooming & Oud.', rules_json: JSON.stringify({ type: 'category_interest', categorySlug: 'grooming' }) },
  ];

  const insSeg = db.prepare(
    `INSERT OR IGNORE INTO customer_segments (segment_key, name, description, rules_json, is_system)
     VALUES (?, ?, ?, ?, 1)`
  );
  for (const s of segments) {
    insSeg.run(s.segment_key, s.name, s.description, s.rules_json);
  }
}
