import crypto from 'node:crypto';
import nodemailer, { type Transporter } from 'nodemailer';
import * as webpush from 'web-push';
import { getDb } from './db.ts';
import { sanitizeHtml, sanitizeUrl } from './cmsUtils.ts';

export type NotificationCategory =
  | 'New Arrivals'
  | 'Shopping Bag'
  | 'Wishlist'
  | 'Offers'
  | 'Order Updates'
  | 'FEXO Announcements';

export type NotificationChannel = 'email' | 'web_push' | 'in_app' | 'sms' | 'whatsapp';

export interface ProductSnippet {
  id: number;
  name: string;
  slug: string;
  brand_name: string;
  selling_price: number;
  base_price: number;
  image_url: string;
  size_label?: string;
  colour_name?: string;
  quantity?: number;
}

export interface AudienceConfig {
  segmentKeys?: string[];
  categorySlugs?: string[];
  brandSlugs?: string[];
  excludeUserIds?: number[];
  onlyUserIds?: number[];
}

function getAppBaseUrl(): string {
  const envUrl = (process.env.APP_URL || '').trim();
  if (envUrl && envUrl !== 'MY_APP_URL') {
    return envUrl.replace(/\/$/, '');
  }
  const port = Number(process.env.PORT) || 3000;
  return `http://localhost:${port}`;
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// -----------------------------------------------------------------------------
// VAPID CONFIGURATION (Environment first, server-only SQLite fallback)
// -----------------------------------------------------------------------------
let cachedVapidConfigured = false;

export function ensureVapidConfigured(): { publicKey: string; subject: string } {
  const db = getDb();
  let publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  let privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:concierge@fexo.com').trim();

  if (!publicKey || !privateKey) {
    const pubRow = db.prepare(`SELECT value FROM app_settings WHERE key = 'vapid_public_key'`).get() as { value: string } | undefined;
    const privRow = db.prepare(`SELECT value FROM app_settings WHERE key = 'vapid_private_key'`).get() as { value: string } | undefined;
    if (pubRow?.value && privRow?.value) {
      publicKey = pubRow.value;
      privateKey = privRow.value;
    } else {
      const generated = webpush.generateVAPIDKeys();
      publicKey = generated.publicKey;
      privateKey = generated.privateKey;
      db.prepare(`INSERT OR REPLACE INTO app_settings (key, value) VALUES ('vapid_public_key', ?)`).run(publicKey);
      db.prepare(`INSERT OR REPLACE INTO app_settings (key, value) VALUES ('vapid_private_key', ?)`).run(privateKey);
    }
  }

  if (!cachedVapidConfigured) {
    try {
      webpush.setVapidDetails(subject, publicKey, privateKey);
      cachedVapidConfigured = true;
    } catch (err) {
      console.warn('Web Push VAPID setup warning:', err instanceof Error ? err.message : err);
    }
  }

  return { publicKey, subject };
}

// -----------------------------------------------------------------------------
// GLOBAL KILL SWITCH & USER PREFERENCES HELPERS
// -----------------------------------------------------------------------------
export function isMarketingKillSwitchEnabled(): boolean {
  const row = getDb()
    .prepare(`SELECT value_json FROM website_settings WHERE setting_key = 'marketing_automation_kill_switch'`)
    .get() as { value_json: string } | undefined;
  if (!row) return false;
  try {
    const parsed = JSON.parse(row.value_json) as { enabled?: boolean };
    return Boolean(parsed.enabled);
  } catch {
    return false;
  }
}

export function setMarketingKillSwitch(enabled: boolean): void {
  getDb()
    .prepare(
      `INSERT INTO website_settings (setting_group, setting_key, value_json, updated_at)
       VALUES ('engagement', 'marketing_automation_kill_switch', ?, datetime('now'))
       ON CONFLICT(setting_key) DO UPDATE SET value_json = excluded.value_json, updated_at = datetime('now')`
    )
    .run(JSON.stringify({ enabled, updatedAt: new Date().toISOString() }));
}

export function ensureUserPreferences(userId: number, opts?: { marketingConsent?: boolean; phone?: string }) {
  const db = getDb();
  const existing = db.prepare(`SELECT * FROM notification_preferences WHERE user_id = ?`).get(userId) as
    | Record<string, unknown>
    | undefined;
  if (existing) return existing;

  const token = crypto.randomBytes(24).toString('hex');
  const consent = opts?.marketingConsent ? 1 : 0;
  db.prepare(
    `INSERT INTO notification_preferences (
       user_id, email_enabled, push_enabled, in_app_enabled, sms_enabled, whatsapp_enabled,
       type_new_arrivals, type_weekly_updates, type_bag_reminders, type_wishlist, type_offers, type_recommendations,
       marketing_consent, unsubscribed_all, frequency, timezone, quiet_hours_start, quiet_hours_end,
       sms_phone, unsubscribe_token
     ) VALUES (?, 1, 0, 1, 0, 0, 1, 1, 1, 1, 1, 1, ?, 0, 'weekly', 'Asia/Kolkata', 22, 8, ?, ?)`
  ).run(userId, consent, opts?.phone || '', token);

  db.prepare(
    `INSERT OR IGNORE INTO customer_interests (user_id, category_slugs_json, brand_slugs_json, style_tags_json)
     VALUES (?, '[]', '[]', '[]')`
  ).run(userId);

  return db.prepare(`SELECT * FROM notification_preferences WHERE user_id = ?`).get(userId) as Record<string, unknown>;
}

function getLocalHourInTimezone(timezone: string): number {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      hour12: false,
      timeZone: timezone || 'Asia/Kolkata',
    });
    const hour = Number(formatter.format(new Date()));
    return Number.isFinite(hour) ? hour % 24 : new Date().getUTCHours();
  } catch {
    return new Date().getUTCHours();
  }
}

export function isWithinQuietHours(startHour: number, endHour: number, timezone: string): boolean {
  if (startHour === endHour) return false;
  const h = getLocalHourInTimezone(timezone);
  if (startHour > endHour) {
    return h >= startHour || h < endHour;
  }
  return h >= startHour && h < endHour;
}

