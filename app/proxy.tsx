import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { waselColors } from "@/constants/wasel";
import {
  DEFAULT_PROXY_CONFIG,
  loadNetworkConfig,
  saveProxyConfig,
  saveServerUrl,
  testServerConnection,
  type ProxyConfig,
  type ProxyType,
} from "@/lib/server-config";

export default function ProxySettingsScreen() {
  const insets = useSafeAreaInsets();
  const [serverUrl, setServerUrl] = useState("");
  const [proxy, setProxy] = useState<ProxyConfig>(DEFAULT_PROXY_CONFIG);
  const [testing, setTesting] = useState(false);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [statusOk, setStatusOk] = useState<boolean | null>(null);

  useEffect(() => {
    void loadNetworkConfig().then((cfg) => {
      setServerUrl(cfg.serverUrl);
      setProxy(cfg.proxy);
    });
  }, []);

  const persistAndTest = async (shouldTest: boolean) => {
    const cleanServer = await saveServerUrl(serverUrl);
    const cleanProxy = await saveProxyConfig(proxy);
    setServerUrl(cleanServer);
    setProxy(cleanProxy);

    if (!shouldTest) {
      setStatusOk(true);
      setStatusText("تم حفظ إعدادات الخادم والوسيط.");
      return;
    }

    setTesting(true);
    setStatusText(null);
    const result = await testServerConnection();
    setTesting(false);
    setStatusOk(result.ok);
    setStatusText(result.ok ? `متصل بنجاح · زمن الاستجابة ${result.latencyMs}ms` : `تعذر الاتصال: ${result.error}`);
  };

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 12) }]}>
        <Pressable onPress={() => router.back()} style={styles.backBtn} hitSlop={8}>
          <Ionicons name="chevron-forward" size={24} color={waselColors.ink} />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.title}>إعدادات الخادم الوسيط</Text>
          <Text style={styles.subtitle}>اتصال مرن بأسلوب تلغرام</Text>
        </View>
        <View style={styles.backBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.group}>
          <View style={styles.switchRow}>
            <Switch
              value={proxy.enabled}
              onValueChange={(val) => setProxy((p) => ({ ...p, enabled: val }))}
              trackColor={{ false: waselColors.line, true: waselColors.mint }}
              thumbColor={waselColors.panel}
            />
            <View style={styles.switchCopy}>
              <Text style={styles.rowTitle}>استخدام خادم وسيط (Proxy)</Text>
              <Text style={styles.rowSub}>توجيه الاتصال عبر وسيط عند تعذر الوصول المباشر للخادم</Text>
            </View>
          </View>
        </View>

        <Text style={styles.sectionLabel}>عنوان الخادم السحابي الأساسي</Text>
        <View style={styles.card}>
          <TextInput
            value={serverUrl}
            onChangeText={setServerUrl}
            placeholder="https://waselchat-server.onrender.com"
            placeholderTextColor={waselColors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.input}
          />
        </View>

        <Text style={styles.sectionLabel}>نوع الوسيط</Text>
        <View style={styles.typeRow}>
          {(
            [
              { id: "https_relay", label: "HTTPS Relay" },
              { id: "socks5", label: "SOCKS5" },
              { id: "http", label: "HTTP" },
            ] as Array<{ id: ProxyType; label: string }>
          ).map((item) => (
            <Pressable
              key={item.id}
              onPress={() => setProxy((p) => ({ ...p, type: item.id }))}
              style={[styles.typeChip, proxy.type === item.id && styles.typeChipActive]}
            >
              <Text style={[styles.typeText, proxy.type === item.id && styles.typeTextActive]}>{item.label}</Text>
            </Pressable>
          ))}
        </View>

        {proxy.type === "https_relay" ? (
          <View style={styles.card}>
            <Text style={styles.fieldLabel}>رابط الوسيط (HTTPS Relay / Worker URL)</Text>
            <TextInput
              value={proxy.relayUrl}
              onChangeText={(val) => setProxy((p) => ({ ...p, relayUrl: val }))}
              placeholder="https://your-relay.workers.dev"
              placeholderTextColor={waselColors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.input}
            />
            <Text style={styles.hint}>يعمل مباشرة على جميع أجهزة أندرويد وiOS والويب، ويمرر التشفير الطرفي دون تعديل.</Text>
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.fieldLabel}>الخادم (Server / Host)</Text>
            <TextInput value={proxy.host} onChangeText={(val) => setProxy((p) => ({ ...p, host: val }))} placeholder="127.0.0.1" placeholderTextColor={waselColors.muted} autoCapitalize="none" style={styles.input} />
            <Text style={styles.fieldLabel}>المنفذ (Port)</Text>
            <TextInput value={proxy.port} onChangeText={(val) => setProxy((p) => ({ ...p, port: val }))} placeholder="1080" placeholderTextColor={waselColors.muted} keyboardType="numeric" style={styles.input} />
            <Text style={styles.fieldLabel}>اسم المستخدم (اختياري)</Text>
            <TextInput value={proxy.username} onChangeText={(val) => setProxy((p) => ({ ...p, username: val }))} placeholder="username" placeholderTextColor={waselColors.muted} autoCapitalize="none" style={styles.input} />
            <Text style={styles.fieldLabel}>كلمة المرور (اختياري)</Text>
            <TextInput value={proxy.password} onChangeText={(val) => setProxy((p) => ({ ...p, password: val }))} placeholder="password" placeholderTextColor={waselColors.muted} secureTextEntry style={styles.input} />
            <Text style={styles.hint}>ملاحظة تقنية: للتصفح المباشر بدون بروكسي النظام في أندرويد، يُنصح باختيار نوع HTTPS Relay أعلاه.</Text>
          </View>
        )}

        {statusText ? (
          <View style={[styles.statusBox, statusOk ? styles.statusOk : styles.statusErr]}>
            <Text style={styles.statusText}>{statusText}</Text>
          </View>
        ) : null}

        <View style={styles.actions}>
          <Pressable onPress={() => void persistAndTest(false)} style={styles.saveBtn}>
            <Text style={styles.saveText}>حفظ الإعدادات</Text>
          </Pressable>
          <Pressable onPress={() => void persistAndTest(true)} disabled={testing} style={styles.testBtn}>
            {testing ? <ActivityIndicator color={waselColors.ink} /> : <Text style={styles.testText}>حفظ وفحص الاتصال (Ping)</Text>}
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: waselColors.canvas },
  header: { paddingHorizontal: 16, paddingBottom: 14, flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: waselColors.line },
  backBtn: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  headerCopy: { flex: 1, alignItems: "flex-end" },
  title: { color: waselColors.ink, fontSize: 19, fontWeight: "800" },
  subtitle: { color: waselColors.muted, fontSize: 11, marginTop: 2 },
  content: { padding: 20, paddingBottom: 36 },
  group: { borderRadius: 20, backgroundColor: waselColors.panel, borderWidth: 1, borderColor: waselColors.line, padding: 16 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  switchCopy: { flex: 1, alignItems: "flex-end" },
  rowTitle: { color: waselColors.ink, fontSize: 14, fontWeight: "800" },
  rowSub: { color: waselColors.muted, fontSize: 11, marginTop: 3, textAlign: "right" },
  sectionLabel: { color: waselColors.muted, fontSize: 11, fontWeight: "800", marginTop: 22, marginBottom: 8, textAlign: "right" },
  typeRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
  typeChip: { flex: 1, paddingVertical: 10, borderRadius: 14, backgroundColor: waselColors.panel, borderWidth: 1, borderColor: waselColors.line, alignItems: "center" },
  typeChipActive: { backgroundColor: waselColors.ink, borderColor: waselColors.ink },
  typeText: { color: waselColors.inkSoft, fontSize: 12, fontWeight: "700" },
  typeTextActive: { color: "#FFFFFF" },
  card: { borderRadius: 20, backgroundColor: waselColors.panel, borderWidth: 1, borderColor: waselColors.line, padding: 16 },
  fieldLabel: { color: waselColors.inkSoft, fontSize: 12, fontWeight: "700", textAlign: "right", marginTop: 10, marginBottom: 6 },
  input: { backgroundColor: waselColors.canvas, borderWidth: 1, borderColor: waselColors.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, color: waselColors.ink, fontSize: 13, textAlign: "left" },
  hint: { color: waselColors.muted, fontSize: 11, lineHeight: 17, textAlign: "right", marginTop: 10 },
  statusBox: { marginTop: 16, padding: 12, borderRadius: 14 },
  statusOk: { backgroundColor: "#E9F9F3" },
  statusErr: { backgroundColor: "#FFF2F2" },
  statusText: { color: waselColors.ink, fontSize: 12, fontWeight: "700", textAlign: "center" },
  actions: { gap: 10, marginTop: 20 },
  saveBtn: { backgroundColor: waselColors.ink, borderRadius: 16, paddingVertical: 14, alignItems: "center" },
  saveText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  testBtn: { backgroundColor: waselColors.mint, borderRadius: 16, paddingVertical: 14, alignItems: "center" },
  testText: { color: waselColors.ink, fontSize: 13, fontWeight: "800" },
});
