'use strict';
const $=id=>document.getElementById(id);
let key='',token='',account=null,register=false,busy=false,lines=[],selected='',adminTab='organizations',adminPage=1;
const status=s=>{$('status').textContent=s;};
const node=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;};
async function api(path,method='GET',body){
 const headers={'X-Preview-Key':key};if(token)headers.Authorization='Bearer '+token;if(body!==undefined)headers['Content-Type']='application/json';
 const res=await fetch('/api/'+path,{method,headers,cache:'no-store',credentials:'omit',...(body===undefined?{}:{body:JSON.stringify(body)})});
 if(!res.ok){const err=new Error(res.status===401?'Credenciais ou sessão inválida.':res.status===403?'Acesso negado. Confira a chave e as permissões.':res.status===409?'Operação em conflito. Atualize os dados e tente novamente.':'Operação indisponível (HTTP '+res.status+').');err.code=res.status;if(path.startsWith('billing/')){try{const data=await res.json();if(typeof data.message==='string'&&data.message.length<=250&&res.status>=400&&res.status<600)err.message=data.message;}catch{}}throw err;}
 return res.json();
}
function lock(value){busy=value;document.querySelectorAll('button').forEach(b=>b.disabled=value);if(!value){$('simulate').disabled=!selected;$('create').disabled=!$('ddd').options.length;$('prev').disabled=adminPage===1;$('next').disabled=$('admin-rows').children.length<25||adminPage>=1000;$('billing-cancel').disabled=!billingActive;document.querySelectorAll('[data-subscribe]').forEach(b=>b.disabled=billingActive);}}
async function run(fn){if(busy)return;lock(true);status('');try{await fn();}catch(e){status(e.message||'Falha de conexão.');}finally{lock(false);}}
function clear(){key='';token='';account=null;lines=[];selected='';$('key').value='';$('password').value='';$('email').value='';$('org').value='';$('dashboard').hidden=true;$('admin').hidden=true;$('billing').hidden=true;$('asaas-diagnostic-result').textContent='';$('admin-open').hidden=true;$('auth').hidden=false;for(const id of ['lines','messages','metrics','admin-head','admin-rows','billing-summary','billing-plans','billing-invoices','admin-billing'])$(id).replaceChildren();}
$('switch').addEventListener('click',()=>{register=!register;$('org-wrap').hidden=!register;$('org').required=register;$('password').autocomplete=register?'new-password':'current-password';$('auth-title').textContent=register?'Criar conta de teste':'Entrar no Recall';$('submit').textContent=register?'Cadastrar':'Entrar';$('switch').textContent=register?'Já tenho conta':'Criar conta de teste';});
$('auth-form').addEventListener('submit',event=>{event.preventDefault();run(async()=>{
 key=$('key').value;const body={email:$('email').value,password:$('password').value,organizationName:$('org').value};
 try{const session=await api('auth/'+(register?'register':'login'),'POST',body);token=session.token;account=await api('auth/me');
 const [codes,initial]=await Promise.all([api('area-codes'),api('lines')]);lines=initial;$('ddd').replaceChildren(...codes.map(c=>node('option',c)));if(codes.includes('81'))$('ddd').value='81';
 $('account').textContent=account.organizationName;$('admin-open').hidden=account.platformRole!=='ADMIN';$('auth').hidden=true;$('dashboard').hidden=false;selected=lines[0]?.id||'';renderLines();await renderMessages();
 }catch(e){clear();throw e;}finally{$('key').value='';$('password').value='';}
 });});
function renderLines(){ $('count').textContent=lines.length+' linha(s) de demonstração';$('lines').replaceChildren(...lines.map(l=>{const b=node('button',l.displayName,'line');b.type='button';b.setAttribute('aria-pressed',String(l.id===selected));b.addEventListener('click',()=>run(async()=>{selected=l.id;renderLines();await renderMessages();}));return b;}));}
async function renderMessages(){const line=lines.find(l=>l.id===selected);$('selected').textContent=line?line.displayName:'Crie uma linha para começar.';$('messages').replaceChildren();if(!line)return;const list=await api('lines/'+encodeURIComponent(line.id)+'/messages');if(!list.length)$('messages').append(node('p','Nenhuma mensagem recebida.','muted'));for(const m of list){const el=node('div','','message');el.append(node('strong',m.sender),node('small',new Date(m.receivedAt).toLocaleString('pt-BR')),node('p',m.body));$('messages').append(el);}}
$('create').addEventListener('click',()=>run(async()=>{const l=await api('lines','POST',{areaCode:$('ddd').value});lines.unshift(l);selected=l.id;renderLines();await renderMessages();}));
$('simulate').addEventListener('click',()=>run(async()=>{await api('lines/'+encodeURIComponent(selected)+'/demo-sms','POST');await renderMessages();}));
$('logout').addEventListener('click',()=>run(async()=>{try{await api('auth/logout','POST');}finally{clear();}}));
async function adminLoad(){const [stats,list,billing]=await Promise.all([api('admin/overview'),api('admin/'+adminTab+'?page='+adminPage),api('billing/admin/summary')]);$('admin-billing').replaceChildren(metric('Assinaturas demo',billing.activeSubscriptions),metric('Cobranças abertas demo',brl(billing.totals.find(t=>t.status==='PENDING')?._sum.amountCents||0)),metric('Pagamentos demo',brl(billing.totals.find(t=>t.status==='PAID_DEMO')?._sum.amountCents||0)));$('metrics').replaceChildren(...[['Empresas',stats.organizations],['Usuários',stats.users],['Linhas',stats.lines],['SMS',stats.messages],['Sessões',stats.activeSessions]].map(([label,v])=>{const d=node('div',label,'metric');d.append(node('strong',String(v)));return d;}));const headers=adminTab==='organizations'?['Empresa','Usuários','Linhas']:adminTab==='users'?['E-mail','Empresa','Perfil']:['Linha','Empresa','DDD','SMS'];$('admin-head').replaceChildren(...headers.map(v=>node('th',v)));$('admin-rows').replaceChildren(...list.map(r=>{const cells=adminTab==='organizations'?[r.name,r._count.users,r._count.lines]:adminTab==='users'?[r.email,r.organization.name,r.platformRole]:[r.displayName,r.organization.name,r.areaCode,r._count.messages];const tr=node('tr','');tr.append(...cells.map(v=>node('td',String(v))));return tr;}));$('page').textContent='Página '+adminPage;$('admin').hidden=false;}
$('admin-open').addEventListener('click',()=>run(async()=>{if(!$('admin').hidden){$('admin').hidden=true;return;}await adminLoad();}));document.querySelectorAll('[data-section]').forEach(b=>b.addEventListener('click',()=>run(async()=>{adminTab=b.dataset.section;adminPage=1;await adminLoad();})));$('prev').addEventListener('click',()=>run(async()=>{if(adminPage>1){adminPage--;await adminLoad();}}));$('next').addEventListener('click',()=>run(async()=>{if($('admin-rows').children.length===25&&adminPage<1000){adminPage++;await adminLoad();}}));

