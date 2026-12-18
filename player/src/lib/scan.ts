import { parseBlob } from "music-metadata";
import type { Track } from "./types";
import { buildSearch } from "./search";

export const AUDIO_EXT = new Set(["mp3", "flac", "ogg", "oga", "opus", "wav", "m4a", "aac", "weba"]);
const SKIP_DIRS = new Set(["$recycle.bin", "system volume information"]);

export interface ScanProgress {
  phase: "listing" | "reading" | "done";
  found: number;
  done: number;
  current?: string;
}

/** The subset of music-metadata output we rely on (makes the mapping testable). */
export interface MetaLike {
  common: {
    title?: string;
    artist?: string;
    albumArtist?: string;
    album?: string;
    trackNumber?: number;
    discNumber?: number;
    year?: number;
    genres?: string[];
    replayGainTrackGain?: { dB: number };
  };
  format: { duration?: number };
}

export function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i < 0 ? "" : name.slice(i + 1).toLowerCase();
}

export function stripExt(name: string): string {
  const i = name.lastIndexOf(".");
  return i < 0 ? name : name.slice(0, i);
}

export function baseName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** Turn parsed tags into a Track, with sensible fallbacks for untagged files. */
export function trackFromMetadata(
  meta: MetaLike | null,
  info: { path: string; size: number; mtime: number },
): Track {
  const c = meta?.common ?? {};
  const title = c.title?.trim() || stripExt(baseName(info.path));
  const artist = c.artist?.trim() || c.albumArtist?.trim() || "Unknown Artist";
  const album = c.album?.trim() || "Unknown Album";
  const albumArtist = c.albumArtist?.trim() || artist;
  const genre = c.genres?.[0]?.trim() || undefined;
  const dur = meta?.format.duration;
  const gain = c.replayGainTrackGain?.dB;
  return {
    id: info.path,
    path: info.path,
    title,
    artist,
    album,
    albumArtist,
    trackNo: c.trackNumber ?? 0,
    discNo: c.discNumber ?? 1,
    year: c.year,
    genre,
    duration: dur && isFinite(dur) ? dur : 0,
    rgGain: gain !== undefined && isFinite(gain) ? gain : undefined,
    size: info.size,
    mtime: info.mtime,
    search: buildSearch({ title, artist, album, albumArtist, genre }),
  };
}

async function sha1Hex(data: Uint8Array): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-1", data as unknown as BufferSource);
  return Array.from(new Uint8Array(buf).slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Downscale embedded art to a small webp so thousands of albums stay cheap. */
export async function thumbBlob(data: Uint8Array, mime: string, size = 320): Promise<Blob | null> {
  try {
    const src = new Blob([data as unknown as BlobPart], { type: mime || "image/jpeg" });
    if (typeof createImageBitmap === "undefined" || typeof OffscreenCanvas === "undefined") return src;
    const bmp = await createImageBitmap(src);
    const scale = Math.min(1, size / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    const canvas = new OffscreenCanvas(w, h);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    return await canvas.convertToBlob({ type: "image/webp", quality: 0.85 });
  } catch {
    return null;
  }
}

interface Entry {
  handle: FileSystemFileHandle;
  path: string;
}

async function collect(
  dir: FileSystemDirectoryHandle,
  prefix: string,
  audio: Entry[],
  lrcs: Map<string, FileSystemFileHandle>,
  signal?: AbortSignal,
): Promise<void> {
  for await (const [name, h] of dir.entries()) {
    if (signal?.aborted) return;
    if (h.kind === "directory") {
      if (name.startsWith(".") || SKIP_DIRS.has(name.toLowerCase())) continue;
      await collect(h as FileSystemDirectoryHandle, prefix + name + "/", audio, lrcs, signal);
    } else {
      const ext = extOf(name);
      if (AUDIO_EXT.has(ext)) audio.push({ handle: h as FileSystemFileHandle, path: prefix + name });
      else if (ext === "lrc") lrcs.set((prefix + stripExt(name)).toLowerCase(), h as FileSystemFileHandle);
    }
  }
}

export interface ScanOptions {
  existing: Map<string, Track>;
  onProgress: (p: ScanProgress) => void;
  /** Called with freshly read or refreshed tracks, in batches, so the UI can fill in while scanning. */
  onBatch: (tracks: Track[]) => void;
  saveCover: (id: string, blob: Blob) => Promise<void>;
  signal?: AbortSignal;
}

/** Walk the folder, read tags for new or changed files, reuse cached tags for the rest. Returns every path seen. */
export async function scanRoot(root: FileSystemDirectoryHandle, opts: ScanOptions): Promise<Set<string>> {
  const audio: Entry[] = [];
  const lrcs = new Map<string, FileSystemFileHandle>();
  opts.onProgress({ phase: "listing", found: 0, done: 0 });
  await collect(root, "", audio, lrcs, opts.signal);

  const seen = new Set(audio.map((e) => e.path));
  let done = 0;
  let batch: Track[] = [];
  const flush = () => {
    if (batch.length) {
      opts.onBatch(batch);
      batch = [];
    }
  };
  let next = 0;

  async function worker() {
    while (next < audio.length && !opts.signal?.aborted) {
      const e = audio[next++];
      try {
        const file = await e.handle.getFile();
        const old = opts.existing.get(e.path);
        let track: Track;
        if (old && old.size === file.size && old.mtime === file.lastModified) {
          track = { ...old, handle: e.handle };
        } else {
          let meta: Awaited<ReturnType<typeof parseBlob>> | null = null;
          try {
            meta = await parseBlob(file, { duration: true });
          } catch {
            meta = null; // unreadable tags: still list the file by name
          }
          track = trackFromMetadata(meta, { path: e.path, size: file.size, mtime: file.lastModified });
          track.handle = e.handle;
          const pic = meta?.common.picture?.[0];
          if (pic && pic.data.length > 0) {
            const id = await sha1Hex(pic.data);
            const blob = await thumbBlob(pic.data, pic.format);
            if (blob) {
              await opts.saveCover(id, blob);
              track.coverId = id;
            }
          }
        }
        const lh = lrcs.get(stripExt(e.path).toLowerCase());
        if (lh) {
          try {
            track.lrc = await (await lh.getFile()).text();
          } catch {
            delete track.lrc;
          }
        } else {
          delete track.lrc;
        }
        batch.push(track);
        if (batch.length >= 150) flush();
      } catch {
        // file vanished or is unreadable; it will be treated as removed
        seen.delete(e.path);
      }
      done++;
      if (done % 10 === 0 || done === audio.length) {
        opts.onProgress({ phase: "reading", found: audio.length, done, current: e.path });
      }
    }
  }

  await Promise.all(Array.from({ length: 6 }, worker));
  flush();
  opts.onProgress({ phase: "done", found: audio.length, done });
  return seen;
}
