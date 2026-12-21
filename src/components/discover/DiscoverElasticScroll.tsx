"use client";

import { useEffect, useRef, useState, type ReactNode, type TouchEvent } from "react";

interface DiscoverElasticScrollProps {
  children: ReactNode;
  className: string;
  ariaLabel?: string;
  role?: "group" | "region";
  showEdgeFeedback?: boolean;
}

export function DiscoverElasticScroll({
  children,
  className,
  ariaLabel,
  role = "group",
  showEdgeFeedback = true,
}: DiscoverElasticScrollProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const startX = useRef<number | null>(null);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [edge, setEdge] = useState<"start" | "end" | null>(null);

  useEffect(() => () => {
    if (resetTimer.current) clearTimeout(resetTimer.current);
  }, []);

  const signalEdge = (next: "start" | "end") => {
    if (!showEdgeFeedback) return;
    setEdge(next);
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setEdge(null), 230);
  };

  const onTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    startX.current = event.touches[0]?.clientX ?? null;
  };
  const onTouchMove = (event: TouchEvent<HTMLDivElement>) => {
    const initialX = startX.current;
    const viewport = viewportRef.current;
    const touch = event.touches[0];
    if (initialX === null || !viewport || !touch) return;
    const delta = touch.clientX - initialX;
    if (Math.abs(delta) < 14) return;
    const atStart = viewport.scrollLeft <= 1;
    const atEnd = viewport.scrollLeft + viewport.clientWidth >= viewport.scrollWidth - 2;
    if (delta > 0 && atStart) signalEdge("start");
    else if (delta < 0 && atEnd) signalEdge("end");
  };
  const clearEdge = () => {
    startX.current = null;
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setEdge(null), 110);
  };

  return (
    <div className="discover-elastic-scroll min-w-0" data-edge={edge ?? undefined}>
      <div
        ref={viewportRef}
        data-horizontal-strip
        role={role}
        aria-label={ariaLabel}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={clearEdge}
        onTouchCancel={clearEdge}
        className={className}
      >
        {children}
      </div>
    </div>
  );
}
