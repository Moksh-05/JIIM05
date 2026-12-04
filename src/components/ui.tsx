import { useEffect, useState, type ReactNode } from 'react';
import { Icon } from './icons';
import { useNavigate } from 'react-router-dom';

export { Icon } from './icons';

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
