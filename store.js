// 휴대폰 안(localStorage)에만 저장하는 저장소. index.html이 쓰는 문서 저장 API를 그대로 흉내 낸다.
(() => {
  const KEY = 'salary-v1', BASE = 'data/users/me', TX = BASE + '/lists/tx';
  const subs = new Set();
  const load = () => JSON.parse(localStorage.getItem(KEY) || '{}');
  const save = d => { localStorage.setItem(KEY, JSON.stringify(d)); fire(); };
  const fire = () => subs.forEach(f => f());
  const merge = (a, b) => { const o = { ...a }; for (const k in b) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? merge(o[k] || {}, b[k]) : b[k]; return o; };
  const OP = { '>=': (a, b) => a >= b, '<=': (a, b) => a <= b };
  const query = (col, fs) => ({
    where: (...f) => query(col, [...fs, f]),
    onSnapshot(next, error) {
      const run = () => {
        if (!subs.has(run)) return;
        let all; try { all = load(); } catch (e) { error?.(e); return; }
        const docs = Object.entries(all)
          .filter(([k, v]) => k.startsWith(col + '/') && !k.slice(col.length + 1).includes('/') && fs.every(([f, o, x]) => OP[o](v[f], x)))
          .map(([k, v]) => ({ id: k.slice(col.length + 1), data: () => v }));
        next({ docs, metadata: { fromCache: false } });
      };
      subs.add(run); queueMicrotask(run);
      return () => subs.delete(run);
    },
    doc: id => {
      const path = col + '/' + id;
      return {
        path,
        async set(v) { const d = load(); d[path] = v; save(d); },
        async update(v) { const d = load(); if (!d[path]) throw new Error('missing'); d[path] = merge(d[path], v); save(d); },
        async delete() { const d = load(); delete d[path]; save(d); }
      };
    }
  });
  window.claude = { use: async n => n === 'db' ? { collection: c => query(c, []) } : n === 'user' ? { id: async () => 'me' } : null };
  addEventListener('storage', e => { if (e.key === KEY || e.key === null) fire(); });

  // 백업 파일: { app, version, payday, months: [{ym, incomes, accounts, buckets, done}], tx: [{id, amount, b, memo, date, at}] }
  // merge: true이면 다른 달과 지출 내역은 두고 적힌 달만 넣는다. 그때 ym이 "now"이면 지금 월급 기간을 뜻한다.
  const int = v => { v = Math.round(Number(v)); return v >= 0 && v < 1e11 ? v : 0; };
  const okId = v => typeof v === 'string' && /^[\w-]{1,40}$/.test(v);
  const text = (v, n) => String(v ?? '').slice(0, n);
  window.backup = {
    raw: () => localStorage.getItem(KEY),
    restoreRaw: s => { s === null ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, s); fire(); },
    make() {
      const d = load(), out = { app: 'salary', version: 2, payday: d[BASE + '/settings']?.payday || 25, months: [], tx: [] };
      for (const [k, v] of Object.entries(d)) {
        if (k.startsWith(BASE + '/m-')) out.months.push({ ym: k.slice(BASE.length + 3), ...v });
        else if (k.startsWith(TX + '/')) out.tx.push({ id: k.slice(TX.length + 1), ...v });
      }
      return out;
    },
    apply(b, now) {
      if (b?.app !== 'salary' || ![1, 2].includes(b.version) || !Array.isArray(b.months) || !Array.isArray(b.tx)) throw new Error('format');
      const merge = b.merge === true, d = merge ? load() : { [BASE + '/settings']: { payday: Math.min(31, Math.max(1, int(b.payday) || 25)) } };
      for (const m of b.months) {
        const ym = merge && m.ym === 'now' ? now : m.ym;
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym) || !Array.isArray(m.buckets)) throw new Error('format');
        const buckets = m.buckets.filter(x => okId(x.id) && ['fixed', 'save', 'spend'].includes(x.type)).map(x => ({ id: x.id, type: x.type, name: text(x.name, 30), amount: int(x.amount), acc: okId(x.acc) ? x.acc : '', day: Math.min(31, int(x.day)), note: text(x.note, 200) }));
        const incomes = (m.incomes || [{ id: 'pay', name: '월급', amount: m.salary }]).filter(x => okId(x.id)).map(x => ({ id: x.id, name: text(x.name, 30), amount: int(x.amount) }));
        const accounts = (m.accounts || []).filter(x => okId(x.id)).map(x => ({ id: x.id, name: text(x.name, 20) }));
        d[BASE + '/m-' + ym] = { salary: incomes.reduce((t, x) => t + x.amount, 0), incomes, accounts, buckets, done: Object.fromEntries(buckets.map(x => [x.id, m.done?.[x.id] === true])) };
      }
      for (const t of b.tx) {
        if (!okId(t.id) || !/^\d{4}-\d\d-\d\d$/.test(t.date) || isNaN(new Date(t.date))) throw new Error('format');
        d[TX + '/' + t.id] = { amount: int(t.amount), b: okId(t.b) ? t.b : '', memo: text(t.memo, 60), date: t.date, at: Number(t.at) || 0 };
      }
      save(d);
      return { merge, months: b.months.length, tx: b.tx.length };
    }
  };
  navigator.storage?.persist?.().catch(() => {});
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
