import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, CheckCheck, CheckCircle2, Megaphone, PackageSearch, Search, ShieldCheck } from 'lucide-react';
import { formatDate, itemLocation, seedItems } from './data.js';
import { Action, Empty } from './ui.jsx';

const stampFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

const FILTER_TABS = [
  ['all', 'All'],
  ['lost-found', 'Lost & Found'],
  ['reunited', 'Reunions'],
  ['announcement', 'Alerts'],
  ['personal', 'My updates'],
];

function kindMeta(item) {
  if (item.kind === 'item_reunited') return { label: 'Reunited', tone: 'sage', Icon: CheckCircle2 };
  if (item.kind === 'item_published') return { label: 'Lost & Found', tone: item.level === 'warning' ? 'peach' : 'sage', Icon: PackageSearch };
  if (item.kind === 'report_status') return { label: 'My update', tone: 'blue', Icon: ShieldCheck };
  return { label: item.level === 'urgent' ? 'Urgent alert' : 'Campus alert', tone: item.level === 'urgent' ? 'danger' : 'warning', Icon: Megaphone };
}

export function buildNotificationFeed({ serverNotifications = [], localReports = [], boardItems = [] }) {
  const seenReportIds = new Set(serverNotifications.filter(n => n.report_id).map(n => n.report_id));
  const combined = [...serverNotifications];

  for (const item of boardItems) {
    if (seenReportIds.has(item.id)) continue;
    seenReportIds.add(item.id);
    combined.push({
      id: `board-${item.id}`,
      title: `${item.type} item: ${item.title}`,
      message: `${itemLocation(item)} · ${item.category}`,
      level: item.type === 'Found' ? 'info' : 'warning',
      kind: item.resolved ? 'item_reunited' : 'item_published',
      audience: 'all',
      report_id: item.id,
      created_at: new Date(`${item.date}T12:00:00+05:30`).getTime(),
    });
  }

  for (const item of localReports) {
    if (seenReportIds.has(item.id)) continue;
    combined.push({
      id: `local-${item.id}`,
      title: `${item.resolved ? 'Reunited' : item.type}: ${item.title}`,
      message: `${itemLocation(item)} · Saved on this device`,
      level: item.type === 'Found' ? 'info' : 'warning',
      kind: item.resolved ? 'item_reunited' : 'item_published',
      audience: 'user',
      report_id: item.id,
      created_at: new Date(`${item.date}T12:00:00+05:30`).getTime(),
      isLocal: true,
    });
  }

  const hasLiveItems = combined.some(n => n.kind === 'item_published' || n.kind === 'item_reunited');
  if (!hasLiveItems) {
    for (const sample of seedItems) {
      combined.push({
        id: `sample-${sample.id}`,
        title: `${sample.type} item: ${sample.title}`,
        message: `${itemLocation(sample)} · ${sample.category} (Example listing)`,
        level: sample.type === 'Found' ? 'info' : 'warning',
        kind: 'item_published',
        audience: 'all',
        report_id: sample.id,
        created_at: new Date(`${sample.date}T12:00:00+05:30`).getTime(),
        isExample: true,
      });
    }
  }

  return combined.sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0));
}

function matchesTab(item, tab) {
  if (tab === 'all') return true;
  if (tab === 'lost-found') return item.kind === 'item_published' || item.kind === 'item_reunited';
  if (tab === 'reunited') return item.kind === 'item_reunited';
  if (tab === 'announcement') return item.kind === 'announcement';
  if (tab === 'personal') return item.audience === 'user' || item.kind === 'report_status';
  return true;
}

