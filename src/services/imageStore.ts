// 圖片專用儲存層（IndexedDB + 記憶體快取）：
// 讓知識庫與專案備忘支援截圖貼上／插圖，同時不佔用 localStorage 5MB 配額與每日快照空間。
import { newId } from './storage';

const DB_NAME = 'pe-pm-images';
const DB_VERSION = 1;
const STORE_NAME = 'images';

const MAX_DIMENSION = 1600;
const SKIP_COMPRESS_BYTES = 120 * 1024;
const WEBP_QUALITY = 0.82;
const JPEG_QUALITY = 0.84;

export interface StoredImage {
  id: string;
  dataUrl: string;
  name?: string;
  mimeType: string;
  bytes: number;
  width?: number;
  height?: number;
  createdAt: string;
}

const memoryCache = new Map<string, StoredImage>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openImageDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('無法讀取圖片內容'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('無法讀取圖片內容'));
    reader.readAsDataURL(blob);
  });
}

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const base64Len = dataUrl.length - commaIdx - 1;
  return Math.round((base64Len * 3) / 4);
}

function extractMimeFromDataUrl(dataUrl: string, fallback = 'image/png'): string {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
  return match ? match[1] : fallback;
}

function loadImageElement(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('圖片解碼失敗'));
    img.src = dataUrl;
  });
}

/**
 * 自動壓縮大尺寸圖片（最大寬高 1600px，優先 WebP 0.82，不支援則退回 JPEG 0.84）；
 * 小於 120KB 且未超寬的圖片或 GIF 直接保留原圖以維持清晰度。
 */
export async function compressImageFile(
  file: Blob,
  name?: string
): Promise<{ dataUrl: string; mimeType: string; bytes: number; width?: number; height?: number; name?: string }> {
  const rawDataUrl = await readBlobAsDataUrl(file);
  const rawMime = file.type || extractMimeFromDataUrl(rawDataUrl);
  const rawBytes = estimateDataUrlBytes(rawDataUrl);

  // GIF（可能是動圖）或無 Canvas 環境（測試環境）直接保留原檔
  if (rawMime === 'image/gif' || typeof document === 'undefined') {
    return { dataUrl: rawDataUrl, mimeType: rawMime, bytes: rawBytes, name };
  }

  try {
    const img = await loadImageElement(rawDataUrl);
    const origW = img.naturalWidth || img.width;
    const origH = img.naturalHeight || img.height;
    if (!origW || !origH) {
      return { dataUrl: rawDataUrl, mimeType: rawMime, bytes: rawBytes, name };
    }

    const scale = Math.min(1, MAX_DIMENSION / Math.max(origW, origH));
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));

    if (scale === 1 && rawBytes <= SKIP_COMPRESS_BYTES) {
      return { dataUrl: rawDataUrl, mimeType: rawMime, bytes: rawBytes, width: origW, height: origH, name };
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { dataUrl: rawDataUrl, mimeType: rawMime, bytes: rawBytes, width: origW, height: origH, name };
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);

    // 優先嘗試 WebP，不支援時改用 JPEG（若是含透明底 PNG 且未縮放則比較大小避免膨脹）
    let candidate = canvas.toDataURL('image/webp', WEBP_QUALITY);
    if (!candidate.startsWith('data:image/webp')) {
      candidate = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    }

    const candidateBytes = estimateDataUrlBytes(candidate);
    if (scale === 1 && candidateBytes >= rawBytes) {
      return { dataUrl: rawDataUrl, mimeType: rawMime, bytes: rawBytes, width: origW, height: origH, name };
    }

    return {
      dataUrl: candidate,
      mimeType: extractMimeFromDataUrl(candidate, rawMime),
      bytes: candidateBytes,
      width: targetW,
      height: targetH,
      name,
    };
  } catch {
    return { dataUrl: rawDataUrl, mimeType: rawMime, bytes: rawBytes, name };
  }
}

export async function putImageRecord(record: StoredImage): Promise<void> {
  memoryCache.set(record.id, record);
  if (!hasIndexedDb()) return;
  try {
    const db = await openImageDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('[imageStore] Failed to persist image in IndexedDB', err);
  }
}

