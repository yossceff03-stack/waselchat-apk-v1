import { useThemeContext } from "@/lib/theme-provider";

export const lightPalette = {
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
  myBubble: "#10232B",
  myText: "#FFFFFF",
  theirBubble: "#FFFFFF",
  theirText: "#10232B",
  badgeBg: "#E9F9F3",
  chipBg: "#EFF3F1",
};

export const darkPalette: typeof lightPalette = {
  ink: "#EEF4F3",
  inkSoft: "#B3C3C6",
  mint: "#69E5C1",
  mintDeep: "#52D8B4",
  sky: "#7EC4F2",
  canvas: "#0D1A20",
  panel: "#152831",
  line: "#223B46",
  muted: "#7F979D",
  danger: "#F08A8A",
  lavender: "#B6A5F8",
  myBubble: "#1C5A4C",
  myText: "#FFFFFF",
  theirBubble: "#172C36",
  theirText: "#EEF4F3",
  badgeBg: "#13352E",
  chipBg: "#1D3540",
};

export const waselColors = lightPalette;

export function useWaselColors() {
  const { colorScheme } = useThemeContext();
  return colorScheme === "dark" ? darkPalette : lightPalette;
}

export type ChatWallpaperId = "default" | "mint" | "sky" | "night" | "sand" | "custom";

export const CHAT_WALLPAPERS: Array<{ id: Exclude<ChatWallpaperId, "custom">; label: string; light: string; dark: string }> = [
  { id: "default", label: "الافتراضي", light: "#F7F8F5", dark: "#0D1A20" },
  { id: "mint", label: "نعناعي هادئ", light: "#EAF8F3", dark: "#0E2420" },
  { id: "sky", label: "سماوي", light: "#EDF6FC", dark: "#0F1E2B" },
  { id: "sand", label: "دافئ", light: "#F7F3EA", dark: "#1E1B16" },
  { id: "night", label: "كحلي عميق", light: "#E8EEF1", dark: "#081116" },
];

export type MessageKind = "text" | "image" | "video" | "audio" | "music" | "file";
export type DeliveryStatus = "pending" | "sent" | "delivered" | "read" | "failed";

export type ChatMember = {
  id: number;
  username: string;
  displayName: string;
  bio?: string;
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
  replyToId?: number | null;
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
  replyToText?: string;
};
