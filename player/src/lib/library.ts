import type { Track } from "./types";
import { dbClear, dbDelete, dbGet, dbGetAll, dbKeys, dbPut, dbPutMany } from "./db";
import { scanRoot, type ScanProgress } from "./scan";

export interface LibState {
  ready: boolean;
  tracks: Track[];
  rootName: string | null;
  scanning: boolean;
  progress: ScanProgress | null;
  error: string | null;
}

type PermHandle = FileSystemHandle & {
  queryPermission(d: { mode: "read" }): Promise<PermissionState>;
  requestPermission(d: { mode: "read" }): Promise<PermissionState>;
};

class LibraryStore {
  state: LibState = { ready: false, tracks: [], rootName: null, scanning: false, progress: null, error: null };
  private subs = new Set<() => void>();
  private root: FileSystemDirectoryHandle | null = null;
  private granted = false;
  private map = new Map<string, Track>();
  private knownCovers = new Set<string>();
  private coverUrls = new Map<string, Promise<string | undefined>>();

  subscribe = (f: () => void) => {
    this.subs.add(f);
    return () => this.subs.delete(f);
  };
  getSnapshot = () => this.state;
  private set(p: Partial<LibState>) {
    this.state = { ...this.state, ...p };
    this.subs.forEach((f) => f());
  }

  async init() {
    try {
      const [tracks, root, covers] = await Promise.all([
        dbGetAll<Track>("tracks"),
        dbGet<FileSystemDirectoryHandle>("meta", "root"),
        dbKeys("covers"),
      ]);
      tracks.forEach((t) => this.map.set(t.id, t));
      covers.forEach((k) => this.knownCovers.add(String(k)));
      this.root = root ?? null;
      this.set({ ready: true, tracks: Array.from(this.map.values()), rootName: root?.name ?? null });
    } catch (e) {
      this.set({ ready: true, error: `Couldn't open the local library: ${String(e)}` });
    }
  }

  trackById(id: string): Track | undefined {
    return this.map.get(id);
  }

  /** Must be called from a user gesture the first time after launch. */
  async ensureAccess(): Promise<void> {
    if (this.granted || !this.root) return;
    const h = this.root as unknown as PermHandle;
    let p = await h.queryPermission({ mode: "read" });
    if (p !== "granted") p = await h.requestPermission({ mode: "read" });
    if (p !== "granted") throw new Error("Permission to read your music folder was denied.");
    this.granted = true;
  }

  async getFile(t: Track): Promise<File> {
    await this.ensureAccess();
    if (!t.handle) throw new Error("This track has no file handle. Rescan your library.");
    try {
      return await t.handle.getFile();
    } catch (e) {
      // Some engines grant per-handle; ask once for this file before giving up.
      const h = t.handle as unknown as PermHandle;
      if ((await h.requestPermission({ mode: "read" })) === "granted") return t.handle.getFile();
      throw e;
    }
  }

  async chooseFolder() {
    const picker = (window as unknown as { showDirectoryPicker?: (o: object) => Promise<FileSystemDirectoryHandle> })
      .showDirectoryPicker;
    if (!picker) {
      this.set({ error: "This environment can't open folders (no File System Access support)." });
      return;
    }
    let handle: FileSystemDirectoryHandle;
    try {
      handle = await picker.call(window, { mode: "read", id: "player-music" });
    } catch (e) {
      if ((e as DOMException).name === "AbortError") return;
      this.set({ error: String(e) });
      return;
    }
    const changed = !this.root || !(await this.root.isSameEntry(handle));
    this.root = handle;
    this.granted = true;
    await dbPut("meta", handle, "root");
    if (changed) {
      // Different folder: start clean so old tracks don't linger.
      this.map.clear();
      await dbClear("tracks");
    }
    this.set({ rootName: handle.name, tracks: Array.from(this.map.values()), error: null });
    await this.scan();
  }

  async rescan() {
    if (!this.root) return;
    try {
      await this.ensureAccess();
    } catch (e) {
      this.set({ error: (e as Error).message });
      return;
    }
    await this.scan();
  }

  private async scan() {
    if (!this.root || this.state.scanning) return;
    this.set({ scanning: true, error: null, progress: { phase: "listing", found: 0, done: 0 } });
    try {
      const existing = new Map(this.map);
      const seen = await scanRoot(this.root, {
        existing,
        onProgress: (p) => this.set({ progress: p }),
        onBatch: (batch) => {
          batch.forEach((t) => this.map.set(t.id, t));
          void dbPutMany("tracks", batch);
          this.set({ tracks: Array.from(this.map.values()) });
        },
        saveCover: async (id, blob) => {
          if (this.knownCovers.has(id)) return;
          this.knownCovers.add(id);
          await dbPut("covers", blob, id);
        },
      });
      const gone = Array.from(this.map.keys()).filter((id) => !seen.has(id));
      gone.forEach((id) => this.map.delete(id));
      await dbDelete("tracks", gone);
      this.set({ tracks: Array.from(this.map.values()) });
    } catch (e) {
      this.set({ error: `Scan failed: ${String(e)}` });
    } finally {
      this.set({ scanning: false, progress: null });
    }
  }

  /** Object URL for a cached cover thumbnail (shared, created once per cover). */
  coverUrl(id: string): Promise<string | undefined> {
    let p = this.coverUrls.get(id);
    if (!p) {
      p = dbGet<Blob>("covers", id).then((b) => (b ? URL.createObjectURL(b) : undefined));
      this.coverUrls.set(id, p);
    }
    return p;
  }
}

export const library = new LibraryStore();