export function getIsoYearWeek(date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function canSendMarketingToUser(
  userId: number,
  category: NotificationCategory,
  channel: NotificationChannel,
  options?: {
    ignoreQuietHours?: boolean;
    ignoreWeeklyCap?: boolean;
    maxWeeklyCap?: number;
    isWeeklyDigest?: boolean;
    logicalEventKey?: string;
  }
): { allowed: boolean; reason?: string; prefs?: Record<string, unknown> } {
  if (category === 'Order Updates') {
    return { allowed: true };
  }
  if (isMarketingKillSwitchEnabled()) {
    return { allowed: false, reason: 'Global marketing kill switch is active.' };
  }

  const db = getDb();
  const user = db.prepare(`SELECT id, status FROM users WHERE id = ?`).get(userId) as
    | { id: number; status: string }
    | undefined;
  if (!user || user.status !== 'active') {
    return { allowed: false, reason: 'Customer account is inactive or missing.' };
  }

  const prefs = ensureUserPreferences(userId);
  if (Number(prefs.unsubscribed_all) === 1 || Number(prefs.marketing_consent) !== 1) {
    return { allowed: false, reason: 'Customer has not opted in or has unsubscribed from marketing.', prefs };
  }

  // Channel consent check
  if (channel === 'email' && Number(prefs.email_enabled) !== 1) return { allowed: false, reason: 'Email channel disabled.', prefs };
  if (channel === 'web_push' && Number(prefs.push_enabled) !== 1) return { allowed: false, reason: 'Push channel disabled.', prefs };
  if (channel === 'in_app' && Number(prefs.in_app_enabled) !== 1) return { allowed: false, reason: 'In-app marketing disabled.', prefs };
  if (channel === 'sms' && Number(prefs.sms_enabled) !== 1) return { allowed: false, reason: 'SMS channel disabled.', prefs };
  if (channel === 'whatsapp' && Number(prefs.whatsapp_enabled) !== 1) return { allowed: false, reason: 'WhatsApp channel disabled.', prefs };

  // Notification category consent check
  if (options?.isWeeklyDigest && Number(prefs.type_weekly_updates) !== 1) {
    return { allowed: false, reason: 'Weekly updates opted out.', prefs };
  }
  if (category === 'New Arrivals' && Number(prefs.type_new_arrivals) !== 1) {
    return { allowed: false, reason: 'New arrivals opted out.', prefs };
  }
  if (category === 'Shopping Bag' && Number(prefs.type_bag_reminders) !== 1) {
    return { allowed: false, reason: 'Shopping bag reminders opted out.', prefs };
  }
  if (category === 'Wishlist' && Number(prefs.type_wishlist) !== 1) {
    return { allowed: false, reason: 'Wishlist updates opted out.', prefs };
  }
  if (category === 'Offers' && Number(prefs.type_offers) !== 1) {
    return { allowed: false, reason: 'Offers & promotions opted out.', prefs };
  }

  // Quiet hours
  if (!options?.ignoreQuietHours) {
    const startH = Number(prefs.quiet_hours_start ?? 22);
    const endH = Number(prefs.quiet_hours_end ?? 8);
    if (isWithinQuietHours(startH, endH, String(prefs.timezone || 'Asia/Kolkata'))) {
      return { allowed: false, reason: 'Currently in customer quiet hours.', prefs };
    }
  }

  // Frequency & weekly cap check (counted per logical notification event across channels)
  if (!options?.ignoreWeeklyCap) {
    const freq = String(prefs.frequency || 'weekly');
    if (freq === 'important_only' && category === 'FEXO Announcements') {
      return { allowed: false, reason: 'Customer frequency set to important updates only.', prefs };
    }
    const baseCap = options?.maxWeeklyCap ?? 3;
    const effectiveCap = freq === 'important_only' ? Math.min(baseCap, 1) : freq === 'biweekly' ? Math.min(baseCap, 2) : baseCap;
    const rows = db
      .prepare(
        `SELECT id, campaign_id, channel, idempotency_key
         FROM notification_delivery_logs
         WHERE user_id = ?
           AND category != 'Order Updates'
           AND status IN ('sent', 'delivered', 'queued')
           AND created_at >= datetime('now', '-7 days')`
      )
      .all(userId) as Array<{ id: number; campaign_id: number | null; channel: string; idempotency_key: string }>;

    const distinctEvents = new Set<string>();
    for (const r of rows) {
      let evKey: string;
      if (r.campaign_id) {
        evKey = `camp:${r.campaign_id}`;
      } else if (r.idempotency_key && r.idempotency_key.endsWith(`:${r.channel}`)) {
        evKey = r.idempotency_key.slice(0, -(r.channel.length + 1));
      } else {
        evKey = `log:${r.id}`;
      }
      if (options?.logicalEventKey && evKey === options.logicalEventKey) continue;
      distinctEvents.add(evKey);
    }

    if (distinctEvents.size >= effectiveCap) {
      return { allowed: false, reason: `Weekly frequency cap (${effectiveCap}) reached.`, prefs };
    }
  }

  return { allowed: true, prefs };
}

// -----------------------------------------------------------------------------
// FEXO BRANDED EMAIL HTML RENDERER (MOBILE-RESPONSIVE, ZERO PII IN TRACKING URLS)
// -----------------------------------------------------------------------------
export function buildFexoEmailHtml(params: {
  title: string;
  message: string;
  bodyHtml?: string;
  heroImageUrl?: string;
  ctaLabel: string;
  ctaUrl: string;
  unsubscribeUrl: string;
  products?: ProductSnippet[];
  previewMode?: boolean;
}): string {
  const baseUrl = getAppBaseUrl();
  const resolveAsset = (u: string) => {
    const clean = sanitizeUrl(u, '');
    if (!clean) return '';
    if (clean.startsWith('http://') || clean.startsWith('https://')) return clean;
    return `${baseUrl}${clean.startsWith('/') ? clean : `/${clean}`}`;
  };

  const heroSrc = params.heroImageUrl ? resolveAsset(params.heroImageUrl) : '';
  const logoSrc = `${baseUrl}/assets/fexo-logo-white.png`;
  const products = (params.products || []).slice(0, 4);

  const productBlocks = products
    .map((p) => {
      const pImg = resolveAsset(p.image_url);
      const itemLink = params.previewMode ? `${baseUrl}/product/${p.slug}` : params.ctaUrl;
      const meta = [p.brand_name, p.size_label ? `Size ${p.size_label}` : '', p.colour_name || '']
        .filter(Boolean)
        .join(' · ');
      return `
        <tr>
          <td style="padding:12px 0;border-bottom:1px solid #E8E8E8;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
              <tr>
                ${
                  pImg
                    ? `<td width="84" style="vertical-align:top;padding-right:14px;">
                        <a href="${escapeHtml(itemLink)}" style="text-decoration:none;">
                          <img src="${escapeHtml(pImg)}" alt="${escapeHtml(p.name)}" width="84" height="104" style="display:block;width:84px;height:104px;object-fit:cover;border-radius:4px;background:#F5F2EC;" />
                        </a>
                      </td>`
                    : ''
                }
                <td style="vertical-align:middle;">
                  <p style="margin:0 0 4px;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#71717A;font-weight:600;">${escapeHtml(meta)}</p>
                  <p style="margin:0 0 6px;font-size:15px;font-weight:600;color:#111111;">${escapeHtml(p.name)}</p>
                  <p style="margin:0 0 8px;font-size:14px;font-weight:700;color:#111111;">₹${Number(p.selling_price || 0).toLocaleString('en-IN')}${
                    p.base_price > p.selling_price
                      ? ` <span style="font-size:12px;color:#71717A;text-decoration:line-through;font-weight:400;">₹${Number(p.base_price).toLocaleString('en-IN')}</span>`
                      : ''
                  }</p>
                  <a href="${escapeHtml(itemLink)}" style="display:inline-block;font-size:12px;font-weight:600;color:#111111;text-decoration:underline;">View Piece &rarr;</a>
                </td>
              </tr>
            </table>
          </td>
        </tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(params.title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F5F2EC;font-family:'Plus Jakarta Sans',Helvetica,Arial,sans-serif;color:#111111;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F5F2EC;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#FFFFFF;border:1px solid #E8E8E8;border-radius:6px;overflow:hidden;">
          <tr>
            <td style="background-color:#111111;padding:22px 28px;text-align:center;">
              <img src="${escapeHtml(logoSrc)}" alt="FEXO" width="104" style="display:inline-block;max-width:104px;height:auto;" />
              <p style="margin:8px 0 0;font-size:10px;letter-spacing:0.16em;text-transform:uppercase;color:#C9BBA8;">FEXO &ndash; Redefining Modern Men's Style.</p>
            </td>
          </tr>
          ${
            heroSrc
              ? `<tr>
                  <td>
                    <img src="${escapeHtml(heroSrc)}" alt="${escapeHtml(params.title)}" style="display:block;width:100%;max-height:280px;object-fit:cover;" />
                  </td>
                </tr>`
              : ''
          }
          <tr>
            <td style="padding:28px 28px 20px;">
              <h1 style="margin:0 0 12px;font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:1.25;font-weight:600;color:#111111;">${escapeHtml(params.title)}</h1>
              <p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#3F3F46;">${escapeHtml(params.message)}</p>
              ${params.bodyHtml ? sanitizeHtml(params.bodyHtml) : ''}
              ${
                productBlocks
                  ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0 22px;">${productBlocks}</table>`
                  : ''
              }
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0 8px;">
                <tr>
                  <td style="background-color:#111111;border-radius:4px;">
                    <a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;padding:13px 26px;font-size:12px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#FFFFFF;text-decoration:none;">
                      ${escapeHtml(params.ctaLabel || 'Shop Now')}
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="background-color:#FAFAFA;border-top:1px solid #E8E8E8;padding:18px 28px;font-size:11px;line-height:1.6;color:#71717A;text-align:center;">
              <p style="margin:0 0 6px;">You received this message because you opted into FEXO Men's Fashion updates.</p>
              <p style="margin:0;">
                <a href="${escapeHtml(baseUrl)}/account" style="color:#111111;text-decoration:underline;">Manage Preferences</a>
                &nbsp;&middot;&nbsp;
                <a href="${escapeHtml(params.unsubscribeUrl)}" style="color:#111111;text-decoration:underline;">Unsubscribe from Marketing</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

// -----------------------------------------------------------------------------
// SMTP TRANSPORT HELPER
// -----------------------------------------------------------------------------
let smtpTransporter: Transporter | null = null;
function getSmtpTransporter(): Transporter | null {
  const host = (process.env.SMTP_HOST || '').trim();
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  if (!host) return null;
  if (!smtpTransporter) {
    const port = Number(process.env.SMTP_PORT) || 587;
    smtpTransporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: user ? { user, pass } : undefined,
    });
  }
  return smtpTransporter;
}

// -----------------------------------------------------------------------------
// MULTI-CHANNEL DISPATCHER WITH IDEMPOTENCY, RETRIES & REAL DELIVERY TRACKING
// -----------------------------------------------------------------------------
export interface DispatchInput {
  userId: number;
  channel: NotificationChannel;
  category: NotificationCategory;
  title: string;
  message: string;
  subject?: string;
  bodyHtml?: string;
  imageUrl?: string;
  ctaLabel?: string;
  ctaHref?: string;
  products?: ProductSnippet[];
  campaignId?: number | null;
  ruleKey?: string;
  notificationEventId?: number | null;
  idempotencyKey: string;
  ignoreQuietHours?: boolean;
  ignoreWeeklyCap?: boolean;
  isWeeklyDigest?: boolean;
}

export async function dispatchChannelNotification(input: DispatchInput): Promise<{
  status: string;
  deliveryLogId?: number;
  deliveryUid?: string;
  reason?: string;
}> {
  const db = getDb();
  const safeHref = sanitizeUrl(input.ctaHref || '/shop', '/shop');
  const safeImage = sanitizeUrl(input.imageUrl || '', '');

  // 1. Idempotency protection
  const existingLog = db
    .prepare(`SELECT id, delivery_uid, status FROM notification_delivery_logs WHERE idempotency_key = ?`)
    .get(input.idempotencyKey) as { id: number; delivery_uid: string; status: string } | undefined;
  if (existingLog) {
    return { status: 'duplicate_skipped', deliveryLogId: existingLog.id, deliveryUid: existingLog.delivery_uid, reason: 'Already logged' };
  }

  // 2. Consent & rules check
  const logicalEventKey = input.campaignId
    ? `camp:${input.campaignId}`
    : input.idempotencyKey.endsWith(`:${input.channel}`)
      ? input.idempotencyKey.slice(0, -(input.channel.length + 1))
      : undefined;

  const guard = canSendMarketingToUser(input.userId, input.category, input.channel, {
    ignoreQuietHours: input.ignoreQuietHours,
    ignoreWeeklyCap: input.ignoreWeeklyCap,
    isWeeklyDigest: input.isWeeklyDigest,
    logicalEventKey,
  });

  const user = db.prepare(`SELECT id, email, phone, full_name FROM users WHERE id = ?`).get(input.userId) as
    | { id: number; email: string; phone: string; full_name: string }
    | undefined;
  if (!user) {
    return { status: 'skipped', reason: 'User not found' };
  }

  const prefs = guard.prefs || ensureUserPreferences(input.userId);
  const deliveryUid = crypto.randomBytes(16).toString('hex');
  const recipientAddress =
    input.channel === 'email'
      ? user.email
      : input.channel === 'sms' || input.channel === 'whatsapp'
        ? String(prefs.sms_phone || user.phone || '')
        : `user:${user.id}`;

  if (!guard.allowed) {
    const res = db
      .prepare(
        `INSERT INTO notification_delivery_logs (
           delivery_uid, user_id, campaign_id, rule_key, notification_event_id,
           channel, category, recipient_address, subject_or_title, status, provider, error_message,
           idempotency_key, cta_href
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'suppressed', 'consent_guard', ?, ?, ?)`
      )
      .run(
        deliveryUid,
        input.userId,
        input.campaignId ?? null,
        input.ruleKey || '',
        input.notificationEventId ?? null,
        input.channel,
        input.category,
        recipientAddress,
        input.subject || input.title,
        guard.reason || 'Suppressed by user consent or frequency rules',
        input.idempotencyKey,
        safeHref
      );
    return { status: 'suppressed', deliveryLogId: Number(res.lastInsertRowid), deliveryUid, reason: guard.reason };
  }

  // Insert initial queued delivery log
  const ins = db
    .prepare(
      `INSERT INTO notification_delivery_logs (
         delivery_uid, user_id, campaign_id, rule_key, notification_event_id,
         channel, category, recipient_address, subject_or_title, status, provider,
         idempotency_key, cta_href
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', 'pending', ?, ?)`
    )
    .run(
      deliveryUid,
      input.userId,
      input.campaignId ?? null,
      input.ruleKey || '',
      input.notificationEventId ?? null,
      input.channel,
      input.category,
      recipientAddress,
      input.subject || input.title,
      input.idempotencyKey,
      safeHref
    );
  const deliveryLogId = Number(ins.lastInsertRowid);

  if (input.campaignId) {
    db.prepare(
      `INSERT OR IGNORE INTO notification_campaign_recipients (campaign_id, user_id, channel, status, delivery_log_id)
       VALUES (?, ?, ?, 'queued', ?)`
    ).run(input.campaignId, input.userId, input.channel, deliveryLogId);
  }

  const baseUrl = getAppBaseUrl();
  const trackClickUrl = `${baseUrl}/api/notifications/track/click/${deliveryUid}`;
  const unsubscribeUrl = `${baseUrl}/unsubscribe?token=${encodeURIComponent(String(prefs.unsubscribe_token || ''))}`;

  try {
    // CHANNEL: IN-APP
    if (input.channel === 'in_app') {
      const legacyType =
        input.category === 'Order Updates' ? 'order' : input.category === 'Shopping Bag' ? 'bag' : 'promo';
      db.prepare(
        `INSERT INTO notifications (
           user_id, title, message, type, category, product_image, cta_label, cta_href, channel, campaign_id, event_key, metadata_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'in_app', ?, ?, ?)`
      ).run(
        input.userId,
        input.title,
        input.message,
        legacyType,
        input.category,
        safeImage,
        input.ctaLabel || 'Shop Now',
        `/api/notifications/track/click/${deliveryUid}`,
        input.campaignId ?? null,
        input.idempotencyKey,
        JSON.stringify({ products: (input.products || []).slice(0, 3) })
      );
      db.prepare(
        `UPDATE notification_delivery_logs
         SET status = 'delivered', provider = 'fexo_in_app', sent_at = datetime('now'), delivered_at = datetime('now')
         WHERE id = ?`
      ).run(deliveryLogId);
      if (input.campaignId) {
        db.prepare(`UPDATE notification_campaign_recipients SET status = 'delivered' WHERE campaign_id = ? AND user_id = ?`).run(
          input.campaignId,
          input.userId
        );
      }
      return { status: 'delivered', deliveryLogId, deliveryUid };
    }

    // CHANNEL: WEB PUSH
    if (input.channel === 'web_push') {
      ensureVapidConfigured();
      const subs = db
        .prepare(`SELECT id, endpoint, p256dh, auth FROM notification_subscriptions WHERE user_id = ? AND status = 'active'`)
        .all(input.userId) as Array<{ id: number; endpoint: string; p256dh: string; auth: string }>;

      if (subs.length === 0) {
        db.prepare(
          `UPDATE notification_delivery_logs SET status = 'skipped', provider = 'web_push', error_message = 'No active browser push subscription' WHERE id = ?`
        ).run(deliveryLogId);
        return { status: 'skipped', deliveryLogId, deliveryUid, reason: 'No active push subscription' };
      }

      const payload = JSON.stringify({
        title: input.title,
        body: input.message,
        icon: '/favicon.png',
        badge: '/favicon.png',
        image: safeImage || undefined,
        url: trackClickUrl,
        tag: input.idempotencyKey,
      });

      let deliveredCount = 0;
      let lastError = '';
      for (const s of subs) {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            payload
          );
          deliveredCount++;
          db.prepare(`UPDATE notification_subscriptions SET last_used_at = datetime('now') WHERE id = ?`).run(s.id);
        } catch (err: unknown) {
          const statusCode = (err as { statusCode?: number })?.statusCode;
          lastError = err instanceof Error ? err.message : 'Push dispatch error';
          if (statusCode === 404 || statusCode === 410) {
            db.prepare(`UPDATE notification_subscriptions SET status = 'expired' WHERE id = ?`).run(s.id);
          }
        }
      }

      if (deliveredCount > 0) {
        db.prepare(
          `UPDATE notification_delivery_logs
           SET status = 'delivered', provider = 'web_push_vapid', sent_at = datetime('now'), delivered_at = datetime('now')
           WHERE id = ?`
        ).run(deliveryLogId);
        if (input.campaignId) {
          db.prepare(`UPDATE notification_campaign_recipients SET status = 'delivered' WHERE campaign_id = ? AND user_id = ?`).run(
            input.campaignId,
            input.userId
          );
        }
        return { status: 'delivered', deliveryLogId, deliveryUid };
      }

      db.prepare(
        `UPDATE notification_delivery_logs
         SET status = 'failed', provider = 'web_push_vapid', error_message = ?, retry_count = retry_count + 1,
             next_retry_at = datetime('now', '+15 minutes')
         WHERE id = ?`
      ).run(lastError || 'Push endpoint rejected', deliveryLogId);
      return { status: 'failed', deliveryLogId, deliveryUid, reason: lastError };
    }

    // CHANNEL: EMAIL
    if (input.channel === 'email') {
      const html = buildFexoEmailHtml({
        title: input.title,
        message: input.message,
        bodyHtml: input.bodyHtml,
        heroImageUrl: safeImage,
        ctaLabel: input.ctaLabel || 'Shop Now',
        ctaUrl: trackClickUrl,
        unsubscribeUrl,
        products: input.products,
      });

      const transporter = getSmtpTransporter();
      if (!transporter) {
        // Honestly record 'sent' via internal sandbox renderer (not falsely marking live ISP 'delivered' without SMTP ACK)
        db.prepare(
          `UPDATE notification_delivery_logs
           SET status = 'sent', provider = 'fexo_email_sandbox', provider_message_id = ?, sent_at = datetime('now'),
               error_message = 'SMTP_HOST not configured; rendered and recorded in audit log'
           WHERE id = ?`
        ).run(`sandbox_${deliveryUid}`, deliveryLogId);
        if (input.campaignId) {
          db.prepare(`UPDATE notification_campaign_recipients SET status = 'sent' WHERE campaign_id = ? AND user_id = ?`).run(
            input.campaignId,
            input.userId
          );
        }
        return { status: 'sent', deliveryLogId, deliveryUid };
      }

      const fromAddr = (process.env.SMTP_FROM || 'FEXO <concierge@fexo.com>').trim();
      const info = await transporter.sendMail({
        from: fromAddr,
        to: user.email,
        subject: input.subject || input.title,
        html,
        text: `${input.title}\n\n${input.message}\n\nShop: ${trackClickUrl}\nUnsubscribe: ${unsubscribeUrl}`,
        headers: {
          'List-Unsubscribe': `<${unsubscribeUrl}>`,
        },
      });

      const accepted = Array.isArray(info.accepted) && info.accepted.length > 0;
      const rejected = Array.isArray(info.rejected) && info.rejected.length > 0;
      const finalStatus = accepted && !rejected ? 'delivered' : rejected ? 'bounced' : 'sent';
      db.prepare(
        `UPDATE notification_delivery_logs
         SET status = ?, provider = 'smtp_nodemailer', provider_message_id = ?, sent_at = datetime('now'),
             delivered_at = CASE WHEN ? = 'delivered' THEN datetime('now') ELSE '' END
         WHERE id = ?`
      ).run(finalStatus, String(info.messageId || ''), finalStatus, deliveryLogId);

      if (input.campaignId) {
        db.prepare(`UPDATE notification_campaign_recipients SET status = ? WHERE campaign_id = ? AND user_id = ?`).run(
          finalStatus,
          input.campaignId,
          input.userId
        );
      }
      return { status: finalStatus, deliveryLogId, deliveryUid };
    }

    // CHANNEL: SMS OR WHATSAPP
    if (input.channel === 'sms' || input.channel === 'whatsapp') {
      const phone = String(prefs.sms_phone || user.phone || '').trim();
      if (!phone) {
        db.prepare(
          `UPDATE notification_delivery_logs SET status = 'skipped', provider = ?, error_message = 'No customer mobile number on file' WHERE id = ?`
        ).run(input.channel, deliveryLogId);
        return { status: 'skipped', deliveryLogId, deliveryUid, reason: 'No mobile number' };
      }

      const webhookUrl = (
        input.channel === 'whatsapp' ? process.env.WHATSAPP_WEBHOOK_URL : process.env.SMS_WEBHOOK_URL
      )?.trim();
      const webhookToken = (
        input.channel === 'whatsapp' ? process.env.WHATSAPP_WEBHOOK_TOKEN : process.env.SMS_WEBHOOK_TOKEN
      )?.trim();

      if (!webhookUrl) {
        db.prepare(
          `UPDATE notification_delivery_logs
           SET status = 'skipped', provider = ?, error_message = 'Provider webhook URL not configured in environment'
           WHERE id = ?`
        ).run(`${input.channel}_webhook`, deliveryLogId);
        return { status: 'skipped', deliveryLogId, deliveryUid, reason: 'Provider webhook not configured' };
      }

      const resp = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(webhookToken ? { Authorization: `Bearer ${webhookToken}` } : {}),
        },
        body: JSON.stringify({
          to: phone,
          channel: input.channel,
          title: input.title,
          body: `${input.title}: ${input.message} ${trackClickUrl} (Stop: ${unsubscribeUrl})`,
          ctaUrl: trackClickUrl,
          unsubscribeUrl,
        }),
      });
      if (!resp.ok) {
        throw new Error(`Provider returned HTTP ${resp.status}`);
      }
      db.prepare(
        `UPDATE notification_delivery_logs
         SET status = 'sent', provider = ?, sent_at = datetime('now')
         WHERE id = ?`
      ).run(`${input.channel}_webhook`, deliveryLogId);
      return { status: 'sent', deliveryLogId, deliveryUid };
    }

    return { status: 'skipped', deliveryLogId, deliveryUid };
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : 'Delivery error';
    db.prepare(
      `UPDATE notification_delivery_logs
       SET status = 'failed', error_message = ?, retry_count = retry_count + 1,
           next_retry_at = datetime('now', '+15 minutes')
       WHERE id = ?`
    ).run(errMsg, deliveryLogId);
    if (input.campaignId) {
      db.prepare(`UPDATE notification_campaign_recipients SET status = 'failed' WHERE campaign_id = ? AND user_id = ?`).run(
        input.campaignId,
        input.userId
      );
    }
    return { status: 'failed', deliveryLogId, deliveryUid, reason: errMsg };
  }
}

