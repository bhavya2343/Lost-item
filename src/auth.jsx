import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

const AuthContext = createContext(null);

export async function accountRequest(path, options = {}) {
  const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', ...options });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw Object.assign(new Error(data?.error || 'Campusly could not connect to the server. Please try again.'), { status: response.status });
  return data;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null), [configuration, setConfiguration] = useState(null);
  const [loading, setLoading] = useState(true), [pending, setPending] = useState(false), [error, setError] = useState('');
  const csrfRef = useRef(null), pendingRef = useRef(false);
  const refresh = useCallback(async signal => {
    setLoading(true);
    try {
      const [config, session] = await Promise.all([accountRequest('/api/auth/config', { signal }), accountRequest('/api/auth/session', { signal })]);
      if (signal?.aborted) return;
      setConfiguration(config); setUser(session.user); csrfRef.current = session.csrfToken; setError('');
    } catch (e) {
      if (signal?.aborted) return;
      setConfiguration(null); setError('The account service could not connect. You can still explore campus.');
    } finally { if (!signal?.aborted) setLoading(false); }
  }, []);
  useEffect(() => { const controller = new AbortController(); void refresh(controller.signal); return () => controller.abort(); }, [refresh]);

  const sessionRequest = useCallback((path, payload) => accountRequest(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfRef.current || '' },
    body: JSON.stringify(payload),
  }), []);

  async function signIn(credential, csrfToken) {
    if (pendingRef.current) throw new Error('A sign-in is already in progress.');
    pendingRef.current = true; setPending(true); setError('');
    try {
      const session = await accountRequest('/api/auth/google', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify({ credential }) });
      setUser(session.user); csrfRef.current = session.csrfToken;
    } finally { pendingRef.current = false; setPending(false); }
  }
  async function signOut() {
    if (pendingRef.current) return;
    pendingRef.current = true; setPending(true); setError('');
    try {
      await accountRequest('/api/auth/logout', { method: 'POST', headers: { 'X-CSRF-Token': csrfRef.current || '' } });
      setUser(null); csrfRef.current = null;
      window.google?.accounts?.id?.disableAutoSelect();
    } catch { setError('Sign-out could not complete. Please try again.'); }
    finally { pendingRef.current = false; setPending(false); }
  }
  return <AuthContext.Provider value={{ user, configuration, loading, pending, error, refresh, signIn, signOut, sessionRequest }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('Account controls must be inside AuthProvider.');
  return auth;
}

// Account IDs come from a verified server session. Existing guest data keeps its original keys.
export const accountStorageKey = (key, userId) => userId ? `${key}:account:${userId}` : key;

let googleScript;
export function loadGoogleIdentity() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (googleScript) return googleScript;
  googleScript = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client'; script.async = true; script.defer = true;
    const timer = setTimeout(fail, 15000);
    function fail() { clearTimeout(timer); script.remove(); googleScript = null; reject(new Error('Google could not load. Check your connection and try again.')); }
    script.onload = () => { clearTimeout(timer); if (window.google?.accounts?.id) resolve(window.google.accounts.id); else fail(); };
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return googleScript;
}
