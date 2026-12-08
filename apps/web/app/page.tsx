'use client';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';

type Line = { id: string; displayName: string; areaCode: string };
type Sms = { id: string; sender: string; body: string; receivedAt: string };
async function request<T>(path: string, init?: RequestInit, token?: string): Promise<T> {
  const res = await fetch('/backend/' + path, { ...init, cache: 'no-store', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) } });
  if (!res.ok) throw new Error('Não foi possível completar a operação. Verifique se a API está ativa.');
  return res.json() as Promise<T>;
}
type Session = { token: string; expiresAt: string };
type Account = { email: string; organizationName: string; platformRole: 'ADMIN' | 'CUSTOMER' };
export default function Home() {
  const [adminView, setAdminView] = useState(false);
  const [token, setToken] = useState('');
  const [account, setAccount] = useState<Account | null>(null);
  const [register, setRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const session = await request<Session>('auth/' + (register ? 'register' : 'login'), { method: 'POST', body: JSON.stringify({ email, password, organizationName }) });
      const profile = await request<Account>('auth/me', undefined, session.token);
      setToken(session.token); setAccount(profile); setPassword('');
    } catch { setError('Não foi possível acessar a conta. Confira os dados e a conexão com a API.'); }
    finally { setBusy(false); }
  }
  async function logout() {
    setBusy(true);
    try { await request('auth/logout', { method: 'POST' }, token); }
    catch { setError('Sessão local encerrada; a revogação remota não foi confirmada.'); }
    finally { setToken(''); setAccount(null); setAdminView(false); setPassword(''); setBusy(false); }
  }
  if (token && account) return adminView && account.platformRole === 'ADMIN' ? <AdminPanel token={token} back={()=>setAdminView(false)} logout={logout} /> : <Dashboard token={token} account={account} logout={logout} openAdmin={()=>setAdminView(true)} />;
  return <main><header><strong className="brand">recall<span>.</span></strong><span className="tag">Ambiente local de teste</span></header>
    <section className="hero"><h1>{register ? 'Crie uma conta de teste' : 'Acesse sua conta'}</h1><p>Use somente informações fictícias neste ambiente de desenvolvimento.</p></section>
    <article style={{maxWidth:480}}><form onSubmit={submit}>
      {register && <><label htmlFor="organization">Organização</label><input id="organization" value={organizationName} onChange={e=>setOrganizationName(e.target.value)} minLength={2} maxLength={100} required /></>}
      <label htmlFor="email">E-mail</label><input id="email" type="email" value={email} onChange={e=>setEmail(e.target.value)} maxLength={254} autoComplete="username" required />
      <label htmlFor="password">Senha (mínimo de 12 caracteres)</label><input id="password" type="password" value={password} onChange={e=>setPassword(e.target.value)} minLength={12} maxLength={128} autoComplete={register?'new-password':'current-password'} required />
      {error && <p role="alert" className="error">{error}</p>}
      <p><button type="submit" disabled={busy}>{register ? 'Criar conta' : 'Entrar'}</button></p>
      <button type="button" disabled={busy} onClick={()=>{setRegister(v=>!v);setError('');}}>{register ? 'Já tenho conta' : 'Criar conta de teste'}</button>
    </form></article></main>;
}
function Dashboard({ token, account, logout, openAdmin }: { token:string; account:Account; logout:()=>Promise<void>; openAdmin:()=>void }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [codes, setCodes] = useState<string[]>([]);
  const [ddd, setDdd] = useState('81');
  const [selected, setSelected] = useState('');
  const [messages, setMessages] = useState<Sms[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    Promise.all([request<Line[]>('lines', undefined, token), request<string[]>('area-codes', undefined, token)])
      .then(([list, available]) => { setLines(list); setCodes(available); setSelected(list[0]?.id || ''); })
      .catch(e => setError(e.message));
  }, [token]);
  useEffect(() => {
    let active = true;
    setMessages([]);
    if (selected) request<Sms[]>('lines/' + selected + '/messages', undefined, token)
      .then(list => { if (active) setMessages(list); })
      .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [selected, token]);
  async function provision() {
    setBusy(true); setError('');
    try {
      const line = await request<Line>('lines', { method: 'POST', body: JSON.stringify({ areaCode: ddd }) }, token);
      setLines(old => [line, ...old]); setSelected(line.id);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  async function simulate() {
    setBusy(true); setError('');
    try {
      await request<Sms>('lines/' + selected + '/demo-sms', { method: 'POST' }, token);
      setMessages(await request<Sms[]>('lines/' + selected + '/messages', undefined, token));
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  const line = lines.find(item => item.id === selected);
  return <main>
    <header><strong className="brand">recall<span>.</span></strong><span className="tag">{account.organizationName} · Demo</span>{account.platformRole === "ADMIN" && <button type="button" onClick={openAdmin}>Administração</button>}<button type="button" onClick={logout}>Sair</button></header>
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

type Overview = { organizations: number; users: number; lines: number; messages: number; activeSessions: number };
type OrgRow = { id: string; name: string; createdAt: string; _count: { users: number; lines: number } };
type UserRow = { id: string; email: string; platformRole: string; organization: { name: string } };
type LineRow = { id: string; displayName: string; areaCode: string; provider: string; organization: { name: string }; _count: { messages: number } };
type AdminTab = 'organizations' | 'users' | 'lines';
function AdminPanel({ token, back, logout }: { token:string; back:()=>void; logout:()=>Promise<void> }) {
  const [overview,setOverview] = useState<Overview|null>(null);
  const [tab,setTab] = useState<AdminTab>('organizations');
  const [page,setPage] = useState(1);
  const [rows,setRows] = useState<(OrgRow|UserRow|LineRow)[]>([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [refresh,setRefresh] = useState(0);
  useEffect(()=>{
    let active=true; setLoading(true); setError(''); setRows([]);
    Promise.all([request<Overview>('admin/overview',undefined,token),request<(OrgRow|UserRow|LineRow)[]>('admin/'+tab+'?page='+page,undefined,token)])
      .then(([stats,list])=>{if(active){setOverview(stats);setRows(list);}})
      .catch(()=>{if(active){setOverview(null);setError('Acesso administrativo indisponível. Confira sua permissão e sessão.');}})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[token,tab,page,refresh]);
  const cards = overview ? [['Empresas',overview.organizations],['Usuários',overview.users],['Linhas demo',overview.lines],['SMS simulados',overview.messages],['Sessões válidas',overview.activeSessions]] : [];
  return <main><header><strong className="brand">recall<span>.</span></strong><span className="tag">Administração · Ambiente local</span><button onClick={back}>Painel do cliente</button><button onClick={logout}>Sair</button></header>
    <section className="hero"><p className="eyebrow">OPERAÇÕES</p><h1>Painel administrativo</h1><p>Visão de contas e recursos da plataforma. Não inclui faturamento ou tráfego real.</p><button disabled={loading} onClick={()=>setRefresh(v=>v+1)}>Atualizar</button></section>
    {error && <p role="alert" className="error">{error}</p>}
    <section className="admin-stats">{cards.map(([label,value])=><article key={label}><p className="muted">{label}</p><strong className="metric">{value}</strong></article>)}</section>
    <article><nav className="admin-tabs" aria-label="Seções administrativas">{([['organizations','Empresas'],['users','Usuários'],['lines','Linhas']] as const).map(([key,label])=><button key={key} aria-pressed={tab===key} onClick={()=>{setTab(key);setPage(1);}}>{label}</button>)}</nav>
      {loading ? <p>Carregando...</p> : !error && <div className="table-scroll"><table><thead><tr>{(tab==='organizations'?['Empresa','Usuários','Linhas']:tab==='users'?['E-mail','Empresa','Perfil']:['Linha','Empresa','DDD','SMS']).map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.map(row=>{const cells = 'displayName' in row ? [row.displayName,row.organization.name,row.areaCode,row._count.messages] : 'email' in row ? [row.email,row.organization.name,row.platformRole] : [row.name,row._count.users,row._count.lines];return <tr key={row.id}>{cells.map((value,i)=><td key={i}>{value}</td>)}</tr>;})}</tbody></table>{!rows.length&&<p className="muted">Nenhum registro nesta página.</p>}</div>}
      <div className="controls"><button disabled={loading||page===1} onClick={()=>setPage(p=>p-1)}>Anterior</button><span>Página {page}</span><button disabled={loading||rows.length<25||page>=1000} onClick={()=>setPage(p=>p+1)}>Próxima</button></div>
    </article><footer>Recall · Administração somente leitura · Dados de teste</footer></main>;
}
