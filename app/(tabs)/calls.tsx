import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";

import { ScreenContainer } from "@/components/screen-container";
import { waselColors } from "@/constants/wasel";

export default function CallsScreen() {
  return (
    <ScreenContainer safeAreaClassName="bg-canvas" containerClassName="bg-canvas">
      <View style={styles.wrap}>
        <View style={styles.iconWrap}>
          <Ionicons name="call-outline" size={32} color={waselColors.mintDeep} />
        </View>
        <Text style={styles.title}>المكالمات</Text>
        <Text style={styles.body}>سيتم تفعيل المكالمات الصوتية والمرئية المشفرة عبر الخادم في الخطوة القادمة.</Text>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32 },
  iconWrap: { width: 68, height: 68, borderRadius: 24, backgroundColor: "#E9F9F3", alignItems: "center", justifyContent: "center", marginBottom: 14 },
  title: { color: waselColors.ink, fontSize: 22, fontWeight: "800" },
  body: { color: waselColors.muted, fontSize: 13, textAlign: "center", marginTop: 8, lineHeight: 20 },
});
