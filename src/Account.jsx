import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Bookmark, Check, ChevronDown, Compass, FileText, HeartHandshake, LogOut, Mail, ShieldCheck, UserRound, X } from 'lucide-react';
import { Action, Modal } from './ui.jsx';
import { accountRequest, loadGoogleIdentity, useAuth } from './auth.jsx';

export function GoogleMark({ size = 20 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2.1H12v4h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.8 3-4.3 3-7.4Z" /><path fill="#34A853" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 .9-3.4.9-2.6 0-4.8-1.7-5.6-4H3.1v2.6A10 10 0 0 0 12 22Z" /><path fill="#FBBC05" d="M6.4 14a6 6 0 0 1 0-4V7.4H3.1a10 10 0 0 0 0 9.2L6.4 14Z" /><path fill="#EA4335" d="M12 6c1.5 0 2.8.5 3.8 1.5l2.8-2.8A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.9 5.4L6.4 10C7.2 7.7 9.4 6 12 6Z" /></svg>;
}

function ProfileImage({ user, large = false }) {
  const [failed, setFailed] = useState(false);
  return <span className={`profile-image ${large ? 'large' : ''}`}>{user.picture && !failed ? <img src={user.picture} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} /> : user.name.trim().charAt(0).toUpperCase()}</span>;
}

export function AccountButton({ onSignIn, onNavigate }) {
  const auth = useAuth(), ref = useRef(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const dismiss = event => { if (!ref.current?.contains(event.target)) setOpen(false); };
    const escape = event => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', dismiss); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', escape); };
  }, [open]);
  if (!auth.user) return <button className="account-sign-in" onClick={onSignIn} disabled={auth.loading}><UserRound size={17} /><span>{auth.loading ? 'Account…' : 'Sign in'}</span></button>;
  const navigate = page => { setOpen(false); onNavigate(page); };
  return <div className="account-button-wrap" ref={ref}><button className="account-trigger" aria-label="Open account menu" aria-expanded={open} onClick={() => setOpen(value => !value)}><ProfileImage user={auth.user} /><ChevronDown size={13} /></button>{open && <div className="account-menu"><div className="account-menu-profile"><ProfileImage user={auth.user} /><div><strong>{auth.user.name}</strong><small>{auth.user.email}</small></div></div><button onClick={() => navigate('account')}><UserRound size={17} />My account<ArrowRight size={14} /></button><button onClick={() => navigate('saved')}><Bookmark size={17} />Saved places</button><button onClick={() => navigate('reports')}><FileText size={17} />My reports</button>{auth.user.isAdmin && <button onClick={() => navigate('admin')}><ShieldCheck size={17} />Admin panel</button>}<div className="account-menu-divider" /><button disabled={auth.pending} onClick={() => { void auth.signOut(); }}><LogOut size={17} />{auth.pending ? 'Signing out…' : 'Sign out'}</button>{auth.error && <p className="account-error" role="alert">{auth.error}</p>}</div>}</div>;
}

