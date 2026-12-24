'use client';

import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import { niceTicks } from '@/lib/chart';
import { formatDay } from '@/lib/dates';

const HEIGHT = 240;
const MARGIN = { top: 24, right: 72, bottom: 28, left: 48 };

const axisNumber = new Intl.NumberFormat('en', { maximumFractionDigits: 3 });
const shortNumber = new Intl.NumberFormat('en', { notation: 'compact' });

interface Props {
  /** What is measured, for people who can't see the chart. */
  title: string;
  unit: string;
  /** At least two, the oldest first. */
  points: { date: string; value: number }[];
  low?: number;
  high?: number;
}

/**
 * One line over time, drawn as plain SVG. The dashed lines are the normal
 * range. Everything in it is also in the table on the page.
 */
export function TrendChart({ title, unit, points, low, high }: Props) {
  const box = useRef<HTMLDivElement>(null);
  // The real width, so that text keeps its size on a phone.
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number>();

  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  // Data → pixels.
  const limits = [low, high].filter((limit) => limit !== undefined);
  const numbers = [...points.map(({ value }) => value), ...limits];
  const ticks = niceTicks(Math.min(...numbers), Math.max(...numbers));
  const bottom = HEIGHT - MARGIN.bottom;
  const right = width - MARGIN.right;
  const [minY, maxY] = [ticks[0], ticks[ticks.length - 1]];
  // 400000 is too wide for a phone: 400K.
  const { format } = maxY >= 10_000 ? shortNumber : axisNumber;
  const y = (value: number) =>
    bottom - ((value - minY) / (maxY - minY)) * (bottom - MARGIN.top);
  const times = points.map(({ date }) => new Date(date).getTime());
  const [firstTime, lastTime] = [times[0], times[times.length - 1]];
  const x = (time: number) =>
    MARGIN.left +
    // Two results of the same moment: no width to divide by.
    ((time - firstTime) / (lastTime - firstTime || 1)) * (right - MARGIN.left);
  const dots = points.map((point, index) => ({
    ...point,
    cx: x(times[index]),
    cy: y(point.value),
  }));
  const last = dots[dots.length - 1];
  const shown = active === undefined ? undefined : dots[active];
  const highY = high === undefined ? undefined : y(high);
  const lowY = low === undefined ? undefined : y(low);

  /** The nearest result: nobody has to hit a small dot. */
  function followPointer(event: PointerEvent<SVGSVGElement>) {
    const { left } = event.currentTarget.getBoundingClientRect();
    const pointer = event.clientX - left;
    const distances = dots.map(({ cx }) => Math.abs(cx - pointer));
    setActive(distances.indexOf(Math.min(...distances)));
  }

  function followKeys(event: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (active ?? dots.length - 1) + step;
    setActive(Math.max(0, Math.min(dots.length - 1, next)));
  }

  return (
    <div ref={box} className="relative">
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={`${title}: ${points.length} results. The table below has all values.`}
        tabIndex={0}
        className="block touch-pan-y text-xs focus-visible:outline-2 focus-visible:outline-teal-700"
        onPointerMove={followPointer}
        onPointerDown={followPointer}
        onPointerLeave={() => setActive(undefined)}
        onFocus={() => setActive((index) => index ?? dots.length - 1)}
        onBlur={() => setActive(undefined)}
        onKeyDown={followKeys}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={MARGIN.left}
              x2={right}
              y1={y(tick)}
              y2={y(tick)}
              className="stroke-slate-200"
            />
            <text
              x={MARGIN.left - 8}
              y={y(tick)}
              dy="0.32em"
              textAnchor="end"
              className="fill-slate-600"
            >
              {format(tick)}
            </text>
          </g>
        ))}
        <text x={MARGIN.left} y={HEIGHT - 8} className="fill-slate-600">
          {formatDay(points[0].date)}
        </text>
        <text
          x={right}
          y={HEIGHT - 8}
          textAnchor="end"
          className="fill-slate-600"
        >
          {formatDay(last.date)}
        </text>

        {high !== undefined && highY !== undefined && (
          <Limit y={highY} right={right} label={`High ${format(high)}`} />
        )}
        {low !== undefined && lowY !== undefined && (
          <Limit
            y={lowY}
            right={right}
            label={`Low ${format(low)}`}
            // Two limits close together: keep the texts apart.
            labelY={Math.max(lowY, (highY ?? 0) + 14)}
          />
        )}

        {shown && (
          <line
            x1={shown.cx}
            x2={shown.cx}
            y1={MARGIN.top}
            y2={bottom}
            className="stroke-slate-400"
          />
        )}
        <polyline
          points={dots.map(({ cx, cy }) => `${cx},${cy}`).join(' ')}
          fill="none"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          className="stroke-teal-600"
        />
        {dots.map(({ cx, cy }, index) => (
          <circle
            key={index}
            cx={cx}
            cy={cy}
            r={index === active ? 7 : 5}
            strokeWidth={2}
            className="fill-teal-600 stroke-white"
          />
        ))}
        {/* Only the newest value has a label; the white edge keeps it
            readable where it crosses a line. */}
        <text
          x={last.cx}
          y={last.cy - 11}
          textAnchor="middle"
          paintOrder="stroke"
          strokeWidth={4}
          className="fill-slate-900 stroke-white text-sm font-semibold"
        >
          {last.value}
        </text>
      </svg>

      {shown && (
        <div
          className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm whitespace-nowrap shadow-md"
          // Not over the edge of the chart.
          style={{ left: Math.max(70, Math.min(width - 70, shown.cx)) }}
        >
          <p className="font-semibold">
            {shown.value} {unit}
          </p>
          <p className="text-slate-600">{formatDay(shown.date)}</p>
        </div>
      )}
    </div>
  );
}

/** One end of the normal range. */
function Limit({
  y,
  right,
  label,
  labelY = y,
}: {
  y: number;
  right: number;
  label: string;
  labelY?: number;
}) {
  return (
    <>
      <line
        x1={MARGIN.left}
        x2={right}
        y1={y}
        y2={y}
        strokeWidth={1.5}
        strokeDasharray="6 4"
        className="stroke-slate-500"
      />
      <text x={right + 8} y={labelY} dy="0.32em" className="fill-slate-600">
        {label}
      </text>
    </>
  );
}
