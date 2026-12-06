import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Clipboard from "expo-clipboard";
import * as ImagePicker from "expo-image-picker";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";

import { Avatar } from "@/components/avatar";
import { ScreenContainer } from "@/components/screen-container";
import { CHAT_WALLPAPERS, useWaselColors, type ChatWallpaperId } from "@/constants/wasel";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { getStoredProxyConfig, getStoredServerUrl } from "@/lib/server-config";
import { getChatWallpaper, saveChatWallpaper } from "@/lib/storage/media-files";
import { useThemeContext, type ThemeMode } from "@/lib/theme-provider";

const NOTIFICATIONS_KEY = "wasel:notifications";
const themeLabels: Record<ThemeMode, string> = { system: "حسب الجهاز", light: "فاتح", dark: "داكن" };

export default function SettingsScreen() {
  const colors = useWaselColors();
  const { user, keyPair, logout, updateProfile, changePassword, deleteAccount } = useAuth();
  const { themeMode, setThemeMode } = useThemeContext();

  const [notifications, setNotifications] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [themeOpen, setThemeOpen] = useState(false);
  const [wallpaperOpen, setWallpaperOpen] = useState(false);
  const [wallId, setWallId] = useState<ChatWallpaperId>("default");

  const [editOpen, setEditOpen] = useState(false);
  const [newName, setNewName] = useState(user?.displayName || "");
  const [newBio, setNewBio] = useState(user?.bio || "");

  const [passOpen, setPassOpen] = useState(false);
  const [currPass, setCurrPass] = useState("");
  const [nextPass, setNextPass] = useState("");

  const [blocksOpen, setBlocksOpen] = useState(false);
  const [blockedUsers, setBlockedUsers] = useState<Array<{ id: number; username: string; displayName: string }>>([]);

  const [proxyEnabled, setProxyEnabled] = useState(getStoredProxyConfig().enabled);
  const [serverUrl, setServerUrl] = useState(getStoredServerUrl());

  useEffect(() => {
    void AsyncStorage.getItem(NOTIFICATIONS_KEY).then((v) => { if (v) setNotifications(v === "true"); });
    void getChatWallpaper().then((w) => setWallId(w.id));
  }, []);

  useFocusEffect(useCallback(() => {
    setProxyEnabled(getStoredProxyConfig().enabled);
    setServerUrl(getStoredServerUrl());
  }, []));

  const openBlocked = async () => {
    setBlocksOpen(true);
    try {
      const res = await apiRequest<{ users: Array<{ id: number; username: string; displayName: string }> }>("/api/users/blocked");
      setBlockedUsers(res.users);
    } catch { setBlockedUsers([]); }
  };

  return (
    <ScreenContainer style={{ backgroundColor: colors.canvas }}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={[styles.title, { color: colors.ink }]}>الإعدادات</Text>

        {feedback ? (
          <Pressable onPress={() => setFeedback(null)} style={[styles.feedback, { backgroundColor: colors.badgeBg }]}>
            <Ionicons name="checkmark-circle-outline" size={17} color={colors.mintDeep} />
            <Text style={[styles.feedbackText, { color: colors.inkSoft }]}>{feedback}</Text>
          </Pressable>
        ) : null}

        <View style={[styles.profileCard, { backgroundColor: "#10232B" }]}>
          <Avatar initials={(user?.displayName || "و").slice(0, 1)} color={user?.avatarColor || colors.mint} size={64} online />
          <View style={styles.profileCopy}>
            <Text style={styles.profileName}>{user?.displayName || "مستخدم"}</Text>
            <Text style={styles.profileHandle} numberOfLines={1}>@{user?.username} · {serverUrl}</Text>
            {user?.bio ? <Text style={styles.profileBio} numberOfLines={1}>{user.bio}</Text> : null}
          </View>
          <Pressable onPress={() => { setNewName(user?.displayName || ""); setNewBio(user?.bio || ""); setEditOpen(true); }} style={[styles.editButton, { backgroundColor: colors.mint }]}>
            <Ionicons name="pencil-outline" size={17} color="#10232B" />
          </Pressable>
        </View>

        <Text style={[styles.sectionLabel, { color: colors.muted }]}>المظهر والخلفيات</Text>
        <View style={[styles.group, { backgroundColor: colors.panel, borderColor: colors.line }]}>
          <SettingRow colors={colors} onPress={() => setThemeOpen(true)} icon="moon-outline" title="المظهر" subtitle={themeLabels[themeMode]} right={<Ionicons name="chevron-back" size={18} color={colors.muted} />} />
          <SettingRow colors={colors} onPress={() => setWallpaperOpen(true)} icon="color-palette-outline" title="خلفية المحادثات" subtitle={wallId === "custom" ? "صورة مخصصة" : CHAT_WALLPAPERS.find((w) => w.id === wallId)?.label || "الافتراضي"} right={<Ionicons name="chevron-back" size={18} color={colors.muted} />} last />
        </View>

        <Text style={[styles.sectionLabel, { color: colors.muted }]}>الخصوصية والأمان</Text>
        <View style={[styles.group, { backgroundColor: colors.panel, borderColor: colors.line }]}>
          <SettingRow
            colors={colors}
            icon="eye-outline"
            title="إظهار حالة الاتصال"
            subtitle="السماح للآخرين برؤية أنك متصل الآن"
            right={<Switch value={user?.privacyLastSeen ?? true} onValueChange={(v) => void updateProfile({ privacyLastSeen: v })} trackColor={{ false: colors.line, true: colors.mint }} thumbColor="#FFFFFF" />}
          />
          <SettingRow
            colors={colors}
            icon="checkmark-done-outline"
            title="إيصالات القراءة"
            subtitle="إظهار علامات القراءة الزرقاء/النعناعية"
            right={<Switch value={user?.privacyReadReceipts ?? true} onValueChange={(v) => void updateProfile({ privacyReadReceipts: v })} trackColor={{ false: colors.line, true: colors.mint }} thumbColor="#FFFFFF" />}
          />
          <SettingRow colors={colors} onPress={() => void openBlocked()} icon="ban-outline" title="المستخدمون المحظورون" subtitle="إدارة قائمة الحظر" right={<Ionicons name="chevron-back" size={18} color={colors.muted} />} />
          <SettingRow colors={colors} onPress={() => setPassOpen(true)} icon="lock-closed-outline" title="تغيير كلمة المرور" subtitle="وتوليد رمز استرداد جديد" right={<Ionicons name="chevron-back" size={18} color={colors.muted} />} />
          <SettingRow
            colors={colors}
            onPress={async () => {
              if (keyPair?.publicKey) {
                await Clipboard.setStringAsync(keyPair.publicKey);
                setFeedback("تم نسخ بصمة المفتاح العام للتشفير الطرفي.");
              }
            }}
            icon="key-outline"
            title="مفتاح التشفير الطرفي (E2EE)"
            subtitle={keyPair ? `${keyPair.publicKey.slice(0, 18)}...` : "غير متوفر"}
            right={<Ionicons name="copy-outline" size={18} color={colors.muted} />}
            last
          />
        </View>

        <Text style={[styles.sectionLabel, { color: colors.muted }]}>الشبكة والتخزين</Text>
        <View style={[styles.group, { backgroundColor: colors.panel, borderColor: colors.line }]}>
          <SettingRow colors={colors} onPress={() => router.push("/proxy")} icon="shield-checkmark-outline" title="الخادم والوسيط (Proxy)" subtitle={proxyEnabled ? "الوسيط مفعّل" : "اتصال مباشر"} right={<Ionicons name="chevron-back" size={18} color={colors.muted} />} />
          <SettingRow colors={colors} onPress={() => router.push("/storage")} icon="folder-open-outline" title="التخزين والوسائط المحلية" subtitle="إدارة الكاش ومسار Android/media" right={<Ionicons name="chevron-back" size={18} color={colors.muted} />} />
          <SettingRow
            colors={colors}
            icon="notifications-outline"
            title="تنبيهات الرسائل"
            subtitle="إشعارات داخل التطبيق"
            right={<Switch value={notifications} onValueChange={(v) => { setNotifications(v); void AsyncStorage.setItem(NOTIFICATIONS_KEY, String(v)); }} trackColor={{ false: colors.line, true: colors.mint }} thumbColor="#FFFFFF" />}
            last
          />
        </View>

        <Pressable onPress={() => void logout()} style={[styles.actionBtn, { borderColor: colors.line, backgroundColor: colors.panel }]}>
          <Ionicons name="log-out-outline" size={19} color={colors.danger} />
          <Text style={[styles.actionText, { color: colors.danger }]}>تسجيل الخروج</Text>
        </Pressable>

        <Pressable
          onPress={() => {
            Alert.alert("حذف الحساب نهائياً", "سيتم حذف حسابك من الخادم ومن هذا الجهاز نهائياً.", [
              { text: "إلغاء", style: "cancel" },
              { text: "حذف نهائي", style: "destructive", onPress: () => void deleteAccount() },
            ]);
          }}
          style={[styles.actionBtn, { borderColor: "#F1CACA", backgroundColor: "#FFF7F7", marginTop: 10 }]}
        >
          <Ionicons name="trash-outline" size={19} color={colors.danger} />
          <Text style={[styles.actionText, { color: colors.danger }]}>حذف الحساب</Text>
        </Pressable>

        <Text style={[styles.version, { color: colors.muted }]}>Wasel Chat · v1.2.0</Text>
      </ScrollView>

      {/* نافذة المظهر */}
      <Modal visible={themeOpen} transparent animationType="slide" onRequestClose={() => setThemeOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setThemeOpen(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: colors.panel }]} onPress={(e) => e.stopPropagation()}>
            <Text style={[styles.sheetTitle, { color: colors.ink }]}>اختيار المظهر</Text>
            {(["system", "light", "dark"] as ThemeMode[]).map((mode) => (
              <Pressable key={mode} onPress={() => { setThemeMode(mode); setThemeOpen(false); }} style={[styles.optionRow, { borderBottomColor: colors.line }]}>
                <Ionicons name={themeMode === mode ? "radio-button-on" : "radio-button-off"} size={20} color={colors.mintDeep} />
                <Text style={[styles.optionText, { color: colors.ink }]}>{themeLabels[mode]}</Text>
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>

      {/* نافذة الخلفيات */}
      <Modal visible={wallpaperOpen} transparent animationType="slide" onRequestClose={() => setWallpaperOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setWallpaperOpen(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: colors.panel }]} onPress={(e) => e.stopPropagation()}>
            <Text style={[styles.sheetTitle, { color: colors.ink }]}>خلفية شاشة المحادثة</Text>
            {CHAT_WALLPAPERS.map((w) => (
              <Pressable key={w.id} onPress={async () => { await saveChatWallpaper({ id: w.id }); setWallId(w.id); setWallpaperOpen(false); setFeedback("تم تغيير خلفية المحادثات."); }} style={[styles.optionRow, { borderBottomColor: colors.line }]}>
                <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: w.light, borderWidth: 1, borderColor: colors.line }} />
                <Text style={[styles.optionText, { color: colors.ink }]}>{w.label}</Text>
              </Pressable>
            ))}
            <Pressable
              onPress={async () => {
                const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
                if (!res.canceled && res.assets?.[0]) {
                  await saveChatWallpaper({ id: "custom", customUri: res.assets[0].uri });
                  setWallId("custom");
                  setWallpaperOpen(false);
                  setFeedback("تم تعيين صورة من المعرض كخلفية للمحادثات.");
                }
              }}
              style={[styles.optionRow, { borderBottomWidth: 0 }]}
            >
              <Ionicons name="image-outline" size={22} color={colors.mintDeep} />
              <Text style={[styles.optionText, { color: colors.mintDeep }]}>اختيار صورة من المعرض...</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* نافذة تعديل الملف الشخصي */}
      <Modal visible={editOpen} transparent animationType="fade" onRequestClose={() => setEditOpen(false)}>
        <Pressable style={styles.centerBackdrop} onPress={() => setEditOpen(false)}>
          <Pressable style={[styles.cardModal, { backgroundColor: colors.panel }]} onPress={(e) => e.stopPropagation()}>
            <Text style={[styles.sheetTitle, { color: colors.ink }]}>تعديل الملف الشخصي</Text>
            <TextInput value={newName} onChangeText={setNewName} placeholder="الاسم الظاهر" placeholderTextColor={colors.muted} style={[styles.input, { backgroundColor: colors.canvas, borderColor: colors.line, color: colors.ink }]} textAlign="right" />
            <TextInput value={newBio} onChangeText={setNewBio} placeholder="النبذة التعريفية (اختياري)" placeholderTextColor={colors.muted} style={[styles.input, { backgroundColor: colors.canvas, borderColor: colors.line, color: colors.ink }]} textAlign="right" />
            <Pressable onPress={async () => { if (newName.trim()) { await updateProfile({ displayName: newName.trim(), bio: newBio.trim() }); setFeedback("تم تحديث الملف الشخصي."); } setEditOpen(false); }} style={[styles.saveBtn, { backgroundColor: colors.mint }]}>
              <Text style={styles.saveBtnText}>حفظ</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* نافذة تغيير كلمة المرور */}
      <Modal visible={passOpen} transparent animationType="fade" onRequestClose={() => setPassOpen(false)}>
        <Pressable style={styles.centerBackdrop} onPress={() => setPassOpen(false)}>
          <Pressable style={[styles.cardModal, { backgroundColor: colors.panel }]} onPress={(e) => e.stopPropagation()}>
            <Text style={[styles.sheetTitle, { color: colors.ink }]}>تغيير كلمة المرور</Text>
            <TextInput value={currPass} onChangeText={setCurrPass} placeholder="كلمة المرور الحالية" placeholderTextColor={colors.muted} secureTextEntry style={[styles.input, { backgroundColor: colors.canvas, borderColor: colors.line, color: colors.ink }]} />
            <TextInput value={nextPass} onChangeText={setNextPass} placeholder="كلمة المرور الجديدة (6+ أحرف)" placeholderTextColor={colors.muted} secureTextEntry style={[styles.input, { backgroundColor: colors.canvas, borderColor: colors.line, color: colors.ink }]} />
            <Pressable
              onPress={async () => {
                try {
                  await changePassword(currPass, nextPass);
                  setCurrPass(""); setNextPass(""); setPassOpen(false);
                } catch (err) {
                  Alert.alert("خطأ", err instanceof Error ? err.message : "تعذر التغيير");
                }
              }}
              style={[styles.saveBtn, { backgroundColor: colors.mint }]}
            >
              <Text style={styles.saveBtnText}>تحديث كلمة المرور</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* نافذة المحظورين */}
      <Modal visible={blocksOpen} transparent animationType="slide" onRequestClose={() => setBlocksOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setBlocksOpen(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: colors.panel }]} onPress={(e) => e.stopPropagation()}>
            <Text style={[styles.sheetTitle, { color: colors.ink }]}>المستخدمون المحظورون</Text>
            {blockedUsers.length === 0 ? (
              <Text style={{ color: colors.muted, textAlign: "center", paddingVertical: 20 }}>لا يوجد مستخدمون محظورون</Text>
            ) : blockedUsers.map((b) => (
              <View key={b.id} style={[styles.optionRow, { borderBottomColor: colors.line, justifyContent: "space-between" }]}>
                <Pressable onPress={async () => { await apiRequest("/api/users/block", { method: "POST", body: JSON.stringify({ targetUserId: b.id, block: false }) }); setBlockedUsers((prev) => prev.filter((x) => x.id !== b.id)); }}>
                  <Text style={{ color: colors.mintDeep, fontWeight: "800", fontSize: 12 }}>إلغاء الحظر</Text>
                </Pressable>
                <Text style={{ color: colors.ink, fontWeight: "700" }}>{b.displayName} (@{b.username})</Text>
              </View>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
    </ScreenContainer>
  );
}

function SettingRow({ colors, icon, title, subtitle, right, last, onPress }: { colors: ReturnType<typeof useWaselColors>; icon: keyof typeof Ionicons.glyphMap; title: string; subtitle: string; right: ReactNode; last?: boolean; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.settingRow, { borderBottomColor: colors.line }, last && { borderBottomWidth: 0 }]}>
      <View style={[styles.settingIcon, { backgroundColor: colors.chipBg }]}><Ionicons name={icon} size={19} color={colors.ink} /></View>
      <View style={styles.settingCopy}>
        <Text style={[styles.settingTitle, { color: colors.ink }]}>{title}</Text>
        <Text style={[styles.settingSubtitle, { color: colors.muted }]} numberOfLines={1}>{subtitle}</Text>
      </View>
      {right}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 32 },
  title: { fontSize: 27, fontWeight: "800", textAlign: "right", paddingTop: 10, paddingBottom: 18 },
  profileCard: { padding: 16, borderRadius: 22, flexDirection: "row", alignItems: "center", gap: 12 },
  profileCopy: { flex: 1, alignItems: "flex-end" },
  profileName: { color: "#FFFFFF", fontSize: 17, fontWeight: "800" },
  profileHandle: { color: "#AFC0C3", fontSize: 11, marginTop: 4 },
  profileBio: { color: "#69E5C1", fontSize: 11, marginTop: 3 },
  editButton: { width: 34, height: 34, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  sectionLabel: { fontSize: 11, fontWeight: "800", marginTop: 22, marginBottom: 8, textAlign: "right" },
  group: { borderRadius: 22, borderWidth: 1, overflow: "hidden" },
  settingRow: { minHeight: 66, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, borderBottomWidth: 1, gap: 11 },
  settingIcon: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  settingCopy: { flex: 1, alignItems: "flex-end" },
  settingTitle: { fontSize: 13, fontWeight: "700" },
  settingSubtitle: { fontSize: 10, marginTop: 3 },
  actionBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 20, paddingVertical: 14, borderRadius: 16, borderWidth: 1 },
  actionText: { fontSize: 13, fontWeight: "800" },
  version: { fontSize: 10, textAlign: "center", marginTop: 20 },
  feedback: { flexDirection: "row", alignItems: "center", gap: 6, padding: 12, borderRadius: 14, marginBottom: 12 },
  feedbackText: { flex: 1, fontSize: 11, textAlign: "right" },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
  centerBackdrop: { flex: 1, justifyContent: "center", backgroundColor: "rgba(0,0,0,0.5)", padding: 20 },
  sheet: { borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, paddingBottom: 32 },
  cardModal: { borderRadius: 22, padding: 20 },
  sheetTitle: { fontSize: 18, fontWeight: "800", textAlign: "right", marginBottom: 12 },
  optionRow: { flexDirection: "row-reverse", alignItems: "center", gap: 12, paddingVertical: 14, borderBottomWidth: 1 },
  optionText: { flex: 1, fontSize: 14, fontWeight: "700", textAlign: "right" },
  input: { borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 12 },
  saveBtn: { borderRadius: 12, paddingVertical: 13, alignItems: "center" },
  saveBtnText: { color: "#10232B", fontWeight: "800" },
});
