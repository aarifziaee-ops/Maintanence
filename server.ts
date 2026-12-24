import express, { Request, Response, NextFunction } from 'express';
import 'dotenv/config';
import path from 'path';
import crypto from 'crypto';
import fs from 'fs';
import { db } from './src/db/index.ts';
import {
  flats,
  transactions,
  financialRecords,
  hallBookings,
  vendors,
  appStateMetadata,
  outstandingBalances,
  invoices,
  appUsers,
  appSessions,
  activityLogs,
} from './src/db/schema.ts';
import { and, desc, eq, gt, gte, ilike, inArray, lte, or, sql } from 'drizzle-orm';

type UserRole = 'ADMIN' | 'MANAGER' | 'AUDITOR' | 'SECURITY';

interface AuthenticatedUser {
  id: string;
  username: string;
  fullName: string;
  designation: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  lastLoginAt?: string | null;
}

interface AuthedRequest extends Request {
  authUser?: AuthenticatedUser;
  authToken?: string;
  authViaCookie?: boolean;
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const VALID_ROLES: UserRole[] = ['ADMIN', 'MANAGER', 'AUDITOR', 'SECURITY'];
const SESSION_COOKIE_NAME = 'ch_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '50mb' }));

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const k = part.slice(0, eqIdx).trim();
    const v = part.slice(eqIdx + 1).trim();
    if (k) {
      try {
        result[k] = decodeURIComponent(v);
      } catch {
        result[k] = v;
      }
    }
  }
  return result;
}

function isSecureRequest(req: Request): boolean {
  const xfProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return req.secure || xfProto.split(',')[0].trim() === 'https';
}

function writeSessionCookie(req: Request, res: Response, rawToken: string | null) {
  const secure = isSecureRequest(req);
  if (!rawToken) {
    const parts = [
      `${SESSION_COOKIE_NAME}=`,
      'Path=/',
      'Max-Age=0',
      'HttpOnly',
      secure ? 'SameSite=None' : 'SameSite=Lax',
    ];
    if (secure) parts.push('Secure', 'Partitioned');
    res.setHeader('Set-Cookie', parts.join('; '));
    return;
  }

  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) parts.push('Secure', 'Partitioned');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function serializeUser(u: any): AuthenticatedUser {
  return {
    id: u.id,
    username: u.username,
    fullName: u.fullName,
    designation: u.designation || '',
    role: (VALID_ROLES.includes(u.role) ? u.role : 'AUDITOR') as UserRole,
    isActive: Boolean(u.isActive),
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt || null,
  };
}

