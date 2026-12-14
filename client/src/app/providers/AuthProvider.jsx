import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { SESSION_KEY } from '../../services/defaultPortfolioState';
import {
  apiRequest,
  setCsrfToken,
  refreshSessionFromServer,
  requestPasswordResetOtp,
  verifyPasswordResetOtp
} from '../../services/api';
import { usePortfolio } from './ThemeProvider';
import { runOnIdle, cancelIdle } from '../../utils/idle';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const { updateAppState, showToast } = usePortfolio();
  const [emailRecoveryEnabled, setEmailRecoveryEnabled] = useState(true);

  const [session, setSession] = useState(() => {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed.exp && Date.now() > parsed.exp) {
        sessionStorage.removeItem(SESSION_KEY);
        return null;
      }
      if (parsed.csrfToken) setCsrfToken(parsed.csrfToken);
      return parsed;
    } catch (_err) {
      return null;
    }
  });

  // Synchronize live CSRF token & cookie session on mount, tab changes, and focus
  useEffect(() => {
    let active = true;
    let idleHandle = null;
    const path = typeof window !== 'undefined' ? window.location.pathname : '';
    const isAuthRoute = path.startsWith('/admin') || path.startsWith('/login');

    const syncAuthSession = async () => {
      if (isAuthRoute) {
        try {
          const sessionProbe = await apiRequest('/api/auth/session').catch(() => null);
          if (active && typeof sessionProbe?.emailRecoveryEnabled === 'boolean') {
            setEmailRecoveryEnabled(sessionProbe.emailRecoveryEnabled);
          }
        } catch (_e) {}
      }
      const csrf = await refreshSessionFromServer();
      if (!active) return;
      if (csrf) {
        try {
          const raw = sessionStorage.getItem(SESSION_KEY);
          if (raw) setSession(JSON.parse(raw));
        } catch (_e) {}
      }
    };

    if (isAuthRoute || session?.csrfToken) {
      syncAuthSession();
    } else {
      idleHandle = runOnIdle(syncAuthSession, { timeout: 2500 });
    }

    const handleUpdated = (e) => {
      if (e.detail?.session) {
        setSession(e.detail.session);
      }
    };

    const handleExpired = () => {
      setSession(null);
      setCsrfToken(null);
      try {
        sessionStorage.removeItem(SESSION_KEY);
      } catch (_e) {}
    };

    let bc = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel('argon_portfolio_channel');
        bc.onmessage = (event) => {
          if (event.data?.type === 'AUTH_SESSION_UPDATED') {
            refreshSessionFromServer();
          }
        };
      } catch (_e) {}
    }

    window.addEventListener('argon-auth-updated', handleUpdated);
    window.addEventListener('argon-auth-expired', handleExpired);
    return () => {
      active = false;
      cancelIdle(idleHandle);
      if (bc) bc.close();
      window.removeEventListener('argon-auth-updated', handleUpdated);
      window.removeEventListener('argon-auth-expired', handleExpired);
    };
  }, []);

  const loginAdmin = useCallback(async (usernameInput, passwordInput) => {
    let response;
    try {
      response = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { username: usernameInput, password: passwordInput }
      });
    } catch (err) {
      return { ok: false, lockoutError: err.status === 429 ? err.message : '', passError: err.status === 401 ? err.message : '' };
    }
    const csrfToken = response.csrfToken;
    const nextSession = {
      username: response.user?.username || usernameInput,
      role: response.user?.role || 'admin',
      csrfToken,
      token: response.token || csrfToken,
      exp: Date.now() + 12 * 3600 * 1000
    };
    setCsrfToken(csrfToken);
    setSession(nextSession);
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
    } catch (_e) {
      // Ignore storage error
    }
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel('argon_portfolio_channel');
        bc.postMessage({ type: 'AUTH_SESSION_UPDATED', timestamp: Date.now() });
        bc.close();
      }
    } catch (_e) {}
    try {
      const adminRes = await apiRequest('/api/admin/bootstrap');
      if (adminRes && adminRes.profile) {
        updateAppState(() => ({
          profile: adminRes.profile,
          projects: adminRes.projects || [],
          skills: adminRes.skills || [],
          certificates: adminRes.certificates || [],
          resumes: adminRes.resumes || [],
          messages: adminRes.messages || [],
          settings: adminRes.settings || {},
          uiLabels: adminRes.uiLabels || {}
        }));
      }
    } catch (_err) {
      // Fallback: let Admin mount refresh
    }
    showToast('Welcome back, Ayush! Signed in to Admin CMS.');
    return { ok: true };
  }, [showToast, updateAppState]);

  const logoutAdmin = useCallback(async () => {
    try { await apiRequest('/api/auth/logout', { method: 'POST' }); } catch (_err) {}
    setSession(null);
    setCsrfToken(null);
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch (_e) {
      // Ignore storage error
    }
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel('argon_portfolio_channel');
        bc.postMessage({ type: 'AUTH_SESSION_UPDATED', timestamp: Date.now() });
        bc.close();
      }
    } catch (_e) {}
    showToast('Signed out of Admin CMS.');
  }, [showToast]);

  const resetAdminPassword = useCallback(async (newPassword, currentPassword = '') => {
    try {
      await apiRequest('/api/auth/password', { method: 'POST', body: { currentPassword, newPassword } });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }, []);

  const requestAdminPasswordOtp = useCallback(async (usernameOrEmail) => {
    try {
      const res = await requestPasswordResetOtp(usernameOrEmail);
      return {
        ok: true,
        message: res?.message || 'Verification OTP sent to the registered administrator email.',
        cooldownSeconds: res?.cooldownSeconds || 60
      };
    } catch (err) {
      return {
        ok: false,
        status: err.status,
        error: err.message || 'Unable to send OTP verification email.'
      };
    }
  }, []);

  const verifyAdminPasswordOtp = useCallback(async ({ usernameOrEmail, otp, newPassword }) => {
    try {
      const res = await verifyPasswordResetOtp({ usernameOrEmail, otp, newPassword });
      return { ok: true, message: res?.message || 'Password reset successfully!' };
    } catch (err) {
      return {
        ok: false,
        status: err.status,
        error: err.message || 'Failed to verify OTP and reset password.'
      };
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        emailRecoveryEnabled,
        loginAdmin,
        logoutAdmin,
        resetAdminPassword,
        requestAdminPasswordOtp,
        verifyAdminPasswordOtp
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
