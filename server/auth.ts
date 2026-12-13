import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getAdminPasswordHash, setAdminPasswordHashOnce } from './store.ts';

const EPHEMERAL_SIGNING_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  return process.env.SESSION_SECRET?.trim() || EPHEMERAL_SIGNING_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export interface SessionPayload {
  sub: string;
  role: 'seller';
  exp: number;
}

export function issueSessionToken(subject = 'seller'): { token: string; expiresAt: string } {
  const exp = Date.now() + 12 * 60 * 60 * 1000;
  const payload: SessionPayload = { sub: subject, role: 'seller', exp };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');
  return {
    token: `${encodedPayload}.${signature}`,
    expiresAt: new Date(exp).toISOString(),
  };
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');

  if (!safeCompareStrings(signature, expectedSig)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf-8')) as SessionPayload;
    if (!payload.exp || payload.exp < Date.now() || payload.role !== 'seller') {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export async function getAuthStatus(): Promise<{
  setupRequired: boolean;
  envOverrideActive: boolean;
}> {
  const envPass = process.env.SELLER_ADMIN_PASSWORD?.trim();
  if (envPass) {
    return { setupRequired: false, envOverrideActive: true };
  }
  const claimedHash = await getAdminPasswordHash();
  return { setupRequired: !claimedHash, envOverrideActive: false };
}

export async function claimInitialAdminPassword(password: string): Promise<boolean> {
  const envPass = process.env.SELLER_ADMIN_PASSWORD?.trim();
  if (envPass) {
    return false;
  }
  const hash = hashPassword(password);
  return setAdminPasswordHashOnce(hash);
}

export async function verifySellerLogin(password: string): Promise<boolean> {
  const envPass = process.env.SELLER_ADMIN_PASSWORD?.trim();
  if (envPass) {
    return safeCompareStrings(password, envPass);
  }
  const claimedHash = await getAdminPasswordHash();
  if (!claimedHash) {
    return false;
  }
  return verifyPasswordHash(password, claimedHash);
}

export interface AuthenticatedRequest extends Request {
  sellerActor?: string;
  rawBody?: Buffer;
}

export function requireSellerAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  req.sellerActor = payload.sub;
  next();
}

export function verifyWhatsAppWebhookSignature(
  rawBody: Buffer | undefined,
  signatureHeader: string | undefined,
): { valid: boolean; reason?: string } {
  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim();
  if (!appSecret) {
    return { valid: false, reason: 'WHATSAPP_APP_SECRET is not configured on the server.' };
  }
  if (!rawBody || !signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return { valid: false, reason: 'Missing X-Hub-Signature-256 header or body.' };
  }
  const receivedHex = signatureHeader.slice('sha256='.length).trim();
  const expectedHex = crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  const valid = safeCompareStrings(receivedHex, expectedHex);
  return valid ? { valid: true } : { valid: false, reason: 'Invalid webhook signature.' };
}

export function verifyN8nSharedSecret(headerValue: string | undefined): boolean {
  const configured = process.env.N8N_API_SHARED_SECRET?.trim();
  if (!configured) {
    return false;
  }
  if (!headerValue) {
    return false;
  }
  return safeCompareStrings(headerValue.trim(), configured);
}
