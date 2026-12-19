import {
  jsonResponse,
  getGoogleAccessToken,
  firestoreListCollection
} from '../../_lib/firestoreAdmin.js';
import { requireSuperAdmin } from '../../_lib/firebaseAuthVerify.js';

const stripSecrets = (obj) => {
  if (!obj || typeof obj !== 'object') return obj;
  const { password: _p, adminPassword: _ap, adminPin: _pin, ...safe } = obj;
  return safe;
};

export async function onRequestGet(context) {
  try {
    await requireSuperAdmin(context);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Unauthorized' }, err?.status || 401);
  }

  try {
    const auth = await getGoogleAccessToken(context.env);
    if (auth.error === 'SERVER_ADMIN_NOT_CONFIGURED') {
      return jsonResponse({ success: false, error: 'SERVER_ADMIN_NOT_CONFIGURED' }, 503);
    }

    const [auditUsers, cafesDocs, loginLogsDocs] = await Promise.all([
      firestoreListCollection(auth.projectId, auth.accessToken, 'admin_audit_users'),
      firestoreListCollection(auth.projectId, auth.accessToken, 'cafes'),
      firestoreListCollection(auth.projectId, auth.accessToken, 'admin_login_logs')
    ]);

    const directory = [];
    auditUsers.forEach((u) => {
      directory.push(stripSecrets({ ...u, uid: u.uid || u.id }));
    });

    cafesDocs.forEach((c) => {
      if (c.ownerEmail) {
        const exists = directory.some((u) => u.uid === c.id || u.email === c.ownerEmail);
        if (!exists) {
          directory.push({
            id: c.id,
            uid: c.id,
            cafeName: c.cafeName || 'Cafe',
            ownerName: c.ownerName || 'Owner',
            email: c.ownerEmail,
            phone: c.phone || '',
            city: c.city || '',
            plan: c.plan || 'Pro Growth',
            role: 'owner',
            status: c.status || 'active',
            registeredAt: c.createdAt || new Date().toISOString(),
            lastLoginAt: c.createdAt || new Date().toISOString(),
            loginCount: 1,
            device: 'Web Client'
          });
        }
      }
    });

    const loginLogs = loginLogsDocs
      .map(stripSecrets)
      .sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));

    return jsonResponse({ success: true, users: directory, loginLogs }, 200);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Failed to load admin overview' }, 500);
  }
}
