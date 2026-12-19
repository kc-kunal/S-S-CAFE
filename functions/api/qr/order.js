import {
  jsonResponse,
  getGoogleAccessToken,
  firestoreListCollection,
  firestoreSetDoc,
  isSafeCafeId,
  generateSecretHex,
  sanitizeCustomerOrderView
} from '../../_lib/firestoreAdmin.js';

const escapeTgHtml = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

export async function onRequestPost(context) {
  try {
    const body = await context.request.json();
    const cafeId = String(body?.cafeId || '').trim();
    const tableNumber = String(body?.tableNumber || '1').replace(/^table\s*/i, '').trim().slice(0, 20) || '1';
    const rawItems = Array.isArray(body?.items) ? body.items : [];

    if (!isSafeCafeId(cafeId)) {
      return jsonResponse({ success: false, error: 'Invalid cafeId.' }, 400);
    }
    if (rawItems.length === 0 || rawItems.length > 50) {
      return jsonResponse({ success: false, error: 'Order items missing or exceeds limit.' }, 400);
    }

    const auth = await getGoogleAccessToken(context.env);
    if (auth.error === 'SERVER_ADMIN_NOT_CONFIGURED') {
      return jsonResponse({ success: false, error: 'SERVER_ADMIN_NOT_CONFIGURED' }, 503);
    }

    const { projectId, accessToken } = auth;

    // Fetch authoritative menu from Firestore (prefer cafes/{cafeId}/menu for exact catalog + cost snapshot, else public_menu)
    let menuDocs = await firestoreListCollection(projectId, accessToken, `cafes/${cafeId}/menu`);
    if (!menuDocs || menuDocs.length === 0) {
      menuDocs = await firestoreListCollection(projectId, accessToken, `cafes/${cafeId}/public_menu`);
    }

    const menuMap = new Map(menuDocs.map((m) => [String(m.id), m]));
    const validatedItems = [];
    let computedTotal = 0;

    for (const reqItem of rawItems) {
      const itemId = String(reqItem?.id || '').trim();
      const qty = Math.floor(Number(reqItem?.quantity || reqItem?.qty || 0));
      if (!itemId || !Number.isFinite(qty) || qty < 1 || qty > 99) {
        return jsonResponse({ success: false, error: 'Invalid item quantity.' }, 400);
      }

      const menuDoc = menuMap.get(itemId);
      if (!menuDoc) {
        return jsonResponse({ success: false, error: `Menu item not found: ${itemId}` }, 400);
      }
      if (menuDoc.isAvailable === false) {
        return jsonResponse({ success: false, error: `"${menuDoc.name}" is currently unavailable.` }, 409);
      }

      const unitPrice = Number(menuDoc.sellingPrice ?? menuDoc.price ?? 0);
      const lineTotal = Number((unitPrice * qty).toFixed(2));
      computedTotal += lineTotal;

      validatedItems.push({
        id: String(menuDoc.id),
        name: String(menuDoc.name || 'Item'),
        price: unitPrice,
        sellingPrice: unitPrice,
        costPrice: Number(menuDoc.costPrice || 0),
        category: menuDoc.category || '',
        quantity: qty,
        total: lineTotal
      });
    }

    const nowDate = new Date();
    const orderId = `ord-${Date.now()}-${generateSecretHex(3)}`;
    const orderSecret = generateSecretHex(16);
    const paymentPreference = body?.paymentPreference === 'Pay Now via UPI' ? 'Pay Now via UPI' : 'Pay at Counter';

    const orderDoc = {
      id: orderId,
      cafeId,
      tableNumber,
      items: validatedItems,
      totalAmount: Number(computedTotal.toFixed(2)),
      customerName: String(body?.customerName || '').trim().slice(0, 80),
      customerPhone: String(body?.customerPhone || '').trim().slice(0, 20),
      customerNotes: String(body?.customerNotes || '').trim().slice(0, 240),
      paymentPreference,
      paymentStatus: 'pending',
      paymentVerified: false,
      status: 'pending',
      orderSecret,
      source: 'qr_api',
      createdAt: nowDate.toISOString(),
      date: nowDate.toISOString().split('T')[0],
      _lastSynced: nowDate.toISOString()
    };

    await firestoreSetDoc(projectId, accessToken, `cafes/${cafeId}/dining_orders/${orderId}`, orderDoc);

    // Server-side Telegram push notification (never exposes bot token to customer browser)
    const botToken = String(context.env?.TELEGRAM_BOT_TOKEN || '').trim();
    const chatId = String(context.env?.TELEGRAM_CHAT_ID || '').trim();
    if (botToken && chatId) {
      const itemsText = validatedItems
        .map((i) => `• <b>${i.quantity}x ${escapeTgHtml(i.name)}</b> — ₹${i.total}`)
        .join('\n');
      const tgText =
        `🔔 <b>NEW DINE-IN ORDER RECEIVED!</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `🪑 <b>Table:</b> Table #${escapeTgHtml(tableNumber)}\n` +
        `🆔 <b>Order ID:</b> #${escapeTgHtml(orderId.slice(-6).toUpperCase())}\n` +
        `💰 <b>Total Bill:</b> ₹${orderDoc.totalAmount}\n` +
        (orderDoc.customerNotes ? `📝 <b>Special Note:</b> <i>"${escapeTgHtml(orderDoc.customerNotes)}"</i>\n` : '') +
        (orderDoc.customerName ? `👤 <b>Customer:</b> ${escapeTgHtml(orderDoc.customerName)}\n` : '') +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `<b>Dishes Ordered:</b>\n${itemsText}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `⚡ <i>Check POS Counter screen to Accept & Prepare!</i>`;

      fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: tgText, parse_mode: 'HTML' })
      }).catch(() => {});
    }

    return jsonResponse(
      {
        success: true,
        order: sanitizeCustomerOrderView(orderDoc),
        orderSecret
      },
      201
    );
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Failed to place QR order' }, 500);
  }
}
