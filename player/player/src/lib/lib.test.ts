import { describe, expect, it } from "vitest";
import { activeLine, parseLrc } from "./lrc";
import { buildSearch, filterTracks, norm } from "./search";
import { extOf, stripExt, trackFromMetadata } from "./scan";
import { fmtTime, groupAlbums, groupArtists } from "./groups";
import type { Track } from "./types";

describe("parseLrc", () => {
  it("parses timestamps, sorts, and ignores metadata tags", () => {
    const lines = parseLrc("[ar:Someone]\n[ti:Song]\n[00:12.50]second\n[00:01.00]first\n");
    expect(lines).toEqual([
      { time: 1, text: "first" },
      { time: 12.5, text: "second" },
    ]);
  });

  it("handles multiple timestamps on one line", () => {
    const lines = parseLrc("[00:10.00][00:30.00]chorus");
    expect(lines.map((l) => l.time)).toEqual([10, 30]);
    expect(lines.every((l) => l.text === "chorus")).toBe(true);
  });

  it("handles 3-digit fractions, mm:ss without fraction, and CRLF", () => {
    const lines = parseLrc("[01:02.345]a\r\n[02:00]b\r\n");
    expect(lines[0].time).toBeCloseTo(62.345, 3);
    expect(lines[1].time).toBe(120);
  });

  it("applies offset (positive = lyrics appear sooner)", () => {
    const lines = parseLrc("[offset:+500]\n[00:10.00]x");
    expect(lines[0].time).toBeCloseTo(9.5, 5);
  });

  it("strips enhanced word tags and keeps blank (instrumental) lines", () => {
    const lines = parseLrc("[00:05.00]<00:05.00>Hel<00:05.50>lo\n[00:09.00]");
    expect(lines[0].text).toBe("Hello");
    expect(lines[1].text).toBe("");
  });

  it("ignores lines with no timestamp", () => {
    expect(parseLrc("just words\n\n")).toEqual([]);
  });
});

describe("activeLine", () => {
  const lines = parseLrc("[00:05.00]a\n[00:10.00]b\n[00:20.00]c");
  it("returns -1 before the first line", () => expect(activeLine(lines, 1)).toBe(-1));
  it("returns the last line at or before t", () => {
    expect(activeLine(lines, 5)).toBe(0);
    expect(activeLine(lines, 19.99)).toBe(1);
    expect(activeLine(lines, 500)).toBe(2);
  });
  it("handles empty input", () => expect(activeLine([], 3)).toBe(-1));
});

describe("search", () => {
  const mk = (title: string, artist: string, album: string): Track => ({
    id: title,
    path: title,
    title,
    artist,
    album,
    albumArtist: artist,
    trackNo: 1,
    discNo: 1,
    duration: 100,
    size: 1,
    mtime: 1,
    search: buildSearch({ title, artist, album }),
  });
  const tracks = [mk("Halo", "Beyoncé", "I Am... Sasha Fierce"), mk("Hello", "Adele", "25"), mk("Rolling in the Deep", "Adele", "21")];

  it("strips diacritics and case", () => expect(norm("Beyoncé")).toBe("beyonce"));
  it("matches across fields with all tokens required", () => {
    expect(filterTracks(tracks, "adele 21").map((t) => t.title)).toEqual(["Rolling in the Deep"]);
    expect(filterTracks(tracks, "BEYONCE").map((t) => t.title)).toEqual(["Halo"]);
  });
  it("returns everything for an empty query and nothing for no match", () => {
    expect(filterTracks(tracks, "  ")).toHaveLength(3);
    expect(filterTracks(tracks, "zzz")).toHaveLength(0);
  });
});

describe("trackFromMetadata", () => {
  const info = { path: "Artist/Album/03 - Song.flac", size: 10, mtime: 20 };

  it("maps tags", () => {
    const t = trackFromMetadata(
      {
        common: { title: "Song", artist: "A", album: "B", albumArtist: "AA", trackNumber: 3, discNumber: 2, year: 1999, genres: ["Rock"], replayGainTrackGain: { dB: -7.5 } },
        format: { duration: 201.4 },
      },
      info,
    );
    expect(t).toMatchObject({ title: "Song", artist: "A", album: "B", albumArtist: "AA", trackNo: 3, discNo: 2, year: 1999, genre: "Rock", rgGain: -7.5, duration: 201.4 });
  });

  it("falls back to the file name and Unknown for untagged files", () => {
    const t = trackFromMetadata({ common: {}, format: {} }, info);
    expect(t.title).toBe("03 - Song");
    expect(t.artist).toBe("Unknown Artist");
    expect(t.album).toBe("Unknown Album");
    expect(t.albumArtist).toBe("Unknown Artist");
    expect(t.duration).toBe(0);
    expect(t.discNo).toBe(1);
  });

  it("survives a file whose tags could not be parsed", () => {
    expect(trackFromMetadata(null, info).title).toBe("03 - Song");
  });

  it("uses artist as album artist when missing", () => {
    expect(trackFromMetadata({ common: { artist: "Solo" }, format: {} }, info).albumArtist).toBe("Solo");
  });
});

describe("helpers", () => {
  it("extOf / stripExt", () => {
    expect(extOf("a.FLAC")).toBe("flac");
    expect(extOf("noext")).toBe("");
    expect(stripExt("a.b.mp3")).toBe("a.b");
  });
  it("fmtTime", () => {
    expect(fmtTime(65)).toBe("1:05");
    expect(fmtTime(3725)).toBe("1:02:05");
    expect(fmtTime(NaN)).toBe("0:00");
  });
  it("groups albums by album artist, orders tracks, and builds artists", () => {
    const mk = (title: string, album: string, artist: string, no: number, disc = 1): Track => ({
      id: `${album}/${title}`,
      path: `${album}/${title}`,
      title,
      artist,
      album,
      albumArtist: artist,
      trackNo: no,
      discNo: disc,
      duration: 60,
      size: 1,
      mtime: 1,
      search: "",
    });
    const albums = groupAlbums([mk("b", "X", "Ann", 2), mk("a", "X", "Ann", 1), mk("d2", "X", "Ann", 1, 2), mk("z", "Y", "Bob", 1)]);
    expect(albums).toHaveLength(2);
    expect(albums[0].tracks.map((t) => t.title)).toEqual(["a", "b", "d2"]);
    const artists = groupArtists(albums);
    expect(artists.map((a) => [a.name, a.trackCount])).toEqual([["Ann", 3], ["Bob", 1]]);
  });
});