let tablesInitialized = false;
async function ensureTablesIfMissing() {
  const { getDb } = await import('./src/db/index.ts');
  const dbInstance = getDb();
  const pool = dbInstance?.$client;
  if (!pool || typeof pool.query !== 'function') return;

  // Read-only check first: when schema has already been pushed (e.g. Cloud SQL via Drizzle),
  // avoid running DDL statements that require schema CREATE privileges at runtime.
  const check = await pool.query(`
    SELECT
      to_regclass('public.flats') IS NOT NULL AS has_flats,
      to_regclass('public.app_users') IS NOT NULL AS has_users,
      to_regclass('public.app_sessions') IS NOT NULL AS has_sessions,
      to_regclass('public.activity_logs') IS NOT NULL AS has_logs,
      EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'app_state_metadata'
          AND column_name = 'lock_before_date'
      ) AS has_lock_col
  `);
  const row = check.rows?.[0];
  if (row?.has_flats && row?.has_users && row?.has_sessions && row?.has_logs && row?.has_lock_col) {
    tablesInitialized = true;
    return;
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      uid TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS flats (
      id TEXT PRIMARY KEY,
      flat_number TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      status TEXT NOT NULL,
      mobile TEXT,
      email TEXT,
      is_rented BOOLEAN,
      tenant_name TEXT,
      tenant_mobile TEXT,
      vehicle_2w_count INTEGER,
      vehicle_4w_count INTEGER,
      vehicle_2w_numbers TEXT,
      vehicle_4w_numbers TEXT,
      parking_sticker_no TEXT,
      parking_2w_active BOOLEAN DEFAULT false,
      parking_2w_sticker_no TEXT,
      parking_2w_start_month TEXT,
      parking_2w_end_month TEXT,
      parking_4w_sticker_no TEXT
    );
    CREATE TABLE IF NOT EXISTS transactions (
      id SERIAL PRIMARY KEY,
      receipt_no INTEGER NOT NULL,
      date TEXT NOT NULL,
      timestamp REAL NOT NULL,
      flat_id TEXT NOT NULL,
      flat_number TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      amount REAL NOT NULL,
      mobile TEXT,
      payment_mode TEXT,
      remarks TEXT,
      maintenance_amount REAL,
      parking_amount REAL,
      invoice_ids TEXT,
      breakdown_text TEXT
    );
    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      invoice_no TEXT NOT NULL,
      month TEXT NOT NULL,
      flat_id TEXT NOT NULL,
      flat_number TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      is_rented BOOLEAN DEFAULT false,
      maintenance_amount REAL NOT NULL,
      parking_2w_amount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL,
      paid_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      issue_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      notes TEXT,
      timestamp REAL NOT NULL
    );
    CREATE TABLE IF NOT EXISTS vendors (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      mobile TEXT,
      email TEXT,
      contact_person TEXT,
      category TEXT NOT NULL,
      payment_type TEXT NOT NULL,
      default_amount REAL NOT NULL,
      opening_balance REAL NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS financial_records (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      payment_mode TEXT NOT NULL,
      amount REAL NOT NULL,
      date TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      timestamp REAL NOT NULL,
      vendor_id TEXT
    );
    CREATE TABLE IF NOT EXISTS hall_bookings (
      id TEXT PRIMARY KEY,
      flat_id TEXT NOT NULL,
      flat_number TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      mobile TEXT NOT NULL,
      hall_type TEXT NOT NULL,
      booking_date TEXT NOT NULL,
      amount REAL NOT NULL,
      timestamp REAL NOT NULL
    );
    CREATE TABLE IF NOT EXISTS outstanding_balances (
      id SERIAL PRIMARY KEY,
      flat_id TEXT NOT NULL,
      month TEXT NOT NULL,
      amount REAL NOT NULL
    );
    CREATE TABLE IF NOT EXISTS app_state_metadata (
      id INTEGER PRIMARY KEY DEFAULT 1,
      last_receipt_no INTEGER NOT NULL DEFAULT 0,
      last_updated REAL,
      parking_2w_rate REAL NOT NULL DEFAULT 100,
      parking_2w_effective_month TEXT NOT NULL DEFAULT '2027-01',
      invoice_start_month TEXT NOT NULL DEFAULT '2027-01',
      last_invoice_seq INTEGER NOT NULL DEFAULT 0,
      lock_before_date TEXT NOT NULL DEFAULT ''
    );
    ALTER TABLE app_state_metadata ADD COLUMN IF NOT EXISTS lock_before_date TEXT NOT NULL DEFAULT '';
    CREATE TABLE IF NOT EXISTS app_users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      designation TEXT DEFAULT '',
      role TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TEXT NOT NULL,
      last_login_at TEXT
    );
    CREATE TABLE IF NOT EXISTS app_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at REAL NOT NULL,
      expires_at REAL NOT NULL
    );
    CREATE TABLE IF NOT EXISTS activity_logs (
      id SERIAL PRIMARY KEY,
      timestamp REAL NOT NULL,
      date TEXT NOT NULL,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      user_full_name TEXT NOT NULL,
      user_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT DEFAULT '',
      summary TEXT NOT NULL
    );
  `);
  tablesInitialized = true;
}

async function ensureInitOnce() {
  if (!tablesInitialized) {
    try {
      await ensureTablesIfMissing();
    } catch (err) {
      console.warn('ensureTablesIfMissing warning:', err);
    }
  }
}

async function createSessionForUser(req: Request, res: Response, userId: string): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  await db.insert(appSessions).values({
    tokenHash: sha256(rawToken),
    userId,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  });
  // Clean up expired sessions periodically for housekeeping
  await db.delete(appSessions).where(lte(appSessions.expiresAt, now));
  writeSessionCookie(req, res, rawToken);
  return rawToken;
}

async function resolveAuth(req: Request): Promise<{ user: AuthenticatedUser; token: string; viaCookie: boolean } | null> {
  await ensureInitOnce();
  const authHeader = req.headers.authorization;
  let token = '';
  let viaCookie = false;

  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  }
  if (!token) {
    const cookies = parseCookies(req);
    if (cookies[SESSION_COOKIE_NAME]) {
      token = cookies[SESSION_COOKIE_NAME];
      viaCookie = true;
    }
  }
  if (!token) return null;

  const tokenHash = sha256(token);
  const now = Date.now();
  const sessions = await db
    .select()
    .from(appSessions)
    .where(and(eq(appSessions.tokenHash, tokenHash), gt(appSessions.expiresAt, now)))
    .limit(1);

  if (sessions.length === 0) return null;

  const foundUsers = await db
    .select()
    .from(appUsers)
    .where(eq(appUsers.id, sessions[0].userId))
    .limit(1);

  if (foundUsers.length === 0 || !foundUsers[0].isActive) return null;

  return { user: serializeUser(foundUsers[0]), token, viaCookie };
}

function isSameOriginHeader(req: Request): boolean {
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').trim();
  if (!origin || !host) return false;
  try {
    const u = new URL(origin);
    return u.host === host;
  } catch {
    return false;
  }
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const auth = await resolveAuth(req);
    if (!auth) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }
    const isMutation = !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase());
    if (auth.viaCookie && isMutation) {
      const hasCustomHeader = String(req.headers['x-requested-with'] || '').toLowerCase() === 'xmlhttprequest';
      if (!hasCustomHeader && !isSameOriginHeader(req)) {
        return res.status(403).json({ error: 'Forbidden: cross-origin mutation blocked.' });
      }
    }
    req.authUser = auth.user;
    req.authToken = auth.token;
    req.authViaCookie = auth.viaCookie;
    next();
  } catch (err: any) {
    console.error('Auth error:', err);
    return res.status(500).json({ error: 'Authentication check failed' });
  }
}

function requireRole(roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.authUser) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!roles.includes(req.authUser.role)) {
      return res.status(403).json({ error: `Permission denied for role ${req.authUser.role}.` });
    }
    next();
  };
}

async function writeActivityLog(
  txOrDb: any,
  user: AuthenticatedUser,
  entry: { action: string; entityType: string; entityId?: string; summary: string }
) {
  try {
    const now = Date.now();
    const date = new Date(now).toISOString().slice(0, 10);
    await txOrDb.insert(activityLogs).values({
      timestamp: now,
      date,
      userId: user.id,
      username: user.username,
      userFullName: user.fullName,
      userRole: user.role,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId || '',
      summary: entry.summary,
    });
  } catch (err) {
    console.warn('Activity log write failed:', err);
  }
}

async function fetchFullState() {
  const allFlats = await db.select().from(flats);
  allFlats.sort((a: any, b: any) => a.flatNumber.localeCompare(b.flatNumber));
  const allTransactions = await db.select().from(transactions);
  allTransactions.sort((a: any, b: any) => b.receiptNo - a.receiptNo);
  const allFinancialRecords = await db.select().from(financialRecords);
  const allHallBookings = await db.select().from(hallBookings);
  const allVendors = await db.select().from(vendors);
  const allOutstanding = await db.select().from(outstandingBalances);
  const allInvoices = await db.select().from(invoices);
  allInvoices.sort((a: any, b: any) => b.month.localeCompare(a.month) || a.flatNumber.localeCompare(b.flatNumber));
  const metadataResult = await db.select().from(appStateMetadata).limit(1);

  let lastReceiptNo = 0;
  let lastUpdated = Date.now();
  let billingSettings = {
    parking2WRate: 100,
    parking2WEffectiveMonth: '2027-01',
    invoiceStartMonth: '2027-01',
    lastInvoiceSeq: 0,
    lockBeforeDate: '',
  };

  if (metadataResult.length > 0) {
    lastReceiptNo = metadataResult[0].lastReceiptNo;
    lastUpdated = metadataResult[0].lastUpdated || Date.now();
    billingSettings = {
      parking2WRate: Number(metadataResult[0].parking2WRate ?? 100),
      parking2WEffectiveMonth: metadataResult[0].parking2WEffectiveMonth || '2027-01',
      invoiceStartMonth: metadataResult[0].invoiceStartMonth || '2027-01',
      lastInvoiceSeq: Number(metadataResult[0].lastInvoiceSeq ?? 0),
      lockBeforeDate: metadataResult[0].lockBeforeDate || '',
    };
  }

  return {
    flats: allFlats,
    transactions: allTransactions,
    financialRecords: allFinancialRecords,
    hallBookings: allHallBookings,
    vendors: allVendors,
    invoices: allInvoices,
    billingSettings,
    outstandingBalances: allOutstanding,
    lastReceiptNo,
    lastUpdated,
    theme: 'DARK',
  };
}

app.get('/api/health', async (_req, res) => {
  try {
    await ensureInitOnce();
    await db.select().from(appStateMetadata).limit(1);
    res.json({ ok: true, db: 'connected' });
  } catch (error: any) {
    res.status(500).json({ ok: false, error: error?.message || 'Database error', code: error?.code });
  }
});

// ================= AUTH ENDPOINTS =================

app.get('/api/auth/status', async (_req, res) => {
  try {
    await ensureInitOnce();
    const existing = await db.select({ id: appUsers.id }).from(appUsers).limit(1);
    res.json({ hasUsers: existing.length > 0 });
  } catch (err: any) {
    console.error('Auth status error:', err);
    res.status(500).json({ error: 'Failed to inspect auth status' });
  }
});

app.post('/api/auth/setup-admin', async (req, res) => {
  try {
    await ensureInitOnce();
    const existing = await db.select({ id: appUsers.id }).from(appUsers).limit(1);
    if (existing.length > 0) {
      return res.status(403).json({ error: 'Admin account already exists. Please sign in.' });
    }

    const username = String(req.body?.username || '').trim().toLowerCase();
    const fullName = String(req.body?.fullName || '').trim() || 'Society Admin';
    const designation = String(req.body?.designation || '').trim() || 'Admin';
    const password = String(req.body?.password || '');

    if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
      return res.status(400).json({ error: 'User ID must be 3-30 characters (letters, numbers, ., _, -).' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const userRow = {
      id: `user-${crypto.randomUUID()}`,
      username,
      fullName,
      designation,
      role: 'ADMIN' as UserRole,
      passwordHash: hashPassword(password),
      isActive: true,
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
    };

    await db.insert(appUsers).values(userRow);
    const serialized = serializeUser(userRow);
    const token = await createSessionForUser(req, res, serialized.id);
    await writeActivityLog(db, serialized, {
      action: 'CREATE_USER',
      entityType: 'USER',
      entityId: serialized.id,
      summary: `Initial Admin profile "${serialized.username}" created`,
    });

    res.json({ token, user: serialized });
  } catch (err: any) {
    console.error('Setup admin error:', err);
    res.status(500).json({ error: 'Failed to setup admin account' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    await ensureInitOnce();
    const rawUsername = String(req.body?.username || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!rawUsername || !password) {
      return res.status(400).json({ error: 'Please enter both User ID and Password.' });
    }

    const rows = await db
      .select()
      .from(appUsers)
      .where(eq(sql`LOWER(${appUsers.username})`, rawUsername))
      .limit(1);

    if (rows.length === 0 || !verifyPassword(password, rows[0].passwordHash)) {
      return res.status(401).json({ error: 'Invalid User ID or Password.' });
    }

    if (!rows[0].isActive) {
      return res.status(403).json({ error: 'This user account is disabled. Please contact Admin.' });
    }

    const nowIso = new Date().toISOString();
    await db.update(appUsers).set({ lastLoginAt: nowIso }).where(eq(appUsers.id, rows[0].id));
    const user = serializeUser({ ...rows[0], lastLoginAt: nowIso });
    const token = await createSessionForUser(req, res, user.id);

    await writeActivityLog(db, user, {
      action: 'LOGIN',
      entityType: 'AUTH',
      entityId: user.id,
      summary: `${user.fullName} (${user.role}) signed in`,
    });

    res.json({ token, user });
  } catch (err: any) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Sign in failed' });
  }
});

app.get('/api/auth/me', async (req, res) => {
  try {
    const auth = await resolveAuth(req);
    if (!auth) {
      return res.status(401).json({ error: 'Not signed in' });
    }
    res.json({ user: auth.user, token: auth.token });
  } catch (err: any) {
    console.error('Auth me error:', err);
    res.status(500).json({ error: 'Failed to verify session' });
  }
});

app.post('/api/auth/logout', async (req, res) => {
  try {
    const auth = await resolveAuth(req);
    if (auth) {
      await db.delete(appSessions).where(eq(appSessions.tokenHash, sha256(auth.token)));
      await writeActivityLog(db, auth.user, {
        action: 'LOGOUT',
        entityType: 'AUTH',
        entityId: auth.user.id,
        summary: `${auth.user.fullName} signed out`,
      });
    }
    writeSessionCookie(req, res, null);
    res.json({ success: true });
  } catch (err: any) {
    writeSessionCookie(req, res, null);
    res.json({ success: true });
  }
});

app.post('/api/auth/change-password', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.authUser!;
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required.' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters.' });
    }

    const rows = await db.select().from(appUsers).where(eq(appUsers.id, user.id)).limit(1);
    if (rows.length === 0 || !verifyPassword(currentPassword, rows[0].passwordHash)) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }

    await db.update(appUsers).set({ passwordHash: hashPassword(newPassword) }).where(eq(appUsers.id, user.id));
    await writeActivityLog(db, user, {
      action: 'CHANGE_PASSWORD',
      entityType: 'USER',
      entityId: user.id,
      summary: `${user.username} changed their password`,
    });

    res.json({ success: true });
  } catch (err: any) {
    console.error('Change password error:', err);
    res.status(500).json({ error: 'Failed to change password' });
  }
});

// ================= USER MANAGEMENT (ADMIN ONLY) =================

app.get('/api/users', requireAuth, requireRole(['ADMIN']), async (_req, res) => {
  try {
    const allUsers = await db.select().from(appUsers);
    allUsers.sort((a: any, b: any) => a.createdAt.localeCompare(b.createdAt));
    res.json({ users: allUsers.map(serializeUser) });
  } catch (err: any) {
    console.error('List users error:', err);
    res.status(500).json({ error: 'Failed to list users' });
  }
});

app.post('/api/users', requireAuth, requireRole(['ADMIN']), async (req: AuthedRequest, res) => {
  try {
    const actor = req.authUser!;
    const username = String(req.body?.username || '').trim().toLowerCase();
    const fullName = String(req.body?.fullName || '').trim();
    const designation = String(req.body?.designation || '').trim();
    const role = String(req.body?.role || '').toUpperCase() as UserRole;
    const password = String(req.body?.password || '');

    if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
      return res.status(400).json({ error: 'User ID must be 3-30 characters (letters, numbers, ., _, -).' });
    }
    if (!fullName) {
      return res.status(400).json({ error: 'Full name is required.' });
    }
    if (!VALID_ROLES.includes(role)) {
      return res.status(400).json({ error: 'Invalid user role.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const dup = await db
      .select({ id: appUsers.id })
      .from(appUsers)
      .where(eq(sql`LOWER(${appUsers.username})`, username))
      .limit(1);

    if (dup.length > 0) {
      return res.status(409).json({ error: `User ID "${username}" already exists.` });
    }

    const newRow = {
      id: `user-${crypto.randomUUID()}`,
      username,
      fullName,
      designation,
      role,
      passwordHash: hashPassword(password),
      isActive: true,
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
    };

    await db.insert(appUsers).values(newRow);
    await writeActivityLog(db, actor, {
      action: 'CREATE_USER',
      entityType: 'USER',
      entityId: newRow.id,
      summary: `Created user "${username}" (${fullName}, Role: ${role})`,
    });

    res.json({ user: serializeUser(newRow) });
  } catch (err: any) {
    console.error('Create user error:', err);
    res.status(500).json({ error: 'Failed to create user' });
  }
});

app.patch('/api/users/:id', requireAuth, requireRole(['ADMIN']), async (req: AuthedRequest, res) => {
  try {
    const actor = req.authUser!;
    const targetId = String(req.params.id);
    const existingRows = await db.select().from(appUsers).where(eq(appUsers.id, targetId)).limit(1);
    if (existingRows.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }
    const target = existingRows[0];

    const updates: any = {};
    const changeNotes: string[] = [];

    if (req.body?.fullName !== undefined) {
      const nextName = String(req.body.fullName).trim();
      if (!nextName) return res.status(400).json({ error: 'Full name cannot be empty.' });
      updates.fullName = nextName;
      if (nextName !== target.fullName) changeNotes.push(`Name -> ${nextName}`);
    }
    if (req.body?.designation !== undefined) {
      updates.designation = String(req.body.designation).trim();
    }
    if (req.body?.role !== undefined) {
      const nextRole = String(req.body.role).toUpperCase() as UserRole;
      if (!VALID_ROLES.includes(nextRole)) {
        return res.status(400).json({ error: 'Invalid role.' });
      }
      if (target.role === 'ADMIN' && nextRole !== 'ADMIN') {
        const activeAdmins = await db
          .select({ id: appUsers.id })
          .from(appUsers)
          .where(and(eq(appUsers.role, 'ADMIN'), eq(appUsers.isActive, true)));
        if (activeAdmins.length <= 1) {
          return res.status(400).json({ error: 'Cannot remove the last active Admin.' });
        }
      }
      updates.role = nextRole;
      if (nextRole !== target.role) changeNotes.push(`Role -> ${nextRole}`);
    }
    if (req.body?.isActive !== undefined) {
      const nextActive = Boolean(req.body.isActive);
      if (!nextActive && target.id === actor.id) {
        return res.status(400).json({ error: 'You cannot disable your own active account.' });
      }
      if (!nextActive && target.role === 'ADMIN') {
        const activeAdmins = await db
          .select({ id: appUsers.id })
          .from(appUsers)
          .where(and(eq(appUsers.role, 'ADMIN'), eq(appUsers.isActive, true)));
        if (activeAdmins.length <= 1) {
          return res.status(400).json({ error: 'Cannot disable the last active Admin.' });
        }
      }
      updates.isActive = nextActive;
      if (nextActive !== target.isActive) changeNotes.push(nextActive ? 'Enabled' : 'Disabled');
    }
    if (req.body?.password !== undefined && String(req.body.password).length > 0) {
      const nextPassword = String(req.body.password);
      if (nextPassword.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters.' });
      }
      updates.passwordHash = hashPassword(nextPassword);
      changeNotes.push('Password Reset');
    }

    if (Object.keys(updates).length > 0) {
      await db.update(appUsers).set(updates).where(eq(appUsers.id, targetId));
      // Revoke existing sessions when disabled, role changed, or password reset
      if (updates.isActive === false || updates.passwordHash || updates.role) {
        await db.delete(appSessions).where(eq(appSessions.userId, targetId));
      }
      await writeActivityLog(db, actor, {
        action: 'UPDATE_USER',
        entityType: 'USER',
        entityId: targetId,
        summary: `Updated user "${target.username}" (${changeNotes.join(', ') || 'Profile edited'})`,
      });
    }

    const updatedRows = await db.select().from(appUsers).where(eq(appUsers.id, targetId)).limit(1);
    res.json({ user: serializeUser(updatedRows[0]) });
  } catch (err: any) {
    console.error('Update user error:', err);
    res.status(500).json({ error: 'Failed to update user' });
  }
});

// ================= SECURITY GATE PARKING DIRECTORY (NO FINANCIAL DATA) =================

app.get('/api/parking-directory', requireAuth, async (_req, res) => {
  try {
    const allFlats = await db.select().from(flats);
    allFlats.sort((a: any, b: any) => a.flatNumber.localeCompare(b.flatNumber));
    const directory = allFlats.map((f: any) => ({
      id: f.id,
      flatNumber: f.flatNumber,
      ownerName: f.ownerName,
      isRented: Boolean(f.isRented),
      tenantName: f.tenantName || '',
      vehicle2WCount: Number(f.vehicle2WCount) || 0,
      vehicle4WCount: Number(f.vehicle4WCount) || 0,
      vehicle2WNumbers: f.vehicle2WNumbers || '',
      vehicle4WNumbers: f.vehicle4WNumbers || '',
      parking2WActive: Boolean(f.parking2WActive),
      parking2WStickerNo: f.parking2WStickerNo || '',
      parking4WStickerNo: f.parking4WStickerNo || '',
      parkingStickerNo: f.parkingStickerNo || '',
    }));
    res.json({ flats: directory });
  } catch (err: any) {
    console.error('Parking directory error:', err);
    res.status(500).json({ error: 'Failed to fetch parking directory' });
  }
});

// ================= ACTIVITY LOGS (ADMIN & AUDITOR) =================

app.get('/api/activity-logs', requireAuth, requireRole(['ADMIN', 'AUDITOR']), async (req, res) => {
  try {
    const rawSearch = String(req.query.search || '').trim();
    const fromDate = String(req.query.fromDate || '').trim();
    const toDate = String(req.query.toDate || '').trim();
    const action = String(req.query.action || '').trim();
    const limitNum = Math.min(500, Math.max(10, parseInt(String(req.query.limit || '200'), 10) || 200));

    const conditions: any[] = [];
    if (fromDate) conditions.push(gte(activityLogs.date, fromDate));
    if (toDate) conditions.push(lte(activityLogs.date, toDate));
    if (action) conditions.push(eq(activityLogs.action, action));
    if (rawSearch) {
      const pattern = `%${rawSearch}%`;
      conditions.push(
        or(
          ilike(activityLogs.username, pattern),
          ilike(activityLogs.userFullName, pattern),
          ilike(activityLogs.summary, pattern),
          ilike(activityLogs.entityType, pattern),
          ilike(activityLogs.action, pattern)
        )
      );
    }

    const query = conditions.length > 0
      ? db.select().from(activityLogs).where(and(...conditions))
      : db.select().from(activityLogs);

    const rows = await query.orderBy(desc(activityLogs.timestamp), desc(activityLogs.id)).limit(limitNum);
    res.json({ logs: rows });
  } catch (err: any) {
    console.error('Activity logs error:', err);
    res.status(500).json({ error: 'Failed to fetch activity logs' });
  }
});

// ================= PROTECTED FINANCIAL & STATE ENDPOINTS =================

app.get('/api/state', requireAuth, requireRole(['ADMIN', 'MANAGER', 'AUDITOR']), async (_req, res) => {
  try {
    const statePayload = await fetchFullState();
    res.json(statePayload);
  } catch (error: any) {
    const errCode = error?.code || error?.cause?.code;
    if (errCode === '42P01') {
      try {
        await ensureTablesIfMissing();
        const statePayload = await fetchFullState();
        return res.json(statePayload);
      } catch (initErr: any) {
        console.error('Error initializing missing tables:', initErr);
        return res.status(500).json({
          error: initErr?.message || 'Database tables are not initialized yet.',
          code: initErr?.code || errCode,
        });
      }
    }
    console.error('Error fetching state:', error);
    res.status(500).json({
      error: error?.message || 'Failed to fetch state',
      code: errCode || 'UNKNOWN',
    });
  }
});

app.get('/api/outstanding-balances/:flatId', requireAuth, requireRole(['ADMIN', 'MANAGER', 'AUDITOR']), async (req, res) => {
  try {
    const flatId = String(req.params.flatId);
    const balances = await db.select().from(outstandingBalances).where(eq(outstandingBalances.flatId, flatId));
    balances.sort((a: any, b: any) => a.month.localeCompare(b.month));
    res.json(balances);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch outstanding balances' });
  }
});

app.post('/api/clear-outstanding', requireAuth, requireRole(['ADMIN']), async (req: AuthedRequest, res) => {
  try {
    await db.delete(outstandingBalances).execute();
    await writeActivityLog(db, req.authUser!, {
      action: 'DELETE',
      entityType: 'OUTSTANDING',
      summary: 'Cleared all outstanding balances before re-import',
    });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to clear outstanding balances' });
  }
});

app.post('/api/delete-outstanding', requireAuth, requireRole(['ADMIN', 'MANAGER']), async (req: AuthedRequest, res) => {
  try {
    const { ids } = req.body;
    const actor = req.authUser!;
    if (Array.isArray(ids) && ids.length > 0) {
      const numericIds = ids.map((n: any) => Number(n)).filter((n: number) => Number.isFinite(n));
      if (numericIds.length > 0) {
        const rowsToDelete = await db.select().from(outstandingBalances).where(inArray(outstandingBalances.id, numericIds));
        if (actor.role !== 'ADMIN') {
          const metaRows = await db.select().from(appStateMetadata).limit(1);
          const lockDate = metaRows[0]?.lockBeforeDate || '';
          if (lockDate) {
            const lockMonth = lockDate.slice(0, 7);
            const blocked = rowsToDelete.find((r: any) => r.month && r.month <= lockMonth);
            if (blocked) {
              return res.status(403).json({
                error: `Period on or before ${lockDate} is locked by Admin (cannot clear ${blocked.month} arrears).`,
              });
            }
          }
        }
        await db.delete(outstandingBalances).where(inArray(outstandingBalances.id, numericIds));
        await writeActivityLog(db, actor, {
          action: 'SETTLE_ARREARS',
          entityType: 'OUTSTANDING',
          summary: `Settled ${rowsToDelete.length} outstanding month record(s)`,
        });
      }
    }
    res.json({ success: true });
  } catch (error) {
    console.error('Failed to delete outstanding balances:', error);
    res.status(500).json({ error: 'Failed to delete outstanding balances' });
  }
});

app.post('/api/outstanding-balances', requireAuth, requireRole(['ADMIN']), async (req: AuthedRequest, res) => {
  try {
    const { balances } = req.body;
    if (Array.isArray(balances) && balances.length > 0) {
      await db.transaction(async (tx: any) => {
        for (const b of balances) {
          await tx.insert(outstandingBalances).values({
            flatId: String(b.flatId),
            month: String(b.month),
            amount: Number(b.amount) || 0,
          });
        }
      });
      await writeActivityLog(db, req.authUser!, {
        action: 'IMPORT',
        entityType: 'OUTSTANDING',
        summary: `Imported ${balances.length} outstanding balance entries`,
      });
    }
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save outstanding balances' });
  }
});

app.post('/api/log-error', requireAuth, (req, res) => {
  console.log('CLIENT ERROR:', req.body);
  res.send('ok');
});

// Serialized save queue preserving caller identity and exact rejection errors
interface QueuedSave {
  state: any;
  user: AuthenticatedUser;
  resolve: (val: any) => void;
  reject: (err: any) => void;
}
let isSaving = false;
const saveQueue: QueuedSave[] = [];

async function performDbSave(state: any, actor: AuthenticatedUser) {
  if (!state || !Array.isArray(state.flats) || state.flats.length === 0) {
    throw new HttpError(400, 'Invalid state: flats array is required');
  }

  const isAdmin = actor.role === 'ADMIN';

  await db.transaction(async (tx: any) => {
    const existingMeta = await tx.select().from(appStateMetadata).limit(1);
    const currentLockDate: string = existingMeta[0]?.lockBeforeDate || '';
    const lockMonth = currentLockDate ? currentLockDate.slice(0, 7) : '';

    // Check Billing Settings & Lock Date changes
    const prevRate = Number(existingMeta[0]?.parking2WRate ?? 100);
    const prevEff = existingMeta[0]?.parking2WEffectiveMonth || '2027-01';
    const prevInvStart = existingMeta[0]?.invoiceStartMonth || '2027-01';
    const nextRate = Number(state.billingSettings?.parking2WRate ?? prevRate);
    const nextEff = state.billingSettings?.parking2WEffectiveMonth ?? prevEff;
    const nextInvStart = state.billingSettings?.invoiceStartMonth ?? prevInvStart;
    const nextLockDate = state.billingSettings?.lockBeforeDate !== undefined
      ? String(state.billingSettings.lockBeforeDate || '')
      : currentLockDate;

    const settingsChanged =
      prevRate !== nextRate ||
      prevEff !== nextEff ||
      prevInvStart !== nextInvStart ||
      currentLockDate !== nextLockDate;

    if (!isAdmin && settingsChanged) {
      throw new HttpError(403, 'Only Admin can change parking rates, invoice settings, or financial lock date.');
    }

    const auditEntries: Array<{ action: string; entityType: string; entityId?: string; summary: string }> = [];

    if (settingsChanged && isAdmin) {
      const notes: string[] = [];
      if (prevRate !== nextRate) notes.push(`2W Rate -> Rs. ${nextRate}`);
      if (prevEff !== nextEff) notes.push(`2W Effective -> ${nextEff}`);
      if (prevInvStart !== nextInvStart) notes.push(`Invoice Start -> ${nextInvStart}`);
      if (currentLockDate !== nextLockDate) {
        notes.push(nextLockDate ? `Period Locked <= ${nextLockDate}` : 'Period Lock Cleared');
      }
      auditEntries.push({
        action: 'UPDATE_SETTINGS',
        entityType: 'SETTINGS',
        summary: `Updated settings (${notes.join(', ')})`,
      });
    }

    // 1. Sync flats
    const existingFlats = await tx.select().from(flats);
    const flatsToInsert: any[] = [];
    const flatsToUpdate: any[] = [];

    if (existingFlats.length === 0 && state.flats.length > 0) {
      flatsToInsert.push(...state.flats);
    } else {
      const existingFlatMap = new Map<string, any>(existingFlats.map((f: any) => [f.id, f]));
      for (const f of state.flats) {
        const existing: any = existingFlatMap.get(f.id);
        if (!existing) {
          flatsToInsert.push(f);
        } else if (
          existing.ownerName !== f.ownerName ||
          existing.status !== f.status ||
          (existing.mobile || '') !== (f.mobile || '') ||
          (existing.email || '') !== (f.email || '') ||
          Boolean(existing.isRented) !== Boolean(f.isRented) ||
          (existing.tenantName || '') !== (f.tenantName || '') ||
          (existing.tenantMobile || '') !== (f.tenantMobile || '') ||
          (existing.vehicle2WCount || 0) !== (f.vehicle2WCount || 0) ||
          (existing.vehicle4WCount || 0) !== (f.vehicle4WCount || 0) ||
          (existing.vehicle2WNumbers || '') !== (f.vehicle2WNumbers || '') ||
          (existing.vehicle4WNumbers || '') !== (f.vehicle4WNumbers || '') ||
          (existing.parkingStickerNo || '') !== (f.parkingStickerNo || '') ||
          Boolean(existing.parking2WActive) !== Boolean(f.parking2WActive) ||
          (existing.parking2WStickerNo || '') !== (f.parking2WStickerNo || '') ||
          (existing.parking2WStartMonth || '') !== (f.parking2WStartMonth || '') ||
          (existing.parking2WEndMonth || '') !== (f.parking2WEndMonth || '') ||
          (existing.parking4WStickerNo || '') !== (f.parking4WStickerNo || '')
        ) {
          flatsToUpdate.push({
            ...f,
            mobile: f.mobile || '',
            email: f.email || '',
            tenantName: f.tenantName || '',
            tenantMobile: f.tenantMobile || '',
            vehicle2WCount: Number(f.vehicle2WCount) || 0,
            vehicle4WCount: Number(f.vehicle4WCount) || 0,
            vehicle2WNumbers: f.vehicle2WNumbers || '',
            vehicle4WNumbers: f.vehicle4WNumbers || '',
            parkingStickerNo: f.parkingStickerNo || '',
            parking2WActive: Boolean(f.parking2WActive),
            parking2WStickerNo: f.parking2WStickerNo || '',
            parking2WStartMonth: f.parking2WStartMonth || '',
            parking2WEndMonth: f.parking2WEndMonth || '',
            parking4WStickerNo: f.parking4WStickerNo || '',
          });
        }
      }
    }

    // 2. Sync transactions
    const existingTxs = await tx.select().from(transactions);
    const existingById = new Map<number, any>(existingTxs.map((t: any) => [t.id, t]));
    const existingByReceiptNo = new Map<number, any>(
      existingTxs.filter((t: any) => Number(t.receiptNo) > 0).map((t: any) => [Number(t.receiptNo), t])
    );

    const matchedExistingIds = new Set<number>();
    const txToInsert: any[] = [];
    const txToUpdate: any[] = [];

    for (const t of (state.transactions || [])) {
      const { id, ...rest } = t;
      const cleanT = {
        ...rest,
        amount: Number(rest.amount) || 0,
        timestamp: Number(rest.timestamp) || 0,
        receiptNo: Number(rest.receiptNo) || 0,
        maintenanceAmount: rest.maintenanceAmount !== undefined && rest.maintenanceAmount !== null ? Number(rest.maintenanceAmount) : null,
        parkingAmount: rest.parkingAmount !== undefined && rest.parkingAmount !== null ? Number(rest.parkingAmount) : null,
        invoiceIds: rest.invoiceIds ?? null,
        breakdownText: rest.breakdownText ?? null,
      };

      let existing: any = undefined;
      if (typeof id === 'number') {
        existing = existingById.get(id);
      } else if (cleanT.receiptNo > 0) {
        existing = existingByReceiptNo.get(cleanT.receiptNo);
      }

      if (!existing) {
        txToInsert.push(cleanT);
      } else {
        matchedExistingIds.add(existing.id);
        if (
          existing.receiptNo !== cleanT.receiptNo ||
          existing.amount !== cleanT.amount ||
          existing.date !== cleanT.date ||
          existing.ownerName !== cleanT.ownerName ||
          existing.paymentMode !== cleanT.paymentMode ||
          existing.remarks !== cleanT.remarks ||
          existing.flatId !== cleanT.flatId ||
          existing.flatNumber !== cleanT.flatNumber ||
          (existing.mobile || '') !== (cleanT.mobile || '') ||
          (existing.maintenanceAmount ?? null) !== (cleanT.maintenanceAmount ?? null) ||
          (existing.parkingAmount ?? null) !== (cleanT.parkingAmount ?? null) ||
          (existing.invoiceIds || '') !== (cleanT.invoiceIds || '') ||
          (existing.breakdownText || '') !== (cleanT.breakdownText || '')
        ) {
          txToUpdate.push({ dbId: existing.id, prev: existing, data: cleanT });
        }
      }
    }

    const txToDeleteRows: any[] = [];
    if (Array.isArray(state.transactions)) {
      for (const existing of existingTxs) {
        if (!matchedExistingIds.has(existing.id)) {
          txToDeleteRows.push(existing);
        }
      }
    }

    if (!isAdmin && txToDeleteRows.length > 0) {
      throw new HttpError(403, 'Permission denied: Office Managers cannot delete receipts. Please contact Admin.');
    }

    // Period Lock Check on transactions for non-Admin
    if (!isAdmin && currentLockDate) {
      for (const tx of txToInsert) {
        if ((tx.date || '').slice(0, 10) <= currentLockDate) {
          throw new HttpError(403, `Locked Period: Cannot add receipt dated ${tx.date} (locked up to ${currentLockDate}).`);
        }
      }
      for (const item of txToUpdate) {
        if ((item.prev.date || '').slice(0, 10) <= currentLockDate || (item.data.date || '').slice(0, 10) <= currentLockDate) {
          throw new HttpError(403, `Locked Period: Cannot edit receipt #${item.prev.receiptNo} dated ${item.prev.date} (locked up to ${currentLockDate}).`);
        }
      }
    }

    const hasFreshPostLockTransaction = txToInsert.some((t) => !currentLockDate || (t.date || '').slice(0, 10) > currentLockDate);

    // 3. Sync financialRecords
    const existingFRs = await tx.select().from(financialRecords);
    const existingFRMap = new Map<string, any>(existingFRs.map((r: any) => [r.id, r]));
    const newFRMap = new Map<string, any>((state.financialRecords || []).map((r: any) => [r.id, r]));

    const frToInsert: any[] = [];
    const frToUpdate: Array<{ prev: any; next: any }> = [];

    for (const r of (state.financialRecords || [])) {
      const cleanR = {
        ...r,
        amount: Number(r.amount) || 0,
        timestamp: Number(r.timestamp) || 0,
      };
      const existing: any = existingFRMap.get(cleanR.id);
      if (!existing) {
        frToInsert.push(cleanR);
      } else if (
        existing.amount !== cleanR.amount ||
        existing.date !== cleanR.date ||
        existing.type !== cleanR.type ||
        existing.category !== cleanR.category ||
        existing.description !== cleanR.description ||
        existing.paymentMode !== cleanR.paymentMode
      ) {
        frToUpdate.push({ prev: existing, next: cleanR });
      }
    }

    const frToDeleteRows: any[] = [];
    for (const existing of existingFRs) {
      if (!newFRMap.has(existing.id)) {
        frToDeleteRows.push(existing);
      }
    }

    if (!isAdmin && frToDeleteRows.length > 0) {
      throw new HttpError(403, 'Permission denied: Office Managers cannot delete income/expense records.');
    }

    if (!isAdmin && currentLockDate) {
      for (const r of frToInsert) {
        if ((r.date || '').slice(0, 10) <= currentLockDate) {
          throw new HttpError(403, `Locked Period: Cannot add financial entry dated ${r.date} (locked up to ${currentLockDate}).`);
        }
      }
      for (const { prev, next } of frToUpdate) {
        if ((prev.date || '').slice(0, 10) <= currentLockDate || (next.date || '').slice(0, 10) <= currentLockDate) {
          throw new HttpError(403, `Locked Period: Cannot edit financial entry dated ${prev.date} (locked up to ${currentLockDate}).`);
        }
      }
    }

    // 4. Sync hallBookings
    const existingHBs = await tx.select().from(hallBookings);
    const existingHBMap = new Map<string, any>(existingHBs.map((h: any) => [h.id, h]));
    const newHBMap = new Map<string, any>((state.hallBookings || []).map((h: any) => [h.id, h]));

    const hbToInsert: any[] = [];
    const hbToUpdate: Array<{ prev: any; next: any }> = [];
    for (const h of (state.hallBookings || [])) {
      const cleanH = {
        id: h.id,
        flatId: h.flatId,
        flatNumber: h.flatNumber,
        ownerName: h.ownerName || '',
        mobile: h.mobile || '',
        hallType: h.hallType || 'BIG',
        bookingDate: h.bookingDate,
        amount: Number(h.amount) || 0,
        timestamp: Number(h.timestamp) || 0,
      };
      const existingHB = existingHBMap.get(cleanH.id);
      if (!existingHB) {
        hbToInsert.push(cleanH);
      } else if (
        existingHB.ownerName !== cleanH.ownerName ||
        (existingHB.mobile || '') !== cleanH.mobile ||
        existingHB.hallType !== cleanH.hallType ||
        existingHB.bookingDate !== cleanH.bookingDate ||
        existingHB.amount !== cleanH.amount ||
        existingHB.flatId !== cleanH.flatId ||
        existingHB.flatNumber !== cleanH.flatNumber
      ) {
        hbToUpdate.push({ prev: existingHB, next: cleanH });
      }
    }
    const hbToDeleteRows: any[] = [];
    for (const existing of existingHBs) {
      if (!newHBMap.has(existing.id)) {
        hbToDeleteRows.push(existing);
      }
    }

    if (!isAdmin && hbToDeleteRows.length > 0) {
      throw new HttpError(403, 'Permission denied: Office Managers cannot delete hall bookings.');
    }
    if (!isAdmin && currentLockDate) {
      for (const h of hbToInsert) {
        if ((h.bookingDate || '').slice(0, 10) <= currentLockDate) {
          throw new HttpError(403, `Locked Period: Cannot add hall booking dated ${h.bookingDate} (locked up to ${currentLockDate}).`);
        }
      }
      for (const { prev, next } of hbToUpdate) {
        if ((prev.bookingDate || '').slice(0, 10) <= currentLockDate || (next.bookingDate || '').slice(0, 10) <= currentLockDate) {
          throw new HttpError(403, `Locked Period: Cannot edit hall booking dated ${prev.bookingDate} (locked up to ${currentLockDate}).`);
        }
      }
    }

    // 5. Sync vendors
    const existingVendors = await tx.select().from(vendors);
    const existingVendorMap = new Map<string, any>(existingVendors.map((v: any) => [v.id, v]));
    const newVendorMap = new Map<string, any>((state.vendors || []).map((v: any) => [v.id, v]));

    const vToInsert: any[] = [];
    const vToUpdate: any[] = [];
    for (const v of (state.vendors || [])) {
      const cleanV = {
        id: v.id,
        name: v.name || '',
        mobile: v.mobile || '',
        email: v.email || '',
        contactPerson: v.contactPerson || '',
        category: v.category || 'General',
        paymentType: v.paymentType || 'MONTHLY',
        defaultAmount: Number(v.defaultAmount) || 0,
        openingBalance: Number(v.openingBalance) || 0,
        createdAt: v.createdAt || new Date().toISOString(),
      };
      const existingV = existingVendorMap.get(cleanV.id);
      if (!existingV) {
        vToInsert.push(cleanV);
      } else if (
        existingV.name !== cleanV.name ||
        (existingV.mobile || '') !== cleanV.mobile ||
        (existingV.email || '') !== cleanV.email ||
        (existingV.contactPerson || '') !== cleanV.contactPerson ||
        existingV.category !== cleanV.category ||
        existingV.paymentType !== cleanV.paymentType ||
        existingV.defaultAmount !== cleanV.defaultAmount ||
        existingV.openingBalance !== cleanV.openingBalance
      ) {
        vToUpdate.push(cleanV);
      }
    }
    const vToDeleteIds: string[] = [];
    for (const existing of existingVendors) {
      if (!newVendorMap.has(existing.id)) {
        vToDeleteIds.push(existing.id);
      }
    }
    if (!isAdmin && vToDeleteIds.length > 0) {
      throw new HttpError(403, 'Permission denied: Office Managers cannot delete vendors.');
    }

    // 5b. Sync invoices
    const invToInsert: any[] = [];
    const invToUpdate: Array<{ prev: any; next: any }> = [];
    const invToDeleteIds: string[] = [];

    if (Array.isArray(state.invoices)) {
      const existingInvs = await tx.select().from(invoices);
      const existingInvMap = new Map<string, any>(existingInvs.map((inv: any) => [inv.id, inv]));
      const newInvMap = new Map<string, any>(state.invoices.map((inv: any) => [inv.id, inv]));

      for (const inv of state.invoices) {
        const cleanInv = {
          id: inv.id,
          invoiceNo: inv.invoiceNo,
          month: inv.month,
          flatId: inv.flatId,
          flatNumber: inv.flatNumber,
          ownerName: inv.ownerName || '',
          isRented: Boolean(inv.isRented),
          maintenanceAmount: Number(inv.maintenanceAmount) || 0,
          parking2WAmount: Number(inv.parking2WAmount) || 0,
          totalAmount: Number(inv.totalAmount) || 0,
          paidAmount: Number(inv.paidAmount) || 0,
          status: inv.status || 'UNPAID',
          issueDate: inv.issueDate,
          dueDate: inv.dueDate,
          notes: inv.notes || '',
          timestamp: Number(inv.timestamp) || Date.now(),
        };
        const existingInv = existingInvMap.get(cleanInv.id);
        if (!existingInv) {
          invToInsert.push(cleanInv);
        } else if (
          existingInv.invoiceNo !== cleanInv.invoiceNo ||
          existingInv.ownerName !== cleanInv.ownerName ||
          Boolean(existingInv.isRented) !== cleanInv.isRented ||
          existingInv.maintenanceAmount !== cleanInv.maintenanceAmount ||
          existingInv.parking2WAmount !== cleanInv.parking2WAmount ||
          existingInv.totalAmount !== cleanInv.totalAmount ||
          existingInv.paidAmount !== cleanInv.paidAmount ||
          existingInv.status !== cleanInv.status ||
          (existingInv.notes || '') !== cleanInv.notes
        ) {
          invToUpdate.push({ prev: existingInv, next: cleanInv });
        }
      }

      for (const existingInv of existingInvs) {
        if (!newInvMap.has(existingInv.id)) {
          invToDeleteIds.push(existingInv.id);
        }
      }

      if (!isAdmin && invToDeleteIds.length > 0) {
        throw new HttpError(403, 'Permission denied: Office Managers cannot delete invoices.');
      }

      if (!isAdmin && lockMonth) {
        for (const inv of invToInsert) {
          if (inv.month <= lockMonth) {
            throw new HttpError(403, `Locked Period: Cannot generate invoice for locked month ${inv.month}.`);
          }
        }
        for (const { prev, next } of invToUpdate) {
          const isOnlyPaymentAllocation =
            hasFreshPostLockTransaction &&
            prev.maintenanceAmount === next.maintenanceAmount &&
            prev.parking2WAmount === next.parking2WAmount &&
            prev.totalAmount === next.totalAmount &&
            prev.ownerName === next.ownerName &&
            Boolean(prev.isRented) === next.isRented &&
            (prev.notes || '') === next.notes;
          if (!isOnlyPaymentAllocation && next.month <= lockMonth) {
            throw new HttpError(403, `Locked Period: Cannot modify invoice ${prev.invoiceNo} for locked month ${next.month}.`);
          }
        }
      }
    }

    // === ALL CHECKS PASSED — COMMIT MUTATIONS ===

    if (flatsToInsert.length > 0) {
      await tx.insert(flats).values(flatsToInsert);
    }
    for (const f of flatsToUpdate) {
      await tx.update(flats).set(f).where(eq(flats.id, f.id));
    }

    if (txToDeleteRows.length > 0) {
      await tx.delete(transactions).where(inArray(transactions.id, txToDeleteRows.map((r) => r.id)));
    }
    if (txToInsert.length > 0) {
      await tx.insert(transactions).values(txToInsert);
    }
    for (const item of txToUpdate) {
      await tx.update(transactions).set(item.data).where(eq(transactions.id, item.dbId));
    }

    if (frToInsert.length > 0) {
      await tx.insert(financialRecords).values(frToInsert);
    }
    for (const { next } of frToUpdate) {
      await tx.update(financialRecords).set(next).where(eq(financialRecords.id, next.id));
    }
    if (frToDeleteRows.length > 0) {
      await tx.delete(financialRecords).where(inArray(financialRecords.id, frToDeleteRows.map((r) => r.id)));
    }

    if (hbToInsert.length > 0) {
      await tx.insert(hallBookings).values(hbToInsert);
    }
    for (const { next } of hbToUpdate) {
      await tx.update(hallBookings).set(next).where(eq(hallBookings.id, next.id));
    }
    if (hbToDeleteRows.length > 0) {
      await tx.delete(hallBookings).where(inArray(hallBookings.id, hbToDeleteRows.map((h) => h.id)));
    }

    if (vToInsert.length > 0) {
      await tx.insert(vendors).values(vToInsert);
    }
    for (const v of vToUpdate) {
      await tx.update(vendors).set(v).where(eq(vendors.id, v.id));
    }
    if (vToDeleteIds.length > 0) {
      await tx.delete(vendors).where(inArray(vendors.id, vToDeleteIds));
    }

    if (invToInsert.length > 0) {
      await tx.insert(invoices).values(invToInsert);
    }
    for (const { next } of invToUpdate) {
      await tx.update(invoices).set(next).where(eq(invoices.id, next.id));
    }
    if (invToDeleteIds.length > 0) {
      await tx.delete(invoices).where(inArray(invoices.id, invToDeleteIds));
    }

    // 6. Metadata & Billing Settings
    const metaPayload = {
      lastReceiptNo: state.lastReceiptNo || 0,
      lastUpdated: Date.now(),
      parking2WRate: nextRate,
      parking2WEffectiveMonth: nextEff,
      invoiceStartMonth: nextInvStart,
      lastInvoiceSeq: Number(state.billingSettings?.lastInvoiceSeq ?? existingMeta[0]?.lastInvoiceSeq ?? 0),
      lockBeforeDate: nextLockDate,
    };
    if (existingMeta.length === 0) {
      await tx.insert(appStateMetadata).values([{ id: 1, ...metaPayload }]);
    } else {
      await tx.update(appStateMetadata).set(metaPayload).where(eq(appStateMetadata.id, 1));
    }

    // === GENERATE COMPACT AUDIT LOGS ===
    if (flatsToUpdate.length > 0) {
      if (flatsToUpdate.length <= 3) {
        for (const f of flatsToUpdate) {
          auditEntries.push({
            action: 'UPDATE',
            entityType: 'FLAT',
            entityId: f.id,
            summary: `Updated Flat ${f.flatNumber} (${f.ownerName}${f.parking2WActive ? ', 2W Active' : ''})`,
          });
        }
      } else {
        auditEntries.push({
          action: 'BULK_UPDATE',
          entityType: 'FLAT',
          summary: `Bulk updated ${flatsToUpdate.length} flat records`,
        });
      }
    }

    if (txToInsert.length > 0) {
      if (txToInsert.length <= 5) {
        for (const t of txToInsert) {
          auditEntries.push({
            action: 'CREATE',
            entityType: 'RECEIPT',
            entityId: String(t.receiptNo),
            summary: `Issued Receipt #${t.receiptNo} for ${t.flatNumber} — Rs. ${t.amount} (${t.paymentMode || 'CASH'}, ${t.date})`,
          });
        }
      } else {
        auditEntries.push({
          action: 'IMPORT',
          entityType: 'RECEIPT',
          summary: `Added ${txToInsert.length} receipts`,
        });
      }
    }
    for (const item of txToUpdate) {
      auditEntries.push({
        action: 'UPDATE',
        entityType: 'RECEIPT',
        entityId: String(item.data.receiptNo),
        summary: `Edited Receipt #${item.data.receiptNo} (${item.data.flatNumber}) — Rs. ${item.data.amount} (${item.data.date})`,
      });
    }
    if (txToDeleteRows.length > 0) {
      if (txToDeleteRows.length <= 5) {
        for (const d of txToDeleteRows) {
          auditEntries.push({
            action: 'DELETE',
            entityType: 'RECEIPT',
            entityId: String(d.receiptNo),
            summary: `Deleted Receipt #${d.receiptNo} (${d.flatNumber}) — Rs. ${d.amount} (${d.date})`,
          });
        }
      } else {
        auditEntries.push({
          action: 'DELETE',
          entityType: 'RECEIPT',
          summary: `Deleted ${txToDeleteRows.length} receipts`,
        });
      }
    }

    if (frToInsert.length > 0) {
      if (frToInsert.length <= 5) {
        for (const r of frToInsert) {
          auditEntries.push({
            action: 'CREATE',
            entityType: 'FINANCE',
            entityId: r.id,
            summary: `Added ${r.type}: ${r.category} — Rs. ${r.amount} (${r.paymentMode}, ${r.date})`,
          });
        }
      } else {
        auditEntries.push({
          action: 'IMPORT',
          entityType: 'FINANCE',
          summary: `Added ${frToInsert.length} finance records`,
        });
      }
    }
    for (const { next } of frToUpdate) {
      auditEntries.push({
        action: 'UPDATE',
        entityType: 'FINANCE',
        entityId: next.id,
        summary: `Updated ${next.type}: ${next.category} — Rs. ${next.amount} (${next.date})`,
      });
    }
    if (frToDeleteRows.length > 0) {
      if (frToDeleteRows.length <= 5) {
        for (const d of frToDeleteRows) {
          auditEntries.push({
            action: 'DELETE',
            entityType: 'FINANCE',
            entityId: d.id,
            summary: `Deleted ${d.type}: ${d.category} — Rs. ${d.amount} (${d.date})`,
          });
        }
      } else {
        auditEntries.push({
          action: 'DELETE',
          entityType: 'FINANCE',
          summary: `Deleted ${frToDeleteRows.length} finance records`,
        });
      }
    }

    for (const h of hbToInsert) {
      auditEntries.push({
        action: 'CREATE',
        entityType: 'HALL',
        entityId: h.id,
        summary: `Added ${h.hallType} Hall Booking for ${h.flatNumber} on ${h.bookingDate} (Rs. ${h.amount})`,
      });
    }
    for (const { next } of hbToUpdate) {
      auditEntries.push({
        action: 'UPDATE',
        entityType: 'HALL',
        entityId: next.id,
        summary: `Updated ${next.hallType} Hall Booking for ${next.flatNumber} on ${next.bookingDate}`,
      });
    }
    for (const d of hbToDeleteRows) {
      auditEntries.push({
        action: 'DELETE',
        entityType: 'HALL',
        entityId: d.id,
        summary: `Deleted ${d.hallType} Hall Booking for ${d.flatNumber} (${d.bookingDate})`,
      });
    }

    for (const v of vToInsert) {
      auditEntries.push({
        action: 'CREATE',
        entityType: 'VENDOR',
        entityId: v.id,
        summary: `Added Vendor "${v.name}" (${v.category})`,
      });
    }
    for (const v of vToUpdate) {
      auditEntries.push({
        action: 'UPDATE',
        entityType: 'VENDOR',
        entityId: v.id,
        summary: `Updated Vendor "${v.name}"`,
      });
    }
    if (vToDeleteIds.length > 0) {
      auditEntries.push({
        action: 'DELETE',
        entityType: 'VENDOR',
        summary: `Deleted ${vToDeleteIds.length} vendor(s)`,
      });
    }

    if (invToInsert.length > 0) {
      const sampleMonth = invToInsert[0]?.month || '';
      auditEntries.push({
        action: 'GENERATE_INVOICES',
        entityType: 'INVOICE',
        entityId: sampleMonth,
        summary: `Generated ${invToInsert.length} invoice(s) for ${sampleMonth}`,
      });
    }
    for (const { prev, next } of invToUpdate) {
      // Log manual invoice edits (avoid duplicate noise when paid by new receipt unless balance edit)
      if (prev.maintenanceAmount !== next.maintenanceAmount || prev.parking2WAmount !== next.parking2WAmount || prev.notes !== next.notes) {
        auditEntries.push({
          action: 'UPDATE',
          entityType: 'INVOICE',
          entityId: next.invoiceNo,
          summary: `Updated Invoice ${next.invoiceNo} (${next.flatNumber}) -> Rs. ${next.totalAmount}`,
        });
      }
    }

    for (const logItem of auditEntries.slice(0, 25)) {
      await writeActivityLog(tx, actor, logItem);
    }
  });
}

