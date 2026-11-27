import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

const STORAGE_KEY = "thebell.apiBase";

function envDefault(): string {
  return (import.meta.env.VITE_API_BASE_URL || "").trim().replace(/\/$/, "");
}

export function normalizeApiBase(value: string): string {
  const trimmed = value.trim().replace(/\/$/, "");
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const protocol = window.location.protocol === "https:" ? "https://" : "http://";
  return `${protocol}${trimmed}`;
}

interface SettingsValue {
  apiBase: string;
  envDefault: string;
  saveApiBase: (value: string) => void;
  pageIsHttps: boolean;
  mixedContent: boolean;
}

const SettingsContext = createContext<SettingsValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const bakedDefault = envDefault();
  const [apiBase, setApiBase] = useState(() => localStorage.getItem(STORAGE_KEY) ?? bakedDefault);
  const pageIsHttps = window.location.protocol === "https:";

  const value = useMemo<SettingsValue>(() => {
    return {
      apiBase,
      envDefault: bakedDefault,
      pageIsHttps,
      mixedContent: pageIsHttps && apiBase.startsWith("http://"),
      saveApiBase: (next: string) => {
        const normalized = normalizeApiBase(next);
        setApiBase(normalized);
        if (normalized) localStorage.setItem(STORAGE_KEY, normalized);
        else localStorage.removeItem(STORAGE_KEY);
      },
    };
  }, [apiBase, bakedDefault, pageIsHttps]);

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsValue {
  const value = useContext(SettingsContext);
  if (!value) throw new Error("SettingsProvider is missing");
  return value;
}
