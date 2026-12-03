import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";

export type ProxyType = "https_relay" | "http" | "socks5";

export type ProxyConfig = {
  enabled: boolean;
  type: ProxyType;
  relayUrl: string;
  host: string;
  port: string;
  username: string;
  password: string;
};

const SERVER_URL_KEY = "wasel:server-url";
const PROXY_CONFIG_KEY = "wasel:proxy-config";

const DEFAULT_SERVER =
  (Constants.expoConfig?.extra?.defaultServerUrl as string | undefined) ||
  "https://waselchat-server.onrender.com";

export const DEFAULT_PROXY_CONFIG: ProxyConfig = {
  enabled: false,
  type: "https_relay",
  relayUrl: "",
  host: "",
  port: "1080",
  username: "",
  password: "",
};

let cachedServerUrl: string = DEFAULT_SERVER;
let cachedProxy: ProxyConfig = DEFAULT_PROXY_CONFIG;

export function normalizeUrl(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

export async function loadNetworkConfig(): Promise<{
  serverUrl: string;
  proxy: ProxyConfig;
}> {
  const [[, rawServer], [, rawProxy]] = await AsyncStorage.multiGet([
    SERVER_URL_KEY,
    PROXY_CONFIG_KEY,
  ]);
  if (rawServer) cachedServerUrl = normalizeUrl(rawServer);
  if (rawProxy) {
    try {
      cachedProxy = { ...DEFAULT_PROXY_CONFIG, ...JSON.parse(rawProxy) };
    } catch {
      cachedProxy = DEFAULT_PROXY_CONFIG;
    }
  }
  return { serverUrl: cachedServerUrl, proxy: cachedProxy };
}

export async function saveServerUrl(url: string): Promise<string> {
  const normalized = normalizeUrl(url);
  cachedServerUrl = normalized;
  await AsyncStorage.setItem(SERVER_URL_KEY, normalized);
  return normalized;
}

export async function saveProxyConfig(config: ProxyConfig): Promise<ProxyConfig> {
  const clean: ProxyConfig = {
    ...config,
    relayUrl: config.relayUrl ? normalizeUrl(config.relayUrl) : "",
    host: config.host.trim(),
    port: config.port.trim(),
  };
  cachedProxy = clean;
  await AsyncStorage.setItem(PROXY_CONFIG_KEY, JSON.stringify(clean));
  return clean;
}

export function getStoredServerUrl(): string {
  return cachedServerUrl;
}

export function getStoredProxyConfig(): ProxyConfig {
  return cachedProxy;
}

export function getEffectiveConnection(): {
  baseUrl: string;
  extraHeaders: Record<string, string>;
} {
  if (cachedProxy.enabled && cachedProxy.type === "https_relay" && cachedProxy.relayUrl) {
    return {
      baseUrl: cachedProxy.relayUrl,
      extraHeaders: {
        "X-Wasel-Proxy": "https-relay",
        ...(cachedServerUrl ? { "X-Wasel-Target": cachedServerUrl } : {}),
      },
    };
  }
  return {
    baseUrl: cachedServerUrl,
    extraHeaders: {},
  };
}

export async function testServerConnection(
  customBaseUrl?: string,
  customHeaders?: Record<string, string>,
): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const { baseUrl, extraHeaders } = customBaseUrl
    ? { baseUrl: normalizeUrl(customBaseUrl), extraHeaders: customHeaders ?? {} }
    : getEffectiveConnection();

  if (!baseUrl) return { ok: false, latencyMs: 0, error: "عنوان الخادم فارغ" };

  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(`${baseUrl}/api/ping`, {
      method: "GET",
      headers: extraHeaders,
      signal: controller.signal,
    });
    const latencyMs = Date.now() - started;
    if (!res.ok) return { ok: false, latencyMs, error: `HTTP ${res.status}` };
    return { ok: true, latencyMs };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : "تعذر الاتصال",
    };
  } finally {
    clearTimeout(timer);
  }
}
