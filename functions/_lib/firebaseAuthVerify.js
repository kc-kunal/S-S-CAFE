// Pure Web Crypto Firebase Auth ID Token verifier for Cloudflare Pages Functions
import {
  getGoogleAccessToken,
  getServiceAccountConfig,
  firestoreGetDoc,
  isSafeCafeId
} from './firestoreAdmin.js';

const FIREBASE_JWK_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

let cachedJwks = { keysByKid: {}, expiresAt: 0 };

const base64UrlDecodeToUint8Array = (b64Url) => {
  const padded = String(b64Url || '')
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(String(b64Url || '').length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};

const base64UrlDecodeJson = (b64Url) => {
  try {
    const bytes = base64UrlDecodeToUint8Array(b64Url);
    const str = new TextDecoder().decode(bytes);
    return JSON.parse(str);
  } catch {
    const err = new Error('INVALID_TOKEN_FORMAT');
    err.status = 401;
    throw err;
  }
};

const getFirebasePublicKeys = async () => {
  const nowSec = Math.floor(Date.now() / 1000);
  if (cachedJwks.expiresAt > nowSec + 30 && Object.keys(cachedJwks.keysByKid).length > 0) {
    return cachedJwks.keysByKid;
  }

  const res = await fetch(FIREBASE_JWK_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase public keys (${res.status})`);
  }

  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;

  const data = await res.json();
  const keysByKid = {};
  for (const jwk of data?.keys || []) {
    if (jwk?.kid && jwk?.kty === 'RSA') {
      keysByKid[jwk.kid] = await crypto.subtle.importKey(
        'jwk',
        jwk,
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify']
      );
    }
  }

  cachedJwks = { keysByKid, expiresAt: nowSec + ttlSec };
  return keysByKid;
};

export const verifyFirebaseIdToken = async (request, env = {}) => {
  const authHeader = request.headers.get('Authorization') || request.headers.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]) {
    throw new Error('MISSING_TOKEN');
  }

  const token = match[1].trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('INVALID_TOKEN_FORMAT');
  }

  const header = base64UrlDecodeJson(parts[0]);
  const payload = base64UrlDecodeJson(parts[1]);

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('INVALID_TOKEN_HEADER');
  }

  const creds = getServiceAccountConfig(env);
  const projectId = creds?.projectId || String(env.FIREBASE_PROJECT_ID || env.VITE_FIREBASE_PROJECT_ID || '').trim();
  if (!projectId) {
    throw new Error('SERVER_ADMIN_NOT_CONFIGURED');
  }

  const keysByKid = await getFirebasePublicKeys();
  const cryptoKey = keysByKid[header.kid];
  if (!cryptoKey) {
    throw new Error('UNKNOWN_TOKEN_KID');
  }

  const signingInput = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const signature = base64UrlDecodeToUint8Array(parts[2]);

  const verified = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signature,
    signingInput
  );
  if (!verified) {
    throw new Error('INVALID_TOKEN_SIGNATURE');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;

  if (payload.aud !== projectId || payload.iss !== expectedIssuer) {
    throw new Error('INVALID_TOKEN_CLAIMS');
  }
  if (typeof payload.sub !== 'string' || !payload.sub.trim()) {
    throw new Error('INVALID_TOKEN_SUB');
  }
  if (Number(payload.exp || 0) <= nowSec) {
    throw new Error('TOKEN_EXPIRED');
  }
  if (Number(payload.iat || 0) > nowSec + 300) {
    throw new Error('INVALID_TOKEN_IAT');
  }

  return {
    uid: payload.sub,
    email: payload.email || '',
    claims: payload,
    projectId
  };
};

export const requireSuperAdmin = async (context) => {
  const user = await verifyFirebaseIdToken(context.request, context.env);
  const configuredUid = String(context.env?.VITE_SUPER_ADMIN_UID || context.env?.SUPER_ADMIN_UID || '').trim();
  const isClaimAdmin = user.claims?.superAdmin === true;
  const isUidAdmin = Boolean(configuredUid && user.uid === configuredUid);
  if (!isClaimAdmin && !isUidAdmin) {
    const err = new Error('FORBIDDEN_SUPER_ADMIN');
    err.status = 403;
    throw err;
  }
  return user;
};

export const requireCafeRole = async (context, cafeId, allowedRoles = ['owner']) => {
  if (!isSafeCafeId(cafeId)) {
    const err = new Error('INVALID_CAFE_ID');
    err.status = 400;
    throw err;
  }
  const user = await verifyFirebaseIdToken(context.request, context.env);
  const auth = await getGoogleAccessToken(context.env);
  if (auth.error === 'SERVER_ADMIN_NOT_CONFIGURED') {
    const err = new Error('SERVER_ADMIN_NOT_CONFIGURED');
    err.status = 503;
    throw err;
  }

  let resolvedRole = '';
  if (cafeId === user.uid) {
    resolvedRole = 'owner';
  } else {
    const [cafeDoc, memberDoc] = await Promise.all([
      firestoreGetDoc(auth.projectId, auth.accessToken, `cafes/${cafeId}`),
      firestoreGetDoc(auth.projectId, auth.accessToken, `cafes/${cafeId}/members/${user.uid}`)
    ]);

    if (cafeDoc?.ownerUid === user.uid) {
      resolvedRole = 'owner';
    } else if (memberDoc && memberDoc.status === 'active' && memberDoc.role) {
      resolvedRole = String(memberDoc.role);
    }
  }

  if (!resolvedRole || !allowedRoles.includes(resolvedRole)) {
    const err = new Error('FORBIDDEN_CAFE_ROLE');
    err.status = 403;
    throw err;
  }

  return { user, role: resolvedRole, projectId: auth.projectId, accessToken: auth.accessToken };
};
