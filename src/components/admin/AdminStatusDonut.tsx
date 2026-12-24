"use client";

import { useState, type CSSProperties } from "react";
import { Inbox, Radio } from "lucide-react";
import type {
  AdminEventStatus,
  AdminEventStatusBreakdownItem,
} from "@/types/admin";

interface AdminStatusDonutProps {
  items: AdminEventStatusBreakdownItem[];
  total: number;
}

const STATUS_META: Record<
  AdminEventStatus,
  { label: string; color: string }
> = {
  published: { label: "Published", color: "#8b5cf6" },
  draft: { label: "Draft", color: "#f59e0b" },
  completed: { label: "Completed", color: "#22c55e" },
  paused: { label: "Paused", color: "#38bdf8" },
  cancelled: { label: "Cancelled", color: "#fb7185" },
  rejected: { label: "Rejected", color: "#ef4444" },
  archived: { label: "Archived", color: "#94a3b8" },
};

const RADIUS = 70;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function AdminStatusDonut({ items, total }: AdminStatusDonutProps) {
  const [lockedStatus, setLockedStatus] = useState<AdminEventStatus | null>(null);
  const [hoveredStatus, setHoveredStatus] = useState<AdminEventStatus | null>(null);
  const activeStatus = hoveredStatus ?? lockedStatus;

  const activeItem = activeStatus
    ? items.find((item) => item.status === activeStatus) ?? null
    : null;
  const visibleItems = items.filter((item) => item.count > 0);
  const segments = visibleItems.map((item, index) => {
    const fraction = total > 0 ? item.count / total : 0;
    const length = fraction * CIRCUMFERENCE;
    const priorFraction = visibleItems
      .slice(0, index)
      .reduce((sum, previous) => sum + (total > 0 ? previous.count / total : 0), 0);
    return {
      status: item.status,
      visible: Math.max(length - 2, 0.8),
      offset: priorFraction * CIRCUMFERENCE,
    };
  });

  const summary = items
    .map((item) => `${item.count} ${STATUS_META[item.status].label.toLowerCase()}`)
    .join(", ");

  function handleLegendClick(status: AdminEventStatus) {
    setLockedStatus((current) => (current === status ? null : status));
  }

  return (
    <article className="glass panel" style={{ "--i": 2 } as CSSProperties}>
      <div className="panel-head">
        <div className="panel-title-row">
          <span className="panel-icon tint-sky" aria-hidden="true">
            <Radio className="icon" />
          </span>
          <div>
            <h2>Event status</h2>
            <p>Published versus draft and lifecycle distribution</p>
          </div>
        </div>
      </div>

      {total === 0 ? (
        <div className="empty-state">
          <Inbox className="icon" aria-hidden="true" />
          <strong>No event status data yet</strong>
          <span>Status counts appear once events are created.</span>
        </div>
      ) : (
        <div className="donut-layout">
          <div className={`donut-wrap ${activeStatus ? "has-active" : ""}`}>
            <svg viewBox="0 0 180 180" role="img" aria-label={`Event status breakdown: ${summary}.`}>
              <circle className="donut-ring" cx="90" cy="90" r={RADIUS} />
              {segments.map((segment) => {
                const meta = STATUS_META[segment.status];
                const isActive = activeStatus === segment.status;
                return (
                  <circle
                    key={segment.status}
                    className={`donut-seg ${isActive ? "active" : ""}`}
                    cx="90"
                    cy="90"
                    r={RADIUS}
                    stroke={meta.color}
                    strokeDasharray={`${segment.visible.toFixed(2)} ${(CIRCUMFERENCE - segment.visible).toFixed(2)}`}
                    strokeDashoffset={(-segment.offset).toFixed(2)}
                    onPointerEnter={() => setHoveredStatus(segment.status)}
                    onPointerLeave={() => setHoveredStatus(null)}
                  />
                );
              })}
            </svg>
            <div className="donut-center">
              <strong>
                {activeItem ? activeItem.count.toLocaleString("en-US") : total.toLocaleString("en-US")}
              </strong>
              <span>{activeItem ? STATUS_META[activeItem.status].label.toLowerCase() : "events"}</span>
            </div>
          </div>

          <ul className="legend" aria-label="Event statuses">
            {items.map((item) => {
              const meta = STATUS_META[item.status];
              const isActive = activeStatus === item.status;
              return (
                <li key={item.status}>
                  <button
                    className={`legend-item ${isActive ? "is-active" : ""}`}
                    type="button"
                    aria-pressed={lockedStatus === item.status}
                    onPointerEnter={() => setHoveredStatus(item.status)}
                    onPointerLeave={() => setHoveredStatus(null)}
                    onFocus={() => setHoveredStatus(item.status)}
                    onBlur={() => setHoveredStatus(null)}
                    onClick={() => handleLegendClick(item.status)}
                  >
                    <span
                      className="legend-dot"
                      style={{ background: meta.color }}
                      aria-hidden="true"
                    />
                    <span className="legend-name">{meta.label}</span>
                    <span className="legend-value">{item.count.toLocaleString("en-US")}</span>
                    <span className="legend-pct">{item.percentage}%</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </article>
  );
}
