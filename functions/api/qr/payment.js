import {
  jsonResponse,
  getGoogleAccessToken,
  firestoreGetDoc,
  firestoreSetDoc,
  isSafeCafeId,
  isSafeOrderId,
  constantTimeEqual,
  sanitizeCustomerOrderView
} from '../../_lib/firestoreAdmin.js';

export async function onRequestPost(context) {
  try {
    const body = await context.request.json();
    const cafeId = String(body?.cafeId || '').trim();
    const orderId = String(body?.orderId || '').trim();
    const secret = String(body?.orderSecret || '').trim();
    const paymentStatus = String(body?.paymentStatus || '').trim();

    if (!isSafeCafeId(cafeId) || !isSafeOrderId(orderId) || !secret) {
      return jsonResponse({ success: false, error: 'Missing required payment update parameters.' }, 400);
    }

    // Customer browser can NEVER mark paymentVerified=true or paymentStatus='paid'
    if (paymentStatus !== 'initiated' && paymentStatus !== 'cancelled') {
      return jsonResponse({ success: false, error: 'Invalid customer payment status.' }, 400);
    }

    const auth = await getGoogleAccessToken(context.env);
    if (auth.error === 'SERVER_ADMIN_NOT_CONFIGURED') {
      return jsonResponse({ success: false, error: 'SERVER_ADMIN_NOT_CONFIGURED' }, 503);
    }

    const docPath = `cafes/${cafeId}/dining_orders/${orderId}`;
    const orderDoc = await firestoreGetDoc(auth.projectId, auth.accessToken, docPath);

    if (!orderDoc) {
      return jsonResponse({ success: false, error: 'Order not found.' }, 404);
    }
    if (!orderDoc.orderSecret || !constantTimeEqual(orderDoc.orderSecret, secret)) {
      return jsonResponse({ success: false, error: 'Unauthorized order token.' }, 403);
    }
    if (orderDoc.paymentVerified === true || orderDoc.paymentStatus === 'paid') {
      return jsonResponse({ success: true, order: sanitizeCustomerOrderView(orderDoc) }, 200);
    }

    const nowIso = new Date().toISOString();
    const updated = await firestoreSetDoc(
      auth.projectId,
      auth.accessToken,
      docPath,
      {
        paymentStatus,
        paymentUpdatedAt: nowIso,
        _lastSynced: nowIso
      },
      ['paymentStatus', 'paymentUpdatedAt', '_lastSynced']
    );

    return jsonResponse({ success: true, order: sanitizeCustomerOrderView(updated) }, 200);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Failed to update payment status' }, 500);
  }
}
