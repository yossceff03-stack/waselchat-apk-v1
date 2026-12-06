import { StyleSheet, Text, View } from "react-native";
import { useWaselColors } from "@/constants/wasel";

type AvatarProps = {
  initials: string;
  color: string;
  size?: number;
  online?: boolean;
  ring?: boolean;
};

export function Avatar({ initials, color, size = 52, online, ring = false }: AvatarProps) {
  const colors = useWaselColors();
  const fontSize = size < 44 ? 15 : size < 58 ? 19 : 24;

  return (
    <View style={[styles.wrap, { width: size, height: size }, ring && { borderWidth: 2, borderColor: colors.mint, borderRadius: 100, padding: 2 }]}>
      <View style={[styles.face, { width: size, height: size, borderRadius: size / 2, backgroundColor: color }]}>
        <Text style={[styles.initials, { fontSize }]}>{initials}</Text>
      </View>
      {online ? (
        <View
          style={[
            styles.online,
            {
              width: Math.max(10, size * 0.24),
              height: Math.max(10, size * 0.24),
              borderRadius: size,
              borderColor: colors.canvas,
              backgroundColor: colors.mintDeep,
            },
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "relative", alignItems: "center", justifyContent: "center" },
  face: { alignItems: "center", justifyContent: "center" },
  initials: { color: "#10232B", fontWeight: "700" },
  online: { position: "absolute", right: -1, bottom: 0, borderWidth: 2 },
});
