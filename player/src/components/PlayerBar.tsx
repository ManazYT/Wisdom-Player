import { useState, type CSSProperties } from "react";
import { player } from "../lib/player";
import { fmtTime } from "../lib/groups";
import { usePlayer, useTime } from "../hooks";
import { Cover } from "./Cover";
import { Icon } from "./Icons";

export function PlayerBar({
  lyricsOpen,
  eqOpen,
  onLyrics,
  onEq,
}: {
  lyricsOpen: boolean;
  eqOpen: boolean;
  onLyrics: () => void;
  onEq: () => void;
}) {
  const s = usePlayer();
  const time = useTime();
  const [drag, setDrag] = useState<number | null>(null);
  const t = s.queue[s.index];
  const dur = t?.duration || 0;
  const shown = drag ?? time;
  const pct = dur > 0 ? Math.min(100, (shown / dur) * 100) : 0;
  const vol = s.muted ? 0 : s.volume;

  const commit = () => {
    if (drag !== null) {
      player.seek(drag);
      setDrag(null);
    }
  };

  return (
    <footer className="playerbar">
      <div className="pb-track">
        {t ? (
          <>
            <Cover id={t.coverId} seed={t.album + t.albumArtist} size={56} />
            <div className="pb-meta">
              <div className="t1">{t.title}</div>
              <div className="t2">
                {t.artist} · {t.album}
              </div>
            </div>
          </>
        ) : (
          <div className="t2">Nothing playing</div>
        )}
      </div>

      <div className="pb-center">
        <div className="pb-buttons">
          <button className={`icon-btn${s.shuffle ? " on" : ""}`} title="Shuffle" onClick={() => player.toggleShuffle()}>
            <Icon name="shuffle" />
          </button>
          <button className="icon-btn" title="Previous (Shift+←)" onClick={() => player.prev()}>
            <Icon name="prev" />
          </button>
          <button className="play-btn" title="Play / pause (Space)" onClick={() => void player.toggle()} disabled={!t}>
            <Icon name={s.playing ? "pause" : "play"} size={22} />
          </button>
          <button className="icon-btn" title="Next (Shift+→)" onClick={() => player.next()}>
            <Icon name="next" />
          </button>
          <button
            className={`icon-btn${s.repeat !== "off" ? " on" : ""}`}
            title={`Repeat: ${s.repeat}`}
            onClick={() => player.cycleRepeat()}
          >
            <Icon name={s.repeat === "one" ? "repeat-one" : "repeat"} />
          </button>
        </div>
        <div className="pb-seek">
          <span className="time">{fmtTime(shown)}</span>
          <input
            type="range"
            className="range"
            min={0}
            max={dur || 1}
            step={0.1}
            value={Math.min(shown, dur || 1)}
            disabled={!t}
            style={{ "--p": `${pct}%` } as CSSProperties}
            onChange={(e) => setDrag(parseFloat(e.target.value))}
            onPointerUp={commit}
            onKeyUp={commit}
            onBlur={commit}
            aria-label="Seek"
          />
          <span className="time">{fmtTime(dur)}</span>
        </div>
      </div>

      <div className="pb-right">
        <button className={`icon-btn${lyricsOpen ? " on" : ""}`} title="Lyrics (L)" onClick={onLyrics}>
          <Icon name="lyrics" />
        </button>
        <button className={`icon-btn${eqOpen ? " on" : ""}`} title="Equalizer" onClick={onEq}>
          <Icon name="eq" />
        </button>
        <button className="icon-btn" title="Mute (M)" onClick={() => player.toggleMute()}>
          <Icon name={vol === 0 ? "mute" : "volume"} />
        </button>
        <input
          type="range"
          className="range vol"
          min={0}
          max={1}
          step={0.01}
          value={vol}
          style={{ "--p": `${vol * 100}%` } as CSSProperties}
          onChange={(e) => player.setVolume(parseFloat(e.target.value))}
          aria-label="Volume"
        />
      </div>
    </footer>
  );
}
