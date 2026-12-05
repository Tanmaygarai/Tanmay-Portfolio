import crypto from 'node:crypto';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import nodemailer from 'nodemailer';

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

const ALLOWED_ADMIN_EMAILS = new Set([
  'garai.com2006@gmail.com',
  'tgarai603@gmail.com',
]);

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const SEND_COOLDOWN_MS = 30 * 1000;
const SEND_WINDOW_MS = 15 * 60 * 1000;
const MAX_SENDS_PER_WINDOW = 5;
const MAX_VERIFY_ATTEMPTS = 5;

function resolveSigningSecret(): string {
  const explicit = process.env.OTP_SECRET?.trim();
  if (explicit) {
    return explicit;
  }
  const appPass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');
  if (appPass) {
    return crypto
      .createHmac('sha256', appPass)
      .update('portfolio-otp-signing-key-v1')
      .digest('hex');
  }
  return crypto.randomBytes(32).toString('hex');
}

const SIGNING_SECRET = resolveSigningSecret();

function resolveFirebaseProjectId(): string {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        projectId?: unknown;
      };
      if (typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
        return parsed.projectId.trim();
      }
    }
  } catch {
    // Fallback to known project ID
  }
  return 'student-vault-3cccd';
}

const FIREBASE_PROJECT_ID = resolveFirebaseProjectId();

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

const sendHistory = new Map<string, number[]>();
const usedNonces = new Map<string, number>();
const verifyAttempts = new Map<string, number>();

function pruneMaps(now: number): void {
  for (const [nonce, exp] of usedNonces.entries()) {
    if (exp <= now) {
      usedNonces.delete(nonce);
      verifyAttempts.delete(nonce);
    }
  }
  for (const [uid, timestamps] of sendHistory.entries()) {
    const recent = timestamps.filter((ts) => now - ts < SEND_WINDOW_MS);
    if (recent.length === 0) {
      sendHistory.delete(uid);
    } else {
      sendHistory.set(uid, recent);
    }
  }
}

function sendJson(res: ServerResponse, statusCode: number, body: Record<string, unknown>): void {
  const payload = JSON.stringify(body);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(payload);
}

async function readJsonBody(req: IncomingMessage & { body?: unknown }): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    const parsed = JSON.parse(req.body);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    req.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > 16 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        if (!raw) {
          resolve({});
          return;
        }
        const parsed = JSON.parse(raw);
        resolve(
          parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : {}
        );
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }

  const response = await fetch(GOOGLE_CERTS_URL);
  if (!response.ok) {
    throw new Error('Could not fetch Firebase verification certificates.');
  }

  const cacheControl = response.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await response.json()) as Record<string, string>;
  certsExpiresAt = now + Math.max(60, maxAgeSec) * 1000;
  return cachedCerts;
}

interface VerifiedFirebaseAdmin {
  uid: string;
  email: string;
}

