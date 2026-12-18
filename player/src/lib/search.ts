import type { Track } from "./types";

/** Lowercase and strip diacritics so "Beyoncé" matches "beyonce". */
export function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function buildSearch(t: { title: string; artist: string; album: string; albumArtist?: string; genre?: string }): string {
  return norm([t.title, t.artist, t.albumArtist ?? "", t.album, t.genre ?? ""].join(" \u0001 "));
}

/** Every whitespace-separated token must appear somewhere in the track's haystack. */
export function filterTracks(tracks: Track[], query: string): Track[] {
  const tokens = norm(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return tracks;
  return tracks.filter((t) => tokens.every((k) => t.search.includes(k)));
}
