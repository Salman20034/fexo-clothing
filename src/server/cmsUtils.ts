import fs from 'node:fs';
import path from 'node:path';
import { getDb } from './db.ts';
import type { TokenPayload } from './auth.ts';

export const UPLOADS_DIR = process.env.VERCEL
  ? path.join('/tmp', 'fexo', 'uploads')
  : path.resolve(process.cwd(), 'public', 'uploads');

export function ensureUploadsDir() {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

export function sanitizeUploadFilename(name: string): string {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '_');
  const cleaned = base.replace(/^\.+/, '') || `asset_${Date.now()}`;
  return `${Date.now()}_${cleaned}`;
}

export function resolveUploadPath(filename: string): string {
  ensureUploadsDir();
  const resolved = path.resolve(UPLOADS_DIR, path.basename(filename));
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid upload path.');
  }
  return resolved;
}

/**
 * Strips executable/dangerous HTML tags, inline event handlers, and javascript:/data: URLs
 * for Custom HTML blocks, rich CMS pages, and email templates.
 */
export function sanitizeHtml(input: string): string {
  if (!input) return '';
  let out = String(input);
  // Remove dangerous block tags and their inner content
  out = out.replace(/<(script|iframe|object|embed|applet|meta|link|base|form|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  out = out.replace(/<(script|iframe|object|embed|applet|meta|link|base|form|input|textarea|button|style)\b[^>]*\/?>/gi, '');
  // Remove inline event handlers (onmouseover=, onclick=, onerror=, etc.)
  out = out.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  // Neutralize javascript:, vbscript:, and data: URIs inside href/src/action
  out = out.replace(/(href|src|xlink:href|action)\s*=\s*(["'])\s*(?:javascript|vbscript|data:text\/html)[^"']*\2/gi, '$1=$2#$2');
  return out.trim();
}

export function sanitizeUrl(url: string, fallback = '/'): string {
  const raw = String(url || '').trim();
  if (!raw) return fallback;
  const lower = raw.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('vbscript:') || lower.startsWith('data:text/html')) {
    return fallback;
  }
  return raw;
}

export function logActivity(
  actor: TokenPayload | undefined,
  action: string,
  module: string,
  summary: string,
  entityType = '',
  entityId = '',
  metadata: Record<string, unknown> = {}
) {
  try {
    getDb()
      .prepare(
        `INSERT INTO activity_logs (actor_email, actor_role, action, module, entity_type, entity_id, summary, metadata_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        actor?.email || 'admin@fexo.com',
        actor?.roleName || 'Super Admin',
        action,
        module,
        entityType,
        String(entityId),
        summary,
        JSON.stringify(metadata)
      );
  } catch {
    // Non-blocking audit log fallback
  }
}

export function findMediaUsages(url: string): string[] {
  if (!url) return [];
  const db = getDb();
  const usages: string[] = [];

  const prodCount = (
    db.prepare(`SELECT COUNT(*) as cnt FROM product_images WHERE url = ?`).get(url) as { cnt: number }
  ).cnt;
  if (prodCount > 0) usages.push(`${prodCount} product image(s)`);

  const catCount = (
    db.prepare(`SELECT COUNT(*) as cnt FROM categories WHERE image_url = ? AND active = 1`).get(url) as { cnt: number }
  ).cnt;
  if (catCount > 0) usages.push(`${catCount} category banner(s)`);

  const brandCount = (
    db.prepare(`SELECT COUNT(*) as cnt FROM brands WHERE (logo_url = ? OR banner_url = ?) AND active = 1`).get(url, url) as { cnt: number }
  ).cnt;
  if (brandCount > 0) usages.push(`${brandCount} brand asset(s)`);

  const collCount = (
    db.prepare(`SELECT COUNT(*) as cnt FROM collections WHERE banner_image = ? AND active = 1`).get(url) as { cnt: number }
  ).cnt;
  if (collCount > 0) usages.push(`${collCount} collection banner(s)`);

  const bannerCount = (
    db.prepare(`SELECT COUNT(*) as cnt FROM banners WHERE (image_url = ? OR mobile_image_url = ?) AND active = 1`).get(url, url) as { cnt: number }
  ).cnt;
  if (bannerCount > 0) usages.push(`${bannerCount} promotional banner(s)`);

  const pageCount = (
    db.prepare(`SELECT COUNT(*) as cnt FROM website_pages WHERE (hero_image = ? OR og_image = ?) AND status = 'published'`).get(url, url) as { cnt: number }
  ).cnt;
  if (pageCount > 0) usages.push(`${pageCount} published page(s)`);

  const themeMatch = (
    db.prepare(`SELECT COUNT(*) as cnt FROM theme_settings WHERE state = 'published' AND (logo_url = ? OR logo_dark_url = ? OR favicon_url = ?)`).get(url, url, url) as { cnt: number }
  ).cnt;
  if (themeMatch > 0) usages.push('Published theme branding');

  const hpMatch = (
    db.prepare(`SELECT COUNT(*) as cnt FROM homepage_sections WHERE status = 'published' AND config_json LIKE ?`).get(`%${url}%`) as { cnt: number }
  ).cnt;
  if (hpMatch > 0) usages.push(`${hpMatch} published homepage section(s)`);

  const navMatch = (
    db.prepare(`SELECT COUNT(*) as cnt FROM navigation_items WHERE promo_image = ? AND enabled = 1`).get(url) as { cnt: number }
  ).cnt;
  if (navMatch > 0) usages.push(`${navMatch} navigation promo card(s)`);

  return usages;
}
