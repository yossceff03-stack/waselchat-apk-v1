import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { Avatar } from "@/components/avatar";
import { ScreenContainer } from "@/components/screen-container";
import { waselColors, type ChatMember, type ChatSummary } from "@/constants/wasel";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { decryptMessage } from "@/lib/crypto/e2ee";
import { getSocket } from "@/lib/socket";

export default function HomeScreen() {
  const { user, keyPair } = useAuth();
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [foundUsers, setFoundUsers] = useState<ChatMember[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);

  const fetchChats = useCallback(async () => {
    try {
      const res = await apiRequest<{ chats: ChatSummary[] }>("/api/chats");
      setChats(res.chats);
    } catch {
      // الاحتفاظ بالحالة الحالية
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void fetchChats(); }, [fetchChats]));

  useEffect(() => {
    const sock = getSocket();
    if (!sock) return;
    const onRefresh = () => void fetchChats();
    sock.on("message:new", onRefresh);
    sock.on("presence:update", onRefresh);
    return () => {
      sock.off("message:new", onRefresh);
      sock.off("presence:update", onRefresh);
    };
  }, [fetchChats]);

  useEffect(() => {
    if (!newChatOpen) return;
    let active = true;
    setSearchingUsers(true);
    const timer = setTimeout(() => {
      void apiRequest<{ users: ChatMember[] }>(`/api/users/search?q=${encodeURIComponent(userSearch.trim())}`)
        .then((res) => { if (active) setFoundUsers(res.users); })
        .catch(() => { if (active) setFoundUsers([]); })
        .finally(() => { if (active) setSearchingUsers(false); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [newChatOpen, userSearch]);

  const startDirectChat = async (targetUser: ChatMember) => {
    try {
      const res = await apiRequest<{ conversationId: number }>("/api/chats/direct", {
        method: "POST",
        body: JSON.stringify({ targetUserId: targetUser.id }),
      });
      setNewChatOpen(false);
      router.push({ pathname: "/chat/[id]", params: { id: String(res.conversationId) } });
    } catch {
      // تجاهل
    }
  };

  const formattedChats = useMemo(() => {
    return chats
      .map((chat) => {
        const peer = chat.members.find((m) => m.id !== user?.id) ?? chat.members[0];
        const preview = chat.lastMessage && user
          ? decryptMessage(chat.lastMessage, user.id, keyPair)
          : "ابدأ المحادثة المشفرة الآن";
        return {
          ...chat,
          peerName: peer?.displayName || peer?.username || "محادثة",
          initials: (peer?.displayName || peer?.username || "و").slice(0, 1),
          avatarColor: peer?.avatarColor || waselColors.mint,
          online: Boolean(peer?.online),
          preview,
        };
      })
      .filter((item) => {
        const q = query.trim().toLowerCase();
        if (!q) return true;
        return `${item.peerName} ${item.preview}`.toLowerCase().includes(q);
      });
  }, [chats, keyPair, query, user]);

  return (
    <ScreenContainer safeAreaClassName="bg-canvas" containerClassName="bg-canvas">
      <View style={styles.screen}>
        <View style={styles.header}>
          <View style={styles.brandBlock}>
            <View style={styles.brandMark}>
              <View style={styles.markBubble} />
              <View style={styles.markDot} />
            </View>
            <View>
              <Text style={styles.brandName}>Wasel</Text>
              <Text style={styles.brandMeta}>مشفّر طرفياً</Text>
            </View>
          </View>
          <View style={styles.headerActions}>
            <Pressable onPress={() => setSearchOpen((v) => !v)} style={styles.iconButton} hitSlop={8}>
              <Ionicons name={searchOpen ? "close" : "search-outline"} size={22} color={waselColors.ink} />
            </Pressable>
            <Pressable onPress={() => setNewChatOpen(true)} style={[styles.iconButton, styles.primaryIcon]} hitSlop={8}>
              <Ionicons name="create-outline" size={21} color={waselColors.ink} />
            </Pressable>
          </View>
        </View>

        {searchOpen ? (
          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={19} color={waselColors.muted} />
            <TextInput
              autoFocus
              value={query}
              onChangeText={setQuery}
              placeholder="ابحث في محادثاتك"
              placeholderTextColor={waselColors.muted}
              style={styles.searchInput}
              textAlign="right"
            />
          </View>
        ) : null}

        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>المحادثات</Text>
          <Text style={styles.sectionCount}>{formattedChats.length} محادثة</Text>
        </View>

        {loading ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={waselColors.mintDeep} />
        ) : (
          <FlatList
            data={formattedChats}
            keyExtractor={(item) => String(item.id)}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void fetchChats(); }} />}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => router.push({ pathname: "/chat/[id]", params: { id: String(item.id) } })}
                style={({ pressed }) => [styles.chatRow, pressed && styles.pressed]}
              >
                <Avatar initials={item.initials} color={item.avatarColor} size={54} online={item.online} />
                <View style={styles.chatCopy}>
                  <View style={styles.chatTopLine}>
                    <Text style={styles.chatName} numberOfLines={1}>{item.peerName}</Text>
                    <Text style={styles.chatTime}>
                      {new Date(item.updatedAt).toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit" })}
                    </Text>
                  </View>
                  <Text style={styles.chatPreview} numberOfLines={1}>{item.preview}</Text>
                </View>
                <Ionicons name="chevron-back" size={17} color={waselColors.line} />
              </Pressable>
            )}
            ListEmptyComponent={
              <View style={styles.emptyState}>
                <View style={styles.emptyIcon}><Ionicons name="chatbubbles-outline" size={26} color={waselColors.mintDeep} /></View>
                <Text style={styles.emptyTitle}>لا توجد محادثات بعد</Text>
                <Text style={styles.emptyBody}>اضغط على زر المحادثة الجديدة بالأعلى للبحث عن اسم مستخدم والبدء.</Text>
              </View>
            }
          />
        )}
      </View>

      <Modal visible={newChatOpen} transparent animationType="slide" onRequestClose={() => setNewChatOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setNewChatOpen(false)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <View>
                <Text style={styles.sheetTitle}>محادثة جديدة</Text>
                <Text style={styles.sheetSubtitle}>ابحث باسم المستخدم على الخادم</Text>
              </View>
              <Pressable onPress={() => setNewChatOpen(false)} style={styles.closeButton}>
                <Ionicons name="close" size={22} color={waselColors.ink} />
              </Pressable>
            </View>
            <TextInput
              value={userSearch}
              onChangeText={setUserSearch}
              placeholder="اكتب اسم المستخدم أو الاسم..."
              placeholderTextColor={waselColors.muted}
              style={styles.modalInput}
              textAlign="right"
            />
            {searchingUsers ? (
              <ActivityIndicator style={{ marginVertical: 20 }} color={waselColors.mintDeep} />
            ) : (
              <FlatList
                data={foundUsers}
                keyExtractor={(item) => String(item.id)}
                style={{ maxHeight: 320 }}
                renderItem={({ item }) => (
                  <Pressable style={styles.contactRow} onPress={() => void startDirectChat(item)}>
                    <Avatar initials={item.displayName.slice(0, 1)} color={item.avatarColor} size={46} online={item.online} />
                    <View style={styles.contactCopy}>
                      <Text style={styles.contactName}>{item.displayName}</Text>
                      <Text style={styles.contactMeta}>@{item.username}</Text>
                    </View>
                    <Ionicons name="chevron-back" size={18} color={waselColors.muted} />
                  </Pressable>
                )}
                ListEmptyComponent={<Text style={styles.noUsers}>لا يوجد مستخدمون مطابقون</Text>}
              />
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 20 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 8, paddingBottom: 18 },
  brandBlock: { flexDirection: "row", alignItems: "center", gap: 10 },
  brandMark: { width: 38, height: 38, borderRadius: 14, backgroundColor: waselColors.mint, alignItems: "center", justifyContent: "center", transform: [{ rotate: "-8deg" }] },
  markBubble: { width: 21, height: 16, borderRadius: 8, backgroundColor: waselColors.ink },
  markDot: { position: "absolute", width: 7, height: 7, borderRadius: 4, backgroundColor: waselColors.mint, bottom: 9, right: 8 },
  brandName: { color: waselColors.ink, fontSize: 22, fontWeight: "800" },
  brandMeta: { color: waselColors.mintDeep, fontSize: 11, fontWeight: "700", textAlign: "right" },
  headerActions: { flexDirection: "row", gap: 8 },
  iconButton: { width: 42, height: 42, borderRadius: 14, borderWidth: 1, borderColor: waselColors.line, alignItems: "center", justifyContent: "center", backgroundColor: waselColors.panel },
  primaryIcon: { backgroundColor: waselColors.mint, borderColor: waselColors.mint },
  searchBox: { minHeight: 48, borderRadius: 16, borderWidth: 1, borderColor: waselColors.line, backgroundColor: waselColors.panel, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 14, marginBottom: 14 },
  searchInput: { flex: 1, color: waselColors.ink, fontSize: 14, paddingVertical: 10 },
  sectionHeading: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginBottom: 8 },
  sectionTitle: { color: waselColors.ink, fontSize: 19, fontWeight: "800" },
  sectionCount: { color: waselColors.muted, fontSize: 12 },
  listContent: { paddingBottom: 24 },
  chatRow: { flexDirection: "row", alignItems: "center", paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: waselColors.line, gap: 11 },
  pressed: { opacity: 0.66 },
  chatCopy: { flex: 1, minWidth: 0 },
  chatTopLine: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  chatName: { color: waselColors.ink, fontSize: 15, fontWeight: "700", textAlign: "right", flex: 1 },
  chatTime: { color: waselColors.muted, fontSize: 11 },
  chatPreview: { color: waselColors.inkSoft, fontSize: 12, textAlign: "right", marginTop: 6 },
  emptyState: { alignItems: "center", paddingTop: 64, paddingHorizontal: 32 },
  emptyIcon: { width: 60, height: 60, borderRadius: 20, backgroundColor: "#E6F8F1", alignItems: "center", justifyContent: "center", marginBottom: 14 },
  emptyTitle: { color: waselColors.ink, fontWeight: "800", fontSize: 16 },
  emptyBody: { color: waselColors.muted, fontSize: 13, textAlign: "center", marginTop: 6, lineHeight: 20 },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(16,35,43,0.36)" },
  sheet: { backgroundColor: waselColors.canvas, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingBottom: 28, paddingTop: 10 },
  sheetHandle: { alignSelf: "center", width: 42, height: 4, borderRadius: 4, backgroundColor: waselColors.line, marginBottom: 16 },
  sheetHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  sheetTitle: { color: waselColors.ink, fontSize: 20, fontWeight: "800", textAlign: "right" },
  sheetSubtitle: { color: waselColors.muted, fontSize: 12, marginTop: 4, textAlign: "right" },
  closeButton: { width: 36, height: 36, borderRadius: 12, backgroundColor: waselColors.panel, alignItems: "center", justifyContent: "center" },
  modalInput: { backgroundColor: waselColors.panel, borderWidth: 1, borderColor: waselColors.line, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11, color: waselColors.ink, marginBottom: 10 },
  contactRow: { flexDirection: "row", alignItems: "center", paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: waselColors.line, gap: 11 },
  contactCopy: { flex: 1 },
  contactName: { color: waselColors.ink, fontSize: 15, fontWeight: "700", textAlign: "right" },
  contactMeta: { color: waselColors.muted, fontSize: 12, marginTop: 3, textAlign: "right" },
  noUsers: { color: waselColors.muted, textAlign: "center", paddingVertical: 24, fontSize: 13 },
});
