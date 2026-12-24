import * as SecureStore from "expo-secure-store";
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Platform, useColorScheme } from "react-native";

export type ThemeMode = "light" | "dark" | "system";
export type SupportedCurrency = "MYR" | "SGD" | "USD";

export interface ThemeColors {
  bg: string;
  card: string;
  cardAlt: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  border: string;
  inputBg: string;
  primary: string;
  primarySoft: string;
  primaryBorder: string;
  primaryText: string;
  danger: string;
  dangerSoft: string;
  dangerBorder: string;
  success: string;
  successSoft: string;
  successBorder: string;
  successText: string;
  warningBg: string;
  warningText: string;
  infoBg: string;
  infoText: string;
  headerBg: string;
  tabBarBg: string;
  statusBarStyle: "dark" | "light";
  overlay: string;
}

const LIGHT_COLORS: ThemeColors = {
  bg: "#F8FAFC",
  card: "#FFFFFF",
  cardAlt: "#F1F5F9",
  text: "#0F172A",
  textMuted: "#64748B",
  textSubtle: "#94A3B8",
  border: "#E2E8F0",
  inputBg: "#F8FAFC",
  primary: "#0F766E",
  primarySoft: "#F0FDFA",
  primaryBorder: "#99F6E4",
  primaryText: "#0F766E",
  danger: "#B91C1C",
  dangerSoft: "#FEF2F2",
  dangerBorder: "#FECACA",
  success: "#059669",
  successSoft: "#ECFDF5",
  successBorder: "#A7F3D0",
  successText: "#064E3B",
  warningBg: "#FEF3C7",
  warningText: "#B45309",
  infoBg: "#DBEAFE",
  infoText: "#1D4ED8",
  headerBg: "#FFFFFF",
  tabBarBg: "#FFFFFF",
  statusBarStyle: "dark",
  overlay: "rgba(15, 23, 42, 0.5)",
};

const DARK_COLORS: ThemeColors = {
  bg: "#0B1120",
  card: "#1E293B",
  cardAlt: "#0F172A",
  text: "#F8FAFC",
  textMuted: "#94A3B8",
  textSubtle: "#64748B",
  border: "#334155",
  inputBg: "#0F172A",
  primary: "#14B8A6",
  primarySoft: "#134E4A",
  primaryBorder: "#0F766E",
  primaryText: "#5EEAD4",
  danger: "#F87171",
  dangerSoft: "#450A0A",
  dangerBorder: "#7F1D1D",
  success: "#34D399",
  successSoft: "#064E3B",
  successBorder: "#065F46",
  successText: "#D1FAE5",
  warningBg: "#451A03",
  warningText: "#FCD34D",
  infoBg: "#172554",
  infoText: "#93C5FD",
  headerBg: "#0F172A",
  tabBarBg: "#0F172A",
  statusBarStyle: "light",
  overlay: "rgba(2, 6, 23, 0.72)",
};

const THEME_STORAGE_KEY = "slipt.pref.theme";
const CURRENCY_STORAGE_KEY = "slipt.pref.currency";
const webPrefFallback = new Map<string, string>();

async function readPref(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    return webPrefFallback.get(key) ?? null;
  }
  return SecureStore.getItemAsync(key);
}

async function writePref(key: string, value: string): Promise<void> {
  if (Platform.OS === "web") {
    webPrefFallback.set(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

interface ThemeContextValue {
  colors: ThemeColors;
  isDark: boolean;
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  defaultCurrency: SupportedCurrency;
  setDefaultCurrency: (currency: SupportedCurrency) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [themeMode, setThemeModeState] = useState<ThemeMode>("light");
  const [defaultCurrency, setDefaultCurrencyState] =
    useState<SupportedCurrency>("MYR");

  useEffect(() => {
    let active = true;
    async function loadPrefs() {
      try {
        const [savedTheme, savedCurrency] = await Promise.all([
          readPref(THEME_STORAGE_KEY),
          readPref(CURRENCY_STORAGE_KEY),
        ]);
        if (!active) {
          return;
        }
        if (
          savedTheme === "light" ||
          savedTheme === "dark" ||
          savedTheme === "system"
        ) {
          setThemeModeState(savedTheme);
        }
        if (
          savedCurrency === "MYR" ||
          savedCurrency === "SGD" ||
          savedCurrency === "USD"
        ) {
          setDefaultCurrencyState(savedCurrency);
        }
      } catch {
        // Keep defaults if secure storage cannot be read.
      }
    }
    void loadPrefs();
    return () => {
      active = false;
    };
  }, []);

  const setThemeMode = useCallback(async (mode: ThemeMode) => {
    setThemeModeState(mode);
    try {
      await writePref(THEME_STORAGE_KEY, mode);
    } catch {
      // Ignore persistence errors.
    }
  }, []);

  const setDefaultCurrency = useCallback(
    async (currency: SupportedCurrency) => {
      setDefaultCurrencyState(currency);
      try {
        await writePref(CURRENCY_STORAGE_KEY, currency);
      } catch {
        // Ignore persistence errors.
      }
    },
    []
  );

  const isDark =
    themeMode === "dark" ||
    (themeMode === "system" && systemScheme === "dark");

  const value = useMemo<ThemeContextValue>(
    () => ({
      colors: isDark ? DARK_COLORS : LIGHT_COLORS,
      isDark,
      themeMode,
      setThemeMode,
      defaultCurrency,
      setDefaultCurrency,
    }),
    [
      isDark,
      themeMode,
      setThemeMode,
      defaultCurrency,
      setDefaultCurrency,
    ]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useAppTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useAppTheme must be used inside a ThemeProvider");
  }
  return ctx;
}
