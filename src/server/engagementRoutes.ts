import crypto from 'node:crypto';
import type { Router } from 'express';
import { getDb } from './db.ts';
import { type AuthRequest, hasAdminPermission, requireAuth, requirePermission } from './auth.ts';
import { logActivity, sanitizeHtml, sanitizeUrl } from './cmsUtils.ts';
import {
  type AudienceConfig,
  buildFexoEmailHtml,
  ensureUserPreferences,
  ensureVapidConfigured,
  executeCampaignSend,
  isMarketingKillSwitchEnabled,
  resolveAudienceUsers,
  runAutomationCycle,
  setMarketingKillSwitch,
} from './engagementService.ts';

export function registerEngagementRoutes(router: Router) {
  // ---------------------------------------------------------------------------
  // CUSTOMER-FACING NOTIFICATION CENTRE, PREFERENCES, PUSH & UNSUBSCRIBE
  // ---------------------------------------------------------------------------
  router.get('/notifications', requireAuth, (req: AuthRequest, res) => {
    const db = getDb();
    const category = String(req.query.category || '').trim();
    const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 40));

    let rows: Array<Record<string, unknown>>;
    if (category && category !== 'All') {
      rows = db
        .prepare(
          `SELECT * FROM notifications
           WHERE user_id = ? AND category = ?
           ORDER BY created_at DESC LIMIT ?`
        )
        .all(req.user!.userId, category, limit) as Array<Record<string, unknown>>;
    } else {
      rows = db
        .prepare(
          `SELECT * FROM notifications
           WHERE user_id = ?
           ORDER BY created_at DESC LIMIT ?`
        )
        .all(req.user!.userId, limit) as Array<Record<string, unknown>>;
    }

    const unreadCount = (
      db
        .prepare(`SELECT COUNT(*) as cnt FROM notifications WHERE user_id = ? AND is_read = 0`)
        .get(req.user!.userId) as { cnt: number }
    ).cnt;

    res.json({ notifications: rows, unreadCount });
  });

  router.post('/notifications/read', requireAuth, (req: AuthRequest, res) => {
    const { id } = (req.body || {}) as { id?: number };
    const db = getDb();
    if (id) {
      db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`).run(Number(id), req.user!.userId);
    } else {
      db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`).run(req.user!.userId);
    }
    const unreadCount = (
      db
        .prepare(`SELECT COUNT(*) as cnt FROM notifications WHERE user_id = ? AND is_read = 0`)
        .get(req.user!.userId) as { cnt: number }
    ).cnt;
    res.json({ ok: true, unreadCount });
  });

  router.delete('/notifications/:id', requireAuth, (req: AuthRequest, res) => {
    const db = getDb();
    db.prepare(`DELETE FROM notifications WHERE id = ? AND user_id = ?`).run(Number(req.params.id), req.user!.userId);
    const unreadCount = (
      db
        .prepare(`SELECT COUNT(*) as cnt FROM notifications WHERE user_id = ? AND is_read = 0`)
        .get(req.user!.userId) as { cnt: number }
    ).cnt;
    res.json({ ok: true, unreadCount });
  });

  router.get('/notifications/preferences', requireAuth, (req: AuthRequest, res) => {
    const db = getDb();
    const prefs = ensureUserPreferences(req.user!.userId);
    const interestRow = db
      .prepare(`SELECT category_slugs_json, brand_slugs_json, style_tags_json FROM customer_interests WHERE user_id = ?`)
      .get(req.user!.userId) as { category_slugs_json: string; brand_slugs_json: string; style_tags_json: string } | undefined;

    const pushCount = (
      db
        .prepare(`SELECT COUNT(*) as cnt FROM notification_subscriptions WHERE user_id = ? AND status = 'active'`)
        .get(req.user!.userId) as { cnt: number }
    ).cnt;

    res.json({
      preferences: {
        email_enabled: Number(prefs.email_enabled) === 1,
        push_enabled: Number(prefs.push_enabled) === 1,
        in_app_enabled: Number(prefs.in_app_enabled) === 1,
        sms_enabled: Number(prefs.sms_enabled) === 1,
        whatsapp_enabled: Number(prefs.whatsapp_enabled) === 1,
        type_new_arrivals: Number(prefs.type_new_arrivals) === 1,
        type_weekly_updates: Number(prefs.type_weekly_updates) === 1,
        type_bag_reminders: Number(prefs.type_bag_reminders) === 1,
        type_wishlist: Number(prefs.type_wishlist) === 1,
        type_offers: Number(prefs.type_offers) === 1,
        type_recommendations: Number(prefs.type_recommendations) === 1,
        marketing_consent: Number(prefs.marketing_consent) === 1,
        unsubscribed_all: Number(prefs.unsubscribed_all) === 1,
        frequency: String(prefs.frequency || 'weekly'),
        timezone: String(prefs.timezone || 'Asia/Kolkata'),
        quiet_hours_start: Number(prefs.quiet_hours_start ?? 22),
        quiet_hours_end: Number(prefs.quiet_hours_end ?? 8),
        birthday: String(prefs.birthday || ''),
        sms_phone: String(prefs.sms_phone || ''),
      },
      interests: {
        categorySlugs: interestRow ? JSON.parse(interestRow.category_slugs_json || '[]') : [],
        brandSlugs: interestRow ? JSON.parse(interestRow.brand_slugs_json || '[]') : [],
        styleTags: interestRow ? JSON.parse(interestRow.style_tags_json || '[]') : [],
      },
      activePushSubscriptions: pushCount,
    });
  });

  router.put('/notifications/preferences', requireAuth, (req: AuthRequest, res) => {
    const db = getDb();
    ensureUserPreferences(req.user!.userId);
    const b = req.body as {
      preferences?: Record<string, unknown>;
      interests?: { categorySlugs?: string[]; brandSlugs?: string[]; styleTags?: string[] };
    };
    const p = b.preferences || {};

    const freq = ['weekly', 'biweekly', 'important_only'].includes(String(p.frequency || ''))
      ? String(p.frequency)
      : 'weekly';

    const unsubAll = p.unsubscribed_all === true ? 1 : 0;
    const marketingConsent = unsubAll === 1 ? 0 : p.marketing_consent === true ? 1 : 0;

    db.prepare(
      `UPDATE notification_preferences SET
         email_enabled = ?, push_enabled = ?, in_app_enabled = ?, sms_enabled = ?, whatsapp_enabled = ?,
         type_new_arrivals = ?, type_weekly_updates = ?, type_bag_reminders = ?,
         type_wishlist = ?, type_offers = ?, type_recommendations = ?,
         marketing_consent = ?, unsubscribed_all = ?, frequency = ?, timezone = ?,
         quiet_hours_start = ?, quiet_hours_end = ?, birthday = ?, sms_phone = ?,
         consent_updated_at = datetime('now'), updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(
      p.email_enabled === false ? 0 : 1,
      p.push_enabled === true ? 1 : 0,
      p.in_app_enabled === false ? 0 : 1,
      p.sms_enabled === true ? 1 : 0,
      p.whatsapp_enabled === true ? 1 : 0,
      p.type_new_arrivals === false ? 0 : 1,
      p.type_weekly_updates === false ? 0 : 1,
      p.type_bag_reminders === false ? 0 : 1,
      p.type_wishlist === false ? 0 : 1,
      p.type_offers === false ? 0 : 1,
      p.type_recommendations === false ? 0 : 1,
      marketingConsent,
      unsubAll,
      freq,
      String(p.timezone || 'Asia/Kolkata').slice(0, 64),
      Math.max(0, Math.min(23, Number(p.quiet_hours_start ?? 22))),
      Math.max(0, Math.min(23, Number(p.quiet_hours_end ?? 8))),
      String(p.birthday || '').slice(0, 10),
      String(p.sms_phone || '').slice(0, 20),
      req.user!.userId
    );

    if (b.interests) {
      db.prepare(
        `INSERT INTO customer_interests (user_id, category_slugs_json, brand_slugs_json, style_tags_json, updated_at)
         VALUES (?, ?, ?, ?, datetime('now'))
         ON CONFLICT(user_id) DO UPDATE SET
           category_slugs_json = excluded.category_slugs_json,
           brand_slugs_json = excluded.brand_slugs_json,
           style_tags_json = excluded.style_tags_json,
           updated_at = datetime('now')`
      ).run(
        req.user!.userId,
        JSON.stringify(Array.isArray(b.interests.categorySlugs) ? b.interests.categorySlugs : []),
        JSON.stringify(Array.isArray(b.interests.brandSlugs) ? b.interests.brandSlugs : []),
        JSON.stringify(Array.isArray(b.interests.styleTags) ? b.interests.styleTags : [])
      );
    }

    res.json({ ok: true });
  });

  // Web Push VAPID Public Key & Subscription Management
  router.get('/push/vapid-public-key', (_req, res) => {
    const { publicKey } = ensureVapidConfigured();
    res.json({ publicKey });
  });

  router.post('/push/subscribe', requireAuth, (req: AuthRequest, res) => {
    const { endpoint, keys, userAgent = '' } = req.body as {
      endpoint?: string;
      keys?: { p256dh?: string; auth?: string };
      userAgent?: string;
    };
    if (!endpoint || !keys?.p256dh || !keys?.auth) {
      res.status(400).json({ error: 'Valid push subscription endpoint and encryption keys are required.' });
      return;
    }
    const db = getDb();
    ensureUserPreferences(req.user!.userId);
    db.prepare(
      `INSERT INTO notification_subscriptions (user_id, channel, endpoint, p256dh, auth, user_agent, status)
       VALUES (?, 'web_push', ?, ?, ?, ?, 'active')
       ON CONFLICT(endpoint) DO UPDATE SET
         user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
         user_agent = excluded.user_agent, status = 'active'`
    ).run(req.user!.userId, endpoint, keys.p256dh, keys.auth, String(userAgent).slice(0, 250));

    db.prepare(
      `UPDATE notification_preferences SET push_enabled = 1, updated_at = datetime('now') WHERE user_id = ?`
    ).run(req.user!.userId);

    res.status(201).json({ ok: true });
  });

  router.post('/push/unsubscribe', requireAuth, (req: AuthRequest, res) => {
    const { endpoint } = (req.body || {}) as { endpoint?: string };
    const db = getDb();
    if (endpoint) {
      db.prepare(`UPDATE notification_subscriptions SET status = 'revoked' WHERE user_id = ? AND endpoint = ?`).run(
        req.user!.userId,
        endpoint
      );
    } else {
      db.prepare(`UPDATE notification_subscriptions SET status = 'revoked' WHERE user_id = ?`).run(req.user!.userId);
    }
    db.prepare(`UPDATE notification_preferences SET push_enabled = 0, updated_at = datetime('now') WHERE user_id = ?`).run(
      req.user!.userId
    );
    res.json({ ok: true });
  });

  // Public Tokenized Unsubscribe (NO PII IN URL)
  router.get('/notifications/unsubscribe', (req, res) => {
    const token = String(req.query.token || '').trim();
    if (!token || token.length < 16) {
      res.status(400).json({ error: 'Invalid unsubscribe token.' });
      return;
    }
    const row = getDb()
      .prepare(
        `SELECT np.unsubscribed_all, np.marketing_consent, np.email_enabled, np.push_enabled, np.type_weekly_updates
         FROM notification_preferences np
         WHERE np.unsubscribe_token = ?`
      )
      .get(token) as Record<string, number> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Unsubscribe token not recognized or expired.' });
      return;
    }
    res.json({
      valid: true,
      unsubscribedAll: row.unsubscribed_all === 1,
      marketingConsent: row.marketing_consent === 1,
    });
  });

  router.post('/notifications/unsubscribe', (req, res) => {
    const { token, action = 'unsubscribe_all' } = (req.body || {}) as {
      token?: string;
      action?: 'unsubscribe_all' | 'resubscribe';
    };
    const cleanToken = String(token || '').trim();
    if (!cleanToken) {
      res.status(400).json({ error: 'Unsubscribe token required.' });
      return;
    }
    const db = getDb();
    const existing = db.prepare(`SELECT user_id FROM notification_preferences WHERE unsubscribe_token = ?`).get(cleanToken) as
      | { user_id: number }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Unsubscribe token not found.' });
      return;
    }
    if (action === 'resubscribe') {
      db.prepare(
        `UPDATE notification_preferences
         SET unsubscribed_all = 0, marketing_consent = 1, email_enabled = 1,
             consent_updated_at = datetime('now'), updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(existing.user_id);
      res.json({ ok: true, unsubscribedAll: false });
    } else {
      db.prepare(
        `UPDATE notification_preferences
         SET unsubscribed_all = 1, marketing_consent = 0, email_enabled = 0, push_enabled = 0,
             sms_enabled = 0, whatsapp_enabled = 0,
             consent_updated_at = datetime('now'), updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(existing.user_id);
      db.prepare(`UPDATE notification_subscriptions SET status = 'revoked' WHERE user_id = ?`).run(existing.user_id);
      res.json({ ok: true, unsubscribedAll: true });
    }
  });

  // Safe Click Tracking (Opaque delivery_uid only, internal relative redirects only)
  router.get('/notifications/track/click/:deliveryUid', (req, res) => {
    const uid = String(req.params.deliveryUid || '').trim();
    const mode = String(req.query.mode || '');
    const db = getDb();
    const row = db
      .prepare(`SELECT id, campaign_id, user_id, cta_href FROM notification_delivery_logs WHERE delivery_uid = ?`)
      .get(uid) as { id: number; campaign_id: number | null; user_id: number | null; cta_href: string } | undefined;

    if (!row) {
      if (mode === 'json') {
        res.json({ ok: false, redirectUrl: '/shop' });
        return;
      }
      res.redirect(302, '/shop');
      return;
    }

    db.prepare(`UPDATE notification_delivery_logs SET clicked_at = COALESCE(NULLIF(clicked_at,''), datetime('now')) WHERE id = ?`).run(
      row.id
    );
    if (row.campaign_id && row.user_id) {
      db.prepare(
        `UPDATE notification_campaign_recipients
         SET clicked_at = COALESCE(NULLIF(clicked_at,''), datetime('now'))
         WHERE campaign_id = ? AND user_id = ?`
      ).run(row.campaign_id, row.user_id);
    }

    // Strict relative-path confinement to prevent open redirect vulnerabilities
    const rawHref = sanitizeUrl(row.cta_href || '/shop', '/shop');
    const safeTarget = rawHref.startsWith('/') ? rawHref : '/shop';

    if (mode === 'json') {
      res.json({ ok: true, redirectUrl: safeTarget });
      return;
    }
    res.redirect(302, safeTarget);
  });

  // ---------------------------------------------------------------------------
  // ADMIN: CUSTOMER ENGAGEMENT & NOTIFICATIONS MODULE
  // ---------------------------------------------------------------------------
  router.get('/admin/engagement/overview', requirePermission('engagement', 'view'), (_req, res) => {
    const db = getDb();
    const totalEligibleSubscribers = (
      db
        .prepare(
          `SELECT COUNT(*) as cnt FROM notification_preferences np
           JOIN users u ON u.id = np.user_id
           WHERE u.role = 'customer' AND u.status = 'active' AND np.marketing_consent = 1 AND np.unsubscribed_all = 0`
        )
        .get() as { cnt: number }
    ).cnt;

    const pushSubscribers = (
      db
        .prepare(
          `SELECT COUNT(DISTINCT ns.user_id) as cnt FROM notification_subscriptions ns
           JOIN notification_preferences np ON np.user_id = ns.user_id
           WHERE ns.status = 'active' AND np.push_enabled = 1 AND np.unsubscribed_all = 0`
        )
        .get() as { cnt: number }
    ).cnt;

    const emailSubscribers = (
      db
        .prepare(
          `SELECT COUNT(*) as cnt FROM notification_preferences np
           JOIN users u ON u.id = np.user_id
           WHERE u.role = 'customer' AND u.status = 'active' AND np.marketing_consent = 1 AND np.email_enabled = 1 AND np.unsubscribed_all = 0`
        )
        .get() as { cnt: number }
    ).cnt;

    const unsubscribes = (
      db.prepare(`SELECT COUNT(*) as cnt FROM notification_preferences WHERE unsubscribed_all = 1`).get() as { cnt: number }
    ).cnt;

    const deliveryStats = db
      .prepare(
        `SELECT
           COUNT(*) as totalAttempts,
           COALESCE(SUM(CASE WHEN status IN ('sent','delivered') THEN 1 ELSE 0 END), 0) as notificationsSent,
           COALESCE(SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END), 0) as deliveredCount,
           COALESCE(SUM(CASE WHEN status = 'bounced' THEN 1 ELSE 0 END), 0) as bouncedCount,
           COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) as failedCount,
           COALESCE(SUM(CASE WHEN status = 'suppressed' THEN 1 ELSE 0 END), 0) as suppressedCount,
           COALESCE(SUM(CASE WHEN TRIM(clicked_at) != '' THEN 1 ELSE 0 END), 0) as clickedCount
         FROM notification_delivery_logs
         WHERE category != 'Order Updates'`
      )
      .get() as Record<string, number>;

    const bagStats = db
      .prepare(
        `SELECT
           COUNT(*) as totalAbandonedEvents,
           COALESCE(SUM(CASE WHEN status = 'recovered' THEN 1 ELSE 0 END), 0) as recoveredBags
         FROM abandoned_cart_events`
      )
      .get() as { totalAbandonedEvents: number; recoveredBags: number };

    const revenueRow = db
      .prepare(`SELECT COALESCE(SUM(attributed_revenue), 0) as rev, COUNT(converted_order_id) as conversions FROM notification_campaign_recipients`)
      .get() as { rev: number; conversions: number };

    const sentBase = Math.max(1, deliveryStats.notificationsSent || 0);
    const deliveryRate = deliveryStats.notificationsSent
      ? Math.round(((deliveryStats.deliveredCount || 0) / sentBase) * 1000) / 10
      : 0;
    const ctr = deliveryStats.notificationsSent
      ? Math.round(((deliveryStats.clickedCount || 0) / sentBase) * 1000) / 10
      : 0;
    const bagRecoveryRate = bagStats.totalAbandonedEvents
      ? Math.round((bagStats.recoveredBags / bagStats.totalAbandonedEvents) * 1000) / 10
      : 0;

    res.json({
      killSwitchEnabled: isMarketingKillSwitchEnabled(),
      kpis: {
        totalEligibleSubscribers,
        pushSubscribers,
        emailSubscribers,
        notificationsSent: deliveryStats.notificationsSent || 0,
        deliveredCount: deliveryStats.deliveredCount || 0,
        bouncedCount: deliveryStats.bouncedCount || 0,
        failedCount: deliveryStats.failedCount || 0,
        suppressedCount: deliveryStats.suppressedCount || 0,
        clickedCount: deliveryStats.clickedCount || 0,
        deliveryRate,
        clickThroughRate: ctr,
        bagRecoveryRate,
        recoveredBags: bagStats.recoveredBags,
        totalAbandonedEvents: bagStats.totalAbandonedEvents,
        attributedRevenue: revenueRow.rev || 0,
        conversions: revenueRow.conversions || 0,
        unsubscribes,
      },
    });
  });

  router.put('/admin/engagement/kill-switch', requirePermission('engagement', 'edit'), (req: AuthRequest, res) => {
    const enabled = Boolean((req.body as { enabled?: boolean }).enabled);
    setMarketingKillSwitch(enabled);
    logActivity(req.user, 'edit', 'engagement', `${enabled ? 'Activated' : 'Deactivated'} global marketing automation kill switch`);
    res.json({ ok: true, killSwitchEnabled: enabled });
  });

  // Campaigns CRUD & Lifecycle
  router.get('/admin/engagement/campaigns', requirePermission('engagement', 'view'), (_req, res) => {
    const db = getDb();
    const campaigns = db.prepare(`SELECT * FROM notification_campaigns ORDER BY id DESC`).all() as Array<Record<string, unknown>>;
    const enriched = campaigns.map((c) => {
      const stats = db
        .prepare(
          `SELECT COUNT(*) as recipients,
                  COALESCE(SUM(CASE WHEN status IN ('sent','delivered') THEN 1 ELSE 0 END), 0) as sent,
                  COALESCE(SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END), 0) as delivered,
                  COALESCE(SUM(CASE WHEN TRIM(clicked_at) != '' THEN 1 ELSE 0 END), 0) as clicks,
                  COALESCE(SUM(attributed_revenue), 0) as revenue
           FROM notification_campaign_recipients WHERE campaign_id = ?`
        )
        .get(Number(c.id)) as Record<string, number>;
      return { ...c, stats };
    });
    res.json({ campaigns: enriched });
  });

  router.post('/admin/engagement/campaigns', requirePermission('engagement', 'create'), (req: AuthRequest, res) => {
    const b = req.body as Record<string, unknown>;
    if (!String(b.name || '').trim() || !String(b.title || '').trim() || !String(b.message || '').trim()) {
      res.status(400).json({ error: 'Campaign name, title, and message are required.' });
      return;
    }
    const rawStatus = String(b.status || 'draft');
    const status = ['draft', 'scheduled'].includes(rawStatus) ? rawStatus : 'draft';
    const r = getDb()
      .prepare(
        `INSERT INTO notification_campaigns (
           name, template_id, campaign_type, title, message, subject, image_url, cta_label, cta_href,
           channels_json, audience_config_json, status, scheduled_at, created_by
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        String(b.name).trim(),
        b.template_id ? Number(b.template_id) : null,
        String(b.campaign_type || 'promotional'),
        String(b.title).trim(),
        String(b.message).trim(),
        String(b.subject || b.title).trim(),
        sanitizeUrl(String(b.image_url || ''), ''),
        String(b.cta_label || 'Shop Now').trim(),
        sanitizeUrl(String(b.cta_href || '/shop'), '/shop'),
        JSON.stringify(Array.isArray(b.channels) ? b.channels : ['email', 'in_app', 'web_push']),
        JSON.stringify(b.audience_config || { segmentKeys: ['all_opted_in'] }),
        status,
        String(b.scheduled_at || ''),
        req.user?.email || 'admin@fexo.com'
      );
    const id = Number(r.lastInsertRowid);
    logActivity(req.user, 'create', 'engagement', `Created campaign "${String(b.name).trim()}"`, 'notification_campaigns', String(id));
    res.status(201).json({ id });
  });

  router.put('/admin/engagement/campaigns/:id', requirePermission('engagement', 'edit'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const b = req.body as Record<string, unknown>;
    const existing = getDb().prepare(`SELECT status FROM notification_campaigns WHERE id = ?`).get(id) as
      | { status: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const allowedStatus = ['draft', 'scheduled', 'paused', 'cancelled'].includes(String(b.status || existing.status))
      ? String(b.status || existing.status)
      : existing.status;
    getDb()
      .prepare(
        `UPDATE notification_campaigns SET
           name = ?, campaign_type = ?, title = ?, message = ?, subject = ?,
           image_url = ?, cta_label = ?, cta_href = ?, channels_json = ?,
           audience_config_json = ?, status = ?, scheduled_at = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        String(b.name || '').trim(),
        String(b.campaign_type || 'promotional'),
        String(b.title || '').trim(),
        String(b.message || '').trim(),
        String(b.subject || b.title || '').trim(),
        sanitizeUrl(String(b.image_url || ''), ''),
        String(b.cta_label || 'Shop Now'),
        sanitizeUrl(String(b.cta_href || '/shop'), '/shop'),
        JSON.stringify(Array.isArray(b.channels) ? b.channels : ['email', 'in_app']),
        JSON.stringify(b.audience_config || { segmentKeys: ['all_opted_in'] }),
        allowedStatus,
        String(b.scheduled_at || ''),
        id
      );
    logActivity(req.user, 'edit', 'engagement', `Updated campaign #${id}`);
    res.json({ ok: true });
  });

  router.post('/admin/engagement/campaigns/:id/send', requirePermission('engagement', 'publish'), async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    try {
      const result = await executeCampaignSend(id, { ignoreQuietHours: true });
      logActivity(req.user, 'publish', 'engagement', `Published & dispatched campaign #${id} to ${result.recipientsCount} customer(s)`);
      res.json({ ok: true, result });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Campaign dispatch failed.' });
    }
  });

  router.post('/admin/engagement/campaigns/:id/status', requirePermission('engagement', 'edit'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const { status } = req.body as { status?: string };
    if (!status || !['draft', 'scheduled', 'paused', 'cancelled'].includes(status)) {
      res.status(400).json({ error: 'Invalid status transition.' });
      return;
    }
    getDb().prepare(`UPDATE notification_campaigns SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(status, id);
    logActivity(req.user, 'edit', 'engagement', `Changed campaign #${id} status to ${status}`);
    res.json({ ok: true });
  });

  router.delete('/admin/engagement/campaigns/:id', requirePermission('engagement', 'delete'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    getDb().prepare(`DELETE FROM notification_campaigns WHERE id = ?`).run(id);
    logActivity(req.user, 'delete', 'engagement', `Deleted campaign #${id}`);
    res.json({ ok: true });
  });

  router.post('/admin/engagement/campaigns/bulk', requirePermission('engagement', 'edit'), (req: AuthRequest, res) => {
    const { ids, action } = req.body as { ids?: number[]; action?: 'pause' | 'resume' | 'cancel' | 'delete' };
    const cleanIds = Array.isArray(ids) ? ids.map(Number).filter((n) => n > 0) : [];
    if (cleanIds.length === 0 || !action) {
      res.status(400).json({ error: 'Select at least one campaign and action.' });
      return;
    }
    if (action === 'delete' && !hasAdminPermission(req.user!, 'engagement', 'delete')) {
      res.status(403).json({ error: 'Permission denied: cannot delete campaigns.' });
      return;
    }
    const db = getDb();
    for (const id of cleanIds) {
      if (action === 'pause') db.prepare(`UPDATE notification_campaigns SET status = 'paused', updated_at = datetime('now') WHERE id = ?`).run(id);
      else if (action === 'resume') db.prepare(`UPDATE notification_campaigns SET status = 'scheduled', updated_at = datetime('now') WHERE id = ?`).run(id);
      else if (action === 'cancel') db.prepare(`UPDATE notification_campaigns SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?`).run(id);
      else if (action === 'delete') db.prepare(`DELETE FROM notification_campaigns WHERE id = ?`).run(id);
    }
    logActivity(req.user, 'bulk_edit', 'engagement', `Executed bulk "${action}" on ${cleanIds.length} campaigns`);
    res.json({ ok: true, count: cleanIds.length });
  });

  // Templates CRUD & Mobile/Desktop HTML Preview
  router.get('/admin/engagement/templates', requirePermission('engagement', 'view'), (_req, res) => {
    res.json({ templates: getDb().prepare(`SELECT * FROM notification_templates ORDER BY id ASC`).all() });
  });

  router.post('/admin/engagement/templates', requirePermission('engagement', 'create'), (req: AuthRequest, res) => {
    const b = req.body as Record<string, unknown>;
    if (!String(b.name || '').trim() || !String(b.title || '').trim()) {
      res.status(400).json({ error: 'Template name and title required.' });
      return;
    }
    const key = String(b.template_key || b.name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    const r = getDb()
      .prepare(
        `INSERT INTO notification_templates (template_key, name, category, subject, title, message, body_html, image_url, cta_label, cta_href, channels_json, active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `${key}_${crypto.randomBytes(2).toString('hex')}`,
        String(b.name).trim(),
        String(b.category || 'Offers'),
        String(b.subject || b.title).trim(),
        String(b.title).trim(),
        String(b.message || '').trim(),
        sanitizeHtml(String(b.body_html || '')),
        sanitizeUrl(String(b.image_url || ''), ''),
        String(b.cta_label || 'Shop Now').trim(),
        sanitizeUrl(String(b.cta_href || '/shop'), '/shop'),
        JSON.stringify(Array.isArray(b.channels) ? b.channels : ['email', 'in_app', 'web_push']),
        b.active === false ? 0 : 1
      );
    logActivity(req.user, 'create', 'engagement', `Created notification template "${String(b.name).trim()}"`);
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  router.put('/admin/engagement/templates/:id', requirePermission('engagement', 'edit'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const b = req.body as Record<string, unknown>;
    getDb()
      .prepare(
        `UPDATE notification_templates SET
           name = ?, category = ?, subject = ?, title = ?, message = ?, body_html = ?,
           image_url = ?, cta_label = ?, cta_href = ?, channels_json = ?, active = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        String(b.name || '').trim(),
        String(b.category || 'Offers'),
        String(b.subject || '').trim(),
        String(b.title || '').trim(),
        String(b.message || '').trim(),
        sanitizeHtml(String(b.body_html || '')),
        sanitizeUrl(String(b.image_url || ''), ''),
        String(b.cta_label || 'Shop Now'),
        sanitizeUrl(String(b.cta_href || '/shop'), '/shop'),
        JSON.stringify(Array.isArray(b.channels) ? b.channels : ['email', 'in_app', 'web_push']),
        b.active === false || b.active === 0 ? 0 : 1,
        id
      );
    logActivity(req.user, 'edit', 'engagement', `Updated notification template #${id}`);
    res.json({ ok: true });
  });

  router.delete('/admin/engagement/templates/:id', requirePermission('engagement', 'delete'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    getDb().prepare(`DELETE FROM notification_templates WHERE id = ?`).run(id);
    logActivity(req.user, 'delete', 'engagement', `Deleted notification template #${id}`);
    res.json({ ok: true });
  });

  router.post('/admin/engagement/templates/bulk', requirePermission('engagement', 'edit'), (req: AuthRequest, res) => {
    const { ids, action } = req.body as { ids?: number[]; action?: 'activate' | 'deactivate' | 'delete' };
    const cleanIds = Array.isArray(ids) ? ids.map(Number).filter((n) => n > 0) : [];
    if (cleanIds.length === 0 || !action) {
      res.status(400).json({ error: 'Select at least one template and action.' });
      return;
    }
    if (action === 'delete' && !hasAdminPermission(req.user!, 'engagement', 'delete')) {
      res.status(403).json({ error: 'Permission denied: cannot delete templates.' });
      return;
    }
    const db = getDb();
    for (const id of cleanIds) {
      if (action === 'activate') db.prepare(`UPDATE notification_templates SET active = 1, updated_at = datetime('now') WHERE id = ?`).run(id);
      else if (action === 'deactivate') db.prepare(`UPDATE notification_templates SET active = 0, updated_at = datetime('now') WHERE id = ?`).run(id);
      else if (action === 'delete') db.prepare(`DELETE FROM notification_templates WHERE id = ?`).run(id);
    }
    logActivity(req.user, 'bulk_edit', 'engagement', `Executed bulk "${action}" on ${cleanIds.length} templates`);
    res.json({ ok: true, count: cleanIds.length });
  });

  router.post('/admin/engagement/templates/preview', requirePermission('engagement', 'view'), (req, res) => {
    const b = req.body as Record<string, unknown>;
    const sampleProducts = getDb()
      .prepare(
        `SELECT p.id, p.name, p.slug, b.name as brand_name, p.selling_price, p.base_price,
                COALESCE((SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1), '') as image_url
         FROM products p JOIN brands b ON b.id = p.brand_id
         WHERE p.active = 1 ORDER BY p.is_new_arrival DESC LIMIT 2`
      )
      .all() as Array<{
      id: number;
      name: string;
      slug: string;
      brand_name: string;
      selling_price: number;
      base_price: number;
      image_url: string;
    }>;

    const html = buildFexoEmailHtml({
      title: String(b.title || 'FEXO Editorial Preview'),
      message: String(b.message || ''),
      bodyHtml: String(b.body_html || ''),
      heroImageUrl: String(b.image_url || ''),
      ctaLabel: String(b.cta_label || 'Shop Now'),
      ctaUrl: '#preview',
      unsubscribeUrl: '#unsubscribe-preview',
      products: sampleProducts,
      previewMode: true,
    });
    res.json({ html });
  });

  // Automation Rules & Manual Scheduler Execution
  router.get('/admin/engagement/rules', requirePermission('engagement', 'view'), (_req, res) => {
    res.json({ rules: getDb().prepare(`SELECT * FROM notification_automation_rules ORDER BY id ASC`).all() });
  });

  router.put('/admin/engagement/rules/:id', requirePermission('engagement', 'edit'), (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const b = req.body as Record<string, unknown>;
    getDb()
      .prepare(
        `UPDATE notification_automation_rules SET
           enabled = ?, frequency_hours = ?, delay_hours = ?,
           quiet_hours_start = ?, quiet_hours_end = ?, max_weekly_per_user = ?,
           config_json = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        b.enabled === false || b.enabled === 0 ? 0 : 1,
        Math.max(1, Number(b.frequency_hours ?? 168)),
        Math.max(0, Number(b.delay_hours ?? 24)),
        Math.max(0, Math.min(23, Number(b.quiet_hours_start ?? 22))),
        Math.max(0, Math.min(23, Number(b.quiet_hours_end ?? 8))),
        Math.max(1, Math.min(14, Number(b.max_weekly_per_user ?? 3))),
        typeof b.config_json === 'string' ? b.config_json : JSON.stringify(b.config || {}),
        id
      );
    logActivity(req.user, 'edit', 'engagement', `Updated automation rule #${id}`);
    res.json({ ok: true });
  });

  router.post('/admin/engagement/run-scheduler', requirePermission('engagement', 'publish'), async (req: AuthRequest, res) => {
    const b = (req.body || {}) as { simulateElapsedHours?: number; ignoreQuietHours?: boolean; forceWeekKey?: string };
    const result = await runAutomationCycle({
      simulateElapsedHours: b.simulateElapsedHours !== undefined ? Number(b.simulateElapsedHours) : undefined,
      ignoreQuietHours: b.ignoreQuietHours !== false,
      forceWeekKey: b.forceWeekKey,
    });
    logActivity(req.user, 'publish', 'engagement', 'Executed automated customer engagement cycle');
    res.json({ ok: true, result });
  });

  // Customer Segmentation & Audience Estimator
  router.get('/admin/engagement/segments', requirePermission('engagement', 'view'), (_req, res) => {
    const db = getDb();
    const segments = db.prepare(`SELECT * FROM customer_segments ORDER BY id ASC`).all() as Array<{
      id: number;
      segment_key: string;
      name: string;
      description: string;
      rules_json: string;
      is_system: number;
    }>;

    const withCounts = segments.map((s) => ({
      ...s,
      estimatedCount: resolveAudienceUsers({ segmentKeys: [s.segment_key] }, true).length,
    }));

    const customers = db
      .prepare(
        `SELECT u.id, u.full_name, u.email, np.marketing_consent, np.unsubscribed_all,
                np.email_enabled, np.push_enabled, np.in_app_enabled, np.frequency
         FROM users u
         LEFT JOIN notification_preferences np ON np.user_id = u.id
         WHERE u.role = 'customer'
         ORDER BY u.id DESC`
      )
      .all();

    res.json({ segments: withCounts, customers });
  });

  router.post('/admin/engagement/audience-preview', requirePermission('engagement', 'view'), (req, res) => {
    const config = (req.body || {}) as AudienceConfig;
    const users = resolveAudienceUsers(config, true);
    res.json({
      count: users.length,
      sample: users.slice(0, 10).map((u) => ({ id: u.id, full_name: u.full_name, email: u.email })),
    });
  });

  // Detailed Reports & Delivery Logs
  router.get('/admin/engagement/reports', requirePermission('engagement', 'view'), (_req, res) => {
    const db = getDb();
    const deliveryLogs = db
      .prepare(
        `SELECT dl.*, u.full_name, u.email as customer_email
         FROM notification_delivery_logs dl
         LEFT JOIN users u ON u.id = dl.user_id
         ORDER BY dl.created_at DESC
         LIMIT 100`
      )
      .all();

    const channelBreakdown = db
      .prepare(
        `SELECT channel,
                COUNT(*) as total,
                COALESCE(SUM(CASE WHEN status IN ('sent','delivered') THEN 1 ELSE 0 END), 0) as sent,
                COALESCE(SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END), 0) as delivered,
                COALESCE(SUM(CASE WHEN status = 'bounced' THEN 1 ELSE 0 END), 0) as bounced,
                COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) as failed,
                COALESCE(SUM(CASE WHEN status = 'suppressed' THEN 1 ELSE 0 END), 0) as suppressed,
                COALESCE(SUM(CASE WHEN TRIM(clicked_at) != '' THEN 1 ELSE 0 END), 0) as clicks
         FROM notification_delivery_logs
         WHERE category != 'Order Updates'
         GROUP BY channel`
      )
      .all();

    const abandonedCarts = db
      .prepare(
        `SELECT ace.*, u.full_name, u.email
         FROM abandoned_cart_events ace
         JOIN users u ON u.id = ace.user_id
         ORDER BY ace.last_activity_at DESC
         LIMIT 50`
      )
      .all();

    res.json({ deliveryLogs, channelBreakdown, abandonedCarts });
  });
}
