'use client';
import { useEffect, useState } from 'react';

type Line = { id: string; displayName: string; areaCode: string };
type Sms = { id: string; sender: string; body: string; receivedAt: string };
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch('/backend/' + path, { ...init, cache: 'no-store', headers: { 'Content-Type': 'application/json' } });
  if (!res.ok) throw new Error('Não foi possível completar a operação. Verifique se a API está ativa.');
  return res.json() as Promise<T>;
}
export default function Home() {
  const [lines, setLines] = useState<Line[]>([]);
  const [codes, setCodes] = useState<string[]>([]);
  const [ddd, setDdd] = useState('81');
  const [selected, setSelected] = useState('');
  const [messages, setMessages] = useState<Sms[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    Promise.all([request<Line[]>('lines'), request<string[]>('area-codes')])
      .then(([list, available]) => { setLines(list); setCodes(available); setSelected(list[0]?.id || ''); })
      .catch(e => setError(e.message));
  }, []);
  useEffect(() => {
    let active = true;
    setMessages([]);
    if (selected) request<Sms[]>('lines/' + selected + '/messages')
      .then(list => { if (active) setMessages(list); })
      .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [selected]);
  async function provision() {
    setBusy(true); setError('');
    try {
      const line = await request<Line>('lines', { method: 'POST', body: JSON.stringify({ areaCode: ddd }) });
      setLines(old => [line, ...old]); setSelected(line.id);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  async function simulate() {
    setBusy(true); setError('');
    try {
      await request<Sms>('lines/' + selected + '/demo-sms', { method: 'POST' });
      setMessages(await request<Sms[]>('lines/' + selected + '/messages'));
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  const line = lines.find(item => item.id === selected);
  return <main>
    <header><strong className="brand">recall<span>.</span></strong><span className="tag">Ambiente de demonstração</span></header>
    <section className="hero"><p className="eyebrow">TELEFONIA DIGITAL</p><h1>Seus números, em um só lugar.</h1><p>Gerencie linhas virtuais e consulte mensagens. Este ambiente utiliza somente dados fictícios.</p></section>
    {error && <p role="alert" className="error">{error}</p>}
    <section className="columns">
      <article><h2>Minhas linhas</h2><p className="muted">{lines.length} linhas de demonstração</p>
        <label htmlFor="ddd">Escolha o DDD</label><div className="controls"><select id="ddd" value={ddd} onChange={e => setDdd(e.target.value)}>{codes.map(code => <option key={code}>{code}</option>)}</select><button disabled={busy || !codes.length} onClick={provision}>Criar linha demo</button></div>
        <div className="list">{lines.map(item => <button disabled={busy} className={'line ' + (selected === item.id ? 'selected' : '')} key={item.id} onClick={() => setSelected(item.id)}><strong>DDD {item.areaCode}</strong><small>{item.displayName.slice(0, 18)}…</small></button>)}</div>
      </article>
      <article><h2>Caixa de entrada</h2>{line ? <><p className="muted">{line.displayName}</p><button disabled={busy} onClick={simulate}>Simular recebimento de SMS</button><div className="list">{messages.length ? messages.map(sms => <div className="message" key={sms.id}><strong>{sms.sender}</strong><small>{new Date(sms.receivedAt).toLocaleString('pt-BR')}</small><p>{sms.body}</p></div>) : <p className="muted">Nenhuma mensagem recebida.</p>}</div></> : <p className="muted">Crie uma linha de demonstração para começar.</p>}</article>
    </section>
    <footer>Recall · MVP local · Sem telefonia real</footer>
  </main>;
}
