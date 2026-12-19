// Pure Web Crypto Google Service Account + Firestore REST API v1 client for Cloudflare Pages Functions
// Zero external npm dependencies; runs natively in Workers/Pages V8 isolate.

let cachedToken = { accessToken: '', expiresAt: 0, clientEmail: '' };

export const jsonResponse = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store'
    }
  });

const base64UrlEncode = (input) => {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
};

const pemToArrayBuffer = (pem) => {
  const normalized = String(pem || '').replace(/\\n/g, '\n');
  const b64 = normalized
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
};

export const getServiceAccountConfig = (env = {}) => {
  if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    try {
      const parsed = typeof env.FIREBASE_SERVICE_ACCOUNT_JSON === 'string'
        ? JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON)
        : env.FIREBASE_SERVICE_ACCOUNT_JSON;
      if (parsed?.project_id && parsed?.client_email && parsed?.private_key) {
        return {
          projectId: String(parsed.project_id).trim(),
          clientEmail: String(parsed.client_email).trim(),
          privateKey: String(parsed.private_key)
        };
      }
    } catch {
      return null;
    }
  }

  if (env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY) {
    return {
      projectId: String(env.FIREBASE_PROJECT_ID).trim(),
      clientEmail: String(env.FIREBASE_CLIENT_EMAIL).trim(),
      privateKey: String(env.FIREBASE_PRIVATE_KEY)
    };
  }

  return null;
};

export const getGoogleAccessToken = async (env = {}) => {
  const creds = getServiceAccountConfig(env);
  if (!creds) {
    return { error: 'SERVER_ADMIN_NOT_CONFIGURED' };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (
    cachedToken.accessToken &&
    cachedToken.clientEmail === creds.clientEmail &&
    cachedToken.expiresAt > nowSec + 60
  ) {
    return { accessToken: cachedToken.accessToken, projectId: creds.projectId };
  }

  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: creds.clientEmail,
      scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/identitytoolkit',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600
    })
  );

  const signingInput = `${header}.${payload}`;
  const keyData = pemToArrayBuffer(creds.privateKey);
  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    keyData,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signatureBuffer = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(signingInput)
  );
  const assertion = `${signingInput}.${base64UrlEncode(signatureBuffer)}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion
    })
  });

  const tokenData = await tokenRes.json();
  if (!tokenRes.ok || !tokenData?.access_token) {
    throw new Error(tokenData?.error_description || tokenData?.error || 'Failed to obtain OAuth access token');
  }

  cachedToken = {
    accessToken: tokenData.access_token,
    expiresAt: nowSec + (Number(tokenData.expires_in) || 3500),
    clientEmail: creds.clientEmail
  };

  return { accessToken: cachedToken.accessToken, projectId: creds.projectId };
};

export const toFirestoreValue = (val) => {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { doubleValue: 0 };
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.filter((v) => v !== undefined).map(toFirestoreValue)
      }
    };
  }
  if (typeof val === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) {
        fields[k] = toFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
};

export const fromFirestoreValue = (val) => {
  if (!val || typeof val !== 'object') return null;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('stringValue' in val) return val.stringValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    const arr = val.arrayValue?.values || [];
    return arr.map(fromFirestoreValue);
  }
  if ('mapValue' in val) {
    const out = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return null;
};

export const docToObject = (docJson) => {
  if (!docJson?.name) return null;
  const parts = String(docJson.name).split('/');
  const id = parts[parts.length - 1];
  const obj = { id };
  const fields = docJson.fields || {};
  for (const [k, v] of Object.entries(fields)) {
    obj[k] = fromFirestoreValue(v);
  }
  return obj;
};

export const firestoreGetDoc = async (projectId, accessToken, docPath) => {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${docPath}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore getDoc failed (${res.status}): ${errText}`);
  }
  return docToObject(await res.json());
};

export const firestoreSetDoc = async (projectId, accessToken, docPath, data, mergeFields = null) => {
  let url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${docPath}`;
  if (Array.isArray(mergeFields) && mergeFields.length > 0) {
    const maskParams = mergeFields.map((f) => `updateMask.fieldPaths=${encodeURIComponent(f)}`).join('&');
    url += `?${maskParams}`;
  }
  const fields = {};
  for (const [k, v] of Object.entries(data || {})) {
    if (v !== undefined) {
      fields[k] = toFirestoreValue(v);
    }
  }
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ fields })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore setDoc failed (${res.status}): ${errText}`);
  }
  return docToObject(await res.json());
};

export const firestoreListCollection = async (projectId, accessToken, colPath, pageSize = 500) => {
  const items = [];
  let pageToken = '';
  do {
    let url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${colPath}?pageSize=${pageSize}`;
    if (pageToken) {
      url += `&pageToken=${encodeURIComponent(pageToken)}`;
    }
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (res.status === 404) break;
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Firestore listCollection failed (${res.status}): ${errText}`);
    }
    const json = await res.json();
    if (Array.isArray(json.documents)) {
      json.documents.forEach((d) => {
        const mapped = docToObject(d);
        if (mapped) items.push(mapped);
      });
    }
    pageToken = json.nextPageToken || '';
  } while (pageToken);

  return items;
};

