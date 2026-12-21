import React, { useEffect, useState } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { verifySession } from '../api/client';

/** Verified once per page load; in-app navigation never re-checks. */
let sessionVerified = false;

const readLocalSession = () => {
  const sessionActive = localStorage.getItem('sessionActive') === 'true';
  let user = null;
  let userRole = 'admin';
  try {
    const rawUser = localStorage.getItem('user');
    if (rawUser) {
      user = JSON.parse(rawUser);
      if (user?.role) userRole = user.role;
    }
  } catch {
    // ignore json parse error
  }
  return { isAuthenticated: Boolean(sessionActive || user), userRole };
};

const SessionCheckScreen = () => (
  <div
    role="status"
    aria-live="polite"
    style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'var(--bg-app, #f9fafb)',
    }}
  >
    <span
      aria-hidden="true"
      style={{
        width: 32,
        height: 32,
        borderRadius: '50%',
        border: '3px solid var(--border-color, #e5e7eb)',
        borderTopColor: 'var(--primary-color, #2563eb)',
        animation: 'auth-guard-spin 0.8s linear infinite',
      }}
    />
    <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
      Checking your session…
    </span>
    <style>{'@keyframes auth-guard-spin { to { transform: rotate(360deg); } }'}</style>
  </div>
);

/**
 * AuthGuard component wraps routes that require authentication.
 * Auth tokens live in HTTP-only cookies; localStorage only holds a
 * non-secret session flag + cached user profile for routing/UI.
 * Protected routes confirm the cookie once per page load before rendering the
 * app shell, so an expired session goes straight to /login without a flash.
 */
export const AuthGuard = ({ requireAuth = true, allowedRoles = [] }) => {
  const { isAuthenticated, userRole } = readLocalSession();
  const needsCheck = requireAuth && isAuthenticated && !sessionVerified;
  const [status, setStatus] = useState(needsCheck ? 'checking' : 'done');

  useEffect(() => {
    if (!needsCheck) return undefined;
    let cancelled = false;
    verifySession().then((result) => {
      if (cancelled) return;
      if (result !== 'invalid') sessionVerified = true;
      setStatus(result === 'invalid' ? 'invalid' : 'done');
    });
    return () => {
      cancelled = true;
    };
  }, [needsCheck]);

  if (requireAuth && (!isAuthenticated || status === 'invalid')) {
    return <Navigate to="/login" replace />;
  }

  if (requireAuth && status === 'checking') {
    return <SessionCheckScreen />;
  }

  // If route is public-only (e.g., login page) and user IS logged in
  if (!requireAuth && isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  // If roles are specified and user doesn't have the right role
  if (requireAuth && allowedRoles.length > 0 && !allowedRoles.includes(userRole)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return <Outlet />;
};
