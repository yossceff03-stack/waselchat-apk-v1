import * as SQLite from "expo-sqlite";
import { Platform } from "react-native";
import type { DeliveryStatus, MessageKind } from "@/constants/wasel";

export type CachedChatRow = {
  id: number;
  peerId: number;
  peerUsername: string;
  peerName: string;
  peerPublicKey: string;
  peerAvatarColor: string;
  peerOnline: number;
  lastPreview: string;
  updatedAt: string;
};

export type CachedMessageRow = {
  localId: string;
  serverId: number | null;
  conversationId: number;
  senderId: number;
  msgType: MessageKind;
  plaintext: string;
  mediaId: string | null;
  fileName: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  durationMs: number | null;
  fileKey: string | null;
  fileNonce: string | null;
  localUri: string | null;
  replyToId: number | null;
  replyToText: string | null;
  status: DeliveryStatus;
  createdAt: string;
};

export type OutboxItem = {
  localId: string;
  conversationId: number;
  msgType: MessageKind;
  plaintext: string;
  localUri: string | null;
  fileName: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  durationMs: number | null;
  replyToId: number | null;
  replyToText: string | null;
  membersJson: string;
  createdAt: string;
};

let db: SQLite.SQLiteDatabase | null = null;
let initialized = false;

function getDb(): SQLite.SQLiteDatabase | null {
  if (Platform.OS === "web") return null;
  if (!db) db = SQLite.openDatabaseSync("waselchat_offline.db");
  return db;
}

