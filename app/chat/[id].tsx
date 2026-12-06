import { Ionicons } from "@expo/vector-icons";
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import * as Sharing from "expo-sharing";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/avatar";
import { waselColors, type ChatMember, type EncryptedMessage, type MessageKind } from "@/constants/wasel";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { decryptPayload } from "@/lib/crypto/e2ee";
import { getSocket } from "@/lib/socket";
import {
  enqueueOutbox,
  getCachedChats,
  getCachedMessages,
  updateMessagesReceiptByServerIds,
  upsertCachedMessage,
  type CachedMessageRow,
} from "@/lib/storage/local-db";
import { categoryFromMsgType, copyPickedFileLocally, formatBytes } from "@/lib/storage/media-files";
import { downloadAndDecryptMedia, flushOutbox } from "@/lib/sync";

function VoicePlayerBubble({ uri, mine }: { uri: string; mine: boolean }) {
  const player = useAudioPlayer(uri);
  const status = useAudioPlayerStatus(player);

  const toggle = () => {
    if (status.playing) {
      player.pause();
    } else {
      if (status.duration > 0 && status.currentTime >= status.duration - 0.1) {
        void player.seekTo(0);
      }
      player.play();
    }
  };

  const secs = Math.floor(status.playing ? status.currentTime : status.duration || 0);
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;

  return (
    <Pressable onPress={toggle} style={styles.voiceRow}>
      <View style={[styles.playBtn, { backgroundColor: mine ? waselColors.mint : waselColors.ink }]}>
        <Ionicons name={status.playing ? "pause" : "play"} size={16} color={mine ? waselColors.ink : "#FFFFFF"} />
      </View>
      <Text style={[styles.voiceTime, mine ? styles.mineText : styles.theirText]}>
        {mins}:{rem < 10 ? `0${rem}` : rem} · رسالة صوتية
      </Text>
    </Pressable>
  );
}

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const convId = Number(id);
  const insets = useSafeAreaInsets();
  const { user, keyPair } = useAuth();

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder);

  const [members, setMembers] = useState<ChatMember[]>([]);
  const [messages, setMessages] = useState<CachedMessageRow[]>([]);
  const [draft, setDraft] = useState("");
  const [peerTyping, setPeerTyping] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listRef = useRef<FlatList<CachedMessageRow>>(null);

  const refreshLocal = useCallback(async () => {
    const rows = await getCachedMessages(convId);
    setMessages(rows);
  }, [convId]);

  const cacheServerMessage = useCallback(
    async (msg: EncryptedMessage) => {
      if (!user) return;
      const dec = decryptPayload(msg, user.id, keyPair);
      const localId = msg.clientMsgId || `srv_${msg.id}`;
      await upsertCachedMessage({
        localId,
        serverId: msg.id,
        conversationId: msg.conversationId,
        senderId: msg.senderId,
        msgType: (msg.msgType || dec.type || "text") as MessageKind,
        plaintext: dec.text,
        mediaId: dec.mediaId || msg.mediaId || null,
        fileName: dec.fileName || null,
        mimeType: dec.mimeType || null,
        sizeBytes: dec.sizeBytes || null,
        durationMs: dec.durationMs || null,
        fileKey: dec.fileKey || null,
        fileNonce: dec.fileNonce || null,
        localUri: null,
        status: msg.readAt ? "read" : msg.deliveredAt ? "delivered" : "sent",
        createdAt: String(msg.createdAt),
      });
    },
    [keyPair, user],
  );

  const loadChat = useCallback(async () => {
    if (!Number.isInteger(convId) || convId <= 0) return;
    await refreshLocal();

    const cachedChatList = await getCachedChats();
    const cachedChat = cachedChatList.find((c) => c.id === convId);
    if (cachedChat && members.length === 0 && user) {
      setMembers([
        { id: user.id, username: user.username, displayName: user.displayName, publicKey: user.publicKey, avatarColor: user.avatarColor },
        { id: cachedChat.peerId, username: cachedChat.peerUsername, displayName: cachedChat.peerName, publicKey: cachedChat.peerPublicKey, avatarColor: cachedChat.peerAvatarColor, online: cachedChat.peerOnline === 1 },
      ]);
    }

    try {
      await flushOutbox(keyPair);
      const res = await apiRequest<{ chat: { id: number; members: ChatMember[] }; messages: EncryptedMessage[] }>(`/api/chats/${convId}`);
      setMembers(res.chat.members);
      for (const m of res.messages) {
        await cacheServerMessage(m);
      }
      await refreshLocal();
      await apiRequest(`/api/chats/${convId}/receipt`, {
        method: "POST",
        body: JSON.stringify({ type: "read" }),
      }).catch(() => {});
    } catch {
      // العمل بالكاش المحلي في وضع عدم الاتصال
    }
  }, [cacheServerMessage, convId, keyPair, members.length, refreshLocal, user]);

  useEffect(() => {
    void loadChat();
  }, [loadChat]);

  useEffect(() => {
    const sock = getSocket();
    if (!sock) return;

    const onMessage = async (msg: EncryptedMessage) => {
      if (msg.conversationId !== convId) return;
      await cacheServerMessage(msg);
      await refreshLocal();
      if (msg.senderId !== user?.id) {
        void apiRequest(`/api/chats/${convId}/receipt`, {
          method: "POST",
          body: JSON.stringify({ type: "read" }),
        }).catch(() => {});
      }
    };

    const onReceipt = async (ev: { conversationId: number; type: "delivered" | "read"; messageIds: number[] }) => {
      if (ev.conversationId !== convId) return;
      await updateMessagesReceiptByServerIds(ev.messageIds, ev.type);
      await refreshLocal();
    };

    const onTyping = (ev: { conversationId: number; userId: number; typing: boolean }) => {
      if (ev.conversationId === convId && ev.userId !== user?.id) setPeerTyping(ev.typing);
    };

    sock.on("message:new", onMessage);
    sock.on("message:receipt", onReceipt);
    sock.on("typing:update", onTyping);
    return () => {
      sock.off("message:new", onMessage);
      sock.off("message:receipt", onReceipt);
      sock.off("typing:update", onTyping);
    };
  }, [cacheServerMessage, convId, refreshLocal, user?.id]);

  const peer = useMemo(() => members.find((m) => m.id !== user?.id) ?? members[0], [members, user?.id]);

  const queueAndSend = async (params: {
    msgType: MessageKind;
    plaintext: string;
    localUri?: string | null;
    fileName?: string | null;
    mimeType?: string | null;
    sizeBytes?: number | null;
    durationMs?: number | null;
  }) => {
    if (!user || members.length === 0) return;
    const localId = `loc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const now = new Date().toISOString();

    await upsertCachedMessage({
      localId,
      serverId: null,
      conversationId: convId,
      senderId: user.id,
      msgType: params.msgType,
      plaintext: params.plaintext,
      mediaId: null,
      fileName: params.fileName ?? null,
      mimeType: params.mimeType ?? null,
      sizeBytes: params.sizeBytes ?? null,
      durationMs: params.durationMs ?? null,
      fileKey: null,
      fileNonce: null,
      localUri: params.localUri ?? null,
      status: "pending",
      createdAt: now,
    });

    await enqueueOutbox({
      localId,
      conversationId: convId,
      msgType: params.msgType,
      plaintext: params.plaintext,
      localUri: params.localUri ?? null,
      fileName: params.fileName ?? null,
      mimeType: params.mimeType ?? null,
      sizeBytes: params.sizeBytes ?? null,
      durationMs: params.durationMs ?? null,
      membersJson: JSON.stringify(members),
      createdAt: now,
    });

    await refreshLocal();
    await flushOutbox(keyPair);
    await refreshLocal();
  };

  const sendText = async () => {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    getSocket()?.emit("typing:update", { conversationId: convId, typing: false });
    await queueAndSend({ msgType: "text", plaintext: text });
  };

  const pickImage = async () => {
    setAttachOpen(false);
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.75 });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    const name = asset.fileName || `img_${Date.now()}.jpg`;
    const localUri = await copyPickedFileLocally({ id: String(Date.now()), category: "images", fileName: name, sourceUri: asset.uri });
    await queueAndSend({ msgType: "image", plaintext: "صورة", localUri, fileName: name, mimeType: asset.mimeType || "image/jpeg", sizeBytes: asset.fileSize || 0 });
  };

  const pickFile = async () => {
    setAttachOpen(false);
    const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    if (asset.size && asset.size > 10 * 1024 * 1024) {
      Alert.alert("الملف كبير جداً", "الحد الأقصى حالياً 10 ميجابايت.");
      return;
    }
    const localUri = await copyPickedFileLocally({ id: String(Date.now()), category: "files", fileName: asset.name, sourceUri: asset.uri });
    await queueAndSend({ msgType: "file", plaintext: asset.name, localUri, fileName: asset.name, mimeType: asset.mimeType || "application/octet-stream", sizeBytes: asset.size || 0 });
  };

  const toggleVoiceRecording = async () => {
    if (recorderState.isRecording) {
      await recorder.stop();
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
      const uri = recorder.uri;
      if (!uri) return;
      const name = `voice_${Date.now()}.m4a`;
      const localUri = await copyPickedFileLocally({ id: String(Date.now()), category: "audio", fileName: name, sourceUri: uri });
      await queueAndSend({ msgType: "audio", plaintext: "رسالة صوتية", localUri, fileName: name, mimeType: "audio/mp4", durationMs: recorderState.durationMillis });
      return;
    }

    const perm = await AudioModule.requestRecordingPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("صلاحية الميكروفون", "يرجى السماح بالوصول للميكروفون لتسجيل رسالة صوتية.");
      return;
    }
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
  };

  const handleDownloadMedia = async (item: CachedMessageRow) => {
    if (!item.mediaId || !item.fileKey || !item.fileNonce || item.msgType === "text") return;
    setDownloadingId(item.localId);
    try {
      const uri = await downloadAndDecryptMedia({
        localId: item.localId,
        mediaId: item.mediaId,
        msgType: item.msgType,
        fileName: item.fileName || "media.bin",
        fileKey: item.fileKey,
        fileNonce: item.fileNonce,
      });
      await refreshLocal();
      if (item.msgType === "file" && uri && (await Sharing.isAvailableAsync())) {
        await Sharing.shareAsync(uri, { mimeType: item.mimeType || undefined });
      }
    } catch {
      Alert.alert("تعذر التحميل", "تأكد من اتصالك بالإنترنت لتنزيل الملف المشفر.");
    } finally {
      setDownloadingId(null);
    }
  };

  const renderStatusIcon = (status: CachedMessageRow["status"]) => {
    if (status === "pending") return <Ionicons name="time-outline" size={13} color="#A8B8BA" />;
    if (status === "sent") return <Ionicons name="checkmark" size={14} color="#A8B8BA" />;
    if (status === "delivered") return <Ionicons name="checkmark-done" size={14} color="#A8B8BA" />;
    return <Ionicons name="checkmark-done" size={14} color={waselColors.mint} />;
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 12) }]}>
        <Pressable onPress={() => router.back()} style={styles.headerIcon} hitSlop={8}>
          <Ionicons name="chevron-forward" size={24} color={waselColors.ink} />
        </Pressable>
        <View style={styles.personHeader}>
          <Avatar initials={(peer?.displayName || "و").slice(0, 1)} color={peer?.avatarColor || waselColors.mint} size={42} online={peer?.online} />
          <View style={styles.personCopy}>
            <Text style={styles.personName}>{peer?.displayName || "محادثة"}</Text>
            <Text style={styles.personStatus}>
              {peerTyping ? "يكتب الآن..." : peer?.online ? "متصل الآن" : `@${peer?.username ?? ""}`}
            </Text>
          </View>
        </View>
      </View>

      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(item) => item.localId}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.messagesList}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
        renderItem={({ item }) => {
          const mine = item.senderId === user?.id;
          const time = new Date(item.createdAt).toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit" });
          return (
            <View style={[styles.messageLine, mine ? styles.mineLine : styles.theirLine]}>
              <View style={[styles.bubble, mine ? styles.mineBubble : styles.theirBubble]}>
                {item.msgType === "image" ? (
                  item.localUri ? (
                    <Image source={{ uri: item.localUri }} style={styles.mediaImage} resizeMode="cover" />
                  ) : (
                    <Pressable onPress={() => void handleDownloadMedia(item)} style={styles.downloadBox}>
                      {downloadingId === item.localId ? <ActivityIndicator color={waselColors.mintDeep} /> : <Ionicons name="cloud-download-outline" size={22} color={waselColors.mintDeep} />}
                      <Text style={mine ? styles.mineText : styles.theirText}>تحميل الصورة المشفرة</Text>
                    </Pressable>
                  )
                ) : item.msgType === "audio" ? (
                  item.localUri ? (
                    <VoicePlayerBubble uri={item.localUri} mine={mine} />
                  ) : (
                    <Pressable onPress={() => void handleDownloadMedia(item)} style={styles.downloadBox}>
                      {downloadingId === item.localId ? <ActivityIndicator color={waselColors.mintDeep} /> : <Ionicons name="cloud-download-outline" size={20} color={waselColors.mintDeep} />}
                      <Text style={mine ? styles.mineText : styles.theirText}>تنزيل الصوت</Text>
                    </Pressable>
                  )
                ) : item.msgType === "file" ? (
                  <Pressable
                    onPress={async () => {
                      if (item.localUri && (await Sharing.isAvailableAsync())) {
                        await Sharing.shareAsync(item.localUri, { mimeType: item.mimeType || undefined });
                      } else {
                        await handleDownloadMedia(item);
                      }
                    }}
                    style={styles.fileRow}
                  >
                    <Ionicons name={item.localUri ? "document-text" : "cloud-download-outline"} size={22} color={mine ? waselColors.mint : waselColors.ink} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.messageText, mine ? styles.mineText : styles.theirText]} numberOfLines={1}>
                        {item.fileName || "ملف مرفق"}
                      </Text>
                      <Text style={mine ? styles.mineTime : styles.theirTime}>
                        {item.sizeBytes ? formatBytes(item.sizeBytes) : ""} {item.localUri ? "· محفوظ محلياً" : "· اضغط للتنزيل"}
                      </Text>
                    </View>
                  </Pressable>
                ) : (
                  <Text style={[styles.messageText, mine ? styles.mineText : styles.theirText]}>{item.plaintext}</Text>
                )}
                <View style={styles.messageMeta}>
                  <Text style={[styles.messageTime, mine ? styles.mineTime : styles.theirTime]}>{time}</Text>
                  {mine ? renderStatusIcon(item.status) : null}
                </View>
              </View>
            </View>
          );
        }}
      />

      {attachOpen ? (
        <View style={styles.attachBar}>
          <Pressable onPress={() => void pickImage()} style={styles.attachOption}>
            <Ionicons name="image-outline" size={20} color={waselColors.ink} />
            <Text style={styles.attachLabel}>صورة</Text>
          </Pressable>
          <Pressable onPress={() => void pickFile()} style={styles.attachOption}>
            <Ionicons name="document-attach-outline" size={20} color={waselColors.ink} />
            <Text style={styles.attachLabel}>ملف / مستند</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={[styles.composerArea, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        <View style={styles.composer}>
          <Pressable onPress={() => setAttachOpen((v) => !v)} style={styles.attachButton} hitSlop={8}>
            <Ionicons name={attachOpen ? "close" : "add"} size={22} color={waselColors.ink} />
          </Pressable>
          <TextInput
            value={draft}
            onChangeText={(text) => {
              setDraft(text);
              const sock = getSocket();
              if (!sock) return;
              sock.emit("typing:update", { conversationId: convId, typing: text.trim().length > 0 });
              if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
              typingTimerRef.current = setTimeout(() => sock.emit("typing:update", { conversationId: convId, typing: false }), 2000);
            }}
            placeholder={recorderState.isRecording ? "جاري تسجيل الصوت..." : "اكتب رسالة..."}
            placeholderTextColor={waselColors.muted}
            style={styles.input}
            textAlign="right"
            multiline
            editable={!recorderState.isRecording}
            maxLength={2000}
          />
          {draft.trim() ? (
            <Pressable onPress={() => void sendText()} style={styles.sendButton} hitSlop={8}>
              <Ionicons name="arrow-up" size={21} color={waselColors.ink} />
            </Pressable>
          ) : (
            <Pressable
              onPress={() => void toggleVoiceRecording()}
              style={[styles.sendButton, recorderState.isRecording && styles.recordingBtn]}
              hitSlop={8}
            >
              <Ionicons name={recorderState.isRecording ? "stop" : "mic-outline"} size={20} color={recorderState.isRecording ? "#FFFFFF" : waselColors.ink} />
            </Pressable>
          )}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: waselColors.canvas },
  header: { paddingHorizontal: 16, paddingBottom: 12, flexDirection: "row", alignItems: "center", backgroundColor: waselColors.canvas, borderBottomWidth: 1, borderBottomColor: waselColors.line },
  headerIcon: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  personHeader: { flex: 1, flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 10 },
  personCopy: { alignItems: "flex-end" },
  personName: { color: waselColors.ink, fontSize: 15, fontWeight: "800" },
  personStatus: { color: waselColors.mintDeep, fontSize: 11, marginTop: 3 },
  messagesList: { paddingHorizontal: 16, paddingVertical: 14, gap: 6 },
  messageLine: { flexDirection: "row", marginVertical: 3 },
  mineLine: { justifyContent: "flex-start" },
  theirLine: { justifyContent: "flex-end" },
  bubble: { maxWidth: "82%", borderRadius: 19, paddingHorizontal: 13, paddingTop: 10, paddingBottom: 7 },
  mineBubble: { backgroundColor: waselColors.ink, borderBottomLeftRadius: 5 },
  theirBubble: { backgroundColor: waselColors.panel, borderWidth: 1, borderColor: waselColors.line, borderBottomRightRadius: 5 },
  messageText: { fontSize: 14, lineHeight: 22, textAlign: "right" },
  mineText: { color: "#FFFFFF" },
  theirText: { color: waselColors.ink },
  messageMeta: { flexDirection: "row", justifyContent: "flex-start", alignItems: "center", gap: 4, marginTop: 4 },
  messageTime: { fontSize: 9 },
  mineTime: { color: "#A8B8BA" },
  theirTime: { color: waselColors.muted },
  mediaImage: { width: 220, height: 220, borderRadius: 14, marginBottom: 4 },
  downloadBox: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 },
  voiceRow: { flexDirection: "row", alignItems: "center", gap: 10, minWidth: 170, paddingVertical: 4 },
  playBtn: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  voiceTime: { fontSize: 12, fontWeight: "700" },
  fileRow: { flexDirection: "row", alignItems: "center", gap: 10, minWidth: 180 },
  attachBar: { flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: waselColors.panel, borderTopWidth: 1, borderTopColor: waselColors.line },
  attachOption: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 10, borderRadius: 14, backgroundColor: waselColors.canvas, borderWidth: 1, borderColor: waselColors.line },
  attachLabel: { color: waselColors.ink, fontSize: 13, fontWeight: "700" },
  composerArea: { paddingHorizontal: 14, paddingTop: 9, backgroundColor: waselColors.canvas },
  composer: { minHeight: 50, maxHeight: 120, borderRadius: 19, borderWidth: 1, borderColor: waselColors.line, backgroundColor: waselColors.panel, flexDirection: "row", alignItems: "flex-end", padding: 5, gap: 5 },
  attachButton: { width: 38, height: 38, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#EFF3F1" },
  input: { flex: 1, color: waselColors.ink, fontSize: 14, lineHeight: 20, maxHeight: 96, paddingHorizontal: 8, paddingVertical: 8 },
  sendButton: { width: 38, height: 38, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: waselColors.mint },
  recordingBtn: { backgroundColor: waselColors.danger },
});
