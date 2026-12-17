import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import { getFirebaseDb, isFirebaseConfigured } from './firebase';
import { toPublicMenuItem } from './cloudSync';

const sanitizePublicCafeDoc = (data = {}, cafeId = '') => ({
  cafeId,
  cafeName: data.cafeName || 'S&S Cafe',
  city: data.city || '',
  address: data.address || '',
  phone: data.phone || '',
  currency: data.currency || '₹',
  businessType: data.businessType || 'cafe',
  upiId: data.upiId || '',
  upiQrImage: data.upiQrImage || '',
  fssai: data.fssai || '',
  gstin: data.gstin || '',
  billFooterNote: data.billFooterNote || ''
});

/**
 * Fetch strictly customer-safe public cafe profile + public menu.
 * NEVER reads sales, inventory, procurement, expenses, wastage, or diningOrders.
 */
export const fetchPublicQrMenu = async (cafeId) => {
  const cleanCafeId = String(cafeId || '').trim();
  if (!cleanCafeId || cleanCafeId === 'default') {
    return { cafe: null, menu: [], viaApi: false };
  }

  try {
    const res = await fetch(`/api/qr/menu?cafe=${encodeURIComponent(cleanCafeId)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' }
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.success) {
        return { cafe: data.cafe || null, menu: Array.isArray(data.menu) ? data.menu : [], viaApi: true };
      }
    }
  } catch {
    // Fall back to read-only public_menu projection in Firestore (local Vite dev or pre-secret setup)
  }

  if (!isFirebaseConfigured()) {
    return { cafe: null, menu: [], viaApi: false };
  }

  const db = getFirebaseDb();
  if (!db) {
    return { cafe: null, menu: [], viaApi: false };
  }

  try {
    const [cafeSnap, publicMenuSnap] = await Promise.all([
      getDoc(doc(db, 'cafes', cleanCafeId)),
      getDocs(collection(db, 'cafes', cleanCafeId, 'public_menu'))
    ]);

    const cafe = cafeSnap.exists() ? sanitizePublicCafeDoc(cafeSnap.data(), cleanCafeId) : null;
    let menu = publicMenuSnap.docs.map((d) => toPublicMenuItem({ ...d.data(), id: d.id })).filter(Boolean);

    // Non-production / transition fallback if public_menu projection hasn't been synced yet
    if (menu.length === 0) {
      const rawMenuSnap = await getDocs(collection(db, 'cafes', cleanCafeId, 'menu'));
      menu = rawMenuSnap.docs.map((d) => toPublicMenuItem({ ...d.data(), id: d.id })).filter(Boolean);
    }

    return { cafe, menu, viaApi: false };
  } catch (err) {
    console.warn('Could not load public QR menu:', err);
    return { cafe: null, menu: [], viaApi: false };
  }
};

export const placeQrOrderApi = async ({
  cafeId,
  tableNumber,
  items,
  customerName,
  customerPhone,
  customerNotes,
  paymentPreference
}) => {
  const res = await fetch('/api/qr/order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      cafeId,
      tableNumber,
      items: (items || []).map((it) => ({ id: it.id, quantity: it.quantity || it.qty || 1 })),
      customerName,
      customerPhone,
      customerNotes,
      paymentPreference
    })
  });

  if (res.status === 404 || res.status === 503) {
    const err = new Error('QR_API_UNAVAILABLE');
    err.code = res.status;
    throw err;
  }

  const data = await res.json();
  if (!res.ok || !data?.success) {
    throw new Error(data?.error || 'Order could not be placed. Please inform counter staff.');
  }

  return {
    order: data.order,
    orderSecret: data.orderSecret
  };
};

export const fetchQrOrderStatusApi = async ({ cafeId, orderId, orderSecret }) => {
  if (!cafeId || !orderId || !orderSecret) return null;
  try {
    const url = `/api/qr/status?cafe=${encodeURIComponent(cafeId)}&orderId=${encodeURIComponent(orderId)}&secret=${encodeURIComponent(orderSecret)}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.success ? data.order : null;
  } catch {
    return null;
  }
};

export const cancelQrOrderApi = async ({ cafeId, orderId, orderSecret, cancelReason }) => {
  const res = await fetch('/api/qr/cancel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cafeId, orderId, orderSecret, cancelReason })
  });
  if (res.status === 404 || res.status === 503) {
    const err = new Error('QR_API_UNAVAILABLE');
    err.code = res.status;
    throw err;
  }
  const data = await res.json();
  if (!res.ok || !data?.success) {
    throw new Error(data?.error || 'Could not cancel order.');
  }
  return data.order;
};

export const updateQrPaymentStatusApi = async ({ cafeId, orderId, orderSecret, paymentStatus }) => {
  const res = await fetch('/api/qr/payment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cafeId, orderId, orderSecret, paymentStatus })
  });
  if (res.status === 404 || res.status === 503) {
    const err = new Error('QR_API_UNAVAILABLE');
    err.code = res.status;
    throw err;
  }
  const data = await res.json();
  if (!res.ok || !data?.success) {
    throw new Error(data?.error || 'Could not update payment status.');
  }
  return data.order;
};
