import { getPlace, itemCategories } from '../src/lpu-data.js';

const reportId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const moderationStatuses = ['approved', 'hidden'];
const dateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });

async function validateFields(body, time, isCategoryAllowed) {
  const { type, category, location, date } = body || {};
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  const description = typeof body?.description === 'string' ? body.description.trim() : '';
  const lastDate = Object.fromEntries(dateFormat.formatToParts(time).map(part => [part.type, part.value]));
  const latest = `${lastDate.year}-${lastDate.month}-${lastDate.day}`;
  const parsedDate = new Date(typeof date === 'string' ? `${date}T00:00:00Z` : NaN);
  const validCategory = isCategoryAllowed ? await isCategoryAllowed(category) : itemCategories.includes(category);
  if (!['Lost', 'Found'].includes(type) || !validCategory || !getPlace(location) ||
      typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(+parsedDate) || parsedDate.toISOString().slice(0, 10) !== date || date > latest ||
      title.length < 3 || title.length > 70 || description.length < 10 || description.length > 1000) {
    throw Object.assign(new Error('Check the item name, category, location, date, and description.'), { status: 400 });
  }
  return { title, description, type, category, location, date };
}

async function cleanReport(body, time, { isCategoryAllowed, allowPhotos = true, maxPhotoKb = 800 } = {}) {
  const id = body?.id;
  if (typeof id !== 'string' || !reportId.test(id)) {
    throw Object.assign(new Error('Check the item name, category, location, date, and description.'), { status: 400 });
  }
  const core = await validateFields(body, time, isCategoryAllowed);
  let photo = null;
  if (body.photo != null && body.photo !== '') {
    if (!allowPhotos) throw Object.assign(new Error('Photo uploads are currently disabled by an administrator.'), { status: 400 });
    const match = typeof body.photo === 'string' && /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(body.photo);
    if (match) photo = Buffer.from(match[1], 'base64');
    if (!photo || photo.length < 5 || photo.length > maxPhotoKb * 1024 ||
        photo[0] !== 0xff || photo[1] !== 0xd8 || photo[2] !== 0xff ||
        photo.at(-2) !== 0xff || photo.at(-1) !== 0xd9) {
      throw Object.assign(new Error('Choose a smaller photo or submit the report without one.'), { status: 400 });
    }
  }
  return { id, ...core, photo };
}

