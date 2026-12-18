import { Engine } from "./engine";
import { library } from "./library";
import { dbGet, dbPut } from "./db";
import type { Track } from "./types";

export type Repeat = "off" | "all" | "one";

export interface PlayerState {
  queue: Track[];
  index: number;
  playing: boolean;
  loading: boolean;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: Repeat;
  eq: number[];
  normalize: boolean;
  error: string | null;
}

export const EQ_PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  "Bass boost": [6, 5, 4, 2, 0, 0, 0, 0, 0, 0],
  "Treble boost": [0, 0, 0, 0, 0, 0, 2, 4, 5, 6],
  Vocal: [-2, -1, 0, 2, 4, 4, 3, 1, 0, -1],
  Rock: [4, 3, 1, -1, -2, 0, 2, 3, 4, 4],
  "Late night": [3, 2, 0, 0, 0, 0, 0, -1, -2, -3],
};

/** ReplayGain only ever turns tracks down, never up, so it can't introduce clipping. */
export function gainFor(t: Track, normalize: boolean): number {
  if (!normalize || t.rgGain === undefined) return 1;
  return Math.min(1, Math.pow(10, t.rgGain / 20));
}

function shuffled<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

interface Prefs {
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: Repeat;
  eq: number[];
  normalize: boolean;
}

class PlayerStore {
  state: PlayerState = {
    queue: [],
    index: -1,
    playing: false,
    loading: false,
    volume: 0.8,
    muted: false,
    shuffle: false,
    repeat: "off",
    eq: Array<number>(10).fill(0),
    normalize: true,
    error: null,
  };
  time = 0;

  private subs = new Set<() => void>();
  private timeSubs = new Set<() => void>();
  private _engine: Engine | null = null;
  private original: Track[] | null = null;
  private token = 0;
  private loaded = false;
  private resumeAt = 0;
  private tick: ReturnType<typeof setInterval> | undefined;
  private ticks = 0;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;

  subscribe = (f: () => void) => {
    this.subs.add(f);
    return () => this.subs.delete(f);
  };
  getSnapshot = () => this.state;
  subscribeTime = (f: () => void) => {
    this.timeSubs.add(f);
    return () => this.timeSubs.delete(f);
  };
  getTime = () => this.time;

  private set(p: Partial<PlayerState>) {
    this.state = { ...this.state, ...p };
    this.subs.forEach((f) => f());
    this.saveSoon();
  }
  private emitTime() {
    this.timeSubs.forEach((f) => f());
  }

  // The engine (and its AudioContext) is created on first use, which is always inside a user gesture.
  private get engine(): Engine {
    if (!this._engine) {
      const e = new Engine();
      this._engine = e;
      e.onEnded = () => this.handleEnded();
      e.onPlayState = (p) => {
        this.set({ playing: p });
        this.syncTimer(p);
      };
      e.onError = (m) => this.set({ error: m, playing: false, loading: false });
      e.setVolume(this.state.muted ? 0 : this.state.volume);
      e.setEq(this.state.eq);
      this.setupMediaSession();
    }
    return this._engine;
  }

  get current(): Track | undefined {
    return this.state.queue[this.state.index];
  }

