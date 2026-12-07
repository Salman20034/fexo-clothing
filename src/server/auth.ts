import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getDb } from './db.ts';

const IN_MEMORY_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : IN_MEMORY_SESSION_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export interface TokenPayload {
  userId: number;
  email: string;
  role: 'customer' | 'admin';
  roleId?: number;
  roleName?: string;
  exp: number;
}

export function signToken(payload: Omit<TokenPayload, 'exp'>, ttlHours = 72): string {
  const fullPayload: TokenPayload = {
    ...payload,
    exp: Date.now() + ttlHours * 3600 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const [encoded, sig] = token.split('.');
    if (!encoded || !sig) return null;
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(encoded)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!decoded.exp || decoded.exp < Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

export interface AuthRequest extends Request {
  user?: TokenPayload;
}

export function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

export function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction) {
  const token = extractToken(req);
  if (token) {
    const payload = verifyToken(token);
    if (payload) {
      req.user = payload;
    }
  }
  next();
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    return;
  }
  req.user = payload;
  next();
}

export function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload || payload.role !== 'admin') {
    res.status(403).json({ error: 'Admin privileges required.' });
    return;
  }
  req.user = payload;
  next();
}

export type PermissionAction = 'view' | 'create' | 'edit' | 'delete' | 'publish';

export function hasAdminPermission(
  payload: TokenPayload,
  moduleKey: string,
  action: PermissionAction = 'view'
): boolean {
  if (payload.role !== 'admin') return false;
  // Passcode-claimed or Super Admin (roleId === 1 or undefined) has full permissions
  if (!payload.roleId || payload.roleId === 1 || payload.roleName === 'Super Admin') {
    return true;
  }
  const colMap: Record<PermissionAction, string> = {
    view: 'can_view',
    create: 'can_create',
    edit: 'can_edit',
    delete: 'can_delete',
    publish: 'can_publish',
  };
  const col = colMap[action];
  const row = getDb()
    .prepare(`SELECT ${col} as allowed FROM admin_permissions WHERE role_id = ? AND module_key = ?`)
    .get(payload.roleId, moduleKey) as { allowed: number } | undefined;
  return Boolean(row?.allowed);
}

export function requirePermission(moduleKey: string, action: PermissionAction = 'view') {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const token = extractToken(req);
    if (!token) {
      res.status(401).json({ error: 'Admin authentication required.' });
      return;
    }
    const payload = verifyToken(token);
    if (!payload || payload.role !== 'admin') {
      res.status(403).json({ error: 'Admin privileges required.' });
      return;
    }
    if (!hasAdminPermission(payload, moduleKey, action)) {
      res.status(403).json({
        error: `Permission denied: role "${payload.roleName || 'Admin'}" cannot ${action} ${moduleKey.replace('_', ' ')}.`,
      });
      return;
    }
    req.user = payload;
    next();
  };
}

export function getAdminAuthStatus() {
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (envPasscode) {
    return { configured: true, mode: 'env' as const };
  }
  const db = getDb();
  const row = db
    .prepare(`SELECT value FROM app_settings WHERE key = 'admin_passcode_hash'`)
    .get() as { value: string } | undefined;
  return {
    configured: Boolean(row?.value),
    mode: row?.value ? ('claimed' as const) : ('unclaimed' as const),
  };
}

export function verifyAdminPasscode(passcode: string): boolean {
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (envPasscode) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(envPasscode);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const db = getDb();
  const row = db
    .prepare(`SELECT value FROM app_settings WHERE key = 'admin_passcode_hash'`)
    .get() as { value: string } | undefined;
  if (!row?.value) return false;
  return verifyPassword(passcode, row.value);
}
