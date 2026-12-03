import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { ScreenContainer } from "@/components/screen-container";
import { waselColors } from "@/constants/wasel";
import { useAuth } from "@/lib/auth-context";
import { getStoredProxyConfig, getStoredServerUrl, loadNetworkConfig } from "@/lib/server-config";

type AuthMode = "login" | "register" | "reset";

export default function LoginScreen() {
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
  const [issuedRecoveryCode, setIssuedRecoveryCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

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
      if (mode === "login") {
        await login({ serverUrl, username, password });
      } else if (mode === "register") {
        const res = await register({ serverUrl, username, password, displayName });
        setIssuedRecoveryCode(res.recoveryCode);
      } else {
        if (!recoveryCodeInput.trim()) {
          setError("يرجى إدخال رمز الاسترداد");
          setSubmitting(false);
          return;
        }
        const res = await resetPassword({
          serverUrl,
          username,
          recoveryCode: recoveryCodeInput,
          newPassword: password,
        });
        setIssuedRecoveryCode(res.newRecoveryCode);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر الاتصال بالخادم");
    } finally {
      setSubmitting(false);
    }
  };

  const copyCode = async () => {
    if (!issuedRecoveryCode) return;
    await Clipboard.setStringAsync(issuedRecoveryCode);
    setCopied(true);
  };

  return (
    <ScreenContainer safeAreaClassName="bg-canvas" containerClassName="bg-canvas">
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.topBar}>
            <Pressable
              onPress={() => {
                setProxyActive(getStoredProxyConfig().enabled);
                router.push("/proxy");
              }}
              style={[styles.proxyChip, proxyActive && styles.proxyChipActive]}
            >
              <Ionicons
                name={proxyActive ? "shield-checkmark" : "shield-outline"}
                size={18}
                color={proxyActive ? waselColors.mintDeep : waselColors.ink}
              />
              <Text style={styles.proxyText}>{proxyActive ? "الوسيط مفعّل" : "الخادم الوسيط"}</Text>
            </Pressable>
            <Text style={styles.e2eeBadge}>تشفير طرفي E2EE</Text>
          </View>

          <View style={styles.hero}>
            <View style={styles.logoMark}>
              <View style={styles.markBubble} />
              <View style={styles.markDot} />
            </View>
            <Text style={styles.title}>Wasel Chat</Text>
            <Text style={styles.subtitle}>اتصل بخادمك السحابي برسائل مشفرة لا يقرأها إلا أطراف المحادثة</Text>
          </View>

          <View style={styles.modeTabs}>
            {(
              [
                { id: "login", label: "دخول" },
                { id: "register", label: "حساب جديد" },
                { id: "reset", label: "نسيت الكلمة" },
              ] as const
            ).map((tab) => (
              <Pressable
                key={tab.id}
                onPress={() => {
                  setMode(tab.id);
                  setError(null);
                }}
                style={[styles.modeTab, mode === tab.id && styles.modeTabActive]}
              >
                <Text style={[styles.modeLabel, mode === tab.id && styles.modeLabelActive]}>{tab.label}</Text>
              </Pressable>
            ))}
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle-outline" size={18} color={waselColors.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <View style={styles.card}>
            <Text style={styles.label}>عنوان الخادم السحابي (Render URL)</Text>
            <TextInput
              value={serverUrl}
              onChangeText={setServerUrl}
              placeholder="https://waselchat-server.onrender.com"
              placeholderTextColor={waselColors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={styles.inputLtr}
            />

            <Text style={styles.label}>اسم المستخدم</Text>
            <TextInput
              value={username}
              onChangeText={setUsername}
              placeholder="username"
              placeholderTextColor={waselColors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.inputLtr}
            />

            {mode === "register" ? (
              <>
                <Text style={styles.label}>الاسم الظاهر (اختياري)</Text>
                <TextInput
                  value={displayName}
                  onChangeText={setDisplayName}
                  placeholder="الاسم الذي يظهر لجهات اتصالك"
                  placeholderTextColor={waselColors.muted}
                  style={styles.inputRtl}
                  textAlign="right"
                />
              </>
            ) : null}

            {mode === "reset" ? (
              <>
                <Text style={styles.label}>رمز الاسترداد</Text>
                <TextInput
                  value={recoveryCodeInput}
                  onChangeText={setRecoveryCodeInput}
                  placeholder="WSL-XXXX-XXXX-XXXX"
                  placeholderTextColor={waselColors.muted}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  style={styles.inputLtr}
                />
              </>
            ) : null}

            <Text style={styles.label}>{mode === "reset" ? "كلمة المرور الجديدة" : "كلمة المرور"}</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              placeholderTextColor={waselColors.muted}
              secureTextEntry
              style={styles.inputLtr}
            />

            <Pressable onPress={handleSubmit} disabled={submitting} style={[styles.submitButton, submitting && { opacity: 0.65 }]}>
              {submitting ? (
                <ActivityIndicator color={waselColors.ink} />
              ) : (
                <Text style={styles.submitText}>
                  {mode === "login"
                    ? "تسجيل الدخول"
                    : mode === "register"
                      ? "إنشاء الحساب وتوليد رمز الاسترداد"
                      : "تغيير كلمة المرور"}
                </Text>
              )}
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal visible={Boolean(issuedRecoveryCode)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Ionicons name="key-outline" size={32} color={waselColors.mintDeep} />
            <Text style={styles.modalTitle}>احفظ رمز الاسترداد الخاص بك</Text>
            <Text style={styles.modalBody}>
              لن يظهر هذا الرمز مرة أخرى. ستحتاجه لاستعادة حسابك ومفاتيح التشفير عند نسيان كلمة المرور.
            </Text>
            <View style={styles.codeBox}>
              <Text style={styles.codeText}>{issuedRecoveryCode}</Text>
            </View>
            <Pressable onPress={copyCode} style={styles.copyButton}>
              <Ionicons name="copy-outline" size={18} color={waselColors.ink} />
              <Text style={styles.copyText}>{copied ? "تم نسخ الرمز" : "نسخ رمز الاسترداد"}</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setIssuedRecoveryCode(null);
                setCopied(false);
                router.replace("/(tabs)");
              }}
              style={styles.doneButton}
            >
              <Text style={styles.doneText}>حفظته في مكان آمن — متابعة</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 32 },
  topBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingTop: 10 },
  proxyChip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: waselColors.panel, borderWidth: 1, borderColor: waselColors.line },
  proxyChipActive: { backgroundColor: "#E9F9F3", borderColor: waselColors.mintDeep },
  proxyText: { color: waselColors.ink, fontSize: 12, fontWeight: "700" },
  e2eeBadge: { color: waselColors.mintDeep, fontSize: 11, fontWeight: "700" },
  hero: { alignItems: "center", marginTop: 28, marginBottom: 22 },
  logoMark: { width: 60, height: 60, borderRadius: 22, backgroundColor: waselColors.mint, alignItems: "center", justifyContent: "center", marginBottom: 14, transform: [{ rotate: "-8deg" }] },
  markBubble: { width: 32, height: 24, borderRadius: 12, backgroundColor: waselColors.ink },
  markDot: { position: "absolute", width: 10, height: 10, borderRadius: 5, backgroundColor: waselColors.mint, bottom: 16, right: 13 },
  title: { color: waselColors.ink, fontSize: 26, fontWeight: "800" },
  subtitle: { color: waselColors.muted, fontSize: 12, textAlign: "center", marginTop: 6, lineHeight: 19 },
  modeTabs: { flexDirection: "row", backgroundColor: waselColors.panel, borderRadius: 16, borderWidth: 1, borderColor: waselColors.line, padding: 4, marginBottom: 14 },
  modeTab: { flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: "center" },
  modeTabActive: { backgroundColor: waselColors.ink },
  modeLabel: { color: waselColors.muted, fontSize: 12, fontWeight: "700" },
  modeLabelActive: { color: "#FFFFFF" },
  errorBox: { flexDirection: "row", alignItems: "center", gap: 8, padding: 12, borderRadius: 14, backgroundColor: "#FFF2F2", borderWidth: 1, borderColor: "#F5C6C6", marginBottom: 12 },
  errorText: { flex: 1, color: waselColors.danger, fontSize: 12, textAlign: "right" },
  card: { backgroundColor: waselColors.panel, borderRadius: 24, borderWidth: 1, borderColor: waselColors.line, padding: 18 },
  label: { color: waselColors.inkSoft, fontSize: 12, fontWeight: "700", textAlign: "right", marginBottom: 6, marginTop: 10 },
  inputLtr: { backgroundColor: waselColors.canvas, borderWidth: 1, borderColor: waselColors.line, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, color: waselColors.ink, fontSize: 14, textAlign: "left" },
  inputRtl: { backgroundColor: waselColors.canvas, borderWidth: 1, borderColor: waselColors.line, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, color: waselColors.ink, fontSize: 14 },
  submitButton: { marginTop: 20, backgroundColor: waselColors.mint, borderRadius: 16, paddingVertical: 15, alignItems: "center" },
  submitText: { color: waselColors.ink, fontSize: 14, fontWeight: "800" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(16,35,43,0.65)", justifyContent: "center", padding: 20 },
  modalCard: { backgroundColor: waselColors.panel, borderRadius: 26, padding: 22, alignItems: "center" },
  modalTitle: { color: waselColors.ink, fontSize: 18, fontWeight: "800", marginTop: 10 },
  modalBody: { color: waselColors.inkSoft, fontSize: 12, textAlign: "center", lineHeight: 19, marginTop: 8 },
  codeBox: { width: "100%", backgroundColor: waselColors.ink, borderRadius: 16, padding: 16, marginTop: 16, alignItems: "center" },
  codeText: { color: waselColors.mint, fontSize: 18, fontWeight: "800", letterSpacing: 1.5 },
  copyButton: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 12, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, backgroundColor: waselColors.canvas, borderWidth: 1, borderColor: waselColors.line },
  copyText: { color: waselColors.ink, fontSize: 13, fontWeight: "700" },
  doneButton: { width: "100%", marginTop: 14, backgroundColor: waselColors.mint, borderRadius: 14, paddingVertical: 14, alignItems: "center" },
  doneText: { color: waselColors.ink, fontSize: 13, fontWeight: "800" },
});
