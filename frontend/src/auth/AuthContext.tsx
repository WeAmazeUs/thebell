import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError, createApi, type ApiClient } from "../api/client";
import { useSettings } from "../settings/SettingsContext";
import type { User } from "../types";

const TOKEN_KEY = "thebell.token";

interface AuthValue {
  token: string | null;
  user: User | null;
  ready: boolean;
  api: ApiClient;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { apiBase } = useSettings();
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(() => !localStorage.getItem(TOKEN_KEY));
  const logoutRef = useRef<() => void>(() => {});

  const api = useMemo(
    () =>
      createApi({
        apiBase,
        getToken: () => localStorage.getItem(TOKEN_KEY),
        onUnauthorized: () => logoutRef.current(),
      }),
    [apiBase],
  );

  const logout = () => {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
    setReady(true);
  };
  logoutRef.current = logout;

  useEffect(() => {
    if (!token) {
      setUser(null);
      setReady(true);
      return;
    }
    let cancelled = false;
    api
      .me()
      .then((me) => {
        if (!cancelled) {
          setUser(me);
          setReady(true);
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 401) logoutRef.current();
        else setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [token, api]);

  async function persist(session: { token: string; user: User }) {
    localStorage.setItem(TOKEN_KEY, session.token);
    setToken(session.token);
    setUser(session.user);
    setReady(true);
  }

  const value: AuthValue = {
    token,
    user,
    ready,
    api,
    login: async (username, password) => persist(await api.login(username, password)),
    register: async (username, password) => persist(await api.register(username, password)),
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("AuthProvider is missing");
  return value;
}
