"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { X } from "lucide-react";

interface ExpandableEventCoverProps {
  src: string | null;
  alt: string;
}

const MAX_PULL = 144;
const OPEN_THRESHOLD = 78;

export default function ExpandableEventCover({
  src,
  alt,
}: ExpandableEventCoverProps) {
  const [expanded, setExpanded] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [baseHeight, setBaseHeight] = useState(0);
  const startY = useRef<number | null>(null);
  const currentPull = useRef(0);
  const activePointer = useRef<number | null>(null);
  const suppressClick = useRef(false);

  const openImage = useCallback(() => {
    setPullDistance(0);
    currentPull.current = 0;
    setExpanded(true);
  }, []);

  const closeImage = useCallback(() => setExpanded(false), []);

  const handleKeyDown = useCallback((event: KeyboardEvent) => {
    if (event.key === "Escape") closeImage();
  }, [closeImage]);

  const handlePointerDown = useCallback((event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === "mouse" || expanded) return;
    startY.current = event.clientY;
    activePointer.current = event.pointerId;
    currentPull.current = 0;
    setBaseHeight(event.currentTarget.getBoundingClientRect().height);
    setIsDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }, [expanded]);

  const handlePointerMove = useCallback((event: React.PointerEvent<HTMLButtonElement>) => {
    if (activePointer.current !== event.pointerId || startY.current === null) return;
    const delta = event.clientY - startY.current;
    if (Math.abs(delta) > 8) suppressClick.current = true;
    if (delta <= 0) {
      currentPull.current = 0;
      setPullDistance(0);
      return;
    }
    const resistedPull = Math.min(MAX_PULL, delta * 0.72);
    currentPull.current = resistedPull;
    setPullDistance(resistedPull);
  }, []);

  const finishPull = useCallback((cancelled = false) => {
    const shouldOpen = !cancelled && currentPull.current >= OPEN_THRESHOLD;
    startY.current = null;
    activePointer.current = null;
    setIsDragging(false);
    if (shouldOpen) {
      openImage();
      return;
    }
    currentPull.current = 0;
    setPullDistance(0);
  }, [openImage]);

  const handlePointerUp = useCallback((event: React.PointerEvent<HTMLButtonElement>) => {
    if (activePointer.current !== event.pointerId) return;
    finishPull(false);
  }, [finishPull]);

  const handlePointerCancel = useCallback((event: React.PointerEvent<HTMLButtonElement>) => {
    if (activePointer.current !== event.pointerId) return;
    finishPull(true);
  }, [finishPull]);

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

  const frameHeight = baseHeight > 0 ? baseHeight + pullDistance : undefined;

  return (
    <>
      <button
        type="button"
        onClick={(event) => {
          if (suppressClick.current) {
            suppressClick.current = false;
            event.preventDefault();
            return;
          }
          openImage();
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        aria-label="Pull down to reveal and open event cover photo"
        className="group relative block w-full overflow-hidden text-left touch-none"
        style={{
          height: frameHeight,
          aspectRatio: pullDistance === 0 ? "16 / 7" : undefined,
          transition: isDragging ? "none" : "height 320ms cubic-bezier(0.2, 0.75, 0.25, 1)",
        }}
      >
        <img
          src={src}
          alt={alt}
          draggable={false}
          className="absolute inset-0 h-full w-full select-none object-cover transition-transform duration-300 ease-out"
          style={{ transform: pullDistance > 0 ? `scale(${1 + Math.min(pullDistance / 1440, 0.045)})` : undefined }}
        />
        {pullDistance > 18 && (
          <span className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-white/30 bg-black/45 px-3 py-1.5 text-[11px] font-medium text-white shadow-sm backdrop-blur-md">
            {pullDistance >= OPEN_THRESHOLD ? "Release to view photo" : "Keep pulling"}
          </span>
        )}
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
