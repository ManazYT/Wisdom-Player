import { useEffect, useRef, useState } from "react";
import { useCover } from "../hooks";

function hueOf(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 360;
}

/** Album art with a lazy load (only fetched once near the viewport) and a stable generated fallback. */
export function Cover({ id, seed, size, className = "" }: { id?: string; seed: string; size?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: "240px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const url = useCover(id, visible);
  const hue = hueOf(seed);
  return (
    <div
      ref={ref}
      className={`cover ${className}`}
      style={{
        width: size,
        height: size,
        background: url ? undefined : `linear-gradient(135deg, hsl(${hue} 42% 30%), hsl(${(hue + 45) % 360} 48% 17%))`,
      }}
    >
      {url ? <img src={url} alt="" draggable={false} /> : <span className="cover-glyph">♪</span>}
    </div>
  );
}
