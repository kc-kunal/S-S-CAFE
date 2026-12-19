import {
  jsonResponse,
  getGoogleAccessToken,
  firestoreListCollection,
  firestoreSetDoc,
  firestoreDeleteDoc,
  isSafeCafeId,
  sanitizePublicMenuItem
} from '../../_lib/firestoreAdmin.js';
import { requireSuperAdmin } from '../../_lib/firebaseAuthVerify.js';

const isSafeDocId = (id) => Boolean(id) && /^[a-zA-Z0-9_-]{1,128}$/.test(String(id));

export async function onRequestGet(context) {
  try {
    await requireSuperAdmin(context);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Unauthorized' }, err?.status || 401);
  }

  try {
    const url = new URL(context.request.url);
    const cafeId = (url.searchParams.get('cafeId') || '').trim();
    if (!isSafeCafeId(cafeId)) {
      return jsonResponse({ success: false, error: 'Invalid cafeId.' }, 400);
    }

    const auth = await getGoogleAccessToken(context.env);
    if (auth.error === 'SERVER_ADMIN_NOT_CONFIGURED') {
      return jsonResponse({ success: false, error: 'SERVER_ADMIN_NOT_CONFIGURED' }, 503);
    }

    const [menu, inventory] = await Promise.all([
      firestoreListCollection(auth.projectId, auth.accessToken, `cafes/${cafeId}/menu`),
      firestoreListCollection(auth.projectId, auth.accessToken, `cafes/${cafeId}/inventory`)
    ]);

    return jsonResponse({ success: true, menu, inventory }, 200);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Failed to load catalog' }, 500);
  }
}

export async function onRequestPost(context) {
  try {
    await requireSuperAdmin(context);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Unauthorized' }, err?.status || 401);
  }

  try {
    const body = await context.request.json();
    const cafeId = String(body?.cafeId || '').trim();
    const type = body?.type === 'inventory' ? 'inventory' : 'menu';
    const items = Array.isArray(body?.items) ? body.items : (body?.item ? [body.item] : []);

    if (!isSafeCafeId(cafeId) || items.length === 0 || items.length > 200) {
      return jsonResponse({ success: false, error: 'Invalid cafeId or items payload.' }, 400);
    }

    const auth = await getGoogleAccessToken(context.env);
    if (auth.error === 'SERVER_ADMIN_NOT_CONFIGURED') {
      return jsonResponse({ success: false, error: 'SERVER_ADMIN_NOT_CONFIGURED' }, 503);
    }

    const nowIso = new Date().toISOString();
    for (const item of items) {
      const id = String(item?.id || '').trim();
      if (!isSafeDocId(id)) continue;
      const cleanItem = { ...item, id, _syncPending: false, _lastSynced: nowIso };
      await firestoreSetDoc(auth.projectId, auth.accessToken, `cafes/${cafeId}/${type}/${id}`, cleanItem);
      if (type === 'menu') {
        const pubItem = sanitizePublicMenuItem(cleanItem);
        if (pubItem) {
          await firestoreSetDoc(
            auth.projectId,
            auth.accessToken,
            `cafes/${cafeId}/public_menu/${id}`,
            { ...pubItem, _lastSynced: nowIso }
          );
        }
      }
    }

    await firestoreSetDoc(
      auth.projectId,
      auth.accessToken,
      `cafes/${cafeId}`,
      { isCleanSlate: true },
      ['isCleanSlate']
    );

    return jsonResponse({ success: true }, 200);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Failed to save catalog items' }, 500);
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
    const cafeId = (url.searchParams.get('cafeId') || '').trim();
    const type = url.searchParams.get('type') === 'inventory' ? 'inventory' : 'menu';
    const itemId = (url.searchParams.get('itemId') || '').trim();

    if (!isSafeCafeId(cafeId) || !isSafeDocId(itemId)) {
      return jsonResponse({ success: false, error: 'Invalid parameters.' }, 400);
    }

    const auth = await getGoogleAccessToken(context.env);
    if (auth.error === 'SERVER_ADMIN_NOT_CONFIGURED') {
      return jsonResponse({ success: false, error: 'SERVER_ADMIN_NOT_CONFIGURED' }, 503);
    }

    await firestoreDeleteDoc(auth.projectId, auth.accessToken, `cafes/${cafeId}/${type}/${itemId}`);
    if (type === 'menu') {
      await firestoreDeleteDoc(auth.projectId, auth.accessToken, `cafes/${cafeId}/public_menu/${itemId}`);
    }

    return jsonResponse({ success: true }, 200);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Failed to delete catalog item' }, 500);
  }
}
