import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';

/**
 * AuthGuard component wraps routes that require authentication.
 * Auth tokens live in HTTP-only cookies; localStorage only holds a
 * non-secret session flag + cached user profile for routing/UI.
 */
export const AuthGuard = ({ requireAuth = true, allowedRoles = [] }) => {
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

  const isAuthenticated = Boolean(sessionActive || user);

  // If route requires auth and user is definitely not logged in
  if (requireAuth && !isAuthenticated) {
    return <Navigate to="/login" replace />;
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
