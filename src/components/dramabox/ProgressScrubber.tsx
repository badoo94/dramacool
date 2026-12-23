import { useRef, useState } from "react";
import { scrubSeconds, scrubTimecode } from "@/lib/player-gestures";

function clock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** Progress bar with a large touch area: while the finger slides, it shows the minute, second and frame the video will jump to on release. */
export function ProgressScrubber({ current, duration, onSeek }: { current: number; duration: number; onSeek: (sec: number) => void }) {
  const track = useRef<HTMLDivElement | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const shown = drag ?? current;
  const pct = duration > 0 ? Math.min(100, Math.max(0, (shown / duration) * 100)) : 0;

  function at(clientX: number): number {
    const rect = track.current?.getBoundingClientRect();
    return rect ? scrubSeconds(clientX, rect.left, rect.width, duration) : 0;
  }

  return (
    <div
      ref={track}
      data-no-swipe
      role="slider"
      tabIndex={0}
      aria-label="Progression vidéo"
      aria-valuemin={0}
      aria-valuemax={Math.floor(duration) || 0}
      aria-valuenow={Math.floor(shown)}
      aria-valuetext={drag !== null ? scrubTimecode(drag) : clock(shown)}
      onPointerDown={(e) => {
        if (duration <= 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag(at(e.clientX));
      }}
      onPointerMove={(e) => { if (drag !== null) setDrag(at(e.clientX)); }}
      onPointerUp={(e) => {
        if (drag === null) return;
        onSeek(at(e.clientX));
        setDrag(null);
      }}
      onPointerCancel={() => setDrag(null)}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") onSeek(Math.min(duration, current + 5));
        if (e.key === "ArrowLeft") onSeek(Math.max(0, current - 5));
      }}
      className="relative flex h-9 min-w-0 flex-1 cursor-pointer touch-none items-center"
    >
      <div className={`w-full overflow-hidden rounded-full bg-foreground/25 ${drag !== null ? "h-2.5" : "h-1.5"}`}>
        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
      <span className={`pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary shadow ${drag !== null ? "h-5 w-5" : "h-3 w-3"}`} style={{ left: `${pct}%` }} />
      {drag !== null && (
        <span role="status" className="pointer-events-none absolute bottom-full mb-2 -translate-x-1/2 rounded-lg bg-background/90 px-3 py-1.5 text-base font-extrabold tabular-nums text-foreground shadow-lg" style={{ left: `${Math.min(88, Math.max(12, pct))}%` }}>
          {scrubTimecode(drag)} <span className="text-xs font-semibold text-muted-foreground">/ {scrubTimecode(duration)}</span>
        </span>
      )}
    </div>
  );
}
