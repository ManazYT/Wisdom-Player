import { useEffect, useMemo, useRef } from "react";
import type { Track } from "../lib/types";
import { activeLine, parseLrc } from "../lib/lrc";
import { player } from "../lib/player";
import { useTime } from "../hooks";

export function LyricsPanel({ track, onClose }: { track?: Track; onClose: () => void }) {
  const time = useTime();
  const lines = useMemo(() => (track?.lrc ? parseLrc(track.lrc) : []), [track?.lrc]);
  const idx = activeLine(lines, time + 0.15);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (idx >= 0) refs.current[idx]?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [idx]);

  return (
    <aside className="lyrics">
      <div className="panel-head">
        <span>Lyrics</span>
        <button className="icon-btn" onClick={onClose} title="Close">
          ×
        </button>
      </div>
      <div className="lyrics-body">
        {!track ? (
          <p className="empty-note">Play a track to see its lyrics.</p>
        ) : lines.length === 0 ? (
          <p className="empty-note">
            No synced lyrics for this track. Put a <code>.lrc</code> file with the same name next to the audio file, then
            rescan.
          </p>
        ) : (
          lines.map((l, i) => (
            <button
              key={i}
              ref={(el) => {
                refs.current[i] = el;
              }}
              className={`lline${i === idx ? " active" : i < idx ? " past" : ""}`}
              onClick={() => player.seek(l.time)}
            >
              {l.text || "♪"}
            </button>
          ))
        )}
      </div>
    </aside>
  );
}