// -----------------------------------------------------------------------------
// AUDIENCE SEGMENTATION RESOLVER
// -----------------------------------------------------------------------------
export function resolveAudienceUsers(config: AudienceConfig, requireMarketingConsent = true): Array<{
  id: number;
  email: string;
  full_name: string;
  phone: string;
}> {
  const db = getDb();
  const baseCustomers = db
    .prepare(
      `SELECT u.id, u.email, u.full_name, u.phone, u.created_at
       FROM users u
       LEFT JOIN notification_preferences np ON np.user_id = u.id
       WHERE u.role = 'customer' AND u.status = 'active'
         ${requireMarketingConsent ? 'AND np.marketing_consent = 1 AND np.unsubscribed_all = 0' : ''}`
    )
    .all() as Array<{ id: number; email: string; full_name: string; phone: string; created_at: string }>;

  const excludeSet = new Set((config.excludeUserIds || []).map(Number));
  const onlySet = config.onlyUserIds?.length ? new Set(config.onlyUserIds.map(Number)) : null;

  const orderStatsRows = db
    .prepare(
      `SELECT user_id, COUNT(*) as order_count, MAX(created_at) as last_order_at, COALESCE(SUM(total_amount),0) as spend
       FROM orders
       WHERE user_id IS NOT NULL AND order_status != 'cancelled'
       GROUP BY user_id`
    )
    .all() as Array<{ user_id: number; order_count: number; last_order_at: string; spend: number }>;
  const orderStatsMap = new Map(orderStatsRows.map((r) => [r.user_id, r]));

  const bagAbandonerSet = new Set(
    (
      db
        .prepare(
          `SELECT DISTINCT c.user_id FROM carts c
           JOIN cart_items ci ON ci.cart_id = c.id
           WHERE c.user_id IS NOT NULL`
        )
        .all() as Array<{ user_id: number }>
    ).map((r) => r.user_id)
  );

  const wishlistSet = new Set(
    (
      db
        .prepare(
          `SELECT DISTINCT w.user_id FROM wishlists w
           JOIN wishlist_items wi ON wi.wishlist_id = w.id
           WHERE w.user_id IS NOT NULL`
        )
        .all() as Array<{ user_id: number }>
    ).map((r) => r.user_id)
  );

  const interestRows = db.prepare(`SELECT user_id, category_slugs_json, brand_slugs_json FROM customer_interests`).all() as Array<{
    user_id: number;
    category_slugs_json: string;
    brand_slugs_json: string;
  }>;
  const interestMap = new Map(
    interestRows.map((r) => [
      r.user_id,
      {
        categories: JSON.parse(r.category_slugs_json || '[]') as string[],
        brands: JSON.parse(r.brand_slugs_json || '[]') as string[],
      },
    ])
  );

  // Also infer category/brand affinity from past orders
  const purchasedAffinityRows = db
    .prepare(
      `SELECT DISTINCT o.user_id, c.slug as category_slug, b.slug as brand_slug
       FROM orders o
       JOIN order_items oi ON oi.order_id = o.id
       JOIN products p ON p.id = oi.product_id
       JOIN categories c ON c.id = p.category_id
       JOIN brands b ON b.id = p.brand_id
       WHERE o.user_id IS NOT NULL AND o.order_status != 'cancelled'`
    )
    .all() as Array<{ user_id: number; category_slug: string; brand_slug: string }>;

  for (const pa of purchasedAffinityRows) {
    const entry = interestMap.get(pa.user_id) || { categories: [], brands: [] };
    if (!entry.categories.includes(pa.category_slug)) entry.categories.push(pa.category_slug);
    if (!entry.brands.includes(pa.brand_slug)) entry.brands.push(pa.brand_slug);
    interestMap.set(pa.user_id, entry);
  }

  const segKeys = config.segmentKeys && config.segmentKeys.length > 0 ? config.segmentKeys : ['all_opted_in'];
  const catFilter = config.categorySlugs || [];
  const brandFilter = config.brandSlugs || [];

  const nowMs = Date.now();
  const matchesSegment = (u: { id: number; created_at: string }, key: string): boolean => {
    const st = orderStatsMap.get(u.id);
    const joinedDays = (nowMs - new Date(u.created_at + 'Z').getTime()) / 86400000;
    const lastOrderDays = st?.last_order_at ? (nowMs - new Date(st.last_order_at + 'Z').getTime()) / 86400000 : Infinity;

    switch (key) {
      case 'all_opted_in':
        return true;
      case 'new_customers':
        return joinedDays <= 30;
      case 'active_customers':
        return lastOrderDays <= 30 || bagAbandonerSet.has(u.id);
      case 'returning_customers':
        return (st?.order_count || 0) >= 2;
      case 'inactive_customers':
        return joinedDays > 30 && lastOrderDays > 60;
      case 'bag_abandoners':
        return bagAbandonerSet.has(u.id);
      case 'wishlist_holders':
        return wishlistSet.has(u.id);
      case 'frequent_buyers':
        return (st?.order_count || 0) >= 3 || (st?.spend || 0) >= 15000;
      default:
        if (key.startsWith('interest_')) {
          const catSlug = key.replace('interest_', '').replace(/_/g, '-');
          return (interestMap.get(u.id)?.categories || []).includes(catSlug);
        }
        return true;
    }
  };

  return baseCustomers.filter((u) => {
    if (excludeSet.has(u.id)) return false;
    if (onlySet && !onlySet.has(u.id)) return false;
    const segMatch = segKeys.some((k) => matchesSegment(u, k));
    if (!segMatch) return false;
    const aff = interestMap.get(u.id) || { categories: [], brands: [] };
    if (catFilter.length > 0 && !catFilter.some((c) => aff.categories.includes(c))) return false;
    if (brandFilter.length > 0 && !brandFilter.some((b) => aff.brands.includes(b))) return false;
    return true;
  });
}

