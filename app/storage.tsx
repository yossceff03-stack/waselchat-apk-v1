import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { waselColors } from "@/constants/wasel";
import {
  clearMediaCategory,
  formatBytes,
  getLocalMediaStats,
  MEDIA_DIRS,
  type MediaCategory,
} from "@/lib/storage/media-files";

export default function StorageScreen() {
  const insets = useSafeAreaInsets();
  const [stats, setStats] = useState({ imagesBytes: 0, audioBytes: 0, filesBytes: 0, totalBytes: 0 });

  const refresh = useCallback(async () => {
    const res = await getLocalMediaStats();
    setStats(res);
  }, []);

  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  const handleClear = (cat: MediaCategory, label: string) => {
    Alert.alert(`تنظيف ${label}`, `سيتم حذف ملفات ${label} المخزنة على الهاتف فقط، ولن تتأثر الرسائل النصية.`, [
      { text: "إلاء", style: "cancel" },
      {
        text: "تنظيف",
        style: "destructive",
        onPress: () => void clearMediaCategory(cat).then(refresh),
      },
    ]);
  };

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 12) }]}>
        <Pressable onPress={() => router.back()} style={styles.headerButton} hitSlop={8}>
          <Ionicons name="chevron-forward" size={24} color={waselColors.ink} />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.title}>التخزين والوسائط المحلية</Text>
          <Text style={styles.subtitle}>مسارات الجهاز الفعلية للعمل بدون اتصال</Text>
        </View>
        <View style={styles.headerButton} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.usageCard}>
          <Text style={styles.usageVal}>{formatBytes(stats.totalBytes)}</Text>
          <Text style={styles.usageLbl}>إجمالي مساحة الوسائط المحفوظة محلياً</Text>
        </View>

        <StorageRow title="الصور" size={formatBytes(stats.imagesBytes)} path={MEDIA_DIRS.images} onClear={() => handleClear("images", "الصور")} />
        <StorageRow title="الرسائل الصوتية" size={formatBytes(stats.audioBytes)} path={MEDIA_DIRS.audio} onClear={() => handleClear("audio", "الرسائل الصوتية")} />
        <StorageRow title="الملفات والمستندات" size={formatBytes(stats.filesBytes)} path={MEDIA_DIRS.files} onClear={() => handleClear("files", "الملفات")} />
      </ScrollView>
    </View>
  );
}

function StorageRow({ title, size, path, onClear }: { title: string; size: string; path: string; onClear: () => void }) {
  return (
    <View style={styles.card}>
      <View style={styles.rowTop}>
        <Pressable onPress={onClear} style={styles.clearChip}>
          <Text style={styles.clearChipText}>تنظيف</Text>
        </Pressable>
        <View style={{ flex: 1, alignItems: "flex-end" }}>
          <Text style={styles.rowTitle}>{title} · {size}</Text>
          <Text style={styles.rowPath} numberOfLines={1}>{path}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: waselColors.canvas },
  header: { paddingHorizontal: 16, paddingBottom: 14, flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: waselColors.line },
  headerButton: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  headerCopy: { flex: 1, alignItems: "flex-end" },
  title: { color: waselColors.ink, fontSize: 18, fontWeight: "800" },
  subtitle: { color: waselColors.muted, fontSize: 11, marginTop: 3 },
  content: { padding: 20, gap: 12 },
  usageCard: { borderRadius: 22, backgroundColor: waselColors.ink, padding: 20, alignItems: "flex-end", marginBottom: 6 },
  usageVal: { color: "#FFFFFF", fontSize: 28, fontWeight: "800" },
  usageLbl: { color: "#AFC0C3", fontSize: 12, marginTop: 4 },
  card: { backgroundColor: waselColors.panel, borderRadius: 18, borderWidth: 1, borderColor: waselColors.line, padding: 16 },
  rowTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  clearChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: "#FFF2F2", borderWidth: 1, borderColor: "#F1CACA" },
  clearChipText: { color: waselColors.danger, fontSize: 11, fontWeight: "800" },
  rowTitle: { color: waselColors.ink, fontSize: 14, fontWeight: "800" },
  rowPath: { color: waselColors.muted, fontSize: 10, marginTop: 4 },
});
