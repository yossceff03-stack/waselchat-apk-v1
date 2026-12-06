import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Modal, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from "react-native";

import { Avatar } from "@/components/avatar";
import { ScreenContainer } from "@/components/screen-container";
import { useWaselColors, type ChatMember, type ChatSummary } from "@/constants/wasel";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { decryptMessage } from "@/lib/crypto/e2ee";
import { getSocket } from "@/lib/socket";
import { getCachedChats, saveCachedChats, type CachedChatRow } from "@/lib/storage/local-db";
import { flushOutbox } from "@/lib/sync";

export default function HomeScreen() {
  const colors = useWaselColors();
  const { user, keyPair } = useAuth();
  const [rows, setRows] = useState<CachedChatRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [foundUsers, setFoundUsers] = useState<ChatMember[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);

  const loadFromCacheAndSync = useCallback(async () => {
    const cached = await getCachedChats();
    if (cached.length > 0) {
      setRows(cached);
      setLoading(false);
    }

    try {
      await flushOutbox(keyPair);
      const res = await apiRequest<{ chats: ChatSummary[] }>("/api/chats");
      setOffline(false);
      const mapped: CachedChatRow[] = res.chats.map((chat) => {
        const peer = chat.members.find((m) => m.id !== user?.id) ?? chat.members[0];
        const preview = chat.lastMessage && user ? decryptMessage(chat.lastMessage, user.id, keyPair) : "ابدأ المحادثة المشفرة الآن";
        return {
          id: chat.id,
          peerId: peer?.id ?? 0,
          peerUsername: peer?.username ?? "",
          peerName: peer?.displayName || peer?.username || "محادثة",
          peerPublicKey: peer?.publicKey ?? "",
          peerAvatarColor: peer?.avatarColor || colors.mint,
          peerOnline: peer?.online ? 1 : 0,
          lastPreview: preview,
          updatedAt: chat.updatedAt,
        };
      });
      await saveCachedChats(mapped);
      setRows(mapped);
    } catch {
      setOffline(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [colors.mint, keyPair, user]);

  useFocusEffect(useCallback(() => { void loadFromCacheAndSync(); }, [loadFromCacheAndSync]));

  useEffect(() => {
    const sock = getSocket();
    if (!sock) return;
    const onSync = () => void loadFromCacheAndSync();
    sock.on("message:new", onSync);
    sock.on("presence:update", onSync);
    sock.on("connect", onSync);
    return () => {
      sock.off("message:new", onSync);
      sock.off("presence:update", onSync);
      sock.off("connect", onSync);
    };
  }, [loadFromCacheAndSync]);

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
    } catch { /* ignore */ }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => `${r.peerName} ${r.lastPreview}`.toLowerCase().includes(q));
  }, [query, rows]);

  return (
    <ScreenContainer style={{ backgroundColor: colors.canvas }}>
      <View style={styles.screen}>
        <View style={styles.header}>
          <View style={styles.brandBlock}>
            <View style={[styles.brandMark, { backgroundColor: colors.mint }]}>
              <View style={styles.markBubble} />
              <View style={[styles.markDot, { backgroundColor: colors.mint }]} />
            </View>
            <View>
              <Text style={[styles.brandName, { color: colors.ink }]}>Wasel</Text>
              <Text style={[styles.brandMeta, { color: offline ? colors.danger : colors.mintDeep }]}>
                {offline ? "وضع عدم الاتصال (الكاش المحلي)" : "متصل · مشفّر طرفياً"}
              </Text>
            </View>
          </View>
          <View style={styles.headerActions}>
            <Pressable onPress={() => setSearchOpen((v) => !v)} style={[styles.iconButton, { backgroundColor: colors.panel, borderColor: colors.line }]} hitSlop={8}>
              <Ionicons name={searchOpen ? "close" : "search-outline"} size={22} color={colors.ink} />
            </Pressable>
            <Pressable onPress={() => setNewChatOpen(true)} style={[styles.iconButton, { backgroundColor: colors.mint, borderColor: colors.mint }]} hitSlop={8}>
              <Ionicons name="create-outline" size={21} color="#10232B" />
            </Pressable>
          </View>
        </View>

        {searchOpen ? (
          <View style={[styles.searchBox, { backgroundColor: colors.panel, borderColor: colors.line }]}>
            <Ionicons name="search-outline" size={19} color={colors.muted} />
            <TextInput autoFocus value={query} onChangeText={setQuery} placeholder="ابحث في محادثاتك" placeholderTextColor={colors.muted} style={[styles.searchInput, { color: colors.ink }]} textAlign="right" />
          </View>
        ) : null}

        <View style={styles.sectionHeading}>
          <Text style={[styles.sectionTitle, { color: colors.ink }]}>المحادثات</Text>
          <Text style={[styles.sectionCount, { color: colors.muted }]}>{filtered.length} محادثة</Text>
        </View>

        {loading ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={colors.mintDeep} />
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item) => String(item.id)}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void loadFromCacheAndSync(); }} />}
            renderItem={({ item }) => (
              <Pressable onPress={() => router.push({ pathname: "/chat/[id]", params: { id: String(item.id) } })} style={({ pressed }) => [styles.chatRow, { borderBottomColor: colors.line }, pressed && { opacity: 0.65 }]}>
                <Avatar initials={item.peerName.slice(0, 1)} color={item.peerAvatarColor} size={54} online={item.peerOnline === 1} />
                <View style={styles.chatCopy}>
                  <View style={styles.chatTopLine}>
                    <Text style={[styles.chatName, { color: colors.ink }]} numberOfLines={1}>{item.peerName}</Text>
                    <Text style={[styles.chatTime, { color: colors.muted }]}>{new Date(item.updatedAt).toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit" })}</Text>
                  </View>
                  <Text style={[styles.chatPreview, { color: colors.inkSoft }]} numberOfLines={1}>{item.lastPreview}</Text>
                </View>
                <Ionicons name="chevron-back" size={17} color={colors.line} />
              </Pressable>
            )}
            ListEmptyComponent={
              <View style={styles.emptyState}>
                <View style={[styles.emptyIcon, { backgroundColor: colors.badgeBg }]}><Ionicons name="chatbubbles-outline" size={26} color={colors.mintDeep} /></View>
                <Text style={[styles.emptyTitle, { color: colors.ink }]}>لا توجد محادثات بعد</Text>
                <Text style={[styles.emptyBody, { color: colors.muted }]}>اضغط على زر المحادثة الجديدة بالأعلى للبحث عن اسم مستخدم والبدء.</Text>
              </View>
            }
          />
        )}
      </View>

      <Modal visible={newChatOpen} transparent animationType="slide" onRequestClose={() => setNewChatOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setNewChatOpen(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: colors.canvas }]} onPress={(e) => e.stopPropagation()}>
            <View style={[styles.sheetHandle, { backgroundColor: colors.line }]} />
            <View style={styles.sheetHeader}>
              <View>
                <Text style={[styles.sheetTitle, { color: colors.ink }]}>محادثة جديدة</Text>
                <Text style={[styles.sheetSubtitle, { color: colors.muted }]}>ابحث باسم المستخدم على الخادم</Text>
              </View>
              <Pressable onPress={() => setNewChatOpen(false)} style={[styles.closeButton, { backgroundColor: colors.panel }]}>
                <Ionicons name="close" size={22} color={colors.ink} />
              </Pressable>
            </View>
            <TextInput value={userSearch} onChangeText={setUserSearch} placeholder="اكتب اسم المستخدم أو الاسم..." placeholderTextColor={colors.muted} style={[styles.modalInput, { backgroundColor: colors.panel, borderColor: colors.line, color: colors.ink }]} textAlign="right" />
            {searchingUsers ? <ActivityIndicator style={{ marginVertical: 20 }} color={colors.mintDeep} /> : (
              <FlatList
                data={foundUsers}
                keyExtractor={(item) => String(item.id)}
                style={{ maxHeight: 320 }}
                renderItem={({ item }) => (
                  <Pressable style={[styles.contactRow, { borderBottomColor: colors.line }]} onPress={() => void startDirectChat(item)}>
                    <Avatar initials={item.displayName.slice(0, 1)} color={item.avatarColor} size={46} online={item.online} />
                    <View style={styles.contactCopy}>
                      <Text style={[styles.contactName, { color: colors.ink }]}>{item.displayName}</Text>
                      <Text style={[styles.contactMeta, { color: colors.muted }]}>@{item.username}</Text>
                    </View>
                    <Ionicons name="chevron-back" size={18} color={colors.muted} />
                  </Pressable>
                )}
                ListEmptyComponent={<Text style={[styles.noUsers, { color: colors.muted }]}>لا يوجد مستخدمون مطابقون</Text>}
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
  brandMark: { width: 38, height: 38, borderRadius: 14, alignItems: "center", justifyContent: "center", transform: [{ rotate: "-8deg" }] },
  markBubble: { width: 21, height: 16, borderRadius: 8, backgroundColor: "#10232B" },
  markDot: { position: "absolute", width: 7, height: 7, borderRadius: 4, bottom: 9, right: 8 },
  brandName: { fontSize: 22, fontWeight: "800" },
  brandMeta: { fontSize: 11, fontWeight: "700", textAlign: "right" },
  headerActions: { flexDirection: "row", gap: 8 },
  iconButton: { width: 42, height: 42, borderRadius: 14, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  searchBox: { minHeight: 48, borderRadius: 16, borderWidth: 1, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 14, marginBottom: 14 },
  searchInput: { flex: 1, fontSize: 14, paddingVertical: 10 },
  sectionHeading: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginBottom: 8 },
  sectionTitle: { fontSize: 19, fontWeight: "800" },
  sectionCount: { fontSize: 12 },
  listContent: { paddingBottom: 24 },
  chatRow: { flexDirection: "row", alignItems: "center", paddingVertical: 13, borderBottomWidth: 1, gap: 11 },
  chatCopy: { flex: 1, minWidth: 0 },
  chatTopLine: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  chatName: { fontSize: 15, fontWeight: "700", textAlign: "right", flex: 1 },
  chatTime: { fontSize: 11 },
  chatPreview: { fontSize: 12, textAlign: "right", marginTop: 6 },
  emptyState: { alignItems: "center", paddingTop: 64, paddingHorizontal: 32 },
  emptyIcon: { width: 60, height: 60, borderRadius: 20, alignItems: "center", justifyContent: "center", marginBottom: 14 },
  emptyTitle: { fontWeight: "800", fontSize: 16 },
  emptyBody: { fontSize: 13, textAlign: "center", marginTop: 6, lineHeight: 20 },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(16,35,43,0.45)" },
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingBottom: 28, paddingTop: 10 },
  sheetHandle: { alignSelf: "center", width: 42, height: 4, borderRadius: 4, marginBottom: 16 },
  sheetHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  sheetTitle: { fontSize: 20, fontWeight: "800", textAlign: "right" },
  sheetSubtitle: { fontSize: 12, marginTop: 4, textAlign: "right" },
  closeButton: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  modalInput: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11, marginBottom: 10 },
  contactRow: { flexDirection: "row", alignItems: "center", paddingVertical: 12, borderBottomWidth: 1, gap: 11 },
  contactCopy: { flex: 1 },
  contactName: { fontSize: 15, fontWeight: "700", textAlign: "right" },
  contactMeta: { fontSize: 12, marginTop: 3, textAlign: "right" },
  noUsers: { textAlign: "center", paddingVertical: 24, fontSize: 13 },
});
