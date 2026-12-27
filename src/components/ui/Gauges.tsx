export function SpeedometerGauge({
  value,
  max = 100,
  label,
  subLabel,
  size = 'lg',
  colorMode = 'status',
}: {
  value: number;
  max?: number;
  label: string;
  subLabel?: string;
  size?: 'sm' | 'md' | 'lg';
  colorMode?: 'status' | 'navy';
}) {
  const safeVal = Number.isFinite(value) ? Math.max(0, value) : 0;
  const pct = Math.min(1, safeVal / Math.max(1, max));
  const dims =
    size === 'sm'
      ? { w: 108, h: 68, r: 38, stroke: 8, text: 'text-sm' }
      : size === 'md'
      ? { w: 164, h: 98, r: 60, stroke: 11, text: 'text-xl' }
      : { w: 224, h: 132, r: 84, stroke: 14, text: 'text-3xl' };

  const cx = dims.w / 2;
  const cy = dims.h - 14;
  const circumference = Math.PI * dims.r;
  const dashOffset = circumference * (1 - pct);

  const strokeColor =
    colorMode === 'navy'
      ? '#1d4ed8'
      : safeVal >= 92
      ? '#059669'
      : safeVal >= 75
      ? '#d97706'
      : '#e11d48';

  return (
    <div className="flex flex-col items-center">
      <svg
        width={dims.w}
        height={dims.h}
        viewBox={`0 0 ${dims.w} ${dims.h}`}
        className="overflow-visible"
        role="img"
        aria-label={`${label}: ${safeVal.toFixed(1)}%`}
      >
        {/* Background Track */}
        <path
          d={`M ${cx - dims.r} ${cy} A ${dims.r} ${dims.r} 0 0 1 ${cx + dims.r} ${cy}`}
          fill="none"
          stroke="currentColor"
          strokeWidth={dims.stroke}
          strokeLinecap="round"
          className="text-slate-200 dark:text-slate-800"
        />
        {/* Active Progress Arc */}
        <path
          d={`M ${cx - dims.r} ${cy} A ${dims.r} ${dims.r} 0 0 1 ${cx + dims.r} ${cy}`}
          fill="none"
          stroke={strokeColor}
          strokeWidth={dims.stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(0.16, 1, 0.3, 1)' }}
        />
        {/* Center Percentage */}
        <text
          x={cx}
          y={cy - (size === 'sm' ? 6 : 12)}
          textAnchor="middle"
          className={`fill-slate-900 dark:fill-slate-100 font-display font-semibold tabular-nums ${dims.text}`}
        >
          {safeVal.toFixed(1)}%
        </text>
      </svg>
      <div className="mt-1 text-center">
        <div
          className={`${
            size === 'sm' ? 'text-[11px]' : 'text-xs'
          } font-medium text-slate-700 dark:text-slate-300`}
        >
          {label}
        </div>
        {subLabel && (
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {subLabel}
          </div>
        )}
      </div>
    </div>
  );
}

export function MicroSparkline({
  values,
  color = '#1d4ed8',
  height = 28,
}: {
  values: number[];
  color?: string;
  height?: number;
}) {
  if (!values || values.length < 2) {
    return <div style={{ height }} className="w-full" />;
  }
  const width = 112;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = Math.max(1, max - min);

  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * width;
      const y = height - 4 - ((v - min) / span) * (height - 8);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      width="100%"
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

export function CircularProgressRing({
  value,
  size = 54,
  stroke = 5,
  color = '#1d4ed8',
}: {
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
}) {
  const safeVal = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - safeVal / 100);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="shrink-0"
      aria-label={`${safeVal.toFixed(0)}%`}
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="currentColor"
        strokeWidth={stroke}
        className="text-slate-200 dark:text-slate-800"
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={circ}
        strokeDashoffset={offset}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(0.16, 1, 0.3, 1)' }}
      />
      <text
        x="50%"
        y="50%"
        dominantBaseline="central"
        textAnchor="middle"
        className={`fill-slate-900 dark:fill-slate-100 font-mono font-bold tabular-nums ${
          size <= 44 ? 'text-[9px]' : 'text-[11px]'
        }`}
      >
        {Math.round(safeVal)}%
      </text>
    </svg>
  );
}

export function MiniDialGauge({
  value,
  target = 85,
  color = '#1d4ed8',
  compact = false,
}: {
  value: number;
  target?: number;
  color?: string;
  compact?: boolean;
}) {
  const safeVal = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
  const w = compact ? 58 : 88;
  const h = compact ? 37 : 54;
  const cx = w / 2;
  const cy = compact ? 30 : 44;
  const r = compact ? 22 : 34;
  const stroke = compact ? 4.5 : 6;
  const circ = Math.PI * r;
  const offset = circ * (1 - safeVal / 100);

  // Angle maps 0..100 -> -180deg..0deg (left to right)
  const angleRad = Math.PI * (1 - safeVal / 100);
  const nx = cx + (r - (compact ? 4 : 6)) * Math.cos(angleRad);
  const ny = cy - (r - (compact ? 4 : 6)) * Math.sin(angleRad);

  const tAngleRad = Math.PI * (1 - Math.min(100, Math.max(0, target)) / 100);
  const tx1 = cx + (r - (compact ? 3.5 : 5)) * Math.cos(tAngleRad);
  const ty1 = cy - (r - (compact ? 3.5 : 5)) * Math.sin(tAngleRad);
  const tx2 = cx + (r + (compact ? 3.5 : 5)) * Math.cos(tAngleRad);
  const ty2 = cy - (r + (compact ? 3.5 : 5)) * Math.sin(tAngleRad);

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      className="shrink-0 overflow-visible"
      aria-label={`${safeVal.toFixed(1)}%`}
    >
      <path
        d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
        fill="none"
        stroke="currentColor"
        strokeWidth={stroke}
        strokeLinecap="round"
        className="text-slate-200 dark:text-slate-800"
      />
      <path
        d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
        fill="none"
        stroke={color}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={circ}
        strokeDashoffset={offset}
        style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(0.16, 1, 0.3, 1)' }}
      />
      {/* Target Tick */}
      <line
        x1={tx1}
        y1={ty1}
        x2={tx2}
        y2={ty2}
        stroke="#059669"
        strokeWidth={compact ? 1.5 : 2}
        strokeLinecap="round"
      />
      {/* Needle */}
      <line
        x1={cx}
        y1={cy}
        x2={nx}
        y2={ny}
        stroke={color}
        strokeWidth={compact ? 1.5 : 2}
        strokeLinecap="round"
      />
      <circle cx={cx} cy={cy} r={compact ? 2.2 : 3} fill={color} />
      <text x={compact ? 2 : 5} y={compact ? 36 : 52} className={`fill-slate-400 font-mono ${compact ? 'text-[5.5px]' : 'text-[7px]'}`}>0%</text>
      <text x={cx} y={compact ? 4.5 : 6} textAnchor="middle" className={`fill-slate-400 font-mono ${compact ? 'text-[5.5px]' : 'text-[7px]'}`}>50%</text>
      <text x={compact ? w - 1 : 87} y={compact ? 36 : 52} textAnchor="end" className={`fill-slate-400 font-mono ${compact ? 'text-[5.5px]' : 'text-[7px]'}`}>100%</text>
    </svg>
  );
}

