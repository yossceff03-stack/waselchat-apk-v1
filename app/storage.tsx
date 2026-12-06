import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useWaselColors } from "@/constants/wasel";
import { clearAllOfflineData } from "@/lib/storage/local-db";
import {
  clearMediaCategory,
  connectAndroidMediaFolder,
  disconnectAndroidMediaFolder,
  formatBytes,
  getLocalMediaStats,
  getSavedAndroidMediaFolder,
  MEDIA_DIRS,
  type MediaCategory,
} from "@/lib/storage/media-files";

export default function StorageScreen() {
  const colors = useWaselColors();
  const insets = useSafeAreaInsets();
  const [safUri, setSafUri] = useState<string | null>(null);
  const [stats, setStats] = useState({ imagesBytes: 0, videoBytes: 0, audioBytes: 0, musicBytes: 0, filesBytes: 0, totalBytes: 0 });

  const refresh = useCallback(async () => {
    const [s, saf] = await Promise.all([getLocalMediaStats(), getSavedAndroidMediaFolder()]);
    setStats(s);
    setSafUri(saf);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const confirmClear = (cat: MediaCategory, label: string) => {
    Alert.alert(`تنظيف ${label}`, "سيتم حذف الملفات المحفوظة في هذا القسم من ذاكرة الهاتف.", [
      { text: "إلغاء", style: "cancel" },
      { text: "حذف", style: "destructive", onPress: async () => { await clearMediaCategory(cat); await refresh(); } },
    ]);
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.canvas }]}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 12), borderBottomColor: colors.line }]}>
        <Pressable onPress={() => router.back()} style={styles.headerButton} hitSlop={8}>
          <Ionicons name="chevron-forward" size={24} color={colors.ink} />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={[styles.title, { color: colors.ink }]}>التخزين والوسائط المحلية</Text>
          <Text style={[styles.subtitle, { color: colors.muted }]}>إجمالي المساحة: {formatBytes(stats.totalBytes)}</Text>
        </View>
        <View style={styles.headerButton} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {Platform.OS === "android" ? (
          <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.line }]}>
            <Text style={[styles.rowTitle, { color: colors.ink }]}>مجلد الجهاز الظاهر (Android/media/com.waselchat.app)</Text>
            <Text style={[styles.rowDesc, { color: colors.muted }]}>
              {safUri ? "مرتبط: يتم نسخ الوسائط تلقائياً إلى المجلد المختار" : "غير مرتبط — اربطه لحفظ نسخة من الوسائط في Android/media"}
            </Text>
            <Pressable
              onPress={async () => {
                if (safUri) { await disconnectAndroidMediaFolder(); setSafUri(null); }
                else { const u = await connectAndroidMediaFolder(); setSafUri(u); }
              }}
              style={[styles.safBtn, { backgroundColor: safUri ? colors.chipBg : colors.mint }]}
            >
              <Text style={{ color: safUri ? colors.ink : "#10232B", fontSize: 12, fontWeight: "800" }}>
                {safUri ? "إلغاء ربط المجلد" : "ربط مجلد Android/media الآن"}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {(
          [
            { cat: "images", label: "الصور", bytes: stats.imagesBytes, path: MEDIA_DIRS.images },
            { cat: "video", label: "الفيديو", bytes: stats.videoBytes, path: MEDIA_DIRS.video },
            { cat: "audio", label: "الرسائل الصوتية", bytes: stats.audioBytes, path: MEDIA_DIRS.audio },
            { cat: "music", label: "الموسيقى والصوتيات", bytes: stats.musicBytes, path: MEDIA_DIRS.music },
            { cat: "files", label: "المستندات والملفات", bytes: stats.filesBytes, path: MEDIA_DIRS.files },
          ] as Array<{ cat: MediaCategory; label: string; bytes: number; path: string }>
        ).map((item) => (
          <View key={item.cat} style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.line }]}>
            <View style={styles.rowBetween}>
              <Pressable onPress={() => confirmClear(item.cat, item.label)}>
                <Text style={{ color: colors.danger, fontSize: 12, fontWeight: "800" }}>تنظيف</Text>
              </Pressable>
              <Text style={[styles.rowTitle, { color: colors.ink }]}>{item.label} · {formatBytes(item.bytes)}</Text>
            </View>
            <Text style={[styles.pathText, { color: colors.mintDeep }]} numberOfLines={1}>{item.path}</Text>
          </View>
        ))}

        <Pressable
          onPress={() => {
            Alert.alert("تصفير الكاش النصي المحلي", "سيتم مسح قاعدة بيانات المحادثات المؤقتة من الهاتف وإعادة مزامنتها من الخادم.", [
              { text: "إلغاء", style: "cancel" },
              { text: "تنظيف", style: "destructive", onPress: () => void clearAllOfflineData().then(() => Alert.alert("تم", "تم تنظيف الكاش المحلي.")) },
            ]);
          }}
          style={[styles.clearButton, { borderColor: "#F1CACA", backgroundColor: "#FFF7F7" }]}
        >
          <Ionicons name="trash-outline" size={19} color={colors.danger} />
          <Text style={{ color: colors.danger, fontSize: 12, fontWeight: "800" }}>تنظيف الكاش النصي (SQLite)</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 14, flexDirection: "row", alignItems: "center", borderBottomWidth: 1 },
  headerButton: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  headerCopy: { flex: 1, alignItems: "flex-end" },
  title: { fontSize: 18, fontWeight: "800" },
  subtitle: { fontSize: 11, marginTop: 3 },
  content: { padding: 20, gap: 12 },
  card: { borderRadius: 18, borderWidth: 1, padding: 16, alignItems: "flex-end" },
  rowBetween: { width: "100%", flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  rowTitle: { fontSize: 14, fontWeight: "800" },
  rowDesc: { fontSize: 11, marginTop: 4, textAlign: "right" },
  pathText: { fontSize: 10, marginTop: 4 },
  safBtn: { marginTop: 10, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12 },
  clearButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, marginTop: 8, paddingVertical: 13, borderRadius: 16, borderWidth: 1 },
});