async function verifyFirebaseAdminBearer(
  req: IncomingMessage
): Promise<VerifiedFirebaseAdmin> {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    throw new Error('Missing Firebase authorization token.');
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed authorization token.');
  }

  const [headerB64, payloadB64, sigB64] = parts;
  let header: { alg?: unknown; kid?: unknown };
  let payload: {
    aud?: unknown;
    iss?: unknown;
    sub?: unknown;
    exp?: unknown;
    iat?: unknown;
    auth_time?: unknown;
    email?: unknown;
    email_verified?: unknown;
  };

  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    throw new Error('Invalid authorization token encoding.');
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new Error('Unsupported token signature algorithm.');
  }

  let certs = await getGooglePublicCerts();
  let certPem = certs[header.kid];
  if (!certPem) {
    certsExpiresAt = 0;
    certs = await getGooglePublicCerts();
    certPem = certs[header.kid];
  }
  if (!certPem) {
    throw new Error('Unknown signing key.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signature = Buffer.from(sigB64, 'base64url');
  if (!verifier.verify(certPem, signature)) {
    throw new Error('Invalid token signature.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIss = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
  if (payload.aud !== FIREBASE_PROJECT_ID || payload.iss !== expectedIss) {
    throw new Error('Token project mismatch.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 30) {
    throw new Error('Session expired. Please sign in with Google again.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 60) {
    throw new Error('Invalid token issued-at timestamp.');
  }
  if (typeof payload.sub !== 'string' || !payload.sub.trim() || payload.sub.length > 128) {
    throw new Error('Invalid user subject.');
  }
  if (payload.email_verified !== true || typeof payload.email !== 'string') {
    throw new Error('Verified Google email is required.');
  }

  const email = payload.email.trim().toLowerCase();
  if (!ALLOWED_ADMIN_EMAILS.has(email)) {
    throw new Error('Access restricted to the portfolio owner account.');
  }

  return { uid: payload.sub.trim(), email };
}

function signData(dataB64: string): string {
  return crypto.createHmac('sha256', SIGNING_SECRET).update(dataB64).digest('base64url');
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function computeOtpDigest(
  uid: string,
  email: string,
  otp: string,
  nonce: string,
  exp: number
): string {
  return crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(`otp:${uid}:${email}:${otp}:${nonce}:${exp}`)
    .digest('base64url');
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) {
    return email;
  }
  if (local.length <= 2) {
    return `${local[0] || '*'}*@${domain}`;
  }
  return `${local.slice(0, 2)}${'*'.repeat(Math.min(6, local.length - 2))}@${domain}`;
}

export async function handleSendOtp(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  let adminUser: VerifiedFirebaseAdmin;
  try {
    adminUser = await verifyFirebaseAdminBearer(req);
  } catch (error) {
    sendJson(res, 401, {
      error: error instanceof Error ? error.message : 'Unauthorized.',
    });
    return;
  }

  const now = Date.now();
  pruneMaps(now);

  const history = sendHistory.get(adminUser.uid) ?? [];
  const lastSentAt = history[history.length - 1] ?? 0;
  const remainingCooldownSec = Math.ceil((SEND_COOLDOWN_MS - (now - lastSentAt)) / 1000);
  if (remainingCooldownSec > 0) {
    sendJson(res, 429, {
      error: `Please wait ${remainingCooldownSec}s before requesting another OTP.`,
    });
    return;
  }
  if (history.length >= MAX_SENDS_PER_WINDOW) {
    sendJson(res, 429, {
      error: 'Too many OTP requests. Please wait a few minutes and try again.',
    });
    return;
  }

  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailAppPass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');
  if (!gmailUser || !gmailAppPass) {
    const missing = [
      !gmailUser ? 'GMAIL_USER' : null,
      !gmailAppPass ? 'GMAIL_APP_PASSWORD' : null,
    ].filter(Boolean);
    sendJson(res, 503, {
      configured: false,
      error: `Server missing ${missing.join(' & ')}. Add in Vercel Environment Variables (then Redeploy) or AI Studio Secrets.`,
    });
    return;
  }

  const otp = String(crypto.randomInt(100000, 1000000));
  const nonce = crypto.randomBytes(16).toString('base64url');
  const exp = now + OTP_TTL_MS;
  const otpHash = computeOtpDigest(adminUser.uid, adminUser.email, otp, nonce, exp);

  const challengePayloadB64 = Buffer.from(
    JSON.stringify({
      uid: adminUser.uid,
      email: adminUser.email,
      nonce,
      exp,
      otpHash,
    }),
    'utf8'
  ).toString('base64url');

  const challengeToken = `${challengePayloadB64}.${signData(challengePayloadB64)}`;

  try {
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: gmailUser,
        pass: gmailAppPass,
      },
    });

    await transporter.sendMail({
      from: `"Tanmay Garai Portfolio" <${gmailUser}>`,
      to: adminUser.email,
      subject: `${otp} is your Admin Panel OTP`,
      text: `Your 6-digit Admin Panel verification code is ${otp}. It expires in 5 minutes. If you did not request this, you can safely ignore this email.`,
      html: `
        <div style="font-family:Inter,Arial,sans-serif;max-width:460px;margin:0 auto;padding:24px;border:1px solid #E2E8F0;border-radius:14px;color:#0F172A;background:#FFFFFF;">
          <p style="margin:0 0 8px;font-size:13px;color:#475569;">Portfolio Admin Panel</p>
          <h2 style="margin:0 0 16px;font-size:20px;">Your Verification Code</h2>
          <div style="font-size:32px;font-weight:700;letter-spacing:8px;padding:16px 20px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;text-align:center;color:#2563EB;">
            ${otp}
          </div>
          <p style="margin:16px 0 0;font-size:14px;color:#475569;line-height:1.5;">
            Enter this 6-digit code in the Admin Panel dialog to verify your identity. This code expires in <strong>5 minutes</strong>.
          </p>
        </div>
      `,
    });

    history.push(now);
    sendHistory.set(adminUser.uid, history);

    sendJson(res, 200, {
      challengeToken,
      expiresInSec: Math.floor(OTP_TTL_MS / 1000),
      maskedEmail: maskEmail(adminUser.email),
    });
  } catch (error) {
    console.error('Failed to send Gmail OTP:', error instanceof Error ? error.message : error);
    sendJson(res, 502, {
      error:
        'Could not send OTP email. Check that GMAIL_USER and your 16-character Gmail App Password are valid.',
    });
  }
}

export async function handleVerifyOtp(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  let adminUser: VerifiedFirebaseAdmin;
  try {
    adminUser = await verifyFirebaseAdminBearer(req);
  } catch (error) {
    sendJson(res, 401, {
      error: error instanceof Error ? error.message : 'Unauthorized.',
    });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch (error) {
    sendJson(res, 400, {
      error: error instanceof Error ? error.message : 'Invalid request body.',
    });
    return;
  }

  const rawOtp = typeof body.otp === 'string' ? body.otp.trim() : '';
  const challengeToken = typeof body.challengeToken === 'string' ? body.challengeToken.trim() : '';

  if (!/^\d{6}$/.test(rawOtp)) {
    sendJson(res, 400, { error: 'Please enter a valid 6-digit OTP code.' });
    return;
  }
  if (!challengeToken || challengeToken.length > 2048 || !challengeToken.includes('.')) {
    sendJson(res, 400, { error: 'Missing or invalid OTP session. Please request a new OTP.' });
    return;
  }

  const [payloadB64, providedSig] = challengeToken.split('.');
  if (!payloadB64 || !providedSig) {
    sendJson(res, 400, { error: 'Malformed OTP challenge token.' });
    return;
  }

  const expectedSig = signData(payloadB64);
  if (!safeEqualStrings(providedSig, expectedSig)) {
    sendJson(res, 400, { error: 'Invalid or expired OTP challenge. Please request a new OTP.' });
    return;
  }

  let parsed: {
    uid?: unknown;
    email?: unknown;
    nonce?: unknown;
    exp?: unknown;
    otpHash?: unknown;
  };
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    sendJson(res, 400, { error: 'Malformed OTP payload.' });
    return;
  }

  const now = Date.now();
  pruneMaps(now);

  if (
    typeof parsed.uid !== 'string' ||
    typeof parsed.email !== 'string' ||
    typeof parsed.nonce !== 'string' ||
    typeof parsed.exp !== 'number' ||
    typeof parsed.otpHash !== 'string'
  ) {
    sendJson(res, 400, { error: 'Invalid OTP payload.' });
    return;
  }

  if (parsed.exp <= now) {
    sendJson(res, 400, { error: 'OTP expired. Please request a new 6-digit code.' });
    return;
  }
  if (parsed.uid !== adminUser.uid || parsed.email !== adminUser.email) {
    sendJson(res, 403, { error: 'This OTP belongs to a different account.' });
    return;
  }
  if (usedNonces.has(parsed.nonce)) {
    sendJson(res, 400, { error: 'This OTP has already been used. Please request a new code.' });
    return;
  }

  const attempts = verifyAttempts.get(parsed.nonce) ?? 0;
  if (attempts >= MAX_VERIFY_ATTEMPTS) {
    sendJson(res, 429, { error: 'Too many wrong attempts. Please request a new OTP.' });
    return;
  }

  const candidateHash = computeOtpDigest(
    adminUser.uid,
    adminUser.email,
    rawOtp,
    parsed.nonce,
    parsed.exp
  );

  if (!safeEqualStrings(candidateHash, parsed.otpHash)) {
    verifyAttempts.set(parsed.nonce, attempts + 1);
    const remaining = MAX_VERIFY_ATTEMPTS - (attempts + 1);
    sendJson(res, 401, {
      error:
        remaining > 0
          ? `Incorrect OTP. ${remaining} attempt${remaining === 1 ? '' : 's'} left.`
          : 'Too many wrong attempts. Please request a new OTP.',
    });
    return;
  }

  usedNonces.set(parsed.nonce, parsed.exp);
  verifyAttempts.delete(parsed.nonce);

  const sessionExpiresAt = now + OTP_SESSION_TTL_MS;
  const sessionB64 = Buffer.from(
    JSON.stringify({
      uid: adminUser.uid,
      email: adminUser.email,
      exp: sessionExpiresAt,
    }),
    'utf8'
  ).toString('base64url');
  const otpSessionToken = `${sessionB64}.${signData(sessionB64)}`;

  sendJson(res, 200, {
    verified: true,
    otpSessionToken,
    expiresAt: sessionExpiresAt,
  });
}