  // ---- persistence -------------------------------------------------------
  private saveSoon() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveNow(), 800);
  }
  private saveNow() {
    const s = this.state;
    const prefs: Prefs = { volume: s.volume, muted: s.muted, shuffle: s.shuffle, repeat: s.repeat, eq: s.eq, normalize: s.normalize };
    void dbPut("meta", prefs, "prefs");
    void dbPut("meta", { ids: s.queue.map((t) => t.id), index: s.index, position: this.time }, "session");
  }

  /** Restore preferences and the last queue (paused). Call after the library has loaded. */
  async restore() {
    const prefs = await dbGet<Partial<Prefs>>("meta", "prefs");
    if (prefs) {
      this.state = {
        ...this.state,
        volume: typeof prefs.volume === "number" ? prefs.volume : this.state.volume,
        muted: !!prefs.muted,
        shuffle: !!prefs.shuffle,
        repeat: prefs.repeat === "all" || prefs.repeat === "one" ? prefs.repeat : "off",
        eq: Array.isArray(prefs.eq) && prefs.eq.length === 10 ? prefs.eq : this.state.eq,
        normalize: prefs.normalize !== false,
      };
    }
    const sess = await dbGet<{ ids: string[]; index: number; position: number }>("meta", "session");
    if (sess?.ids?.length) {
      const curId = sess.ids[sess.index];
      const queue = sess.ids.map((id) => library.trackById(id)).filter((t): t is Track => !!t);
      if (queue.length) {
        const idx = queue.findIndex((t) => t.id === curId);
        this.resumeAt = idx >= 0 ? sess.position || 0 : 0;
        this.time = this.resumeAt;
        this.state = { ...this.state, queue, index: Math.max(0, idx) };
        this.emitTime();
      }
    }
    this.subs.forEach((f) => f());
  }

  // ---- playback ----------------------------------------------------------
  playTracks(tracks: Track[], start = 0) {
    if (tracks.length === 0) return;
    let queue = tracks.slice();
    let index = start;
    this.original = null;
    if (this.state.shuffle) {
      this.original = queue.slice();
      const cur = queue[start];
      queue = [cur, ...shuffled(queue.filter((_, i) => i !== start))];
      index = 0;
    }
    this.set({ queue });
    void this.playIndex(index);
  }

  /** Turn shuffle on and start playing from a random track in the list. */
  playShuffled(tracks: Track[]) {
    if (tracks.length === 0) return;
    this.set({ shuffle: true });
    this.playTracks(tracks, Math.floor(Math.random() * tracks.length));
  }

  async playIndex(i: number, startAt = 0) {
    const t = this.state.queue[i];
    if (!t) return;
    const my = ++this.token;
    this.resumeAt = 0;
    this.set({ index: i, loading: true, error: null });
    this.time = startAt;
    this.emitTime();
    try {
      const file = await library.getFile(t);
      if (my !== this.token) return;
      await this.engine.load(file, gainFor(t, this.state.normalize), startAt, true);
      if (my !== this.token) return;
      this.loaded = true;
      this.set({ loading: false });
      this.afterTrackStart(t);
    } catch (e) {
      if (my !== this.token) return;
      const msg = e instanceof Error ? e.message : String(e);
      this.loaded = false;
      this.set({ loading: false, playing: false, error: `${t.title}: ${msg}` });
      const denied = /permission/i.test(msg);
      if (!denied && i < this.state.queue.length - 1) {
        setTimeout(() => {
          if (my === this.token) void this.playIndex(i + 1);
        }, 900);
      }
    }
  }

  private afterTrackStart(t: Track) {
    void this.preloadNext();
    this.updateMediaSession(t);
  }

  private nextIndex(): number {
    const { queue, index, repeat } = this.state;
    if (queue.length === 0) return -1;
    if (index + 1 < queue.length) return index + 1;
    return repeat === "all" ? 0 : -1;
  }

  private async preloadNext() {
    if (!this.loaded || this.state.repeat === "one") return;
    const my = this.token;
    const ni = this.nextIndex();
    if (ni < 0 || ni === this.state.index) return;
    const nt = this.state.queue[ni];
    try {
      const f = await library.getFile(nt);
      if (my !== this.token) return;
      this.engine.preload(f, gainFor(nt, this.state.normalize), `${ni}:${nt.id}`);
    } catch {
      /* preloading is best-effort; playIndex will surface real errors */
    }
  }

  private handleEnded() {
    const { repeat, queue } = this.state;
    if (repeat === "one") {
      this.engine.seek(0);
      void this.engine.play();
      return;
    }
    const ni = this.nextIndex();
    if (ni < 0) {
      this.set({ playing: false });
      this.time = 0;
      this.emitTime();
      return;
    }
    const nt = queue[ni];
    if (this.engine.swap(`${ni}:${nt.id}`)) {
      this.token++;
      this.set({ index: ni });
      this.time = 0;
      this.emitTime();
      this.afterTrackStart(nt);
    } else {
      void this.playIndex(ni);
    }
  }

  async toggle() {
    const s = this.state;
    if (s.index < 0) return;
    if (!this.loaded) {
      void this.playIndex(s.index, this.resumeAt);
      return;
    }
    const e = this.engine;
    if (e.paused) {
      try {
        await e.play();
      } catch (err) {
        this.set({ error: err instanceof Error ? err.message : String(err) });
      }
    } else {
      e.pause();
    }
  }

  next() {
    const ni = this.nextIndex();
    if (ni >= 0) void this.playIndex(ni);
  }

  prev() {
    const { index } = this.state;
    if (this.loaded && (this.engine.time > 3 || index <= 0)) this.seek(0);
    else if (index > 0) void this.playIndex(index - 1);
  }

  seek(t: number) {
    this.time = Math.max(0, t);
    if (this.loaded) this.engine.seek(this.time);
    else this.resumeAt = this.time;
    this.emitTime();
  }

  private syncTimer(playing: boolean) {
    if (playing && !this.tick) {
      this.tick = setInterval(() => {
        if (!this._engine) return;
        this.time = this._engine.time;
        this.emitTime();
        if (++this.ticks % 33 === 0) this.saveNow();
      }, 150);
    } else if (!playing && this.tick) {
      clearInterval(this.tick);
      this.tick = undefined;
      if (this._engine) this.time = this._engine.time;
      this.emitTime();
      this.saveNow();
    }
  }

  // ---- queue -------------------------------------------------------------
  enqueue(tracks: Track[], playNext = false) {
    const s = this.state;
    if (tracks.length === 0) return;
    if (s.queue.length === 0) {
      this.playTracks(tracks, 0);
      return;
    }
    const q = s.queue.slice();
    if (playNext) q.splice(s.index + 1, 0, ...tracks);
    else q.push(...tracks);
    this.original?.push(...tracks);
    this.set({ queue: q });
    void this.preloadNext();
  }

  playQueueIndex(i: number) {
    void this.playIndex(i);
  }

  removeFromQueue(i: number) {
    const s = this.state;
    if (i === s.index || i < 0 || i >= s.queue.length) return;
    const removed = s.queue[i];
    const q = s.queue.filter((_, k) => k !== i);
    if (this.original) this.original = this.original.filter((t) => t !== removed);
    this.set({ queue: q, index: i < s.index ? s.index - 1 : s.index });
    void this.preloadNext();
  }

  clearQueue() {
    const cur = this.current;
    this.original = null;
    this.set({ queue: cur ? [cur] : [], index: cur ? 0 : -1 });
  }

  // ---- settings ----------------------------------------------------------
  setVolume(v: number) {
    const volume = Math.min(1, Math.max(0, v));
    this.set({ volume, muted: false });
    this._engine?.setVolume(volume);
  }
  toggleMute() {
    const muted = !this.state.muted;
    this.set({ muted });
    this._engine?.setVolume(muted ? 0 : this.state.volume);
  }
  setEqBand(i: number, db: number) {
    const eq = this.state.eq.slice();
    eq[i] = db;
    this.set({ eq });
    this._engine?.setEq(eq);
  }
  setEq(eq: number[]) {
    this.set({ eq: eq.slice() });
    this._engine?.setEq(eq);
  }
  setNormalize(normalize: boolean) {
    this.set({ normalize });
    const cur = this.current;
    if (cur && this._engine && this.loaded) this._engine.setTrackGain(gainFor(cur, normalize));
  }
  cycleRepeat() {
    const order: Repeat[] = ["off", "all", "one"];
    const repeat = order[(order.indexOf(this.state.repeat) + 1) % 3];
    this.set({ repeat });
    void this.preloadNext();
  }
  toggleShuffle() {
    const s = this.state;
    if (!s.shuffle) {
      const cur = s.queue[s.index];
      this.original = s.queue.slice();
      const rest = shuffled(s.queue.filter((_, i) => i !== s.index));
      this.set({ shuffle: true, queue: cur ? [cur, ...rest] : rest, index: cur ? 0 : -1 });
    } else {
      const orig = this.original;
      this.original = null;
      if (orig) {
        const cur = s.queue[s.index];
        const idx = orig.findIndex((t) => t.id === cur?.id);
        this.set({ shuffle: false, queue: orig, index: idx >= 0 ? idx : s.index });
      } else {
        this.set({ shuffle: false });
      }
    }
    void this.preloadNext();
  }
  clearError() {
    this.set({ error: null });
  }

  // ---- OS media controls -------------------------------------------------
  private setupMediaSession() {
    if (!("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    const on = (a: MediaSessionAction, f: MediaSessionActionHandler) => {
      try {
        ms.setActionHandler(a, f);
      } catch {
        /* action not supported here */
      }
    };
    on("play", () => void this.toggle());
    on("pause", () => this._engine?.pause());
    on("previoustrack", () => this.prev());
    on("nexttrack", () => this.next());
    on("seekto", (d) => {
      if (d.seekTime !== undefined) this.seek(d.seekTime);
    });
  }

  private updateMediaSession(t: Track) {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: t.album });
    if (t.coverId) {
      void library.coverUrl(t.coverId).then((url) => {
        if (url && this.current?.id === t.id) {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: t.title,
            artist: t.artist,
            album: t.album,
            artwork: [{ src: url, sizes: "320x320", type: "image/webp" }],
          });
        }
      });
    }
  }
}

export const player = new PlayerStore();
