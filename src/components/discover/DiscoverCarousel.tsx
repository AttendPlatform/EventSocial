"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode, type TouchEvent } from "react";

export function useHorizontalElastic() {
  const railRef = useRef<HTMLDivElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [edge, setEdge] = useState<"start" | "end" | null>(null);

  const pulse = useCallback((next: "start" | "end") => {
    setEdge(next);
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setEdge(null), 220);
  }, []);

  const onTouchStart = useCallback((event: TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    if (!touch) return;
    touchStart.current = { x: touch.clientX, y: touch.clientY };
  }, []);

  const onTouchMove = useCallback((event: TouchEvent<HTMLDivElement>) => {
    const start = touchStart.current;
    const rail = railRef.current;
    const touch = event.touches[0];
    if (!start || !rail || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 14 || Math.abs(dx) < Math.abs(dy) * 1.15) return;

    const maxScroll = rail.scrollWidth - rail.clientWidth;
    if (maxScroll <= 2) return;
    const atStart = rail.scrollLeft <= 1;
    const atEnd = rail.scrollLeft >= maxScroll - 2;
    if (dx > 0 && atStart) pulse("start");
    if (dx < 0 && atEnd) pulse("end");
  }, [pulse]);

  const onTouchEnd = useCallback(() => { touchStart.current = null; }, []);

  useEffect(() => () => {
    if (resetTimer.current) clearTimeout(resetTimer.current);
  }, []);

  return {
    railRef,
    edge,
    touchHandlers: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel: onTouchEnd },
  };
}

interface DiscoverCarouselProps {
  children: ReactNode;
  className: string;
  label: string;
  indicatorClassName?: string;
}

export function DiscoverCarousel({
  children,
  className,
  label,
  indicatorClassName = "",
}: DiscoverCarouselProps) {
  const { railRef, edge, touchHandlers } = useHorizontalElastic();
  const [progress, setProgress] = useState({ value: 0, visible: false, thumb: 0 });

  useEffect(() => {
    const viewport = railRef.current;
    if (!viewport) return;

    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const maxScroll = viewport.scrollWidth - viewport.clientWidth;
        if (maxScroll <= 2) {
          setProgress({ value: 0, visible: false, thumb: 0 });
          return;
        }
        setProgress({
          value: Math.min(1, Math.max(0, viewport.scrollLeft / maxScroll)),
          visible: true,
          thumb: Math.min(100, (viewport.clientWidth / viewport.scrollWidth) * 100),
        });
      });
    };

    measure();
    viewport.addEventListener("scroll", measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    Array.from(viewport.children).forEach((child) => observer.observe(child));
    window.addEventListener("resize", measure);

    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("scroll", measure);
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [children, railRef]);

  return (
    <div className="discover-elastic-wrap min-w-0" data-edge={edge ?? undefined}>
      <div
        ref={railRef}
        {...touchHandlers}
        data-horizontal-strip
        role="region"
        aria-roledescription="carousel"
        aria-label={label}
        className={`discover-elastic-viewport ${className}`}
      >
        {children}
      </div>
      {progress.visible && (
        <div
          aria-hidden="true"
          className={`relative mx-auto mt-1.5 h-[3px] w-14 overflow-hidden rounded-full bg-neutral-200/90 dark:bg-neutral-700/90 ${indicatorClassName}`}
        >
          <span
            className="absolute inset-y-0 rounded-full bg-violet-600 transition-[left,width] duration-150 ease-out motion-reduce:transition-none"
            style={{
              width: `${progress.thumb}%`,
              left: `${progress.value * (100 - progress.thumb)}%`,
            }}
          />
        </div>
      )}
    </div>
  );
}
