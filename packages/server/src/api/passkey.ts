import { Hono } from 'hono';
import { setCookie } from 'hono/cookie';
import { randomBytes, randomUUID } from 'crypto';
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';
import type {
  RegistrationResponseJSON,
  AuthenticationResponseJSON,
  AuthenticatorTransportFuture,
} from '@simplewebauthn/server';
import { collections } from '../lib/firestore.js';
import { authMiddleware } from '../lib/auth.js';
import type { AppVariables } from '../lib/types.js';
import type { Credential, Session } from '@tldl/shared';

const app = new Hono<{ Variables: AppVariables }>();

const SESSION_MAX_AGE = 30 * 24 * 60 * 60; // 30 days in seconds

function getRpId(): string {
  const appUrl = process.env.APP_BASE_URL || 'http://localhost:8080';
  return new URL(appUrl).hostname;
}

function getOrigin(): string {
  return process.env.APP_BASE_URL || 'http://localhost:8080';
}

// In-memory challenge store (keyed by challengeToken UUID)
interface ChallengeEntry {
  challenge: string;
  userId?: string;
  expiresAt: number;
}

const challengeStore = new Map<string, ChallengeEntry>();

// Prune expired challenges every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of challengeStore.entries()) {
    if (entry.expiresAt < now) challengeStore.delete(key);
  }
}, 5 * 60 * 1000);

// AAGUID → provider name/icon registry (loaded once at startup)
let aaguids: Record<string, { name: string; icon_light?: string }> = {};

fetch(
  'https://raw.githubusercontent.com/passkeydeveloper/passkey-authenticator-aaguids/refs/heads/main/combined_aaguid.json',
)
  .then((r) => r.json())
  .then((data: typeof aaguids) => {
    aaguids = data;
  })
  .catch(() => console.warn('TLDL: Failed to load AAGUID registry'));

// ─── Registration ─────────────────────────────────────────────────────────────

// POST /register/options — Generate registration options (requires auth)
app.post('/register/options', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const user = c.get('user');
  const body = await c.req.json<{ promotion?: boolean }>().catch(() => ({ promotion: false }));

  // Fetch existing credentials to prevent duplicate registrations
  const existingSnap = await collections.credentials.where('userId', '==', userId).get();
  const excludeCredentials = existingSnap.docs.map((doc) => {
    const cred = doc.data() as Credential;
    return { id: cred.id, transports: cred.transports as AuthenticatorTransportFuture[] };
  });

  // Ensure the user has a stable WebAuthn user handle
  let passkeyUserId = user.passkeyUserId;
  if (!passkeyUserId) {
    passkeyUserId = isoBase64URL.fromBuffer(randomBytes(32));
    await collections.users.doc(userId).update({ passkeyUserId });
  }

  const options = await generateRegistrationOptions({
    rpName: 'TLDL',
    rpID: getRpId(),
    userID: isoBase64URL.toBuffer(passkeyUserId),
    userName: user.email,
    userDisplayName: user.email,
    excludeCredentials,
    authenticatorSelection: {
      residentKey: 'required',
      userVerification: 'preferred',
      // 'platform' only for promotion flows; omit on management page to allow security keys
      ...(body.promotion ? { authenticatorAttachment: 'platform' } : {}),
    },
  });

  const challengeToken = randomUUID();
  challengeStore.set(challengeToken, {
    challenge: options.challenge,
    userId,
    expiresAt: Date.now() + 5 * 60 * 1000,
  });

  return c.json({ ...options, challengeToken });
});

// POST /register/verify — Verify registration response (requires auth)
app.post('/register/verify', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const body = await c
    .req
    .json<{ challengeToken: string; response: RegistrationResponseJSON }>();

  const entry = challengeStore.get(body.challengeToken);
  if (!entry || entry.expiresAt < Date.now() || entry.userId !== userId) {
    return c.json({ error: 'Invalid or expired challenge' }, 400);
  }
  challengeStore.delete(body.challengeToken);

  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response: body.response,
      expectedChallenge: entry.challenge,
      expectedOrigin: getOrigin(),
      expectedRPID: getRpId(),
      requireUserVerification: false,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Verification failed';
    return c.json({ error: message }, 400);
  }

  if (!verification.verified || !verification.registrationInfo) {
    return c.json({ error: 'Verification failed' }, 400);
  }

  const { credential, aaguid, credentialDeviceType, credentialBackedUp, credentialType } =
    verification.registrationInfo;

  // Resolve provider name and icon from AAGUID registry
  let name = 'Unknown passkey provider';
  let providerIcon: string | undefined;
  if (aaguid && aaguid !== '00000000-0000-0000-0000-000000000000') {
    const provider = aaguids[aaguid];
    name = provider?.name ?? 'Unknown passkey provider';
    providerIcon = provider?.icon_light;
  }

  const user = c.get('user');
  const newCred: Credential = {
    id: credential.id,
    userId,
    passkeyUserId: user.passkeyUserId!,
    credentialPublicKey: isoBase64URL.fromBuffer(credential.publicKey),
    credentialType,
    credentialDeviceType,
    credentialBackedUp,
    aaguid: aaguid ?? '00000000-0000-0000-0000-000000000000',
    counter: credential.counter,
    transports: credential.transports ?? [],
    name,
    providerIcon,
    registeredAt: Date.now(),
  };

  await collections.credentials.doc(credential.id).set(newCred);
  return c.json({ verified: true, name });
});

