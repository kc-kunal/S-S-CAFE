import {
  jsonResponse,
  getGoogleAccessToken,
  firestoreGetDoc,
  firestoreListCollection,
  isSafeCafeId,
  sanitizePublicMenuItem,
  sanitizePublicCafeProfile
} from '../../_lib/firestoreAdmin.js';

export async function onRequestGet(context) {
  try {
    const url = new URL(context.request.url);
    const cafeId = (url.searchParams.get('cafe') || '').trim();

    if (!isSafeCafeId(cafeId)) {
      return jsonResponse({ success: false, error: 'Invalid cafe parameter.' }, 400);
    }

    const auth = await getGoogleAccessToken(context.env);
    if (auth.error === 'SERVER_ADMIN_NOT_CONFIGURED') {
      return jsonResponse({ success: false, error: 'SERVER_ADMIN_NOT_CONFIGURED' }, 503);
    }

    const { projectId, accessToken } = auth;

    // Fetch public cafe profile + public_menu (falling back to server-sanitized menu)
    const [cafeDoc, publicMenuDocs] = await Promise.all([
      firestoreGetDoc(projectId, accessToken, `cafes/${cafeId}`),
      firestoreListCollection(projectId, accessToken, `cafes/${cafeId}/public_menu`)
    ]);

    let menuSource = publicMenuDocs;
    if (!menuSource || menuSource.length === 0) {
      menuSource = await firestoreListCollection(projectId, accessToken, `cafes/${cafeId}/menu`);
    }

    const menu = (menuSource || []).map(sanitizePublicMenuItem).filter(Boolean);
    const cafe = sanitizePublicCafeProfile(cafeDoc, cafeId);

    return jsonResponse({ success: true, cafe, menu }, 200);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Failed to load QR menu' }, 500);
  }
}
