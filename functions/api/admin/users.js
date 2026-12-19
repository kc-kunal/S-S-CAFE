import {
  jsonResponse,
  getGoogleAccessToken,
  firestoreSetDoc,
  firestoreDeleteDoc,
  isSafeCafeId
} from '../../_lib/firestoreAdmin.js';
import { requireSuperAdmin } from '../../_lib/firebaseAuthVerify.js';

const stripSecrets = (obj) => {
  if (!obj || typeof obj !== 'object') return obj;
  const { password: _p, adminPassword: _ap, adminPin: _pin, ...safe } = obj;
  return safe;
};

export async function onRequestPost(context) {
  try {
    await requireSuperAdmin(context);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Unauthorized' }, err?.status || 401);
  }

  try {
    const body = await context.request.json();
    const auth = await getGoogleAccessToken(context.env);
    if (auth.error === 'SERVER_ADMIN_NOT_CONFIGURED') {
      return jsonResponse({ success: false, error: 'SERVER_ADMIN_NOT_CONFIGURED' }, 503);
    }

    const nowIso = new Date().toISOString();
    const cleanUid = String(body?.uid || `cafe_${Date.now().toString(36)}`).trim();
    if (!isSafeCafeId(cleanUid)) {
      return jsonResponse({ success: false, error: 'Invalid UID.' }, 400);
    }

    const record = stripSecrets({
      id: cleanUid,
      uid: cleanUid,
      cafeName: String(body?.cafeName || 'My Cafe').trim().slice(0, 120),
      ownerName: String(body?.ownerName || 'Cafe Owner').trim().slice(0, 120),
      email: String(body?.email || '').trim().slice(0, 120),
      phone: String(body?.phone || '').trim().slice(0, 30),
      city: String(body?.city || '').trim().slice(0, 60),
      plan: String(body?.plan || 'Pro Growth').slice(0, 60),
      role: 'owner',
      status: 'active',
      registeredAt: nowIso,
      lastLoginAt: nowIso,
      loginCount: 1,
      device: 'Admin Console'
    });

    await firestoreSetDoc(auth.projectId, auth.accessToken, `admin_audit_users/${cleanUid}`, record);
    return jsonResponse({ success: true, user: record }, 201);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Failed to create directory entry' }, 500);
  }
}

export async function onRequestPatch(context) {
  try {
    await requireSuperAdmin(context);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Unauthorized' }, err?.status || 401);
  }

  try {
    const body = await context.request.json();
    const uid = String(body?.uid || '').trim();
    const updates = stripSecrets(body?.updates || {});
    if (!isSafeCafeId(uid)) {
      return jsonResponse({ success: false, error: 'Invalid UID.' }, 400);
    }

    const auth = await getGoogleAccessToken(context.env);
    if (auth.error === 'SERVER_ADMIN_NOT_CONFIGURED') {
      return jsonResponse({ success: false, error: 'SERVER_ADMIN_NOT_CONFIGURED' }, 503);
    }

    const allowedKeys = ['status', 'plan', 'cafeName', 'ownerName', 'phone', 'city'];
    const safeUpdates = {};
    for (const k of allowedKeys) {
      if (k in updates) safeUpdates[k] = updates[k];
    }

    if (Object.keys(safeUpdates).length === 0) {
      return jsonResponse({ success: false, error: 'No valid fields to update.' }, 400);
    }

    await firestoreSetDoc(
      auth.projectId,
      auth.accessToken,
      `admin_audit_users/${uid}`,
      safeUpdates,
      Object.keys(safeUpdates)
    );
    return jsonResponse({ success: true }, 200);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Failed to update user' }, 500);
  }
}

export async function onRequestDelete(context) {
  try {
    await requireSuperAdmin(context);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Unauthorized' }, err?.status || 401);
  }

  try {
    const url = new URL(context.request.url);
    const uid = (url.searchParams.get('uid') || '').trim();
    if (!isSafeCafeId(uid)) {
      return jsonResponse({ success: false, error: 'Invalid UID.' }, 400);
    }

    const auth = await getGoogleAccessToken(context.env);
    if (auth.error === 'SERVER_ADMIN_NOT_CONFIGURED') {
      return jsonResponse({ success: false, error: 'SERVER_ADMIN_NOT_CONFIGURED' }, 503);
    }

    await firestoreDeleteDoc(auth.projectId, auth.accessToken, `admin_audit_users/${uid}`);
    return jsonResponse({ success: true }, 200);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Failed to delete user' }, 500);
  }
}
