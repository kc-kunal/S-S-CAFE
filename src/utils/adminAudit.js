import { getFirebaseAuth } from './firebase';

const SS_ADMIN_USERS_KEY = 'ss_admin_users_directory_v2';
const SS_ADMIN_LOGINS_KEY = 'ss_admin_logins_history_v2';
const LEGACY_MASTER_ADMIN_KEY = 'ss_master_admin_auth_v2';

// Strip any legacy plaintext credential fields before storing or returning records
const sanitizeRecord = (record) => {
  if (!record || typeof record !== 'object') return record;
  const { password: _ignoredPwd, adminPassword: _ignoredAdminPwd, adminPin: _ignoredPin, ...safe } = record;
  return safe;
};

try {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(LEGACY_MASTER_ADMIN_KEY);
    sessionStorage.removeItem('ss_super_admin_authenticated');
  }
} catch {}

const getDeviceInfo = () => {
  if (typeof window === 'undefined' || !window.navigator) return 'Web Browser';
  const ua = window.navigator.userAgent;
  let browser = 'Chrome';
  if (ua.includes('Firefox')) browser = 'Firefox';
  else if (ua.includes('Safari') && !ua.includes('Chrome')) browser = 'Safari';
  else if (ua.includes('Edge')) browser = 'Edge';

  let os = 'Windows';
  if (ua.includes('Android')) os = 'Android Mobile';
  else if (ua.includes('iPhone') || ua.includes('iPad')) os = 'iOS Device';
  else if (ua.includes('Mac')) os = 'macOS';
  else if (ua.includes('Linux')) os = 'Linux';

  return `${browser} on ${os}`;
};

const getAuthHeaders = async () => {
  const auth = getFirebaseAuth();
  const user = auth?.currentUser;
  if (!user) return { 'Content-Type': 'application/json' };
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`
  };
};

/**
 * Record a User Registration Event via trusted server endpoint `/api/auth/audit`
 */
export const recordUserSignup = async ({
  uid,
  email,
  cafeName = '',
  ownerName = '',
  phone = '',
  city = '',
  plan = 'Pro Growth',
  role = 'owner'
}) => {
  const now = new Date().toISOString();
  const cleanUid = uid || `cafe_${Date.now().toString(36)}`;
  const cleanEmail = (email || '').trim();

  const newUserRecord = {
    id: cleanUid,
    uid: cleanUid,
    cafeName: (cafeName || 'My Cafe').trim(),
    ownerName: (ownerName || 'Cafe Owner').trim(),
    email: cleanEmail,
    phone: phone?.trim() || '',
    city: city?.trim() || '',
    plan: plan || 'Pro Growth',
    role: role || 'owner',
    status: 'active',
    registeredAt: now,
    lastLoginAt: now,
    loginCount: 1,
    device: getDeviceInfo()
  };

  try {
    const auth = getFirebaseAuth();
    if (auth?.currentUser) {
      const headers = await getAuthHeaders();
      await fetch('/api/auth/audit', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          ...newUserRecord,
          isSuccess: true,
          eventType: 'Registration / Signup'
        })
      });
    } else {
      const headers = await getAuthHeaders();
      await fetch('/api/admin/users', {
        method: 'POST',
        headers,
        body: JSON.stringify(newUserRecord)
      }).catch(() => {});
    }
  } catch {
    // Non-blocking audit call
  }

  return newUserRecord;
};

/**
 * Record a User Login Event via trusted server endpoint `/api/auth/audit`
 */
export const recordUserLogin = async ({
  uid,
  email,
  cafeName = '',
  ownerName = '',
  isSuccess = true,
  errorReason = ''
}) => {
  try {
    const headers = await getAuthHeaders();
    await fetch('/api/auth/audit', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        uid,
        email: (email || '').trim(),
        cafeName,
        ownerName,
        isSuccess,
        errorReason,
        device: getDeviceInfo(),
        eventType: isSuccess ? 'User Login' : 'Failed Login Attempt'
      })
    });
  } catch {
    // Non-blocking audit call
  }
};

/**
 * Get list of registered cafes / users for Super Admin Directory via `/api/admin/overview`
 */
export const getAdminUsers = async () => {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/admin/overview', { headers });
    if (res.ok) {
      const data = await res.json();
      if (data?.success && Array.isArray(data.users)) {
        return data.users.map(sanitizeRecord);
      }
    }
  } catch (e) {
    console.warn('Could not load admin users from backend:', e);
  }

  if (!import.meta.env.PROD) {
    try {
      const raw = localStorage.getItem(SS_ADMIN_USERS_KEY);
      if (raw) return JSON.parse(raw).map(sanitizeRecord);
    } catch {}
  }

  return [];
};

/**
 * Get Login History Logs via `/api/admin/overview`
 */
export const getAdminLoginHistory = async () => {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/admin/overview', { headers });
    if (res.ok) {
      const data = await res.json();
      if (data?.success && Array.isArray(data.loginLogs)) {
        return data.loginLogs.map(sanitizeRecord);
      }
    }
  } catch (e) {
    console.warn('Could not load admin login logs from backend:', e);
  }

  if (!import.meta.env.PROD) {
    try {
      const raw = localStorage.getItem(SS_ADMIN_LOGINS_KEY);
      if (raw) return JSON.parse(raw).map(sanitizeRecord);
    } catch {}
  }

  return [];
};

/**
 * Update user details in admin directory via `/api/admin/users`
 */
export const updateAdminUser = async (uid, updates) => {
  const safeUpdates = sanitizeRecord(updates);
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/admin/users', {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ uid, updates: safeUpdates })
    });
    return res.ok;
  } catch (e) {
    console.error('Error updating admin user:', e);
    return false;
  }
};

/**
 * Delete user from directory via `/api/admin/users`
 */
export const deleteAdminUser = async (uid) => {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/admin/users?uid=${encodeURIComponent(uid)}`, {
      method: 'DELETE',
      headers
    });
    return res.ok;
  } catch (e) {
    console.error('Error deleting admin user:', e);
    return false;
  }
};
