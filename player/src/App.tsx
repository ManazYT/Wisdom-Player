import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { library } from "./lib/library";
import { player } from "./lib/player";
import { filterTracks } from "./lib/search";
import { fmtTotal, groupAlbums, groupArtists } from "./lib/groups";
import type { Album, Track } from "./lib/types";
import { useLibrary, usePlayer } from "./hooks";
import { Cover } from "./components/Cover";
import { Icon, type IconName } from "./components/Icons";
import { QueueList, TrackList } from "./components/TrackList";
import { PlayerBar } from "./components/PlayerBar";
import { LyricsPanel } from "./components/LyricsPanel";
import { EqPanel } from "./components/EqPanel";

type View = "albums" | "artists" | "tracks" | "queue";
type Detail = { kind: "album"; key: string } | { kind: "artist"; name: string };
type SortKey = "artist" | "title" | "album" | "duration";

const NAV: { id: View; label: string; icon: IconName }[] = [
  { id: "albums", label: "Albums", icon: "albums" },
  { id: "artists", label: "Artists", icon: "artists" },
  { id: "tracks", label: "Tracks", icon: "tracks" },
  { id: "queue", label: "Queue", icon: "queue" },
];

function AlbumGrid({ albums, onOpen }: { albums: Album[]; onOpen: (a: Album) => void }) {
  return (
    <div className="grid">
      {albums.map((a) => (
        <button key={a.key} className="card" onClick={() => onOpen(a)}>
          <Cover id={a.coverId} seed={a.title + a.artist} className="card-cover" />
          <div className="t1">{a.title}</div>
          <div className="t2">
            {a.artist}
            {a.year ? ` · ${a.year}` : ""}
          </div>
        </button>
      ))}
    </div>
  );
}

function sortTracks(tracks: Track[], key: SortKey, dir: 1 | -1): Track[] {
  const cmp: Record<SortKey, (a: Track, b: Track) => number> = {
    artist: (a, b) => a.artist.localeCompare(b.artist) || a.album.localeCompare(b.album) || a.discNo - b.discNo || a.trackNo - b.trackNo,
    title: (a, b) => a.title.localeCompare(b.title),
    album: (a, b) => a.album.localeCompare(b.album) || a.discNo - b.discNo || a.trackNo - b.trackNo,
    duration: (a, b) => a.duration - b.duration,
  };
  return tracks.slice().sort((a, b) => dir * cmp[key](a, b));
}

