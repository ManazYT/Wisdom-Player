import type { Track } from "../lib/types";
import { fmtTime } from "../lib/groups";
import { player } from "../lib/player";
import { usePlayer } from "../hooks";
import { VirtualList } from "./VirtualList";
import { Icon } from "./Icons";

export const ROW_H = 52;

export function TrackRow({
  track,
  index,
  current,
  playing,
  showAlbum,
  useTrackNo,
  onPlay,
  onRemove,
}: {
  track: Track;
  index: number;
  current: boolean;
  playing: boolean;
  showAlbum: boolean;
  useTrackNo?: boolean;
  onPlay: () => void;
  onRemove?: () => void;
}) {
  return (
    <div className={`trow${current ? " current" : ""}${showAlbum ? "" : " no-album"}`} onClick={onPlay}>
      <div className="tidx">
        {current ? (
          playing ? (
            <span className="bars">
              <i />
              <i />
              <i />
            </span>
          ) : (
            <Icon name="play" size={14} />
          )
        ) : (
          <span>{useTrackNo && track.trackNo ? track.trackNo : index + 1}</span>
        )}
      </div>
      <div className="ttitle">
        <div className="t1">{track.title}</div>
        <div className="t2">{track.artist}</div>
      </div>
      {showAlbum && <div className="talbum">{track.album}</div>}
      <div className="tdur">{fmtTime(track.duration)}</div>
      <div className="tact">
        {onRemove ? (
          <button
            title="Remove from queue"
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
          >
            <Icon name="x" size={16} />
          </button>
        ) : (
          <>
            <button
              title="Play next"
              onClick={(e) => {
                e.stopPropagation();
                player.enqueue([track], true);
              }}
            >
              <Icon name="next" size={14} />
            </button>
            <button
              title="Add to queue"
              onClick={(e) => {
                e.stopPropagation();
                player.enqueue([track]);
              }}
            >
              <Icon name="plus" size={16} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function TrackList({
  tracks,
  showAlbum = true,
  useTrackNo = false,
}: {
  tracks: Track[];
  showAlbum?: boolean;
  useTrackNo?: boolean;
}) {
  const s = usePlayer();
  const cur = s.queue[s.index];
  return (
    <VirtualList
      className="vlist"
      count={tracks.length}
      rowHeight={ROW_H}
      render={(i) => (
        <TrackRow
          track={tracks[i]}
          index={i}
          current={cur?.id === tracks[i].id}
          playing={s.playing}
          showAlbum={showAlbum}
          useTrackNo={useTrackNo}
          onPlay={() => player.playTracks(tracks, i)}
        />
      )}
    />
  );
}

export function QueueList() {
  const s = usePlayer();
  if (s.queue.length === 0) {
    return <div className="empty-note">The queue is empty. Play something, or use + on any track.</div>;
  }
  return (
    <VirtualList
      className="vlist"
      count={s.queue.length}
      rowHeight={ROW_H}
      render={(i) => (
        <TrackRow
          track={s.queue[i]}
          index={i}
          current={i === s.index}
          playing={s.playing}
          showAlbum
          onPlay={() => player.playQueueIndex(i)}
          onRemove={i === s.index ? undefined : () => player.removeFromQueue(i)}
        />
      )}
    />
  );
}
