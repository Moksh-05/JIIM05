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
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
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

export function ConfirmSheet({ open, onClose, title, message, confirmLabel = 'Confirm', danger = false, onConfirm }: {
  open: boolean; onClose: () => void; title: string; message?: string; confirmLabel?: string; danger?: boolean; onConfirm: () => void | Promise<void>;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {message && <p className="small muted" style={{ marginTop: 0, marginBottom: 18 }}>{message}</p>}
      <div className="row">
        <button className="btn grow" onClick={onClose}>Cancel</button>
        <button
          className={'btn grow ' + (danger ? 'danger' : 'primary')}
          style={danger ? { background: 'var(--down-soft)' } : undefined}
          onClick={async () => { onClose(); await onConfirm(); }}
        >{confirmLabel}</button>
      </div>
    </Sheet>
  );
}

export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export const Toggle = ({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) => (
  <button className={'toggle' + (on ? ' on' : '')} onClick={() => onChange(!on)} role="switch" aria-checked={on} aria-label={label} />
);

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { v: T; l: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o.v} className={o.v === value ? 'on' : ''} onClick={() => onChange(o.v)} aria-pressed={o.v === value}>{o.l}</button>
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
  const [w, setW] = useState(() => window.innerWidth >= 840);
  useEffect(() => {
    const h = () => setW(window.innerWidth >= 840);
    window.addEventListener('resize', h);
    return () => window.removeEventListener('resize', h);
  }, []);
  return w;
}

/** Placeholder shown while a screen's data loads, so the screen does not flash empty. */
export function ScreenSkeleton() {
  return (
    <div className="main" aria-busy="true" aria-label="Loading">
      <div className="topbar"><div className="sk sk-title" /></div>
      <div className="sk sk-card" style={{ height: 168 }} />
      <div className="sk sk-card" style={{ height: 112 }} />
      <div className="sk sk-card" style={{ height: 112 }} />
    </div>
  );
}
