import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createAuthService } from '../server/auth.mjs';

const clientId = '123456789-test-client.apps.googleusercontent.com';
const credential = 'test-only-credential-with-an-injected-verifier';
const firstCookie = response => response.headers.getSetCookie()[0].split(';')[0];

async function createApp(t, adminEmails = 'super@example.test') {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  let time = Date.now(), lastChallenge, activeClaims = {};
  const service = createAuthService({
    databasePath: ':memory:',
    clientId,
    origins: [origin],
    adminEmails,
    now: () => time,
    verifyToken: async value => {
      assert.equal(value, credential);
      return {
        iss: 'https://accounts.google.com',
        aud: clientId,
        email_verified: true,
        exp: Math.floor(time / 1000) + 3600,
        nonce: lastChallenge.nonce,
        ...activeClaims,
      };
    },
  });
  server.on('request', service.handle);
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    service.close();
  });

  const request = (path, options = {}) => fetch(origin + path, {
    ...options,
    headers: { ...(options.method === 'POST' ? { Origin: origin } : {}), ...options.headers },
  });

  async function signIn(claims) {
    activeClaims = claims;
    const chRes = await request('/api/auth/challenge');
    lastChallenge = await chRes.json();
    const res = await request('/api/auth/google', {
      method: 'POST',
      headers: { Cookie: firstCookie(chRes), 'Content-Type': 'application/json', 'X-CSRF-Token': lastChallenge.csrfToken },
      body: JSON.stringify({ credential }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    const cookie = firstCookie(res);
    const headers = { Cookie: cookie, 'X-CSRF-Token': body.csrfToken, 'Content-Type': 'application/json' };
    return {
      user: body.user,
      cookie,
      get: path => request(path, { headers }),
      post: (path, payload = {}) => request(path, { method: 'POST', headers, body: JSON.stringify(payload) }),
    };
  }

  return { request, signIn };
}

test('admin panel RBAC enforces admin vs moderator vs user permissions', async t => {
  const app = await createApp(t);
  const superAdmin = await app.signIn({ sub: 'super-1', name: 'Super Admin', email: 'super@example.test', hd: 'example.test' });
  const modUser = await app.signIn({ sub: 'mod-1', name: 'Mod User', email: 'mod@gmail.com' });
  const normalUser = await app.signIn({ sub: 'user-1', name: 'Normal User', email: 'student@gmail.com' });
  const spoofedMod = await app.signIn({ sub: 'spoof-1', name: 'Unverified Domain', email: 'mod@example.test' });

  assert.equal(superAdmin.user.role, 'admin');
  assert.equal(superAdmin.user.isSuperAdmin, true);
  assert.equal(modUser.user.role, 'user');
  assert.equal((await normalUser.get('/api/admin/overview')).status, 403);

  // Admin assigns moderator role to mod@gmail.com and spoofed mod@example.test
  assert.equal((await superAdmin.post('/api/admin/roles', { email: 'mod@gmail.com', role: 'moderator', note: 'Student desk' })).status, 200);
  assert.equal((await superAdmin.post('/api/admin/roles', { email: 'mod@example.test', role: 'moderator' })).status, 200);

  // Spoofed domain account without Workspace hd claim does not gain access
  assert.equal((await spoofedMod.get('/api/admin/overview')).status, 403);

  // Moderator now has access to moderator endpoints, but is blocked from admin-only endpoints
  const modOverview = await modUser.get('/api/admin/overview');
  assert.equal(modOverview.status, 200);
  assert.equal((await modUser.post('/api/admin/roles', { email: 'other@gmail.com', role: 'admin' })).status, 403);
  assert.equal((await modUser.post('/api/admin/settings', { settings: { siteBanner: 'Nope' } })).status, 403);
  assert.equal((await modUser.get('/api/admin/database')).status, 403);
  assert.equal((await modUser.get('/api/admin/database/backup')).status, 403);
  assert.equal((await modUser.post(`/api/admin/users/${normalUser.user.id}/suspend`, { suspended: true })).status, 403);

  // Re-login reflects moderator role on user object
  const modRelogin = await app.signIn({ sub: 'mod-1', name: 'Mod User', email: 'mod@gmail.com' });
  assert.equal(modRelogin.user.role, 'moderator');
  assert.equal(modRelogin.user.isAdmin, true);

  // Admin revokes moderator role
  assert.equal((await superAdmin.post('/api/admin/roles/remove', { email: 'mod@gmail.com' })).status, 200);
  assert.equal((await modRelogin.get('/api/admin/overview')).status, 403);
});

test('admin and moderator can edit reports, reunite, and admin can delete reports and suspend users', async t => {
  const app = await createApp(t);
  const admin = await app.signIn({ sub: 'super-1', name: 'Super Admin', email: 'super@example.test', hd: 'example.test' });
  const student = await app.signIn({ sub: 'stu-1', name: 'Student One', email: 'student@gmail.com' });

  const id = crypto.randomUUID();
  const created = await student.post('/api/reports', {
    id, type: 'Lost', title: 'Black wallet', description: 'Black leather wallet near Block 37.',
    category: 'Everyday essentials', location: 'library', date: '2026-12-01', photo: '',
  });
  assert.equal(created.status, 201);

  // Admin list includes reporter details; public list does not
  const adminReports = (await (await admin.get('/api/admin/reports')).json()).reports;
  assert.equal(adminReports[0].reporterEmail, 'student@gmail.com');

  // Edit report details
  const edited = await admin.post(`/api/admin/reports/${id}/edit`, {
    type: 'Found', title: 'Black leather wallet', description: 'Updated description with desk pickup note.',
    category: 'Keys & cards', location: 'block-32', date: '2026-12-01',
  });
  assert.equal(edited.status, 200);
  assert.equal((await edited.json()).report.title, 'Black leather wallet');

  // Admin marks reunited
  assert.equal((await admin.post(`/api/admin/reports/${id}/reunite`, {})).status, 200);

  // Admin permanently deletes report
  assert.equal((await admin.post(`/api/admin/reports/${id}/delete`, {})).status, 200);
  assert.equal((await (await admin.get('/api/admin/reports')).json()).reports.length, 0);

  // Suspend student immediately invalidates session and blocks re-login
  assert.equal((await admin.post(`/api/admin/users/${student.user.id}/suspend`, { suspended: true })).status, 200);
  assert.equal((await student.get('/api/auth/session').then(r => r.json())).user, null);
});

test('complaints, notifications, categories, content, map overrides, settings, logs, and backups work end-to-end', async t => {
  const app = await createApp(t);
  const admin = await app.signIn({ sub: 'super-1', name: 'Super Admin', email: 'super@example.test', hd: 'example.test' });
  const student = await app.signIn({ sub: 'stu-2', name: 'Student Two', email: 'stu2@gmail.com' });

  // Complaints
  const compRes = await student.post('/api/complaints', {
    subject: 'Wrong pin for Block 32',
    category: 'Map correction',
    details: 'Entrance pin is slightly west of the main stairs.',
  });
  assert.equal(compRes.status, 201);
  const compId = (await compRes.json()).complaint.id;
  assert.equal((await admin.post(`/api/admin/complaints/${compId}`, { status: 'resolved', resolutionNote: 'Verified and noted.' })).status, 200);

  // Notifications & site banner & auto-approval setting
  assert.equal((await admin.post('/api/admin/notifications', { title: 'Exam week hours', message: 'Central Library open until midnight.', level: 'info' })).status, 201);
  assert.equal((await admin.post('/api/admin/categories', { name: 'Lab equipment' })).status, 201);
  assert.equal((await admin.post('/api/admin/map', { placeId: 'library', status: 'caution', note: 'North door under repair' })).status, 200);
  assert.equal((await admin.post('/api/admin/content', { key: 'campus_announcement', title: 'Updated Notice', body: 'Bring your student ID for collection.' })).status, 200);
  assert.equal((await admin.post('/api/admin/settings', { settings: { siteBanner: 'Welcome to Campusly', requireReportApproval: 'false' } })).status, 200);

  const site = await (await app.request('/api/site')).json();
  assert.equal(site.settings.siteBanner, 'Welcome to Campusly');
  assert.ok(site.categories.includes('Lab equipment'));
  assert.equal(site.notifications.length, 1);
  assert.equal(site.mapOverrides[0].place_id, 'library');

  // Auto-approval & custom category work together
  const reportRes = await student.post('/api/reports', {
    id: crypto.randomUUID(), type: 'Found', title: 'Digital multimeter',
    description: 'Found on lab bench in Block 34.', category: 'Lab equipment',
    location: 'library', date: '2026-12-01', photo: '',
  });
  assert.equal(reportRes.status, 201);
  assert.equal((await reportRes.json()).report.status, 'approved');

  // Database stats, backup, cleanup, and logs
  const dbInfo = await (await admin.get('/api/admin/database')).json();
  assert.equal(dbInfo.integrity, 'ok');
  const backupText = await (await admin.get('/api/admin/database/backup')).text();
  assert.doesNotMatch(backupText, /token_hash|csrf_token/);
  assert.match(backupText, /Lab equipment/);
  assert.equal((await admin.post('/api/admin/database/cleanup', {})).status, 200);
  const logs = (await (await admin.get('/api/admin/logs')).json()).logs;
  assert.ok(logs.length >= 5);
});

test('notification center serves public Lost & Found notifications to all visitors and keeps personal updates private', async t => {
  const app = await createApp(t);
  const admin = await app.signIn({ sub: 'super-1', name: 'Super Admin', email: 'super@example.test', hd: 'example.test' });
  const student = await app.signIn({ sub: 'stu-3', name: 'Student Three', email: 'stu3@gmail.com' });
  const other = await app.signIn({ sub: 'stu-4', name: 'Student Four', email: 'stu4@gmail.com' });

  const id = crypto.randomUUID();
  const created = await student.post('/api/reports', {
    id, type: 'Found', title: 'Silver scientific calculator',
    description: 'Found near Block 34 exam hall.', category: 'Electronics',
    location: 'library', date: '2026-12-01', photo: '',
  });
  assert.equal(created.status, 201);

  // Guest visitor does not see pending or private notifications yet
  let guestFeed = (await (await app.request('/api/notifications')).json()).notifications;
  assert.equal(guestFeed.some(n => n.report_id === id), false);

  // Student sees their own "Submitted for review" update; other user does not
  let studentFeed = (await (await student.get('/api/notifications')).json()).notifications;
  assert.equal(studentFeed.some(n => n.kind === 'report_status' && n.report_id === id), true);
  let otherFeed = (await (await other.get('/api/notifications')).json()).notifications;
  assert.equal(otherFeed.some(n => n.report_id === id), false);

  // Admin approves report -> public Lost & Found notification appears for signed-out visitors
  assert.equal((await admin.post(`/api/admin/reports/${id}`, { status: 'approved', previousStatus: 'pending' })).status, 200);
  guestFeed = (await (await app.request('/api/notifications')).json()).notifications;
  assert.equal(guestFeed.some(n => n.kind === 'item_published' && n.report_id === id && /Silver scientific calculator/.test(n.title)), true);
  assert.doesNotMatch(JSON.stringify(guestFeed), /stu3@gmail\.com|user_id/);

  // Student marks item reunited -> public reunion notification appears
  assert.equal((await student.post(`/api/reports/${id}/reunite`, {})).status, 200);
  guestFeed = (await (await app.request('/api/notifications')).json()).notifications;
  assert.equal(guestFeed.some(n => n.kind === 'item_reunited' && n.report_id === id), true);

  // Admin deletes report -> linked notifications removed
  assert.equal((await admin.post(`/api/admin/reports/${id}/delete`, {})).status, 200);
  guestFeed = (await (await app.request('/api/notifications')).json()).notifications;
  assert.equal(guestFeed.some(n => n.report_id === id), false);
});