export async function initLocalDb(): Promise<void> {
  const conn = getDb();
  if (!conn || initialized) return;
  await conn.execAsync(`
    CREATE TABLE IF NOT EXISTS cached_chats (
      id INTEGER PRIMARY KEY,
      peer_id INTEGER NOT NULL,
      peer_username TEXT NOT NULL,
      peer_name TEXT NOT NULL,
      peer_public_key TEXT NOT NULL,
      peer_avatar_color TEXT NOT NULL,
      peer_online INTEGER NOT NULL DEFAULT 0,
      last_preview TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS cached_messages (
      local_id TEXT PRIMARY KEY,
      server_id INTEGER,
      conversation_id INTEGER NOT NULL,
      sender_id INTEGER NOT NULL,
      msg_type TEXT NOT NULL DEFAULT 'text',
      plaintext TEXT NOT NULL DEFAULT '',
      media_id TEXT,
      file_name TEXT,
      mime_type TEXT,
      size_bytes INTEGER,
      duration_ms INTEGER,
      file_key TEXT,
      file_nonce TEXT,
      local_uri TEXT,
      reply_to_id INTEGER,
      reply_to_text TEXT,
      status TEXT NOT NULL DEFAULT 'sent',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_msg_conv ON cached_messages (conversation_id, created_at);
    CREATE TABLE IF NOT EXISTS outbox_queue (
      local_id TEXT PRIMARY KEY,
      conversation_id INTEGER NOT NULL,
      msg_type TEXT NOT NULL,
      plaintext TEXT NOT NULL,
      local_uri TEXT,
      file_name TEXT,
      mime_type TEXT,
      size_bytes INTEGER,
      duration_ms INTEGER,
      reply_to_id INTEGER,
      reply_to_text TEXT,
      members_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
  for (const sql of [
    "ALTER TABLE cached_messages ADD COLUMN reply_to_id INTEGER;",
    "ALTER TABLE cached_messages ADD COLUMN reply_to_text TEXT;",
    "ALTER TABLE outbox_queue ADD COLUMN reply_to_id INTEGER;",
    "ALTER TABLE outbox_queue ADD COLUMN reply_to_text TEXT;",
  ]) {
    try { await conn.execAsync(sql); } catch { /* column exists */ }
  }
  initialized = true;
}

export async function clearAllOfflineData(): Promise<void> {
  const conn = getDb();
  if (!conn) return;
  await initLocalDb();
  await conn.execAsync("DELETE FROM cached_chats; DELETE FROM cached_messages; DELETE FROM outbox_queue;");
}

export async function saveCachedChats(chats: CachedChatRow[]): Promise<void> {
  const conn = getDb();
  if (!conn) return;
  await initLocalDb();
  for (const c of chats) {
    await conn.runAsync(
      `INSERT INTO cached_chats (id, peer_id, peer_username, peer_name, peer_public_key, peer_avatar_color, peer_online, last_preview, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         peer_name = excluded.peer_name,
         peer_public_key = excluded.peer_public_key,
         peer_online = excluded.peer_online,
         last_preview = excluded.last_preview,
         updated_at = excluded.updated_at`,
      [c.id, c.peerId, c.peerUsername, c.peerName, c.peerPublicKey, c.peerAvatarColor, c.peerOnline, c.lastPreview, c.updatedAt],
    );
  }
}

export async function getCachedChats(): Promise<CachedChatRow[]> {
  const conn = getDb();
  if (!conn) return [];
  await initLocalDb();
  return conn.getAllAsync<CachedChatRow>(
    `SELECT id, peer_id as peerId, peer_username as peerUsername, peer_name as peerName,
            peer_public_key as peerPublicKey, peer_avatar_color as peerAvatarColor,
            peer_online as peerOnline, last_preview as lastPreview, updated_at as updatedAt
     FROM cached_chats ORDER BY updated_at DESC`,
  );
}

export async function upsertCachedMessage(m: CachedMessageRow): Promise<void> {
  const conn = getDb();
  if (!conn) return;
  await initLocalDb();
  await conn.runAsync(
    `INSERT INTO cached_messages (
       local_id, server_id, conversation_id, sender_id, msg_type, plaintext,
       media_id, file_name, mime_type, size_bytes, duration_ms, file_key, file_nonce,
       local_uri, reply_to_id, reply_to_text, status, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(local_id) DO UPDATE SET
       server_id = COALESCE(excluded.server_id, cached_messages.server_id),
       media_id = COALESCE(excluded.media_id, cached_messages.media_id),
       local_uri = COALESCE(cached_messages.local_uri, excluded.local_uri),
       status = excluded.status`,
    [
      m.localId, m.serverId, m.conversationId, m.senderId, m.msgType, m.plaintext,
      m.mediaId, m.fileName, m.mimeType, m.sizeBytes, m.durationMs, m.fileKey, m.fileNonce,
      m.localUri, m.replyToId, m.replyToText, m.status, m.createdAt,
    ],
  );
}

export async function deleteCachedMessage(localId: string): Promise<void> {
  const conn = getDb();
  if (!conn) return;
  await initLocalDb();
  await conn.runAsync("DELETE FROM cached_messages WHERE local_id = ?", [localId]);
}

export async function deleteCachedMessageByServerId(serverId: number): Promise<void> {
  const conn = getDb();
  if (!conn) return;
  await initLocalDb();
  await conn.runAsync("DELETE FROM cached_messages WHERE server_id = ?", [serverId]);
}

export async function updateMessageLocalUri(localId: string, localUri: string): Promise<void> {
  const conn = getDb();
  if (!conn) return;
  await initLocalDb();
  await conn.runAsync("UPDATE cached_messages SET local_uri = ? WHERE local_id = ?", [localUri, localId]);
}

export async function updateMessagesReceiptByServerIds(serverIds: number[], status: "delivered" | "read"): Promise<void> {
  const conn = getDb();
  if (!conn || serverIds.length === 0) return;
  await initLocalDb();
  const placeholders = serverIds.map(() => "?").join(",");
  await conn.runAsync(
    `UPDATE cached_messages SET status = ? WHERE server_id IN (${placeholders}) AND status != 'read'`,
    [status, ...serverIds],
  );
}

export async function getCachedMessages(convId: number): Promise<CachedMessageRow[]> {
  const conn = getDb();
  if (!conn) return [];
  await initLocalDb();
  return conn.getAllAsync<CachedMessageRow>(
    `SELECT local_id as localId, server_id as serverId, conversation_id as conversationId,
            sender_id as senderId, msg_type as msgType, plaintext, media_id as mediaId,
            file_name as fileName, mime_type as mimeType, size_bytes as sizeBytes,
            duration_ms as durationMs, file_key as fileKey, file_nonce as fileNonce,
            local_uri as localUri, reply_to_id as replyToId, reply_to_text as replyToText,
            status, created_at as createdAt
     FROM cached_messages WHERE conversation_id = ? ORDER BY created_at ASC`,
    [convId],
  );
}

export async function enqueueOutbox(item: OutboxItem): Promise<void> {
  const conn = getDb();
  if (!conn) return;
  await initLocalDb();
  await conn.runAsync(
    `INSERT OR REPLACE INTO outbox_queue
     (local_id, conversation_id, msg_type, plaintext, local_uri, file_name, mime_type, size_bytes, duration_ms, reply_to_id, reply_to_text, members_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      item.localId, item.conversationId, item.msgType, item.plaintext,
      item.localUri, item.fileName, item.mimeType, item.sizeBytes, item.durationMs,
      item.replyToId, item.replyToText, item.membersJson, item.createdAt,
    ],
  );
}

export async function getOutboxItems(): Promise<OutboxItem[]> {
  const conn = getDb();
  if (!conn) return [];
  await initLocalDb();
  return conn.getAllAsync<OutboxItem>(
    `SELECT local_id as localId, conversation_id as conversationId, msg_type as msgType,
            plaintext, local_uri as localUri, file_name as fileName, mime_type as mimeType,
            size_bytes as sizeBytes, duration_ms as durationMs, reply_to_id as replyToId,
            reply_to_text as replyToText, members_json as membersJson, created_at as createdAt
     FROM outbox_queue ORDER BY created_at ASC`,
  );
}

export async function removeOutboxItem(localId: string): Promise<void> {
  const conn = getDb();
  if (!conn) return;
  await initLocalDb();
  await conn.runAsync("DELETE FROM outbox_queue WHERE local_id = ?", [localId]);
}
