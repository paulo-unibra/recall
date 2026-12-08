'use strict';

const byId = id => document.getElementById(id);
const lineList = byId('lines');
const messageList = byId('messages');
const dddSelect = byId('ddd');
const createButton = byId('create');
const simulateButton = byId('simulate');
const status = byId('demo-status');
const demoPlan = byId('demo-plan');
const maxMessages = 20;
const checkout = byId('contratacao');
const checkoutHeading = byId('checkout-heading');
const planLinks = [...document.querySelectorAll('[data-checkout-plan]')];
const plans = new Map(planLinks.map(link => {
  const card = link.closest('[data-chip-limit]');
  return [link.dataset.checkoutPlan, {
    name: card.querySelector('h3').textContent,
    price: card.querySelector('.price-plan-value').textContent.trim(),
    capacity: card.querySelector('.price-plan-chips').textContent,
    limit: Number(card.dataset.chipLimit),
  }];
}));
const completedPlans = new Map();
let checkoutPlan;

function createDemo(plan) {
  return {
    plan,
    limit: plan?.limit ?? 10,
    selected: 1,
    lines: [{
      id: 1,
      ddd: '81',
      name: 'DEMO-81-001',
      messages: ['Olá! As mensagens da linha selecionada aparecem aqui.'],
    }],
  };
}

let demo = createDemo();

function element(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function render() {
  const { plan, limit, lines, selected } = demo;
  const active = lines.find(line => line.id === selected);
  const focusedLine = document.activeElement?.dataset.lineId;

  lineList.replaceChildren(...lines.map(line => {
    const button = element('button', '', 'line');
    button.type = 'button';
    button.dataset.lineId = String(line.id);
    button.setAttribute('aria-pressed', String(line.id === selected));
    button.append(element('strong', 'DDD ' + line.ddd), element('span', line.name));
    return button;
  }));
  if (focusedLine) lineList.querySelector('[data-line-id="' + focusedLine + '"]')?.focus();

  if (demoPlan) demoPlan.textContent = plan ? 'Plano ' + plan.name + ' · teste' : 'Ambiente de demonstração';
  byId('count').textContent = plan
    ? lines.length + ' de ' + limit + (limit === 1 ? ' chip' : ' chips')
    : lines.length + (lines.length === 1 ? ' linha' : ' linhas');
  byId('selected').textContent = active.name;
  createButton.disabled = lines.length >= limit;
  dddSelect.disabled = createButton.disabled;
  simulateButton.disabled = active.messages.length >= maxMessages;
  createButton.textContent = createButton.disabled ? 'Limite de linhas' : 'Criar linha';
  simulateButton.textContent = simulateButton.disabled ? 'Limite de SMS atingido' : 'Simular SMS recebido';

  const messages = active.messages.map(text => {
    const message = element('div', '', 'message');
    message.append(element('strong', 'Recall Demo'), element('p', text));
    return message;
  });
  messageList.replaceChildren(...(messages.length ? messages : [element('p', 'Esta linha está sem mensagens.', 'empty-message')]));
  messageList.scrollTop = 0;
}

lineList.addEventListener('click', event => {
  const button = event.target.closest('[data-line-id]');
  if (!button) return;
  demo.selected = Number(button.dataset.lineId);
  render();
  status.textContent = 'Linha ' + byId('selected').textContent + ' selecionada.';
});

createButton.addEventListener('click', () => {
  const { lines, limit } = demo;
  if (lines.length >= limit) return;
  const id = lines.length + 1;
  const ddd = dddSelect.value;
  const name = 'DEMO-' + ddd + '-' + String(id).padStart(3, '0');
  lines.unshift({ id, ddd, name, messages: [] });
  demo.selected = id;
  render();
  lineList.scrollTop = 0;
  status.textContent = 'Linha ' + name + ' criada. Você pode simular o primeiro SMS.';
});

simulateButton.addEventListener('click', () => {
  const line = demo.lines.find(item => item.id === demo.selected);
  if (line.messages.length >= maxMessages) return;
  line.messages.unshift('Mensagem ' + (line.messages.length + 1) + ' simulada para a linha ' + line.name + '.');
  render();
  status.textContent = 'SMS simulado para a linha ' + line.name + '. Total de mensagens: ' + line.messages.length + '.';
});

function renderCheckout(focus = false) {
  if (!checkout) return;
  checkoutPlan = new URLSearchParams(window.location.search).get('plano');
  const plan = plans.get(checkoutPlan);
  checkout.hidden = !plan;
  if (!plan) return;

  const completed = completedPlans.has(checkoutPlan);
  checkoutHeading.textContent = completed ? 'Contratação de teste concluída' : 'Contratação de teste';
  byId('checkout-description').textContent = completed
    ? 'O pagamento foi simulado. Abra o painel para testar as funções do plano escolhido.'
    : 'Confira o plano e simule o pagamento para abrir o painel de teste.';
  byId('checkout-plan').textContent = plan.name;
  byId('checkout-price').textContent = plan.price;
  byId('checkout-chips').textContent = plan.capacity;
  byId('checkout-pay').hidden = completed;
  byId('checkout-demo').hidden = !completed;
  if (focus) {
    checkoutHeading.focus({ preventScroll: true });
    checkout.scrollIntoView({ block: 'start' });
  }
}

for (const link of planLinks) {
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    history.pushState(null, '', link.href);
    renderCheckout(true);
  });
}

byId('checkout-pay')?.addEventListener('click', () => {
  const plan = plans.get(checkoutPlan);
  if (!plan || completedPlans.has(checkoutPlan)) return;
  completedPlans.set(checkoutPlan, createDemo(plan));
  renderCheckout(true);
});

byId('checkout-demo')?.addEventListener('click', () => {
  const completed = completedPlans.get(checkoutPlan);
  if (!completed) return;
  demo = completed;
  render();
  history.pushState(null, '', '#demo');
  const panel = byId('demo');
  panel.focus({ preventScroll: true });
  panel.scrollIntoView({ block: 'start' });
});

window.addEventListener('popstate', () => renderCheckout());

render();
renderCheckout(window.location.hash === '#contratacao');
