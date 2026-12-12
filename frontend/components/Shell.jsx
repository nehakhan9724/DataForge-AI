'use client';
import { useCallback, useEffect, useState } from 'react';
import { ToastProvider, useToast } from './Toaster';
import Loader from './Loader';
import Login from './Login';
import Workspace from './Workspace';

function Inner({ initialUser, clientId, devLogin }) {
  const toast = useToast();
  const [user, setUser] = useState(initialUser);
  const [loader, setLoader] = useState(Boolean(initialUser) ? 'show' : 'none'); // none | show | gone
  const [ready, setReady] = useState(false);

  useEffect(() => { if (initialUser) setReady(true); }, [initialUser]);

  const onSignedIn = useCallback((u) => {
    setUser(u);
    setReady(false);
    setLoader('show');
    requestAnimationFrame(() => setReady(true));
  }, []);

  const signOut = useCallback(async () => {
    try { await fetch('/api/auth/session', { method: 'DELETE', headers: { 'x-vda': '1' } }); } catch { /* cookie expires anyway */ }
    window.google?.accounts?.id?.disableAutoSelect?.();
    setUser(null);
    setLoader('none');
    toast.info('Signed out');
  }, [toast]);

  const sessionEnded = useCallback(() => {
    setUser(null);
    setLoader('none');
    toast.error('Your session ended', 'Sign in again to keep working.');
  }, [toast]);

  return (
    <>
      {user ? <Workspace user={user} onSignOut={signOut} onSessionEnded={sessionEnded} /> : <Login clientId={clientId} devLogin={devLogin} onSignedIn={onSignedIn} />}
      {loader === 'show' && <Loader done={ready} label={user ? `Welcome, ${String(user.name || '').split(' ')[0] || 'back'}` : undefined} onGone={() => setLoader('gone')} />}
    </>
  );
}

export default function Shell(props) {
  return (
    <ToastProvider>
      <Inner {...props} />
    </ToastProvider>
  );
}
