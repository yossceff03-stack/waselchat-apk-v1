import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Clipboard from "expo-clipboard";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";

import { Avatar } from "@/components/avatar";
import { ScreenContainer } from "@/components/screen-container";
import { waselColors } from "@/constants/wasel";
import { useAuth } from "@/lib/auth-context";
import { getStoredProxyConfig, getStoredServerUrl } from "@/lib/server-config";
import { useThemeContext, type ThemeMode } from "@/lib/theme-provider";

const NOTIFICATIONS_KEY = "wasel:notifications";
const RECEIPTS_KEY = "wasel:read-receipts";

const themeLabels: Record<ThemeMode, string> = {
  system: "حسب إعدادات الجهاز",
  light: "فاتح",
  dark: "داكن",
};

export default function SettingsScreen() {
  const { user, keyPair, logout, updateDisplayName } = useAuth();
  const { themeMode, setThemeMode } = useThemeContext();
  const [notifications, setNotifications] = useState(true);
  const [readReceipts, setReadReceipts] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [themeOpen, setThemeOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [newName, setNewName] = useState(user?.displayName || "");
  const [proxyEnabled, setProxyEnabled] = useState(getStoredProxyConfig().enabled);
  const [serverUrl, setServerUrl] = useState(getStoredServerUrl());

  useEffect(() => {
    void AsyncStorage.multiGet([NOTIFICATIONS_KEY, RECEIPTS_KEY]).then((values) => {
      if (values[0]?.[1]) setNotifications(values[0][1] === "true");
      if (values[1]?.[1]) setReadReceipts(values[1][1] === "true");
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      setProxyEnabled(getStoredProxyConfig().enabled);
      setServerUrl(getStoredServerUrl());
    }, []),
  );

  return (
    <ScreenContainer safeAreaClassName="bg-canvas" containerClassName="bg-canvas">
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.heading}>
          <Text style={styles.title}>الإعدادات</Text>
        </View>

        {feedback ? (
          <Pressable onPress={() => setFeedback(null)} style={styles.feedback}>
            <Ionicons name="checkmark-circle-outline" size={17} color={waselColors.mintDeep} />
            <Text style={styles.feedbackText}>{feedback}</Text>
          </Pressable>
        ) : null}

        <View style={styles.profileCard}>
          <Avatar
            initials={(user?.displayName || "و").slice(0, 1)}
            color={user?.avatarColor || waselColors.mint}
            size={64}
            online
          />
          <View style={styles.profileCopy}>
            <Text style={styles.profileName}>{user?.displayName || "مستخدم"}</Text>
            <Text style={styles.profileHandle} numberOfLines={1}>
              @{user?.username} · {serverUrl}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              setNewName(user?.displayName || "");
              setEditOpen(true);
            }}
            style={styles.editButton}
          >
            <Ionicons name="pencil-outline" size={17} color={waselColors.ink} />
          </Pressable>
        </View>

        <Text style={styles.sectionLabel}>الشبكة والتشفير</Text>
        <View style={styles.group}>
          <SettingRow
            onPress={() => router.push("/proxy")}
            icon="shield-checkmark-outline"
            title="إعدادات الخادم والوسيط (Proxy)"
            subtitle={proxyEnabled ? "الخادم الوسيط مفعّل" : "اتصال مباشر بالخادم"}
            right={<Ionicons name="chevron-back" size={18} color={waselColors.muted} />}
          />
          <SettingRow
            onPress={async () => {
              if (keyPair?.publicKey) {
                await Clipboard.setStringAsync(keyPair.publicKey);
                setFeedback("تم نسخ بصمة المفتاح العام للتشفير الطرفي.");
              }
            }}
            icon="key-outline"
            title="التشفير الطرفي (E2EE)"
            subtitle={keyPair ? `المفتاح العام: ${keyPair.publicKey.slice(0, 18)}...` : "غير متوفر"}
            right={<Ionicons name="copy-outline" size={18} color={waselColors.muted} />}
            last
          />
        </View>

        <Text style={styles.sectionLabel}>التفضيلات</Text>
        <View style={styles.group}>
          <SettingRow
            icon="notifications-outline"
            title="الإشعارات"
            subtitle="تنبيهات الرسائل"
            right={
              <Switch
                value={notifications}
                onValueChange={(v) => {
                  setNotifications(v);
                  void AsyncStorage.setItem(NOTIFICATIONS_KEY, String(v));
                }}
                trackColor={{ false: waselColors.line, true: waselColors.mint }}
                thumbColor={waselColors.panel}
              />
            }
          />
          <SettingRow
            icon="checkmark-done-outline"
            title="إيصالات القراءة"
            subtitle="مشاركة حالة القراءة"
            right={
              <Switch
                value={readReceipts}
                onValueChange={(v) => {
                  setReadReceipts(v);
                  void AsyncStorage.setItem(RECEIPTS_KEY, String(v));
                }}
                trackColor={{ false: waselColors.line, true: waselColors.mint }}
                thumbColor={waselColors.panel}
              />
            }
          />
          <SettingRow
            onPress={() => setThemeOpen(true)}
            icon="moon-outline"
            title="المظهر"
            subtitle={themeLabels[themeMode]}
            right={<Ionicons name="chevron-back" size={18} color={waselColors.muted} />}
          />
          <SettingRow
            onPress={() => router.push("/storage")}
            icon="folder-open-outline"
            title="التخزين"
            subtitle="إدارة التخزين المحلي والذاكرة المؤقتة"
            right={<Ionicons name="chevron-back" size={18} color={waselColors.muted} />}
            last
          />
        </View>

        <Pressable onPress={() => void logout()} style={styles.logoutBtn}>
          <Ionicons name="log-out-outline" size={19} color={waselColors.danger} />
          <Text style={styles.logoutText}>تسجيل الخروج</Text>
        </Pressable>

        <Text style={styles.version}>Wasel Chat · v1.0.1</Text>
      </ScrollView>

      <Modal visible={themeOpen} transparent animationType="slide" onRequestClose={() => setThemeOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setThemeOpen(false)}>
          <Pressable style={styles.themeSheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>اختيار المظهر</Text>
            {(["system", "light", "dark"] as ThemeMode[]).map((mode) => (
              <Pressable
                key={mode}
                onPress={() => {
                  setThemeMode(mode);
                  setThemeOpen(false);
                }}
                style={styles.themeOption}
              >
                <View style={[styles.radio, themeMode === mode && styles.radioActive]}>
                  {themeMode === mode ? <View style={styles.radioDot} /> : null}
                </View>
                <Text style={styles.themeLabel}>{themeLabels[mode]}</Text>
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={editOpen} transparent animationType="fade" onRequestClose={() => setEditOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setEditOpen(false)}>
          <Pressable style={styles.editCard} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.sheetTitle}>تعديل الاسم الظاهر</Text>
            <TextInput value={newName} onChangeText={setNewName} style={styles.editInput} textAlign="right" />
            <Pressable
              onPress={async () => {
                if (newName.trim()) {
                  await updateDisplayName(newName.trim());
                  setFeedback("تم تحديث الاسم.");
                }
                setEditOpen(false);
              }}
              style={styles.saveNameBtn}
            >
              <Text style={styles.saveNameText}>حفظ</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </ScreenContainer>
  );
}

function SettingRow({
  icon,
  title,
  subtitle,
  right,
  last,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  right: ReactNode;
  last?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.settingRow, last && styles.lastRow]}>
      <View style={styles.settingIcon}><Ionicons name={icon} size={19} color={waselColors.ink} /></View>
      <View style={styles.settingCopy}>
        <Text style={styles.settingTitle}>{title}</Text>
        <Text style={styles.settingSubtitle} numberOfLines={1}>{subtitle}</Text>
      </View>
      {right}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 28 },
  heading: { paddingTop: 10, paddingBottom: 20, alignItems: "flex-end" },
  title: { color: waselColors.ink, fontSize: 27, fontWeight: "800" },
  profileCard: { padding: 16, borderRadius: 22, backgroundColor: waselColors.ink, flexDirection: "row", alignItems: "center", gap: 12 },
  profileCopy: { flex: 1, alignItems: "flex-end" },
  profileName: { color: "#FFFFFF", fontSize: 17, fontWeight: "800" },
  profileHandle: { color: "#AFC0C3", fontSize: 11, marginTop: 5 },
  editButton: { width: 34, height: 34, borderRadius: 12, backgroundColor: waselColors.mint, alignItems: "center", justifyContent: "center" },
  sectionLabel: { color: waselColors.muted, fontSize: 11, fontWeight: "800", marginTop: 24, marginBottom: 8, textAlign: "right" },
  group: { borderRadius: 22, backgroundColor: waselColors.panel, borderWidth: 1, borderColor: waselColors.line, overflow: "hidden" },
  settingRow: { minHeight: 68, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: waselColors.line, gap: 11 },
  lastRow: { borderBottomWidth: 0 },
  settingIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: "#EFF3F1", alignItems: "center", justifyContent: "center" },
  settingCopy: { flex: 1, alignItems: "flex-end" },
  settingTitle: { color: waselColors.ink, fontSize: 13, fontWeight: "700" },
  settingSubtitle: { color: waselColors.muted, fontSize: 10, marginTop: 4 },
  logoutBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 24, paddingVertical: 14, borderRadius: 16, borderWidth: 1, borderColor: "#F1CACA", backgroundColor: "#FFF7F7" },
  logoutText: { color: waselColors.danger, fontSize: 13, fontWeight: "800" },
  version: { color: waselColors.muted, fontSize: 10, textAlign: "center", marginTop: 20 },
  feedback: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 14, backgroundColor: "#E9F9F3", marginBottom: 12 },
  feedbackText: { flex: 1, color: waselColors.inkSoft, fontSize: 11, textAlign: "right" },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(16,35,43,0.36)" },
  themeSheet: { backgroundColor: waselColors.canvas, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingBottom: 30, paddingTop: 10 },
  sheetHandle: { alignSelf: "center", width: 42, height: 4, borderRadius: 4, backgroundColor: waselColors.line, marginBottom: 18 },
  sheetTitle: { color: waselColors.ink, fontSize: 18, fontWeight: "800", textAlign: "right", marginBottom: 10 },
  themeOption: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: waselColors.line },
  themeLabel: { flex: 1, color: waselColors.ink, fontSize: 14, fontWeight: "700", textAlign: "right" },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: waselColors.line, alignItems: "center", justifyContent: "center" },
  radioActive: { borderColor: waselColors.mintDeep },
  radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: waselColors.mintDeep },
  editCard: { backgroundColor: waselColors.panel, margin: 20, borderRadius: 22, padding: 20 },
  editInput: { backgroundColor: waselColors.canvas, borderWidth: 1, borderColor: waselColors.line, borderRadius: 12, padding: 12, color: waselColors.ink, marginBottom: 14 },
  saveNameBtn: { backgroundColor: waselColors.mint, borderRadius: 12, paddingVertical: 12, alignItems: "center" },
  saveNameText: { color: waselColors.ink, fontWeight: "800" },
});
