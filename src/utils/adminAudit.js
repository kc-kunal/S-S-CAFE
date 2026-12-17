import { getFirebaseDb } from './firebase';
import { doc, setDoc, collection, getDocs, deleteDoc } from 'firebase/firestore';

const SS_ADMIN_USERS_KEY = 'ss_admin_users_directory_v2';
const SS_ADMIN_LOGINS_KEY = 'ss_admin_logins_history_v2';
const LEGACY_MASTER_ADMIN_KEY = 'ss_master_admin_auth_v2';

// Strip any legacy plaintext credential fields before storing or returning records
const sanitizeRecord = (record) => {
  if (!record || typeof record !== 'object') return record;
  const { password: _ignoredPwd, adminPassword: _ignoredAdminPwd, adminPin: _ignoredPin, ...safe } = record;
  return safe;
};

// Clear any legacy local master-admin config key
try {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(LEGACY_MASTER_ADMIN_KEY);
    sessionStorage.removeItem('ss_super_admin_authenticated');
  }
} catch {
  // Ignore storage access errors
}

// Device / Browser Fingerprint helper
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

/**
 * Record a User Registration Event into Admin Directory (never stores passwords)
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
    const raw = localStorage.getItem(SS_ADMIN_USERS_KEY);
    const directory = (raw ? JSON.parse(raw) : []).map(sanitizeRecord);
    const existingIdx = directory.findIndex(u => u.email === cleanEmail || u.uid === cleanUid);
    if (existingIdx >= 0) {
      directory[existingIdx] = { ...directory[existingIdx], ...newUserRecord, loginCount: (directory[existingIdx].loginCount || 1) + 1 };
    } else {
      directory.unshift(newUserRecord);
    }
    localStorage.setItem(SS_ADMIN_USERS_KEY, JSON.stringify(directory));
  } catch (e) {
    console.warn('Error saving local admin user:', e);
  }

  recordLoginHistoryEntry({
    uid: cleanUid,
    email: cleanEmail,
    cafeName: newUserRecord.cafeName,
    ownerName: newUserRecord.ownerName,
    eventType: 'Registration / Signup',
    status: 'Success'
  });

  try {
    const db = getFirebaseDb();
    if (db) {
      await setDoc(doc(db, 'admin_audit_users', cleanUid), newUserRecord, { merge: true });
    }
  } catch (err) {
    console.warn('Could not sync user to Firestore audit table:', err);
  }

  return newUserRecord;
};

/**
 * Record a User Login Event (never stores passwords)
 */
export const recordUserLogin = async ({
  uid,
  email,
  cafeName = '',
  ownerName = '',
  isSuccess = true,
  errorReason = ''
}) => {
  const cleanEmail = (email || '').trim();
  const cleanUid = uid || cleanEmail;
  const now = new Date().toISOString();

  try {
    const raw = localStorage.getItem(SS_ADMIN_USERS_KEY);
    const directory = (raw ? JSON.parse(raw) : []).map(sanitizeRecord);
    const idx = directory.findIndex(u => (u.email || '').toLowerCase() === cleanEmail.toLowerCase() || u.uid === cleanUid);

    if (idx >= 0) {
      directory[idx] = {
        ...directory[idx],
        lastLoginAt: now,
        loginCount: (directory[idx].loginCount || 0) + 1,
        device: getDeviceInfo()
      };
      if (cafeName) directory[idx].cafeName = cafeName;
      if (ownerName) directory[idx].ownerName = ownerName;
    } else if (isSuccess) {
      directory.unshift({
        id: cleanUid,
        uid: cleanUid,
        cafeName: cafeName || 'Cafe Outlet',
        ownerName: ownerName || 'Owner',
        email: cleanEmail,
        plan: 'Pro Growth',
        role: 'owner',
        status: 'active',
        registeredAt: now,
        lastLoginAt: now,
        loginCount: 1,
        device: getDeviceInfo()
      });
    }
    localStorage.setItem(SS_ADMIN_USERS_KEY, JSON.stringify(directory));
  } catch (e) {
    console.warn('Error updating admin user directory on login:', e);
  }

  recordLoginHistoryEntry({
    uid: cleanUid,
    email: cleanEmail,
    cafeName: cafeName || 'Cafe Outlet',
    ownerName: ownerName || 'Owner',
    eventType: isSuccess ? 'User Login' : 'Failed Login Attempt',
    status: isSuccess ? 'Success' : `Failed (${errorReason || 'Invalid credentials'})`
  });

  try {
    const db = getFirebaseDb();
    if (db && cleanUid && cleanUid !== cleanEmail && isSuccess) {
      await setDoc(doc(db, 'admin_audit_users', cleanUid), {
        lastLoginAt: now,
        device: getDeviceInfo(),
        email: cleanEmail
      }, { merge: true });
    }
  } catch {
    // Non-blocking
  }
};

/**
 * Helper to record chronological login history entry (never stores passwords)
 */