export function SignInPanel({ onSuccess }) {
  const auth = useAuth(), buttonRef = useRef(null), successful = useRef(false);
  const [error, setError] = useState(''), [preparing, setPreparing] = useState(false), [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!auth.configuration?.enabled || !buttonRef.current) return;
    let cancelled = false;
    const controller = new AbortController();
    setPreparing(true);
    Promise.all([loadGoogleIdentity(), accountRequest('/api/auth/challenge', { signal: controller.signal })]).then(([google, challenge]) => {
      if (cancelled || !buttonRef.current) return;
      google.initialize({ client_id: auth.configuration.clientId, nonce: challenge.nonce, auto_select: false, ux_mode: 'popup', callback: async response => {
        if (cancelled || successful.current) return;
        try {
          await auth.signIn(response.credential, challenge.csrfToken);
          successful.current = true; onSuccess?.();
        } catch (e) { if (!cancelled) { setError(e.message); setRetry(value => value + 1); } }
      } });
      buttonRef.current.replaceChildren();
      google.renderButton(buttonRef.current, { theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', width: Math.min(320, buttonRef.current.clientWidth || 320), logo_alignment: 'left' });
      setPreparing(false);
    }).catch(e => { if (!cancelled) { setPreparing(false); setError(e.message); } });
    return () => { cancelled = true; controller.abort(); window.google?.accounts?.id?.cancel(); };
  }, [auth.configuration?.enabled, auth.configuration?.clientId, retry]);
  const pendingSetup = auth.configuration && !auth.configuration.enabled;
  return <div className="sign-in-panel"><div className="sign-in-art" aria-hidden="true"><div className="sign-in-orbit"><Compass size={48} strokeWidth={1.3} /></div><span className="sign-in-art-tag first"><Bookmark size={16} />Your favourite places</span><span className="sign-in-art-tag second"><HeartHandshake size={17} />A little more connected</span></div><span className="eyebrow">YOUR LPU COMPANION</span><h2>Your campus.<br /><em>Your account.</em></h2><p className="sign-in-description">A familiar face. Your saved places.<br />Your campus day, together.</p><div className="sign-in-benefits"><span><Check size={14} />Your own saved places</span><span><Check size={14} />Your item reports & notes</span><span><Check size={14} />A Google account you already use</span></div>
    {auth.configuration?.enabled ? <><div ref={buttonRef} className={`google-sign-in-button ${auth.pending ? 'busy' : ''}`} aria-busy={preparing || auth.pending} />{(preparing || auth.pending) && <p className="sign-in-status" role="status">{auth.pending ? 'Finishing your sign-in…' : 'Connecting to Google…'}</p>}</> : <button className="google-sign-in-placeholder" disabled><GoogleMark />Continue with Google</button>}
    {auth.loading && <p className="sign-in-status" role="status">Checking account availability…</p>}
    {pendingSetup && <div className="sign-in-setup"><span className="status-dot" /><p>Google sign-in is being connected.<small>You can keep exploring campus in the meantime.</small></p></div>}
    {(error || auth.error) && <div className="account-error" role="alert">{error || auth.error}<button onClick={() => { setError(''); if (!auth.configuration) void auth.refresh(); else setRetry(value => value + 1); }}>Try again<ArrowRight size={13} /></button></div>}
    <p className="sign-in-privacy"><ShieldCheck size={15} />Google shares your name, email, and profile photo.<br />Saved places and recovery notes stay in this browser.</p>
  </div>;
}

export function SignInDialog({ onClose }) { return <Modal title="Welcome to Campusly" onClose={onClose}><SignInPanel onSuccess={onClose} /></Modal>; }

export function AccountPage({ savedCount, reportCount, noteCount, onNavigate, onSignIn }) {
  const auth = useAuth();
  if (!auth.user) return <section className="account-guest"><SignInPanel /><div className="account-guest-note"><Compass size={22} /><h3>A little less lost.</h3><p>Browse the map and useful campus places even before you sign in.</p><Action secondary onClick={() => onNavigate('map')}>Explore the map<ArrowRight size={16} /></Action></div></section>;
  return <div className="account-page"><section className="account-welcome"><ProfileImage user={auth.user} large /><div><span className="eyebrow">YOUR CAMPUS ACCOUNT</span><h2>Good to see you, {auth.user.name.split(' ')[0]}.</h2><p>{auth.user.email}</p><span className="google-connected"><GoogleMark size={15} />Signed in with Google<Check size={13} /></span></div></section><div className="account-stats">{[[Bookmark, savedCount, 'Saved places', 'saved'], [FileText, reportCount, 'Item reports', 'reports'], [HeartHandshake, noteCount, 'Recovery notes', 'reports']].map(([Icon, count, label, page]) => <button key={label} onClick={() => onNavigate(page)}><span className="tile-icon sage"><Icon size={24} /></span><strong>{count}</strong><span>{label}</span><ArrowRight size={17} /></button>)}</div><div className="account-detail-grid"><section className="account-detail-card"><h3>Your profile</h3><div className="account-detail-row"><UserRound size={17} /><span>Full name<strong>{auth.user.name}</strong></span></div><div className="account-detail-row"><Mail size={17} /><span>Email address<strong>{auth.user.email}</strong></span></div><div className="account-detail-row"><GoogleMark size={17} /><span>Account provider<strong>Google</strong></span></div></section><section className="account-detail-card account-session-card"><ShieldCheck size={26} /><h3>Signed in. Ready to explore.</h3><p>Your saved places, private reports, and notes are kept separately for this account in this browser. Items saved while signed out remain in your guest view.</p><p className="account-device-note">Reports submitted for review follow your account. Approved reports are visible in Lost & found.</p><Action secondary onClick={auth.signOut} disabled={auth.pending}><LogOut size={16} />{auth.pending ? 'Signing out…' : 'Sign out'}</Action>{auth.error && <p className="account-error" role="alert">{auth.error}</p>}</section></div></div>;
}
