/** JIIM brand: dumbbell mark, wordmark, and the "loaded bar" weekly progress graphic. */

export const PLATE: Record<string, string> = {
  Chest: 'var(--red)',
  Back: 'var(--blue)',
  Legs: 'var(--yellow)',
  Shoulders: 'var(--green)',
  Arms: '#e8e6df',
  Core: '#59606d',
  Other: '#59606d',
};

export function Mark({ size = 30 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 24" width={size * 2} height={size} aria-hidden>
      <rect x="11" y="10.5" width="26" height="3" rx="1.5" fill="currentColor" opacity="0.55" />
      <rect x="1" y="9" width="3" height="6" rx="1" fill="currentColor" />
      <rect x="5" y="5" width="4" height="14" rx="1.5" fill="currentColor" />
      <rect x="10" y="1.5" width="5" height="21" rx="2" fill="var(--red)" />
      <rect x="33" y="1.5" width="5" height="21" rx="2" fill="var(--red)" />
      <rect x="39" y="5" width="4" height="14" rx="1.5" fill="currentColor" />
      <rect x="44" y="9" width="3" height="6" rx="1" fill="currentColor" />
    </svg>
  );
}

export function Logo({ size = 18 }: { size?: number }) {
  return (
    <span className="brandmark">
      <Mark size={size} />
      <span className="word" style={{ fontSize: size * 1.25 }}>JIIM</span>
    </span>
  );
}

/** A barbell with one plate per exercise that beat last session this week, coloured by muscle group. */
export function LoadedBar({ plates }: { plates: { group: string; name: string }[] }) {
  const W = 340, H = 120, cy = 60;
  const maxPerSide = 8;
  const shown = plates.slice(0, maxPerSide);
  const extra = plates.length - shown.length;
  const t = 9, gap = 1.5, ph = 96;
  const innerL = 92, innerR = W - 92; // collars
  return (
    <svg className="loaded-svg" viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={plates.length ? `${plates.length} plates loaded: ${plates.map((p) => p.name).join(', ')}` : 'Empty bar'}>
      <defs>
        <pattern id="knurl" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="4" height="4" fill="#3a404b" />
          <line x1="0" y1="0" x2="0" y2="4" stroke="#272b33" strokeWidth="1.6" />
        </pattern>
      </defs>
      {/* shaft with knurled grip */}
      <rect x={innerL} y={cy - 4} width={innerR - innerL} height="8" rx="2" fill="#4a505c" />
      <rect x={innerL + 24} y={cy - 4} width={innerR - innerL - 48} height="8" fill="url(#knurl)" />
      {/* sleeves */}
      <rect x="4" y={cy - 6} width={innerL - 8} height="12" rx="3" fill="#6b7280" />
      <rect x={innerR + 4} y={cy - 6} width={innerL - 8} height="12" rx="3" fill="#6b7280" />
      {/* collars */}
      <rect x={innerL - 6} y={cy - 12} width="6" height="24" rx="2" fill="#8e95a3" />
      <rect x={innerR} y={cy - 12} width="6" height="24" rx="2" fill="#8e95a3" />
      {shown.map((p, i) => {
        const off = 6 + i * (t + gap);
        return (
          <g key={i}>
            <rect x={innerL - off - t} y={cy - ph / 2} width={t} height={ph} rx="2.5" fill={PLATE[p.group] ?? PLATE.Other} />
            <rect x={innerR + off} y={cy - ph / 2} width={t} height={ph} rx="2.5" fill={PLATE[p.group] ?? PLATE.Other} />
          </g>
        );
      })}
      {extra > 0 && <text x={W / 2} y={cy - 16} textAnchor="middle" fill="var(--muted)" fontSize="12" fontWeight="600">+{extra} more</text>}
    </svg>
  );
}
