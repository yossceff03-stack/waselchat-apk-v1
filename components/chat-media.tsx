import { Ionicons } from "@expo/vector-icons";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { VideoView, useVideoPlayer } from "expo-video";
import { useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";

import { useWaselColors } from "@/constants/wasel";
import type { CachedMessageRow } from "@/lib/storage/local-db";
import { formatBytes } from "@/lib/storage/media-files";

export function ExpandableText({ text, color, accent }: { text: string; color: string; accent: string }) {
  const [expanded, setExpanded] = useState(false);
  const isLong = text.length > 380 || text.split("\n").length > 8;
  const shown = !isLong || expanded ? text : `${text.slice(0, 360)}...`;

  return (
    <View>
      <Text style={{ color, fontSize: 14, lineHeight: 22, textAlign: "right" }}>{shown}</Text>
      {isLong ? (
        <Pressable onPress={() => setExpanded((v) => !v)} style={{ marginTop: 6, alignSelf: "flex-end" }}>
          <Text style={{ color: accent, fontSize: 12, fontWeight: "800" }}>
            {expanded ? "طي الرسالة ▲" : "قراءة المزيد ▼"}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function InlineAudioPlayer({ uri, isMusic, fileName, mine }: { uri: string; isMusic: boolean; fileName?: string | null; mine: boolean }) {
  const colors = useWaselColors();
  const player = useAudioPlayer(uri);
  const status = useAudioPlayerStatus(player);
  const textColor = mine ? "#FFFFFF" : colors.ink;
  const sec = Math.floor(status.currentTime || 0);
  const dur = Math.floor(status.duration || 0);
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

  return (
    <View style={styles.audioRow}>
      <Pressable
        onPress={() => (status.playing ? player.pause() : player.play())}
        style={[styles.playBtn, { backgroundColor: colors.mint }]}
      >
        <Ionicons name={status.playing ? "pause" : "play"} size={18} color="#10232B" />
      </Pressable>
      <View style={{ flex: 1, alignItems: "flex-end" }}>
        <Text style={{ color: textColor, fontSize: 12, fontWeight: "700" }} numberOfLines={1}>
          {isMusic ? `🎵 ${fileName || "مقطع صوتي"}` : "🎤 رسالة صوتية"}
        </Text>
        <Text style={{ color: mine ? "#B8C7CA" : colors.muted, fontSize: 10, marginTop: 2 }}>
          {fmt(sec)} / {dur > 0 ? fmt(dur) : "جاهز"}
        </Text>
      </View>
    </View>
  );
}

export function InlineVideoPlayer({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => { p.loop = false; });
  return <VideoView player={player} style={styles.videoBox} nativeControls contentFit="contain" />;
}

export function MessageMediaContent({
  item,
  mine,
  downloading,
  onDownload,
  onOpenImage,
  onOpenFile,
}: {
  item: CachedMessageRow;
  mine: boolean;
  downloading: boolean;
  onDownload: () => void;
  onOpenImage: (uri: string) => void;
  onOpenFile: (item: CachedMessageRow) => void;
}) {
  const colors = useWaselColors();
  const textColor = mine ? "#FFFFFF" : colors.ink;

  if (item.msgType === "text") {
    return <ExpandableText text={item.plaintext} color={textColor} accent={colors.mint} />;
  }

  if (!item.localUri) {
    return (
      <Pressable onPress={onDownload} disabled={downloading} style={[styles.downloadBox, { borderColor: colors.line }]}>
        {downloading ? <ActivityIndicator color={colors.mint} /> : <Ionicons name="cloud-download-outline" size={20} color={colors.mint} />}
        <View style={{ flex: 1, alignItems: "flex-end" }}>
          <Text style={{ color: textColor, fontSize: 12, fontWeight: "700" }} numberOfLines={1}>
            {item.fileName || "وسائط مشفرة"}
          </Text>
          <Text style={{ color: mine ? "#B8C7CA" : colors.muted, fontSize: 10 }}>
            {downloading ? "جاري التحميل وفك التشفير..." : `اضغط للتحميل والحفظ (${formatBytes(item.sizeBytes || 0)})`}
          </Text>
        </View>
      </Pressable>
    );
  }

  if (item.msgType === "image") {
    return (
      <Pressable onPress={() => onOpenImage(item.localUri!)}>
        <Image source={{ uri: item.localUri }} style={styles.imageThumb} resizeMode="cover" />
      </Pressable>
    );
  }

  if (item.msgType === "video") {
    return <InlineVideoPlayer uri={item.localUri} />;
  }

  if (item.msgType === "audio" || item.msgType === "music") {
    return <InlineAudioPlayer uri={item.localUri} isMusic={item.msgType === "music"} fileName={item.fileName} mine={mine} />;
  }

  return (
    <Pressable onPress={() => onOpenFile(item)} style={styles.fileRow}>
      <Ionicons name="document-text-outline" size={24} color={colors.mint} />
      <View style={{ flex: 1, alignItems: "flex-end" }}>
        <Text style={{ color: textColor, fontSize: 13, fontWeight: "700" }} numberOfLines={1}>
          {item.fileName || "مستند"}
        </Text>
        <Text style={{ color: mine ? "#B8C7CA" : colors.muted, fontSize: 10 }}>
          {formatBytes(item.sizeBytes || 0)} · اضغط للفتح
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  audioRow: { flexDirection: "row", alignItems: "center", gap: 10, minWidth: 200 },
  playBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  videoBox: { width: 220, height: 170, borderRadius: 14, backgroundColor: "#000000" },
  imageThumb: { width: 210, height: 210, borderRadius: 14 },
  fileRow: { flexDirection: "row", alignItems: "center", gap: 10, minWidth: 190 },
  downloadBox: { flexDirection: "row", alignItems: "center", gap: 10, minWidth: 200, padding: 8, borderRadius: 12, borderWidth: 1 },
});
