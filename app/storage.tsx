import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { waselColors } from "@/constants/wasel";

const CACHE_PREFIX = "wasel:cache:";

export default function StorageScreen() {
  const insets = useSafeAreaInsets();
  const [cacheCleared, setCacheCleared] = useState(false);

  const clearCache = () => {
    const removeCache = () => {
      void AsyncStorage.getAllKeys()
        .then((keys) => keys.filter((key) => key.startsWith(CACHE_PREFIX)))
        .then((keys) => AsyncStorage.multiRemove(keys))
        .then(() => setCacheCleared(true));
    };
    if (Platform.OS === "web") {
      if (globalThis.confirm("سيتم حذف الملفات المؤقتة فقط مع الحفاظ على مفاتيح التشفير والجلسة.")) removeCache();
      return;
    }
    Alert.alert("تنظيف الذاكرة المؤقتة", "سيتم حذف الملفات المؤقتة فقط مع الحفاظ على مفاتيح التشفير والجلسة.", [
      { text: "إلغاء", style: "cancel" },
      { text: "تنظيف", style: "destructive", onPress: removeCache },
    ]);
  };

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 12) }]}>
        <Pressable onPress={() => router.back()} style={styles.headerButton} hitSlop={8}>
          <Ionicons name="chevron-forward" size={24} color={waselColors.ink} />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.title}>التخزين والأمان</Text>
          <Text style={styles.subtitle}>التخزين المحلي ومفاتيح الجهاز</Text>
        </View>
        <View style={styles.headerButton} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.rowTitle}>مفاتيح التشفير الطرفي</Text>
          <Text style={styles.rowDesc}>محفوظة محلياً داخل مخزن الجهاز المشفر (SecureStore).</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.rowTitle}>الذاكرة المؤقتة</Text>
          <Text style={styles.rowDesc}>{cacheCleared ? "تم التنظيف بنجاح" : "بيانات تسريع الواجهة فقط"}</Text>
        </View>
        <Pressable onPress={clearCache} style={styles.clearButton}>
          <Ionicons name="trash-outline" size={19} color={waselColors.danger} />
          <Text style={styles.clearText}>تنظيف الذاكرة المؤقتة</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: waselColors.canvas },
  header: { paddingHorizontal: 16, paddingBottom: 14, flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: waselColors.line },
  headerButton: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  headerCopy: { flex: 1, alignItems: "flex-end" },
  title: { color: waselColors.ink, fontSize: 19, fontWeight: "800" },
  subtitle: { color: waselColors.muted, fontSize: 11, marginTop: 3 },
  content: { padding: 20, gap: 12 },
  card: { backgroundColor: waselColors.panel, borderRadius: 18, borderWidth: 1, borderColor: waselColors.line, padding: 16, alignItems: "flex-end" },
  rowTitle: { color: waselColors.ink, fontSize: 14, fontWeight: "800" },
  rowDesc: { color: waselColors.muted, fontSize: 11, marginTop: 4, textAlign: "right" },
  clearButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, marginTop: 12, paddingVertical: 13, borderRadius: 16, borderWidth: 1, borderColor: "#F1CACA", backgroundColor: "#FFF7F7" },
  clearText: { color: waselColors.danger, fontSize: 12, fontWeight: "800" },
});
