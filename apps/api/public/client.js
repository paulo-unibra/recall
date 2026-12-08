'use strict';

const $ = id => document.getElementById(id);
const requiresPreviewKey = document.body.dataset.previewKeyRequired === 'true';
const keyInput = $('key');
const passwordInput = $('password');
const nameInput = $('org');
const sectionButtons = [...document.querySelectorAll('[data-view]')];
const adminButtons = [...document.querySelectorAll('[data-section]')];
const contactPro = 'https://wa.me/5581996298356';
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const dateOnly = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'UTC' });
const money = cents => brl.format(cents / 100);

let key = '';
let token = '';
let account = null;
let registering = false;
let busy = false;
let lines = [];
let selected = '';
let billingActive = false;
let currentPlanId = '';
let access = null;
let adminTab = 'organizations';
let adminPage = 1;
let adminHasNext = false;
let salesPage = 1;
let salesStatus = '';
let salesHasNext = false;

$('key-wrap').hidden = !requiresPreviewKey;
keyInput.disabled = !requiresPreviewKey;
keyInput.required = requiresPreviewKey;

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function button(text, className, action) {
  const element = node('button', text, 'button ' + className);
  element.type = 'button';
  element.dataset.action = '';
  element.addEventListener('click', action);
  return element;
}

function icon(name) {
  const element = node('span', '', 'icon icon-' + name);
  element.setAttribute('aria-hidden', 'true');
  return element;
}

function empty(title, description, mark) {
  const element = node('div', '', 'empty');
  if (mark) element.append(icon(mark));
  element.append(node('strong', title), node('p', description));
  return element;
}

function notice(message, kind) {
  const element = account ? $('status') : $('auth-status');
  element.dataset.kind = kind;
  element.hidden = !message;
  element.textContent = message;
}

