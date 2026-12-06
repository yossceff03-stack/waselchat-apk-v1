import "@/global.css";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import "react-native-reanimated";
import { SafeAreaProvider } from "react-native-safe-area-context";
import "@/lib/_core/nativewind-pressable";

import { useWaselColors } from "@/constants/wasel";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { ThemeProvider } from "@/lib/theme-provider";

function AuthGate() {
  const { user, loading, pendingRecoveryCode, clearPendingRecoveryCode } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const colors = useWaselColors();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (loading) return;
    const inAuthGroup = segments[0] === "(auth)";
    const inProxy = segments[0] === "proxy";

    if (!user && !inAuthGroup && !inProxy) {
      router.replace("/(auth)/login");
    } else if (user && inAuthGroup) {
      router.replace("/(tabs)");
    }
  }, [user, loading, segments, router]);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.canvas, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator size="large" color={colors.mintDeep} />
      </View>
    );
  }

  return (
    <>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(auth)/login" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="chat/[id]" />
        <Stack.Screen name="proxy" />
        <Stack.Screen name="storage" />
      </Stack>

      <Modal visible={Boolean(pendingRecoveryCode)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.panel }]}>
            <Ionicons name="key-outline" size={34} color={colors.mintDeep} />
            <Text style={[styles.modalTitle, { color: colors.ink }]}>احفظ رمز الاسترداد الخاص بك</Text>
            <Text style={[styles.modalBody, { color: colors.inkSoft }]}>
              لن يظهر هذا الرمز مرة أخرى. ستحتاجه لاستعادة حسابك ومفاتيح التشفير عند نسيان كلمة المرور.
            </Text>
            <View style={styles.codeBox}>
              <Text style={styles.codeText}>{pendingRecoveryCode}</Text>
            </View>
            <Pressable
              onPress={async () => {
                if (!pendingRecoveryCode) return;
                await Clipboard.setStringAsync(pendingRecoveryCode);
                setCopied(true);
              }}
              style={[styles.copyBtn, { backgroundColor: colors.canvas, borderColor: colors.line }]}
            >
              <Ionicons name="copy-outline" size={18} color={colors.ink} />
              <Text style={[styles.copyText, { color: colors.ink }]}>
                {copied ? "تم نسخ الرمز ✓" : "نسخ رمز الاسترداد"}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setCopied(false);
                clearPendingRecoveryCode();
              }}
              style={[styles.doneBtn, { backgroundColor: colors.mint }]}
            >
              <Text style={styles.doneText}>حفظته في مكان آمن — متابعة</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  modalBackdrop: { flex: 1, backgroundColor: "rgba(16,35,43,0.72)", justifyContent: "center", padding: 20 },
  modalCard: { borderRadius: 26, padding: 22, alignItems: "center" },
  modalTitle: { fontSize: 18, fontWeight: "800", marginTop: 10 },
  modalBody: { fontSize: 12, textAlign: "center", lineHeight: 19, marginTop: 8 },
  codeBox: { width: "100%", backgroundColor: "#10232B", borderRadius: 16, padding: 16, marginTop: 16, alignItems: "center" },
  codeText: { color: "#69E5C1", fontSize: 18, fontWeight: "800", letterSpacing: 1.5 },
  copyBtn: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 12, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, borderWidth: 1 },
  copyText: { fontSize: 13, fontWeight: "700" },
  doneBtn: { width: "100%", marginTop: 14, borderRadius: 14, paddingVertical: 14, alignItems: "center" },
  doneText: { color: "#10232B", fontSize: 13, fontWeight: "800" },
});

export default function RootLayout() {
  return (
    <ThemeProvider>
      <SafeAreaProvider>
        <GestureHandlerRootView style={{ flex: 1 }}>
          <AuthProvider>
            <AuthGate />
            <StatusBar style="auto" />
          </AuthProvider>
        </GestureHandlerRootView>
      </SafeAreaProvider>
    </ThemeProvider>
  );
}
