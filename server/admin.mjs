import { randomUUID } from 'node:crypto';
import { getPlace, itemCategories, places } from '../src/lpu-data.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const VALID_ROLES = ['admin', 'moderator'];
const COMPLAINT_STATUSES = ['open', 'in_progress', 'resolved', 'dismissed'];
const NOTIFICATION_LEVELS = ['info', 'warning', 'urgent'];
const MAP_STATUSES = ['open', 'caution', 'closed'];

const DEFAULT_CONTENT = [
  ['campus_announcement', 'Campus notice', 'Verify Lost & Found details on campus before sharing personal contact information.'],
  ['lost_found_rules', 'Lost & Found guidelines', 'Include item colour, brand, and campus block. Keep phone numbers and ID numbers out of public descriptions.'],
  ['support_guidance', 'Support & safety', 'For urgent lost ID cards or security concerns on campus, contact LPU Campus Security or Student Support in Block 32.'],
];

const DEFAULT_SETTINGS = {
  siteBanner: '',
  maintenanceMode: 'false',
  requireReportApproval: 'true',
  allowPhotoUploads: 'true',
  maxPhotoKb: '800',
  helplinePhone: '01824-501227',
  supportEmail: '',
  requireSignInForComplaints: 'false',
  rateLimitPerMinute: '30',
  sessionLifetimeHours: '168',
};

const PUBLIC_SETTING_KEYS = new Set([
  'siteBanner',
  'maintenanceMode',
  'requireReportApproval',
  'allowPhotoUploads',
  'maxPhotoKb',
  'helplinePhone',
  'supportEmail',
  'requireSignInForComplaints',
]);

function clampInt(value, min, max, fallback) {
  const num = Number.parseInt(String(value), 10);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function createAdminStore({ db, now }) {
  async function seed() {
    const time = now();
    for (let index = 0; index < itemCategories.length; index++) {
      await db.run(
        'INSERT INTO categories (name, active, sort_order, built_in, updated_at) VALUES (?, 1, ?, 1, ?) ON CONFLICT (name) DO NOTHING',
        itemCategories[index], index, time,
      );
    }
    for (const [key, title, body] of DEFAULT_CONTENT) {
      await db.run(
        'INSERT INTO content_blocks (key, title, body, updated_by, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (key) DO NOTHING',
        key, title, body, 'system', time,
      );
    }
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      await db.run(
        'INSERT INTO system_settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (key) DO NOTHING',
        key, value, 'system', time,
      );
    }
  }

  async function getSetting(key) {
    const row = await db.get('SELECT value FROM system_settings WHERE key = ?', key);
    return row?.value ?? DEFAULT_SETTINGS[key] ?? '';
  }

  async function getAllSettings() {
    const map = { ...DEFAULT_SETTINGS };
    const rows = await db.all('SELECT key, value FROM system_settings ORDER BY key ASC');
    for (const row of rows) map[row.key] = row.value;
    return map;
  }

  async function getPublicSiteData() {
    const all = await getAllSettings();
    const settings = Object.fromEntries(Object.entries(all).filter(([key]) => PUBLIC_SETTING_KEYS.has(key)));
    const catRows = await db.all('SELECT name, active FROM categories ORDER BY sort_order ASC, name ASC');
    const categories = catRows.filter(c => c.active).map(c => c.name);
    const notifications = await db.all(
      "SELECT id, title, message, level, kind, report_id, created_at FROM notifications WHERE active = 1 AND audience = 'all' AND kind = 'announcement' ORDER BY created_at DESC LIMIT 10",
    );
    const content = await db.all('SELECT key, title, body, updated_at FROM content_blocks ORDER BY key ASC');
    const mapOverrides = await db.all('SELECT place_id, status, note, updated_at FROM map_overrides');
    return { settings, categories: categories.length ? categories : itemCategories, notifications, content, mapOverrides };
  }

  async function logActivity({ actorEmail = '', actorRole = 'system', action, targetType = '', targetId = '', details = '' }) {
    await db.run(
      'INSERT INTO activity_logs (id, actor_email, actor_role, action, target_type, target_id, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      randomUUID(),
      String(actorEmail).slice(0, 320),
      String(actorRole).slice(0, 32),
      String(action).slice(0, 80),
      String(targetType).slice(0, 40),
      String(targetId).slice(0, 120),
      String(details).slice(0, 500),
      now(),
    );
  }

  async function createNotification({ title, message, level = 'info', kind = 'announcement', audience = 'all', userId = null, reportId = null, createdBy = 'system' }) {
    const id = randomUUID();
    const time = now();
    await db.run(
      'INSERT INTO notifications (id, title, message, level, kind, audience, user_id, report_id, active, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)',
      id,
      String(title).slice(0, 120),
      String(message).slice(0, 300),
      NOTIFICATION_LEVELS.includes(level) ? level : 'info',
      String(kind).slice(0, 32),
      audience === 'user' ? 'user' : 'all',
      userId,
      reportId,
      String(createdBy).slice(0, 320),
      time,
    );
    return { id, title, message, level, kind, audience, report_id: reportId, active: true, created_at: time };
  }

  return {
    seed,
    createNotification,
    getDbRole: async email => (await db.get('SELECT role FROM admin_roles WHERE email = ?', email))?.role || null,
    hasRoles: async () => (await db.get('SELECT 1 AS ok FROM admin_roles LIMIT 1')) != null,
    isCategoryAllowed: async name => typeof name === 'string' && Boolean(await db.get('SELECT 1 AS ok FROM categories WHERE name = ? AND active = 1', name)),
    getSetting,
    getAllSettings,
    getPublicSiteData,
    logActivity,
    getRateLimit: async () => clampInt(await getSetting('rateLimitPerMinute'), 5, 300, 30),
    getSessionLifetimeMs: async () => clampInt(await getSetting('sessionLifetimeHours'), 1, 720, 168) * 60 * 60 * 1000,
  };
}

