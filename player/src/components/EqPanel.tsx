import { EQ_FREQS } from "../lib/engine";
import { EQ_PRESETS, player } from "../lib/player";
import { usePlayer } from "../hooks";

const label = (f: number) => (f >= 1000 ? `${f / 1000}k` : String(f));

export function EqPanel({ onClose }: { onClose: () => void }) {
  const s = usePlayer();
  const matching = Object.entries(EQ_PRESETS).find(([, v]) => v.every((x, i) => x === s.eq[i]))?.[0] ?? "Custom";

  return (
    <div className="eq-pop" role="dialog" aria-label="Equalizer">
      <div className="panel-head">
        <span>Equalizer</span>
        <div className="eq-head-right">
          <select value={matching} onChange={(e) => EQ_PRESETS[e.target.value] && player.setEq(EQ_PRESETS[e.target.value])}>
            {matching === "Custom" && <option value="Custom">Custom</option>}
            {Object.keys(EQ_PRESETS).map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
          <button className="icon-btn" onClick={onClose} title="Close">
            ×
          </button>
        </div>
      </div>
      <div className="eq-bands">
        {EQ_FREQS.map((f, i) => (
          <div key={f} className="eq-band">
            <span className="eq-db">{s.eq[i] > 0 ? `+${s.eq[i]}` : s.eq[i]}</span>
            <input
              type="range"
              className="eq-slider"
              min={-12}
              max={12}
              step={1}
              value={s.eq[i]}
              onChange={(e) => player.setEqBand(i, parseInt(e.target.value, 10))}
              onDoubleClick={() => player.setEqBand(i, 0)}
              aria-label={`${label(f)} Hz`}
            />
            <span className="eq-f">{label(f)}</span>
          </div>
        ))}
      </div>
      <label className="check">
        <input type="checkbox" checked={s.normalize} onChange={(e) => player.setNormalize(e.target.checked)} />
        Even out loudness between tracks (ReplayGain)
      </label>
    </div>
  );
}