const recordLoginHistoryEntry = (entry) => {
  try {
    const raw = localStorage.getItem(SS_ADMIN_LOGINS_KEY);
    const history = (raw ? JSON.parse(raw) : []).map(sanitizeRecord);
    const newEntry = sanitizeRecord({
      id: `login_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      timestamp: new Date().toISOString(),
      device: getDeviceInfo(),
      ...entry
    });
    history.unshift(newEntry);
    localStorage.setItem(SS_ADMIN_LOGINS_KEY, JSON.stringify(history.slice(0, 150)));

    const db = getFirebaseDb();
    if (db) {
      setDoc(doc(db, 'admin_login_logs', newEntry.id), newEntry).catch(() => {});
    }
  } catch (e) {
    console.warn('Error recording login history entry:', e);
  }
};

/**
 * Get list of registered cafes / users for Admin Directory (passwords redacted)
 */
export const getAdminUsers = async () => {
  let directory = [];

  try {
    const raw = localStorage.getItem(SS_ADMIN_USERS_KEY);
    if (raw) directory = JSON.parse(raw).map(sanitizeRecord);
  } catch {
    directory = [];
  }

  try {
    const db = getFirebaseDb();
    if (db) {
      const snap = await getDocs(collection(db, 'admin_audit_users'));
      snap.forEach(d => {
        const cloudUser = sanitizeRecord({ ...d.data(), id: d.id, uid: d.id });
        const idx = directory.findIndex(u => u.uid === cloudUser.uid || u.email === cloudUser.email);
        if (idx >= 0) {
          directory[idx] = { ...directory[idx], ...cloudUser };
        } else {
          directory.push(cloudUser);
        }
      });

      const cafesSnap = await getDocs(collection(db, 'cafes'));
      cafesSnap.forEach(d => {
        const c = d.data();
        if (c.ownerEmail) {
          const idx = directory.findIndex(u => u.email === c.ownerEmail || u.uid === d.id);
          if (idx === -1) {
            directory.push({
              id: d.id,
              uid: d.id,
              cafeName: c.cafeName || 'Cafe',
              ownerName: c.ownerName || 'Owner',
              email: c.ownerEmail,
              phone: c.phone || '',
              city: c.city || '',
              plan: 'Pro Growth',
              role: 'owner',
              status: 'active',
              registeredAt: c.createdAt || new Date().toISOString(),
              lastLoginAt: c.createdAt || new Date().toISOString(),
              loginCount: 1,
              device: 'Web Client'
            });
          }
        }
      });
    }
  } catch {
    // Non-blocking
  }

  try {
    localStorage.setItem(SS_ADMIN_USERS_KEY, JSON.stringify(directory.map(sanitizeRecord)));
  } catch {}

  return directory.map(sanitizeRecord);
};

/**
 * Get Login History Logs (passwords stripped)
 */
export const getAdminLoginHistory = async () => {
  let history = [];
  try {
    const raw = localStorage.getItem(SS_ADMIN_LOGINS_KEY);
    if (raw) {
      history = JSON.parse(raw).map(sanitizeRecord);
      localStorage.setItem(SS_ADMIN_LOGINS_KEY, JSON.stringify(history));
    }
  } catch {
    history = [];
  }

  try {
    const db = getFirebaseDb();
    if (db) {
      const snap = await getDocs(collection(db, 'admin_login_logs'));
      snap.forEach(d => {
        const entry = sanitizeRecord({ ...d.data(), id: d.id });
        if (!history.some(h => h.id === entry.id)) {
          history.push(entry);
        }
      });
      history.sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));
    }
  } catch {
    // Non-blocking
  }

  return history.map(sanitizeRecord);
};

/**
 * Update user details in admin directory
 */
export const updateAdminUser = async (uid, updates) => {
  const safeUpdates = sanitizeRecord(updates);
  try {
    const raw = localStorage.getItem(SS_ADMIN_USERS_KEY);
    const directory = (raw ? JSON.parse(raw) : []).map(sanitizeRecord);
    const idx = directory.findIndex(u => u.uid === uid || u.id === uid);
    if (idx >= 0) {
      directory[idx] = { ...directory[idx], ...safeUpdates };
      localStorage.setItem(SS_ADMIN_USERS_KEY, JSON.stringify(directory));
    }

    const db = getFirebaseDb();
    if (db) {
      await setDoc(doc(db, 'admin_audit_users', uid), safeUpdates, { merge: true });
    }
    return true;
  } catch (e) {
    console.error('Error updating admin user:', e);
    return false;
  }
};

/**
 * Delete user from directory
 */
export const deleteAdminUser = async (uid) => {
  try {
    const raw = localStorage.getItem(SS_ADMIN_USERS_KEY);
    let directory = (raw ? JSON.parse(raw) : []).map(sanitizeRecord);
    directory = directory.filter(u => u.uid !== uid && u.id !== uid);
    localStorage.setItem(SS_ADMIN_USERS_KEY, JSON.stringify(directory));

    const db = getFirebaseDb();
    if (db) {
      await deleteDoc(doc(db, 'admin_audit_users', uid));
    }
    return true;
  } catch (e) {
    console.error('Error deleting admin user:', e);
    return false;
  }
};
