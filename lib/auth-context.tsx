import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { apiRequest, clearAuthToken, getAuthToken, setAuthToken } from "./api";
import {
  decryptPrivateKeyFromBackup,
  encryptPrivateKeyForBackup,
  getOrCreateKeyPair,
  saveKeyPair,
  type LocalKeyPair,
} from "./crypto/e2ee";
import { loadNetworkConfig, saveServerUrl } from "./server-config";
import { connectSocket, disconnectSocket } from "./socket";

export type AuthUser = {
  id: number;
  username: string;
  displayName: string;
  publicKey: string;
  avatarColor: string;
  encryptedKeyBackup?: string | null;
};

type AuthContextValue = {
  user: AuthUser | null;
  keyPair: LocalKeyPair | null;
  loading: boolean;
  login: (params: { serverUrl: string; username: string; password: string }) => Promise<void>;
  register: (params: {
    serverUrl: string;
    username: string;
    password: string;
    displayName?: string;
  }) => Promise<{ recoveryCode: string }>;
  resetPassword: (params: {
    serverUrl: string;
    username: string;
    recoveryCode: string;
    newPassword: string;
  }) => Promise<{ newRecoveryCode: string }>;
  restoreKeysWithRecovery: (recoveryCode: string) => Promise<boolean>;
  updateDisplayName: (displayName: string) => Promise<void>;
  logout: () => Promise<void>;
};

const USER_CACHE_KEY = "wasel:user-profile";
const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [keyPair, setKeyPair] = useState<LocalKeyPair | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    async function bootstrap() {
      try {
        await loadNetworkConfig();
        const token = await getAuthToken();
        if (!token) return;

        const cached = await AsyncStorage.getItem(USER_CACHE_KEY);
        if (cached && mounted) {
          const parsedUser = JSON.parse(cached) as AuthUser;
          setUser(parsedUser);
          const kp = await getOrCreateKeyPair(parsedUser.username);
          if (mounted) setKeyPair(kp);
        }

        const res = await apiRequest<{ user: AuthUser }>("/api/auth/me");
        if (!mounted) return;
        setUser(res.user);
        await AsyncStorage.setItem(USER_CACHE_KEY, JSON.stringify(res.user));
        const kp = await getOrCreateKeyPair(res.user.username);
        if (mounted) setKeyPair(kp);
        connectSocket(token);
      } catch {
        // الإبقاء على عدم تسجيل الدخول إذا انتهت الجلسة
      } finally {
        if (mounted) setLoading(false);
      }
    }
    void bootstrap();
    return () => {
      mounted = false;
      disconnectSocket();
    };
  }, []);

  const persistSession = async (token: string, nextUser: AuthUser, kp: LocalKeyPair) => {
    await setAuthToken(token);
    await AsyncStorage.setItem(USER_CACHE_KEY, JSON.stringify(nextUser));
    setUser(nextUser);
    setKeyPair(kp);
    connectSocket(token);
  };

  const login = useCallback(
    async ({ serverUrl, username, password }: { serverUrl: string; username: string; password: string }) => {
      await saveServerUrl(serverUrl);
      const cleanUser = username.trim().toLowerCase();
      const kp = await getOrCreateKeyPair(cleanUser);

      const res = await apiRequest<{ token: string; user: AuthUser }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username: cleanUser, password, publicKey: kp.publicKey }),
      });

      await persistSession(res.token, res.user, kp);
    },
    [],
  );

  const register = useCallback(
    async ({
      serverUrl,
      username,
      password,
      displayName,
    }: {
      serverUrl: string;
      username: string;
      password: string;
      displayName?: string;
    }) => {
      await saveServerUrl(serverUrl);
      const cleanUser = username.trim().toLowerCase();
      const kp = await getOrCreateKeyPair(cleanUser);

      const res = await apiRequest<{
        token: string;
        user: AuthUser;
        recoveryCode: string;
      }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          username: cleanUser,
          password,
          displayName: displayName?.trim() || undefined,
          publicKey: kp.publicKey,
        }),
      });

      await persistSession(res.token, res.user, kp);

      const backup = encryptPrivateKeyForBackup(kp, res.recoveryCode);
      await apiRequest("/api/auth/backup-key", {
        method: "POST",
        body: JSON.stringify({ encryptedKeyBackup: backup, publicKey: kp.publicKey }),
      }).catch(() => undefined);

      return { recoveryCode: res.recoveryCode };
    },
    [],
  );

  const resetPassword = useCallback(
    async ({
      serverUrl,
      username,
      recoveryCode,
      newPassword,
    }: {
      serverUrl: string;
      username: string;
      recoveryCode: string;
      newPassword: string;
    }) => {
      await saveServerUrl(serverUrl);
      const cleanUser = username.trim().toLowerCase();
      const currentKp = await getOrCreateKeyPair(cleanUser);

      const res = await apiRequest<{
        token: string;
        user: AuthUser;
        newRecoveryCode: string;
      }>("/api/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({
          username: cleanUser,
          recoveryCode,
          newPassword,
          publicKey: currentKp.publicKey,
        }),
      });

      let activeKp = currentKp;
      if (res.user.encryptedKeyBackup) {
        const restored = decryptPrivateKeyFromBackup(res.user.encryptedKeyBackup, recoveryCode);
        if (restored) {
          activeKp = restored;
          await saveKeyPair(cleanUser, restored);
        }
      }

      await persistSession(res.token, res.user, activeKp);

      const newBackup = encryptPrivateKeyForBackup(activeKp, res.newRecoveryCode);
      await apiRequest("/api/auth/backup-key", {
        method: "POST",
        body: JSON.stringify({ encryptedKeyBackup: newBackup, publicKey: activeKp.publicKey }),
      }).catch(() => undefined);

      return { newRecoveryCode: res.newRecoveryCode };
    },
    [],
  );

  const restoreKeysWithRecovery = useCallback(
    async (recoveryCode: string) => {
      if (!user?.encryptedKeyBackup) return false;
      const restored = decryptPrivateKeyFromBackup(user.encryptedKeyBackup, recoveryCode);
      if (!restored) return false;
      await saveKeyPair(user.username, restored);
      setKeyPair(restored);
      return true;
    },
    [user],
  );

  const updateDisplayName = useCallback(async (displayName: string) => {
    const res = await apiRequest<{ user: AuthUser }>("/api/auth/profile", {
      method: "PATCH",
      body: JSON.stringify({ displayName }),
    });
    setUser(res.user);
    await AsyncStorage.setItem(USER_CACHE_KEY, JSON.stringify(res.user));
  }, []);

  const logout = useCallback(async () => {
    disconnectSocket();
    await clearAuthToken();
    await AsyncStorage.removeItem(USER_CACHE_KEY);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        keyPair,
        loading,
        login,
        register,
        resetPassword,
        restoreKeysWithRecovery,
        updateDisplayName,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
