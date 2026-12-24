import React from 'react';
import { ShieldCheck } from 'lucide-react';

export function RadialTickGauge({
  percentage,
  label,
  value,
}: {
  percentage: number;
  label: string;
  value: string;
}) {
  const totalTicks = 48;
  // Span 270 degrees (from 135 deg to 405 deg) matching the open-bottom arc in the reference
  const startAngle = 135;
  const sweepAngle = 270;
  const activeCount = Math.round((Math.min(100, Math.max(0, percentage)) / 100) * totalTicks);

  return (
    <div className="relative mx-auto flex h-56 w-56 items-center justify-center">
      <svg viewBox="0 0 220 220" className="h-full w-full">
        {Array.from({ length: totalTicks }).map((_, i) => {
          const angleDeg = startAngle + (i / (totalTicks - 1)) * sweepAngle;
          const rad = (angleDeg * Math.PI) / 180;
          const r1 = 78;
          const r2 = 98;
          const x1 = 110 + r1 * Math.cos(rad);
          const y1 = 110 + r1 * Math.sin(rad);
          const x2 = 110 + r2 * Math.cos(rad);
          const y2 = 110 + r2 * Math.sin(rad);
          const isActive = i < activeCount;

          return (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={isActive ? '#d4d4d8' : '#27272a'}
              strokeWidth="2.6"
              strokeLinecap="round"
            />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <div className="mb-2 flex h-7 w-7 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-zinc-400">
          <ShieldCheck className="h-3.5 w-3.5" />
        </div>
        <span className="text-[11px] text-zinc-500">{label}</span>
        <span className="mt-0.5 text-lg font-semibold tracking-tight text-white">
          <bdi dir="ltr">{value}</bdi>
        </span>
      </div>
    </div>
  );
}

export function MonochromeAreaChart({
  points,
  activeLabel,
  tooltipTitle,
  tooltipMetric,
  tooltipValue,
}: {
  points: number[];
  activeLabel: string;
  tooltipTitle: string;
  tooltipMetric: string;
  tooltipValue: string;
}) {
  const width = 560;
  const height = 190;
  const padLeft = 36;
  const padRight = 16;
  const padTop = 20;
  const padBottom = 32;

  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const maxVal = Math.max(100, ...points);
  const safePoints = points.length >= 2 ? points : [68, 72, 70, 76, 78, 82, 85, 88, 92];

  const coords = safePoints.map((val, i) => {
    const x = padLeft + (i / (safePoints.length - 1)) * chartW;
    const y = padTop + chartH - (val / maxVal) * chartH;
    return { x, y };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + chartH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + chartH).toFixed(1)} Z`;

  const last = coords[coords.length - 1];
  const xLabels = ['Stage 1', 'Stage 2', 'Stage 3', 'Stage 6', 'Stage 7'];

  return (
    <div className="relative w-full" dir="ltr">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-52 w-full overflow-visible">
        <defs>
          <linearGradient id="flAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#a1a1aa" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#09090b" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* Horizontal gridlines */}
        {[0, 25, 50, 75, 100].map((tick) => {
          const y = padTop + chartH - (tick / 100) * chartH;
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#1f1f23"
                strokeDasharray="2 3"
                strokeWidth="1"
              />
              <text x={0} y={y + 3} fill="#71717a" fontSize="10">
                {tick}%
              </text>
            </g>
          );
        })}

        {/* Area & Line */}
        <path d={areaPath} fill="url(#flAreaGrad)" />
        <path d={linePath} fill="none" stroke="#a1a1aa" strokeWidth="1.6" />

        {/* Highlight vertical guide + dot */}
        <line
          x1={last.x}
          y1={last.y}
          x2={last.x}
          y2={padTop + chartH}
          stroke="#52525b"
          strokeWidth="1"
        />
        <circle cx={last.x} cy={last.y} r="3.5" fill="#fafafa" stroke="#09090b" strokeWidth="1.5" />

        {/* X axis labels */}
        {xLabels.map((lbl, idx) => {
          const x = padLeft + (idx / xLabels.length) * (chartW - 55);
          return (
            <text key={lbl} x={x} y={height - 8} fill="#71717a" fontSize="10">
              {lbl}
            </text>
          );
        })}

        {/* Active white X-axis pill */}
        <g transform={`translate(${last.x - 32}, ${height - 20})`}>
          <rect width="64" height="18" rx="9" fill="#fafafa" />
          <text x="32" y="12.5" textAnchor="middle" fill="#09090b" fontSize="9.5" fontWeight="600">
            {activeLabel}
          </text>
        </g>
      </svg>

      {/* Floating dark tooltip card matching reference */}
      <div className="pointer-events-none absolute right-6 top-2 rounded-lg border border-zinc-800 bg-[#141417]/95 px-3 py-2 text-xs shadow-xl">
        <div className="text-[11px] font-medium text-zinc-400">{tooltipTitle}</div>
        <div className="mt-1 flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-zinc-400">
            <span className="h-1.5 w-1.5 rounded-full bg-zinc-300" />
            {tooltipMetric}
          </span>
          <span className="font-semibold text-white">{tooltipValue}</span>
        </div>
      </div>
    </div>
  );
}

export function SegmentedBarMeter({ percentage }: { percentage: number }) {
  const total = 34;
  const filled = Math.round((Math.min(100, Math.max(0, percentage)) / 100) * total);

  return (
    <div className="mt-3 flex items-end gap-[3px]" dir="ltr">
      {Array.from({ length: total }).map((_, idx) => (
        <div
          key={idx}
          className={`h-6 flex-1 rounded-[1px] ${idx < filled ? 'bg-zinc-400' : 'bg-zinc-800'}`}
        />
      ))}
    </div>
  );
}
