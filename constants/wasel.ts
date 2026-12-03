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
  conversationId: number;
  senderId: number;
  ciphertext: string;
  nonce: string;
  senderPublicKey: string;
  encryptedKeys: Record<string, EncryptedKeyEnvelope>;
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
