import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { Platform, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HapticTab } from "@/components/haptic-tab";
import { useWaselColors } from "@/constants/wasel";

export default function TabLayout() {
  const colors = useWaselColors();
  const insets = useSafeAreaInsets();
  const bottomPadding = Platform.OS === "web" ? 12 : Math.max(insets.bottom, 8);
  const tabBarHeight = 62 + bottomPadding;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.muted,
        tabBarButton: HapticTab,
        tabBarLabelStyle: styles.label,
        tabBarStyle: {
          paddingTop: 8,
          paddingBottom: bottomPadding,
          height: tabBarHeight,
          backgroundColor: colors.canvas,
          borderTopColor: colors.line,
          borderTopWidth: 1,
          elevation: 0,
        },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "المحادثات", tabBarIcon: ({ color, size }) => <Ionicons name="chatbubbles-outline" size={size ?? 22} color={color} /> }} />
      <Tabs.Screen name="status" options={{ title: "الحالات", tabBarIcon: ({ color, size }) => <Ionicons name="radio-outline" size={size ?? 22} color={color} /> }} />
      <Tabs.Screen name="calls" options={{ title: "المكالمات", tabBarIcon: ({ color, size }) => <Ionicons name="call-outline" size={size ?? 22} color={color} /> }} />
      <Tabs.Screen name="settings" options={{ title: "الإعدادات", tabBarIcon: ({ color, size }) => <Ionicons name="settings-outline" size={size ?? 22} color={color} /> }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 10, fontWeight: "700", marginTop: 2 },
});
