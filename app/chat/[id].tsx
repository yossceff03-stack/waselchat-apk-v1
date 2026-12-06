import { Ionicons } from "@expo/vector-icons";
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import * as Clipboard from "expo-clipboard";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import * as Sharing from "expo-sharing";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  ImageBackground,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/avatar";
import { MessageMediaContent } from "@/components/chat-media";
import { CHAT_WALLPAPERS, useWaselColors, type ChatMember, type EncryptedMessage, type MessageKind } from "@/constants/wasel";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { decryptPayload } from "@/lib/crypto/e2ee";
import { getSocket } from "@/lib/socket";
import {
  deleteCachedMessage,
  deleteCachedMessageByServerId,
  enqueueOutbox,
  getCachedChats,
  getCachedMessages,
  updateMessagesReceiptByServerIds,
  upsertCachedMessage,
  type CachedMessageRow,
} from "@/lib/storage/local-db";
import {
  categoryFromMsgType,
  copyPickedFileLocally,
  exportLocalFileToAndroidMedia,
  fileExists,
  getChatWallpaper,
  type WallpaperSetting,
} from "@/lib/storage/media-files";
import { downloadAndDecryptMedia, flushOutbox } from "@/lib/sync";
import { useThemeContext } from "@/lib/theme-provider";

