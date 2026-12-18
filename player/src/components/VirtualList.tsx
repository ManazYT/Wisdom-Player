import { useEffect, useRef, useState, type ReactNode } from "react";

/** Fixed-row-height windowing, so a 50,000-track library scrolls like a 50-track one. */
export function VirtualList({
  count,
  rowHeight,
  render,
  className = "",
  overscan = 8,
}: {
  count: number;
  rowHeight: number;
  render: (index: number) => ReactNode;
  className?: string;
  overscan?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(600);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHeight(el.clientHeight));
    ro.observe(el);
    setHeight(el.clientHeight);
    return () => ro.disconnect();
  }, []);

  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const end = Math.min(count, Math.ceil((scrollTop + height) / rowHeight) + overscan);

  return (
    <div ref={ref} className={className} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}>
      <div style={{ height: count * rowHeight, position: "relative" }}>
        {Array.from({ length: Math.max(0, end - start) }, (_, k) => {
          const i = start + k;
          return (
            <div key={i} style={{ position: "absolute", top: i * rowHeight, left: 0, right: 0, height: rowHeight }}>
              {render(i)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
