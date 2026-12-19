import {
  jsonResponse,
  getGoogleAccessToken,
  firestoreGetDoc,
  isSafeCafeId,
  isSafeOrderId,
  constantTimeEqual,
  sanitizeCustomerOrderView
} from '../../_lib/firestoreAdmin.js';

export async function onRequestGet(context) {
  try {
    const url = new URL(context.request.url);
    const cafeId = (url.searchParams.get('cafe') || '').trim();
    const orderId = (url.searchParams.get('orderId') || '').trim();
    const secret = (url.searchParams.get('secret') || '').trim();

    if (!isSafeCafeId(cafeId) || !isSafeOrderId(orderId) || !secret) {
      return jsonResponse({ success: false, error: 'Invalid tracking parameters.' }, 400);
    }

    const auth = await getGoogleAccessToken(context.env);
    if (auth.error === 'SERVER_ADMIN_NOT_CONFIGURED') {
      return jsonResponse({ success: false, error: 'SERVER_ADMIN_NOT_CONFIGURED' }, 503);
    }

    const orderDoc = await firestoreGetDoc(
      auth.projectId,
      auth.accessToken,
      `cafes/${cafeId}/dining_orders/${orderId}`
    );

    if (!orderDoc) {
      return jsonResponse({ success: false, error: 'Order not found.' }, 404);
    }

    if (!orderDoc.orderSecret || !constantTimeEqual(orderDoc.orderSecret, secret)) {
      return jsonResponse({ success: false, error: 'Unauthorized order tracking token.' }, 403);
    }

    return jsonResponse({ success: true, order: sanitizeCustomerOrderView(orderDoc) }, 200);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Failed to fetch order status' }, 500);
  }
}
