"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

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
  const viewportRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState({ value: 0, visible: false, thumb: 0 });

  useEffect(() => {
    const viewport = viewportRef.current;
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
  }, [children]);

  return (
    <div className="min-w-0">
      <div
        ref={viewportRef}
        data-horizontal-strip
        role="region"
        aria-roledescription="carousel"
        aria-label={label}
        className={className}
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