const brl=cents=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
function metric(label,value){const el=node('div',label,'metric');el.append(node('strong',String(value)));return el;}
let billingActive=false;
async function billingLoad(){
 const [plans,overview]=await Promise.all([api('billing/plans'),api('billing/overview')]);
 billingActive=overview.subscription?.status==='ACTIVE';
 $('billing-summary').replaceChildren(metric('Assinatura',billingActive?overview.subscription.plan.name:'Sem assinatura ativa'),metric('Em aberto (demo)',brl(overview.pendingCents)),metric('Pago (demo)',brl(overview.paidDemoCents)));
 $('billing-plans').replaceChildren(...plans.map(p=>{const el=node('div',p.name,'metric');el.append(node('strong',brl(p.monthlyCents)+'/mês'),node('p',p.description));const b=node('button','Assinar (demo)');b.type='button';b.disabled=billingActive;b.dataset.subscribe='1';b.addEventListener('click',()=>run(async()=>{await api('billing/subscribe','POST',{planId:p.id});await billingLoad();}));el.append(b);return el;}));
 $('billing-invoices').replaceChildren(...overview.invoices.map(i=>{const el=node('div','','message');el.append(node('strong',i.planName+' · '+brl(i.amountCents)),node('small','Vencimento: '+new Date(i.dueAt).toLocaleDateString('pt-BR')),node('p',({PENDING:'Pendente',PAID_DEMO:'Pago (simulado)',CANCELED:'Cancelado'})[i.status]||i.status));if(i.status==='PENDING'&&!i.asaasAttempted){const b=node('button','Simular pagamento');b.type='button';b.addEventListener('click',()=>run(async()=>{await api('billing/invoices/'+encodeURIComponent(i.id)+'/demo-pay','POST');await billingLoad();}));el.append(b);}
 if(i.asaasAttempted){
  el.append(node('p','Asaas Sandbox: '+(i.asaasStatus||'Em conciliação')),node('small','Referência: recall-'+i.id));if(!i.asaasPaymentId)el.append(node('p','Sem ID remoto confirmado. Consulte o status; não crie uma cobrança duplicada.','muted'));
  if(i.asaasInvoiceUrl){const a=node('a','Abrir fatura Sandbox');a.href=i.asaasInvoiceUrl;a.target='_blank';a.rel='noopener noreferrer';el.append(a);}
  const sync=node('button','Consultar status no Asaas');sync.type='button';sync.addEventListener('click',()=>run(async()=>{await api('billing/invoices/'+encodeURIComponent(i.id)+'/asaas-sync','POST');await billingLoad();}));el.append(sync);
 }else if(i.status==='PENDING'&&overview.asaasEnabled){
  const methods=node('select','');methods.setAttribute('aria-label','Forma de pagamento Sandbox');for(const [v,label] of [['PIX','Pix'],['BOLETO','Boleto'],['UNDEFINED','Escolher na fatura']]){const o=node('option',label);o.value=v;methods.append(o);}
  const create=node('button','Gerar cobrança Asaas Sandbox');create.type='button';create.addEventListener('click',()=>run(async()=>{try{await api('billing/invoices/'+encodeURIComponent(i.id)+'/asaas','POST',{method:methods.value});}finally{await billingLoad();}}));const controls=node('div','','controls');controls.append(methods,create);el.append(controls);
 }return el;}));
 $('asaas-status').textContent=overview.asaasEnabled?'Asaas Sandbox configurado · somente testes':'Asaas Sandbox aguardando configuração no servidor.';
 if(!overview.invoices.length)$('billing-invoices').append(node('p','Sem cobranças.','muted'));
 $('billing').hidden=false;
}
$('billing-open').addEventListener('click',()=>run(async()=>{if(!$('billing').hidden){$('billing').hidden=true;return;}await billingLoad();}));
$('billing-cancel').addEventListener('click',()=>run(async()=>{if(!window.confirm('Cancelar a assinatura e cobranças pendentes de demonstração?'))return;await api('billing/cancel','POST');await billingLoad();}));

$('asaas-diagnose').addEventListener('click',()=>run(async()=>{const result=await api('billing/asaas/diagnostics');$('asaas-diagnostic-result').textContent=result.notificationsDisabled?'Conexão OK: chave e cliente validados; notificações desativadas.':'Conexão OK: cliente encontrado. Desative as notificações antes de gerar cobranças.';}));
