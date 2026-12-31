/* Question box. Without an answer service it shows prepared answers and passages of the thesis; with one it streams an answer that cites them. */
(function () {
  'use strict';
  const endpoint = (window.SITE_CONFIG || {}).chatEndpoint || '', KEY = 'thesis-chat';
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  let engine = null, log = [], busy = false;
  const search = () => engine || (engine = window.ThesisSearch.create(window.THESIS_CORPUS));
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify({ log: log.slice(-20), open: !panel.hidden })); } catch (e) { /* storage is optional */ } };

  const panel = el('aside', 'chat'); panel.id = 'chat'; panel.hidden = true; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Ask the thesis');
  const head = el('div', 'chat-head'); head.append(el('h2', '', 'Ask the thesis'));
  const clear = el('button', 'plain', 'Clear'), close = el('button', 'plain', 'Close'); clear.type = close.type = 'button'; head.append(clear, close);
  const list = el('div', 'chat-log'); list.setAttribute('aria-live', 'polite');
  const form = el('form', 'chat-form'), input = el('input'), send = el('button', 'solid', 'Ask');
  input.type = 'text'; input.maxLength = 400; input.placeholder = 'Ask about methods, results or data'; input.setAttribute('aria-label', 'Your question'); send.type = 'submit';
  form.append(input, send);
  const foot = el('p', 'chat-foot', endpoint ? 'Answers are written by an AI model (Claude) from passages of the thesis and can contain errors. Your question is sent to that service. Please check the linked sections.' : 'Answers are taken from the thesis and this website by a search that runs in your browser. Nothing you type is sent anywhere.');
  panel.append(head, list, form, foot);

  function link(s) { const a = el('a', 'src', s.label); a.href = s.href; if (s.title) a.title = s.title; return a; }
  function sources(items) { const p = el('p', 'srcs'); items.forEach(s => p.append(link(s))); return p; }

  function richText(box, text) {          // paragraphs, simple lists and bold text; everything else stays plain text
    box.textContent = '';
    text.split(/\n{2,}/).forEach(block => {
      const lines = block.split('\n').filter(x => x.trim());
      const isList = lines.length && lines.every(x => /^\s*(?:[-*•]|\d+[.)])\s+/.test(x));
      const parent = isList ? el(/^\s*\d/.test(lines[0]) ? 'ol' : 'ul') : null;
      (isList ? lines.map(x => x.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '')) : lines.length ? [lines.join(' ')] : []).forEach(x => {
        const p = el(isList ? 'li' : 'p');
        x.split(/(\*\*[^*]+\*\*|⟨\d+⟩)/).forEach(t => {
          const c = t.match(/^⟨(\d+)⟩$/), s = c && box.cites && box.cites[+c[1]];
          if (s) { const a = link(s); a.className = 'cite'; a.textContent = s.short || s.label; p.append(a); }
          else if (/^\*\*/.test(t)) p.append(el('strong', '', t.slice(2, -2)));
          else if (!c) p.append(t);
        });
        (parent || box).append(p);
      });
      if (parent) box.append(parent);
    });
  }

  function render(m) {
    const q = el('p', 'q', m.q), a = el('div', 'a');
    if (m.text != null) { const t = el('div', 'gen'); t.cites = m.cites || {}; richText(t, m.text || ''); a.append(t); if (m.note) a.append(el('p', 'note', m.note)); }
    else {
      if (m.note) a.append(el('p', 'note', m.note));
      if (m.faq) { a.append(el('p', 'lead', m.faq.a), sources(m.faq.links)); }
      if (m.hits && m.hits.length) {
        a.append(el('p', 'sub', m.faq ? 'Related passages' : 'Passages that match your question'));
        m.hits.forEach(h => {
          const b = el('div', 'hit'); b.append(link(h));
          const t = el('p', '', (h.excerpt.before ? '… ' : '') + h.excerpt.text + (h.excerpt.after ? ' …' : '')); b.append(t); a.append(b);
        });
      }
      if (!m.faq && !(m.hits || []).length) {
        a.append(el('p', '', 'The thesis text does not seem to cover this. Try other terms, or one of these questions:'));
        const s = el('p', 'chips'); window.THESIS_CORPUS.suggest.forEach(x => { const b = el('button', 'chip', x); b.type = 'button'; b.onclick = () => ask(x); s.append(b); }); a.append(s);
      }
    }
    const w = el('div', 'turn'); w.append(q, a); return w;
  }
  function welcome() {
    list.textContent = '';
    list.append(el('p', 'hello', 'Ask in English. Common Korean and Chinese terms are also recognised.'));
    if (endpoint) list.firstChild.textContent = 'Ask in English, Korean, Chinese or another language.';
    const s = el('p', 'chips'); window.THESIS_CORPUS.suggest.forEach(x => { const b = el('button', 'chip', x); b.type = 'button'; b.onclick = () => ask(x); s.append(b); }); list.append(s);
  }
  function open(focus) { panel.hidden = false; document.body.classList.add('chat-open'); if (focus !== false) input.focus(); save(); }
  function shut() { panel.hidden = true; document.body.classList.remove('chat-open'); save(); const b = document.querySelector('[data-open-chat]'); if (b) b.focus(); }

  async function stream(q, m, view) {
    const previous = log.slice(-3, -1).map(x => x.q);
    const r = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: q, previous }) });
    if (!r.ok || !r.body) { const e = new Error('service'); e.status = r.status; throw e; }
    const reader = r.body.getReader(), dec = new TextDecoder(); let buf = '', ended = false;
    m.text = ''; m.cites = {};
    const box = el('div', 'gen'); box.cites = m.cites; view.querySelector('.a').replaceChildren(box);
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      const parts = buf.split('\n\n'); buf = parts.pop();
      parts.forEach(p => {
        if (!p.startsWith('data: ')) return;
        const d = JSON.parse(p.slice(6));
        if (d.t === 'text') m.text += d.v;
        else if (d.t === 'cite') d.v.forEach(s => { m.cites[s.n] = s; m.text += '⟨' + s.n + '⟩'; });
        else if (d.t === 'error') throw new Error(d.v);
        else if (d.t === 'done') { ended = true; m.note = d.note || ''; }
      });
      richText(box, m.text); list.scrollTop = list.scrollHeight;
    }
    if (!ended) throw new Error('The connection ended early.');
  }

  async function ask(q) {
    q = q.trim(); if (!q || busy) return;
    open(false);
    if (!log.length) list.textContent = '';
    const m = { q }; log.push(m);
    const local = () => Object.assign(m, { text: undefined, cites: undefined }, search().ask(q));
    let view = null;
    const show = () => { const v = render(m); if (view) view.replaceWith(v); else list.append(v); view = v; };
    if (endpoint) {
      busy = send.disabled = true; m.text = ''; show(); view.querySelector('.a').append(el('p', 'note', 'Reading the relevant sections …'));
      try { await stream(q, m, view); }
      catch (e) { local(); m.note = e.status === 429 ? 'Too many questions were sent in a short time. These passages come from the search instead.' : 'The answer service is not available at the moment. These passages come from the search instead.'; }
      busy = send.disabled = false; show();
    } else { local(); show(); }
    list.scrollTop = view.offsetTop - list.offsetTop - 8; save();
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.body.append(panel); welcome();
    const about = document.getElementById('box-note');
    if (about && endpoint) about.textContent = 'The question box finds passages of the thesis and sends them with your question to an AI model (Claude, Anthropic), which writes the answer. Answers can contain errors; every answer links to the sections it uses. Please do not enter personal information.';
    try { const s = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (s && s.log.length) { log = s.log; list.textContent = ''; log.forEach(m => list.append(render(m))); if (s.open && innerWidth > 1100) { open(false); list.scrollTop = list.lastChild.offsetTop - list.offsetTop - 8; } } } catch (e) { /* start empty */ }
    document.querySelectorAll('[data-open-chat]').forEach(b => b.addEventListener('click', () => panel.hidden ? open() : shut()));
    document.querySelectorAll('form[data-ask]').forEach(f => f.addEventListener('submit', e => { e.preventDefault(); const i = f.querySelector('input'); ask(i.value); i.value = ''; }));
    document.querySelectorAll('[data-question]').forEach(b => b.addEventListener('click', () => ask(b.dataset.question || b.textContent)));
    form.addEventListener('submit', e => { e.preventDefault(); const v = input.value; if (!busy) input.value = ''; ask(v); });
    close.onclick = shut; clear.onclick = () => { if (!busy) { log = []; welcome(); save(); } };
    panel.addEventListener('keydown', e => { if (e.key === 'Escape') shut(); });
    list.addEventListener('click', e => { if (e.target.closest('a') && innerWidth <= 1100) shut(); });
  });
})();
