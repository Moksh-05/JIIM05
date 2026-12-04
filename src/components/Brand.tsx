/*
  JIIM brand.

  The mark is a loaded barbell seen head-on, drawn the way a bar is actually
  loaded: the heaviest plate sits innermost, a lighter one outside it, and the
  shaft runs past both ends. Built from five rounded bars on one grid so it
  stays legible at 20px and still reads as a logo at 512px.
*/

const PLATES = [
  // x, y, w, h, r  — on a 32 x 24 grid
  [4.2, 6.6, 3.1, 10.8, 1.1], // outer plate, left
  [8.3, 3.4, 4.3, 17.2, 1.6], // inner plate, left
  [19.4, 3.4, 4.3, 17.2, 1.6], // inner plate, right
  [24.7, 6.6, 3.1, 10.8, 1.1], // outer plate, right
] as const;

function Bars({ color }: { color: string }) {
  return (
    <>
      <rect x="0.6" y="10.3" width="30.8" height="3.4" rx="1.7" fill={color} />
      {PLATES.map(([x, y, w, h, r], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} rx={r} fill={color} />
      ))}
    </>
  );
}

export function Mark({ size = 24, color = 'var(--ember)' }: { size?: number; color?: string }) {
  return (
    <svg viewBox="0 0 32 24" width={(size * 32) / 24} height={size} aria-hidden focusable="false">
      <Bars color={color} />
    </svg>
  );
}

export function Logo({ size = 18 }: { size?: number }) {
  return (
    <span className="brandmark" style={{ fontSize: size * 1.3 }}>
      <Mark size={size * 1.18} />
      <span className="word" style={{ marginLeft: size * 0.34 }}>JIIM</span>
    </span>
  );
}
