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
    const cancelReason = String(body?.cancelReason || '').trim().slice(0, 200) || 'Cancelled by customer';

    if (!isSafeCafeId(cafeId) || !isSafeOrderId(orderId) || !secret) {
      return jsonResponse({ success: false, error: 'Missing required cancellation parameters.' }, 400);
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
      return jsonResponse({ success: false, error: 'Unauthorized order cancellation token.' }, 403);
    }
    if (orderDoc.status !== 'pending') {
      return jsonResponse(
        { success: false, error: 'Order is already being prepared and cannot be cancelled.' },
        409
      );
    }

    const nowIso = new Date().toISOString();
    const updated = await firestoreSetDoc(
      auth.projectId,
      auth.accessToken,
      docPath,
      {
        status: 'cancelled',
        cancelReason,
        cancelledBy: 'customer',
        cancelledAt: nowIso,
        _lastSynced: nowIso
      },
      ['status', 'cancelReason', 'cancelledBy', 'cancelledAt', '_lastSynced']
    );

    return jsonResponse({ success: true, order: sanitizeCustomerOrderView(updated) }, 200);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Failed to cancel order' }, 500);
  }
}