// -----------------------------------------------------------------------------
// ABANDONED BAG LIFECYCLE SYNC & REMINDER ENGINE (24h / 72h)
// -----------------------------------------------------------------------------
export function syncAbandonedCartForUser(userId: number, cartId: number) {
  const db = getDb();
  const items = db
    .prepare(
      `SELECT ci.variant_id, ci.quantity, p.id as product_id, p.name, p.slug, b.name as brand_name,
              COALESCE(pv.price_override, p.selling_price) as selling_price, p.base_price,
              ps.label as size_label, pc.name as colour_name,
              (inv.stock_on_hand - inv.reserved_stock) as available_stock,
              (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) as image_url
       FROM cart_items ci
       JOIN product_variants pv ON pv.id = ci.variant_id
       JOIN products p ON p.id = pv.product_id
       JOIN brands b ON b.id = p.brand_id
       JOIN product_sizes ps ON ps.id = pv.size_id
       JOIN product_colours pc ON pc.id = pv.colour_id
       JOIN inventory inv ON inv.variant_id = pv.id
       WHERE ci.cart_id = ? AND p.active = 1`
    )
    .all(cartId) as Array<Record<string, unknown>>;

  if (items.length === 0) {
    db.prepare(`UPDATE abandoned_cart_events SET status = 'cleared', item_hash = '' WHERE user_id = ?`).run(userId);
    return;
  }

  const hash = crypto
    .createHash('sha256')
    .update(items.map((i) => `${i.variant_id}:${i.quantity}`).sort().join('|'))
    .digest('hex')
    .slice(0, 16);

  const existing = db.prepare(`SELECT * FROM abandoned_cart_events WHERE user_id = ?`).get(userId) as
    | { id: number; item_hash: string; status: string }
    | undefined;

  if (!existing) {
    db.prepare(
      `INSERT INTO abandoned_cart_events (user_id, cart_id, items_snapshot_json, item_hash, status, first_added_at, last_activity_at)
       VALUES (?, ?, ?, ?, 'active', datetime('now'), datetime('now'))`
    ).run(userId, cartId, JSON.stringify(items), hash);
    return;
  }

  if (existing.item_hash !== hash || existing.status === 'cleared' || existing.status === 'recovered') {
    db.prepare(
      `UPDATE abandoned_cart_events
       SET cart_id = ?, items_snapshot_json = ?, item_hash = ?, status = 'active',
           last_activity_at = datetime('now'), reminder_24h_sent_at = '', reminder_72h_sent_at = ''
       WHERE user_id = ?`
    ).run(cartId, JSON.stringify(items), hash, userId);
  }
}

