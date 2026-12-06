import type { ChatMember, DecryptedPayload, EncryptedMessage, MessageKind } from "@/constants/wasel";
import { apiRequest } from "./api";
import { decryptBinaryToBase64, encryptBinaryBase64, encryptPayloadForMembers, type LocalKeyPair } from "./crypto/e2ee";
import { getOutboxItems, removeOutboxItem, updateMessageLocalUri, upsertCachedMessage } from "./storage/local-db";
import { categoryFromMsgType, readFileAsBase64, saveBase64MediaLocally } from "./storage/media-files";

let flushing = false;

export async function flushOutbox(myPair: LocalKeyPair | null): Promise<number> {
  if (!myPair || flushing) return 0;
  flushing = true;
  let sentCount = 0;

  try {
    const items = await getOutboxItems();
    for (const item of items) {
      try {
        const members = JSON.parse(item.membersJson) as ChatMember[];
        let payload: DecryptedPayload = {
          type: item.msgType,
          text: item.plaintext,
          replyToText: item.replyToText || undefined,
        };
        let mediaId: string | undefined;

        if (item.msgType !== "text" && item.localUri) {
          const plainB64 = await readFileAsBase64(item.localUri);
          const encMedia = encryptBinaryBase64(plainB64);
          const uploadRes = await apiRequest<{ mediaId: string }>("/api/media", {
            method: "POST",
            body: JSON.stringify({
              conversationId: item.conversationId,
              ciphertext: encMedia.ciphertext,
              nonce: encMedia.nonce,
              mimeType: item.mimeType || "application/octet-stream",
              fileName: item.fileName || "file.bin",
              sizeBytes: item.sizeBytes || 0,
            }),
          });
          mediaId = uploadRes.mediaId;
          payload = {
            type: item.msgType,
            text: item.plaintext,
            mediaId,
            fileName: item.fileName || undefined,
            mimeType: item.mimeType || undefined,
            sizeBytes: item.sizeBytes || undefined,
            durationMs: item.durationMs || undefined,
            fileKey: encMedia.fileKey,
            fileNonce: encMedia.nonce,
            replyToText: item.replyToText || undefined,
          };
        }

        const encBody = encryptPayloadForMembers(payload, myPair, members);
        const res = await apiRequest<{ message: EncryptedMessage }>(
          `/api/chats/${item.conversationId}/messages`,
          {
            method: "POST",
            body: JSON.stringify({
              clientMsgId: item.localId,
              msgType: item.msgType,
              mediaId,
              replyToId: item.replyToId || undefined,
              ...encBody,
            }),
          },
        );

        await upsertCachedMessage({
          localId: item.localId,
          serverId: res.message.id,
          conversationId: item.conversationId,
          senderId: res.message.senderId,
          msgType: item.msgType,
          plaintext: item.plaintext,
          mediaId: mediaId ?? null,
          fileName: item.fileName,
          mimeType: item.mimeType,
          sizeBytes: item.sizeBytes,
          durationMs: item.durationMs,
          fileKey: payload.fileKey ?? null,
          fileNonce: payload.fileNonce ?? null,
          localUri: item.localUri,
          replyToId: item.replyToId,
          replyToText: item.replyToText,
          status: res.message.readAt ? "read" : res.message.deliveredAt ? "delivered" : "sent",
          createdAt: res.message.createdAt,
        });

        await removeOutboxItem(item.localId);
        sentCount++;
      } catch {
        break;
      }
    }
  } finally {
    flushing = false;
  }
  return sentCount;
}

export async function downloadAndDecryptMedia(params: {
  localId: string;
  mediaId: string;
  msgType: Exclude<MessageKind, "text">;
  fileName: string;
  mimeType?: string;
  fileKey: string;
  fileNonce: string;
}): Promise<string> {
  const res = await apiRequest<{ ciphertext: string; nonce: string; mimeType?: string }>(`/api/media/${params.mediaId}`);
  const plainB64 = decryptBinaryToBase64(res.ciphertext, params.fileNonce || res.nonce, params.fileKey);
  if (!plainB64) throw new Error("تعذر فك تشفير الملف");

  const localUri = await saveBase64MediaLocally({
    id: params.mediaId,
    category: categoryFromMsgType(params.msgType),
    fileName: params.fileName,
    mimeType: params.mimeType || res.mimeType,
    base64Data: plainB64,
  });

  if (localUri) await updateMessageLocalUri(params.localId, localUri);
  return localUri;
}