export default function ChatScreen() {
  const colors = useWaselColors();
  const { colorScheme } = useThemeContext();
  const { id } = useLocalSearchParams<{ id: string }>();
  const convId = Number(id);
  const insets = useSafeAreaInsets();
  const { user, keyPair } = useAuth();

  const [members, setMembers] = useState<ChatMember[]>([]);
  const [messages, setMessages] = useState<CachedMessageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [peerTyping, setPeerTyping] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [fullImageUri, setFullImageUri] = useState<string | null>(null);
  const [selectedMsg, setSelectedMsg] = useState<CachedMessageRow | null>(null);
  const [replyTo, setReplyTo] = useState<CachedMessageRow | null>(null);
  const [wallpaper, setWallpaper] = useState<WallpaperSetting>({ id: "default" });

  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recState = useAudioRecorderState(recorder);

  useEffect(() => {
    void getChatWallpaper().then(setWallpaper);
  }, []);

  const refreshLocalMessages = useCallback(async () => {
    if (!Number.isInteger(convId) || convId <= 0) return;
    const cached = await getCachedMessages(convId);
    setMessages(cached);
    setLoading(false);
  }, [convId]);

  const syncWithServer = useCallback(async () => {
    if (!Number.isInteger(convId) || convId <= 0 || !user) return;
    const cachedList = await getCachedChats();
    const localChat = cachedList.find((c) => c.id === convId);
    if (localChat && members.length === 0) {
      setMembers([{
        id: localChat.peerId,
        username: localChat.peerUsername,
        displayName: localChat.peerName,
        publicKey: localChat.peerPublicKey,
        avatarColor: localChat.peerAvatarColor,
        online: localChat.peerOnline === 1,
      }]);
    }

    try {
      await flushOutbox(keyPair);
      const res = await apiRequest<{ chat: { id: number; members: ChatMember[] }; messages: EncryptedMessage[] }>(`/api/chats/${convId}`);
      setMembers(res.chat.members);

      const existing = await getCachedMessages(convId);
      const byServerId = new Map(existing.filter((e) => e.serverId).map((e) => [e.serverId!, e]));

      for (const m of res.messages) {
        const localMatch = byServerId.get(m.id);
        const dec = decryptPayload(m, user.id, keyPair);
        const localId = m.clientMsgId || localMatch?.localId || `srv_${m.id}`;
        let localUri = localMatch?.localUri ?? null;
        if (localUri && !(await fileExists(localUri))) localUri = null;

        await upsertCachedMessage({
          localId,
          serverId: m.id,
          conversationId: m.conversationId,
          senderId: m.senderId,
          msgType: dec.type || m.msgType || "text",
          plaintext: dec.text,
          mediaId: dec.mediaId || m.mediaId || null,
          fileName: dec.fileName || null,
          mimeType: dec.mimeType || null,
          sizeBytes: dec.sizeBytes || null,
          durationMs: dec.durationMs || null,
          fileKey: dec.fileKey || null,
          fileNonce: dec.fileNonce || null,
          localUri,
          replyToId: m.replyToId || null,
          replyToText: dec.replyToText || null,
          status: m.readAt ? "read" : m.deliveredAt ? "delivered" : "sent",
          createdAt: m.createdAt,
        });
      }

      await apiRequest(`/api/chats/${convId}/receipt`, { method: "POST", body: JSON.stringify({ type: "read" }) }).catch(() => {});
      await refreshLocalMessages();
    } catch {
      await refreshLocalMessages();
    }
  }, [convId, keyPair, members.length, refreshLocalMessages, user]);

  useEffect(() => {
    void refreshLocalMessages().then(() => void syncWithServer());
  }, [refreshLocalMessages, syncWithServer]);

  useEffect(() => {
    const sock = getSocket();
    if (!sock || !user) return;
    const onMessage = async (msg: EncryptedMessage) => {
      if (msg.conversationId !== convId) return;
      const dec = decryptPayload(msg, user.id, keyPair);
      await upsertCachedMessage({
        localId: msg.clientMsgId || `srv_${msg.id}`,
        serverId: msg.id,
        conversationId: msg.conversationId,
        senderId: msg.senderId,
        msgType: dec.type || msg.msgType || "text",
        plaintext: dec.text,
        mediaId: dec.mediaId || msg.mediaId || null,
        fileName: dec.fileName || null,
        mimeType: dec.mimeType || null,
        sizeBytes: dec.sizeBytes || null,
        durationMs: dec.durationMs || null,
        fileKey: dec.fileKey || null,
        fileNonce: dec.fileNonce || null,
        localUri: null,
        replyToId: msg.replyToId || null,
        replyToText: dec.replyToText || null,
        status: msg.readAt ? "read" : msg.deliveredAt ? "delivered" : "sent",
        createdAt: msg.createdAt,
      });
      await refreshLocalMessages();
      if (msg.senderId !== user.id) {
        void apiRequest(`/api/chats/${convId}/receipt`, { method: "POST", body: JSON.stringify({ type: "read" }) }).catch(() => {});
      }
    };
    const onReceipt = async (ev: { conversationId: number; type: "delivered" | "read"; messageIds: number[] }) => {
      if (ev.conversationId !== convId) return;
      await updateMessagesReceiptByServerIds(ev.messageIds, ev.type);
      await refreshLocalMessages();
    };
    const onDelete = async (ev: { conversationId: number; messageId: number }) => {
      if (ev.conversationId !== convId) return;
      await deleteCachedMessageByServerId(ev.messageId);
      await refreshLocalMessages();
    };
    const onTyping = (ev: { conversationId: number; userId: number; typing: boolean }) => {
      if (ev.conversationId === convId && ev.userId !== user.id) setPeerTyping(ev.typing);
    };

    sock.on("message:new", onMessage);
    sock.on("message:receipt", onReceipt);
    sock.on("message:delete", onDelete);
    sock.on("typing:update", onTyping);
    return () => {
      sock.off("message:new", onMessage);
      sock.off("message:receipt", onReceipt);
      sock.off("message:delete", onDelete);
      sock.off("typing:update", onTyping);
    };
  }, [convId, keyPair, refreshLocalMessages, user]);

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
    const replyPreview = replyTo ? (replyTo.msgType === "text" ? replyTo.plaintext.slice(0, 80) : `[${replyTo.fileName || replyTo.msgType}]`) : null;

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
      replyToId: replyTo?.serverId ?? null,
      replyToText: replyPreview,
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
      replyToId: replyTo?.serverId ?? null,
      replyToText: replyPreview,
      membersJson: JSON.stringify(members),
      createdAt: now,
    });

    setReplyTo(null);
    await refreshLocalMessages();
    const sent = await flushOutbox(keyPair);
    if (sent > 0) await refreshLocalMessages();
  };

  const sendText = async () => {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    getSocket()?.emit("typing:update", { conversationId: convId, typing: false });
    await queueAndSend({ msgType: "text", plaintext: text });
  };

  const pickImageOrVideo = async () => {
    setAttachOpen(false);
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images", "videos"], quality: 0.75 });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    const kind: MessageKind = asset.type === "video" ? "video" : "image";
    const fileName = asset.fileName || (kind === "video" ? `vid_${Date.now()}.mp4` : `img_${Date.now()}.jpg`);
    const localUri = await copyPickedFileLocally({
      id: String(Date.now()),
      category: categoryFromMsgType(kind),
      fileName,
      sourceUri: asset.uri,
    });
    await queueAndSend({
      msgType: kind,
      plaintext: kind === "video" ? "🎬 فيديو" : "📷 صورة",
      localUri,
      fileName,
      mimeType: asset.mimeType || (kind === "video" ? "video/mp4" : "image/jpeg"),
      sizeBytes: asset.fileSize || 0,
    });
  };

  const pickDocumentOrMusic = async (musicOnly: boolean) => {
    setAttachOpen(false);
    const res = await DocumentPicker.getDocumentAsync({
      type: musicOnly ? ["audio/*"] : ["*/*"],
      copyToCacheDirectory: true,
    });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    const isAudio = musicOnly || (asset.mimeType || "").startsWith("audio/");
    const kind: MessageKind = isAudio ? "music" : "file";
    const localUri = await copyPickedFileLocally({
      id: String(Date.now()),
      category: categoryFromMsgType(kind),
      fileName: asset.name,
      sourceUri: asset.uri,
    });
    await queueAndSend({
      msgType: kind,
      plaintext: asset.name,
      localUri,
      fileName: asset.name,
      mimeType: asset.mimeType || "application/octet-stream",
      sizeBytes: asset.size || 0,
    });
  };

  const toggleVoiceRecording = async () => {
    if (recState.isRecording) {
      await recorder.stop();
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
      const uri = recorder.uri;
      if (uri) {
        const fileName = `voice_${Date.now()}.m4a`;
        const localUri = await copyPickedFileLocally({
          id: String(Date.now()),
          category: "audio",
          fileName,
          sourceUri: uri,
        });
        await queueAndSend({
          msgType: "audio",
          plaintext: "🎤 رسالة صوتية",
          localUri,
          fileName,
          mimeType: "audio/mp4",
          durationMs: recState.durationMillis,
        });
      }
      return;
    }

    const perm = await AudioModule.requestRecordingPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("الصلاحية مطلوبة", "يرجى السماح بالوصول للميكروفون لتسجيل الصوت.");
      return;
    }
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
  };

  const handleDownload = async (item: CachedMessageRow) => {
    if (!item.mediaId || !item.fileKey || !item.fileNonce || item.msgType === "text") return;
    setDownloadingId(item.localId);
    try {
      await downloadAndDecryptMedia({
        localId: item.localId,
        mediaId: item.mediaId,
        msgType: item.msgType,
        fileName: item.fileName || "file.bin",
        mimeType: item.mimeType || undefined,
        fileKey: item.fileKey,
        fileNonce: item.fileNonce,
      });
      await refreshLocalMessages();
    } catch (err) {
      Alert.alert("تعذر التحميل", err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setDownloadingId(null);
    }
  };

  const bgPreset = CHAT_WALLPAPERS.find((w) => w.id === wallpaper.id) ?? CHAT_WALLPAPERS[0];
  const bgColor = colorScheme === "dark" ? bgPreset.dark : bgPreset.light;

  const renderTicks = (status: CachedMessageRow["status"]) => {
    if (status === "pending") return <Ionicons name="time-outline" size={13} color="#A8B8BA" />;
    if (status === "sent") return <Ionicons name="checkmark" size={14} color="#A8B8BA" />;
    if (status === "delivered") return <Ionicons name="checkmark-done" size={14} color="#A8B8BA" />;
    if (status === "read") return <Ionicons name="checkmark-done" size={14} color={colors.mint} />;
    return <Ionicons name="alert-circle-outline" size={13} color={colors.danger} />;
  };

  const innerContent = (
    <>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 12), backgroundColor: colors.canvas, borderBottomColor: colors.line }]}>
        <Pressable onPress={() => router.back()} style={styles.headerIcon} hitSlop={8}>
          <Ionicons name="chevron-forward" size={24} color={colors.ink} />
        </Pressable>
        <View style={styles.personHeader}>
          <Avatar initials={(peer?.displayName || "و").slice(0, 1)} color={peer?.avatarColor || colors.mint} size={42} online={peer?.online} />
          <View style={styles.personCopy}>
            <Text style={[styles.personName, { color: colors.ink }]}>{peer?.displayName || "محادثة"}</Text>
            <Text style={[styles.personStatus, { color: colors.mintDeep }]}>
              {peerTyping ? "يكتب الآن..." : peer?.online ? "متصل الآن" : `@${peer?.username ?? ""}`}
            </Text>
          </View>
        </View>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.mintDeep} />
      ) : (
        <FlatList
          data={messages}
          keyExtractor={(item) => item.localId}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.messagesList}
          renderItem={({ item }) => {
            const mine = item.senderId === user?.id;
            const time = new Date(item.createdAt).toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit" });
            return (
              <View style={[styles.messageLine, mine ? styles.mineLine : styles.theirLine]}>
                <Pressable
                  onLongPress={() => setSelectedMsg(item)}
                  style={[
                    styles.bubble,
                    mine ? { backgroundColor: colors.myBubble, borderBottomLeftRadius: 5 } : { backgroundColor: colors.theirBubble, borderWidth: 1, borderColor: colors.line, borderBottomRightRadius: 5 },
                  ]}
                >
                  {item.replyToText ? (
                    <View style={[styles.replyQuote, { borderRightColor: colors.mint }]}>
                      <Text style={{ color: mine ? "#CFE8E2" : colors.muted, fontSize: 11, textAlign: "right" }} numberOfLines={2}>
                        {item.replyToText}
                      </Text>
                    </View>
                  ) : null}
                  <MessageMediaContent
                    item={item}
                    mine={mine}
                    downloading={downloadingId === item.localId}
                    onDownload={() => void handleDownload(item)}
                    onOpenImage={(uri) => setFullImageUri(uri)}
                    onOpenFile={(f) => { if (f.localUri) void Sharing.shareAsync(f.localUri); }}
                  />
                  <View style={styles.messageMeta}>
                    <Text style={[styles.messageTime, { color: mine ? "#A8B8BA" : colors.muted }]}>{time}</Text>
                    {mine ? renderTicks(item.status) : null}
                  </View>
                </Pressable>
              </View>
            );
          }}
        />
      )}

      {replyTo ? (
        <View style={[styles.replyBar, { backgroundColor: colors.panel, borderTopColor: colors.line }]}>
          <Pressable onPress={() => setReplyTo(null)} hitSlop={8}><Ionicons name="close" size={18} color={colors.muted} /></Pressable>
          <Text style={[styles.replyBarText, { color: colors.inkSoft }]} numberOfLines={1}>
            رد على: {replyTo.msgType === "text" ? replyTo.plaintext : replyTo.fileName || replyTo.msgType}
          </Text>
        </View>
      ) : null}

      <View style={[styles.composerArea, { paddingBottom: Math.max(insets.bottom, 10), backgroundColor: colors.canvas }]}>
        <View style={[styles.composer, { backgroundColor: colors.panel, borderColor: colors.line }]}>
          <Pressable onPress={() => setAttachOpen(true)} style={[styles.attachButton, { backgroundColor: colors.chipBg }]} hitSlop={8}>
            <Ionicons name="add" size={22} color={colors.ink} />
          </Pressable>
          <TextInput
            value={draft}
            onChangeText={(t) => {
              setDraft(t);
              getSocket()?.emit("typing:update", { conversationId: convId, typing: t.trim().length > 0 });
              if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
              typingTimerRef.current = setTimeout(() => getSocket()?.emit("typing:update", { conversationId: convId, typing: false }), 2000);
            }}
            placeholder={recState.isRecording ? `جاري التسجيل... ${Math.floor(recState.durationMillis / 1000)}ث` : "اكتب رسالة مشفرة..."}
            placeholderTextColor={colors.muted}
            style={[styles.input, { color: colors.ink }]}
            textAlign="right"
            multiline
            maxLength={15000}
          />
          {draft.trim().length > 0 ? (
            <Pressable onPress={() => void sendText()} style={[styles.sendButton, { backgroundColor: colors.mint }]} hitSlop={8}>
              <Ionicons name="arrow-up" size={21} color="#10232B" />
            </Pressable>
          ) : (
            <Pressable onPress={() => void toggleVoiceRecording()} style={[styles.sendButton, { backgroundColor: recState.isRecording ? colors.danger : colors.mint }]} hitSlop={8}>
              <Ionicons name={recState.isRecording ? "stop" : "mic-outline"} size={21} color="#10232B" />
            </Pressable>
          )}
        </View>
      </View>
    </>
  );

  return (
    <KeyboardAvoidingView style={[styles.screen, { backgroundColor: bgColor }]} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {wallpaper.id === "custom" && wallpaper.customUri ? (
        <ImageBackground source={{ uri: wallpaper.customUri }} style={{ flex: 1 }} resizeMode="cover">
          {innerContent}
        </ImageBackground>
      ) : (
        innerContent
      )}

      {/* قائمة خيارات الإرفاق */}
      <Modal visible={attachOpen} transparent animationType="slide" onRequestClose={() => setAttachOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setAttachOpen(false)}>
          <View style={[styles.sheet, { backgroundColor: colors.panel }]}>
            <Text style={[styles.sheetTitle, { color: colors.ink }]}>إرفاق مشفّر طرفياً</Text>
            <Pressable onPress={() => void pickImageOrVideo()} style={[styles.sheetRow, { borderBottomColor: colors.line }]}>
              <Ionicons name="images-outline" size={22} color={colors.mintDeep} />
              <Text style={[styles.sheetRowText, { color: colors.ink }]}>صورة أو فيديو من المعرض</Text>
            </Pressable>
            <Pressable onPress={() => void pickDocumentOrMusic(true)} style={[styles.sheetRow, { borderBottomColor: colors.line }]}>
              <Ionicons name="musical-notes-outline" size={22} color={colors.mintDeep} />
              <Text style={[styles.sheetRowText, { color: colors.ink }]}>مقطع صوتي / موسيقى</Text>
            </Pressable>
            <Pressable onPress={() => void pickDocumentOrMusic(false)} style={[styles.sheetRow, { borderBottomWidth: 0 }]}>
              <Ionicons name="document-attach-outline" size={22} color={colors.mintDeep} />
              <Text style={[styles.sheetRowText, { color: colors.ink }]}>مستند أو ملف</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      {/* قائمة خيارات محتوى الرسالة */}
      <Modal visible={Boolean(selectedMsg)} transparent animationType="fade" onRequestClose={() => setSelectedMsg(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setSelectedMsg(null)}>
          <View style={[styles.sheet, { backgroundColor: colors.panel }]}>
            <Text style={[styles.sheetTitle, { color: colors.ink }]}>خيارات الرسالة</Text>
            <Pressable onPress={() => { setReplyTo(selectedMsg); setSelectedMsg(null); }} style={[styles.sheetRow, { borderBottomColor: colors.line }]}>
              <Ionicons name="arrow-undo-outline" size={20} color={colors.ink} />
              <Text style={[styles.sheetRowText, { color: colors.ink }]}>رد على الرسالة</Text>
            </Pressable>
            {selectedMsg?.msgType === "text" ? (
              <Pressable onPress={async () => { await Clipboard.setStringAsync(selectedMsg.plaintext); setSelectedMsg(null); }} style={[styles.sheetRow, { borderBottomColor: colors.line }]}>
                <Ionicons name="copy-outline" size={20} color={colors.ink} />
                <Text style={[styles.sheetRowText, { color: colors.ink }]}>نسخ النص</Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={async () => {
                const m = selectedMsg;
                setSelectedMsg(null);
                if (!m) return;
                if (m.localUri) await Sharing.shareAsync(m.localUri);
                else await Share.share({ message: m.plaintext });
              }}
              style={[styles.sheetRow, { borderBottomColor: colors.line }]}
            >
              <Ionicons name="share-social-outline" size={20} color={colors.ink} />
              <Text style={[styles.sheetRowText, { color: colors.ink }]}>مشاركة</Text>
            </Pressable>
            {selectedMsg?.localUri && Platform.OS === "android" ? (
              <Pressable
                onPress={async () => {
                  const m = selectedMsg;
                  setSelectedMsg(null);
                  if (!m?.localUri) return;
                  const ok = await exportLocalFileToAndroidMedia(m.localUri, m.fileName || `wasel_${Date.now()}`, m.mimeType || "application/octet-stream");
                  Alert.alert(ok ? "تم الحفظ" : "تنبيه", ok ? "تم حفظ النسخة في مجلد Android/media المربوط" : "لم يتم ربط مجلد Android/media");
                }}
                style={[styles.sheetRow, { borderBottomColor: colors.line }]}
              >
                <Ionicons name="folder-open-outline" size={20} color={colors.mintDeep} />
                <Text style={[styles.sheetRowText, { color: colors.ink }]}>حفظ في مجلد الجهاز (Android/media)</Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => {
                const m = selectedMsg;
                setSelectedMsg(null);
                if (!m) return;
                Alert.alert("معلومات الرسالة", `النوع: ${m.msgType}\nالحالة: ${m.status}\nالوقت: ${new Date(m.createdAt).toLocaleString("ar")}\nالتشفير: E2EE (XSalsa20-Poly1305)`);
              }}
              style={[styles.sheetRow, { borderBottomColor: colors.line }]}
            >
              <Ionicons name="information-circle-outline" size={20} color={colors.ink} />
              <Text style={[styles.sheetRowText, { color: colors.ink }]}>معلومات الإرسال والقراءة</Text>
            </Pressable>
            <Pressable
              onPress={async () => {
                if (selectedMsg) await deleteCachedMessage(selectedMsg.localId);
                setSelectedMsg(null);
                await refreshLocalMessages();
              }}
              style={[styles.sheetRow, { borderBottomColor: colors.line }]}
            >
              <Ionicons name="trash-outline" size={20} color={colors.danger} />
              <Text style={[styles.sheetRowText, { color: colors.danger }]}>حذف من جهازي</Text>
            </Pressable>
            {selectedMsg?.senderId === user?.id && selectedMsg?.serverId ? (
              <Pressable
                onPress={async () => {
                  const m = selectedMsg;
                  setSelectedMsg(null);
                  if (!m?.serverId) return;
                  await apiRequest(`/api/chats/${convId}/messages/${m.serverId}`, { method: "DELETE" }).catch(() => {});
                  await deleteCachedMessage(m.localId);
                  await refreshLocalMessages();
                }}
                style={[styles.sheetRow, { borderBottomWidth: 0 }]}
              >
                <Ionicons name="trash-bin-outline" size={20} color={colors.danger} />
                <Text style={[styles.sheetRowText, { color: colors.danger }]}>حذف لدى الجميع</Text>
              </Pressable>
            ) : null}
          </View>
        </Pressable>
      </Modal>

      <Modal visible={Boolean(fullImageUri)} transparent onRequestClose={() => setFullImageUri(null)}>
        <Pressable style={styles.fullBackdrop} onPress={() => setFullImageUri(null)}>
          {fullImageUri ? <Image source={{ uri: fullImageUri }} style={{ width: "100%", height: "85%" }} resizeMode="contain" /> : null}
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 12, flexDirection: "row", alignItems: "center", borderBottomWidth: 1 },
  headerIcon: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  personHeader: { flex: 1, flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 10 },
  personCopy: { alignItems: "flex-end" },
  personName: { fontSize: 15, fontWeight: "800" },
  personStatus: { fontSize: 11, marginTop: 3 },
  messagesList: { paddingHorizontal: 16, paddingVertical: 14, gap: 8 },
  messageLine: { flexDirection: "row", marginVertical: 3 },
  mineLine: { justifyContent: "flex-start" },
  theirLine: { justifyContent: "flex-end" },
  bubble: { maxWidth: "84%", borderRadius: 19, paddingHorizontal: 13, paddingTop: 10, paddingBottom: 7 },
  replyQuote: { borderRightWidth: 3, paddingRight: 8, marginBottom: 6, opacity: 0.9 },
  messageMeta: { flexDirection: "row", justifyContent: "flex-start", alignItems: "center", gap: 4, marginTop: 4 },
  messageTime: { fontSize: 9 },
  replyBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 8, borderTopWidth: 1 },
  replyBarText: { flex: 1, fontSize: 12, textAlign: "right", marginLeft: 10 },
  composerArea: { paddingHorizontal: 14, paddingTop: 9 },
  composer: { minHeight: 50, maxHeight: 130, borderRadius: 19, borderWidth: 1, flexDirection: "row", alignItems: "flex-end", padding: 5, gap: 6 },
  attachButton: { width: 38, height: 38, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  input: { flex: 1, fontSize: 14, lineHeight: 20, maxHeight: 105, paddingHorizontal: 8, paddingVertical: 8 },
  sendButton: { width: 38, height: 38, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 32 },
  sheetTitle: { fontSize: 17, fontWeight: "800", textAlign: "right", marginBottom: 12 },
  sheetRow: { flexDirection: "row-reverse", alignItems: "center", gap: 12, paddingVertical: 14, borderBottomWidth: 1 },
  sheetRowText: { fontSize: 14, fontWeight: "700" },
  fullBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.94)", justifyContent: "center", alignItems: "center" },
});