export function markCartRecoveredForUser(userId: number, orderId: number) {
  getDb()
    .prepare(
      `UPDATE abandoned_cart_events
       SET status = 'recovered', recovered_order_id = ?, last_activity_at = datetime('now')
       WHERE user_id = ?`
    )
    .run(orderId, userId);
}

export async function runAbandonedBagSweep(opts?: { simulateElapsedHours?: number; ignoreQuietHours?: boolean }) {
  const db = getDb();
  if (isMarketingKillSwitchEnabled()) return { sent24h: 0, sent72h: 0, skipped: 'kill_switch' };

  const rule24 = db.prepare(`SELECT * FROM notification_automation_rules WHERE rule_key = 'abandoned_bag_24h'`).get() as
    | { enabled: number; delay_hours: number }
    | undefined;
  const rule72 = db.prepare(`SELECT * FROM notification_automation_rules WHERE rule_key = 'abandoned_bag_72h'`).get() as
    | { enabled: number; delay_hours: number }
    | undefined;

  const activeEvents = db
    .prepare(`SELECT * FROM abandoned_cart_events WHERE status IN ('active', 'reminded_24h')`)
    .all() as Array<{
    id: number;
    user_id: number;
    cart_id: number;
    item_hash: string;
    status: string;
    last_activity_at: string;
  }>;

  let sent24h = 0;
  let sent72h = 0;
  const nowMs = Date.now();

  for (const ev of activeEvents) {
    // Verify no completed order occurred after bag activity
    const recentOrder = db
      .prepare(
        `SELECT id FROM orders
         WHERE user_id = ? AND order_status != 'cancelled' AND created_at >= ?
         LIMIT 1`
      )
      .get(ev.user_id, ev.last_activity_at) as { id: number } | undefined;

    if (recentOrder) {
      db.prepare(`UPDATE abandoned_cart_events SET status = 'recovered', recovered_order_id = ? WHERE id = ?`).run(
        recentOrder.id,
        ev.id
      );
      continue;
    }

    // Re-verify live bag items & stock > 0
    const liveItems = db
      .prepare(
        `SELECT p.id, p.name, p.slug, b.name as brand_name,
                COALESCE(pv.price_override, p.selling_price) as selling_price, p.base_price,
                ps.label as size_label, pc.name as colour_name, ci.quantity,
                (inv.stock_on_hand - inv.reserved_stock) as available_stock,
                (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1) as image_url
         FROM cart_items ci
         JOIN product_variants pv ON pv.id = ci.variant_id
         JOIN products p ON p.id = pv.product_id
         JOIN brands b ON b.id = p.brand_id
         JOIN product_sizes ps ON ps.id = pv.size_id
         JOIN product_colours pc ON pc.id = pv.colour_id
         JOIN inventory inv ON inv.variant_id = pv.id
         WHERE ci.cart_id = ? AND p.active = 1 AND p.status = 'published' AND (inv.stock_on_hand - inv.reserved_stock) > 0`
      )
      .all(ev.cart_id) as unknown as Array<ProductSnippet>;

    if (liveItems.length === 0) {
      db.prepare(`UPDATE abandoned_cart_events SET status = 'cleared' WHERE id = ?`).run(ev.id);
      continue;
    }

    const lastActMs = new Date(ev.last_activity_at.endsWith('Z') ? ev.last_activity_at : `${ev.last_activity_at}Z`).getTime();
    const elapsedHours = opts?.simulateElapsedHours ?? (nowMs - lastActMs) / 3600000;
    const delay24 = rule24?.delay_hours ?? 24;
    const delay72 = rule72?.delay_hours ?? 72;

    const first = liveItems[0];
    const itemsCopy = liveItems
      .slice(0, 2)
      .map((it) => `${it.name} (${it.size_label}, ${it.colour_name})`)
      .join(' and ');

    if (ev.status === 'active' && rule24?.enabled === 1 && elapsedHours >= delay24) {
      const channels: NotificationChannel[] = ['in_app', 'email', 'web_push'];
      let deliveredAny = false;
      for (const ch of channels) {
        const res = await dispatchChannelNotification({
          userId: ev.user_id,
          channel: ch,
          category: 'Shopping Bag',
          title: 'Your FEXO Bag Is Waiting',
          subject: 'Your FEXO Shopping Bag Is Ready',
          message: `Complete your selection: ${itemsCopy}. Verified in stock and ready for dispatch.`,
          imageUrl: first.image_url || '',
          ctaLabel: 'View Bag',
          ctaHref: '/bag',
          products: liveItems,
          ruleKey: 'abandoned_bag_24h',
          idempotencyKey: `bag24:${ev.user_id}:${ev.id}:${ev.item_hash}:${ch}`,
          ignoreQuietHours: opts?.ignoreQuietHours,
        });
        if (res.status === 'delivered' || res.status === 'sent') deliveredAny = true;
      }
      if (deliveredAny) {
        db.prepare(
          `UPDATE abandoned_cart_events SET status = 'reminded_24h', reminder_24h_sent_at = datetime('now') WHERE id = ?`
        ).run(ev.id);
        sent24h++;
      }
    } else if (ev.status === 'reminded_24h' && rule72?.enabled === 1 && elapsedHours >= delay72) {
      const channels: NotificationChannel[] = ['in_app', 'email', 'web_push'];
      let deliveredAny = false;
      for (const ch of channels) {
        const res = await dispatchChannelNotification({
          userId: ev.user_id,
          channel: ch,
          category: 'Shopping Bag',
          title: 'Still Thinking Over Your FEXO Bag?',
          subject: 'Your Selected FEXO Pieces Are Waiting',
          message: `${itemsCopy} remain saved in your bag. Review sizing or complete checkout anytime.`,
          imageUrl: first.image_url || '',
          ctaLabel: 'View Bag',
          ctaHref: '/bag',
          products: liveItems,
          ruleKey: 'abandoned_bag_72h',
          idempotencyKey: `bag72:${ev.user_id}:${ev.id}:${ev.item_hash}:${ch}`,
          ignoreQuietHours: opts?.ignoreQuietHours,
        });
        if (res.status === 'delivered' || res.status === 'sent') deliveredAny = true;
      }
      if (deliveredAny) {
        db.prepare(
          `UPDATE abandoned_cart_events SET status = 'reminded_72h', reminder_72h_sent_at = datetime('now') WHERE id = ?`
        ).run(ev.id);
        sent72h++;
      }
    }
  }

  db.prepare(`UPDATE notification_automation_rules SET last_run_at = datetime('now') WHERE rule_key IN ('abandoned_bag_24h','abandoned_bag_72h')`).run();
  return { sent24h, sent72h };
}

