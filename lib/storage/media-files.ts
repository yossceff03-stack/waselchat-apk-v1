import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";
import type { ChatWallpaperId, MessageKind } from "@/constants/wasel";

export type MediaCategory = "images" | "video" | "audio" | "music" | "files";

const ROOT_DIR = `${FileSystem.documentDirectory ?? ""}wasel_media/`;
const SAF_DIR_KEY = "wasel:android-media-saf-uri";
const WALLPAPER_KEY = "wasel:chat-wallpaper";

export const MEDIA_DIRS: Record<MediaCategory, string> = {
  images: `${ROOT_DIR}images/`,
  video: `${ROOT_DIR}video/`,
  audio: `${ROOT_DIR}audio/`,
  music: `${ROOT_DIR}music/`,
  files: `${ROOT_DIR}files/`,
};

export function categoryFromMsgType(type: Exclude<MessageKind, "text">): MediaCategory {
  if (type === "image") return "images";
  if (type === "video") return "video";
  if (type === "audio") return "audio";
  if (type === "music") return "music";
  return "files";
}

export async function ensureMediaDirs(): Promise<void> {
  if (Platform.OS === "web" || !FileSystem.documentDirectory) return;
  for (const dir of Object.values(MEDIA_DIRS)) {
    const info = await FileSystem.getInfoAsync(dir);
    if (!info.exists) await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
}

export async function readFileAsBase64(uri: string): Promise<string> {
  return FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
}

export async function saveBase64MediaLocally(params: {
  id: string;
  category: MediaCategory;
  fileName: string;
  mimeType?: string;
  base64Data: string;
}): Promise<string> {
  if (Platform.OS === "web" || !FileSystem.documentDirectory) return "";
  await ensureMediaDirs();
  const safeName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, "_") || "media.bin";
  const targetUri = `${MEDIA_DIRS[params.category]}${params.id}_${safeName}`;
  await FileSystem.writeAsStringAsync(targetUri, params.base64Data, {
    encoding: FileSystem.EncodingType.Base64,
  });
  void exportBase64ToSafIfConnected(safeName, params.mimeType || "application/octet-stream", params.base64Data);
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

export async function connectAndroidMediaFolder(): Promise<string | null> {
  if (Platform.OS !== "android") return null;
  const initialUri = FileSystem.StorageAccessFramework.getUriForDirectoryInRoot("Android/media");
  const perm = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync(initialUri);
  if (!perm.granted) return null;
  await AsyncStorage.setItem(SAF_DIR_KEY, perm.directoryUri);
  return perm.directoryUri;
}

export async function getSavedAndroidMediaFolder(): Promise<string | null> {
  return AsyncStorage.getItem(SAF_DIR_KEY);
}

export async function disconnectAndroidMediaFolder(): Promise<void> {
  await AsyncStorage.removeItem(SAF_DIR_KEY);
}

async function exportBase64ToSafIfConnected(fileName: string, mimeType: string, base64Data: string) {
  if (Platform.OS !== "android") return;
  try {
    const dirUri = await getSavedAndroidMediaFolder();
    if (!dirUri) return;
    const fileUri = await FileSystem.StorageAccessFramework.createFileAsync(dirUri, fileName, mimeType);
    await FileSystem.writeAsStringAsync(fileUri, base64Data, { encoding: FileSystem.EncodingType.Base64 });
  } catch { /* تجاهل إذا انتهت صلاحية المجلد */ }
}

export async function exportLocalFileToAndroidMedia(localUri: string, fileName: string, mimeType: string): Promise<boolean> {
  if (Platform.OS !== "android") return false;
  let dirUri = await getSavedAndroidMediaFolder();
  if (!dirUri) dirUri = await connectAndroidMediaFolder();
  if (!dirUri) return false;
  const b64 = await readFileAsBase64(localUri);
  const dest = await FileSystem.StorageAccessFramework.createFileAsync(dirUri, fileName, mimeType);
  await FileSystem.writeAsStringAsync(dest, b64, { encoding: FileSystem.EncodingType.Base64 });
  return true;
}

async function getDirSize(dir: string): Promise<number> {
  if (Platform.OS === "web" || !FileSystem.documentDirectory) return 0;
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) return 0;
  const entries = await FileSystem.readDirectoryAsync(dir);
  let total = 0;
  for (const name of entries) {
    const fInfo = await FileSystem.getInfoAsync(`${dir}${name}`);
    if (fInfo.exists && !fInfo.isDirectory && typeof fInfo.size === "number") total += fInfo.size;
  }
  return total;
}

export async function getLocalMediaStats() {
  const [imagesBytes, videoBytes, audioBytes, musicBytes, filesBytes] = await Promise.all([
    getDirSize(MEDIA_DIRS.images),
    getDirSize(MEDIA_DIRS.video),
    getDirSize(MEDIA_DIRS.audio),
    getDirSize(MEDIA_DIRS.music),
    getDirSize(MEDIA_DIRS.files),
  ]);
  return {
    imagesBytes,
    videoBytes,
    audioBytes,
    musicBytes,
    filesBytes,
    totalBytes: imagesBytes + videoBytes + audioBytes + musicBytes + filesBytes,
  };
}

export async function clearMediaCategory(category: MediaCategory): Promise<void> {
  if (Platform.OS === "web" || !FileSystem.documentDirectory) return;
  const dir = MEDIA_DIRS[category];
  if ((await FileSystem.getInfoAsync(dir)).exists) {
    await FileSystem.deleteAsync(dir, { idempotent: true });
  }
  await ensureMediaDirs();
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export type WallpaperSetting = { id: ChatWallpaperId; customUri?: string };

export async function getChatWallpaper(): Promise<WallpaperSetting> {
  const raw = await AsyncStorage.getItem(WALLPAPER_KEY);
  if (!raw) return { id: "default" };
  try {
    return JSON.parse(raw) as WallpaperSetting;
  } catch {
    return { id: "default" };
  }
}

export async function saveChatWallpaper(setting: WallpaperSetting): Promise<void> {
  await AsyncStorage.setItem(WALLPAPER_KEY, JSON.stringify(setting));
}
