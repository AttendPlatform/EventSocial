"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { X } from "lucide-react";

interface ExpandableEventCoverProps {
  src: string | null;
  alt: string;
}

export default function ExpandableEventCover({
  src,
  alt,
}: ExpandableEventCoverProps) {
  const [expanded, setExpanded] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const coverRef = useRef<HTMLButtonElement>(null);
  const startY = useRef<number | null>(null);
  const pulling = useRef(false);

  const closeImage = useCallback(() => setExpanded(false), []);
  const handleKeyDown = useCallback((event: KeyboardEvent) => {
    if (event.key === "Escape") closeImage();
  }, [closeImage]);

  useEffect(() => {
    const cover = coverRef.current;
    if (!cover) return;

    const onStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) return;
      startY.current = event.touches[0].clientY;
      pulling.current = false;
    };

    const onMove = (event: TouchEvent) => {
      if (startY.current === null || event.touches.length !== 1) return;
      const delta = event.touches[0].clientY - startY.current;
      if (delta <= 0) return;

      // Capture the downward gesture so the browser cannot trigger pull-to-refresh.
      event.preventDefault();
      pulling.current = true;
      setPullDistance(Math.min(delta * 0.72, 150));
    };

    const onEnd = () => {
      if (startY.current === null) return;
      const shouldExpand = pullDistanceRef.current >= 76;
      startY.current = null;
      pulling.current = false;
      setPullDistance(0);
      if (shouldExpand) setExpanded(true);
    };

    cover.addEventListener("touchstart", onStart, { passive: true });
    cover.addEventListener("touchmove", onMove, { passive: false });
    cover.addEventListener("touchend", onEnd);
    cover.addEventListener("touchcancel", onEnd);

    return () => {
      cover.removeEventListener("touchstart", onStart);
      cover.removeEventListener("touchmove", onMove);
      cover.removeEventListener("touchend", onEnd);
      cover.removeEventListener("touchcancel", onEnd);
    };
  }, []);

  const pullDistanceRef = useRef(0);
  useEffect(() => {
    pullDistanceRef.current = pullDistance;
  }, [pullDistance]);

  useEffect(() => {
    if (!expanded) return;
    window.addEventListener("keydown", handleKeyDown);
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = originalOverflow;
    };
  }, [expanded, handleKeyDown]);

  if (!src) {
    return (
      <div className="flex aspect-[16/7] items-center justify-center rounded-xl bg-gray-100 text-sm text-gray-500">
        No cover photo uploaded
      </div>
    );
  }

  return (
    <>
      <button
        ref={coverRef}
        type="button"
        onClick={() => setExpanded(true)}
        aria-label="Open event cover photo"
        className="group relative block w-full overflow-hidden rounded-xl text-left touch-none"
      >
        <div
          className="w-full overflow-hidden rounded-xl transition-[height] duration-300 ease-out"
          style={{
            height: `calc(100vw * 7 / 16 + ${pullDistance}px)`,
            maxHeight: "65vh",
            transitionDuration: pulling.current ? "0ms" : "320ms",
          }}
        >
          <img
            src={src}
            alt={alt}
            draggable={false}
            className="h-full w-full object-cover transition-transform duration-300 ease-out"
            style={{ transform: pullDistance > 0 ? `scale(${1 + Math.min(pullDistance / 1800, 0.06)})` : "scale(1)" }}
          />
        </div>
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/35 px-3 py-1.5 text-[11px] font-medium tracking-wide text-white/90 backdrop-blur-md transition-opacity duration-200 ${pullDistance > 12 ? "opacity-100" : "opacity-0"}`}
        >
          Release to view
        </span>
      </button>

      {expanded && (
        <div
          className="event-cover-lightbox fixed inset-0 z-[100] flex items-center justify-center bg-black/95 p-4"
          onClick={closeImage}
          role="dialog"
          aria-modal="true"
          aria-label="Expanded event cover photo"
        >
          <style jsx>{`
            .event-cover-lightbox { animation: cover-fade 240ms ease-out both; }
            .event-cover-lightbox img { animation: cover-arrive 360ms cubic-bezier(.2,.75,.25,1) both; }
            @keyframes cover-fade { from { opacity: 0; } to { opacity: 1; } }
            @keyframes cover-arrive {
              from { opacity: 0; transform: scale(.94) translateY(12px); }
              to { opacity: 1; transform: scale(1) translateY(0); }
            }
          `}</style>
          <button
            type="button"
            onClick={closeImage}
            aria-label="Close expanded photo"
            className="absolute right-5 top-5 rounded-full bg-white/15 p-3 text-white backdrop-blur-sm transition hover:bg-white/25"
          >
            <X size={23} />
          </button>
          <img
            src={src}
            alt={alt}
            onClick={(event) => event.stopPropagation()}
            className="max-h-[90vh] max-w-full rounded-lg object-contain"
          />
        </div>
      )}
    </>
  );
}