// -----------------------------------------------------------------------------
// WEEKLY PERSONALIZED CUSTOMER DIGEST (STRICT 5-TIER PRIORITY & 7-DAY CAP)
// -----------------------------------------------------------------------------
function queryProductsWithStock(whereSql: string, params: Array<string | number>, limit = 4): ProductSnippet[] {
  return getDb()
    .prepare(
      `SELECT p.id, p.name, p.slug, b.name as brand_name, p.selling_price, p.base_price,
              COALESCE((SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1), '') as image_url
       FROM products p
       JOIN brands b ON b.id = p.brand_id
       JOIN categories c ON c.id = p.category_id
       WHERE p.active = 1 AND p.status = 'published'
         AND EXISTS (
           SELECT 1 FROM product_variants pv
           JOIN inventory inv ON inv.variant_id = pv.id
           WHERE pv.product_id = p.id AND pv.active = 1 AND (inv.stock_on_hand - inv.reserved_stock) > 0
         )
         AND (${whereSql})
       ORDER BY p.is_new_arrival DESC, p.is_trending DESC, p.id DESC
       LIMIT ?`
    )
    .all(...params, limit) as unknown as ProductSnippet[];
}

export async function runWeeklyDigestSweep(opts?: { ignoreQuietHours?: boolean; ignoreWeeklyCap?: boolean; forceWeekKey?: string }) {
  const db = getDb();
  if (isMarketingKillSwitchEnabled()) return { processed: 0, sent: 0, skipped: 'kill_switch' };

  const rule = db.prepare(`SELECT * FROM notification_automation_rules WHERE rule_key = 'weekly_digest'`).get() as
    | { enabled: number; frequency_hours: number; max_weekly_per_user: number; config_json: string }
    | undefined;
  if (!rule || rule.enabled !== 1) return { processed: 0, sent: 0, skipped: 'rule_disabled' };

  const yearWeek = opts?.forceWeekKey || getIsoYearWeek();
  const eligibleUsers = db
    .prepare(
      `SELECT u.id, u.full_name, u.email
       FROM users u
       JOIN notification_preferences np ON np.user_id = u.id
       WHERE u.role = 'customer' AND u.status = 'active'
         AND np.marketing_consent = 1 AND np.unsubscribed_all = 0 AND np.type_weekly_updates = 1`
    )
    .all() as Array<{ id: number; full_name: string; email: string }>;

  let sentCount = 0;

  for (const user of eligibleUsers) {
    // Enforce 7-day (168h) cadence unless forceWeekKey explicitly overrides for admin testing
    if (!opts?.forceWeekKey) {
      const lastWeekly = db
        .prepare(
          `SELECT created_at FROM notification_delivery_logs
           WHERE user_id = ? AND rule_key = 'weekly_digest' AND status IN ('sent','delivered','queued')
           ORDER BY created_at DESC LIMIT 1`
        )
        .get(user.id) as { created_at: string } | undefined;
      if (lastWeekly) {
        const lastMs = new Date(lastWeekly.created_at.endsWith('Z') ? lastWeekly.created_at : `${lastWeekly.created_at}Z`).getTime();
        if (Date.now() - lastMs < 6.5 * 86400000) continue;
      }
    }

    // Gather customer's interests & past purchase categories
    const interestRow = db
      .prepare(`SELECT category_slugs_json, brand_slugs_json FROM customer_interests WHERE user_id = ?`)
      .get(user.id) as { category_slugs_json: string; brand_slugs_json: string } | undefined;
    const catSlugs = new Set<string>(interestRow ? JSON.parse(interestRow.category_slugs_json || '[]') : []);
    const purchasedCats = db
      .prepare(
        `SELECT DISTINCT c.slug FROM orders o
         JOIN order_items oi ON oi.order_id = o.id
         JOIN products p ON p.id = oi.product_id
         JOIN categories c ON c.id = p.category_id
         WHERE o.user_id = ? AND o.order_status != 'cancelled'`
      )
      .all(user.id) as Array<{ slug: string }>;
    purchasedCats.forEach((c) => catSlugs.add(c.slug));

    // 1. Relevant New Arrivals (only real in-stock new arrivals)
    const slugList = Array.from(catSlugs);
    let newArrivals: ProductSnippet[] = [];
    if (slugList.length > 0) {
      const ph = slugList.map(() => '?').join(',');
      newArrivals = queryProductsWithStock(`p.is_new_arrival = 1 AND c.slug IN (${ph})`, slugList, 3);
    }
    if (newArrivals.length === 0) {
      newArrivals = queryProductsWithStock(`p.is_new_arrival = 1`, [], 3);
    }

    // 2. Shopping Bag Items (real cart items with stock > 0)
    const bagItems = db
      .prepare(
        `SELECT p.id, p.name, p.slug, b.name as brand_name,
                COALESCE(pv.price_override, p.selling_price) as selling_price, p.base_price,
                ps.label as size_label, pc.name as colour_name, ci.quantity,
                COALESCE((SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1), '') as image_url
         FROM carts ca
         JOIN cart_items ci ON ci.cart_id = ca.id
         JOIN product_variants pv ON pv.id = ci.variant_id
         JOIN products p ON p.id = pv.product_id
         JOIN brands b ON b.id = p.brand_id
         JOIN product_sizes ps ON ps.id = pv.size_id
         JOIN product_colours pc ON pc.id = pv.colour_id
         JOIN inventory inv ON inv.variant_id = pv.id
         WHERE ca.user_id = ? AND p.active = 1 AND (inv.stock_on_hand - inv.reserved_stock) > 0
         LIMIT 3`
      )
      .all(user.id) as unknown as ProductSnippet[];

    // 3. Wishlist Items (real wishlist items with stock > 0)
    const wishlistItems = db
      .prepare(
        `SELECT p.id, p.name, p.slug, b.name as brand_name, p.selling_price, p.base_price,
                COALESCE((SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1), '') as image_url
         FROM wishlists w
         JOIN wishlist_items wi ON wi.wishlist_id = w.id
         JOIN products p ON p.id = wi.product_id
         JOIN brands b ON b.id = p.brand_id
         WHERE w.user_id = ? AND p.active = 1
           AND EXISTS (
             SELECT 1 FROM product_variants pv JOIN inventory inv ON inv.variant_id = pv.id
             WHERE pv.product_id = p.id AND (inv.stock_on_hand - inv.reserved_stock) > 0
           )
         LIMIT 3`
      )
      .all(user.id) as unknown as ProductSnippet[];

    // 4. Personalized Collection Items
    const collectionPicks = queryProductsWithStock(`p.collection_id IS NOT NULL`, [], 3);

    // 5. General Trending FEXO Picks
    const generalPicks = queryProductsWithStock(`p.is_trending = 1 OR p.is_featured = 1`, [], 3);

    // Build ONE unified weekly message following exact Priority Order 1 -> 2 -> 3 -> 4 -> 5
    const sections: string[] = [];
    const combinedProducts: ProductSnippet[] = [];
    let primaryCategory: NotificationCategory = 'New Arrivals';
    let title = 'Your Weekly FEXO Wardrobe Edit';
    let subject = 'This Week at FEXO — Curated Men’s Style Edit';
    let ctaLabel = 'Explore FEXO Edit';
    let ctaHref = '/shop/new-arrivals';

    if (newArrivals.length > 0) {
      primaryCategory = 'New Arrivals';
      title = `New This Week: ${newArrivals[0].name}`;
      subject = `New Arrivals at FEXO — ${newArrivals.length} Curated Men’s Pieces`;
      sections.push(`Discover fresh FEXO arrivals tailored to your style, starting with ${newArrivals[0].name}.`);
      combinedProducts.push(...newArrivals.slice(0, 2));
    }

    if (bagItems.length > 0) {
      if (newArrivals.length === 0) {
        primaryCategory = 'Shopping Bag';
        title = 'Your FEXO Bag Is Ready';
        subject = 'Your Selected FEXO Pieces Are Still Waiting';
        ctaLabel = 'View Bag';
        ctaHref = '/bag';
      }
      sections.push(`Your shopping bag currently holds ${bagItems.length} in-stock piece${bagItems.length > 1 ? 's' : ''} (${bagItems[0].name}).`);
      for (const bi of bagItems.slice(0, 2)) {
        if (!combinedProducts.some((p) => p.id === bi.id)) combinedProducts.push(bi);
      }
    }

    if (wishlistItems.length > 0) {
      if (newArrivals.length === 0 && bagItems.length === 0) {
        primaryCategory = 'Wishlist';
        title = 'From Your FEXO Wishlist';
        subject = 'Your Saved FEXO Wishlist Edit';
        ctaLabel = 'View Wishlist';
        ctaHref = '/wishlist';
      }
      sections.push(`Saved in your wishlist: ${wishlistItems[0].name} remains available.`);
      for (const wi of wishlistItems.slice(0, 2)) {
        if (!combinedProducts.some((p) => p.id === wi.id)) combinedProducts.push(wi);
      }
    }

    if (combinedProducts.length === 0 && collectionPicks.length > 0) {
      primaryCategory = 'Offers';
      title = 'Personalized FEXO Collections';
      subject = 'Curated Men’s Collections From FEXO';
      ctaLabel = 'Explore Collections';
      ctaHref = '/shop/collections';
      sections.push('Explore tailored Office, Casual, and Heritage collections refined for the season.');
      combinedProducts.push(...collectionPicks.slice(0, 3));
    }

    if (combinedProducts.length === 0 && generalPicks.length > 0) {
      primaryCategory = 'FEXO Announcements';
      title = 'FEXO Weekly Style Briefing';
      subject = 'FEXO – Redefining Modern Men’s Style';
      ctaLabel = 'Shop FEXO';
      ctaHref = '/shop';
      sections.push('Explore contemporary tailoring, calfskin footwear, and signature grooming essentials.');
      combinedProducts.push(...generalPicks.slice(0, 3));
    }

    if (combinedProducts.length === 0) continue;

    const firstImg = combinedProducts[0]?.image_url || '/src/assets/images/hero_menswear_formal_1796562232143.jpg';
    const message = sections.join(' ');
    const channels: NotificationChannel[] = ['in_app', 'email', 'web_push'];

    let anySent = false;
    for (const ch of channels) {
      const res = await dispatchChannelNotification({
        userId: user.id,
        channel: ch,
        category: primaryCategory,
        title,
        subject,
        message,
        bodyHtml: `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#3f3f46;">Hi ${escapeHtml(user.full_name.split(' ')[0] || 'there')},</p><p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#3f3f46;">${escapeHtml(message)}</p>`,
        imageUrl: firstImg,
        ctaLabel,
        ctaHref,
        products: combinedProducts,
        ruleKey: 'weekly_digest',
        idempotencyKey: `weekly:${user.id}:${yearWeek}:${ch}`,
        ignoreQuietHours: opts?.ignoreQuietHours,
        ignoreWeeklyCap: opts?.ignoreWeeklyCap,
        isWeeklyDigest: true,
      });
      if (res.status === 'delivered' || res.status === 'sent') anySent = true;
    }
    if (anySent) sentCount++;
  }

  db.prepare(`UPDATE notification_automation_rules SET last_run_at = datetime('now') WHERE rule_key = 'weekly_digest'`).run();
  return { processed: eligibleUsers.length, sent: sentCount };
}

