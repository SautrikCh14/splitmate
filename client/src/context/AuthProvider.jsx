import { startTransition, useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthContext } from './authContext';
import * as authService from '../services/authService';
import { AUTH_EXPIRED_EVENT } from '../services/api';

export default function AuthProvider({ children }) {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    authService
      .getCurrentUser()
      .then((currentUser) => {
        if (!cancelled) setUser(currentUser);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handleExpired = () => setUser(null);
    window.addEventListener(AUTH_EXPIRED_EVENT, handleExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleExpired);
  }, []);

  const login = useCallback(async (values) => {
    const loggedInUser = await authService.login(values);
    setUser(loggedInUser);
    return loggedInUser;
  }, []);

  const register = useCallback(async (values) => {
    const newUser = await authService.register(values);
    setUser(newUser);
    return newUser;
  }, []);

  const logout = useCallback(async () => {
    await authService.logout();
    startTransition(() => {
      navigate('/', { replace: true });
      setUser(null);
    });
  }, [navigate]);

  const updateUser = useCallback((changes) => {
    setUser((current) => (current ? { ...current, ...changes } : current));
  }, []);

  const signOutLocally = useCallback(() => {
    startTransition(() => {
      navigate('/', { replace: true });
      setUser(null);
    });
  }, [navigate]);

  const value = useMemo(
    () => ({ user, loading, login, register, logout, updateUser, signOutLocally }),
    [user, loading, login, register, logout, updateUser, signOutLocally]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}