'use client';

import * as React from 'react';
import { cn } from '@/lib/cn';

export interface ChartDatum {
  label: string;
  value: number;
  secondaryValue?: number;
}

export function BarChart({
  data,
  height = 200,
  valueSuffix = '',
  className,
}: {
  data: ChartDatum[];
  height?: number;
  valueSuffix?: string;
  className?: string;
}) {
  if (data.length === 0 || data.every((d) => d.value === 0)) {
    return (
      <div className="flex h-40 items-center justify-center text-xs text-[var(--acedra-text-muted)]">
        No activity data recorded for this period.
      </div>
    );
  }

  const maxVal = Math.max(1, ...data.map((d) => d.value));

  return (
    <div className={cn('w-full', className)}>
      <div
        className="flex items-end gap-2 sm:gap-3 pt-4"
        style={{ height: `${height}px` }}
        role="img"
        aria-label="Bar chart"
      >
        {data.map((item) => {
          const pct = Math.max(2, Math.round((item.value / maxVal) * 100));
          return (
            <div key={item.label} className="flex flex-1 flex-col items-center gap-1.5 h-full justify-end min-w-0">
              <span className="text-[11px] font-medium text-[var(--acedra-text-secondary)]">
                {item.value}
                {valueSuffix}
              </span>
              <div className="w-full max-w-[44px] flex-1 flex items-end bg-[var(--acedra-surface-subtle)] rounded-t-[4px] overflow-hidden">
                <div
                  className="w-full rounded-t-[4px] bg-[var(--acedra-primary-interactive)] transition-all duration-200"
                  style={{ height: `${pct}%` }}
                  title={`${item.label}: ${item.value}${valueSuffix}`}
                />
              </div>
              <span className="w-full truncate text-center text-[11px] text-[var(--acedra-text-secondary)]">
                {item.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function LineChart({
  data,
  height = 180,
  valueSuffix = '',
  className,
}: {
  data: ChartDatum[];
  height?: number;
  valueSuffix?: string;
  className?: string;
}) {
  if (data.length === 0 || data.every((d) => d.value === 0)) {
    return (
      <div className="flex h-40 items-center justify-center text-xs text-[var(--acedra-text-muted)]">
        No trend activity recorded yet.
      </div>
    );
  }

  const width = 560;
  const padX = 28;
  const padY = 20;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;
  const maxVal = Math.max(1, ...data.map((d) => d.value));

  const points = data.map((d, idx) => {
    const x = data.length === 1 ? padX + plotW / 2 : padX + (idx / (data.length - 1)) * plotW;
    const y = padY + plotH - (d.value / maxVal) * plotH;
    return { x, y, ...d };
  });

  const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');
  const area = `${padX},${padY + plotH} ${polyline} ${points[points.length - 1]!.x},${padY + plotH}`;

  return (
    <div className={cn('w-full', className)}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        role="img"
        aria-label="Trend line chart"
      >
        {[0, 0.5, 1].map((step) => {
          const y = padY + plotH - step * plotH;
          const tickVal = Math.round(step * maxVal);
          return (
            <g key={step}>
              <line
                x1={padX}
                x2={width - padX}
                y1={y}
                y2={y}
                stroke="var(--acedra-border)"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              <text x={4} y={y + 3} fontSize="10" fill="var(--acedra-text-muted)">
                {tickVal}
              </text>
            </g>
          );
        })}
        <polygon points={area} fill="var(--acedra-primary-interactive)" fillOpacity="0.1" />
        <polyline
          fill="none"
          stroke="var(--acedra-primary-interactive)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polyline}
        />
        {points.map((p) => (
          <g key={p.label}>
            <circle cx={p.x} cy={p.y} r="3.5" fill="var(--acedra-surface)" stroke="var(--acedra-primary-interactive)" strokeWidth="2" />
            <title>{`${p.label}: ${p.value}${valueSuffix}`}</title>
          </g>
        ))}
      </svg>
      <div className="mt-1 flex items-center justify-between px-4 text-[11px] text-[var(--acedra-text-secondary)]">
        {data.map((d) => (
          <span key={d.label} className="truncate">
            {d.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function ProgressRing({
  value,
  size = 64,
  strokeWidth = 6,
  label,
}: {
  value: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
}) {
  const pct = Math.min(100, Math.max(0, Math.round(value)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (pct / 100) * circumference;

  return (
    <div className="inline-flex flex-col items-center gap-1">
      <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--acedra-surface-subtle)"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--acedra-primary-interactive)"
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
          />
        </svg>
        <span className="absolute text-xs font-semibold text-[var(--acedra-text-primary)]">{pct}%</span>
      </div>
      {label ? <span className="text-[11px] text-[var(--acedra-text-secondary)]">{label}</span> : null}
    </div>
  );
}
