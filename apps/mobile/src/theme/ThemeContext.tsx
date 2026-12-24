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
  onPrimary: string;
  primarySoft: string;
  primaryBorder: string;
  primaryText: string;
  heroBg: string;
  heroBorder: string;
  heroTag: string;
  heroText: string;
  heroMuted: string;
  heroDivider: string;
  heroBtnBg: string;
  heroBtnText: string;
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
  bg: "#F6F9F8",
  card: "#FFFFFF",
  cardAlt: "#EDF3F1",
  text: "#0F1F1C",
  textMuted: "#566B66",
  textSubtle: "#8BA09B",
  border: "#DCE6E3",
  inputBg: "#F6F9F8",
  primary: "#0F766E",
  onPrimary: "#FFFFFF",
  primarySoft: "#E6F6F4",
  primaryBorder: "#99E6DC",
  primaryText: "#0F766E",
  heroBg: "#0F766E",
  heroBorder: "#0D655E",
  heroTag: "#99F6E4",
  heroText: "#FFFFFF",
  heroMuted: "#CCFBF1",
  heroDivider: "rgba(255, 255, 255, 0.2)",
  heroBtnBg: "#FFFFFF",
  heroBtnText: "#0F766E",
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
  overlay: "rgba(10, 22, 19, 0.5)",
};

const DARK_COLORS: ThemeColors = {
  bg: "#0A1210",
  card: "#121E1B",
  cardAlt: "#192925",
  text: "#ECF5F2",
  textMuted: "#93ADA6",
  textSubtle: "#5F7872",
  border: "#233832",
  inputBg: "#0D1614",
  primary: "#0E8A7D",
  onPrimary: "#FFFFFF",
  primarySoft: "#142E29",
  primaryBorder: "#1F4D44",
  primaryText: "#34D399",
  heroBg: "#113832",
  heroBorder: "#1E594F",
  heroTag: "#5EEAD4",
  heroText: "#F0FDFA",
  heroMuted: "#A7F3D0",
  heroDivider: "rgba(167, 243, 208, 0.16)",
  heroBtnBg: "#2DD4BF",
  heroBtnText: "#06241F",
  danger: "#F87171",
  dangerSoft: "#2C1215",
  dangerBorder: "#5C2126",
  success: "#34D399",
  successSoft: "#0F2E24",
  successBorder: "#1B4D3E",
  successText: "#A7F3D0",
  warningBg: "#2E220D",
  warningText: "#FBBF24",
  infoBg: "#102A2E",
  infoText: "#5EEAD4",
  headerBg: "#0D1715",
  tabBarBg: "#0D1715",
  statusBarStyle: "light",
  overlay: "rgba(3, 10, 8, 0.76)",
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
    [isDark, themeMode, setThemeMode, defaultCurrency, setDefaultCurrency]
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