// -----------------------------------------------------------------------------
// PRODUCT EVENTS (NEW ARRIVAL GROUPING, BACK-IN-STOCK, PRICE DROP)
// -----------------------------------------------------------------------------
export function recordProductNotificationEvent(
  eventType: 'new_arrival' | 'back_in_stock' | 'price_drop',
  productId: number,
  payload: Record<string, unknown> = {}
) {
  try {
    getDb()
      .prepare(`INSERT INTO notification_events (event_type, entity_type, entity_id, payload_json, processed) VALUES (?, 'product', ?, ?, 0)`)
      .run(eventType, productId, JSON.stringify(payload));
  } catch (err) {
    console.warn('recordProductNotificationEvent warning:', err);
  }
}

export async function runProductEventsSweep(opts?: { ignoreQuietHours?: boolean }) {
  const db = getDb();
  if (isMarketingKillSwitchEnabled()) return { processedEvents: 0, notificationsSent: 0, skipped: 'kill_switch' };

  const pending = db
    .prepare(`SELECT * FROM notification_events WHERE processed = 0 ORDER BY created_at ASC LIMIT 50`)
    .all() as Array<{ id: number; event_type: string; entity_id: number; payload_json: string }>;

  if (pending.length === 0) return { processedEvents: 0, notificationsSent: 0 };

  let notificationsSent = 0;

  // 1. Group NEW ARRIVAL events by category so customers aren't spammed per product
  const newArrivalEvents = pending.filter((e) => e.event_type === 'new_arrival');
  const arrivalRule = db
    .prepare(`SELECT enabled FROM notification_automation_rules WHERE rule_key = 'new_arrival_grouping'`)
    .get() as { enabled: number } | undefined;

  if (newArrivalEvents.length > 0 && arrivalRule?.enabled === 1) {
    const productIds = Array.from(new Set(newArrivalEvents.map((e) => e.entity_id)));
    const ph = productIds.map(() => '?').join(',');
    const products = db
      .prepare(
        `SELECT p.id, p.name, p.slug, b.name as brand_name, b.slug as brand_slug,
                c.slug as category_slug, c.name as category_name,
                p.selling_price, p.base_price,
                COALESCE((SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order ASC LIMIT 1), '') as image_url
         FROM products p
         JOIN brands b ON b.id = p.brand_id
         JOIN categories c ON c.id = p.category_id
         WHERE p.id IN (${ph}) AND p.active = 1 AND p.status = 'published'
           AND EXISTS (
             SELECT 1 FROM product_variants pv JOIN inventory inv ON inv.variant_id = pv.id
             WHERE pv.product_id = p.id AND (inv.stock_on_hand - inv.reserved_stock) > 0
           )`
      )
      .all(...productIds) as unknown as Array<ProductSnippet & { category_slug: string; category_name: string; brand_slug: string }>;

    if (products.length > 0) {
      const catSlugs = Array.from(new Set(products.map((p) => p.category_slug)));
      const brandSlugs = Array.from(new Set(products.map((p) => p.brand_slug)));
      const catUsers = resolveAudienceUsers({ categorySlugs: catSlugs }, true);
      const brandUsers = resolveAudienceUsers({ brandSlugs }, true);
      const seenUserIds = new Set<number>();
      const matchedUsers = [...catUsers, ...brandUsers].filter((u) => {
        if (seenUserIds.has(u.id)) return false;
        seenUserIds.add(u.id);
        return true;
      });
      const batchId = newArrivalEvents.map((e) => e.id).join('-');
      const title =
        products.length === 1
          ? `New Arrival: ${products[0].name}`
          : `${products.length} New FEXO Arrivals Just Dropped`;
      const message =
        products.length === 1
          ? `${products[0].brand_name} introduces ${products[0].name}. Available now in limited seasonal sizes.`
          : `Fresh additions across ${Array.from(new Set(products.map((p) => p.category_name))).join(', ')}: ${products
              .slice(0, 2)
              .map((p) => p.name)
              .join(', ')}.`;

      for (const u of matchedUsers) {
        for (const ch of ['in_app', 'email', 'web_push'] as NotificationChannel[]) {
          const r = await dispatchChannelNotification({
            userId: u.id,
            channel: ch,
            category: 'New Arrivals',
            title,
            subject: title,
            message,
            imageUrl: products[0].image_url,
            ctaLabel: 'Shop New Arrivals',
            ctaHref: products.length === 1 ? `/product/${products[0].slug}` : '/shop/new-arrivals',
            products,
            ruleKey: 'new_arrival_grouping',
            idempotencyKey: `new_arrival_batch:${batchId}:${u.id}:${ch}`,
            ignoreQuietHours: opts?.ignoreQuietHours,
          });
          if (r.status === 'delivered' || r.status === 'sent') notificationsSent++;
        }
      }
    }
  }

  // 2. Process BACK_IN_STOCK & PRICE_DROP events for interested/wishlist/bag holders
  const bisRule = db.prepare(`SELECT enabled FROM notification_automation_rules WHERE rule_key = 'back_in_stock'`).get() as
    | { enabled: number }
    | undefined;
  const pdRule = db.prepare(`SELECT enabled FROM notification_automation_rules WHERE rule_key = 'price_drop'`).get() as
    | { enabled: number }
    | undefined;

  for (const ev of pending) {
    if (ev.event_type === 'back_in_stock' && bisRule?.enabled === 1) {
      const prod = queryProductsWithStock(`p.id = ?`, [ev.entity_id], 1)[0];
      if (prod) {
        const interestedUsers = db
          .prepare(
            `SELECT DISTINCT w.user_id as id FROM wishlists w
             JOIN wishlist_items wi ON wi.wishlist_id = w.id
             WHERE wi.product_id = ? AND w.user_id IS NOT NULL`
          )
          .all(ev.entity_id) as Array<{ id: number }>;

        for (const u of interestedUsers) {
          for (const ch of ['in_app', 'email', 'web_push'] as NotificationChannel[]) {
            const r = await dispatchChannelNotification({
              userId: u.id,
              channel: ch,
              category: 'Wishlist',
              title: `Back In Stock: ${prod.name}`,
              subject: `${prod.name} Is Back In Stock at FEXO`,
              message: `Your saved piece ${prod.name} has been restocked in FEXO inventory.`,
              imageUrl: prod.image_url,
              ctaLabel: 'Shop Now',
              ctaHref: `/product/${prod.slug}`,
              products: [prod],
              ruleKey: 'back_in_stock',
              notificationEventId: ev.id,
              idempotencyKey: `bis:${ev.id}:${u.id}:${ch}`,
              ignoreQuietHours: opts?.ignoreQuietHours,
            });
            if (r.status === 'delivered' || r.status === 'sent') notificationsSent++;
          }
        }
      }
    }

    if (ev.event_type === 'price_drop' && pdRule?.enabled === 1) {
      const prod = queryProductsWithStock(`p.id = ?`, [ev.entity_id], 1)[0];
      if (prod) {
        const targets = db
          .prepare(
            `SELECT DISTINCT w.user_id as id FROM wishlists w
             JOIN wishlist_items wi ON wi.wishlist_id = w.id WHERE wi.product_id = ? AND w.user_id IS NOT NULL
             UNION
             SELECT DISTINCT c.user_id as id FROM carts c
             JOIN cart_items ci ON ci.cart_id = c.id
             JOIN product_variants pv ON pv.id = ci.variant_id
             WHERE pv.product_id = ? AND c.user_id IS NOT NULL`
          )
          .all(ev.entity_id, ev.entity_id) as Array<{ id: number }>;

        for (const u of targets) {
          for (const ch of ['in_app', 'email', 'web_push'] as NotificationChannel[]) {
            const r = await dispatchChannelNotification({
              userId: u.id,
              channel: ch,
              category: 'Offers',
              title: `Price Update: ${prod.name}`,
              subject: `New Price On ${prod.name} at FEXO`,
              message: `${prod.name} is now available at ₹${prod.selling_price.toLocaleString('en-IN')}.`,
              imageUrl: prod.image_url,
              ctaLabel: 'View Updated Price',
              ctaHref: `/product/${prod.slug}`,
              products: [prod],
              ruleKey: 'price_drop',
              notificationEventId: ev.id,
              idempotencyKey: `price_drop:${ev.id}:${u.id}:${ch}`,
              ignoreQuietHours: opts?.ignoreQuietHours,
            });
            if (r.status === 'delivered' || r.status === 'sent') notificationsSent++;
          }
        }
      }
    }

    db.prepare(`UPDATE notification_events SET processed = 1 WHERE id = ?`).run(ev.id);
  }

  db.prepare(`UPDATE notification_automation_rules SET last_run_at = datetime('now') WHERE rule_key IN ('new_arrival_grouping','back_in_stock','price_drop')`).run();
  return { processedEvents: pending.length, notificationsSent };
}