export async function saveImageFromFile(file: Blob, name?: string): Promise<StoredImage> {
  const compressed = await compressImageFile(file, name);
  const record: StoredImage = {
    id: `img-${newId()}`,
    dataUrl: compressed.dataUrl,
    name: compressed.name,
    mimeType: compressed.mimeType,
    bytes: compressed.bytes,
    width: compressed.width,
    height: compressed.height,
    createdAt: new Date().toISOString(),
  };
  await putImageRecord(record);
  return record;
}

export async function getImage(id: string): Promise<StoredImage | undefined> {
  const cached = memoryCache.get(id);
  if (cached) return cached;
  if (!hasIndexedDb()) return undefined;
  try {
    const db = await openImageDb();
    const record = await new Promise<StoredImage | undefined>((resolve, reject) => {
      const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as StoredImage | undefined);
      req.onerror = () => reject(req.error);
    });
    if (record) memoryCache.set(record.id, record);
    return record;
  } catch {
    return undefined;
  }
}

export async function getImageDataUrl(id: string): Promise<string | undefined> {
  const record = await getImage(id);
  return record?.dataUrl;
}

export async function deleteImage(id: string): Promise<void> {
  memoryCache.delete(id);
  if (!hasIndexedDb()) return;
  try {
    const db = await openImageDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch { /* ignore */ }
}

export async function listAllImages(): Promise<StoredImage[]> {
  if (!hasIndexedDb()) {
    return Array.from(memoryCache.values());
  }
  try {
    const db = await openImageDb();
    const records = await new Promise<StoredImage[]>((resolve, reject) => {
      const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredImage[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    for (const r of records) memoryCache.set(r.id, r);
    return records;
  } catch {
    return Array.from(memoryCache.values());
  }
}

export async function exportReferencedImages(
  referencedIds: Set<string>
): Promise<Record<string, StoredImage>> {
  const result: Record<string, StoredImage> = {};
  if (referencedIds.size === 0) return result;
  for (const id of referencedIds) {
    const record = await getImage(id);
    if (record) {
      result[id] = record;
    }
  }
  return result;
}

export async function importImagesMap(images: Record<string, StoredImage>): Promise<void> {
  const entries = Object.values(images);
  for (const rec of entries) {
    if (!rec || typeof rec.id !== 'string' || typeof rec.dataUrl !== 'string') continue;
    if (!rec.dataUrl.startsWith('data:image/')) continue;
    const normalized: StoredImage = {
      id: rec.id,
      dataUrl: rec.dataUrl,
      name: typeof rec.name === 'string' ? rec.name : undefined,
      mimeType: typeof rec.mimeType === 'string' ? rec.mimeType : extractMimeFromDataUrl(rec.dataUrl),
      bytes: typeof rec.bytes === 'number' ? rec.bytes : estimateDataUrlBytes(rec.dataUrl),
      width: typeof rec.width === 'number' ? rec.width : undefined,
      height: typeof rec.height === 'number' ? rec.height : undefined,
      createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : new Date().toISOString(),
    };
    await putImageRecord(normalized);
  }
}

export async function getImageStorageStats(): Promise<{ count: number; totalBytes: number }> {
  const all = await listAllImages();
  let totalBytes = 0;
  for (const item of all) {
    totalBytes += typeof item.bytes === 'number' ? item.bytes : estimateDataUrlBytes(item.dataUrl);
  }
  return { count: all.length, totalBytes };
}

export async function clearAllImages(): Promise<void> {
  memoryCache.clear();
  if (!hasIndexedDb()) return;
  try {
    const db = await openImageDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch { /* ignore */ }
}

export async function pruneUnreferencedImages(keepIds: Set<string>): Promise<void> {
  const all = await listAllImages();
  for (const img of all) {
    if (!keepIds.has(img.id)) {
      await deleteImage(img.id);
    }
  }
}

/** 測試輔助：清空記憶體快取（IndexedDB 僅於瀏覽器實際存在）。 */
export function clearImageMemoryCache(): void {
  memoryCache.clear();
}
