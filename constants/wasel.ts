export const waselColors = {
  ink: "#10232B",
  inkSoft: "#4F6269",
  mint: "#69E5C1",
  mintDeep: "#32B998",
  sky: "#9DD9FF",
  canvas: "#F7F8F5",
  panel: "#FFFFFF",
  line: "#E4EAE7",
  muted: "#8A9A9D",
  danger: "#E87878",
  lavender: "#C7B8FF",
};

export type MessageKind = "text" | "image" | "audio" | "file";
export type DeliveryStatus = "pending" | "sent" | "delivered" | "read" | "failed";

export type ChatMember = {
  id: number;
  username: string;
  displayName: string;
  publicKey: string;
  avatarColor: string;
  online?: boolean;
};

export type EncryptedKeyEnvelope = {
  nonce: string;
  key: string;
};

export type EncryptedMessage = {
  id: number;
  clientMsgId?: string | null;
  conversationId: number;
  senderId: number;
  msgType?: MessageKind;
  mediaId?: string | null;
  ciphertext: string;
  nonce: string;
  senderPublicKey: string;
  encryptedKeys: Record<string, EncryptedKeyEnvelope>;
  deliveredAt?: string | null;
  readAt?: string | null;
  createdAt: string;
};

export type ChatSummary = {
  id: number;
  type: string;
  title: string | null;
  updatedAt: string;
  members: ChatMember[];
  lastMessage: EncryptedMessage | null;
};

export type DecryptedPayload = {
  type: MessageKind;
  text: string;
  mediaId?: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  durationMs?: number;
  fileKey?: string;
  fileNonce?: string;
};
