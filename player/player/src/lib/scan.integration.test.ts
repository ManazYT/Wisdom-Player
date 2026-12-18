// Runs the real scanner against real audio files, with a Node-backed fake of the browser's folder handle.
// Skipped unless PLAYER_FIXTURES points at a folder of audio files:  PLAYER_FIXTURES=/path/to/music npm test
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { describe, expect, it } from "vitest";
import { scanRoot } from "./scan";
import type { Track } from "./types";

const FIXTURES = process.env.PLAYER_FIXTURES;

function fileHandle(p: string) {
  return {
    kind: "file",
    name: basename(p),
    async getFile() {
      return new File([readFileSync(p)], basename(p), { lastModified: statSync(p).mtimeMs });
    },
  };
}

function dirHandle(p: string): unknown {
  return {
    kind: "directory",
    name: basename(p),
    async *entries() {
      for (const d of readdirSync(p, { withFileTypes: true })) {
        yield [d.name, d.isDirectory() ? dirHandle(join(p, d.name)) : fileHandle(join(p, d.name))];
      }
    },
  };
}

describe.skipIf(!FIXTURES)("scanRoot on real files", () => {
  async function run(existing = new Map<string, Track>()) {
    const out = new Map<string, Track>();
    const covers: string[] = [];
    const seen = await scanRoot(dirHandle(FIXTURES!) as FileSystemDirectoryHandle, {
      existing,
      onProgress: () => {},
      onBatch: (b) => b.forEach((t) => out.set(t.id, t)),
      saveCover: async (id) => {
        covers.push(id);
      },
    });
    return { out, covers, seen };
  }

  it("reads tags, replaygain, cover art and sidecar lyrics", async () => {
    const { out, covers, seen } = await run();
    expect(seen.size).toBe(3);
    const flac = out.get("Band/Album/03-tagged.flac")!;
    expect(flac).toMatchObject({
      title: "Halo Test",
      artist: "Beyoncé",
      albumArtist: "Band",
      album: "Test Album",
      trackNo: 3,
      discNo: 2,
      year: 2001,
      genre: "Rock",
    });
    expect(flac.rgGain).toBeCloseTo(-6.5, 1);
    expect(flac.duration).toBeGreaterThan(2.5);
    expect(flac.duration).toBeLessThan(3.5);
    expect(flac.coverId).toMatch(/^[0-9a-f]{16}$/);
    expect(flac.lrc).toContain("hello");
    expect(flac.search).toContain("beyonce");

    const mp3 = out.get("Band/Album/01-song.mp3")!;
    expect(mp3).toMatchObject({ title: "MP3 Song", artist: "Mp3 Artist", album: "Mp3 Album", trackNo: 1 });
    expect(mp3.coverId).toBeDefined();
    expect(mp3.lrc).toBeUndefined();

    const wav = out.get("Band/Album/untagged-file.wav")!;
    expect(wav.title).toBe("untagged-file");
    expect(wav.artist).toBe("Unknown Artist");
    expect(wav.duration).toBeGreaterThan(0.5);

    expect(covers.length).toBeGreaterThan(0);
  });

  it("reuses cached tags when files are unchanged (no re-parse, no cover rewrite)", async () => {
    const first = await run();
    const second = await run(new Map(first.out));
    expect(second.covers).toHaveLength(0);
    expect(Array.from(second.out.keys()).sort()).toEqual(Array.from(first.out.keys()).sort());
    expect(second.out.get("Band/Album/03-tagged.flac")!.title).toBe("Halo Test");
  });
});
