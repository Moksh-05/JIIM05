import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { AiText, Icon, Menu, TopBar } from '../components/ui';
import { callAI } from '../lib/ai';
import { chatContext } from '../lib/aiData';
import { db, remove, save } from '../lib/db';

const SUGGESTIONS = [
  'How did my training go this week?',
  'Which lifts are stalling, and why?',
  'Plan my next shoulders and biceps session',
  'How do I get more pull-ups?',
];

export default function AIScreen() {
  const msgs = useLiveQuery(async () => (await db.ai.toArray()).filter((a) => !a.deleted && a.scope.startsWith('chat:')).sort((a, b) => a.createdAt - b.createdAt), []);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [menu, setMenu] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [msgs?.length, busy]);
  if (!msgs) return null;

  const send = async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    setText(''); setErr(''); setBusy(true);
    await save('ai', { scope: 'chat:user', text: question, createdAt: Date.now() });
    try {
      const history = [...msgs.map((m) => ({ role: m.scope === 'chat:user' ? 'user' as const : 'model' as const, text: m.text })), { role: 'user' as const, text: question }];
      const answer = await callAI('chat', await chatContext(), undefined, history);
      await save('ai', { scope: 'chat:model', text: answer, createdAt: Date.now() });
    } catch (e: any) {
      setErr(e.message);
    }
    setBusy(false);
  };
  const clear = async () => { for (const m of msgs) await remove('ai', m.id); };

  return (
    <div className="main chat-main">
      <TopBar title="Coach" sub="Ask anything about your training" right={msgs.length ? <button className="icon-btn" onClick={() => setMenu(true)} aria-label="Chat options"><Icon name="more" /></button> : undefined} />

      {msgs.length === 0 && (
        <div className="chat-empty">
          <span className="badge blue" style={{ width: 44, height: 44, borderRadius: 14 }}><Icon name="spark" size={22} /></span>
          <p className="small muted">The coach reads your logged workouts, PRs and body measurements before it answers. Answers are AI-generated and need internet.</p>
          <div className="suggest">
            {SUGGESTIONS.map((s) => <button key={s} className="suggest-btn" onClick={() => send(s)}>{s}</button>)}
          </div>
        </div>
      )}

      <div className="chat">
        {msgs.map((m) => (
          <div key={m.id} className={'msg ' + (m.scope === 'chat:user' ? 'me' : 'ai')}>
            {m.scope === 'chat:user' ? m.text : <AiText text={m.text} />}
          </div>
        ))}
        {busy && <div className="msg ai typing"><span /><span /><span /></div>}
        {err && <div className="msg err">{err}</div>}
        <div ref={endRef} />
      </div>

      <form className="composer" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <textarea ref={inputRef} className="input" rows={1} value={text} placeholder="Message the coach"
          onChange={(e) => { setText(e.target.value); e.target.style.height = 'auto'; e.target.style.height = Math.min(e.target.scrollHeight, 140) + 'px'; }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && window.innerWidth >= 900) { e.preventDefault(); send(text); } }} />
        <button className="send" type="submit" disabled={!text.trim() || busy} aria-label="Send"><Icon name="send" size={20} /></button>
      </form>

      <Menu open={menu} onClose={() => setMenu(false)} items={[{ label: 'Clear chat', danger: true, onClick: () => confirm('Delete this conversation?') && clear() }]} />
    </div>
  );
}
