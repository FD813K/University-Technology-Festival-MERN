import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import api from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    // A cached identity without a token must never open role-restricted UI.
    if (!localStorage.getItem('techfest_token')) {
      localStorage.removeItem('techfest_user');
      return null;
    }
    try {
      return JSON.parse(localStorage.getItem('techfest_user'));
    } catch {
      localStorage.removeItem('techfest_user');
      return null;
    }
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('techfest_token');
    if (!token) {
      localStorage.removeItem('techfest_user');
      setUser(null);
      setLoading(false);
      return;
    }
    api
      .get('/auth/me')
      .then((res) => {
        setUser(res.data.user);
        localStorage.setItem('techfest_user', JSON.stringify(res.data.user));
      })
      .catch(() => {
        localStorage.removeItem('techfest_token');
        localStorage.removeItem('techfest_user');
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const updateUser = useCallback((u) => {
    localStorage.setItem('techfest_user', JSON.stringify(u));
    setUser(u);
  }, []);

  const persist = (token, u) => {
    localStorage.setItem('techfest_token', token);
    localStorage.setItem('techfest_user', JSON.stringify(u));
    setUser(u);
  };

  const login = useCallback(async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    persist(res.data.token, res.data.user);
    return res.data.user;
  }, []);

  const register = useCallback(async (payload) => {
    const res = await api.post('/auth/register', payload);
    persist(res.data.token, res.data.user);
    return res.data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // even if the request fails, the local session ends
    }
    localStorage.removeItem('techfest_token');
    localStorage.removeItem('techfest_user');
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

/** Role-specific landing destination after sign-in. */
export function homeForRole(role) {
  switch (role) {
    case 'participant':
      return '/dashboard';
    case 'organizer':
      return '/organizer';
    case 'admin':
      return '/admin';
    default:
      // judges (and any future read-only role) have no privileged destination;
      // they land on Home where their identity is shown
      return '/';
  }
}