export function createReportRoutes({ db, isReportsEnabled, store, getSession, getRole, isAdmin, validCsrf, send, jsonBody, now }) {
  const fields = 'id, title, description, type, category, location, date, photo IS NOT NULL AS has_photo, status, resolved, reviewed_at';
  const adminFields = 'r.id, r.title, r.description, r.type, r.category, r.location, r.date, r.photo IS NOT NULL AS has_photo, r.status, r.resolved, r.created_at, r.reviewed_at, u.name AS reporter_name, u.email AS reporter_email';
  const ordered = 'ORDER BY created_at DESC, id DESC';

  function serialize(row) {
    return {
      id: row.id, title: row.title, description: row.description, type: row.type, category: row.category,
      location: row.location, date: row.date, campusVersion: 'lpu-v1', shared: true,
      color: row.type === 'Found' ? 'sage' : 'peach', resolved: Boolean(row.resolved), status: row.status,
      photo: row.has_photo ? `/api/reports/${row.id}/photo` : '',
    };
  }

  function serializeAdmin(row) {
    return {
      ...serialize(row),
      createdAt: row.created_at,
      reviewedAt: row.reviewed_at,
      reporterName: row.reporter_name || '',
      reporterEmail: row.reporter_email || '',
    };
  }

  return async function handleReports(request, response, path) {
    const session = await getSession(request);
    const admin = await isAdmin(session);
    const role = getRole ? await getRole(session) : (admin ? 'admin' : null);
    const enabled = await isReportsEnabled();
    const error = (status, message) => send(response, status, { error: message });
    const get = request.method === 'GET';
    const post = request.method === 'POST';

    if (get && path === '/api/reports') {
      const items = (await db.all(`SELECT ${fields} FROM item_reports WHERE status = 'approved' AND resolved = 0 ${ordered}`)).map(serialize);
      const mine = session ? (await db.all(`SELECT ${fields} FROM item_reports WHERE owner_id = ? ${ordered}`, session.id)).map(serialize) : [];
      return send(response, 200, { enabled, items, mine });
    }
    if (path.startsWith('/api/admin/') && !admin) {
      return session ? error(403, 'This account does not have admin access.') : error(401, 'Sign in to open the admin panel.');
    }
    if (get && path === '/api/admin/reports') {
      const rows = await db.all(`SELECT ${adminFields} FROM item_reports r LEFT JOIN users u ON u.id = r.owner_id ORDER BY r.created_at DESC, r.id DESC`);
      return send(response, 200, { reports: rows.map(serializeAdmin) });
    }
    if (get && path.startsWith('/api/reports/')) {
      const id = /^\/api\/reports\/([^/]+)\/photo$/.exec(path)?.[1];
      const row = id ? await db.get(`SELECT ${fields}, owner_id FROM item_reports WHERE id = ?`, id) : null;
      const publiclyVisible = row?.status === 'approved' && !row.resolved;
      if (!row?.has_photo || (!publiclyVisible && !admin && row.owner_id !== session?.id)) return error(404, 'Photo not found.');
      const photoRow = await db.get('SELECT photo FROM item_reports WHERE id = ?', id);
      if (!photoRow?.photo) return error(404, 'Photo not found.');
      response.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
      response.end(Buffer.from(photoRow.photo));
      return true;
    }
    if (!post) return error(404, 'Report endpoint not found.');
    if (!session) return error(401, 'Sign in to continue.');
    if (!validCsrf(session, request)) return error(403, 'Refresh the page and try again.');

    if (path === '/api/reports') {
      if (!enabled) return error(503, 'Report review is unavailable.');
      const allowPhotos = store ? (await store.getSetting('allowPhotoUploads')) !== 'false' : true;
      const maxPhotoKb = store ? Number.parseInt(await store.getSetting('maxPhotoKb'), 10) || 800 : 800;
      const row = await cleanReport(await jsonBody(request, 1150 * 1024), now(), {
        isCategoryAllowed: store?.isCategoryAllowed,
        allowPhotos,
        maxPhotoKb,
      });
      if (!validCsrf(await getSession(request), request)) return error(403, 'Refresh the page and try again.');
      const initialStatus = store && (await store.getSetting('requireReportApproval')) === 'false' ? 'approved' : 'pending';
      await db.run(
        `INSERT INTO item_reports (id, owner_id, title, description, type, category, location, date, photo, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
        row.id, session.id, row.title, row.description, row.type, row.category, row.location, row.date, row.photo, initialStatus, now(),
      );
      const saved = await db.get(`SELECT ${fields}, owner_id FROM item_reports WHERE id = ?`, row.id);
      if (!saved || saved.owner_id !== session.id) return error(409, 'That report could not be saved. Open a new report and try again.');
      await store?.logActivity({ actorEmail: session.email, actorRole: role || 'user', action: 'report.submitted', targetType: 'report', targetId: row.id, details: `${row.type}: ${row.title}` });
      const placeName = getPlace(row.location)?.name || 'Campus';
      if (initialStatus === 'approved') {
        await store?.createNotification({
          title: `${row.type} item: ${row.title}`,
          message: `${placeName} · ${row.category}`,
          level: row.type === 'Found' ? 'info' : 'warning',
          kind: 'item_published',
          audience: 'all',
          reportId: row.id,
          createdBy: session.email,
        });
      } else {
        await store?.createNotification({
          title: `Submitted for review: ${row.title}`,
          message: `Your ${row.type.toLowerCase()} report at ${placeName} is awaiting moderator approval.`,
          level: 'info',
          kind: 'report_status',
          audience: 'user',
          userId: session.id,
          reportId: row.id,
          createdBy: session.email,
        });
      }
      return send(response, 201, { report: serialize(saved) });
    }

    const ownId = /^\/api\/reports\/([^/]+)\/reunite$/.exec(path)?.[1];
    if (ownId) {
      const updated = await db.run('UPDATE item_reports SET resolved = 1 WHERE id = ? AND owner_id = ?', ownId, session.id);
      if (!updated.changes) return error(404, 'Report not found.');
      const reunited = await db.get(`SELECT ${fields}, owner_id FROM item_reports WHERE id = ?`, ownId);
      await store?.logActivity({ actorEmail: session.email, actorRole: role || 'user', action: 'report.reunited_by_owner', targetType: 'report', targetId: ownId });
      if (reunited?.status === 'approved') {
        await store?.createNotification({
          title: `Reunited: ${reunited.title}`,
          message: `Marked as reunited at ${getPlace(reunited.location)?.name || 'Campus'}.`,
          level: 'info',
          kind: 'item_reunited',
          audience: 'all',
          reportId: ownId,
          createdBy: session.email,
        });
      }
      return send(response, 200, { report: serialize(reunited) });
    }

    const editId = /^\/api\/admin\/reports\/([^/]+)\/edit$/.exec(path)?.[1];
    if (editId) {
      const body = await jsonBody(request);
      const activeSession = await getSession(request);
      if (!(await isAdmin(activeSession)) || !validCsrf(activeSession, request)) return error(403, 'Refresh the page and try again.');
      const current = await db.get(`SELECT ${fields}, owner_id FROM item_reports WHERE id = ?`, editId);
      if (!current) return error(404, 'Report not found.');
      const fieldsClean = await validateFields(body, now(), store?.isCategoryAllowed);
      await db.run(
        'UPDATE item_reports SET title = ?, description = ?, type = ?, category = ?, location = ?, date = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?',
        fieldsClean.title, fieldsClean.description, fieldsClean.type, fieldsClean.category, fieldsClean.location, fieldsClean.date, activeSession.id, now(), editId,
      );
      await store?.logActivity({ actorEmail: activeSession.email, actorRole: (await getRole?.(activeSession)) || 'admin', action: 'report.edited', targetType: 'report', targetId: editId, details: fieldsClean.title });
      return send(response, 200, { report: serializeAdmin(await db.get(`SELECT ${adminFields} FROM item_reports r LEFT JOIN users u ON u.id = r.owner_id WHERE r.id = ?`, editId)) });
    }

    const adminReuniteId = /^\/api\/admin\/reports\/([^/]+)\/reunite$/.exec(path)?.[1];
    if (adminReuniteId) {
      const activeSession = await getSession(request);
      if (!(await isAdmin(activeSession)) || !validCsrf(activeSession, request)) return error(403, 'Refresh the page and try again.');
      const res = await db.run('UPDATE item_reports SET resolved = 1, reviewed_by = ?, reviewed_at = ? WHERE id = ? AND resolved = 0', activeSession.id, now(), adminReuniteId);
      if (!res.changes) return error(409, 'Report not found or already reunited.');
      const updated = await db.get(`SELECT ${adminFields} FROM item_reports r LEFT JOIN users u ON u.id = r.owner_id WHERE r.id = ?`, adminReuniteId);
      await store?.logActivity({ actorEmail: activeSession.email, actorRole: (await getRole?.(activeSession)) || 'admin', action: 'report.reunited_by_admin', targetType: 'report', targetId: adminReuniteId });
      await store?.createNotification({
        title: `Reunited: ${updated.title}`,
        message: `Marked as reunited at ${getPlace(updated.location)?.name || 'Campus'}.`,
        level: 'info',
        kind: 'item_reunited',
        audience: 'all',
        reportId: adminReuniteId,
        createdBy: activeSession.email,
      });
      return send(response, 200, { report: serializeAdmin(updated) });
    }

    const deleteId = /^\/api\/admin\/reports\/([^/]+)\/delete$/.exec(path)?.[1];
    if (deleteId) {
      const activeSession = await getSession(request);
      const activeRole = getRole ? await getRole(activeSession) : ((await isAdmin(activeSession)) ? 'admin' : null);
      if (activeRole !== 'admin' || !validCsrf(activeSession, request)) return error(403, 'Only admins can permanently delete reports.');
      const current = await db.get(`SELECT ${fields}, owner_id FROM item_reports WHERE id = ?`, deleteId);
      if (!current) return error(404, 'Report not found.');
      await db.run('DELETE FROM notifications WHERE report_id = ?', deleteId);
      await db.run('DELETE FROM item_reports WHERE id = ?', deleteId);
      await store?.logActivity({ actorEmail: activeSession.email, actorRole: activeRole, action: 'report.deleted', targetType: 'report', targetId: deleteId, details: current.title });
      return send(response, 200, { deleted: deleteId });
    }

    const reviewId = /^\/api\/admin\/reports\/([^/]+)$/.exec(path)?.[1];
    if (reviewId) {
      const body = await jsonBody(request);
      if (!moderationStatuses.includes(body?.status) || !['pending', ...moderationStatuses].includes(body?.previousStatus)) return error(400, 'Choose a valid report status.');
      const activeSession = await getSession(request);
      if (!(await isAdmin(activeSession)) || !validCsrf(activeSession, request)) return error(403, 'Refresh the page and try again.');
      const current = await db.get(`SELECT ${fields}, owner_id FROM item_reports WHERE id = ?`, reviewId);
      if (!current) return error(404, 'Report not found.');
      const res = !current.resolved
        ? await db.run('UPDATE item_reports SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ? AND status = ? AND resolved = 0', body.status, session.id, now(), reviewId, body.previousStatus)
        : { changes: 0 };
      if (!res.changes) return error(409, 'This report changed. Reload the queue before reviewing it.');
      await store?.logActivity({ actorEmail: activeSession.email, actorRole: (await getRole?.(activeSession)) || 'admin', action: `report.${body.status}`, targetType: 'report', targetId: reviewId, details: current.title });
      const placeName = getPlace(current.location)?.name || 'Campus';
      if (body.status === 'approved') {
        await store?.createNotification({
          title: `${current.type} item: ${current.title}`,
          message: `${placeName} · ${current.category}`,
          level: current.type === 'Found' ? 'info' : 'warning',
          kind: 'item_published',
          audience: 'all',
          reportId: reviewId,
          createdBy: activeSession.email,
        });
        await store?.createNotification({
          title: `Report published: ${current.title}`,
          message: `Your ${current.type.toLowerCase()} report is now visible on Lost & found.`,
          level: 'info',
          kind: 'report_status',
          audience: 'user',
          userId: current.owner_id,
          reportId: reviewId,
          createdBy: activeSession.email,
        });
      } else {
        await db.run("UPDATE notifications SET active = 0 WHERE report_id = ? AND audience = 'all'", reviewId);
        await store?.createNotification({
          title: `Report hidden: ${current.title}`,
          message: `A moderator hid this report from the public Lost & found board.`,
          level: 'warning',
          kind: 'report_status',
          audience: 'user',
          userId: current.owner_id,
          reportId: reviewId,
          createdBy: activeSession.email,
        });
      }
      return send(response, 200, { report: serializeAdmin(await db.get(`SELECT ${adminFields} FROM item_reports r LEFT JOIN users u ON u.id = r.owner_id WHERE r.id = ?`, reviewId)) });
    }
    return error(404, 'Report endpoint not found.');
  };
}
