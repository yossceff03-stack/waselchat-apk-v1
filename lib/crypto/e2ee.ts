import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import nacl from "tweetnacl";
import type { DecryptedPayload, EncryptedKeyEnvelope, EncryptedMessage } from "@/constants/wasel";

nacl.setPRNG((x, n) => {
  const bytes = Crypto.getRandomBytes(n);
  for (let i = 0; i < n; i++) x[i] = bytes[i];
});

const B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function toBase64(bytes: Uint8Array): string {
  let result = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    result += B64_CHARS[b0 >> 2];
    result += B64_CHARS[((b0 & 3) << 4) | (b1 >> 4)];
    result += i + 1 < bytes.length ? B64_CHARS[((b1 & 15) << 2) | (b2 >> 6)] : "=";
    result += i + 2 < bytes.length ? B64_CHARS[b2 & 63] : "=";
  }
  return result;
}

export function fromBase64(input: string): Uint8Array {
  const clean = input.replace(/[^A-Za-z0-9+/=]/g, "");
  const len = clean.length;
  let padding = 0;
  if (clean.endsWith("==")) padding = 2;
  else if (clean.endsWith("=")) padding = 1;
  const out = new Uint8Array((len * 3) / 4 - padding);
  let outIdx = 0;
  for (let i = 0; i < len; i += 4) {
    const c0 = B64_CHARS.indexOf(clean[i]);
    const c1 = B64_CHARS.indexOf(clean[i + 1]);
    const c2 = B64_CHARS.indexOf(clean[i + 2]);
    const c3 = B64_CHARS.indexOf(clean[i + 3]);
    out[outIdx++] = (c0 << 2) | (c1 >> 4);
    if (clean[i + 2] !== "=" && outIdx < out.length) out[outIdx++] = ((c1 & 15) << 4) | (c2 >> 2);
    if (clean[i + 3] !== "=" && outIdx < out.length) out[outIdx++] = ((c2 & 3) << 6) | c3;
  }
  return out;
}

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder();

export type LocalKeyPair = { publicKey: string; secretKey: string };

function keyStorageName(username: string): string {
  const clean = username.toLowerCase().replace(/[^a-z0-9_.]/g, "_") || "default";
  return `wasel_e2ee_key_${clean}`;
}

export async function saveKeyPair(username: string, pair: LocalKeyPair): Promise<void> {
  const keyName = keyStorageName(username);
  const serialized = JSON.stringify(pair);
  if (Platform.OS === "web") window.localStorage.setItem(keyName, serialized);
  else await SecureStore.setItemAsync(keyName, serialized);
}

export async function getOrCreateKeyPair(username: string): Promise<LocalKeyPair> {
  const keyName = keyStorageName(username);
  const raw = Platform.OS === "web" ? window.localStorage.getItem(keyName) : await SecureStore.getItemAsync(keyName);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as LocalKeyPair;
      if (parsed.publicKey && parsed.secretKey) return parsed;
    } catch { /* ignore */ }
  }
  const pair = nacl.box.keyPair();
  const created: LocalKeyPair = { publicKey: toBase64(pair.publicKey), secretKey: toBase64(pair.secretKey) };
  await saveKeyPair(username, created);
  return created;
}

export function encryptPrivateKeyForBackup(pair: LocalKeyPair, recoveryCode: string): string {
  const keyMaterial = nacl.hash(utf8Encoder.encode(recoveryCode.trim().toUpperCase())).slice(0, 32);
  const nonce = Crypto.getRandomBytes(24);
  const boxed = nacl.secretbox(utf8Encoder.encode(JSON.stringify(pair)), nonce, keyMaterial);
  return JSON.stringify({ nonce: toBase64(nonce), cipher: toBase64(boxed) });
}

export function decryptPrivateKeyFromBackup(backupJson: string, recoveryCode: string): LocalKeyPair | null {
  try {
    const parsed = JSON.parse(backupJson) as { nonce: string; cipher: string };
    const keyMaterial = nacl.hash(utf8Encoder.encode(recoveryCode.trim().toUpperCase())).slice(0, 32);
    const opened = nacl.secretbox.open(fromBase64(parsed.cipher), fromBase64(parsed.nonce), keyMaterial);
    return opened ? (JSON.parse(utf8Decoder.decode(opened)) as LocalKeyPair) : null;
  } catch {
    return null;
  }
}