// ─── Authentication ───────────────────────────────────────────────────────────

// POST /login/options — Generate authentication options (no auth required)
app.post('/login/options', async (c) => {
  const options = await generateAuthenticationOptions({
    rpID: getRpId(),
    allowCredentials: [], // empty → discoverable credentials
    userVerification: 'preferred',
  });

  const challengeToken = randomUUID();
  challengeStore.set(challengeToken, {
    challenge: options.challenge,
    expiresAt: Date.now() + 5 * 60 * 1000,
  });

  return c.json({ ...options, challengeToken });
});

// POST /login/verify — Verify authentication response and issue session (no auth required)
app.post('/login/verify', async (c) => {
  const body = await c
    .req
    .json<{ challengeToken: string; response: AuthenticationResponseJSON }>();

  const entry = challengeStore.get(body.challengeToken);
  if (!entry || entry.expiresAt < Date.now()) {
    return c.json({ error: 'Invalid or expired challenge' }, 400);
  }
  challengeStore.delete(body.challengeToken);

  // Look up the stored credential by ID
  const credDoc = await collections.credentials.doc(body.response.id).get();
  if (!credDoc.exists) {
    // Return 404 so the client can call signalUnknownCredential()
    return c.json({ error: 'Credential not found' }, 404);
  }

  const storedCred = credDoc.data() as Credential;

  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response: body.response,
      expectedChallenge: entry.challenge,
      expectedOrigin: getOrigin(),
      expectedRPID: getRpId(),
      credential: {
        id: storedCred.id,
        publicKey: isoBase64URL.toBuffer(storedCred.credentialPublicKey),
        counter: storedCred.counter,
        transports: storedCred.transports as AuthenticatorTransportFuture[],
      },
      requireUserVerification: false,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Verification failed';
    return c.json({ error: message }, 400);
  }

  if (!verification.verified) {
    return c.json({ error: 'Verification failed' }, 400);
  }

  // Update counter and last-used timestamp to guard against replay attacks
  await collections.credentials.doc(storedCred.id).update({
    counter: verification.authenticationInfo.newCounter,
    lastUsedAt: Date.now(),
  });

  // Create a new session for the authenticated user
  const sessionToken = randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_MAX_AGE * 1000);

  const session: Session = {
    sessionToken,
    userId: storedCred.userId,
    createdAt: now,
    expiresAt,
  };
  await collections.sessions.doc(sessionToken).set(session);

  const isProduction = process.env.NODE_ENV === 'production';
  setCookie(c, 'session', sessionToken, {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'Lax',
    maxAge: SESSION_MAX_AGE,
    path: '/',
  });

  return c.json({ sessionToken });
});

// ─── Management ───────────────────────────────────────────────────────────────

// GET /credentials — List all passkeys for the authenticated user
app.get('/credentials', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const user = c.get('user');

  const snap = await collections.credentials.where('userId', '==', userId).get();
  const credentials = snap.docs.map((doc) => {
    const cred = doc.data() as Credential;
    return {
      id: cred.id,
      name: cred.name,
      providerIcon: cred.providerIcon,
      registeredAt: cred.registeredAt,
      lastUsedAt: cred.lastUsedAt,
    };
  });

  return c.json({
    passkeyUserId: user.passkeyUserId ?? null,
    email: user.email,
    credentials,
  });
});

// PUT /credentials/:credentialId — Rename a passkey
app.put('/credentials/:credentialId', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const credentialId = c.req.param('credentialId');
  const body = await c.req.json<{ name: string }>();

  const name = body.name?.trim();
  if (!name) {
    return c.json({ error: 'Name is required' }, 400);
  }

  const credDoc = await collections.credentials.doc(credentialId).get();
  if (!credDoc.exists || (credDoc.data() as Credential).userId !== userId) {
    return c.json({ error: 'Credential not found' }, 404);
  }

  await collections.credentials.doc(credentialId).update({ name });
  return c.json({ id: credentialId, name });
});

// DELETE /credentials/:credentialId — Delete a passkey
app.delete('/credentials/:credentialId', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const credentialId = c.req.param('credentialId');

  const credDoc = await collections.credentials.doc(credentialId).get();
  if (!credDoc.exists || (credDoc.data() as Credential).userId !== userId) {
    return c.json({ error: 'Credential not found' }, 404);
  }

  await collections.credentials.doc(credentialId).delete();
  return c.json({ success: true });
});

export { app as passkeyRoutes };
