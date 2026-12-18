import type { Album, Artist, Track } from "./types";

export const byTrackOrder = (a: Track, b: Track) =>
  a.discNo - b.discNo || a.trackNo - b.trackNo || a.title.localeCompare(b.title);

/** Group tracks into albums (keyed by album artist + album title), sorted by artist then title. */
export function groupAlbums(tracks: Track[]): Album[] {
  const map = new Map<string, Album>();
  for (const t of tracks) {
    const key = `${t.albumArtist}\u0001${t.album}`;
    let a = map.get(key);
    if (!a) {
      a = { key, title: t.album, artist: t.albumArtist, year: t.year, coverId: t.coverId, tracks: [], duration: 0 };
      map.set(key, a);
    }
    a.tracks.push(t);
    a.duration += t.duration;
    if (!a.coverId && t.coverId) a.coverId = t.coverId;
    if (!a.year && t.year) a.year = t.year;
  }
  const albums = Array.from(map.values());
  for (const a of albums) a.tracks.sort(byTrackOrder);
  albums.sort((x, y) => x.artist.localeCompare(y.artist) || (x.year ?? 0) - (y.year ?? 0) || x.title.localeCompare(y.title));
  return albums;
}

export function groupArtists(albums: Album[]): Artist[] {
  const map = new Map<string, Artist>();
  for (const a of albums) {
    let ar = map.get(a.artist);
    if (!ar) {
      ar = { name: a.artist, albums: [], trackCount: 0 };
      map.set(a.artist, ar);
    }
    ar.albums.push(a);
    ar.trackCount += a.tracks.length;
  }
  return Array.from(map.values()).sort((x, y) => x.name.localeCompare(y.name));
}

export function fmtTime(sec: number): string {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}

export function fmtTotal(sec: number): string {
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} hr ${m % 60} min`;
}
