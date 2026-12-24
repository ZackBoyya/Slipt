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
import { Platform } from "react-native";
import {
  ApiError,
  AuthUser,
  deleteAccount,
  fetchCurrentUser,
  loginAccount,
  registerAccount,
  setAccessToken,
  setOnUnauthorized,
  updateProfile,
} from "../api/client";

const TOKEN_STORAGE_KEY = "slipt.auth.token";
const USER_STORAGE_KEY = "slipt.auth.user";

const webFallbackStorage = new Map<string, string>();

async function readStoredItem(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    return webFallbackStorage.get(key) ?? null;
  }
  return SecureStore.getItemAsync(key);
}

async function writeStoredItem(key: string, value: string): Promise<void> {
  if (Platform.OS === "web") {
    webFallbackStorage.set(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function deleteStoredItem(key: string): Promise<void> {
  if (Platform.OS === "web") {
    webFallbackStorage.delete(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  updateDisplayName: (name: string) => Promise<void>;
  removeAccount: (password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const clearSession = useCallback(async () => {
    setAccessToken(null);
    setUser(null);
    try {
      await Promise.all([
        deleteStoredItem(TOKEN_STORAGE_KEY),
        deleteStoredItem(USER_STORAGE_KEY),
      ]);
    } catch {
      // Ignore secure store delete errors during sign-out cleanup.
    }
  }, []);

  const persistSession = useCallback(
    async (token: string, nextUser: AuthUser) => {
      setAccessToken(token);
      setUser(nextUser);
      await Promise.all([
        writeStoredItem(TOKEN_STORAGE_KEY, token),
        writeStoredItem(USER_STORAGE_KEY, JSON.stringify(nextUser)),
      ]);
    },
    []
  );

  useEffect(() => {
    setOnUnauthorized(() => {
      void clearSession();
    });
    return () => {
      setOnUnauthorized(null);
    };
  }, [clearSession]);

  useEffect(() => {
    let active = true;

    async function hydrateSession() {
      try {
        const [storedToken, storedUserJson] = await Promise.all([
          readStoredItem(TOKEN_STORAGE_KEY),
          readStoredItem(USER_STORAGE_KEY),
        ]);

        if (!storedToken) {
          return;
        }

        setAccessToken(storedToken);
        if (storedUserJson) {
          try {
            const parsedUser = JSON.parse(storedUserJson) as AuthUser;
            if (active && parsedUser?.id) {
              setUser(parsedUser);
            }
          } catch {
            // Will overwrite with fresh /auth/me response below.
          }
        }

        try {
          const freshUser = await fetchCurrentUser();
          if (active) {
            setUser(freshUser);
            await writeStoredItem(USER_STORAGE_KEY, JSON.stringify(freshUser));
          }
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) {
            if (active) {
              await clearSession();
            }
          }
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void hydrateSession();

    return () => {
      active = false;
    };
  }, [clearSession]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const response = await loginAccount({ email, password });
      await persistSession(response.token, response.user);
    },
    [persistSession]
  );

  const signUp = useCallback(
    async (name: string, email: string, password: string) => {
      const response = await registerAccount({ name, email, password });
      await persistSession(response.token, response.user);
    },
    [persistSession]
  );

  const updateDisplayName = useCallback(
    async (name: string) => {
      const response = await updateProfile({ name });
      await persistSession(response.token, response.user);
    },
    [persistSession]
  );

  const removeAccount = useCallback(
    async (password: string) => {
      await deleteAccount({ password });
      await clearSession();
    },
    [clearSession]
  );

  const signOut = useCallback(async () => {
    await clearSession();
  }, [clearSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      signIn,
      signUp,
      updateDisplayName,
      removeAccount,
      signOut,
    }),
    [user, isLoading, signIn, signUp, updateDisplayName, removeAccount, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }
  return ctx;
}
