import React, { useEffect, useRef, useState } from 'react';
import {
  Check, CheckCircle2, ChevronRight, ClipboardList, Edit3, EyeOff,
  MapPin, RefreshCw, Search, ShieldCheck, Trash2,
} from 'lucide-react';
import { accountRequest, useAuth } from './auth.jsx';
import { formatDate, itemCategories, itemLocation, places } from './data.js';
import { Action, Empty, Modal } from './ui.jsx';
import {
  ADMIN_NAV, AnalyticsSection, CampusMapSection, CategoriesSection,
  ComplaintsSection, ContentSection, DashboardSection, DatabaseSection,
  LogsSection, NotificationsSection, RolesSection, SettingsSection,
  UsersSection, formatStamp,
} from './AdminSections.jsx';

const views = [
  ['pending', 'Pending'],
  ['approved', 'Published'],
  ['hidden', 'Hidden'],
  ['resolved', 'Reunited'],
];

const reportState = report => (report.resolved ? 'resolved' : report.status);
const statusName = report => views.find(([id]) => id === reportState(report))?.[1];

export function AdminPanel({ onSignIn, categories = itemCategories, onSiteChange }) {
  const { user, loading } = useAuth();
  const [section, setSection] = useState('dashboard');

  if (loading) return <p role="status">Checking admin access…</p>;
  if (!user?.isAdmin) {
    return (
      <Empty icon={ShieldCheck} title="Admin access required" action={user ? null : <Action secondary onClick={onSignIn}>Sign in with Google</Action>}>
        {user ? 'Open this page with an account configured for moderation.' : 'Sign in with your admin account to review reports.'}
      </Empty>
    );
  }

  return (
    <div className="admin-workspace">
      <aside className="admin-sidebar" aria-label="Admin sections">
        <div className="admin-role-card">
          <span className={`admin-pill ${user.role}`}>{user.role === 'admin' ? 'Full Admin' : 'Moderator'}</span>
          <strong>{user.name}</strong>
          <small>{user.email}</small>
        </div>
        <nav className="admin-nav">
          {ADMIN_NAV.map(([id, label, Icon]) => (
            <button key={id} className={section === id ? 'active' : ''} aria-current={section === id ? 'page' : undefined} onClick={() => setSection(id)}>
              <Icon size={16} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      </aside>
      <section className="admin-queue" aria-label="Admin workspace">
        {section === 'dashboard' && <DashboardSection onNavigateSection={setSection} />}
        {section === 'lost-found' && <ModerationQueue categories={categories} />}
        {section === 'users' && <UsersSection />}
        {section === 'roles' && <RolesSection />}
        {section === 'complaints' && <ComplaintsSection />}
        {section === 'notifications' && <NotificationsSection onSiteChange={onSiteChange} />}
        {section === 'map' && <CampusMapSection onSiteChange={onSiteChange} />}
        {section === 'content' && <ContentSection onSiteChange={onSiteChange} />}
        {section === 'categories' && <CategoriesSection onSiteChange={onSiteChange} />}
        {section === 'analytics' && <AnalyticsSection />}
        {section === 'logs' && <LogsSection />}
        {section === 'database' && <DatabaseSection />}
        {section === 'security' && <SettingsSection mode="security" onSiteChange={onSiteChange} />}
        {section === 'settings' && <SettingsSection mode="system" onSiteChange={onSiteChange} />}
      </section>
    </div>
  );
}

function ModerationQueue({ categories = itemCategories }) {
  const { user, sessionRequest } = useAuth();
  const isFullAdmin = user?.role === 'admin';
  const [reports, setReports] = useState([]);
  const [view, setView] = useState('pending');
  const [query, setQuery] = useState('');
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState(null);
  const [reviewing, setReviewing] = useState(false);
  const [reviewError, setReviewError] = useState(null);
  const reviewInFlight = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    accountRequest('/api/admin/reports', { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setReports(data.reports);
    }).catch(err => {
      if (!controller.signal.aborted) {
        setReports([]);
        setError(err.message);
      }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [version]);

  const byStatus = Object.fromEntries(views.map(([id]) => [id, reports.filter(report => reportState(report) === id)]));
  const matching = byStatus[view].filter(report =>
    `${report.title} ${report.description} ${report.category} ${report.reporterEmail || ''} ${itemLocation(report)}`.toLowerCase().includes(query.trim().toLowerCase()));

  function refresh() {
    setNotice('');
    setVersion(current => current + 1);
  }

  function open(report) {
    setNotice('');
    setReviewError(null);
    setEditing(false);
    setSelected(report);
    setEditForm({
      title: report.title,
      type: report.type,
      category: report.category,
      location: report.location,
      date: report.date,
      description: report.description,
    });
  }

  async function moderate(status) {
    if (reviewInFlight.current) return;
    reviewInFlight.current = true;
    setReviewing(true);
    setReviewError(null);
    try {
      const result = await sessionRequest(`/api/admin/reports/${selected.id}`, { status, previousStatus: selected.status });
      setReports(current => current.map(report => report.id === result.report.id ? result.report : report));
      setNotice(status === 'approved' ? 'Report published to Lost & found.' : 'Report hidden from Lost & found.');
      setSelected(null);
    } catch (err) {
      setReviewError(err);
    } finally {
      reviewInFlight.current = false;
      setReviewing(false);
    }
  }

  async function saveEdit(e) {
    e.preventDefault();
    if (reviewInFlight.current) return;
    reviewInFlight.current = true;
    setReviewing(true);
    setReviewError(null);
    try {
      const result = await sessionRequest(`/api/admin/reports/${selected.id}/edit`, editForm);
      setReports(current => current.map(report => report.id === result.report.id ? result.report : report));
      setSelected(result.report);
      setEditing(false);
      setNotice('Report details updated.');
    } catch (err) {
      setReviewError(err);
    } finally {
      reviewInFlight.current = false;
      setReviewing(false);
    }
  }

  async function markReunited() {
    if (reviewInFlight.current) return;
    reviewInFlight.current = true;
    setReviewing(true);
    setReviewError(null);
    try {
      const result = await sessionRequest(`/api/admin/reports/${selected.id}/reunite`, {});
      setReports(current => current.map(report => report.id === result.report.id ? result.report : report));
      setNotice('Report marked as reunited.');
      setSelected(null);
    } catch (err) {
      setReviewError(err);
    } finally {
      reviewInFlight.current = false;
      setReviewing(false);
    }
  }

  async function deleteReport() {
    if (reviewInFlight.current) return;
    reviewInFlight.current = true;
    setReviewing(true);
    setReviewError(null);
    try {
      await sessionRequest(`/api/admin/reports/${selected.id}/delete`, {});
      setReports(current => current.filter(report => report.id !== selected.id));
      setNotice('Report permanently deleted.');
      setSelected(null);
    } catch (err) {
      setReviewError(err);
    } finally {
      reviewInFlight.current = false;
      setReviewing(false);
    }
  }

  const categoryChoices = categories.includes(editForm?.category) ? categories : [...categories, editForm?.category].filter(Boolean);

  return (
    <section aria-label="Report moderation">
      <div className="admin-queue-tools">
        <div className="admin-filters" role="group" aria-label="Report status">
          {views.map(([id, label]) => (
            <button key={id} aria-pressed={view === id} onClick={() => setView(id)}>
              {label}{!error && <span>{byStatus[id].length}</span>}
            </button>
          ))}
        </div>
        <label className="admin-search"><Search size={17} aria-hidden="true" />
          <input type="search" aria-label="Search reports" placeholder="Search reports" value={query} onChange={event => setQuery(event.target.value)} />
        </label>
        <button className="button secondary admin-refresh" disabled={loading} onClick={refresh}>
          <RefreshCw size={16} aria-hidden="true" /> Refresh
        </button>
      </div>
      {notice && <p className="admin-notice" role="status"><Check size={17} />{notice}</p>}
      {loading ? <p className="admin-feedback" role="status">Loading reports…</p> : error ?
        <p className="admin-feedback form-error" role="alert">{error}</p> : matching.length === 0 ?
          <div className="admin-feedback admin-empty">
            <ClipboardList size={25} aria-hidden="true" />
            <h2>{query.trim() ? 'No matching reports' : `No ${views.find(([id]) => id === view)[1].toLowerCase()} reports`}</h2>
            {view === 'pending' && !query.trim() && <p>New reports from signed-in students will appear here.</p>}
            {query.trim() && <button className="text-link" onClick={() => setQuery('')}>Clear search</button>}
          </div> :
          <ul className="admin-reports">
            {matching.map(report => (
              <li key={report.id}>
                <button className="admin-report-row" onClick={() => open(report)}>
                  <span className={`admin-report-type ${report.type.toLowerCase()}`}>{report.type}</span>
                  <span className="admin-report-details">
                    <strong>{report.title}</strong>
                    <small>{report.category} · {itemLocation(report)}{report.reporterEmail ? ` · ${report.reporterEmail}` : ''}</small>
                  </span>
                  <time dateTime={report.date}>{formatDate(report.date)}</time>
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>}

      {selected && (
        <Modal title={editing ? `Edit: ${selected.title}` : selected.title} onClose={() => { if (!reviewInFlight.current) setSelected(null); }}>
          {editing ? (
            <form className="admin-modal-form" onSubmit={saveEdit}>
              <div className="form-row">
                <label className="form-field">Type
                  <select value={editForm.type} onChange={e => setEditForm(f => ({ ...f, type: e.target.value }))}>
                    <option value="Lost">Lost</option><option value="Found">Found</option>
                  </select>
                </label>
                <label className="form-field">Date
                  <input type="date" required value={editForm.date} onChange={e => setEditForm(f => ({ ...f, date: e.target.value }))} />
                </label>
              </div>
              <label className="form-field">Title<input required minLength={3} maxLength={70} value={editForm.title} onChange={e => setEditForm(f => ({ ...f, title: e.target.value }))} /></label>
              <div className="form-row">
                <label className="form-field">Category
                  <select value={editForm.category} onChange={e => setEditForm(f => ({ ...f, category: e.target.value }))}>
                    {categoryChoices.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <label className="form-field">Location
                  <select value={editForm.location} onChange={e => setEditForm(f => ({ ...f, location: e.target.value }))}>
                    {places.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
              </div>
              <label className="form-field">Description<textarea rows={4} required minLength={10} maxLength={1000} value={editForm.description} onChange={e => setEditForm(f => ({ ...f, description: e.target.value }))} /></label>
              {reviewError && <p className="form-error" role="alert">{reviewError.message}</p>}
              <div className="modal-actions">
                <Action type="submit" disabled={reviewing}><Check size={16} />{reviewing ? 'Saving…' : 'Save changes'}</Action>
                <Action secondary onClick={() => setEditing(false)}>Cancel</Action>
              </div>
            </form>
          ) : (
            <>
              <div className="admin-review-meta">
                <span className={`admin-report-type ${selected.type.toLowerCase()}`}>{selected.type}</span>
                <span>{statusName(selected)}</span>
                <time dateTime={selected.date}>{formatDate(selected.date)}</time>
              </div>
              {selected.photo && <div className="detail-item-image admin-review-photo"><img src={selected.photo} alt={selected.title} /></div>}
              <p className="detail-description admin-report-description">{selected.description}</p>
              <div className="detail-line"><MapPin size={17} />{itemLocation(selected)} · {selected.category}</div>
              {(selected.reporterName || selected.reporterEmail) && (
                <p className="admin-review-time">Submitted by {selected.reporterName || 'Member'} ({selected.reporterEmail})</p>
              )}
              {selected.reviewedAt && <p className="admin-review-time">Last reviewed {formatStamp(selected.reviewedAt)}</p>}
              {reviewError && <p className="form-error" role="alert">{reviewError.message}</p>}
              {reviewError?.status === 409 ? (
                <Action secondary onClick={() => { setSelected(null); refresh(); }}><RefreshCw size={16} />Reload queue</Action>
              ) : (
                <div className="modal-actions wrap">
                  {!selected.resolved && selected.status !== 'approved' && (
                    <Action disabled={reviewing} onClick={() => moderate('approved')}>
                      <Check size={16} />{selected.status === 'hidden' ? 'Republish report' : 'Approve and publish'}
                    </Action>
                  )}
                  {!selected.resolved && selected.status !== 'hidden' && (
                    <Action secondary disabled={reviewing} onClick={() => moderate('hidden')}><EyeOff size={16} />Hide report</Action>
                  )}
                  <Action secondary disabled={reviewing} onClick={() => setEditing(true)}><Edit3 size={16} />Edit details</Action>
                  {!selected.resolved && (
                    <Action secondary disabled={reviewing} onClick={markReunited}><CheckCircle2 size={16} />Mark reunited</Action>
                  )}
                  {isFullAdmin && (
                    <Action secondary disabled={reviewing} onClick={deleteReport}><Trash2 size={16} />Delete</Action>
                  )}
                </div>
              )}
            </>
          )}
        </Modal>
      )}
    </section>
  );
}
