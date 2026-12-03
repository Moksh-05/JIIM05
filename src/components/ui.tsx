import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

const P: Record<string, ReactNode> = {
  home: <><path d="M4 13h4v7H4zM10 4h4v16h-4zM16 9h4v11h-4z" /></>,
  train: <><rect x="5.2" y="6" width="3.2" height="12" rx="1" /><rect x="15.6" y="6" width="3.2" height="12" rx="1" /><path d="M2.5 9.5v5M21.5 9.5v5M8.4 12h7.2" /></>,
  history: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  cali: <><path d="M4 4h16M8 4v4a4 4 0 0 0 8 0V4M12 12v8M9 20h6" /></>,
  calendar: <><rect x="4" y="5.5" width="16" height="14.5" rx="2.5" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /></>,
  send: <><path d="M5 12h13M13 6l6 6-6 6" /></>,
  chat: <><path d="M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H10l-4.5 3.5V16.5h0a2 2 0 0 1-1-1.7z" /></>,
  user: <><circle cx="12" cy="8.5" r="3.8" /><path d="M4.5 20c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5" /></>,
  body: <><path d="M5 19l3-14h8l3 14M8.6 12h6.8" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  check: <><path d="M5 12.5l4.5 4.5L19 7.5" /></>,
  more: <><circle cx="6" cy="12" r="1.3" fill="currentColor" /><circle cx="12" cy="12" r="1.3" fill="currentColor" /><circle cx="18" cy="12" r="1.3" fill="currentColor" /></>,
  back: <><path d="M15 5l-7 7 7 7" /></>,
  chev: <><path d="M9 5l7 7-7 7" /></>,
  x: <><path d="M6 6l12 12M18 6L6 18" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></>,
  trash: <><path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13" /></>,
  up: <><path d="M12 19V5M6 11l6-6 6 6" /></>,
  down: <><path d="M12 5v14M6 13l6 6 6-6" /></>,
  camera: <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>,
  spark: <><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6" /></>,
  timer: <><circle cx="12" cy="13" r="7.5" /><path d="M12 9v4l2.5 1.5M9.5 2.5h5" /></>,
  list: <><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" /></>,
  edit: <><path d="M4 20h4l11-11-4-4L4 16z" /></>,
  link: <><path d="M9 15l6-6M10 6.5l1.5-1.5a4 4 0 0 1 5.7 5.7L15.5 12M8.5 12l-1.7 1.7a4 4 0 0 0 5.7 5.7l1.5-1.5" /></>,
};

export function Icon({ name, size }: { name: string; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {P[name]}
    </svg>
  );
}

export function TopBar({ title, sub, back, right }: { title: string; sub?: ReactNode; back?: boolean; right?: ReactNode }) {
  const nav = useNavigate();
  return (
    <div className="topbar">
      {back && <button className="icon-btn" style={{ marginLeft: -10 }} onClick={() => nav(-1)} aria-label="Back"><Icon name="back" /></button>}
      <div className="grow">
        <h1 className="ellipsis" style={back ? { fontSize: 20 } : undefined}>{title}</h1>
        {sub && <div className="sub">{sub}</div>}
      </div>
      {right}
    </div>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="sheet" role="dialog">
        <div className="grab" />
        {title && <div className="sheet-title">{title}</div>}
        <div className="body">{children}</div>
      </div>
    </>
  );
}

export function Menu({ open, onClose, items }: { open: boolean; onClose: () => void; items: { label: string; onClick: () => void; danger?: boolean; hint?: string }[] }) {
  return (
    <Sheet open={open} onClose={onClose}>
      {items.map((it) => (
        <button key={it.label} className={'menu-item' + (it.danger ? ' danger' : '')} onClick={() => { onClose(); it.onClick(); }}>
          <span className="grow">{it.label}</span>
          {it.hint && <span className="small faint">{it.hint}</span>}
        </button>
      ))}
    </Sheet>
  );
}

export const Toggle = ({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) => (
  <button className={'toggle' + (on ? ' on' : '')} onClick={() => onChange(!on)} role="switch" aria-checked={on} />
);

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { v: T; l: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o.v} className={o.v === value ? 'on' : ''} onClick={() => onChange(o.v)}>{o.l}</button>
      ))}
    </div>
  );
}

let toastFn: ((m: string) => void) | null = null;
export const toast = (m: string) => toastFn?.(m);
export function ToastHost() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    toastFn = (m) => { setMsg(m); clearTimeout(t); t = setTimeout(() => setMsg(null), 2600); };
    return () => { toastFn = null; };
  }, []);
  return msg ? <div className="toast">{msg}</div> : null;
}

export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="empty"><div className="t">{title}</div>{children}</div>
);

/** Render the AI's light markdown (**bold** headings, bullet dashes) safely without HTML injection. */
export function AiText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <div className="ai-text">
      {parts.map((p, i) => (p.startsWith('**') && p.endsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : <span key={i}>{p.replace(/^\n+/, '')}</span>))}
    </div>
  );
}

export function useWide() {
  const [w, setW] = useState(() => window.innerWidth >= 900);
  useEffect(() => {
    const h = () => setW(window.innerWidth >= 900);
    window.addEventListener('resize', h);
    return () => window.removeEventListener('resize', h);
  }, []);
  return w;
}