export function NotificationBell({ notifications, unreadCount, onMarkAllRead, onSelectNotification, onOpenPage, onRefresh, isSignedIn }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('all');
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const dismiss = event => { if (!wrapRef.current?.contains(event.target)) setOpen(false); };
    const escape = event => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const visibleTabs = FILTER_TABS.filter(([id]) => id !== 'personal' || isSignedIn);
  const items = useMemo(() => notifications.filter(item => matchesTab(item, tab)).slice(0, 12), [notifications, tab]);

  return (
    <div className="notif-wrap" ref={wrapRef}>
      <button
        className="icon-button notif-trigger"
        aria-label={`Notification center${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        aria-expanded={open}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) onRefresh?.();
        }}
      >
        <Bell size={20} />
        {unreadCount > 0 && <span className="notif-badge" aria-hidden="true">{unreadCount > 9 ? '9+' : unreadCount}</span>}
      </button>

      {open && (
        <div className="notif-popover" role="region" aria-label="Notification center">
          <div className="notif-popover-head">
            <div>
              <strong>Notification center</strong>
              <small>Lost &amp; found updates and campus alerts</small>
            </div>
            {unreadCount > 0 && (
              <button className="text-link" onClick={onMarkAllRead}>
                <CheckCheck size={14} /> Mark read
              </button>
            )}
          </div>
          <div className="notif-tabs" role="tablist" aria-label="Filter notifications">
            {visibleTabs.map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </div>
          {items.length === 0 ? (
            <p className="notif-empty">No notifications in this category yet.</p>
          ) : (
            <ul className="notif-list">
              {items.map(item => {
                const { label, tone, Icon } = kindMeta(item);
                return (
                  <li key={item.id}>
                    <button
                      className={`notif-item ${item.unread ? 'unread' : ''}`}
                      onClick={() => {
                        setOpen(false);
                        onSelectNotification(item);
                      }}
                    >
                      <span className={`tile-icon ${tone}`}><Icon size={17} /></span>
                      <span className="notif-item-body">
                        <strong>{item.title}</strong>
                        <small>{item.message}</small>
                        <span className="notif-item-meta">
                          <span>{item.isExample ? 'Example' : label}</span>
                          <time>{item.created_at ? stampFormat.format(Number(item.created_at)) : ''}</time>
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="notif-popover-foot">
            <button className="text-link" onClick={() => { setOpen(false); onOpenPage(); }}>
              Open full notification center
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function NotificationsPage({ notifications, unreadCount, onMarkAllRead, onSelectNotification, onNavigate, isSignedIn }) {
  const [tab, setTab] = useState('all');
  const [query, setQuery] = useState('');

  const visibleTabs = FILTER_TABS.filter(([id]) => id !== 'personal' || isSignedIn);
  const filtered = notifications.filter(item =>
    matchesTab(item, tab) &&
    `${item.title} ${item.message}`.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <section className="notif-page" aria-label="All notifications">
      <div className="notif-page-tools">
        <div className="admin-filters" role="group" aria-label="Notification category">
          {visibleTabs.map(([id, label]) => (
            <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>
        <label className="admin-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" aria-label="Search notifications" placeholder="Search items or alerts…" value={query} onChange={e => setQuery(e.target.value)} />
        </label>
        {unreadCount > 0 && (
          <Action secondary onClick={onMarkAllRead}>
            <CheckCheck size={16} /> Mark all read ({unreadCount})
          </Action>
        )}
      </div>

      {filtered.length === 0 ? (
        <Empty
          icon={Bell}
          title="No matching notifications"
          action={<Action secondary onClick={() => onNavigate('lost-found')}>Browse Lost &amp; found</Action>}
        >
          New Lost &amp; found listings, reunions, and campus alerts will appear here for everyone.
        </Empty>
      ) : (
        <ul className="notif-page-list">
          {filtered.map(item => {
            const { label, tone, Icon } = kindMeta(item);
            return (
              <li key={item.id}>
                <button className={`notif-page-row ${item.unread ? 'unread' : ''}`} onClick={() => onSelectNotification(item)}>
                  <span className={`tile-icon ${tone}`}><Icon size={20} /></span>
                  <span className="notif-item-body">
                    <strong>{item.title}</strong>
                    <small>{item.message}</small>
                  </span>
                  <span className="notif-row-right">
                    <span className={`admin-pill ${tone}`}>{item.isExample ? 'Example' : label}</span>
                    <time>{item.created_at ? stampFormat.format(Number(item.created_at)) : formatDate('2026-11-18')}</time>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
