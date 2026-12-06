import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { ScreenContainer } from "@/components/screen-container";
import { useWaselColors } from "@/constants/wasel";
import { useAuth } from "@/lib/auth-context";
import { getStoredProxyConfig, getStoredServerUrl, loadNetworkConfig } from "@/lib/server-config";

type AuthMode = "login" | "register" | "reset";

export default function LoginScreen() {
  const colors = useWaselColors();
  const { login, register, resetPassword } = useAuth();
  const [mode, setMode] = useState<AuthMode>("login");
  const [serverUrl, setServerUrl] = useState(getStoredServerUrl());
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [recoveryCodeInput, setRecoveryCodeInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proxyActive, setProxyActive] = useState(false);

  useEffect(() => {
    void loadNetworkConfig().then((cfg) => {
      setServerUrl(cfg.serverUrl);
      setProxyActive(cfg.proxy.enabled);
    });
  }, []);

  const handleSubmit = async () => {
    setError(null);
    if (!serverUrl.trim() || !username.trim() || !password) {
      setError("يرجى تعبئة عنوان الخادم واسم المستخدم وكلمة المرور");
      return;
    }
    setSubmitting(true);
    try {
      if (mode === "login") await login({ serverUrl, username, password });
      else if (mode === "register") await register({ serverUrl, username, password, displayName });
      else {
        if (!recoveryCodeInput.trim()) { setError("يرجى إدخال رمز الاسترداد"); setSubmitting(false); return; }
        await resetPassword({ serverUrl, username, recoveryCode: recoveryCodeInput, newPassword: password });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر الاتصال بالخادم");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScreenContainer style={{ backgroundColor: colors.canvas }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.topBar}>
            <Pressable
              onPress={() => { setProxyActive(getStoredProxyConfig().enabled); router.push("/proxy"); }}
              style={[styles.proxyChip, { backgroundColor: proxyActive ? colors.badgeBg : colors.panel, borderColor: proxyActive ? colors.mintDeep : colors.line }]}
            >
              <Ionicons name={proxyActive ? "shield-checkmark" : "shield-outline"} size={18} color={proxyActive ? colors.mintDeep : colors.ink} />
              <Text style={[styles.proxyText, { color: colors.ink }]}>{proxyActive ? "الوسيط مفعّل" : "الخادم الوسيط"}</Text>
            </Pressable>
            <Text style={[styles.e2eeBadge, { color: colors.mintDeep }]}>تشفير طرفي E2EE</Text>
          </View>

          <View style={styles.hero}>
            <View style={[styles.logoMark, { backgroundColor: colors.mint }]}>
              <View style={styles.markBubble} />
              <View style={[styles.markDot, { backgroundColor: colors.mint }]} />
            </View>
            <Text style={[styles.title, { color: colors.ink }]}>Wasel Chat</Text>
            <Text style={[styles.subtitle, { color: colors.muted }]}>اتصل بخادمك السحابي برسائل مشفرة لا يقرأها إلا أطراف المحادثة</Text>
          </View>

          <View style={[styles.modeTabs, { backgroundColor: colors.panel, borderColor: colors.line }]}>
            {([{ id: "login", label: "دخول" }, { id: "register", label: "حساب جديد" }, { id: "reset", label: "نسيت الكلمة" }] as const).map((tab) => (
              <Pressable key={tab.id} onPress={() => { setMode(tab.id); setError(null); }} style={[styles.modeTab, mode === tab.id && { backgroundColor: colors.myBubble }]}>
                <Text style={[styles.modeLabel, { color: mode === tab.id ? "#FFFFFF" : colors.muted }]}>{tab.label}</Text>
              </Pressable>
            ))}
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
              <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
            </View>
          ) : null}

          <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.line }]}>
            <Text style={[styles.label, { color: colors.inkSoft }]}>عنوان الخادم السحابي</Text>
            <TextInput value={serverUrl} onChangeText={setServerUrl} placeholder="https://server-waselchat.onrender.com" placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} keyboardType="url" style={[styles.inputLtr, { backgroundColor: colors.canvas, borderColor: colors.line, color: colors.ink }]} />
            <Text style={[styles.label, { color: colors.inkSoft }]}>اسم المستخدم</Text>
            <TextInput value={username} onChangeText={setUsername} placeholder="username" placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} style={[styles.inputLtr, { backgroundColor: colors.canvas, borderColor: colors.line, color: colors.ink }]} />
            {mode === "register" ? (
              <>
                <Text style={[styles.label, { color: colors.inkSoft }]}>الاسم الظاهر (اختياري)</Text>
                <TextInput value={displayName} onChangeText={setDisplayName} placeholder="الاسم الذي يظهر لجهات اتصالك" placeholderTextColor={colors.muted} style={[styles.inputRtl, { backgroundColor: colors.canvas, borderColor: colors.line, color: colors.ink }]} textAlign="right" />
              </>
            ) : null}
            {mode === "reset" ? (
              <>
                <Text style={[styles.label, { color: colors.inkSoft }]}>رمز الاسترداد</Text>
                <TextInput value={recoveryCodeInput} onChangeText={setRecoveryCodeInput} placeholder="WSL-XXXX-XXXX-XXXX" placeholderTextColor={colors.muted} autoCapitalize="characters" autoCorrect={false} style={[styles.inputLtr, { backgroundColor: colors.canvas, borderColor: colors.line, color: colors.ink }]} />
              </>
            ) : null}
            <Text style={[styles.label, { color: colors.inkSoft }]}>{mode === "reset" ? "كلمة المرور الجديدة" : "كلمة المرور"}</Text>
            <TextInput value={password} onChangeText={setPassword} placeholder="••••••••" placeholderTextColor={colors.muted} secureTextEntry style={[styles.inputLtr, { backgroundColor: colors.canvas, borderColor: colors.line, color: colors.ink }]} />

            <Pressable onPress={handleSubmit} disabled={submitting} style={[styles.submitButton, { backgroundColor: colors.mint }, submitting && { opacity: 0.65 }]}>
              {submitting ? <ActivityIndicator color="#10232B" /> : (
                <Text style={styles.submitText}>
                  {mode === "login" ? "تسجيل الدخول" : mode === "register" ? "إنشاء الحساب وتوليد رمز الاسترداد" : "تغيير كلمة المرور"}
                </Text>
              )}
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 32 },
  topBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingTop: 10 },
  proxyChip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, borderWidth: 1 },
  proxyText: { fontSize: 12, fontWeight: "700" },
  e2eeBadge: { fontSize: 11, fontWeight: "700" },
  hero: { alignItems: "center", marginTop: 28, marginBottom: 22 },
  logoMark: { width: 60, height: 60, borderRadius: 22, alignItems: "center", justifyContent: "center", marginBottom: 14, transform: [{ rotate: "-8deg" }] },
  markBubble: { width: 32, height: 24, borderRadius: 12, backgroundColor: "#10232B" },
  markDot: { position: "absolute", width: 10, height: 10, borderRadius: 5, bottom: 16, right: 13 },
  title: { fontSize: 26, fontWeight: "800" },
  subtitle: { fontSize: 12, textAlign: "center", marginTop: 6, lineHeight: 19 },
  modeTabs: { flexDirection: "row", borderRadius: 16, borderWidth: 1, padding: 4, marginBottom: 14 },
  modeTab: { flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: "center" },
  modeLabel: { fontSize: 12, fontWeight: "700" },
  errorBox: { flexDirection: "row", alignItems: "center", gap: 8, padding: 12, borderRadius: 14, backgroundColor: "#FFF2F2", borderWidth: 1, borderColor: "#F5C6C6", marginBottom: 12 },
  errorText: { flex: 1, fontSize: 12, textAlign: "right" },
  card: { borderRadius: 24, borderWidth: 1, padding: 18 },
  label: { fontSize: 12, fontWeight: "700", textAlign: "right", marginBottom: 6, marginTop: 10 },
  inputLtr: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, textAlign: "left" },
  inputRtl: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14 },
  submitButton: { marginTop: 20, borderRadius: 16, paddingVertical: 15, alignItems: "center" },
  submitText: { color: "#10232B", fontSize: 14, fontWeight: "800" },
});
