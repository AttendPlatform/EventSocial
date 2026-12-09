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
  const touchStartY = useRef<number | null>(null);

  const openImage = useCallback(() => setExpanded(true), []);
  const closeImage = useCallback(() => setExpanded(false), []);

  const handleKeyDown = useCallback((event: KeyboardEvent) => {
    if (event.key === "Escape") closeImage();
  }, [closeImage]);

  const handleTouchStart = useCallback((event: React.TouchEvent<HTMLButtonElement>) => {
    touchStartY.current = event.touches[0]?.clientY ?? null;
  }, []);

  const handleTouchEnd = useCallback((event: React.TouchEvent<HTMLButtonElement>) => {
    const startY = touchStartY.current;
    const endY = event.changedTouches[0]?.clientY;
    touchStartY.current = null;

    // A deliberate downward pull on the cover opens the full-screen image.
    if (startY !== null && endY !== undefined && endY - startY > 64) {
      openImage();
    }
  }, [openImage]);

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
        type="button"
        onClick={openImage}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        aria-label="Open event cover photo"
        className="group relative block w-full overflow-hidden rounded-xl text-left touch-pan-y"
      >
        <img
          src={src}
          alt={alt}
          className="aspect-[16/7] w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.015]"
        />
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
            .event-cover-lightbox {
              animation: event-cover-fade 260ms ease-out both;
            }
            .event-cover-lightbox img {
              animation: event-cover-zoom 360ms cubic-bezier(0.2, 0.75, 0.25, 1) both;
            }
            @keyframes event-cover-fade {
              from { opacity: 0; }
              to { opacity: 1; }
            }
            @keyframes event-cover-zoom {
              from { opacity: 0; transform: scale(0.88); }
              to { opacity: 1; transform: scale(1); }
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
