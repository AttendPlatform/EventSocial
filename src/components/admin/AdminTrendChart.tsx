"use client";

import { useMemo, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { Activity, Inbox, TrendingUp } from "lucide-react";
import type { AdminMonthlyActivityBucket } from "@/types/admin";

interface AdminTrendChartProps {
  buckets: AdminMonthlyActivityBucket[];
}

type TrendRange = 6 | 12;

interface ChartPoint {
  x: number;
  y: number;
}

const NUMBER_FORMATTER = new Intl.NumberFormat("en-US");
const Y_PAD = { top: 6, bottom: 98 };
const X_PAD = { left: 3, right: 97 };

function formatNumber(value: number): string {
  return NUMBER_FORMATTER.format(value);
}

function smoothPath(points: ChartPoint[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const previous = points[index - 1] ?? points[index];
    const current = points[index];
    const next = points[index + 1];
    const following = points[index + 2] ?? next;
    const controlOneX = current.x + (next.x - previous.x) / 6;
    const controlOneY = current.y + (next.y - previous.y) / 6;
    const controlTwoX = next.x - (following.x - current.x) / 6;
    const controlTwoY = next.y - (following.y - current.y) / 6;
    path += ` C ${controlOneX.toFixed(2)} ${controlOneY.toFixed(2)}, ${controlTwoX.toFixed(2)} ${controlTwoY.toFixed(2)}, ${next.x.toFixed(2)} ${next.y.toFixed(2)}`;
  }
  return path;
}

export function AdminTrendChart({ buckets }: AdminTrendChartProps) {
  const [range, setRange] = useState<TrendRange>(6);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const areaId = "adm-area-gradient";
  const lineId = "adm-line-gradient";

  const data = useMemo(
    () => (range === 6 ? buckets.slice(-6) : buckets.slice(-12)),
    [buckets, range]
  );

  const maxCount = Math.max(0, ...data.map((item) => item.events));
  const yStep = Math.max(1, Math.ceil(maxCount / 4));
  const yMax = yStep * 4;
  const total = data.reduce((sum, item) => sum + item.events, 0);
  const peak = data.reduce<AdminMonthlyActivityBucket | null>(
    (best, item) => (!best || item.events > best.events ? item : best),
    null
  );

  const points = useMemo<ChartPoint[]>(
    () =>
      data.map((item, index) => {
        const x =
          data.length === 1
            ? 50
            : X_PAD.left + (index / (data.length - 1)) * (X_PAD.right - X_PAD.left);
        const y = Y_PAD.bottom - (item.events / yMax) * (Y_PAD.bottom - Y_PAD.top);
        return { x, y };
      }),
    [data, yMax]
  );

  const yTicks = [4, 3, 2, 1, 0].map((multiplier) => yStep * multiplier);
  const linePath = smoothPath(points);
  const firstPoint = points[0];
  const lastPoint = points[points.length - 1];
  const areaPath =
    firstPoint && lastPoint
      ? `${linePath} L ${lastPoint.x.toFixed(2)} 100 L ${firstPoint.x.toFixed(2)} 100 Z`
      : "";
  const summary = data
    .map((item) => `${item.fullLabel}: ${formatNumber(item.events)}`)
    .join(", ");
  const activeBucket = activeIndex !== null ? data[activeIndex] : null;
  const activePoint = activeIndex !== null ? points[activeIndex] : null;

  function handlePointer(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || data.length === 0) return;
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    setActiveIndex(Math.round(ratio * (data.length - 1)));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End", "Escape"].includes(event.key)) {
      return;
    }

    if (event.key === "Escape") {
      setActiveIndex(null);
      return;
    }

    event.preventDefault();
    const lastIndex = data.length - 1;
    const current = activeIndex ?? lastIndex;
    if (event.key === "Home") {
      setActiveIndex(0);
      return;
    }
    if (event.key === "End") {
      setActiveIndex(lastIndex);
      return;
    }
    setActiveIndex(
      event.key === "ArrowLeft"
        ? Math.max(0, current - 1)
        : Math.min(lastIndex, current + 1)
    );
  }

  function changeRange(nextRange: TrendRange) {
    setRange(nextRange);
    setActiveIndex(null);
  }

  return (
    <article className="glass panel chart-panel" style={{ "--i": 1 } as CSSProperties}>
      <div className="panel-head">
        <div className="panel-title-row">
          <span className="panel-icon tint-violet" aria-hidden="true">
            <Activity className="icon" />
          </span>
          <div>
            <h2>Event creation trend</h2>
            <p>Events created per month across the platform</p>
          </div>
        </div>
        <div className="segmented" role="group" aria-label="Trend range">
          <button
            className={`seg-btn ${range === 6 ? "active" : ""}`}
            type="button"
            data-range="6"
            aria-pressed={range === 6}
            onClick={() => changeRange(6)}
          >
            6M
          </button>
          <button
            className={`seg-btn ${range === 12 ? "active" : ""}`}
            type="button"
            data-range="12"
            aria-pressed={range === 12}
            onClick={() => changeRange(12)}
          >
            12M
          </button>
        </div>
      </div>

      {total === 0 ? (
        <div className="empty-state">
          <Inbox className="icon" aria-hidden="true" />
          <strong>No events created in this period</strong>
          <span>New events will appear here as organizers create them.</span>
        </div>
      ) : (
        <>
          <div className="chart-summary">
            <div>
              <span className="summary-label">Events in last {range} months</span>
              <strong>{formatNumber(total)}</strong>
            </div>
            {peak && peak.events > 0 && (
              <span className="delta up">
                <TrendingUp className="icon" aria-hidden="true" />
                Peak {formatNumber(peak.events)} in {peak.label}
              </span>
            )}
          </div>

          <div className="chart-wrap">
            <div className="chart-y" aria-hidden="true">
              {yTicks.map((tick, index) => (
                <span key={`${tick}-${index}`}>{formatNumber(tick)}</span>
              ))}
            </div>
            <div className="chart-main">
              <div
                className={`chart-plot ${activeIndex !== null ? "has-active" : ""}`}
                role="img"
                tabIndex={0}
                aria-label={`Events created per month over the last ${range} months. ${summary}. Use arrow keys to inspect values.`}
                onFocus={() => setActiveIndex((current) => current ?? data.length - 1)}
                onBlur={() => setActiveIndex(null)}
                onKeyDown={handleKeyDown}
              >
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  <defs>
                    <linearGradient id={areaId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.42" />
                      <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
                    </linearGradient>
                    <linearGradient id={lineId} x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#a78bfa" />
                      <stop offset="100%" stopColor="#7c3aed" />
                    </linearGradient>
                  </defs>
                  <g>
                    {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
                      const y = Y_PAD.top + fraction * (Y_PAD.bottom - Y_PAD.top);
                      return (
                        <line
                          key={fraction}
                          className="chart-grid-line"
                          x1="0"
                          x2="100"
                          y1={y.toFixed(2)}
                          y2={y.toFixed(2)}
                        />
                      );
                    })}
                  </g>
                  <line
                    className="chart-guide"
                    x1={activePoint ? activePoint.x : 0}
                    y1={Y_PAD.top}
                    x2={activePoint ? activePoint.x : 0}
                    y2="100"
                  />
                  <path className="chart-area" d={areaPath} fill={`url(#${areaId})`} />
                  <path className="chart-line" d={linePath} stroke={`url(#${lineId})`} />
                </svg>

                <div className="chart-dots" aria-hidden="true">
                  {points.map((point, index) => (
                    <span
                      key={data[index].key}
                      className={`chart-dot ${activeIndex === index ? "active" : ""}`}
                      style={{ left: `${point.x}%`, top: `${point.y}%` }}
                    />
                  ))}
                </div>

                <div
                  className="chart-hit"
                  aria-hidden="true"
                  onPointerMove={handlePointer}
                  onPointerDown={handlePointer}
                  onPointerLeave={() => setActiveIndex(null)}
                />

                {activeBucket && activePoint && (
                  <div
                    className="chart-tooltip"
                    style={{
                      left: `${Math.min(88, Math.max(12, activePoint.x))}%`,
                      top: `${activePoint.y}%`,
                    }}
                  >
                    <strong>{formatNumber(activeBucket.events)} events</strong>
                    <span>{activeBucket.fullLabel}</span>
                  </div>
                )}
              </div>

              <div
                className="chart-x"
                style={{ gridTemplateColumns: `repeat(${data.length}, minmax(0, 1fr))` }}
                aria-hidden="true"
              >
                {data.map((item, index) => (
                  <span key={item.key} className={activeIndex === index ? "active" : ""}>
                    {item.label}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <table className="sr-only">
            <caption>Events created per month</caption>
            <thead>
              <tr>
                <th scope="col">Month</th>
                <th scope="col">Events created</th>
              </tr>
            </thead>
            <tbody>
              {data.map((item) => (
                <tr key={item.key}>
                  <th scope="row">{item.fullLabel}</th>
                  <td>{item.events}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </article>
  );
}
