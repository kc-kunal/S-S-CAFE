import {
  jsonResponse,
  getGoogleAccessToken,
  firestoreGetDoc,
  firestoreSetDoc
} from '../../_lib/firestoreAdmin.js';
import { verifyFirebaseIdToken } from '../../_lib/firebaseAuthVerify.js';

export async function onRequestPost(context) {
  try {
    const body = await context.request.json();
    const isSuccess = body?.isSuccess !== false;

    const auth = await getGoogleAccessToken(context.env);
    if (auth.error === 'SERVER_ADMIN_NOT_CONFIGURED') {
      return jsonResponse({ success: false, error: 'SERVER_ADMIN_NOT_CONFIGURED' }, 503);
    }

    const nowIso = new Date().toISOString();
    const logId = `login_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const device = String(body?.device || 'Web Client').slice(0, 80);

    if (isSuccess) {
      let tokenUser;
      try {
        tokenUser = await verifyFirebaseIdToken(context.request, context.env);
      } catch (err) {
        return jsonResponse({ success: false, error: 'Authentication token required.' }, 401);
      }

      const uid = tokenUser.uid;
      const email = String(tokenUser.email || body?.email || '').trim().slice(0, 120);
      const eventType = body?.eventType === 'Registration / Signup' ? 'Registration / Signup' : 'User Login';

      const existing = await firestoreGetDoc(auth.projectId, auth.accessToken, `admin_audit_users/${uid}`);
      const prevCount = Number(existing?.loginCount || 0);

      const userAuditPayload = {
        id: uid,
        uid,
        email,
        cafeName: String(body?.cafeName || existing?.cafeName || 'S&S Cafe').trim().slice(0, 120),
        ownerName: String(body?.ownerName || existing?.ownerName || 'Cafe Owner').trim().slice(0, 120),
        phone: String(body?.phone || existing?.phone || '').trim().slice(0, 30),
        city: String(body?.city || existing?.city || '').trim().slice(0, 60),
        plan: String(body?.plan || existing?.plan || 'Pro Growth').slice(0, 60),
        role: String(body?.role || existing?.role || 'owner').slice(0, 30),
        status: String(existing?.status || 'active'),
        registeredAt: existing?.registeredAt || nowIso,
        lastLoginAt: nowIso,
        loginCount: prevCount + 1,
        device
      };

      await Promise.all([
        firestoreSetDoc(auth.projectId, auth.accessToken, `admin_audit_users/${uid}`, userAuditPayload),
        firestoreSetDoc(auth.projectId, auth.accessToken, `admin_login_logs/${logId}`, {
          id: logId,
          uid,
          email,
          cafeName: userAuditPayload.cafeName,
          ownerName: userAuditPayload.ownerName,
          eventType,
          status: 'Success',
          device,
          timestamp: nowIso
        })
      ]);

      return jsonResponse({ success: true }, 200);
    }

    // Failed login audit entry (email + reason only — never password)
    const email = String(body?.email || '').trim().slice(0, 120);
    const errorReason = String(body?.errorReason || 'Invalid credentials').slice(0, 120);
    await firestoreSetDoc(auth.projectId, auth.accessToken, `admin_login_logs/${logId}`, {
      id: logId,
      uid: email || 'unknown',
      email,
      cafeName: String(body?.cafeName || 'Cafe Outlet').slice(0, 120),
      ownerName: String(body?.ownerName || 'Owner').slice(0, 120),
      eventType: 'Failed Login Attempt',
      status: `Failed (${errorReason})`,
      device,
      timestamp: nowIso
    });

    return jsonResponse({ success: true }, 200);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Audit logging failed' }, 500);
  }
}
