"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { X } from "lucide-react";

interface ExpandableEventCoverProps {
  src: string | null;
  alt: string;
}

const MAX_PULL = 132;
const PULL_RESISTANCE = 0.62;

export default function ExpandableEventCover({
  src,
  alt,
}: ExpandableEventCoverProps) {
  const [expanded, setExpanded] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [baseHeight, setBaseHeight] = useState(0);
  const activeTouchId = useRef<number | null>(null);
  const startX = useRef<number | null>(null);
  const startY = useRef<number | null>(null);
  const isPullGesture = useRef(false);
  const currentPull = useRef(0);
  const measuredHeight = useRef(0);
  const settleTimer = useRef<number | null>(null);
  const coverButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const openImage = useCallback(() => setExpanded(true), []);
  const closeImage = useCallback(() => {
    setExpanded(false);
    requestAnimationFrame(() => {
      coverButtonRef.current?.focus();
    });
  }, []);

  const handleKeyDown = useCallback((event: KeyboardEvent) => {
    if (event.key === "Escape") closeImage();
  }, [closeImage]);

  useEffect(() => {
    const detailSurface = document.querySelector<HTMLElement>("[data-event-detail-content]");
    const coverFrame = document.querySelector<HTMLElement>("[data-event-cover-frame]");
    if (!detailSurface || !coverFrame) return;

    const clearSettleTimer = () => {
      if (settleTimer.current !== null) {
        window.clearTimeout(settleTimer.current);
        settleTimer.current = null;
      }
    };

    const resetPull = () => {
      const hadPull = currentPull.current > 0;
      activeTouchId.current = null;
      startX.current = null;
      startY.current = null;
      isPullGesture.current = false;
      currentPull.current = 0;
      setIsDragging(false);
      setPullDistance(0);
      clearSettleTimer();
      if (!hadPull) {
        setBaseHeight(0);
        return;
      }
      settleTimer.current = window.setTimeout(() => {
        settleTimer.current = null;
        setBaseHeight(0);
      }, 460);
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length > 1) {
        resetPull();
        return;
      }
      if (expanded || window.scrollY > 2 || document.documentElement.scrollTop > 2) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (
        target.closest(
          "a, button, input, textarea, select, summary, label, iframe, [contenteditable='true'], [role='button'], [data-no-cover-pull]"
        )
      ) {
        return;
      }

      const touch = event.changedTouches[0];
      if (!touch) return;
      clearSettleTimer();
      activeTouchId.current = touch.identifier;
      startX.current = touch.clientX;
      startY.current = touch.clientY;
      isPullGesture.current = false;
      currentPull.current = 0;
      measuredHeight.current = coverFrame.getBoundingClientRect().height;
    };

    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length > 1) {
        resetPull();
        return;
      }
      if (activeTouchId.current === null || startX.current === null || startY.current === null) {
        return;
      }
      const touch = Array.from(event.changedTouches).find(
        (item) => item.identifier === activeTouchId.current
      );
      if (!touch) return;

      const deltaY = touch.clientY - startY.current;
      const deltaX = touch.clientX - startX.current;

      if (!isPullGesture.current) {
        if (Math.abs(deltaX) > 6 && Math.abs(deltaX) >= Math.abs(deltaY)) {
          resetPull();
          return;
        }
        if (deltaY <= 6) {
          return;
        }
        isPullGesture.current = true;
      }

      if (deltaY <= 0) {
        if (currentPull.current > 0) {
          event.preventDefault();
          currentPull.current = 0;
          setIsDragging(false);
          setPullDistance(0);
        }
        return;
      }

      if (window.scrollY > 2 || document.documentElement.scrollTop > 2) {
        resetPull();
        return;
      }

      event.preventDefault();
      const resisted = Math.min(MAX_PULL, (deltaY - 6) * PULL_RESISTANCE);
      currentPull.current = resisted;
      setBaseHeight(measuredHeight.current);
      setIsDragging(true);
      setPullDistance(resisted);
    };

    const onTouchEnd = (event: TouchEvent) => {
      if (activeTouchId.current === null) return;
      const ended = Array.from(event.changedTouches).some(
        (item) => item.identifier === activeTouchId.current
      );
      if (ended) resetPull();
    };

    detailSurface.addEventListener("touchstart", onTouchStart, { passive: true });
    detailSurface.addEventListener("touchmove", onTouchMove, { passive: false });
    detailSurface.addEventListener("touchend", onTouchEnd, { passive: true });
    detailSurface.addEventListener("touchcancel", resetPull, { passive: true });

    return () => {
      clearSettleTimer();
      detailSurface.removeEventListener("touchstart", onTouchStart);
      detailSurface.removeEventListener("touchmove", onTouchMove);
      detailSurface.removeEventListener("touchend", onTouchEnd);
      detailSurface.removeEventListener("touchcancel", resetPull);
    };
  }, [expanded]);

  useEffect(() => {
    if (!expanded) return;

    window.addEventListener("keydown", handleKeyDown);
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusTimer = window.setTimeout(() => {
      closeButtonRef.current?.focus();
    }, 30);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = originalOverflow;
    };
  }, [expanded, handleKeyDown]);

  if (!src) {
    return (
      <div className="flex aspect-[16/7] w-full items-center justify-center bg-slate-200 text-sm text-slate-600 lg:aspect-[21/8]">
        No cover photo uploaded
      </div>
    );
  }

  return (
    <>
      <button
        ref={coverButtonRef}
        type="button"
        onClick={openImage}
        aria-label="Open event cover photo"
        data-event-cover-frame
        className="group relative block aspect-[16/7] w-full overflow-hidden text-left lg:aspect-[21/8]"
        style={{
          height: baseHeight > 0 ? baseHeight + pullDistance : undefined,
          transition: isDragging ? "none" : "height 420ms cubic-bezier(0.2, 0.8, 0.25, 1)",
        }}
        onTransitionEnd={(event) => {
          if (event.propertyName === "height" && !isDragging && pullDistance === 0) {
            if (settleTimer.current !== null) {
              window.clearTimeout(settleTimer.current);
              settleTimer.current = null;
            }
            setBaseHeight(0);
          }
        }}
      >
        <img
          src={src}
          alt={alt}
          draggable={false}
          className="absolute inset-0 h-full w-full select-none object-cover"
        />
        {pullDistance > 14 && (
          <span className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-white/30 bg-black/45 px-3 py-1.5 text-[11px] font-medium text-white shadow-sm backdrop-blur-md">
            Release to settle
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
            ref={closeButtonRef}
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