export const firestoreDeleteDoc = async (projectId, accessToken, docPath) => {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${docPath}`;
  const res = await fetch(url, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (res.status === 404) return true;
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore deleteDoc failed (${res.status}): ${errText}`);
  }
  return true;
};

export const identityLookupByEmail = async (projectId, accessToken, email) => {
  const url = `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/accounts:lookup`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ email: [String(email || '').trim()] })
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || 'Failed to look up user');
  }
  return Array.isArray(data.users) && data.users.length > 0 ? data.users[0] : null;
};

export const identityCreateUser = async (projectId, accessToken, { email, password, displayName }) => {
  const url = `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/accounts`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      email: String(email || '').trim(),
      password: String(password || ''),
      displayName: String(displayName || '').trim(),
      emailVerified: false,
      disabled: false
    })
  });
  const data = await res.json();
  if (!res.ok || !data?.localId) {
    throw new Error(data?.error?.message || 'Failed to create Firebase Auth account');
  }
  return data;
};

export const identitySetDisabled = async (projectId, accessToken, uid, disabled) => {
  const url = `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/accounts:update`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      localId: String(uid),
      disableUser: Boolean(disabled)
    })
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || 'Failed to update staff account status');
  }
  return data;
};

export const isSafeCafeId = (cafeId) => {
  const s = String(cafeId || '').trim();
  return Boolean(s) && s !== 'default' && /^[a-zA-Z0-9_-]{3,128}$/.test(s);
};

export const isSafeOrderId = (orderId) => {
  const s = String(orderId || '').trim();
  return Boolean(s) && /^[a-zA-Z0-9_-]{3,128}$/.test(s);
};

export const constantTimeEqual = (a, b) => {
  const sa = String(a || '');
  const sb = String(b || '');
  if (!sa || sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
};

export const generateSecretHex = (byteLength = 16) => {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
};

export const sanitizePublicMenuItem = (item) => {
  if (!item || !item.id) return null;
  const sellingPrice = Number(item.sellingPrice ?? item.price ?? 0) || 0;
  return {
    id: String(item.id),
    name: String(item.name || '').trim(),
    category: String(item.category || 'Menu').trim(),
    sellingPrice,
    price: sellingPrice,
    isAvailable: item.isAvailable !== false,
    inStock: item.inStock !== false && item.isAvailable !== false,
    isVeg: item.isVeg !== undefined ? Boolean(item.isVeg) : (item.veg !== undefined ? Boolean(item.veg) : undefined),
    description: item.description || '',
    imageUrl: item.imageUrl || item.image || '',
    portion: item.portion || '',
    unit: item.unit || ''
  };
};

export const sanitizePublicCafeProfile = (profileDoc, cafeId) => {
  if (!profileDoc) {
    return { cafeId, cafeName: 'S&S Cafe', currency: '₹', businessType: 'cafe' };
  }
  return {
    cafeId,
    cafeName: profileDoc.cafeName || 'S&S Cafe',
    city: profileDoc.city || '',
    address: profileDoc.address || '',
    phone: profileDoc.phone || '',
    currency: profileDoc.currency || '₹',
    businessType: profileDoc.businessType || 'cafe',
    upiId: profileDoc.upiId || '',
    upiQrImage: profileDoc.upiQrImage || '',
    fssai: profileDoc.fssai || '',
    gstin: profileDoc.gstin || '',
    billFooterNote: profileDoc.billFooterNote || ''
  };
};

export const sanitizeCustomerOrderView = (order) => {
  if (!order) return null;
  return {
    id: order.id,
    tableNumber: String(order.tableNumber || '1'),
    status: order.status || 'pending',
    totalAmount: Number(order.totalAmount || 0),
    items: Array.isArray(order.items)
      ? order.items.map((it) => ({
          id: it.id,
          name: it.name,
          price: Number(it.price ?? it.sellingPrice ?? 0),
          sellingPrice: Number(it.sellingPrice ?? it.price ?? 0),
          category: it.category || '',
          quantity: Number(it.quantity || 1),
          total: Number(it.total || 0)
        }))
      : [],
    paymentPreference: order.paymentPreference || 'Pay at Counter',
    paymentStatus: order.paymentStatus || 'pending',
    paymentVerified: Boolean(order.paymentVerified),
    customerName: order.customerName || '',
    customerPhone: order.customerPhone || '',
    customerNotes: order.customerNotes || '',
    cancelReason: order.cancelReason || '',
    cancelledBy: order.cancelledBy || '',
    createdAt: order.createdAt || ''
  };
};