// -----------------------------------------------------------------------------
// CAMPAIGN EXECUTION ENGINE
// -----------------------------------------------------------------------------
export async function executeCampaignSend(campaignId: number, opts?: { ignoreQuietHours?: boolean }) {
  const db = getDb();
  const campaign = db.prepare(`SELECT * FROM notification_campaigns WHERE id = ?`).get(campaignId) as
    | {
        id: number;
        name: string;
        campaign_type: string;
        title: string;
        message: string;
        subject: string;
        image_url: string;
        cta_label: string;
        cta_href: string;
        channels_json: string;
        audience_config_json: string;
        status: string;
      }
    | undefined;

  if (!campaign) throw new Error('Campaign not found.');
  if (isMarketingKillSwitchEnabled()) throw new Error('Global Marketing Automation Kill Switch is enabled.');
  if (campaign.status === 'paused' || campaign.status === 'cancelled') {
    throw new Error(`Cannot send a ${campaign.status} campaign.`);
  }

  db.prepare(`UPDATE notification_campaigns SET status = 'publishing', updated_at = datetime('now') WHERE id = ?`).run(campaignId);

  const channels = (JSON.parse(campaign.channels_json || '["email","in_app"]') as NotificationChannel[]) || ['email', 'in_app'];
  const audienceCfg = (JSON.parse(campaign.audience_config_json || '{}') as AudienceConfig) || {};
  const recipients = resolveAudienceUsers(audienceCfg, true);
  const categoryMap: Record<string, NotificationCategory> = {
    new_arrivals: 'New Arrivals',
    bag_reminder: 'Shopping Bag',
    wishlist: 'Wishlist',
    promotional: 'Offers',
    announcement: 'FEXO Announcements',
  };
  const category: NotificationCategory = categoryMap[campaign.campaign_type] || 'Offers';
  const featuredProducts = queryProductsWithStock(`1=1`, [], 3);

  let sent = 0;
  let suppressed = 0;
  let failed = 0;

  for (const u of recipients) {
    for (const ch of channels) {
      const res = await dispatchChannelNotification({
        userId: u.id,
        channel: ch,
        category,
        title: campaign.title,
        subject: campaign.subject || campaign.title,
        message: campaign.message,
        imageUrl: campaign.image_url,
        ctaLabel: campaign.cta_label || 'Shop Now',
        ctaHref: campaign.cta_href || '/shop',
        products: featuredProducts,
        campaignId: campaign.id,
        idempotencyKey: `campaign:${campaign.id}:${u.id}:${ch}`,
        ignoreQuietHours: opts?.ignoreQuietHours ?? true,
        ignoreWeeklyCap: true,
      });
      if (res.status === 'delivered' || res.status === 'sent') sent++;
      else if (res.status === 'suppressed') suppressed++;
      else if (res.status === 'failed') failed++;
    }
  }

  db.prepare(`UPDATE notification_campaigns SET status = 'sent', sent_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(
    campaignId
  );
  return { recipientsCount: recipients.length, sent, suppressed, failed };
}

// -----------------------------------------------------------------------------
// SCHEDULED CAMPAIGNS, RETRIES, BIRTHDAY & MASTER SCHEDULER LOOP
// -----------------------------------------------------------------------------
export async function runRetryAndScheduledCampaignsSweep() {
  const db = getDb();
  if (isMarketingKillSwitchEnabled()) return { scheduledSent: 0, retried: 0 };

  let scheduledSent = 0;
  const dueCampaigns = db
    .prepare(
      `SELECT id FROM notification_campaigns
       WHERE status = 'scheduled' AND TRIM(scheduled_at) != '' AND datetime(scheduled_at) <= datetime('now')`
    )
    .all() as Array<{ id: number }>;

  for (const c of dueCampaigns) {
    try {
      await executeCampaignSend(c.id);
      scheduledSent++;
    } catch (err) {
      console.warn(`Scheduled campaign #${c.id} failed:`, err);
    }
  }

  // Birthday rule check
  const bdayRule = db.prepare(`SELECT enabled FROM notification_automation_rules WHERE rule_key = 'birthday_offer'`).get() as
    | { enabled: number }
    | undefined;
  if (bdayRule?.enabled === 1) {
    const mmdd = new Date().toISOString().slice(5, 10);
    const year = new Date().getUTCFullYear();
    const bdayUsers = db
      .prepare(
        `SELECT u.id, u.full_name FROM users u
         LEFT JOIN customer_profiles cp ON cp.user_id = u.id
         JOIN notification_preferences np ON np.user_id = u.id
         WHERE u.role = 'customer' AND u.status = 'active'
           AND (substr(COALESCE(np.birthday, ''), 6, 5) = ? OR substr(COALESCE(cp.dob, ''), 6, 5) = ?)`
      )
      .all(mmdd, mmdd) as Array<{ id: number; full_name: string }>;

    for (const bu of bdayUsers) {
      for (const ch of ['in_app', 'email'] as NotificationChannel[]) {
        await dispatchChannelNotification({
          userId: bu.id,
          channel: ch,
          category: 'Offers',
          title: 'Happy Birthday From FEXO',
          subject: 'A Birthday Wardrobe Privilege From FEXO',
          message: `Happy Birthday, ${bu.full_name.split(' ')[0]}! Celebrate with contemporary essentials across FEXO.`,
          ctaLabel: 'Explore FEXO',
          ctaHref: '/shop',
          ruleKey: 'birthday_offer',
          idempotencyKey: `bday:${bu.id}:${year}:${ch}`,
        });
      }
    }
  }

  return { scheduledSent, retried: 0 };
}

export function attributeOrderToEngagement(userId: number, orderId: number, totalAmount: number) {
  const db = getDb();
  const recentClick = db
    .prepare(
      `SELECT id, campaign_id FROM notification_campaign_recipients
       WHERE user_id = ? AND TRIM(clicked_at) != '' AND datetime(clicked_at) >= datetime('now', '-7 days')
         AND converted_order_id IS NULL
       ORDER BY clicked_at DESC LIMIT 1`
    )
    .get(userId) as { id: number; campaign_id: number } | undefined;

  if (recentClick) {
    db.prepare(
      `UPDATE notification_campaign_recipients
       SET converted_order_id = ?, attributed_revenue = ?
       WHERE id = ?`
    ).run(orderId, totalAmount, recentClick.id);
  }
}

export async function runAutomationCycle(opts?: { simulateElapsedHours?: number; ignoreQuietHours?: boolean; forceWeekKey?: string }) {
  const abandoned = await runAbandonedBagSweep({
    simulateElapsedHours: opts?.simulateElapsedHours,
    ignoreQuietHours: opts?.ignoreQuietHours,
  });
  const weekly = await runWeeklyDigestSweep({
    ignoreQuietHours: opts?.ignoreQuietHours,
    forceWeekKey: opts?.forceWeekKey,
  });
  const productEvents = await runProductEventsSweep({
    ignoreQuietHours: opts?.ignoreQuietHours,
  });
  const scheduled = await runRetryAndScheduledCampaignsSweep();

  return {
    abandoned,
    weekly,
    productEvents,
    scheduled,
    killSwitchActive: isMarketingKillSwitchEnabled(),
    ranAt: new Date().toISOString(),
  };
}

let schedulerStarted = false;
export function startAutomationScheduler() {
  if (schedulerStarted) return;
  schedulerStarted = true;
  ensureVapidConfigured();

  // Initial delayed sweep 15s after server boot, then every 60s
  setTimeout(() => {
    runAutomationCycle().catch((err) => console.warn('Scheduler initial cycle warning:', err));
  }, 15000);

  setInterval(() => {
    runAutomationCycle().catch((err) => console.warn('Scheduler interval cycle warning:', err));
  }, 60000);
}
