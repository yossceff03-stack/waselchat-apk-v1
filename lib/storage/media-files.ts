import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";

export type MediaCategory = "images" | "audio" | "files";

const ROOT_DIR = `${FileSystem.documentDirectory ?? ""}wasel_media/`;

export const MEDIA_DIRS: Record<MediaCategory, string> = {
  images: `${ROOT_DIR}images/`,
  audio: `${ROOT_DIR}audio/`,
  files: `${ROOT_DIR}files/`,
};

export function categoryFromMsgType(type: "image" | "audio" | "file"): MediaCategory {
  if (type === "image") return "images";
  if (type === "audio") return "audio";
  return "files";
}

export async function ensureMediaDirs(): Promise<void> {
  if (Platform.OS === "web" || !FileSystem.documentDirectory) return;
  for (const dir of Object.values(MEDIA_DIRS)) {
    const info = await FileSystem.getInfoAsync(dir);
    if (!info.exists) {
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    }
  }
}

export async function readFileAsBase64(uri: string): Promise<string> {
  return FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
}

export async function saveBase64MediaLocally(params: {
  id: string;
  category: MediaCategory;
  fileName: string;
  base64Data: string;
}): Promise<string> {
  if (Platform.OS === "web" || !FileSystem.documentDirectory) return "";
  await ensureMediaDirs();
  const safeName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, "_") || "media.bin";
  const targetUri = `${MEDIA_DIRS[params.category]}${params.id}_${safeName}`;
  await FileSystem.writeAsStringAsync(targetUri, params.base64Data, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return targetUri;
}

export async function copyPickedFileLocally(params: {
  id: string;
  category: MediaCategory;
  fileName: string;
  sourceUri: string;
}): Promise<string> {
  if (Platform.OS === "web" || !FileSystem.documentDirectory) return params.sourceUri;
  await ensureMediaDirs();
  const safeName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, "_") || "file.bin";
  const targetUri = `${MEDIA_DIRS[params.category]}${params.id}_${safeName}`;
  await FileSystem.copyAsync({ from: params.sourceUri, to: targetUri });
  return targetUri;
}

export async function fileExists(uri: string | null | undefined): Promise<boolean> {
  if (!uri || Platform.OS === "web") return false;
  const info = await FileSystem.getInfoAsync(uri);
  return info.exists;
}

async function getDirSize(dir: string): Promise<number> {
  if (Platform.OS === "web" || !FileSystem.documentDirectory) return 0;
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) return 0;
  const entries = await FileSystem.readDirectoryAsync(dir);
  let total = 0;
  for (const name of entries) {
    const fInfo = await FileSystem.getInfoAsync(`${dir}${name}`);
    if (fInfo.exists && !fInfo.isDirectory && typeof fInfo.size === "number") {
      total += fInfo.size;
    }
  }
  return total;
}

export async function getLocalMediaStats(): Promise<{
  imagesBytes: number;
  audioBytes: number;
  filesBytes: number;
  totalBytes: number;
}> {
  const [imagesBytes, audioBytes, filesBytes] = await Promise.all([
    getDirSize(MEDIA_DIRS.images),
    getDirSize(MEDIA_DIRS.audio),
    getDirSize(MEDIA_DIRS.files),
  ]);
  return {
    imagesBytes,
    audioBytes,
    filesBytes,
    totalBytes: imagesBytes + audioBytes + filesBytes,
  };
}

export async function clearMediaCategory(category: MediaCategory): Promise<void> {
  if (Platform.OS === "web" || !FileSystem.documentDirectory) return;
  const dir = MEDIA_DIRS[category];
  const info = await FileSystem.getInfoAsync(dir);
  if (info.exists) {
    await FileSystem.deleteAsync(dir, { idempotent: true });
  }
  await ensureMediaDirs();
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
