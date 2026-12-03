import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity, AlertTriangle, BarChart3, Bell, Check, Database, Download, FileText,
  FolderKanban, Lock, MapPin, MessageSquareWarning, RefreshCw, Search, Settings,
  ShieldCheck, ShieldOff, Trash2, UserCheck, UserPlus, Users,
} from 'lucide-react';
import { accountRequest, useAuth } from './auth.jsx';
import { geography, getPlace, places } from './data.js';
import { referenceBlocks } from './lpu-reference.js';
import { Action, Modal } from './ui.jsx';

const dt = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
export const formatStamp = ms => (ms ? dt.format(ms) : '—');

function useSectionData(path, version = 0) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey(k => k + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    accountRequest(path, { signal: controller.signal })
      .then(res => { if (!controller.signal.aborted) setData(res); })
      .catch(err => { if (!controller.signal.aborted) setError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [path, version, reloadKey]);

  return { data, setData, loading, error, reload };
}

function SectionHeader({ title, subtitle, onRefresh, loading, extra }) {
  return (
    <div className="admin-section-head">
      <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
      <div className="admin-section-actions">
        {extra}
        {onRefresh && (
          <button className="button secondary admin-refresh" disabled={loading} onClick={onRefresh}>
            <RefreshCw size={15} aria-hidden="true" /> Refresh
          </button>
        )}
      </div>
    </div>
  );
}

function AdminOnlyNotice() {
  return (
    <div className="admin-role-lock" role="note">
      <Lock size={16} aria-hidden="true" />
      <span>Moderator view is read-only here. Only full Admins can modify roles, user suspensions, backups, and security/system settings.</span>
    </div>
  );
}

export function DashboardSection({ onNavigateSection }) {
  const { data, loading, error, reload } = useSectionData('/api/admin/overview');
  const stats = data?.stats;
  return (
    <div className="admin-panel-body">
      <SectionHeader title="Dashboard" subtitle="Live overview of reports, users, complaints, and campus configuration." onRefresh={reload} loading={loading} />
      {loading ? <p className="admin-feedback" role="status">Loading dashboard…</p> : error ? <p className="admin-feedback form-error" role="alert">{error}</p> : (
        <>
          <div className="admin-kpi-grid">
            {[
              ['Pending review', stats.reports.pending ?? 0, 'lost-found', 'peach'],
              ['Published items', stats.reports.approved ?? 0, 'lost-found', 'sage'],
              ['Reunited items', stats.reports.resolved ?? 0, 'lost-found', 'blue'],
              ['Open complaints', stats.openComplaints ?? 0, 'complaints', 'peach'],
              ['Registered users', stats.users.total ?? 0, 'users', 'lavender'],
              ['Active alerts', stats.activeNotifications ?? 0, 'notifications', 'sage'],
              ['Mapped places', stats.mappedPlaces ?? places.length, 'map', 'blue'],
              ['Active categories', stats.activeCategories ?? 0, 'categories', 'sage'],
            ].map(([label, value, target, tone]) => (
              <button key={label} className={`admin-kpi-card ${tone}`} onClick={() => onNavigateSection(target)}>
                <span>{label}</span>
                <strong>{value}</strong>
              </button>
            ))}
          </div>
          <div className="admin-split-grid">
            <section className="admin-subcard">
              <h3>Recent activity</h3>
              {data.recentLogs.length === 0 ? <p className="quiet-text">No logged actions yet.</p> : (
                <ul className="admin-log-list compact">
                  {data.recentLogs.map(log => (
                    <li key={log.id}>
                      <div>
                        <strong>{log.action}</strong>
                        <small>{log.actor_email || 'system'}{log.details ? ` · ${log.details}` : ''}</small>
                      </div>
                      <time>{formatStamp(log.created_at)}</time>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="admin-subcard">
              <h3>Quick actions</h3>
              <div className="admin-quick-links">
                <Action secondary onClick={() => onNavigateSection('lost-found')}>Review pending reports ({stats.reports.pending ?? 0})</Action>
                <Action secondary onClick={() => onNavigateSection('roles')}>Manage Admin &amp; Moderator roles</Action>
                <Action secondary onClick={() => onNavigateSection('notifications')}>Post campus notification</Action>
                <Action secondary onClick={() => onNavigateSection('complaints')}>Open complaints ({stats.openComplaints ?? 0})</Action>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}

export function UsersSection() {
  const { user, sessionRequest } = useAuth();
  const isFullAdmin = user?.role === 'admin';
  const { data, setData, loading, error, reload } = useSectionData('/api/admin/users');
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState('');

  const users = (data?.users || []).filter(u => `${u.name} ${u.email} ${u.role}`.toLowerCase().includes(query.trim().toLowerCase()));

  async function toggleSuspend(target) {
    setBusyId(target.id);
    setNotice('');
    try {
      const res = await sessionRequest(`/api/admin/users/${target.id}/suspend`, { suspended: !target.suspended });
      setData(prev => ({ ...prev, users: prev.users.map(u => u.id === target.id ? { ...u, suspended: res.user.suspended } : u) }));
      setNotice(`${target.email} is now ${res.user.suspended ? 'suspended' : 'active'}.`);
    } catch (err) {
      setNotice(err.message);
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="admin-panel-body">
      <SectionHeader title="User management" subtitle="Signed-in Google accounts, roles, report activity, and account status." onRefresh={reload} loading={loading} />
      {!isFullAdmin && <AdminOnlyNotice />}
      <div className="admin-toolbar">
        <label className="admin-search"><Search size={16} /><input type="search" placeholder="Filter by name, email, or role…" value={query} onChange={e => setQuery(e.target.value)} /></label>
      </div>
      {notice && <p className="admin-notice" role="status">{notice}</p>}
      {loading ? <p className="admin-feedback">Loading users…</p> : error ? <p className="admin-feedback form-error">{error}</p> : users.length === 0 ? <p className="admin-feedback quiet-text">No matching users found.</p> : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>User</th><th>Role</th><th>Reports</th><th>Sessions</th><th>Last login</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {users.map(u => (
                <tr key={u.id}>
                  <td><strong>{u.name}</strong><small className="admin-cell-sub">{u.email}</small></td>
                  <td><span className={`admin-pill ${u.role}`}>{u.role}{u.envAdmin ? ' · env' : ''}</span></td>
                  <td>{u.report_count}</td>
                  <td>{u.active_sessions}</td>
                  <td>{formatStamp(u.last_login_at)}</td>
                  <td><span className={`admin-pill ${u.suspended ? 'danger' : 'sage'}`}>{u.suspended ? 'Suspended' : 'Active'}</span></td>
                  <td>
                    {isFullAdmin && !u.envAdmin && u.id !== user?.id ? (
                      <button className="button secondary small" disabled={busyId === u.id} onClick={() => toggleSuspend(u)}>
                        {u.suspended ? <><UserCheck size={14} /> Restore</> : <><ShieldOff size={14} /> Suspend</>}
                      </button>
                    ) : <span className="quiet-text">Protected</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function RolesSection() {
  const { user, sessionRequest } = useAuth();
  const isFullAdmin = user?.role === 'admin';
  const { data, loading, error, reload } = useSectionData('/api/admin/roles');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('moderator');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');

  async function assignRole(e) {
    e.preventDefault();
    setSaving(true);
    setFeedback('');
    try {
      await sessionRequest('/api/admin/roles', { email, role, note });
      setEmail(''); setNote('');
      setFeedback(`Granted ${role} access.`);
      reload();
    } catch (err) {
      setFeedback(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function removeRole(targetEmail) {
    setFeedback('');
    try {
      await sessionRequest('/api/admin/roles/remove', { email: targetEmail });
      setFeedback(`Removed access for ${targetEmail}.`);
      reload();
    } catch (err) {
      setFeedback(err.message);
    }
  }

  return (
    <div className="admin-panel-body">
      <SectionHeader title="Admin & roles" subtitle="Manage Admins (full access) and Moderators (reports, complaints, notices, content) using Gmail or Google Workspace accounts." onRefresh={reload} loading={loading} />
      {!isFullAdmin && <AdminOnlyNotice />}
      {isFullAdmin && (
        <form className="admin-inline-form" onSubmit={assignRole}>
          <label className="form-field">Google email<input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="moderator@gmail.com" /></label>
          <label className="form-field">Role<select value={role} onChange={e => setRole(e.target.value)}><option value="moderator">Moderator</option><option value="admin">Admin (full access)</option></select></label>
          <label className="form-field">Note (optional)<input value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Student Welfare desk" maxLength={120} /></label>
          <Action type="submit" disabled={saving}><UserPlus size={16} />{saving ? 'Saving…' : 'Grant access'}</Action>
        </form>
      )}
      {feedback && <p className="admin-notice" role="status">{feedback}</p>}
      {loading ? <p className="admin-feedback">Loading roles…</p> : error ? <p className="admin-feedback form-error">{error}</p> : (
        <div className="admin-split-grid">
          <section className="admin-subcard">
            <h3>Primary admins (ADMIN_EMAILS)</h3>
            <ul className="admin-simple-list">
              {data.envAdmins.map(item => (
                <li key={item.email}><div><strong>{item.email}</strong><small>{item.note}</small></div><span className="admin-pill admin">admin · env</span></li>
              ))}
            </ul>
          </section>
          <section className="admin-subcard">
            <h3>Database-assigned roles</h3>
            {data.dbRoles.length === 0 ? <p className="quiet-text">No UI-assigned admins or moderators yet.</p> : (
              <ul className="admin-simple-list">
                {data.dbRoles.map(item => (
                  <li key={item.email}>
                    <div><strong>{item.email}</strong><small>{item.note || 'No note'} · added by {item.added_by || 'admin'}</small></div>
                    <div className="admin-row-actions">
                      <span className={`admin-pill ${item.role}`}>{item.role}</span>
                      {isFullAdmin && item.email !== user?.email?.toLowerCase() && (
                        <button className="icon-button" aria-label={`Remove ${item.email}`} onClick={() => removeRole(item.email)}><Trash2 size={16} /></button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export function ComplaintsSection() {
  const { sessionRequest } = useAuth();
  const { data, setData, loading, error, reload } = useSectionData('/api/admin/complaints');
  const [filter, setFilter] = useState('open');
  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState('');
  const [status, setStatus] = useState('in_progress');
  const [saving, setSaving] = useState(false);

  const items = (data?.complaints || []).filter(c => filter === 'all' || c.status === filter);

  async function saveComplaint(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await sessionRequest(`/api/admin/complaints/${selected.id}`, { status, resolutionNote: note });
      setData(prev => ({ ...prev, complaints: prev.complaints.map(c => c.id === selected.id ? res.complaint : c) }));
      setSelected(null);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="admin-panel-body">
      <SectionHeader title="Complaints & appeals" subtitle="Review user-reported issues, report disputes, and campus map corrections." onRefresh={reload} loading={loading} />
      <div className="admin-filters" role="group" aria-label="Complaint status">
        {[['open', 'Open'], ['in_progress', 'In progress'], ['resolved', 'Resolved'], ['dismissed', 'Dismissed'], ['all', 'All']].map(([id, label]) => (
          <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>
        ))}
      </div>
      {loading ? <p className="admin-feedback">Loading complaints…</p> : error ? <p className="admin-feedback form-error">{error}</p> : items.length === 0 ? (
        <p className="admin-feedback quiet-text">No complaints in this view.</p>
      ) : (
        <ul className="admin-reports">
          {items.map(item => (
            <li key={item.id}>
              <button className="admin-report-row" onClick={() => { setSelected(item); setStatus(item.status); setNote(item.resolution_note || ''); }}>
                <span className={`admin-pill ${item.status}`}>{item.status.replace('_', ' ')}</span>
                <span className="admin-report-details"><strong>{item.subject}</strong><small>{item.category} · {item.reporter_email || item.reporter_name}</small></span>
                <time>{formatStamp(item.created_at)}</time>
              </button>
            </li>
          ))}
        </ul>
      )}
      {selected && (
        <Modal title={selected.subject} onClose={() => setSelected(null)}>
          <p className="eyebrow">{selected.category} · {selected.reporter_email || selected.reporter_name}</p>
          <p className="detail-description admin-report-description">{selected.details}</p>
          {selected.report_id && <p className="admin-review-time">Linked report ID: {selected.report_id}</p>}
          <form className="admin-modal-form" onSubmit={saveComplaint}>
            <label className="form-field">Status
              <select value={status} onChange={e => setStatus(e.target.value)}>
                <option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option><option value="dismissed">Dismissed</option>
              </select>
            </label>
            <label className="form-field">Resolution note<textarea rows={3} value={note} onChange={e => setNote(e.target.value)} maxLength={600} placeholder="Decision or follow-up note…" /></label>
            <Action type="submit" disabled={saving}>{saving ? 'Saving…' : 'Update complaint'}</Action>
          </form>
        </Modal>
      )}
    </div>
  );
}

export function NotificationsSection({ onSiteChange }) {
  const { sessionRequest } = useAuth();
  const { data, loading, error, reload } = useSectionData('/api/admin/notifications');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [level, setLevel] = useState('info');
  const [feedback, setFeedback] = useState('');

  async function createNotice(e) {
    e.preventDefault();
    setFeedback('');
    try {
      await sessionRequest('/api/admin/notifications', { title, message, level });
      setTitle(''); setMessage('');
      setFeedback('Notification published.');
      reload(); onSiteChange?.();
    } catch (err) {
      setFeedback(err.message);
    }
  }

  async function mutate(payload) {
    await sessionRequest('/api/admin/notifications', payload);
    reload(); onSiteChange?.();
  }

  return (
    <div className="admin-panel-body">
      <SectionHeader title="Notifications" subtitle="Broadcast campus alerts and announcements across Campusly." onRefresh={reload} loading={loading} />
      <form className="admin-inline-form" onSubmit={createNotice}>
        <label className="form-field">Title<input required minLength={3} maxLength={80} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Library desk timing update" /></label>
        <label className="form-field">Level<select value={level} onChange={e => setLevel(e.target.value)}><option value="info">Info</option><option value="warning">Warning</option><option value="urgent">Urgent</option></select></label>
        <label className="form-field span-2">Message<input required minLength={5} maxLength={300} value={message} onChange={e => setMessage(e.target.value)} placeholder="Short message shown to visitors and students…" /></label>
        <Action type="submit"><Bell size={16} /> Publish alert</Action>
      </form>
      {feedback && <p className="admin-notice" role="status">{feedback}</p>}
      {loading ? <p className="admin-feedback">Loading notifications…</p> : error ? <p className="admin-feedback form-error">{error}</p> : (
        <ul className="admin-simple-list carded">
          {data.notifications.map(n => (
            <li key={n.id}>
              <div>
                <strong>{n.title} <span className={`admin-pill ${n.level}`}>{n.level}</span></strong>
                <p>{n.message}</p>
                <small>Posted {formatStamp(n.created_at)} by {n.created_by}</small>
              </div>
              <div className="admin-row-actions">
                <button className="button secondary small" onClick={() => mutate({ action: 'toggle', id: n.id })}>{n.active ? 'Disable' : 'Enable'}</button>
                <button className="icon-button" aria-label={`Delete ${n.title}`} onClick={() => mutate({ action: 'delete', id: n.id })}><Trash2 size={16} /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CampusMapSection({ onSiteChange }) {
  const { sessionRequest } = useAuth();
  const { data, loading, error, reload } = useSectionData('/api/admin/map');
  const [placeId, setPlaceId] = useState(places[0]?.id || 'library');
  const [status, setStatus] = useState('caution');
  const [note, setNote] = useState('');
  const [feedback, setFeedback] = useState('');

  async function saveOverride(e) {
    e.preventDefault();
    setFeedback('');
    try {
      await sessionRequest('/api/admin/map', { placeId, status, note });
      setNote('');
      setFeedback('Campus place notice updated.');
      reload(); onSiteChange?.();
    } catch (err) {
      setFeedback(err.message);
    }
  }

  async function clearOverride(id) {
    await sessionRequest('/api/admin/map', { action: 'clear', placeId: id });
    reload(); onSiteChange?.();
  }

  return (
    <div className="admin-panel-body">
      <SectionHeader title="Campus map management" subtitle="Inspect LPU geographic coverage and post live status notices for campus landmarks." onRefresh={reload} loading={loading} />
      <div className="admin-kpi-grid compact">
        <div className="admin-kpi-card sage"><span>Named places</span><strong>{places.length}</strong></div>
        <div className="admin-kpi-card blue"><span>Building outlines</span><strong>{geography.buildings.length}</strong></div>
        <div className="admin-kpi-card lavender"><span>Mapped paths</span><strong>{geography.roads.length}</strong></div>
        <div className="admin-kpi-card peach"><span>2020 reference blocks</span><strong>{referenceBlocks.length}</strong></div>
      </div>
      <form className="admin-inline-form" onSubmit={saveOverride}>
        <label className="form-field">Campus place
          <select value={placeId} onChange={e => setPlaceId(e.target.value)}>
            {places.map(p => <option key={p.id} value={p.id}>{p.name} ({p.zone})</option>)}
          </select>
        </label>
        <label className="form-field">Status
          <select value={status} onChange={e => setStatus(e.target.value)}><option value="open">Open / normal</option><option value="caution">Caution / detour</option><option value="closed">Temporarily closed</option></select>
        </label>
        <label className="form-field span-2">Live notice<input required maxLength={300} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. East entrance closed for maintenance until 6 PM" /></label>
        <Action type="submit"><MapPin size={16} /> Save map notice</Action>
      </form>
      {feedback && <p className="admin-notice" role="status">{feedback}</p>}
      {loading ? <p className="admin-feedback">Loading map notices…</p> : error ? <p className="admin-feedback form-error">{error}</p> : (
        <ul className="admin-simple-list carded">
          {data.overrides.length === 0 ? <li className="quiet-text">No active campus place overrides.</li> : data.overrides.map(item => (
            <li key={item.place_id}>
              <div>
                <strong>{getPlace(item.place_id)?.name || item.place_id} <span className={`admin-pill ${item.status}`}>{item.status}</span></strong>
                <p>{item.note}</p>
                <small>Updated {formatStamp(item.updated_at)} by {item.updated_by}</small>
              </div>
              <button className="button secondary small" onClick={() => clearOverride(item.place_id)}>Clear</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ContentSection({ onSiteChange }) {
  const { sessionRequest } = useAuth();
  const { data, loading, error, reload } = useSectionData('/api/admin/content');
  const [drafts, setDrafts] = useState({});
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    if (data?.blocks) setDrafts(Object.fromEntries(data.blocks.map(b => [b.key, { title: b.title, body: b.body }])));
  }, [data]);

  async function saveBlock(key) {
    setFeedback('');
    try {
      await sessionRequest('/api/admin/content', { key, ...drafts[key] });
      setFeedback(`Saved "${drafts[key].title}".`);
      reload(); onSiteChange?.();
    } catch (err) {
      setFeedback(err.message);
    }
  }

  return (
    <div className="admin-panel-body">
      <SectionHeader title="Content management" subtitle="Edit campus guidance blocks shown on Lost & Found and Help & Support." onRefresh={reload} loading={loading} />
      {feedback && <p className="admin-notice" role="status">{feedback}</p>}
      {loading ? <p className="admin-feedback">Loading content…</p> : error ? <p className="admin-feedback form-error">{error}</p> : (
        <div className="admin-stack">
          {data.blocks.map(block => (
            <div className="admin-subcard" key={block.key}>
              <span className="eyebrow">{block.key}</span>
              <label className="form-field">Heading<input value={drafts[block.key]?.title || ''} onChange={e => setDrafts(d => ({ ...d, [block.key]: { ...d[block.key], title: e.target.value } }))} /></label>
              <label className="form-field">Content<textarea rows={3} value={drafts[block.key]?.body || ''} onChange={e => setDrafts(d => ({ ...d, [block.key]: { ...d[block.key], body: e.target.value } }))} /></label>
              <div className="admin-row-actions">
                <Action onClick={() => saveBlock(block.key)}><Check size={16} /> Save content</Action>
                <small className="quiet-text">Last updated {formatStamp(block.updated_at)} by {block.updated_by}</small>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function CategoriesSection({ onSiteChange }) {
  const { sessionRequest } = useAuth();
  const { data, loading, error, reload } = useSectionData('/api/admin/categories');
  const [name, setName] = useState('');
  const [feedback, setFeedback] = useState('');

  async function addCategory(e) {
    e.preventDefault();
    setFeedback('');
    try {
      await sessionRequest('/api/admin/categories', { name });
      setName('');
      setFeedback('Category added.');
      reload(); onSiteChange?.();
    } catch (err) {
      setFeedback(err.message);
    }
  }

  async function toggle(categoryName) {
    setFeedback('');
    try {
      await sessionRequest('/api/admin/categories', { action: 'toggle', name: categoryName });
      reload(); onSiteChange?.();
    } catch (err) {
      setFeedback(err.message);
    }
  }

  return (
    <div className="admin-panel-body">
      <SectionHeader title="Categories" subtitle="Manage Lost & Found item categories available in report submission and filters." onRefresh={reload} loading={loading} />
      <form className="admin-inline-form" onSubmit={addCategory}>
        <label className="form-field">New category name<input required minLength={2} maxLength={40} value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Lab equipment" /></label>
        <Action type="submit"><FolderKanban size={16} /> Add category</Action>
      </form>
      {feedback && <p className="admin-notice" role="status">{feedback}</p>}
      {loading ? <p className="admin-feedback">Loading categories…</p> : error ? <p className="admin-feedback form-error">{error}</p> : (
        <ul className="admin-simple-list carded">
          {data.categories.map(cat => (
            <li key={cat.name}>
              <div><strong>{cat.name}</strong><small>{cat.built_in ? 'Built-in category' : 'Custom category'}</small></div>
              <div className="admin-row-actions">
                <span className={`admin-pill ${cat.active ? 'sage' : 'hidden'}`}>{cat.active ? 'Active' : 'Disabled'}</span>
                <button className="button secondary small" onClick={() => toggle(cat.name)}>{cat.active ? 'Disable' : 'Enable'}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function AnalyticsSection() {
  const { data, loading, error, reload } = useSectionData('/api/admin/overview');
  const maxCat = Math.max(1, ...(data?.analytics.byCategory || []).map(x => x.count));
  const maxLoc = Math.max(1, ...(data?.analytics.byLocation || []).map(x => x.count));
  return (
    <div className="admin-panel-body">
      <SectionHeader title="Analytics" subtitle="Report trends across categories, campus locations, and moderation states." onRefresh={reload} loading={loading} />
      {loading ? <p className="admin-feedback">Loading analytics…</p> : error ? <p className="admin-feedback form-error">{error}</p> : (
        <div className="admin-split-grid">
          <section className="admin-subcard">
            <h3>Reports by category</h3>
            {data.analytics.byCategory.length === 0 ? <p className="quiet-text">No submitted reports yet.</p> : (
              <div className="admin-bars">
                {data.analytics.byCategory.map(row => (
                  <div key={row.category} className="admin-bar-row">
                    <span>{row.category}<strong>{row.count}</strong></span>
                    <div className="admin-bar-track"><div style={{ width: `${(row.count / maxCat) * 100}%` }} /></div>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section className="admin-subcard">
            <h3>Top report locations</h3>
            {data.analytics.byLocation.length === 0 ? <p className="quiet-text">No location data yet.</p> : (
              <div className="admin-bars">
                {data.analytics.byLocation.map(row => (
                  <div key={row.location} className="admin-bar-row">
                    <span>{getPlace(row.location)?.name || row.location}<strong>{row.count}</strong></span>
                    <div className="admin-bar-track"><div style={{ width: `${(row.count / maxLoc) * 100}%` }} /></div>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section className="admin-subcard">
            <h3>Lost vs Found</h3>
            <p>Lost items: <strong>{data.stats.reports.lost ?? 0}</strong> · Found items: <strong>{data.stats.reports.found ?? 0}</strong> · Total: <strong>{data.stats.reports.total ?? 0}</strong></p>
          </section>
        </div>
      )}
    </div>
  );
}

export function LogsSection() {
  const { data, loading, error, reload } = useSectionData('/api/admin/logs');
  const [query, setQuery] = useState('');
  const logs = (data?.logs || []).filter(l => `${l.action} ${l.actor_email} ${l.details} ${l.target_type}`.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="admin-panel-body">
      <SectionHeader title="Activity logs" subtitle="Audit trail of authentication, report moderation, role changes, and settings updates." onRefresh={reload} loading={loading} />
      <div className="admin-toolbar">
        <label className="admin-search"><Search size={16} /><input type="search" placeholder="Filter activity logs…" value={query} onChange={e => setQuery(e.target.value)} /></label>
      </div>
      {loading ? <p className="admin-feedback">Loading activity logs…</p> : error ? <p className="admin-feedback form-error">{error}</p> : (
        <ul className="admin-log-list">
          {logs.length === 0 ? <li className="quiet-text">No matching log entries.</li> : logs.map(log => (
            <li key={log.id}>
              <div>
                <strong>{log.action}</strong> <span className={`admin-pill ${log.actor_role}`}>{log.actor_role}</span>
                <small>{log.actor_email || 'system'}{log.target_id ? ` · ${log.target_type} ${log.target_id}` : ''}{log.details ? ` · ${log.details}` : ''}</small>
              </div>
              <time>{formatStamp(log.created_at)}</time>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function DatabaseSection() {
  const { user, sessionRequest } = useAuth();
  const isFullAdmin = user?.role === 'admin';
  const { data, loading, error, reload } = useSectionData('/api/admin/database');
  const [feedback, setFeedback] = useState('');

  async function runCleanup() {
    setFeedback('');
    try {
      const res = await sessionRequest('/api/admin/database/cleanup', {});
      setFeedback(`Removed ${res.expiredSessions} expired sessions and ${res.expiredChallenges} expired challenges.`);
      reload();
    } catch (err) {
      setFeedback(err.message);
    }
  }

  return (
    <div className="admin-panel-body">
      <SectionHeader title="Database & backups" subtitle="Inspect SQLite table counts, run integrity checks, purge expired sessions, and export JSON snapshots." onRefresh={reload} loading={loading} />
      {!isFullAdmin ? <AdminOnlyNotice /> : loading ? <p className="admin-feedback">Checking database…</p> : error ? <p className="admin-feedback form-error">{error}</p> : (
        <>
          {feedback && <p className="admin-notice" role="status">{feedback}</p>}
          <div className="admin-kpi-grid compact">
            <div className="admin-kpi-card lavender"><span>Database engine</span><strong>{data.engine === 'postgres' ? 'Supabase Postgres' : 'SQLite'}</strong></div>
            <div className="admin-kpi-card sage"><span>Integrity check</span><strong>{data.integrity}</strong></div>
            <div className="admin-kpi-card blue"><span>DB size</span><strong>{data.fileSizeBytes != null ? (data.fileSizeBytes >= 1024 * 1024 ? `${(data.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB` : `${(data.fileSizeBytes / 1024).toFixed(1)} KB`) : 'In memory'}</strong></div>
          </div>
          <div className="admin-row-actions" style={{ marginBottom: 16 }}>
            <a className="button primary" href="/api/admin/database/backup"><Download size={16} /> Download JSON backup</a>
            <Action secondary onClick={runCleanup}><Database size={16} /> Clean expired sessions</Action>
          </div>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Table ({data.engine === 'postgres' ? 'Postgres' : 'SQLite'})</th><th>Rows</th></tr></thead>
              <tbody>{Object.entries(data.counts).map(([table, count]) => <tr key={table}><td><code>{table}</code></td><td>{count}</td></tr>)}</tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

export function SettingsSection({ mode, onSiteChange }) {
  const { user, sessionRequest } = useAuth();
  const isFullAdmin = user?.role === 'admin';
  const { data, loading, error, reload } = useSectionData('/api/admin/settings');
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');

  useEffect(() => { if (data?.settings) setForm(data.settings); }, [data]);

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    setFeedback('');
    try {
      await sessionRequest('/api/admin/settings', { settings: form });
      setFeedback('Settings saved.');
      reload(); onSiteChange?.();
    } catch (err) {
      setFeedback(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (loading || !form) return <div className="admin-panel-body"><p className="admin-feedback">{error || 'Loading settings…'}</p></div>;

  return (
    <div className="admin-panel-body">
      <SectionHeader
        title={mode === 'security' ? 'Security settings' : 'System settings'}
        subtitle={mode === 'security' ? 'Configure session duration, auth rate limits, and view origin/cookie posture.' : 'Configure site announcements, moderation workflow, uploads, and helpline details.'}
        onRefresh={reload}
        loading={loading}
      />
      {!isFullAdmin && <AdminOnlyNotice />}
      {feedback && <p className="admin-notice" role="status">{feedback}</p>}
      {mode === 'security' && data?.securityInfo && (
        <div className="admin-subcard" style={{ marginBottom: 16 }}>
          <h3>Server security status</h3>
          <p>Google OAuth: <strong>{data.securityInfo.googleAuthEnabled ? 'Enabled' : 'Pending'}</strong> · Database: <strong>{data.securityInfo.databaseEngine === 'postgres' ? 'Supabase Postgres' : 'SQLite'}</strong> · Secure cookies: <strong>{data.securityInfo.secureCookies ? 'Yes (HTTPS)' : 'Local HTTP'}</strong> · Env admins: <strong>{data.securityInfo.envAdminCount}</strong></p>
          <small className="quiet-text">Allowed origins: {data.securityInfo.allowedOrigins.join(', ')}</small>
        </div>
      )}
      <form className="admin-stack" onSubmit={save}>
        {mode === 'security' ? (
          <>
            <label className="form-field">Sign-in rate limit (attempts / minute / IP)
              <input type="number" min={5} max={300} disabled={!isFullAdmin} value={form.rateLimitPerMinute} onChange={e => setForm(f => ({ ...f, rateLimitPerMinute: e.target.value }))} />
            </label>
            <label className="form-field">Session lifetime (hours, 1–720)
              <input type="number" min={1} max={720} disabled={!isFullAdmin} value={form.sessionLifetimeHours} onChange={e => setForm(f => ({ ...f, sessionLifetimeHours: e.target.value }))} />
            </label>
            <label className="checkbox-field">
              <input type="checkbox" disabled={!isFullAdmin} checked={form.requireSignInForComplaints === 'true'} onChange={e => setForm(f => ({ ...f, requireSignInForComplaints: String(e.target.checked) }))} />
              <span>Require Google sign-in before submitting complaints</span>
            </label>
          </>
        ) : (
          <>
            <label className="form-field">Global announcement banner (leave blank to hide)
              <input maxLength={240} disabled={!isFullAdmin} value={form.siteBanner} onChange={e => setForm(f => ({ ...f, siteBanner: e.target.value }))} placeholder="e.g. Lost ID cards can also be verified at Block 32." />
            </label>
            <label className="form-field">Campus helpline phone
              <input maxLength={32} disabled={!isFullAdmin} value={form.helplinePhone} onChange={e => setForm(f => ({ ...f, helplinePhone: e.target.value }))} />
            </label>
            <label className="form-field">Support contact email (optional)
              <input type="email" maxLength={120} disabled={!isFullAdmin} value={form.supportEmail} onChange={e => setForm(f => ({ ...f, supportEmail: e.target.value }))} placeholder="support@campusly.example" />
            </label>
            <label className="form-field">Max uploaded photo size (KB, 50–800)
              <input type="number" min={50} max={800} disabled={!isFullAdmin} value={form.maxPhotoKb} onChange={e => setForm(f => ({ ...f, maxPhotoKb: e.target.value }))} />
            </label>
            <label className="checkbox-field">
              <input type="checkbox" disabled={!isFullAdmin} checked={form.requireReportApproval !== 'false'} onChange={e => setForm(f => ({ ...f, requireReportApproval: String(e.target.checked) }))} />
              <span>Require admin/moderator approval before publishing new reports</span>
            </label>
            <label className="checkbox-field">
              <input type="checkbox" disabled={!isFullAdmin} checked={form.allowPhotoUploads !== 'false'} onChange={e => setForm(f => ({ ...f, allowPhotoUploads: String(e.target.checked) }))} />
              <span>Allow photo attachments on new reports</span>
            </label>
            <label className="checkbox-field">
              <input type="checkbox" disabled={!isFullAdmin} checked={form.maintenanceMode === 'true'} onChange={e => setForm(f => ({ ...f, maintenanceMode: String(e.target.checked) }))} />
              <span>Display maintenance notice banner across Campusly</span>
            </label>
          </>
        )}
        {isFullAdmin && <div><Action type="submit" disabled={saving}><Check size={16} />{saving ? 'Saving…' : 'Save settings'}</Action></div>}
      </form>
    </div>
  );
}

export const ADMIN_NAV = [
  ['dashboard', 'Dashboard', BarChart3],
  ['lost-found', 'Lost & Found', ClipboardIcon],
  ['users', 'User Management', Users],
  ['roles', 'Admin & Roles', ShieldCheck],
  ['complaints', 'Complaints', MessageSquareWarning],
  ['notifications', 'Notifications', Bell],
  ['map', 'Campus Map', MapPin],
  ['content', 'Content Management', FileText],
  ['categories', 'Categories', FolderKanban],
  ['analytics', 'Analytics', Activity],
  ['logs', 'Activity Logs', AlertTriangle],
  ['database', 'Database & Backups', Database],
  ['security', 'Security Settings', Lock],
  ['settings', 'System Settings', Settings],
];

function ClipboardIcon(props) { return <FileText {...props} />; }