async function processSaveQueue() {
  if (isSaving || saveQueue.length === 0) return;

  isSaving = true;
  const item = saveQueue.shift()!;

  try {
    await performDbSave(item.state, item.user);
    item.resolve({ success: true });
  } catch (error) {
    console.error('Error in performDbSave:', error);
    item.reject(error);
  } finally {
    isSaving = false;
    if (saveQueue.length > 0) {
      processSaveQueue();
    }
  }
}

app.post('/api/save', requireAuth, requireRole(['ADMIN', 'MANAGER']), (req: AuthedRequest, res) => {
  const state = req.body;
  if (!state || !Array.isArray(state.flats) || state.flats.length === 0) {
    return res.status(400).json({ error: 'Invalid state payload: flats array required' });
  }

  saveQueue.push({
    state,
    user: req.authUser!,
    resolve: (val) => res.json(val),
    reject: (err) => {
      const status = err instanceof HttpError ? err.status : 500;
      res.status(status).json({ error: err?.message || 'Failed to save state' });
    },
  });

  processSaveQueue();
});

app.get('/api/restore-point', requireAuth, requireRole(['ADMIN']), (_req, res) => {
  const backupPath = path.join(process.cwd(), 'backups', 'restore_point_db_pre_2027.json');
  if (!fs.existsSync(backupPath)) {
    return res.status(404).json({ error: 'Pre-2027 restore point file not found' });
  }
  res.setHeader('Content-Disposition', 'attachment; filename="restore_point_pre_parking_2027.json"');
  res.setHeader('Content-Type', 'application/json');
  res.sendFile(backupPath);
});

async function startServer() {
  await ensureInitOnce();
  const isBundledServer = Boolean(process.argv[1]?.endsWith('server.cjs') || process.argv[1]?.endsWith('server.js'));
  const isProduction = process.env.NODE_ENV === 'production' || (process.env.NODE_ENV !== 'development' && isBundledServer);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*all', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = isProduction && process.env.PORT ? Number(process.env.PORT) : 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT} (production=${isProduction})`);
  });
}

startServer();