export function createAdminRoutes({ db, store, enabled, adminAddresses, getSession, getRole, validCsrf, send, jsonBody, now, clientId, origins, secure }) {
  const err = (response, status, message) => send(response, status, { error: message });

  async function requireStaff(request, response, adminOnly = false) {
    const session = await getSession(request);
    if (!session) { err(response, 401, 'Sign in to open the admin panel.'); return null; }
    const role = await getRole(session);
    if (!role) { err(response, 403, 'This account does not have admin access.'); return null; }
    if (adminOnly && role !== 'admin') { err(response, 403, 'Only admins can manage this section.'); return null; }
    if (request.method === 'POST' && !validCsrf(session, request)) { err(response, 403, 'Refresh the page and try again.'); return null; }
    return { session, role };
  }

  return async function handleAdmin(request, response, path) {
    const method = request.method;
    const session = await getSession(request);

    if (method === 'GET' && path === '/api/site') {
      return send(response, 200, await store.getPublicSiteData());
    }

    if (method === 'GET' && path === '/api/notifications') {
      const rows = session
        ? await db.all(
            `SELECT id, title, message, level, kind, audience, report_id, created_at
            FROM notifications
            WHERE active = 1 AND (audience = 'all' OR (audience = 'user' AND user_id = ?))
            ORDER BY created_at DESC LIMIT 60`,
            session.id,
          )
        : await db.all(
            `SELECT id, title, message, level, kind, audience, report_id, created_at
            FROM notifications
            WHERE active = 1 AND audience = 'all'
            ORDER BY created_at DESC LIMIT 60`,
          );
      return send(response, 200, { notifications: rows });
    }

    if (method === 'GET' && path === '/api/complaints/mine') {
      if (!session) return err(response, 401, 'Sign in to view your complaints.');
      const items = await db.all('SELECT id, subject, category, details, report_id, status, resolution_note, created_at, updated_at FROM complaints WHERE user_id = ? ORDER BY created_at DESC', session.id);
      return send(response, 200, { complaints: items });
    }

    if (method === 'POST' && path === '/api/complaints') {
      const requireAuth = (await store.getSetting('requireSignInForComplaints')) === 'true';
      if (requireAuth && !session) return err(response, 401, 'Sign in to submit a complaint.');
      if (session && !validCsrf(session, request)) return err(response, 403, 'Refresh the page and try again.');
      const body = await jsonBody(request);
      const subject = typeof body?.subject === 'string' ? body.subject.trim() : '';
      const category = typeof body?.category === 'string' ? body.category.trim() : '';
      const details = typeof body?.details === 'string' ? body.details.trim() : '';
      const reportId = typeof body?.reportId === 'string' && body.reportId.trim() ? body.reportId.trim().slice(0, 64) : null;
      if (subject.length < 4 || subject.length > 120 || details.length < 10 || details.length > 1500 || !['Report dispute', 'Map correction', 'Safety concern', 'Account issue', 'Other'].includes(category)) {
        return err(response, 400, 'Enter a subject (4–120 chars), category, and details (10+ chars).');
      }
      const id = randomUUID();
      const time = now();
      await db.run(
        'INSERT INTO complaints (id, user_id, reporter_name, reporter_email, subject, category, details, report_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        id, session?.id || null, session?.name || 'Guest visitor', session?.email || '', subject, category, details, reportId, 'open', time, time,
      );
      await store.logActivity({
        actorEmail: session?.email || 'guest',
        actorRole: session ? ((await getRole(session)) || 'user') : 'guest',
        action: 'complaint.created',
        targetType: 'complaint',
        targetId: id,
        details: `${category}: ${subject}`,
      });
      return send(response, 201, { complaint: { id, subject, category, details, report_id: reportId, status: 'open', created_at: time } });
    }

    if (!path.startsWith('/api/admin/')) return false;

    if (method === 'GET' && path === '/api/admin/overview') {
      const auth = await requireStaff(request, response);
      if (!auth) return true;
      const reportCounts = await db.get(`SELECT
        COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN status = 'pending' AND resolved = 0 THEN 1 ELSE 0 END), 0) AS pending,
        COALESCE(SUM(CASE WHEN status = 'approved' AND resolved = 0 THEN 1 ELSE 0 END), 0) AS approved,
        COALESCE(SUM(CASE WHEN status = 'hidden' AND resolved = 0 THEN 1 ELSE 0 END), 0) AS hidden,
        COALESCE(SUM(CASE WHEN resolved = 1 THEN 1 ELSE 0 END), 0) AS resolved,
        COALESCE(SUM(CASE WHEN type = 'Lost' THEN 1 ELSE 0 END), 0) AS lost,
        COALESCE(SUM(CASE WHEN type = 'Found' THEN 1 ELSE 0 END), 0) AS found
      FROM item_reports`);
      const userCounts = await db.get('SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN suspended = 1 THEN 1 ELSE 0 END), 0) AS suspended FROM users');
      const openComplaints = Number((await db.get("SELECT COUNT(*) AS count FROM complaints WHERE status IN ('open','in_progress')"))?.count || 0);
      const activeNotifications = Number((await db.get('SELECT COUNT(*) AS count FROM notifications WHERE active = 1'))?.count || 0);
      const activeCategories = Number((await db.get('SELECT COUNT(*) AS count FROM categories WHERE active = 1'))?.count || 0);
      const byCategory = (await db.all('SELECT category, COUNT(*) AS count FROM item_reports GROUP BY category ORDER BY count DESC')).map(r => ({ ...r, count: Number(r.count) }));
      const byLocation = (await db.all('SELECT location, COUNT(*) AS count FROM item_reports GROUP BY location ORDER BY count DESC LIMIT 8')).map(r => ({ ...r, count: Number(r.count) }));
      const recentLogs = await db.all('SELECT id, actor_email, actor_role, action, target_type, target_id, details, created_at FROM activity_logs ORDER BY created_at DESC LIMIT 10');
      return send(response, 200, {
        stats: {
          reports: {
            total: Number(reportCounts?.total || 0),
            pending: Number(reportCounts?.pending || 0),
            approved: Number(reportCounts?.approved || 0),
            hidden: Number(reportCounts?.hidden || 0),
            resolved: Number(reportCounts?.resolved || 0),
            lost: Number(reportCounts?.lost || 0),
            found: Number(reportCounts?.found || 0),
          },
          users: {
            total: Number(userCounts?.total || 0),
            suspended: Number(userCounts?.suspended || 0),
          },
          openComplaints,
          activeNotifications,
          mappedPlaces: places.length,
          activeCategories,
        },
        analytics: { byCategory, byLocation },
        recentLogs,
      });
    }

    if (method === 'GET' && path === '/api/admin/users') {
      const auth = await requireStaff(request, response);
      if (!auth) return true;
      const rows = await db.all(`SELECT u.id, u.name, u.email, u.picture, u.created_at, u.last_login_at, u.suspended,
        (SELECT COUNT(*) FROM item_reports r WHERE r.owner_id = u.id) AS report_count,
        (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > ?) AS active_sessions
        FROM users u ORDER BY u.last_login_at DESC`, now());
      const users = [];
      for (const row of rows) {
        const lower = row.email.toLowerCase();
        const role = adminAddresses.has(lower) ? 'admin' : ((await store.getDbRole(lower)) || 'user');
        users.push({
          ...row,
          report_count: Number(row.report_count || 0),
          active_sessions: Number(row.active_sessions || 0),
          suspended: Boolean(row.suspended),
          role,
          envAdmin: adminAddresses.has(lower),
        });
      }
      return send(response, 200, { users });
    }

    const suspendMatch = /^\/api\/admin\/users\/([^/]+)\/suspend$/.exec(path);
    if (method === 'POST' && suspendMatch) {
      const auth = await requireStaff(request, response, true);
      if (!auth) return true;
      const userId = suspendMatch[1];
      const target = await db.get('SELECT id, email, suspended FROM users WHERE id = ?', userId);
      if (!target) return err(response, 404, 'User not found.');
      if (target.id === auth.session.id || adminAddresses.has(target.email.toLowerCase())) {
        return err(response, 400, 'Primary admins and your own active account cannot be suspended.');
      }
      const body = await jsonBody(request);
      const next = body?.suspended ? 1 : 0;
      await db.run('UPDATE users SET suspended = ? WHERE id = ?', next, userId);
      if (next) await db.run('DELETE FROM sessions WHERE user_id = ?', userId);
      await store.logActivity({ actorEmail: auth.session.email, actorRole: auth.role, action: next ? 'user.suspended' : 'user.restored', targetType: 'user', targetId: userId, details: target.email });
      return send(response, 200, { user: { id: userId, suspended: Boolean(next) } });
    }

    if (method === 'GET' && path === '/api/admin/roles') {
      const auth = await requireStaff(request, response);
      if (!auth) return true;
      const dbRoles = await db.all('SELECT email, role, note, added_by, created_at FROM admin_roles ORDER BY created_at DESC');
      const envAdmins = [...adminAddresses].map(email => ({ email, role: 'admin', source: 'env', note: 'Configured in ADMIN_EMAILS' }));
      return send(response, 200, { envAdmins, dbRoles });
    }

    if (method === 'POST' && path === '/api/admin/roles') {
      const auth = await requireStaff(request, response, true);
      if (!auth) return true;
      const body = await jsonBody(request);
      const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
      const role = body?.role;
      const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 120) : '';
      if (!EMAIL_RE.test(email) || email.length > 320 || !VALID_ROLES.includes(role)) {
        return err(response, 400, 'Enter a valid Google email address and role.');
      }
      if (adminAddresses.has(email)) {
        return err(response, 400, 'This email is already a primary admin in ADMIN_EMAILS.');
      }
      await db.run(
        `INSERT INTO admin_roles (email, role, note, added_by, created_at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (email) DO UPDATE SET role = excluded.role, note = excluded.note, added_by = excluded.added_by`,
        email, role, note, auth.session.email, now(),
      );
      await store.logActivity({ actorEmail: auth.session.email, actorRole: auth.role, action: 'role.assigned', targetType: 'role', targetId: email, details: `Assigned ${role}${note ? ` (${note})` : ''}` });
      return send(response, 200, { role: { email, role, note, added_by: auth.session.email } });
    }

    if (method === 'POST' && path === '/api/admin/roles/remove') {
      const auth = await requireStaff(request, response, true);
      if (!auth) return true;
      const body = await jsonBody(request);
      const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
      if (!email || adminAddresses.has(email) || email === auth.session.email.toLowerCase()) {
        return err(response, 400, 'Cannot remove primary env admins or your own current role.');
      }
      const deleted = await db.run('DELETE FROM admin_roles WHERE email = ?', email);
      if (!deleted.changes) return err(response, 404, 'Role assignment not found.');
      await store.logActivity({ actorEmail: auth.session.email, actorRole: auth.role, action: 'role.removed', targetType: 'role', targetId: email, details: 'Removed admin/moderator access' });
      return send(response, 200, { removed: email });
    }

    if (method === 'GET' && path === '/api/admin/complaints') {
      const auth = await requireStaff(request, response);
      if (!auth) return true;
      const complaints = await db.all('SELECT * FROM complaints ORDER BY created_at DESC');
      return send(response, 200, { complaints });
    }

    const complaintMatch = /^\/api\/admin\/complaints\/([^/]+)$/.exec(path);
    if (method === 'POST' && complaintMatch) {
      const auth = await requireStaff(request, response);
      if (!auth) return true;
      const body = await jsonBody(request);
      const status = body?.status;
      const resolutionNote = typeof body?.resolutionNote === 'string' ? body.resolutionNote.trim().slice(0, 600) : '';
      if (!COMPLAINT_STATUSES.includes(status)) return err(response, 400, 'Choose a valid complaint status.');
      const res = await db.run(
        'UPDATE complaints SET status = ?, resolution_note = ?, handled_by = ?, updated_at = ? WHERE id = ?',
        status, resolutionNote, auth.session.email, now(), complaintMatch[1],
      );
      if (!res.changes) return err(response, 404, 'Complaint not found.');
      const updated = await db.get('SELECT * FROM complaints WHERE id = ?', complaintMatch[1]);
      if (updated?.user_id) {
        await store.createNotification({
          title: `Complaint ${status.replace('_', ' ')}: ${updated.subject}`,
          message: resolutionNote || 'A moderator updated your complaint.',
          level: status === 'resolved' ? 'info' : 'warning',
          kind: 'report_status',
          audience: 'user',
          userId: updated.user_id,
          createdBy: auth.session.email,
        });
      }
      await store.logActivity({ actorEmail: auth.session.email, actorRole: auth.role, action: `complaint.${status}`, targetType: 'complaint', targetId: complaintMatch[1], details: resolutionNote });
      return send(response, 200, { complaint: updated });
    }

    if (method === 'GET' && path === '/api/admin/notifications') {
      const auth = await requireStaff(request, response);
      if (!auth) return true;
      const notifications = (await db.all("SELECT * FROM notifications WHERE audience = 'all' ORDER BY created_at DESC LIMIT 80")).map(n => ({ ...n, active: Boolean(n.active) }));
      return send(response, 200, { notifications });
    }

    if (method === 'POST' && path === '/api/admin/notifications') {
      const auth = await requireStaff(request, response);
      if (!auth) return true;
      const body = await jsonBody(request);
      if (body?.action === 'toggle' && typeof body?.id === 'string') {
        const current = await db.get('SELECT active, title FROM notifications WHERE id = ?', body.id);
        if (!current) return err(response, 404, 'Notification not found.');
        const next = current.active ? 0 : 1;
        await db.run('UPDATE notifications SET active = ? WHERE id = ?', next, body.id);
        await store.logActivity({ actorEmail: auth.session.email, actorRole: auth.role, action: next ? 'notification.enabled' : 'notification.disabled', targetType: 'notification', targetId: body.id, details: current.title });
        return send(response, 200, { id: body.id, active: Boolean(next) });
      }
      if (body?.action === 'delete' && typeof body?.id === 'string') {
        const res = await db.run('DELETE FROM notifications WHERE id = ?', body.id);
        if (!res.changes) return err(response, 404, 'Notification not found.');
        await store.logActivity({ actorEmail: auth.session.email, actorRole: auth.role, action: 'notification.deleted', targetType: 'notification', targetId: body.id });
        return send(response, 200, { deleted: body.id });
      }
      const title = typeof body?.title === 'string' ? body.title.trim() : '';
      const message = typeof body?.message === 'string' ? body.message.trim() : '';
      const level = NOTIFICATION_LEVELS.includes(body?.level) ? body.level : 'info';
      if (title.length < 3 || title.length > 80 || message.length < 5 || message.length > 300) {
        return err(response, 400, 'Enter a title (3–80 chars) and message (5–300 chars).');
      }
      const id = randomUUID();
      const time = now();
      await db.run('INSERT INTO notifications (id, title, message, level, active, created_by, created_at) VALUES (?, ?, ?, ?, 1, ?, ?)', id, title, message, level, auth.session.email, time);
      await store.logActivity({ actorEmail: auth.session.email, actorRole: auth.role, action: 'notification.created', targetType: 'notification', targetId: id, details: `${level}: ${title}` });
      return send(response, 201, { notification: { id, title, message, level, active: true, created_by: auth.session.email, created_at: time } });
    }

    if (method === 'GET' && path === '/api/admin/categories') {
      const auth = await requireStaff(request, response);
      if (!auth) return true;
      const categories = (await db.all('SELECT name, active, sort_order, built_in, updated_at FROM categories ORDER BY sort_order ASC, name ASC'))
        .map(c => ({ ...c, active: Boolean(c.active), built_in: Boolean(c.built_in) }));
      return send(response, 200, { categories });
    }

    if (method === 'POST' && path === '/api/admin/categories') {
      const auth = await requireStaff(request, response);
      if (!auth) return true;
      const body = await jsonBody(request);
      if (body?.action === 'toggle' && typeof body?.name === 'string') {
        const current = await db.get('SELECT active FROM categories WHERE name = ?', body.name);
        if (!current) return err(response, 404, 'Category not found.');
        const activeCount = Number((await db.get('SELECT COUNT(*) AS count FROM categories WHERE active = 1'))?.count || 0);
        if (current.active && activeCount <= 1) return err(response, 400, 'Keep at least one active category.');
        const next = current.active ? 0 : 1;
        await db.run('UPDATE categories SET active = ?, updated_at = ? WHERE name = ?', next, now(), body.name);
        await store.logActivity({ actorEmail: auth.session.email, actorRole: auth.role, action: next ? 'category.enabled' : 'category.disabled', targetType: 'category', targetId: body.name });
        return send(response, 200, { name: body.name, active: Boolean(next) });
      }
      const name = typeof body?.name === 'string' ? body.name.trim() : '';
      if (name.length < 2 || name.length > 40) return err(response, 400, 'Category name must be 2–40 characters.');
      const maxRow = await db.get('SELECT MAX(sort_order) AS m FROM categories');
      const nextOrder = Number(maxRow?.m ?? 0) + 1;
      await db.run(
        'INSERT INTO categories (name, active, sort_order, built_in, updated_at) VALUES (?, 1, ?, 0, ?) ON CONFLICT (name) DO UPDATE SET active = 1, updated_at = excluded.updated_at',
        name, nextOrder, now(),
      );
      await store.logActivity({ actorEmail: auth.session.email, actorRole: auth.role, action: 'category.added', targetType: 'category', targetId: name });
      return send(response, 201, { category: { name, active: true, built_in: false } });
    }

    if (method === 'GET' && path === '/api/admin/content') {
      const auth = await requireStaff(request, response);
      if (!auth) return true;
      return send(response, 200, { blocks: await db.all('SELECT * FROM content_blocks ORDER BY key ASC') });
    }

    if (method === 'POST' && path === '/api/admin/content') {
      const auth = await requireStaff(request, response);
      if (!auth) return true;
      const body = await jsonBody(request);
      const key = typeof body?.key === 'string' ? body.key.trim() : '';
      const title = typeof body?.title === 'string' ? body.title.trim() : '';
      const text = typeof body?.body === 'string' ? body.body.trim() : '';
      if (!key || title.length < 2 || title.length > 100 || text.length < 4 || text.length > 1500) {
        return err(response, 400, 'Enter a valid title and content text.');
      }
      const res = await db.run('UPDATE content_blocks SET title = ?, body = ?, updated_by = ?, updated_at = ? WHERE key = ?', title, text, auth.session.email, now(), key);
      if (!res.changes) return err(response, 404, 'Content block not found.');
      await store.logActivity({ actorEmail: auth.session.email, actorRole: auth.role, action: 'content.updated', targetType: 'content', targetId: key, details: title });
      return send(response, 200, { block: await db.get('SELECT * FROM content_blocks WHERE key = ?', key) });
    }

    if (method === 'GET' && path === '/api/admin/map') {
      const auth = await requireStaff(request, response);
      if (!auth) return true;
      const overrides = await db.all('SELECT * FROM map_overrides ORDER BY updated_at DESC');
      return send(response, 200, { overrides });
    }

    if (method === 'POST' && path === '/api/admin/map') {
      const auth = await requireStaff(request, response);
      if (!auth) return true;
      const body = await jsonBody(request);
      const placeId = typeof body?.placeId === 'string' ? body.placeId.trim() : '';
      if (!getPlace(placeId)) return err(response, 400, 'Choose a valid campus place.');
      if (body?.action === 'clear') {
        await db.run('DELETE FROM map_overrides WHERE place_id = ?', placeId);
        await store.logActivity({ actorEmail: auth.session.email, actorRole: auth.role, action: 'map.override_cleared', targetType: 'place', targetId: placeId });
        return send(response, 200, { cleared: placeId });
      }
      const status = MAP_STATUSES.includes(body?.status) ? body.status : 'open';
      const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 300) : '';
      if (!note) return err(response, 400, 'Enter a status note for this campus location.');
      await db.run(
        `INSERT INTO map_overrides (place_id, status, note, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (place_id) DO UPDATE SET status = excluded.status, note = excluded.note, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
        placeId, status, note, auth.session.email, now(),
      );
      await store.logActivity({ actorEmail: auth.session.email, actorRole: auth.role, action: 'map.override_saved', targetType: 'place', targetId: placeId, details: `${status}: ${note}` });
      return send(response, 200, { override: await db.get('SELECT * FROM map_overrides WHERE place_id = ?', placeId) });
    }

    if (method === 'GET' && path === '/api/admin/logs') {
      const auth = await requireStaff(request, response);
      if (!auth) return true;
      const logs = await db.all('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 150');
      return send(response, 200, { logs });
    }

    if (method === 'GET' && path === '/api/admin/database') {
      const auth = await requireStaff(request, response, true);
      if (!auth) return true;
      const tables = ['users', 'sessions', 'item_reports', 'admin_roles', 'complaints', 'notifications', 'categories', 'content_blocks', 'map_overrides', 'activity_logs', 'system_settings'];
      const counts = {};
      for (const name of tables) counts[name] = Number((await db.get(`SELECT COUNT(*) AS count FROM ${name}`))?.count || 0);
      const stats = await db.getStats();
      return send(response, 200, { ...stats, counts });
    }

    if (method === 'GET' && path === '/api/admin/database/backup') {
      const auth = await requireStaff(request, response, true);
      if (!auth) return true;
      const snapshot = {
        exportedAt: new Date(now()).toISOString(),
        exportedBy: auth.session.email,
        engine: db.engine,
        users: await db.all('SELECT id, name, email, created_at, last_login_at, suspended FROM users'),
        reports: await db.all('SELECT id, owner_id, title, description, type, category, location, date, status, resolved, created_at, reviewed_by, reviewed_at FROM item_reports'),
        roles: await db.all('SELECT email, role, note, added_by, created_at FROM admin_roles'),
        complaints: await db.all('SELECT * FROM complaints'),
        notifications: await db.all('SELECT * FROM notifications'),
        categories: await db.all('SELECT * FROM categories'),
        contentBlocks: await db.all('SELECT * FROM content_blocks'),
        mapOverrides: await db.all('SELECT * FROM map_overrides'),
        settings: await db.all('SELECT * FROM system_settings'),
        activityLogs: await db.all('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 500'),
      };
      await store.logActivity({ actorEmail: auth.session.email, actorRole: auth.role, action: 'database.backup_exported', targetType: 'database', targetId: 'json' });
      response.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="campusly-backup-${new Date(now()).toISOString().slice(0, 10)}.json"`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      response.end(JSON.stringify(snapshot, null, 2));
      return true;
    }

    if (method === 'POST' && path === '/api/admin/database/cleanup') {
      const auth = await requireStaff(request, response, true);
      if (!auth) return true;
      const time = now();
      const expiredSessions = (await db.run('DELETE FROM sessions WHERE expires_at <= ?', time)).changes;
      const expiredChallenges = (await db.run('DELETE FROM login_challenges WHERE expires_at <= ?', time)).changes;
      await db.cleanup();
      await store.logActivity({ actorEmail: auth.session.email, actorRole: auth.role, action: 'database.cleanup', targetType: 'database', details: `Removed ${expiredSessions} sessions, ${expiredChallenges} challenges` });
      return send(response, 200, { expiredSessions, expiredChallenges });
    }

    if (method === 'GET' && path === '/api/admin/settings') {
      const auth = await requireStaff(request, response);
      if (!auth) return true;
      return send(response, 200, {
        settings: await store.getAllSettings(),
        securityInfo: {
          googleAuthEnabled: enabled,
          clientIdConfigured: Boolean(clientId),
          secureCookies: secure,
          allowedOriginsCount: origins.length,
          allowedOrigins: origins,
          envAdminCount: adminAddresses.size,
          databaseEngine: db.engine,
        },
      });
    }

    if (method === 'POST' && path === '/api/admin/settings') {
      const auth = await requireStaff(request, response, true);
      if (!auth) return true;
      const body = await jsonBody(request);
      const updates = body?.settings;
      if (!updates || typeof updates !== 'object' || Array.isArray(updates)) return err(response, 400, 'Expected settings object.');
      const time = now();
      const validators = {
        siteBanner: v => String(v ?? '').trim().slice(0, 240),
        maintenanceMode: v => (v === true || v === 'true' ? 'true' : 'false'),
        requireReportApproval: v => (v === false || v === 'false' ? 'false' : 'true'),
        allowPhotoUploads: v => (v === false || v === 'false' ? 'false' : 'true'),
        maxPhotoKb: v => String(clampInt(v, 50, 800, 800)),
        helplinePhone: v => String(v ?? '').trim().slice(0, 32) || '01824-501227',
        supportEmail: v => {
          const s = String(v ?? '').trim().toLowerCase().slice(0, 120);
          if (s && !EMAIL_RE.test(s)) throw Object.assign(new Error('Enter a valid support email address.'), { status: 400 });
          return s;
        },
        requireSignInForComplaints: v => (v === true || v === 'true' ? 'true' : 'false'),
        rateLimitPerMinute: v => String(clampInt(v, 5, 300, 30)),
        sessionLifetimeHours: v => String(clampInt(v, 1, 720, 168)),
      };
      const changed = [];
      for (const [key, raw] of Object.entries(updates)) {
        if (!Object.hasOwn(validators, key)) continue;
        const clean = validators[key](raw);
        await db.run(
          `INSERT INTO system_settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?)
          ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
          key, clean, auth.session.email, time,
        );
        changed.push(key);
      }
      await store.logActivity({ actorEmail: auth.session.email, actorRole: auth.role, action: 'settings.updated', targetType: 'settings', details: changed.join(', ') });
      return send(response, 200, { settings: await store.getAllSettings() });
    }

    return false;
  };
}
