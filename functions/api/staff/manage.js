import {
  jsonResponse,
  firestoreGetDoc,
  firestoreSetDoc,
  firestoreDeleteDoc,
  firestoreListCollection,
  identityLookupByEmail,
  identityCreateUser,
  identitySetDisabled
} from '../../_lib/firestoreAdmin.js';
import { requireCafeRole } from '../../_lib/firebaseAuthVerify.js';

const ALLOWED_STAFF_ROLES = ['manager', 'cashier', 'kitchen'];

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const cafeId = (url.searchParams.get('cafeId') || '').trim();

  let access;
  try {
    access = await requireCafeRole(context, cafeId, ['owner', 'manager']);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Unauthorized' }, err?.status || 401);
  }

  try {
    const members = await firestoreListCollection(
      access.projectId,
      access.accessToken,
      `cafes/${cafeId}/members`
    );
    return jsonResponse({ success: true, members }, 200);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Failed to load staff members' }, 500);
  }
}

export async function onRequestPost(context) {
  try {
    const body = await context.request.json();
    const cafeId = String(body?.cafeId || '').trim();

    let access;
    try {
      access = await requireCafeRole(context, cafeId, ['owner']);
    } catch (err) {
      return jsonResponse({ success: false, error: err?.message || 'Forbidden' }, err?.status || 403);
    }

    const email = String(body?.email || '').trim().toLowerCase();
    const password = String(body?.password || '');
    const displayName = String(body?.displayName || '').trim().slice(0, 80);
    const role = ALLOWED_STAFF_ROLES.includes(body?.role) ? body.role : 'cashier';

    if (!email || !email.includes('@')) {
      return jsonResponse({ success: false, error: 'Valid staff email required.' }, 400);
    }
    if (!displayName) {
      return jsonResponse({ success: false, error: 'Staff name required.' }, 400);
    }

    let staffUid = '';
    const existingAuthUser = await identityLookupByEmail(access.projectId, access.accessToken, email);
    if (existingAuthUser?.localId) {
      staffUid = existingAuthUser.localId;
      if (staffUid === access.user.uid) {
        return jsonResponse({ success: false, error: 'Owner account cannot be downgraded to staff.' }, 400);
      }
      await identitySetDisabled(access.projectId, access.accessToken, staffUid, false);
    } else {
      if (password.length < 6) {
        return jsonResponse({ success: false, error: 'Initial staff password kam se kam 6 characters ka hona chahiye.' }, 400);
      }
      const created = await identityCreateUser(access.projectId, access.accessToken, {
        email,
        password,
        displayName
      });
      staffUid = created.localId;
    }

    const nowIso = new Date().toISOString();
    const memberDoc = {
      uid: staffUid,
      email,
      displayName,
      role,
      status: 'active',
      createdAt: nowIso,
      createdBy: access.user.uid
    };

    const existingUserLookup = await firestoreGetDoc(access.projectId, access.accessToken, `users/${staffUid}`);
    const existingCafeIds = Array.isArray(existingUserLookup?.cafeIds) ? existingUserLookup.cafeIds : [];
    const cafeIds = Array.from(new Set([...existingCafeIds, cafeId]));

    await Promise.all([
      firestoreSetDoc(access.projectId, access.accessToken, `cafes/${cafeId}/members/${staffUid}`, memberDoc),
      firestoreSetDoc(access.projectId, access.accessToken, `users/${staffUid}`, {
        uid: staffUid,
        email,
        activeCafeId: cafeId,
        cafeIds,
        updatedAt: nowIso
      })
    ]);

    return jsonResponse({ success: true, member: memberDoc }, 201);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Failed to create staff account' }, 500);
  }
}

export async function onRequestPatch(context) {
  try {
    const body = await context.request.json();
    const cafeId = String(body?.cafeId || '').trim();
    const staffUid = String(body?.uid || '').trim();

    let access;
    try {
      access = await requireCafeRole(context, cafeId, ['owner']);
    } catch (err) {
      return jsonResponse({ success: false, error: err?.message || 'Forbidden' }, err?.status || 403);
    }

    if (!staffUid || staffUid === access.user.uid) {
      return jsonResponse({ success: false, error: 'Cannot modify owner account here.' }, 400);
    }

    const updates = {};
    if (body?.role && ALLOWED_STAFF_ROLES.includes(body.role)) {
      updates.role = body.role;
    }
    if (body?.status === 'active' || body?.status === 'disabled') {
      updates.status = body.status;
      await identitySetDisabled(access.projectId, access.accessToken, staffUid, body.status === 'disabled').catch(() => {});
    }

    if (Object.keys(updates).length === 0) {
      return jsonResponse({ success: false, error: 'No valid updates.' }, 400);
    }

    await firestoreSetDoc(
      access.projectId,
      access.accessToken,
      `cafes/${cafeId}/members/${staffUid}`,
      updates,
      Object.keys(updates)
    );

    return jsonResponse({ success: true }, 200);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Failed to update staff' }, 500);
  }
}

export async function onRequestDelete(context) {
  const url = new URL(context.request.url);
  const cafeId = (url.searchParams.get('cafeId') || '').trim();
  const staffUid = (url.searchParams.get('uid') || '').trim();

  let access;
  try {
    access = await requireCafeRole(context, cafeId, ['owner']);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Forbidden' }, err?.status || 403);
  }

  if (!staffUid || staffUid === access.user.uid) {
    return jsonResponse({ success: false, error: 'Cannot delete owner membership.' }, 400);
  }

  try {
    await firestoreDeleteDoc(access.projectId, access.accessToken, `cafes/${cafeId}/members/${staffUid}`);
    const userDoc = await firestoreGetDoc(access.projectId, access.accessToken, `users/${staffUid}`);
    if (userDoc) {
      const remaining = (userDoc.cafeIds || []).filter((id) => id !== cafeId);
      await firestoreSetDoc(
        access.projectId,
        access.accessToken,
        `users/${staffUid}`,
        {
          cafeIds: remaining,
          activeCafeId: remaining[0] || ''
        },
        ['cafeIds', 'activeCafeId']
      );
    }
    return jsonResponse({ success: true }, 200);
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Failed to remove staff' }, 500);
  }
}