async function api(path, method = 'GET', body) {
  const headers = {};
  if (requiresPreviewKey) headers['X-Preview-Key'] = key;
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch('/api/' + path, {
    method, headers, cache: 'no-store', credentials: 'omit',
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (response.ok) return response.json();

  const detail = await response.json().catch(() => null);
  let message = 'Não foi possível concluir a operação. Tente novamente.';
  if (response.status === 401) message = account ? 'A sessão expirou. Entre novamente.' : 'Confira o e-mail e a senha e tente novamente.';
  else if (response.status === 403) message = requiresPreviewKey && !account ? 'Confira a chave de acesso da prévia.' : 'Você não tem acesso a esta opção.';
  else if (typeof detail?.message === 'string' && detail.message.length <= 250) message = detail.message;
  throw new Error(message);
}

function syncActions() {
  $('auth-form').setAttribute('aria-busy', String(busy && !account));
  $('submit').disabled = busy;
  $('submit').textContent = busy && !account ? (registering ? 'Criando conta…' : 'Entrando…') : (registering ? 'Criar conta' : 'Entrar');
  $('switch').disabled = busy;
  $('password-toggle').disabled = busy;
  const full = access && access.maxChips !== null && lines.length >= access.maxChips;
  $('create').disabled = busy || !$('ddd').options.length || !access?.allowed || access.status === 'CANCELED' || full;
  $('remove-line').disabled = busy || !selected;
  $('password-submit').disabled = busy;
  $('ddd').disabled = busy || !$('ddd').options.length;
  $('simulate').disabled = busy || !selected || !access?.allowed;
  $('billing-cancel').hidden = !billingActive;
  $('billing-cancel').disabled = busy;
  $('asaas-diagnose').disabled = busy;
  $('prev').disabled = busy || adminPage === 1;
  $('next').disabled = busy || !adminHasNext;
  $('sales-prev').disabled = busy || salesPage === 1;
  $('sales-next').disabled = busy || !salesHasNext;
  $('sales-status').disabled = busy;
  $('logout').disabled = busy;
  for (const control of [...sectionButtons, ...adminButtons, ...document.querySelectorAll('[data-action], .line')]) {
    control.disabled = busy || control.hasAttribute('data-current');
  }
}

async function run(action) {
  if (busy) return;
  busy = true;
  notice('', '');
  syncActions();
  try {
    await action();
  } catch (error) {
    notice(error instanceof TypeError ? 'Confira sua conexão e tente novamente.' : error.message, 'error');
  } finally {
    busy = false;
    syncActions();
  }
}

function showPassword(visible) {
  passwordInput.type = visible ? 'text' : 'password';
  $('password-toggle').textContent = visible ? 'Ocultar' : 'Mostrar';
  $('password-toggle').setAttribute('aria-label', visible ? 'Ocultar senha' : 'Mostrar senha');
}

function setAuthMode(register) {
  registering = register;
  $('org-wrap').hidden = !register;
  nameInput.disabled = !register;
  nameInput.required = register;
  passwordInput.autocomplete = register ? 'new-password' : 'current-password';
  $('password-help').hidden = !register;
  $('auth-title').textContent = register ? 'Criar conta no Recall' : 'Entrar no Recall';
  $('auth-description').textContent = register ? 'Crie sua conta de teste para conhecer o painel.' : 'Acesse seu painel de chips e SMS.';
  $('switch-prompt').textContent = register ? 'Já tem conta?' : 'Ainda não tem conta?';
  $('switch').textContent = register ? 'Entrar' : 'Criar conta de teste';
  syncActions();
}

function showView(view, focus = false) {
  for (const control of sectionButtons) {
    const active = control.dataset.view === view;
    $(control.getAttribute('aria-controls')).hidden = !active;
    if (active) control.setAttribute('aria-current', 'page');
    else control.removeAttribute('aria-current');
  }
  if (focus) {
    $(view + '-title').focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }
}

function clearSession() {
  key = '';
  token = '';
  account = null;
  lines = [];
  selected = '';
  billingActive = false;
  currentPlanId = '';
  access = null;
  $('access-banner').hidden = true;
  $('password-form').reset();
  adminTab = 'organizations';
  adminPage = 1;
  adminHasNext = false;
  salesPage = 1;
  salesStatus = '';
  salesHasNext = false;
  $('sales-status').value = '';
  keyInput.value = '';
  passwordInput.value = '';
  nameInput.value = '';
  $('dashboard').hidden = true;
  $('admin-open').hidden = true;
  $('auth').hidden = false;
  $('status').hidden = true;
  $('status').textContent = '';
  $('asaas-diagnostic-result').textContent = '';
  for (const id of ['lines', 'messages', 'billing-summary', 'billing-plans', 'billing-invoices', 'metrics', 'admin-billing', 'admin-head', 'admin-rows', 'admin-plans', 'sales-rows']) {
    $(id).replaceChildren();
  }
  setAuthMode(false);
  showPassword(false);
}

$('password-toggle').addEventListener('click', () => {
  showPassword(passwordInput.type === 'password');
  passwordInput.focus();
});

$('switch').addEventListener('click', () => {
  notice('', '');
  setAuthMode(!registering);
  (registering ? nameInput : $('email')).focus();
});

$('auth-form').addEventListener('submit', event => {
  event.preventDefault();
  void run(async () => {
    if (requiresPreviewKey) key = keyInput.value;
    const credentials = { email: $('email').value, password: passwordInput.value };
    if (registering) credentials.organizationName = nameInput.value;
    try {
      const session = await api(registering ? 'auth/register' : 'auth/login', 'POST', credentials);
      token = session.token;
      const [profile, codes, chips] = await Promise.all([api('auth/me'), api('area-codes'), api('lines')]);
      account = profile;
      lines = chips;
      $('ddd').replaceChildren(...codes.map(code => node('option', code)));
      if (codes.includes('81')) $('ddd').value = '81';
      $('account').textContent = profile.organizationName;
      $('account-email').textContent = profile.email;
      $('avatar').textContent = profile.organizationName.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
      $('admin-open').hidden = profile.platformRole !== 'ADMIN';
      $('auth').hidden = true;
      $('dashboard').hidden = false;
      selected = lines[0]?.id || '';
      await loadAccess();
      renderLines();
      showView('chips', true);
      await loadMessages();
    } catch (error) {
      if (!account) {
        key = '';
        token = '';
      }
      throw error;
    } finally {
      keyInput.value = '';
      passwordInput.value = '';
      showPassword(false);
    }
  });
});

$('logout').addEventListener('click', () => void run(async () => {
  try {
    await api('auth/logout', 'POST');
  } finally {
    clearSession();
    $('email').focus();
  }
}));

function chipLabel(line) {
  if (line.provider !== 'mock') return line.displayName;
  return 'Chip ' + (lines.length - lines.findIndex(chip => chip.id === line.id));
}

const accessLabels = {
  NONE: ['Assine um plano em Planos e cobranças para adicionar chips e ler os SMS.', 'error'],
  GRACE: ['Primeira cobrança em aberto. Pague até {grace} para manter o acesso aos chips.', 'pending'],
  OVERDUE: ['Há uma cobrança vencida. Pague em Planos e cobranças para voltar a ler os SMS.', 'error'],
  CANCELED: ['Assinatura cancelada. Você acessa os chips até {until} ({days}).', 'pending'],
  ENDED: ['O acesso aos chips terminou. Assine novamente para voltar a usar.', 'error'],
};

function daysLabel(days) {
  return days === 1 ? '1 dia' : days + ' dias';
}

function accessText(state) {
  const label = accessLabels[state?.status];
  if (!label) return null;
  return [label[0]
    .replace('{grace}', state.graceUntil ? dateOnly.format(new Date(state.graceUntil)) : '')
    .replace('{until}', state.accessUntil ? dateOnly.format(new Date(state.accessUntil)) : '')
    .replace('{days}', daysLabel(state.remainingDays)), label[1]];
}

function renderAccess() {
  const text = accessText(access);
  $('access-banner').hidden = !text;
  if (text) {
    $('access-banner').textContent = text[0];
    $('access-banner').dataset.kind = text[1];
  }
}

async function loadAccess() {
  access = await api('billing/chip-access');
  renderAccess();
}

function renderLines() {
  const limit = access?.maxChips;
  $('count').textContent = limit === null || limit === undefined
    ? lines.length + (lines.length === 1 ? ' chip' : ' chips')
    : lines.length + ' de ' + limit + (limit === 1 ? ' chip' : ' chips');
  if (!lines.length) {
    $('lines').replaceChildren(empty('Seu primeiro chip', 'Escolha um DDD para adicionar um chip de teste.'));
    return;
  }
  const fragment = lines.map(line => {
    const control = node('button', '', 'line');
    control.type = 'button';
    control.dataset.line = line.id;
    control.disabled = busy;
    control.setAttribute('aria-pressed', String(line.id === selected));
    const details = node('span');
    details.append(node('strong', chipLabel(line)), node('small', 'DDD ' + line.areaCode));
    control.append(icon('sim'), details);
    return control;
  });
  $('lines').replaceChildren(...fragment);
}

async function loadMessages() {
  const line = lines.find(chip => chip.id === selected);
  $('selected').textContent = line ? chipLabel(line) + ' · DDD ' + line.areaCode : 'Selecione um chip';
  if (!line) {
    $('messages').replaceChildren(empty('Sua caixa de SMS começa aqui', 'Adicione um chip de teste para simular o recebimento de uma mensagem.', 'mail'));
    return;
  }
  if (access && !access.allowed) {
    $('messages').replaceChildren(empty('SMS indisponíveis', accessText(access)?.[0] || 'Assinatura sem acesso aos chips.', 'mail'));
    return;
  }

  $('messages').setAttribute('aria-busy', 'true');
  $('messages').replaceChildren(node('p', 'Carregando mensagens…', 'muted'));
  try {
    const messages = await api('lines/' + encodeURIComponent(line.id) + '/messages');
    if (!messages.length) {
      $('messages').replaceChildren(empty('Nenhum SMS nesta linha', 'Use Simular SMS para ver como uma mensagem aparece na caixa de entrada.', 'mail'));
      return;
    }
    $('messages').replaceChildren(...messages.map(message => {
      const item = node('article', '', 'message');
      const heading = node('div', '', 'message-header');
      const date = node('time', dateTime.format(new Date(message.receivedAt)));
      date.dateTime = message.receivedAt;
      heading.append(node('strong', message.sender), date);
      item.append(heading, node('p', message.body));
      return item;
    }));
  } catch (error) {
    $('messages').replaceChildren(empty('Não foi possível carregar os SMS', 'Selecione a linha novamente para tentar carregar as mensagens.', 'mail'));
    throw error;
  } finally {
    $('messages').removeAttribute('aria-busy');
  }
}

$('lines').addEventListener('click', event => {
  const control = event.target.closest('[data-line]');
  if (!control) return;
  void run(async () => {
    selected = control.dataset.line;
    renderLines();
    try {
      await loadMessages();
    } finally {
      const active = $('lines').querySelector('[aria-pressed="true"]');
      active.disabled = false;
      active.focus();
    }
  });
});

$('create').addEventListener('click', () => void run(async () => {
  const line = await api('lines', 'POST', { areaCode: $('ddd').value });
  lines.unshift(line);
  selected = line.id;
  await loadAccess();
  renderLines();
  await loadMessages();
  notice('Chip de teste adicionado. Você já pode simular um SMS.', 'success');
}));

$('remove-line').addEventListener('click', () => void run(async () => {
  const line = lines.find(chip => chip.id === selected);
  if (!line || !window.confirm('Remover ' + chipLabel(line) + '? As mensagens desta linha serão apagadas.')) return;
  await api('lines/' + encodeURIComponent(line.id), 'DELETE');
  lines = lines.filter(chip => chip.id !== line.id);
  selected = lines[0]?.id || '';
  renderLines();
  await loadMessages();
  notice('Chip removido.', 'success');
}));

$('password-form').addEventListener('submit', event => {
  event.preventDefault();
  void run(async () => {
    try {
      await api('auth/password', 'POST', { currentPassword: $('current-password').value, newPassword: $('new-password').value });
      notice('Senha alterada. As outras sessões foram encerradas.', 'success');
    } finally {
      $('password-form').reset();
    }
  });
});

$('simulate').addEventListener('click', () => void run(async () => {
  await api('lines/' + encodeURIComponent(selected) + '/demo-sms', 'POST');
  await loadMessages();
  notice('SMS simulado recebido.', 'success');
}));

function metric(label, value) {
  const element = node('div', '', 'metric');
  element.append(node('span', label), node('strong', String(value)));
  return element;
}

function renderPlan(plan) {
  const element = node('article', '', 'panel plan');
  element.append(node('h3', plan.name), node('p', money(plan.monthlyCents) + '/mês', 'plan-price'), node('p', plan.description, 'muted'));
  if (plan.maxChips) element.append(node('p', 'Até ' + plan.maxChips + (plan.maxChips === 1 ? ' chip' : ' chips'), 'muted'));
  if (billingActive && plan.id === currentPlanId) {
    const current = button('Plano atual', 'secondary', () => {});
    current.dataset.current = '';
    element.append(current);
    return element;
  }
  const selectPlan = billingActive
    ? button('Trocar para este plano', 'primary', () => void run(async () => {
      if (!window.confirm('Trocar para o plano ' + plan.name + '? O novo valor vale a partir da próxima cobrança.')) return;
      await api('billing/change-plan', 'POST', { planId: plan.id });
      await loadBilling();
      notice('Plano alterado para ' + plan.name + '.', 'success');
    }))
    : button('Assinar em teste', 'primary', () => void run(async () => {
      await api('billing/subscribe', 'POST', { planId: plan.id });
      await loadBilling();
      notice('Assinatura de teste criada. A cobrança está no histórico.', 'success');
    }));
  element.append(selectPlan);
  return element;
}

function customPlan(plan) {
  const element = node('article', '', 'panel plan');
  const link = node('a', 'Conversar no WhatsApp', 'button secondary');
  const contact = new URL(contactPro);
  contact.searchParams.set('text', 'Olá! Tenho interesse no plano ' + plan.name + ' do Recall.');
  link.href = contact.href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  element.append(node('h3', plan.name), node('p', 'Personalizado', 'plan-price'), node('p', plan.description, 'muted'), link);
  return element;
}

function invoiceBadge(status) {
  const labels = { PENDING: ['Pendente', 'pending'], PAID_DEMO: ['Pago em teste', 'paid'], CANCELED: ['Cancelado', 'canceled'] };
  const [label, stateClass] = labels[status] || [status, ''];
  return node('span', label, 'pill ' + stateClass);
}

function renderInvoice(invoice, asaasEnabled) {
  const element = node('article', '', 'invoice');
  const path = 'billing/invoices/' + encodeURIComponent(invoice.id);
  const heading = node('div', '', 'message-header');
  heading.append(node('strong', invoice.planName + ' · ' + money(invoice.amountCents)), invoiceBadge(invoice.status));
  element.append(heading, node('small', 'Vencimento em ' + dateOnly.format(new Date(invoice.dueAt)), 'muted'));

  if (invoice.asaasAttempted) {
    element.append(node('p', 'Asaas Sandbox: ' + (invoice.asaasStatus || 'Em conciliação')));
    element.append(node('small', 'Referência: recall-' + invoice.id, 'muted'));
    if (!invoice.asaasPaymentId) element.append(node('p', 'Consulte o status para localizar a cobrança no Sandbox.', 'muted'));
    const controls = node('div', '', 'controls');
    if (invoice.asaasInvoiceUrl) {
      const link = node('a', 'Abrir fatura Sandbox', 'button secondary');
      link.href = invoice.asaasInvoiceUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      controls.append(link);
    }
    controls.append(button('Consultar status', 'secondary', () => void run(async () => {
      await api(path + '/asaas-sync', 'POST');
      await loadBilling();
      notice('Status da cobrança atualizado.', 'success');
    })));
    element.append(controls);
    return element;
  }

  if (invoice.status !== 'PENDING') return element;
  const controls = node('div', '', 'controls');
  controls.append(button('Simular pagamento', 'secondary', () => void run(async () => {
    await api(path + '/demo-pay', 'POST');
    await loadBilling();
    notice('Pagamento de teste registrado.', 'success');
  })));
  if (asaasEnabled) {
    const methods = node('select');
    methods.setAttribute('aria-label', 'Forma de pagamento Sandbox');
    for (const [id, title] of [['PIX', 'Pix'], ['BOLETO', 'Boleto'], ['UNDEFINED', 'Escolher na fatura']]) {
      const option = node('option', title);
      option.value = id;
      methods.append(option);
    }
    const create = button('Gerar cobrança Sandbox', 'primary', () => void run(async () => {
      try {
        await api(path + '/asaas', 'POST', { method: methods.value });
      } finally {
        await loadBilling();
      }
    }));
    controls.append(methods, create);
  }
  element.append(controls);
  return element;
}

async function loadBilling() {
  const [plans, overview] = await Promise.all([api('catalog/plans'), api('billing/overview')]);
  billingActive = overview.subscription?.status === 'ACTIVE';
  currentPlanId = billingActive ? overview.subscription.planId : '';
  access = overview.access;
  renderAccess();
  renderLines();
  const statusLabels = { NONE: 'Sem assinatura', ACTIVE: 'Ativa', GRACE: 'Aguardando pagamento', OVERDUE: 'Pagamento vencido', CANCELED: 'Cancelada', ENDED: 'Encerrada' };
  const until = access.accessUntil ? dateOnly.format(new Date(access.accessUntil)) + ' (' + daysLabel(access.remainingDays) + ')' : '—';
  $('billing-summary').replaceChildren(
    metric('Assinatura', overview.subscription ? overview.subscription.plan.name + ' · ' + statusLabels[access.status] : 'Sem assinatura'),
    metric('Acesso pago até', until),
    metric('Chips em uso', access.maxChips === null ? String(access.usedChips) : access.usedChips + ' de ' + access.maxChips),
    metric('Em aberto', money(overview.pendingCents)),
    metric('Pago em teste', money(overview.paidDemoCents)),
  );
  $('billing-plans').replaceChildren(...(plans.length
    ? plans.map(plan => plan.monthlyCents === null ? customPlan(plan) : renderPlan(plan))
    : [node('p', 'O catálogo está sem planos publicados.', 'muted')]));
  const invoices = overview.invoices.map(invoice => renderInvoice(invoice, overview.asaasEnabled));
  $('billing-invoices').replaceChildren(...(invoices.length ? invoices : [
    node('div', 'As cobranças de teste aparecerão aqui depois que você selecionar um plano.', 'panel-body muted'),
  ]));
  $('asaas-status').textContent = overview.asaasEnabled ? 'Asaas Sandbox configurado para testes.' : 'Asaas Sandbox aguardando configuração no servidor.';
}

$('billing-cancel').addEventListener('click', () => void run(async () => {
  if (!window.confirm('Cancelar a assinatura de teste? As cobranças pendentes serão canceladas e o acesso continua até o fim do período pago.')) return;
  const result = await api('billing/cancel', 'POST');
  await loadBilling();
  notice(result.access.allowed
    ? 'Assinatura cancelada. Você acessa os chips até ' + dateOnly.format(new Date(result.access.accessUntil)) + '.'
    : 'Assinatura cancelada. Não havia período pago em aberto.', 'success');
}));

$('asaas-diagnose').addEventListener('click', () => void run(async () => {
  $('asaas-diagnostic-result').textContent = '';
  const result = await api('billing/asaas/diagnostics');
  $('asaas-diagnostic-result').textContent = result.notificationsDisabled
    ? 'Conexão confirmada. Notificações do cliente desativadas.'
    : 'Conexão confirmada. Desative as notificações do cliente antes de gerar uma cobrança.';
}));

function catalogField(id, label, tag, value, attributes = {}) {
  const wrapper = node('div', '', 'field');
  const caption = node('label', label);
  caption.htmlFor = id;
  const input = node(tag);
  Object.assign(input, attributes, { id, value });
  wrapper.append(caption, input);
  return { wrapper, input };
}

function catalogPlanEditor(plan) {
  const details = node('details', '', 'panel catalog-plan');
  const summary = node('summary');
  const summaryTitle = node('span', '', 'catalog-plan-title');
  const updateSummary = value => {
    summaryTitle.replaceChildren(
      node('strong', value.name),
      node('span', value.monthlyCents === null ? 'Personalizado' : money(value.monthlyCents) + '/mês', 'muted'),
      node('span', value.published ? 'Publicado' : 'Oculto', 'pill ' + (value.published ? 'paid' : 'canceled')),
    );
  };
  updateSummary(plan);
  summary.append(summaryTitle);

  const form = node('form', '', 'catalog-form');
  const id = 'catalog-' + plan.id;
  const custom = plan.monthlyCents === null;
  const name = catalogField(id + '-name', 'Nome público', 'input', plan.name, { required: true, maxLength: 60 });
  const description = catalogField(id + '-description', 'Descrição', 'textarea', plan.description, { required: true, maxLength: 240, rows: 2 });
  const chips = catalogField(id + '-chips', 'Limite de chips', 'input', plan.maxChips ?? '', { type: 'number', min: '1', max: '1000', required: !custom });
  const price = custom ? null : catalogField(id + '-price', 'Mensalidade em R$', 'input', (plan.monthlyCents / 100).toFixed(2), {
    type: 'number', min: '0.01', max: '10000', step: '0.01', required: true,
  });
  if (custom) chips.input.placeholder = 'Sob consulta';
  const numbers = node('div', '', 'catalog-form-row');
  if (price) numbers.append(price.wrapper);
  numbers.append(chips.wrapper);

  const published = node('input');
  published.type = 'checkbox';
  published.checked = plan.published;
  const toggle = node('label', '', 'catalog-toggle');
  toggle.append(published, 'Exibir na landing');
  const feedback = node('p', '', 'catalog-feedback');
  feedback.setAttribute('role', 'status');
  const save = node('button', 'Salvar plano', 'button primary');
  save.type = 'submit';
  save.dataset.action = '';
  const controls = node('div', '', 'controls');
  controls.append(toggle, save, feedback);
  form.append(name.wrapper, description.wrapper, numbers, controls);
  form.addEventListener('submit', event => {
    event.preventDefault();
    void run(async () => {
      feedback.textContent = '';
      feedback.dataset.error = 'false';
      try {
        const updated = await api('admin/catalog/' + encodeURIComponent(plan.id), 'PATCH', {
          name: name.input.value,
          description: description.input.value,
          monthlyCents: price ? Math.round(price.input.valueAsNumber * 100) : null,
          maxChips: chips.input.value ? chips.input.valueAsNumber : null,
          published: published.checked,
        });
        name.input.value = updated.name;
        description.input.value = updated.description;
        updateSummary(updated);
        feedback.textContent = 'Plano salvo.';
      } catch (error) {
        feedback.dataset.error = 'true';
        feedback.textContent = error.message;
      }
    });
  });
  details.append(summary, form);
  return details;
}

async function loadCatalog() {
  const plans = await api('admin/catalog');
  $('admin-plans').replaceChildren(...plans.map(catalogPlanEditor));
}

async function loadSales(page = salesPage, status = salesStatus) {
  const query = new URLSearchParams({ page: String(page), status });
  const result = await api('admin/sales?' + query);
  salesPage = page;
  salesStatus = status;
  salesHasNext = result.hasMore;
  const records = result.items.map(sale => {
    const tr = node('tr');
    const state = node('td');
    state.append(invoiceBadge(sale.status));
    tr.append(
      node('td', dateTime.format(new Date(sale.createdAt))),
      node('td', sale.organization.name),
      node('td', sale.planName),
      node('td', money(sale.amountCents)),
      state,
    );
    return tr;
  });
  if (!records.length) {
    const row = node('tr');
    const cell = node('td', 'Nenhuma cobrança com esse filtro.', 'muted');
    cell.colSpan = 5;
    row.append(cell);
    records.push(row);
  }
  $('sales-rows').replaceChildren(...records);
  $('sales-page').textContent = 'Página ' + page;
}

$('sales-status').addEventListener('change', () => void run(async () => {
  try {
    await loadSales(1, $('sales-status').value);
  } finally {
    $('sales-status').value = salesStatus;
  }
}));
$('sales-prev').addEventListener('click', () => void run(() => loadSales(salesPage - 1)));
$('sales-next').addEventListener('click', () => void run(() => loadSales(salesPage + 1)));

const adminColumns = {
  organizations: ['Conta', 'Usuários', 'Chips'],
  users: ['E-mail', 'Conta', 'Perfil'],
  lines: ['Chip', 'Conta', 'DDD', 'SMS'],
  audit: ['Data', 'Ação', 'Conta'],
};

const auditLabels = {
  'account.registered': 'Conta criada', 'auth.login': 'Login', 'auth.login_failed': 'Login recusado',
  'auth.password_changed': 'Senha alterada', 'auth.password_change_failed': 'Troca de senha recusada',
  'subscription.created': 'Assinatura criada', 'subscription.plan_changed': 'Plano trocado', 'subscription.canceled': 'Assinatura cancelada',
  'invoice.paid_demo': 'Pagamento de teste', 'invoice.renewal_issued': 'Renovação emitida', 'invoice.asaas_status': 'Status Asaas',
  'line.created': 'Chip adicionado', 'line.removed': 'Chip removido', 'admin.plan_updated': 'Plano do catálogo editado',
  'admin.role_granted': 'Perfil admin concedido', 'admin.role_revoked': 'Perfil admin retirado',
};

function adminCells(row, tab) {
  if (tab === 'organizations') return [row.name, row._count.users, row._count.lines];
  if (tab === 'audit') return [dateTime.format(new Date(row.createdAt)), auditLabels[row.action] || row.action, row.organization?.name || '—'];
  if (tab === 'users') return [row.email, row.organization.name, row.platformRole === 'ADMIN' ? 'Administração' : 'Cliente'];
  return [row.displayName, row.organization.name, row.areaCode, row._count.messages];
}

async function loadAdmin(tab = adminTab, page = adminPage) {
  const [stats, result, billing] = await Promise.all([
    api('admin/overview'), api('admin/' + tab + '?page=' + page), api('billing/admin/summary'),
  ]);
  const rows = Array.isArray(result) ? result : result.items;
  adminTab = tab;
  adminPage = page;
  adminHasNext = Array.isArray(result) ? rows.length === 25 && page < 1000 : result.hasMore;
  const total = status => billing.totals.find(item => item.status === status)?._sum.amountCents || 0;
  $('metrics').replaceChildren(...[
    ['Contas', stats.organizations], ['Usuários', stats.users], ['Chips', stats.lines],
    ['SMS', stats.messages], ['Sessões ativas', stats.activeSessions],
  ].map(([label, value]) => metric(label, value)));
  $('admin-billing').replaceChildren(
    metric('Assinaturas ativas', billing.activeSubscriptions),
    metric('Cobranças em aberto', money(total('PENDING'))),
    metric('Pagamentos de teste', money(total('PAID_DEMO'))),
  );
  $('admin-head').replaceChildren(...adminColumns[tab].map(title => {
    const cell = node('th', title);
    cell.scope = 'col';
    return cell;
  }));
  const records = rows.map(row => {
    const tr = node('tr');
    tr.append(...adminCells(row, tab).map(value => node('td', String(value))));
    return tr;
  });
  if (!records.length) {
    const tr = node('tr');
    const cell = node('td', 'Nenhum cadastro nesta página.', 'muted');
    cell.colSpan = adminColumns[tab].length;
    tr.append(cell);
    records.push(tr);
  }
  $('admin-rows').replaceChildren(...records);
  $('page').textContent = 'Página ' + page;
  for (const control of adminButtons) control.setAttribute('aria-pressed', String(control.dataset.section === tab));
}

for (const control of sectionButtons) {
  control.addEventListener('click', () => void run(async () => {
    const view = control.dataset.view;
    if (view === 'billing') await loadBilling();
    if (view === 'admin') {
      if (account?.platformRole !== 'ADMIN') return;
      await Promise.all([loadAdmin(), loadCatalog(), loadSales()]);
    }
    showView(view, true);
  }));
}
for (const control of adminButtons) control.addEventListener('click', () => void run(() => loadAdmin(control.dataset.section, 1)));
$('prev').addEventListener('click', () => void run(() => loadAdmin(adminTab, adminPage - 1)));
$('next').addEventListener('click', () => void run(() => loadAdmin(adminTab, adminPage + 1)));

$('dashboard-home').addEventListener('click', event => {
  event.preventDefault();
  if (!busy) showView('chips', true);
});

showPassword(false);
syncActions();
