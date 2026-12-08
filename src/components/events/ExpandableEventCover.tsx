"use client";

import { useState, useEffect, useCallback } from "react";
import { X } from "lucide-react";

interface ExpandableEventCoverProps {
  src: string | null;
  alt: string;
}

export default function ExpandableEventCover({ src, alt }: ExpandableEventCoverProps) {
  const [expanded, setExpanded] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);

  const handleKeyDown = useCallback((event: KeyboardEvent) => {
    if (event.key === "Escape") setExpanded(false);
  }, []);

  useEffect(() => {
    if (expanded) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", handleKeyDown);
      return () => {
        document.body.style.overflow = originalOverflow;
        window.removeEventListener("keydown", handleKeyDown);
      };
    }
  }, [expanded, handleKeyDown]);

  // Pulling down from the white event content while at the top of the page
  // elastically enlarges the cover. Normal page scrolling remains untouched.
  useEffect(() => {
    let startY = 0;
    let active = false;
    const onStart = (event: TouchEvent) => {
      const target = event.target;
      active = window.scrollY <= 2 &&
        target instanceof Element &&
        Boolean(target.closest("[data-event-detail-content]"));
      startY = event.touches[0]?.clientY ?? 0;
    };
    const onMove = (event: TouchEvent) => {
      if (!active || window.scrollY > 2) return;
      const distance = Math.max(0, Math.min(150, (event.touches[0]?.clientY ?? startY) - startY));
      setPullDistance(distance);
    };
    const onEnd = () => {
      active = false;
      setPullDistance(0);
    };
    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: true });
    document.addEventListener("touchend", onEnd, { passive: true });
    document.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onEnd);
    };
  }, []);

  if (!src) {
    return (
      <div className="flex aspect-[16/7] w-full items-center justify-center bg-violet-950 text-sm text-white/70">
        No cover photo uploaded
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setExpanded(true)}
        aria-label="Expand event cover photo"
        className="group relative block w-full overflow-hidden bg-violet-950 text-left"
      >
        <img
          src={src}
          alt={alt}
          draggable={false}
          style={{
            transform: `scale(${1 + pullDistance / 700}) translateY(${pullDistance * 0.12}px)`,
            transition: pullDistance ? "transform 80ms linear" : "transform 420ms cubic-bezier(.2,.8,.2,1)",
          }}
          className="block aspect-[16/7] w-full object-cover"
        />
      </button>

      {expanded && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 p-3 sm:p-6"
          onClick={() => setExpanded(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Expanded event cover photo"
        >
          <button
            type="button"
            onClick={() => setExpanded(false)}
            aria-label="Close expanded photo"
            className="absolute right-5 top-5 z-10 rounded-full bg-white/15 p-3 text-white transition hover:bg-white/25"
          >
            <X size={24} />
          </button>
          <img
            src={src}
            alt={alt}
            onClick={(event) => event.stopPropagation()}
            className="max-h-[94vh] max-w-full rounded-lg object-contain"
          />
        </div>
      )}
    </>
  );
}
