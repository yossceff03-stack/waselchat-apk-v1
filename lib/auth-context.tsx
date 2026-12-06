import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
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
import { clearAllOfflineData } from "./storage/local-db";

export type AuthUser = {
  id: number;
  username: string;
  displayName: string;
  bio?: string;
  publicKey: string;
  avatarColor: string;
  privacyLastSeen?: boolean;
  privacyReadReceipts?: boolean;
  encryptedKeyBackup?: string | null;
};

type AuthContextValue = {
  user: AuthUser | null;
  keyPair: LocalKeyPair | null;
  loading: boolean;
  pendingRecoveryCode: string | null;
  clearPendingRecoveryCode: () => void;
  login: (params: { serverUrl: string; username: string; password: string }) => Promise<void>;
  register: (params: { serverUrl: string; username: string; password: string; displayName?: string }) => Promise<void>;
  resetPassword: (params: { serverUrl: string; username: string; recoveryCode: string; newPassword: string }) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  updateProfile: (fields: { displayName?: string; bio?: string; privacyLastSeen?: boolean; privacyReadReceipts?: boolean }) => Promise<void>;
  deleteAccount: () => Promise<void>;
  logout: () => Promise<void>;
};

const USER_CACHE_KEY = "wasel:user-profile";
const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [keyPair, setKeyPair] = useState<LocalKeyPair | null>(null);
  const [loading, setLoading] = useState(true);
  const [pendingRecoveryCode, setPendingRecoveryCode] = useState<string | null>(null);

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
          setKeyPair(await getOrCreateKeyPair(parsedUser.username));
        }
        const res = await apiRequest<{ user: AuthUser }>("/api/auth/me");
        if (!mounted) return;
        setUser(res.user);
        await AsyncStorage.setItem(USER_CACHE_KEY, JSON.stringify(res.user));
        setKeyPair(await getOrCreateKeyPair(res.user.username));
        connectSocket(token);
      } catch { /* keep offline cache */ }
      finally { if (mounted) setLoading(false); }
    }
    void bootstrap();
    return () => { mounted = false; disconnectSocket(); };
  }, []);

  const persistSession = async (token: string, nextUser: AuthUser, kp: LocalKeyPair) => {
    const prevRaw = await AsyncStorage.getItem(USER_CACHE_KEY);
    if (prevRaw) {
      try {
        const prev = JSON.parse(prevRaw) as AuthUser;
        if (prev.id !== nextUser.id) await clearAllOfflineData();
      } catch { await clearAllOfflineData(); }
    }
    await setAuthToken(token);
    await AsyncStorage.setItem(USER_CACHE_KEY, JSON.stringify(nextUser));
    setUser(nextUser);
    setKeyPair(kp);
    connectSocket(token);
  };

  const login = useCallback(async ({ serverUrl, username, password }: { serverUrl: string; username: string; password: string }) => {
    await saveServerUrl(serverUrl);
    const cleanUser = username.trim().toLowerCase();
    const kp = await getOrCreateKeyPair(cleanUser);
    const res = await apiRequest<{ token: string; user: AuthUser }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: cleanUser, password, publicKey: kp.publicKey }),
    });
    await persistSession(res.token, res.user, kp);
  }, []);

  const register = useCallback(async ({ serverUrl, username, password, displayName }: { serverUrl: string; username: string; password: string; displayName?: string }) => {
    await saveServerUrl(serverUrl);
    const cleanUser = username.trim().toLowerCase();
    const kp = await getOrCreateKeyPair(cleanUser);
    const res = await apiRequest<{ token: string; user: AuthUser; recoveryCode: string }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ username: cleanUser, password, displayName: displayName?.trim() || undefined, publicKey: kp.publicKey }),
    });
    setPendingRecoveryCode(res.recoveryCode);
    await persistSession(res.token, res.user, kp);
    const backup = encryptPrivateKeyForBackup(kp, res.recoveryCode);
    await apiRequest("/api/auth/backup-key", {
      method: "POST",
      body: JSON.stringify({ encryptedKeyBackup: backup, publicKey: kp.publicKey }),
    }).catch(() => undefined);
  }, []);

  const resetPassword = useCallback(async ({ serverUrl, username, recoveryCode, newPassword }: { serverUrl: string; username: string; recoveryCode: string; newPassword: string }) => {
    await saveServerUrl(serverUrl);
    const cleanUser = username.trim().toLowerCase();
    let kp = await getOrCreateKeyPair(cleanUser);
    const res = await apiRequest<{ token: string; user: AuthUser; newRecoveryCode: string }>("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ username: cleanUser, recoveryCode, newPassword, publicKey: kp.publicKey }),
    });
    if (res.user.encryptedKeyBackup) {
      const restored = decryptPrivateKeyFromBackup(res.user.encryptedKeyBackup, recoveryCode);
      if (restored) { kp = restored; await saveKeyPair(cleanUser, restored); }
    }
    setPendingRecoveryCode(res.newRecoveryCode);
    await persistSession(res.token, res.user, kp);
    const newBackup = encryptPrivateKeyForBackup(kp, res.newRecoveryCode);
    await apiRequest("/api/auth/backup-key", {
      method: "POST",
      body: JSON.stringify({ encryptedKeyBackup: newBackup, publicKey: kp.publicKey }),
    }).catch(() => undefined);
  }, []);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    const res = await apiRequest<{ newRecoveryCode: string }>("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    setPendingRecoveryCode(res.newRecoveryCode);
    if (keyPair) {
      const newBackup = encryptPrivateKeyForBackup(keyPair, res.newRecoveryCode);
      await apiRequest("/api/auth/backup-key", {
        method: "POST",
        body: JSON.stringify({ encryptedKeyBackup: newBackup, publicKey: keyPair.publicKey }),
      }).catch(() => undefined);
    }
  }, [keyPair]);

  const updateProfile = useCallback(async (fields: { displayName?: string; bio?: string; privacyLastSeen?: boolean; privacyReadReceipts?: boolean }) => {
    const res = await apiRequest<{ user: AuthUser }>("/api/auth/profile", {
      method: "PATCH",
      body: JSON.stringify(fields),
    });
    setUser(res.user);
    await AsyncStorage.setItem(USER_CACHE_KEY, JSON.stringify(res.user));
  }, []);

  const logout = useCallback(async () => {
    disconnectSocket();
    await clearAuthToken();
    await clearAllOfflineData();
    await AsyncStorage.removeItem(USER_CACHE_KEY);
    setPendingRecoveryCode(null);
    setUser(null);
  }, []);

  const deleteAccount = useCallback(async () => {
    await apiRequest("/api/auth/account", { method: "DELETE" });
    await logout();
  }, [logout]);

  return (
    <AuthContext.Provider
      value={{
        user,
        keyPair,
        loading,
        pendingRecoveryCode,
        clearPendingRecoveryCode: () => setPendingRecoveryCode(null),
        login,
        register,
        resetPassword,
        changePassword,
        updateProfile,
        deleteAccount,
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
