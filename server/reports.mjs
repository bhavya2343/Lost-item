import { getPlace, itemCategories } from '../src/lpu-data.js';

const reportId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const moderationStatuses = ['approved', 'hidden'];
const dateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });

function validateFields(body, time, isCategoryAllowed) {
  const { type, category, location, date } = body || {};
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  const description = typeof body?.description === 'string' ? body.description.trim() : '';
  const lastDate = Object.fromEntries(dateFormat.formatToParts(time).map(part => [part.type, part.value]));
  const latest = `${lastDate.year}-${lastDate.month}-${lastDate.day}`;
  const parsedDate = new Date(typeof date === 'string' ? `${date}T00:00:00Z` : NaN);
  const validCategory = isCategoryAllowed ? isCategoryAllowed(category) : itemCategories.includes(category);
  if (!['Lost', 'Found'].includes(type) || !validCategory || !getPlace(location) ||
      typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(+parsedDate) || parsedDate.toISOString().slice(0, 10) !== date || date > latest ||
      title.length < 3 || title.length > 70 || description.length < 10 || description.length > 1000) {
    throw Object.assign(new Error('Check the item name, category, location, date, and description.'), { status: 400 });
  }
  return { title, description, type, category, location, date };
}

function cleanReport(body, time, { isCategoryAllowed, allowPhotos = true, maxPhotoKb = 800 } = {}) {
  const id = body?.id;
  if (typeof id !== 'string' || !reportId.test(id)) {
    throw Object.assign(new Error('Check the item name, category, location, date, and description.'), { status: 400 });
  }
  const core = validateFields(body, time, isCategoryAllowed);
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

export function createReportRoutes({ db, enabled, store, getSession, getRole, isAdmin, validCsrf, send, jsonBody, now }) {
  db.exec(`CREATE TABLE IF NOT EXISTS item_reports (
    id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id),
    title TEXT NOT NULL, description TEXT NOT NULL, type TEXT NOT NULL CHECK(type IN ('Lost','Found')),
    category TEXT NOT NULL, location TEXT NOT NULL, date TEXT NOT NULL, photo BLOB,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','hidden')),
    resolved INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL,
    reviewed_by TEXT REFERENCES users(id), reviewed_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS item_reports_owner ON item_reports(owner_id, created_at);
  CREATE INDEX IF NOT EXISTS item_reports_public ON item_reports(status, resolved, created_at);`);

  const fields = 'id, title, description, type, category, location, date, photo IS NOT NULL AS has_photo, status, resolved, reviewed_at';
  const adminFields = 'r.id, r.title, r.description, r.type, r.category, r.location, r.date, r.photo IS NOT NULL AS has_photo, r.status, r.resolved, r.created_at, r.reviewed_at, u.name AS reporter_name, u.email AS reporter_email';
  const ordered = 'ORDER BY created_at DESC, id DESC';
  const publicReports = db.prepare(`SELECT ${fields} FROM item_reports WHERE status = 'approved' AND resolved = 0 ${ordered}`);
  const mine = db.prepare(`SELECT ${fields} FROM item_reports WHERE owner_id = ? ${ordered}`);
  const allReports = db.prepare(`SELECT ${adminFields} FROM item_reports r LEFT JOIN users u ON u.id = r.owner_id ORDER BY r.created_at DESC, r.id DESC`);
  const byId = db.prepare(`SELECT ${fields}, owner_id FROM item_reports WHERE id = ?`);
  const adminById = db.prepare(`SELECT ${adminFields} FROM item_reports r LEFT JOIN users u ON u.id = r.owner_id WHERE r.id = ?`);
  const photoFor = db.prepare('SELECT photo FROM item_reports WHERE id = ?');
  const insert = db.prepare(`INSERT INTO item_reports (id, owner_id, title, description, type, category, location, date, photo, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`);
  const resolve = db.prepare('UPDATE item_reports SET resolved = 1 WHERE id = ? AND owner_id = ?');
  const adminResolve = db.prepare('UPDATE item_reports SET resolved = 1, reviewed_by = ?, reviewed_at = ? WHERE id = ? AND resolved = 0');
  const updateDetails = db.prepare('UPDATE item_reports SET title = ?, description = ?, type = ?, category = ?, location = ?, date = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?');
  const review = db.prepare('UPDATE item_reports SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ? AND status = ? AND resolved = 0');
  const removeReport = db.prepare('DELETE FROM item_reports WHERE id = ?');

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
    const session = getSession(request);
    const admin = isAdmin(session);
    const role = getRole ? getRole(session) : (admin ? 'admin' : null);
    const error = (status, message) => send(response, status, { error: message });
    const get = request.method === 'GET';
    const post = request.method === 'POST';

    if (get && path === '/api/reports') {
      return send(response, 200, { enabled, items: publicReports.all().map(serialize), mine: session ? mine.all(session.id).map(serialize) : [] });
    }
    if (path.startsWith('/api/admin/') && !admin) {
      return session ? error(403, 'This account does not have admin access.') : error(401, 'Sign in to open the admin panel.');
    }
    if (get && path === '/api/admin/reports') {
      return send(response, 200, { reports: allReports.all().map(serializeAdmin) });
    }
    if (get && path.startsWith('/api/reports/')) {
      const id = /^\/api\/reports\/([^/]+)\/photo$/.exec(path)?.[1];
      const row = id && byId.get(id);
      const publiclyVisible = row?.status === 'approved' && !row.resolved;
      if (!row?.has_photo || (!publiclyVisible && !admin && row.owner_id !== session?.id)) return error(404, 'Photo not found.');
      response.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
      return response.end(photoFor.get(id).photo);
    }
    if (!post) return error(404, 'Report endpoint not found.');
    if (!session) return error(401, 'Sign in to continue.');
    if (!validCsrf(session, request)) return error(403, 'Refresh the page and try again.');

    if (path === '/api/reports') {
      if (!enabled) return error(503, 'Report review is unavailable.');
      const allowPhotos = store ? store.getSetting('allowPhotoUploads') !== 'false' : true;
      const maxPhotoKb = store ? Number.parseInt(store.getSetting('maxPhotoKb'), 10) || 800 : 800;
      const row = cleanReport(await jsonBody(request, 1150 * 1024), now(), {
        isCategoryAllowed: store?.isCategoryAllowed,
        allowPhotos,
        maxPhotoKb,
      });
      if (!validCsrf(getSession(request), request)) return error(403, 'Refresh the page and try again.');
      const initialStatus = store?.getSetting('requireReportApproval') === 'false' ? 'approved' : 'pending';
      insert.run(row.id, session.id, row.title, row.description, row.type, row.category, row.location, row.date, row.photo, initialStatus, now());
      const saved = byId.get(row.id);
      if (saved.owner_id !== session.id) return error(409, 'That report could not be saved. Open a new report and try again.');
      store?.logActivity({ actorEmail: session.email, actorRole: role || 'user', action: 'report.submitted', targetType: 'report', targetId: row.id, details: `${row.type}: ${row.title}` });
      return send(response, 201, { report: serialize(saved) });
    }

    const ownId = /^\/api\/reports\/([^/]+)\/reunite$/.exec(path)?.[1];
    if (ownId) {
      if (!resolve.run(ownId, session.id).changes) return error(404, 'Report not found.');
      store?.logActivity({ actorEmail: session.email, actorRole: role || 'user', action: 'report.reunited_by_owner', targetType: 'report', targetId: ownId });
      return send(response, 200, { report: serialize(byId.get(ownId)) });
    }

    const editId = /^\/api\/admin\/reports\/([^/]+)\/edit$/.exec(path)?.[1];
    if (editId) {
      const body = await jsonBody(request);
      const activeSession = getSession(request);
      if (!isAdmin(activeSession) || !validCsrf(activeSession, request)) return error(403, 'Refresh the page and try again.');
      const current = byId.get(editId);
      if (!current) return error(404, 'Report not found.');
      const fieldsClean = validateFields(body, now(), store?.isCategoryAllowed);
      updateDetails.run(fieldsClean.title, fieldsClean.description, fieldsClean.type, fieldsClean.category, fieldsClean.location, fieldsClean.date, activeSession.id, now(), editId);
      store?.logActivity({ actorEmail: activeSession.email, actorRole: getRole?.(activeSession) || 'admin', action: 'report.edited', targetType: 'report', targetId: editId, details: fieldsClean.title });
      return send(response, 200, { report: serializeAdmin(adminById.get(editId)) });
    }

    const adminReuniteId = /^\/api\/admin\/reports\/([^/]+)\/reunite$/.exec(path)?.[1];
    if (adminReuniteId) {
      const activeSession = getSession(request);
      if (!isAdmin(activeSession) || !validCsrf(activeSession, request)) return error(403, 'Refresh the page and try again.');
      if (!adminResolve.run(activeSession.id, now(), adminReuniteId).changes) return error(409, 'Report not found or already reunited.');
      store?.logActivity({ actorEmail: activeSession.email, actorRole: getRole?.(activeSession) || 'admin', action: 'report.reunited_by_admin', targetType: 'report', targetId: adminReuniteId });
      return send(response, 200, { report: serializeAdmin(adminById.get(adminReuniteId)) });
    }

    const deleteId = /^\/api\/admin\/reports\/([^/]+)\/delete$/.exec(path)?.[1];
    if (deleteId) {
      const activeSession = getSession(request);
      const activeRole = getRole ? getRole(activeSession) : (isAdmin(activeSession) ? 'admin' : null);
      if (activeRole !== 'admin' || !validCsrf(activeSession, request)) return error(403, 'Only admins can permanently delete reports.');
      const current = byId.get(deleteId);
      if (!current) return error(404, 'Report not found.');
      removeReport.run(deleteId);
      store?.logActivity({ actorEmail: activeSession.email, actorRole: activeRole, action: 'report.deleted', targetType: 'report', targetId: deleteId, details: current.title });
      return send(response, 200, { deleted: deleteId });
    }

    const reviewId = /^\/api\/admin\/reports\/([^/]+)$/.exec(path)?.[1];
    if (reviewId) {
      const body = await jsonBody(request);
      if (!moderationStatuses.includes(body?.status) || !['pending', ...moderationStatuses].includes(body?.previousStatus)) return error(400, 'Choose a valid report status.');
      const activeSession = getSession(request);
      if (!isAdmin(activeSession) || !validCsrf(activeSession, request)) return error(403, 'Refresh the page and try again.');
      const current = byId.get(reviewId);
      if (!current) return error(404, 'Report not found.');
      if (current.resolved || !review.run(body.status, session.id, now(), reviewId, body.previousStatus).changes) {
        return error(409, 'This report changed. Reload the queue before reviewing it.');
      }
      store?.logActivity({ actorEmail: activeSession.email, actorRole: getRole?.(activeSession) || 'admin', action: `report.${body.status}`, targetType: 'report', targetId: reviewId, details: current.title });
      return send(response, 200, { report: serializeAdmin(adminById.get(reviewId)) });
    }
    return error(404, 'Report endpoint not found.');
  };
}