export default function App() {
  const lib = useLibrary();
  const s = usePlayer();
  const [view, setView] = useState<View>("albums");
  const [stack, setStack] = useState<Detail[]>([]);
  const [query, setQuery] = useState("");
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [eqOpen, setEqOpen] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "artist", dir: 1 });
  const searchRef = useRef<HTMLInputElement>(null);
  const detail = stack[stack.length - 1];

  useEffect(() => {
    void (async () => {
      await library.init();
      await player.restore();
    })();
  }, []);

  const albums = useMemo(() => groupAlbums(lib.tracks), [lib.tracks]);
  const artists = useMemo(() => groupArtists(albums), [albums]);
  const results = useMemo(() => (query.trim() ? filterTracks(lib.tracks, query) : null), [lib.tracks, query]);
  const sorted = useMemo(() => sortTracks(lib.tracks, sort.key, sort.dir), [lib.tracks, sort]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.tagName === "TEXTAREA" || el.tagName === "SELECT" || (el.tagName === "INPUT" && (el as HTMLInputElement).type !== "range" && (el as HTMLInputElement).type !== "checkbox");
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (typing) {
        if (e.key === "Escape") (el as HTMLInputElement).blur();
        return;
      }
      const onRange = el.tagName === "INPUT" && (el as HTMLInputElement).type === "range";
      switch (e.key) {
        case " ":
          e.preventDefault();
          void player.toggle();
          break;
        case "ArrowLeft":
          if (onRange && !e.shiftKey) break;
          e.preventDefault();
          if (e.shiftKey) player.prev();
          else player.seek(player.time - 5);
          break;
        case "ArrowRight":
          if (onRange && !e.shiftKey) break;
          e.preventDefault();
          if (e.shiftKey) player.next();
          else player.seek(player.time + 5);
          break;
        case "ArrowUp":
          if (onRange) break;
          e.preventDefault();
          player.setVolume(player.state.volume + 0.05);
          break;
        case "ArrowDown":
          if (onRange) break;
          e.preventDefault();
          player.setVolume(player.state.volume - 0.05);
          break;
        case "m":
          player.toggleMute();
          break;
        case "l":
          setLyricsOpen((v) => !v);
          break;
        case "/":
          e.preventDefault();
          searchRef.current?.focus();
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const goView = (v: View) => {
    setView(v);
    setStack([]);
    setQuery("");
  };
  const open = (d: Detail) => setStack((st) => [...st, d]);
  const back = () => setStack((st) => st.slice(0, -1));
  const toggleSort = (key: SortKey) =>
    setSort((cur) => (cur.key === key ? { key, dir: cur.dir === 1 ? -1 : 1 } : { key, dir: 1 }));
  const arrow = (key: SortKey) => (sort.key === key ? (sort.dir === 1 ? " ↑" : " ↓") : "");

  const cur = s.queue[s.index];
  const error = s.error ?? lib.error;
  const empty = lib.ready && lib.tracks.length === 0 && !lib.scanning;

  let content: ReactNode;
  if (!lib.ready) {
    content = <div className="empty-note">Loading…</div>;
  } else if (empty) {
    content = (
      <div className="welcome">
        <h1>Your music, on your machine.</h1>
        <p>
          Pick the folder where your music lives. Player reads the files in place, keeps a small index on this computer, and
          never connects to anything. No account, no ads, no tracking.
        </p>
        <button className="primary" onClick={() => void library.chooseFolder()}>
          <Icon name="folder" size={18} /> Choose music folder
        </button>
        <p className="fine">MP3 · FLAC · OGG · Opus · WAV · M4A / AAC. Synced lyrics from .lrc files next to your tracks.</p>
      </div>
    );
  } else if (results) {
    content = (
      <>
        <div className="section-head">
          {results.length} result{results.length === 1 ? "" : "s"} for “{query.trim()}”
        </div>
        {results.length ? <TrackList tracks={results} /> : <div className="empty-note">Nothing matches that.</div>}
      </>
    );
  } else if (detail?.kind === "album") {
    const album = albums.find((a) => a.key === detail.key);
    content = album ? (
      <>
        <div className="detail-head">
          <Cover id={album.coverId} seed={album.title + album.artist} size={168} />
          <div className="detail-meta">
            <div className="eyebrow">Album</div>
            <h1>{album.title}</h1>
            <div className="t2">
              {album.artist}
              {album.year ? ` · ${album.year}` : ""} · {album.tracks.length} track{album.tracks.length === 1 ? "" : "s"} ·{" "}
              {fmtTotal(album.duration)}
            </div>
            <div className="actions">
              <button className="primary" onClick={() => player.playTracks(album.tracks, 0)}>
                <Icon name="play" size={16} /> Play
              </button>
              <button className="ghost" onClick={() => player.playShuffled(album.tracks)}>
                <Icon name="shuffle" size={16} /> Shuffle
              </button>
            </div>
          </div>
        </div>
        <TrackList tracks={album.tracks} showAlbum={false} useTrackNo />
      </>
    ) : (
      <div className="empty-note">That album is gone.</div>
    );
  } else if (detail?.kind === "artist") {
    const artist = artists.find((a) => a.name === detail.name);
    content = artist ? (
      <div className="scroll">
        <div className="section-head">
          {artist.name} · {artist.albums.length} album{artist.albums.length === 1 ? "" : "s"} · {artist.trackCount} tracks
        </div>
        <AlbumGrid albums={artist.albums} onOpen={(a) => open({ kind: "album", key: a.key })} />
      </div>
    ) : (
      <div className="empty-note">That artist is gone.</div>
    );
  } else if (view === "albums") {
    content = (
      <div className="scroll">
        <AlbumGrid albums={albums} onOpen={(a) => open({ kind: "album", key: a.key })} />
      </div>
    );
  } else if (view === "artists") {
    content = (
      <div className="scroll">
        <div className="artist-list">
          {artists.map((a) => (
            <button key={a.name} className="artist" onClick={() => open({ kind: "artist", name: a.name })}>
              <Cover id={a.albums[0]?.coverId} seed={a.name} size={44} className="round" />
              <div>
                <div className="t1">{a.name}</div>
                <div className="t2">
                  {a.albums.length} album{a.albums.length === 1 ? "" : "s"} · {a.trackCount} tracks
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  } else if (view === "tracks") {
    content = (
      <>
        <div className="trow thead">
          <div className="tidx">#</div>
          <button className="ttitle" onClick={() => toggleSort("title")}>
            Title{arrow("title")}
          </button>
          <button className="talbum" onClick={() => toggleSort("album")}>
            Album{arrow("album")}
          </button>
          <button className="tdur" onClick={() => toggleSort("duration")}>
            Time{arrow("duration")}
          </button>
          <button className="tact" onClick={() => toggleSort("artist")} title="Sort by artist">
            Artist{arrow("artist")}
          </button>
        </div>
        <TrackList tracks={sorted} />
      </>
    );
  } else {
    content = (
      <>
        <div className="section-head queue-head">
          <span>
            Queue · {s.queue.length} track{s.queue.length === 1 ? "" : "s"}
          </span>
          {s.queue.length > 1 && (
            <button className="ghost small" onClick={() => player.clearQueue()}>
              Clear
            </button>
          )}
        </div>
        <QueueList />
      </>
    );
  }

  return (
    <div className={`app${lyricsOpen ? " with-lyrics" : ""}`}>
      <nav className="sidebar">
        <div className="brand">Player</div>
        {NAV.map((n) => (
          <button key={n.id} className={`nav${view === n.id ? " active" : ""}`} onClick={() => goView(n.id)}>
            <Icon name={n.icon} size={18} />
            {n.label}
            {n.id === "queue" && s.queue.length > 0 && <span className="count">{s.queue.length}</span>}
          </button>
        ))}
        <div className="spacer" />
        {lib.rootName && (
          <div className="folder-box">
            <div className="t2">Library</div>
            <div className="t1" title={lib.rootName}>
              {lib.rootName}
            </div>
            <div className="t2">{lib.tracks.length.toLocaleString()} tracks</div>
            <div className="folder-actions">
              <button className="ghost small" onClick={() => void library.rescan()} disabled={lib.scanning}>
                <Icon name="refresh" size={14} /> Rescan
              </button>
              <button className="ghost small" onClick={() => void library.chooseFolder()} disabled={lib.scanning}>
                Change
              </button>
            </div>
          </div>
        )}
      </nav>

      <main className="main">
        <div className="topbar">
          {stack.length > 0 && !results && (
            <button className="icon-btn" onClick={back} title="Back">
              <Icon name="back" />
            </button>
          )}
          <label className="search">
            <Icon name="search" size={16} />
            <input
              ref={searchRef}
              type="search"
              placeholder="Search your library  (/ or Ctrl+K)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </div>
        {lib.scanning && lib.progress && (
          <div className="banner info">
            {lib.progress.phase === "listing"
              ? "Looking for music…"
              : `Reading tags… ${lib.progress.done.toLocaleString()} / ${lib.progress.found.toLocaleString()}`}
          </div>
        )}
        {error && (
          <div className="banner error">
            <span>{error}</span>
            <button className="icon-btn" onClick={() => player.clearError()} title="Dismiss">
              ×
            </button>
          </div>
        )}
        <div className="content">{content}</div>
      </main>

      {lyricsOpen && <LyricsPanel track={cur} onClose={() => setLyricsOpen(false)} />}
      {eqOpen && <EqPanel onClose={() => setEqOpen(false)} />}
      <PlayerBar
        lyricsOpen={lyricsOpen}
        eqOpen={eqOpen}
        onLyrics={() => setLyricsOpen((v) => !v)}
        onEq={() => setEqOpen((v) => !v)}
      />
    </div>
  );
}
