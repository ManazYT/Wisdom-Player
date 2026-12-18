export const EQ_FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

/**
 * Web Audio graph:  <audio A|B> -> per-element gain (ReplayGain) -> preamp -> 10 EQ bands -> master -> speakers.
 * Two elements let us preload the next track and swap with a very short gap (near-gapless, not sample-exact).
 */
export class Engine {
  private ctx = new AudioContext();
  private els: [HTMLAudioElement, HTMLAudioElement] = [new Audio(), new Audio()];
  private gains: [GainNode, GainNode];
  private urls: [string | null, string | null] = [null, null];
  private cur = 0;
  private filters: BiquadFilterNode[];
  private pre: GainNode;
  private master: GainNode;
  private preloadKey: string | null = null;

  onEnded: () => void = () => {};
  onPlayState: (playing: boolean) => void = () => {};
  onError: (message: string) => void = () => {};

  constructor() {
    this.pre = this.ctx.createGain();
    this.master = this.ctx.createGain();
    this.filters = EQ_FREQS.map((f, i) => {
      const b = this.ctx.createBiquadFilter();
      b.type = i === 0 ? "lowshelf" : i === EQ_FREQS.length - 1 ? "highshelf" : "peaking";
      b.frequency.value = f;
      b.Q.value = 1.1;
      b.gain.value = 0;
      return b;
    });
    this.pre.connect(this.filters[0]);
    this.filters.forEach((f, i) => {
      if (i < this.filters.length - 1) f.connect(this.filters[i + 1]);
    });
    this.filters[this.filters.length - 1].connect(this.master);
    this.master.connect(this.ctx.destination);

    const mk = (el: HTMLAudioElement) => {
      el.preload = "auto";
      const g = this.ctx.createGain();
      this.ctx.createMediaElementSource(el).connect(g);
      g.connect(this.pre);
      return g;
    };
    this.gains = [mk(this.els[0]), mk(this.els[1])];

    this.els.forEach((el) => {
      el.addEventListener("ended", () => el === this.active && this.onEnded());
      el.addEventListener("play", () => el === this.active && this.onPlayState(true));
      el.addEventListener("pause", () => el === this.active && this.onPlayState(false));
      el.addEventListener("error", () => el === this.active && this.onError("This file couldn't be played."));
    });
  }

  get active(): HTMLAudioElement {
    return this.els[this.cur];
  }
  get time(): number {
    return this.active.currentTime || 0;
  }
  get duration(): number {
    const d = this.active.duration;
    return isFinite(d) ? d : 0;
  }
  get paused(): boolean {
    return this.active.paused;
  }

  private setSrc(i: number, blob: Blob) {
    const old = this.urls[i];
    if (old) URL.revokeObjectURL(old);
    const url = URL.createObjectURL(blob);
    this.urls[i] = url;
    this.els[i].src = url;
  }

  async load(file: Blob, gainLin: number, startAt = 0, autoplay = true): Promise<void> {
    const el = this.active;
    el.pause();
    this.preloadKey = null;
    this.gains[this.cur].gain.value = gainLin;
    this.setSrc(this.cur, file);
    if (startAt > 0) el.addEventListener("loadedmetadata", () => (el.currentTime = startAt), { once: true });
    if (autoplay) {
      await this.ctx.resume();
      await el.play();
    }
  }

  preload(file: Blob, gainLin: number, key: string) {
    const i = 1 - this.cur;
    this.setSrc(i, file);
    this.gains[i].gain.value = gainLin;
    this.els[i].load();
    this.preloadKey = key;
  }

  /** Switch to the preloaded element if it matches `key`. Returns false if nothing suitable was preloaded. */
  swap(key: string): boolean {
    if (this.preloadKey !== key) return false;
    const old = this.cur;
    this.cur = 1 - old;
    this.preloadKey = null;
    const el = this.els[this.cur];
    el.currentTime = 0;
    void this.ctx.resume();
    el.play().catch(() => this.onError("This file couldn't be played."));
    this.els[old].pause();
    const oldUrl = this.urls[old];
    setTimeout(() => {
      if (oldUrl && this.urls[old] === oldUrl && this.cur !== old) {
        URL.revokeObjectURL(oldUrl);
        this.urls[old] = null;
        this.els[old].removeAttribute("src");
        this.els[old].load();
      }
    }, 600);
    return true;
  }

  async play() {
    await this.ctx.resume();
    await this.active.play();
  }
  pause() {
    this.active.pause();
  }
  seek(t: number) {
    this.active.currentTime = Math.max(0, t);
  }
  setVolume(v: number) {
    // Squared curve feels closer to perceived loudness than a linear slider.
    this.master.gain.value = v * v;
  }
  /** Set band gains (dB). The preamp backs off by the largest boost so boosted bands don't clip. */
  setEq(gains: number[]) {
    gains.forEach((g, i) => {
      if (this.filters[i]) this.filters[i].gain.value = g;
    });
    const maxBoost = Math.max(0, ...gains);
    this.pre.gain.value = Math.pow(10, -maxBoost / 20);
  }
  setTrackGain(gainLin: number) {
    this.gains[this.cur].gain.value = gainLin;
  }
}
