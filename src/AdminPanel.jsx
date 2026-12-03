import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronRight, ClipboardList, EyeOff, MapPin, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { accountRequest, useAuth } from './auth.jsx';
import { formatDate, itemLocation } from './data.js';
import { Action, Empty, Modal } from './ui.jsx';

const views = [
  ['pending', 'Pending'],
  ['approved', 'Published'],
  ['hidden', 'Hidden'],
  ['resolved', 'Reunited'],
];

const reportState = report => report.resolved ? 'resolved' : report.status;
const statusName = report => views.find(([id]) => id === reportState(report))?.[1];
const reviewDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

export function AdminPanel({ onSignIn }) {
  const { user, loading } = useAuth();
  if (loading) return <p role="status">Checking admin access…</p>;
  if (!user?.isAdmin) return (
    <Empty icon={ShieldCheck} title="Admin access required" action={user ? null : <Action secondary onClick={onSignIn}>Sign in with Google</Action>}>
      {user ? 'Open this page with an account configured for moderation.' : 'Sign in with your admin account to review reports.'}
    </Empty>
  );
  return <ModerationQueue />;
}

function ModerationQueue() {
  const { sessionRequest } = useAuth();
  const [reports, setReports] = useState([]);
  const [view, setView] = useState('pending');
  const [query, setQuery] = useState('');
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState(null);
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
    `${report.title} ${report.description} ${report.category} ${itemLocation(report)}`.toLowerCase().includes(query.trim().toLowerCase()));

  function refresh() {
    setNotice('');
    setVersion(current => current + 1);
  }

  function open(report) {
    setNotice('');
    setReviewError(null);
    setSelected(report);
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

  return <section className="admin-queue" aria-label="Report moderation">
    <div className="admin-queue-tools">
      <div className="admin-filters" role="group" aria-label="Report status">
        {views.map(([id, label]) => <button key={id} aria-pressed={view === id} onClick={() => setView(id)}>
          {label}{!error && <span>{byStatus[id].length}</span>}
        </button>)}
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
        {matching.map(report => <li key={report.id}><button className="admin-report-row" onClick={() => open(report)}>
          <span className={`admin-report-type ${report.type.toLowerCase()}`}>{report.type}</span>
          <span className="admin-report-details"><strong>{report.title}</strong><small>{report.category} · {itemLocation(report)}</small></span>
          <time dateTime={report.date}>{formatDate(report.date)}</time>
          <ChevronRight size={18} aria-hidden="true" />
        </button></li>)}
      </ul>}
    {selected && <Modal title={selected.title} onClose={() => { if (!reviewInFlight.current) setSelected(null); }}>
      <div className="admin-review-meta">
        <span className={`admin-report-type ${selected.type.toLowerCase()}`}>{selected.type}</span>
        <span>{statusName(selected)}</span>
        <time dateTime={selected.date}>{formatDate(selected.date)}</time>
      </div>
      {selected.photo && <div className="detail-item-image admin-review-photo"><img src={selected.photo} alt={selected.title} /></div>}
      <p className="detail-description admin-report-description">{selected.description}</p>
      <div className="detail-line"><MapPin size={17} />{itemLocation(selected)} · {selected.category}</div>
      {selected.reviewedAt && <p className="admin-review-time">Last reviewed {reviewDate.format(selected.reviewedAt)}</p>}
      {reviewError && <p className="form-error" role="alert">{reviewError.message}</p>}
      {reviewError?.status === 409 ?
        <Action secondary onClick={() => { setSelected(null); refresh(); }}><RefreshCw size={16} />Reload queue</Action> :
        !selected.resolved && <div className="modal-actions">
          {selected.status !== 'approved' && <Action disabled={reviewing} onClick={() => moderate('approved')}>
            <Check size={16} />{selected.status === 'hidden' ? 'Republish report' : 'Approve and publish'}
          </Action>}
          {selected.status !== 'hidden' && <Action secondary disabled={reviewing} onClick={() => moderate('hidden')}><EyeOff size={16} />Hide report</Action>}
        </div>}
    </Modal>}
  </section>;
}