export function encryptBinaryBase64(plainBase64: string): {
  ciphertext: string;
  nonce: string;
  fileKey: string;
} {
  const fileKey = Crypto.getRandomBytes(32);
  const nonce = Crypto.getRandomBytes(24);
  const plainBytes = fromBase64(plainBase64);
  const cipherBytes = nacl.secretbox(plainBytes, nonce, fileKey);
  return {
    ciphertext: toBase64(cipherBytes),
    nonce: toBase64(nonce),
    fileKey: toBase64(fileKey),
  };
}

export function decryptBinaryToBase64(
  ciphertextBase64: string,
  nonceBase64: string,
  fileKeyBase64: string,
): string | null {
  try {
    const opened = nacl.secretbox.open(
      fromBase64(ciphertextBase64),
      fromBase64(nonceBase64),
      fromBase64(fileKeyBase64),
    );
    return opened ? toBase64(opened) : null;
  } catch {
    return null;
  }
}

export function encryptPayloadForMembers(
  payload: DecryptedPayload,
  myPair: LocalKeyPair,
  members: Array<{ id: number; publicKey: string }>,
) {
  const msgKey = Crypto.getRandomBytes(32);
  const msgNonce = Crypto.getRandomBytes(24);
  const ciphertext = nacl.secretbox(utf8Encoder.encode(JSON.stringify(payload)), msgNonce, msgKey);
  const mySecretBytes = fromBase64(myPair.secretKey);
  const encryptedKeys: Record<string, EncryptedKeyEnvelope> = {};

  for (const member of members) {
    const wrapNonce = Crypto.getRandomBytes(24);
    const wrapped = nacl.box(msgKey, wrapNonce, fromBase64(member.publicKey), mySecretBytes);
    encryptedKeys[String(member.id)] = { nonce: toBase64(wrapNonce), key: toBase64(wrapped) };
  }

  return {
    ciphertext: toBase64(ciphertext),
    nonce: toBase64(msgNonce),
    senderPublicKey: myPair.publicKey,
    encryptedKeys,
  };
}

export function decryptPayload(
  msg: EncryptedMessage,
  myUserId: number,
  myPair: LocalKeyPair | null,
): DecryptedPayload {
  if (!myPair) return { type: "text", text: "🔒 لا يوجد مفتاح فك تشفير على هذا الجهاز" };
  const envelope = msg.encryptedKeys?.[String(myUserId)];
  if (!envelope) return { type: "text", text: "🔒 رسالة غير موجهة لمفتاحك" };

  try {
    const msgKey = nacl.box.open(
      fromBase64(envelope.key),
      fromBase64(envelope.nonce),
      fromBase64(msg.senderPublicKey),
      fromBase64(myPair.secretKey),
    );
    if (!msgKey) return { type: "text", text: "🔒 تعذر فك التشفير (مفتاح جهاز سابق)" };

    const plainBytes = nacl.secretbox.open(fromBase64(msg.ciphertext), fromBase64(msg.nonce), msgKey);
    if (!plainBytes) return { type: "text", text: "🔒 رسالة مشفرة تالفة" };

    const rawText = utf8Decoder.decode(plainBytes);
    if (rawText.startsWith("{")) {
      try {
        const parsed = JSON.parse(rawText) as DecryptedPayload;
        if (parsed && parsed.type) return parsed;
      } catch { /* fallback to plain text */ }
    }
    return { type: "text", text: rawText };
  } catch {
    return { type: "text", text: "🔒 تعذر فك التشفير" };
  }
}

export function decryptMessage(msg: EncryptedMessage, myUserId: number, myPair: LocalKeyPair | null): string {
  const p = decryptPayload(msg, myUserId, myPair);
  if (p.type === "image") return "📷 صورة";
  if (p.type === "audio") return "🎤 رسالة صوتية";
  if (p.type === "file") return `📎 ${p.fileName || "ملف"}`;
  return p.text;
}
