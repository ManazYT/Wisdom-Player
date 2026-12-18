export interface Track {
  /** Stable id: the path relative to the music folder. */
  id: string;
  path: string;
  title: string;
  artist: string;
  album: string;
  albumArtist: string;
  trackNo: number;
  discNo: number;
  year?: number;
  genre?: string;
  /** Seconds. */
  duration: number;
  coverId?: string;
  /** ReplayGain track gain in dB, if the file has one. */
  rgGain?: number;
  /** Raw contents of a sidecar .lrc file, if one sits next to the track. */
  lrc?: string;
  size: number;
  mtime: number;
  /** Normalized haystack for instant search. */
  search: string;
  handle?: FileSystemFileHandle;
}

export interface Album {
  key: string;
  title: string;
  artist: string;
  year?: number;
  coverId?: string;
  tracks: Track[];
  duration: number;
}

export interface Artist {
  name: string;
  albums: Album[];
  trackCount: number;
}
