'use strict';

const lines = [{
  id: 1,
  ddd: '81',
  name: 'DEMO-81-001',
  messages: ['Olá! As mensagens da linha selecionada aparecem aqui.'],
}];
let selected = 1;

const byId = id => document.getElementById(id);
const lineList = byId('lines');
const messageList = byId('messages');
const dddSelect = byId('ddd');
const createButton = byId('create');
const simulateButton = byId('simulate');
const status = byId('demo-status');
const maxLines = 10;
const maxMessages = 20;

function element(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function render() {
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

  byId('count').textContent = lines.length + (lines.length === 1 ? ' linha' : ' linhas');
  byId('selected').textContent = active.name;
  createButton.disabled = lines.length >= maxLines;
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
  selected = Number(button.dataset.lineId);
  render();
  status.textContent = 'Linha ' + byId('selected').textContent + ' selecionada.';
});

createButton.addEventListener('click', () => {
  if (lines.length >= maxLines) return;
  const id = lines.length + 1;
  const ddd = dddSelect.value;
  const name = 'DEMO-' + ddd + '-' + String(id).padStart(3, '0');
  lines.unshift({ id, ddd, name, messages: [] });
  selected = id;
  render();
  lineList.scrollTop = 0;
  status.textContent = 'Linha ' + name + ' criada. Você pode simular o primeiro SMS.';
});

simulateButton.addEventListener('click', () => {
  const line = lines.find(item => item.id === selected);
  if (line.messages.length >= maxMessages) return;
  line.messages.unshift('Mensagem ' + (line.messages.length + 1) + ' simulada para a linha ' + line.name + '.');
  render();
  status.textContent = 'SMS simulado para a linha ' + line.name + '. Total de mensagens: ' + line.messages.length + '.';
});

render();
