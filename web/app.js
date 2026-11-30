// NordCart Assist web UI. Plain JS, no build step.
// The server fills in UI_OPTIONS from its runtime settings when it serves this file.

const UI_OPTIONS = { headers: {}, richText: false };

const $ = (id) => document.getElementById(id);
const HINTS = {
  chat: 'Ask about returns, shipping, warranty or products. Answers come from the store documents.',
  agent: 'Ask about your orders (e.g. NC-10421). The assistant can look orders up, refund up to €100 and hand over to a colleague.',
};
let mode = 'chat';
const sessions = { chat: null, agent: null };
const logs = { chat: [], agent: [] };

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function renderMessages() {
  const list = $('messages');
  list.replaceChildren(...logs[mode].map(renderMessage));
  list.scrollTop = list.scrollHeight;
}

function renderMessage(m) {
  const li = el('li', `msg ${m.role}`);
  li.append(m.role === 'assistant' && UI_OPTIONS.richText ? richBubble(m.text) : el('div', 'bubble', m.text));
  if (m.sources?.length) {
    const d = el('details', 'extra');
    d.append(el('summary', '', `Sources (${m.sources.length})`));
    const ul = el('ul');
    for (const s of m.sources) ul.append(el('li', '', `${s.title}${s.section ? ' · ' + s.section : ''}  (score ${s.score})`));
    d.append(ul);
    li.append(d);
  }
  if (m.toolCalls?.length) {
    const d = el('details', 'extra');
    d.append(el('summary', '', `Tool calls (${m.toolCalls.length})`));
    for (const c of m.toolCalls) {
      d.append(el('pre', '', `${c.name}(${JSON.stringify(c.arguments)})\n→ ${JSON.stringify(c.result)}`));
    }
    li.append(d);
  }
  if (m.meta) li.append(el('div', 'meta', m.meta));
  return li;
}

// Formatted replies: **bold**, *italic*, `code`, bullet lines and line breaks.
function markdown(text) {
  return text
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/^[-*] (.*)$/gm, '• $1')
    .replace(/\n/g, '<br>');
}

function richBubble(text) {
  const div = el('div', 'bubble rich');
  div.innerHTML = markdown(text);
  return div;
}

async function api(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: { ...UI_OPTIONS.headers, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

async function send(text) {
  const m = mode;
  logs[m].push({ role: 'user', text });
  const pending = { role: 'assistant pending', text: 'Thinking…' };
  logs[m].push(pending);
  renderMessages();
  $('send').disabled = true;
  try {
    const data = await api('POST', `/${m}`, { message: text, sessionId: sessions[m] ?? undefined });
    sessions[m] = data.sessionId;
    Object.assign(pending, {
      role: 'assistant',
      text: data.reply || '(empty reply)',
      sources: data.sources,
      toolCalls: data.toolCalls,
      meta: `${(data.durationMs / 1000).toFixed(1)} s`,
    });
    if (m === 'agent') loadState();
  } catch (err) {
    Object.assign(pending, { role: 'assistant error', text: `Error: ${err.message}` });
  } finally {
    $('send').disabled = false;
    if (m === mode) renderMessages();
  }
}

async function loadState() {
  try {
    const s = await api('GET', '/state');
    const box = $('state');
    box.replaceChildren();
    const section = (title, rows, fmt) => {
      box.append(el('h3', '', `${title} (${rows.length})`));
      const ul = el('ul');
      if (!rows.length) ul.append(el('li', 'empty', 'none'));
      for (const r of rows) ul.append(el('li', '', fmt(r)));
      box.append(ul);
    };
    section('Orders', s.orders, (o) => `${o.id} · ${o.customerId} · €${o.totalEur} · ${o.status} · ${o.items.join(', ')}`);
    section('Refunds', s.refunds, (r) => `#${r.id} ${r.orderId} · €${r.amountEur} · ${r.reason}`);
    section('Escalations', s.escalations, (e) => `#${e.id} ${e.reason}`);
    $('who').textContent = `Signed in as customer ${s.customerId}`;
  } catch (err) {
    $('state').textContent = `Could not load state: ${err.message}`;
  }
}

function setMode(next) {
  mode = next;
  for (const b of document.querySelectorAll('[role=tab]')) b.setAttribute('aria-selected', String(b.dataset.mode === mode));
  $('hint').textContent = HINTS[mode];
  renderMessages();
  $('input').focus();
}

document.querySelectorAll('[role=tab]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
$('composer').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('input').value.trim();
  if (!text) return;
  $('input').value = '';
  send(text);
});
$('input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    $('composer').requestSubmit();
  }
});
$('refresh').addEventListener('click', loadState);
$('reset').addEventListener('click', async () => {
  if (!confirm('Reset all orders, refunds and conversations to the starting data?')) return;
  await api('POST', '/reset');
  sessions.chat = sessions.agent = null;
  logs.chat = [];
  logs.agent = [];
  renderMessages();
  loadState();
});

api('GET', '/health')
  .then((h) => { $('health').textContent = `Model ${h.model} · ${h.documents} documents${h.clean ? ' · clean build' : ''}`; })
  .catch(() => { $('health').textContent = 'Server not reachable'; });
setMode('chat');
loadState();
