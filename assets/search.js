/* Search over the passages of the thesis (BM25) and over prepared questions. Used by the question box in the browser and by the optional answer service. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ThesisSearch = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const STOP = new Set(('a an and are as at be been being but by can could did do does doing for from had has have having he her him his how i if in into is it its itself just me more most my no nor not of on or our ' +
    'please shall she should so some such than that the their them then there these they this those through to too up us was we were what when where which while who whom why will with would you your ' +
    'about tell explain describe give show know want mean means meaning say says there any thesis paper work use used using define defined definition each other another ever help hello hi thanks please ok').split(' '));
  const SYN = { crash: ['collision', 'accident'], accident: ['crash', 'collision'], collision: ['crash', 'overlap'], collide: ['collision', 'overlap'], car: ['vehicle'], cars: ['vehicle'], predict: ['forecast'], prediction: ['forecast'],
    ai: ['learned', 'model'], neural: ['learned'], driver: ['follower', 'user'], brake: ['braking', 'deceleration'], braking: ['deceleration'], evt: ['extreme', 'value'], pot: ['threshold', 'peak'], ttc: ['time', 'collision'],
    rl: ['reinforcement', 'learning'], simulator: ['simulation'], camera: ['video'], rss: ['siterssm'], shapes: ['shape'], supervisor: ['advisor'], dataset: ['data'], rare: ['tail', 'severe'], interact: ['interaction', 'pairing'],
    accuracy: ['error', 'score'], risk: ['severity'], imagination: ['imagined'], dreamer: ['dreamerv3'], roundabout: ['sumo'], future: ['futures'] };

  const LIGHT = new Set(['main', 'many', 'much', 'often', 'long', 'get', 'result', 'find', 'found', 'important', 'way', 'kind', 'good', 'learn']);   // words that say little about the topic

  function stem(w) {
    if (w.length < 5 || /\d/.test(w)) return w.length === 4 && /[^s]s$/.test(w) ? w.slice(0, -1) : w;
    w = w.replace(/isation(s?)$/, 'is').replace(/ization(s?)$/, 'is').replace(/i[sz](e|es|ed|ing)$/, 'is').replace(/ies$/, 'y').replace(/(ss|sh|ch|x)es$/, '$1').replace(/([^s])s$/, '$1');
    w = w.replace(/(..[aeiouy].*|...)(ments?|ness|ings?|edly|ed|ly)$/, '$1').replace(/([bdgklmnprt])\1$/, '$1').replace(/ability$/, 'abl').replace(/able$/, 'abl').replace(/ation$/, 'at').replace(/e$/, '');
    return w;
  }
  function words(s) {
    return s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ctg\+\+/g, 'ctgpp').replace(/[-‐–/](?=[a-z])/g, ' ').match(/[a-z0-9]+(?:\.[0-9]+)*/g) || [];
  }
  const terms = s => words(s).filter(w => !STOP.has(w)).map(stem);

  function index(docs) {          // docs: [{title, text}]
    const df = new Map(), rows = docs.map(d => {
      const tf = new Map(); let n = 0;
      const add = (list, k) => list.forEach(t => { tf.set(t, (tf.get(t) || 0) + k); n += k; });
      add(terms(d.text), 1); add(terms(d.title || ''), 2);
      tf.forEach((_, t) => df.set(t, (df.get(t) || 0) + 1));
      return { tf, n };
    });
    const avg = rows.reduce((s, r) => s + r.n, 0) / rows.length, N = rows.length;
    const idf = t => { const f = df.get(t) || 0; return f ? Math.log(1 + (N - f + 0.5) / (f + 0.5)) : 0; };
    return { rows, avg, idf, has: t => df.has(t) };
  }

  function create(corpus) {
    const P = corpus.passages, F = corpus.faq;
    const ip = index(P), iF = index(F.map(f => ({ title: f.q, text: f.keys + ' ' + f.q })));
    const known = t => ip.has(t) || iF.has(t);

    function parse(q) {
      let extra = '';
      Object.keys(corpus.cjk || {}).sort((a, b) => b.length - a.length).forEach(k => { if (q.includes(k)) { extra += ' ' + corpus.cjk[k]; q = q.split(k).join(' '); } });
      const main = [...new Set(terms(q + extra))], w = new Map(main.map(t => [t, LIGHT.has(t) ? 0.3 : 1])), syn = new Map();
      [...new Set(words(q + extra))].forEach(x => { if (SYN[x]) syn.set(stem(x), SYN[x].map(stem)); (SYN[x] || []).forEach(s => { const t = stem(s); if (!w.has(t)) w.set(t, 0.35); }); });
      const m = q.match(/\b(?:section|chapter|appendix|table|figure|equation|ch|sec|fig)\.?\s*([1-7ab](?:\.\d+)*)\b/i);
      return { main, w, syn, ref: m ? { kind: m[0][0].toLowerCase(), num: m[1].toUpperCase(), table: /^t/i.test(m[0]) } : null };
    }
    function bm25(ix, w, k1, b) {
      return ix.rows.map((r, i) => {
        let s = 0;
        w.forEach((q, t) => { const f = r.tf.get(t); if (f) s += q * ix.idf(t) * f * (k1 + 1) / (f + k1 * (1 - b + b * r.n / ix.avg)); });
        return [s, i];
      }).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0]);
    }
    const weight = t => (LIGHT.has(t) ? 0.3 : 1) * Math.max(ip.idf(t), iF.idf(t), known(t) ? 1 : 4);
    const share = (tf, p) => {      // share of the information in the question that a document covers; a synonym counts in part
      let a = 0, b = 0;
      p.main.forEach(t => { const v = weight(t); b += v; if (tf.has(t)) a += v; else if ((p.syn.get(t) || []).some(x => tf.has(x))) a += 0.7 * v; });
      return b ? a / b : 0;
    };
    const titles = F.map(f => [...new Set(terms(f.q))]);
    function prepared(q, p) {         // the prepared question that fits best
      if (p.ref) return null;
      if (!p.main.length) {
        const w = new Set(words(q)); let best = null, top = 0.6;
        F.forEach(f => { const x = words(f.q), n = x.filter(t => w.has(t)).length, v = n / (x.length + w.size - n); if (v > top) { top = v; best = f; } });
        return best;
      }
      const wantsDef = /^\s*(what('s| is| are| does)|define|explain|meaning)\b(?!.*\b(effect|role|result|find|found)\b)|什么是|是什么|무엇|이란/i.test(q);
      const list = bm25(iF, p.w, 1.2, 0.3).slice(0, 8).map(([, i]) => {
        const c = share(iF.rows[i].tf, p), t = titles[i], all = t.reduce((s, x) => s + weight(x), 0), hit = t.reduce((s, x) => s + (p.w.has(x) ? weight(x) * p.w.get(x) : 0), 0);
        const def = F[i].def && !(wantsDef || p.main.length <= 2 && !/^(how|why|does|do|did|is|are|can|which)\b/i.test(q.trim()));
        return { c, v: c + 0.45 * (all ? hit / all : 0) - (def ? 0.4 : 0), f: F[i] };
      }).filter(x => x.c >= 0.62).sort((x, y) => y.v - x.v);
      return list.length ? list[0].f : null;
    }

    function retrieve(q, k) {
      const p = parse(q); let r = bm25(ip, p.w, 1.3, 0.6).map(x => [x[0] * (P[x[1]].kind === 'text' || P[x[1]].kind === 'term' ? 1 : 0.7), x[1]]).sort((a, b) => b[0] - a[0]);
      if (p.ref) {
        const hit = P.map((d, i) => [1e3 - i / 1e3, i]).filter(x => { const d = P[x[1]]; return p.ref.table ? d.kind === 'table' && d.num === p.ref.num : d.kind === 'text' && (d.num === p.ref.num || d.num.startsWith(p.ref.num + '.')); });
        r = hit.length ? (p.main.length > 1 ? r.filter(x => hit.some(h => h[1] === x[1])).concat(hit) : hit).filter((x, i, a) => a.findIndex(y => y[1] === x[1]) === i) : r;
      }
      return { parsed: p, list: r.slice(0, k || 8).map(x => ({ score: x[0], cover: share(ip.rows[x[1]].tf, p), passage: P[x[1]] })) };
    }

    function sentences(text) {
      return text.replace(/\b(et al|e\.g|i\.e|vs|Fig|Eq|No|cf)\./g, '$1\u2024').split(/(?<=[.!?])\s+(?=[A-Z“(])/).map(s => s.replace(/\u2024/g, '.'));
    }
    function excerpt(text, w) {        // the two consecutive sentences that match the question best
      const s = sentences(text), v = s.map(x => { let a = 0; new Set(terms(x)).forEach(t => { if (w.has(t)) a += w.get(t) * ip.idf(t); }); return a / Math.pow(12 + words(x).length, 0.35); });
      let best = 0, top = -1;
      s.forEach((_, i) => { const x = v[i] + 0.6 * (v[i + 1] || 0); if (x > top) { top = x; best = i; } });
      const out = s.slice(best, best + 2).join(' ');
      return { text: out.length > 420 ? s[best] : out, before: best > 0, after: best + 2 < s.length };
    }

    function ask(q) {
      const r = retrieve(q, 12), p = r.parsed;
      const faq = prepared(q, p);
      const seen = new Set(), hits = [], own = faq ? faq.links.map(l => l.href) : [];
      const page = h => h.split('#')[0], near = h => own.includes(h) ? 2 : own.some(o => page(o) === page(h)) ? 1 : 0;
      const list = faq ? r.list.slice().sort((x, y) => near(y.passage.href) - near(x.passage.href) || y.cover - x.cover) : r.list;
      list.forEach(x => {
        const d = x.passage;
        if (hits.length >= 3 || seen.has(d.href) || (faq && d.kind === 'term') || (x.cover < (faq && !near(d.href) ? 0.7 : 0.5) && !p.ref)) return;
        seen.add(d.href);
        hits.push({ href: d.href, label: d.label, title: d.title, kind: d.kind, excerpt: d.kind === 'table' ? { text: d.caption } : excerpt(d.text, p.w) });
      });
      return { faq, hits };
    }
    return { ask, retrieve, parse };
  }
  return { create, stem, terms };
});
