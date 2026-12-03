import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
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
import { waselColors, type ChatMember, type EncryptedMessage } from "@/constants/wasel";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { decryptMessage, encryptMessageForMembers } from "@/lib/crypto/e2ee";
import { getSocket } from "@/lib/socket";

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const convId = Number(id);
  const insets = useSafeAreaInsets();
  const { user, keyPair } = useAuth();

  const [members, setMembers] = useState<ChatMember[]>([]);
  const [messages, setMessages] = useState<EncryptedMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadChat = useCallback(async () => {
    if (!Number.isInteger(convId) || convId <= 0) return;
    try {
      const res = await apiRequest<{
        chat: { id: number; members: ChatMember[] };
        messages: EncryptedMessage[];
      }>(`/api/chats/${convId}`);
      setMembers(res.chat.members);
      setMessages(res.messages);
    } finally {
      setLoading(false);
    }
  }, [convId]);

  useEffect(() => {
    void loadChat();
  }, [loadChat]);

  useEffect(() => {
    const sock = getSocket();
    if (!sock) return;

    const onMessage = (msg: EncryptedMessage) => {
      if (msg.conversationId !== convId) return;
      setMessages((curr) => (curr.some((m) => m.id === msg.id) ? curr : [...curr, msg]));
    };

    const onTyping = (ev: { conversationId: number; userId: number; typing: boolean }) => {
      if (ev.conversationId === convId && ev.userId !== user?.id) {
        setPeerTyping(ev.typing);
      }
    };

    sock.on("message:new", onMessage);
    sock.on("typing:update", onTyping);
    return () => {
      sock.off("message:new", onMessage);
      sock.off("typing:update", onTyping);
    };
  }, [convId, user?.id]);

  const peer = useMemo(
    () => members.find((m) => m.id !== user?.id) ?? members[0],
    [members, user?.id],
  );

  const handleDraftChange = (text: string) => {
    setDraft(text);
    const sock = getSocket();
    if (!sock) return;
    sock.emit("typing:update", { conversationId: convId, typing: text.trim().length > 0 });
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      sock.emit("typing:update", { conversationId: convId, typing: false });
    }, 2000);
  };

  const sendMessage = async () => {
    const text = draft.trim();
    if (!text || !keyPair || members.length === 0 || sending) return;

    setSending(true);
    try {
      const encryptedPayload = encryptMessageForMembers(text, keyPair, members);
      setDraft("");
      getSocket()?.emit("typing:update", { conversationId: convId, typing: false });

      const res = await apiRequest<{ message: EncryptedMessage }>(
        `/api/chats/${convId}/messages`,
        {
          method: "POST",
          body: JSON.stringify(encryptedPayload),
        },
      );
      setMessages((curr) =>
        curr.some((m) => m.id === res.message.id) ? curr : [...curr, res.message],
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 12) }]}>
        <Pressable onPress={() => router.back()} style={styles.headerIcon} hitSlop={8}>
          <Ionicons name="chevron-forward" size={24} color={waselColors.ink} />
        </Pressable>
        <View style={styles.personHeader}>
          <Avatar
            initials={(peer?.displayName || "و").slice(0, 1)}
            color={peer?.avatarColor || waselColors.mint}
            size={42}
            online={peer?.online}
          />
          <View style={styles.personCopy}>
            <Text style={styles.personName}>{peer?.displayName || "محادثة"}</Text>
            <Text style={styles.personStatus}>
              {peerTyping ? "يكتب الآن..." : peer?.online ? "متصل الآن" : `@${peer?.username ?? ""}`}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.encryptionNote}>
        <Ionicons name="lock-closed" size={13} color={waselColors.mintDeep} />
        <Text style={styles.encryptionText}>تشفير طرفي E2EE — الخادم يرى الرسائل مشفرة فقط</Text>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={waselColors.mintDeep} />
      ) : (
        <FlatList
          data={messages}
          keyExtractor={(item) => String(item.id)}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.messagesList}
          renderItem={({ item }) => {
            const mine = item.senderId === user?.id;
            const text = user ? decryptMessage(item, user.id, keyPair) : "";
            const time = new Date(item.createdAt).toLocaleTimeString("ar", {
              hour: "2-digit",
              minute: "2-digit",
            });
            return (
              <View style={[styles.messageLine, mine ? styles.mineLine : styles.theirLine]}>
                <View style={[styles.bubble, mine ? styles.mineBubble : styles.theirBubble]}>
                  <Text style={[styles.messageText, mine ? styles.mineText : styles.theirText]}>
                    {text}
                  </Text>
                  <View style={styles.messageMeta}>
                    <Text style={[styles.messageTime, mine ? styles.mineTime : styles.theirTime]}>
                      {time}
                    </Text>
                    {mine ? <Ionicons name="checkmark-done" size={14} color={waselColors.mintDeep} /> : null}
                  </View>
                </View>
              </View>
            );
          }}
        />
      )}

      <View style={[styles.composerArea, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        <View style={styles.composer}>
          <TextInput
            value={draft}
            onChangeText={handleDraftChange}
            placeholder="اكتب رسالة مشفرة..."
            placeholderTextColor={waselColors.muted}
            style={styles.input}
            textAlign="right"
            multiline
            maxLength={2000}
          />
          <Pressable
            onPress={() => void sendMessage()}
            disabled={!draft.trim() || sending}
            style={[styles.sendButton, (!draft.trim() || sending) && styles.sendDisabled]}
            hitSlop={8}
          >
            <Ionicons name="arrow-up" size={21} color={draft.trim() ? waselColors.ink : waselColors.muted} />
          </Pressable>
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
  encryptionNote: { alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#E9F9F3", paddingHorizontal: 11, paddingVertical: 6, borderRadius: 20, marginTop: 12 },
  encryptionText: { color: waselColors.mintDeep, fontSize: 10, fontWeight: "700" },
  messagesList: { paddingHorizontal: 16, paddingVertical: 18, gap: 8 },
  messageLine: { flexDirection: "row", marginVertical: 3 },
  mineLine: { justifyContent: "flex-start" },
  theirLine: { justifyContent: "flex-end" },
  bubble: { maxWidth: "82%", borderRadius: 19, paddingHorizontal: 13, paddingTop: 10, paddingBottom: 7 },
  mineBubble: { backgroundColor: waselColors.ink, borderBottomLeftRadius: 5 },
  theirBubble: { backgroundColor: waselColors.panel, borderWidth: 1, borderColor: waselColors.line, borderBottomRightRadius: 5 },
  messageText: { fontSize: 14, lineHeight: 22, textAlign: "right" },
  mineText: { color: "#FFFFFF" },
  theirText: { color: waselColors.ink },
  messageMeta: { flexDirection: "row", justifyContent: "flex-start", alignItems: "center", gap: 4, marginTop: 3 },
  messageTime: { fontSize: 9 },
  mineTime: { color: "#A8B8BA" },
  theirTime: { color: waselColors.muted },
  composerArea: { paddingHorizontal: 14, paddingTop: 9, backgroundColor: waselColors.canvas },
  composer: { minHeight: 50, maxHeight: 120, borderRadius: 19, borderWidth: 1, borderColor: waselColors.line, backgroundColor: waselColors.panel, flexDirection: "row", alignItems: "flex-end", padding: 5, gap: 5 },
  input: { flex: 1, color: waselColors.ink, fontSize: 14, lineHeight: 20, maxHeight: 96, paddingHorizontal: 10, paddingVertical: 8 },
  sendButton: { width: 38, height: 38, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: waselColors.mint },
  sendDisabled: { backgroundColor: "#EDF1EF" },
});
