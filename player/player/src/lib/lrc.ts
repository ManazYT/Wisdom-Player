export interface LrcLine {
  /** Seconds from the start of the track. */
  time: number;
  text: string;
}

const STAMP = /^\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/;

/**
 * Parse a .lrc file. Supports several timestamps on one line, [offset:+/-ms],
 * and strips enhanced (word-level) <mm:ss.xx> tags. Metadata tags like [ar:] are ignored.
 */
export function parseLrc(src: string): LrcLine[] {
  const lines: LrcLine[] = [];
  let offset = 0; // seconds; positive offset makes lyrics appear sooner (per the LRC convention)

  for (const raw of src.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;

    const off = /^\[offset:\s*([+-]?\d+)\s*\]$/i.exec(line);
    if (off) {
      offset = parseInt(off[1], 10) / 1000;
      continue;
    }

    const stamps: number[] = [];
    let rest = line;
    for (let m = STAMP.exec(rest); m; m = STAMP.exec(rest)) {
      const frac = m[3] ? parseInt(m[3], 10) / Math.pow(10, m[3].length) : 0;
      stamps.push(parseInt(m[1], 10) * 60 + parseInt(m[2], 10) + frac);
      rest = rest.slice(m[0].length);
    }
    if (stamps.length === 0) continue;

    const text = rest.replace(/<\d+:\d+(?:[.:]\d+)?>/g, "").trim();
    for (const t of stamps) lines.push({ time: Math.max(0, t - offset), text });
  }

  lines.sort((a, b) => a.time - b.time);
  return lines;
}

/** Index of the last line whose time is <= t, or -1 before the first line. */
export function activeLine(lines: LrcLine[], t: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].time <= t) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}
