"use client";

import { useCallback, useEffect, useState } from "react";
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
    if (!expanded) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [expanded, handleKeyDown]);

  // A downward drag that starts on the white detail surface while the page
  // is already at scroll-top stretches the hero. Upward swipes still scroll
  // normally; interactive controls are excluded from the gesture.
  useEffect(() => {
    let startY = 0;
    let tracking = false;

    const onTouchStart = (event: TouchEvent) => {
      const target = event.target;
      const isDetailSurface =
        target instanceof Element &&
        Boolean(target.closest("[data-event-detail-content]")) &&
        !target.closest("a, button, input, textarea, select, summary");
      tracking = window.scrollY <= 2 && isDetailSurface;
      startY = event.touches[0]?.clientY ?? 0;
    };

    const onTouchMove = (event: TouchEvent) => {
      if (!tracking || window.scrollY > 2 || !event.touches.length) return;
      const delta = event.touches[0].clientY - startY;
      if (delta <= 3) return;

      // This must be a non-passive listener; otherwise mobile Safari/Chrome
      // will perform native overscroll/pull-to-refresh instead of our gesture.
      if (event.cancelable) event.preventDefault();
      setPullDistance(Math.min(180, delta * 0.72));
    };

    const reset = () => {
      tracking = false;
      setPullDistance(0);
    };

    document.addEventListener("touchstart", onTouchStart, { passive: true });
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    document.addEventListener("touchend", reset, { passive: true });
    document.addEventListener("touchcancel", reset, { passive: true });

    return () => {
      document.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("touchend", reset);
      document.removeEventListener("touchcancel", reset);
    };
  }, []);

  const heroHeight = `calc(clamp(190px, 40vw, 420px) + ${pullDistance}px)`;

  return (
    <>
      <div
        className="relative w-full overflow-hidden bg-violet-950"
        style={{
          height: heroHeight,
          transition: pullDistance > 0
            ? "height 45ms linear"
            : "height 460ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        {src ? (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            aria-label="Expand event cover photo"
            className="absolute inset-0 block h-full w-full cursor-zoom-in overflow-hidden text-left"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt={alt}
              draggable={false}
              className="h-full w-full select-none object-cover"
            />
          </button>
        ) : (
          <div className="flex h-full w-full items-center justify-center text-sm text-white/70">
            No cover photo uploaded
          </div>
        )}
      </div>

      {expanded && src && (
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
          {/* eslint-disable-next-line @next/next/no-img-element */}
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
