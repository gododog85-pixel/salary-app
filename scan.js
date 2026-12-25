// 카드 앱 스크린샷에서 결제 금액을 읽는다. 모든 처리는 휴대폰 안에서 하고 사진은 저장하거나 보내지 않는다.
(() => {
  const ISS = [['국민', /국민|KB/i], ['신한', /신한/], ['삼성', /삼성/], ['현대', /[현연]대/], ['롯데', /롯데|LOTTE/i], ['우리', /우리(?!의|\s*아이)/], ['하나', /하나/], ['농협', /농협|NH/], ['비씨', /비씨|BC카드/i], ['카카오', /카카오/], ['토스', /토스/], ['기업', /기업|IBK/i], ['씨티', /씨티/]];
  const flat = s => s.replace(/[\s·.,_\-()[\]{}|]/g, '');
  const AMT = /(?<![\d.,])(\d{1,3}(?:\s?[.,]{1,2}\s?\d{3})+|\d{4,9}(?=\s?원))(?!\d*[-/])/g;
  const GOOD = /결제\s*(예정|하실|할)|결제\s*금액|청구\s*금액|이번\s*달|이달|당월|납부\s*(하실|할)?\s*금액|총\s*(결제|청구|금액)|합\s*계/, BAD = /한도|잔여|이용\s*가능|포인트|마일|적립|할인|혜택|잔액|지난\s*달|전월|다음\s*달|캐시백/;

  const PAY = /급여|월급|상여|연구비|입금|보너스/, BANK = /카카오\s*뱅크|kakao\s*bank|입출금|거래\s*(내역|일시|후)|급여|월급|입금/i;

  // lines: [{text, h, y}] (위에서 아래 순서), items·incomes: [{id, name}] → [{kind, id, issuer, amount, options}]
  function parse(lines, items, incomes = []) {
    const L = lines.map(l => ({ ...l, f: flat(l.text) })).filter(l => l.f), max = Math.max(1, ...L.map(l => l.h)), C = [];
    L.forEach((l, i) => {
      const near = [L[i - 1], L[i - 2]].map(x => x?.text || '');
      for (const m of l.text.matchAll(AMT)) {
        const n = Number(m[1].replace(/\D/g, '')); if (n < 100 || n > 99999999) continue;
        const pre = l.text.slice(0, m.index), won = /^\s*원/.test(l.text.slice(m.index + m[0].length));
        const bad = BAD.test(l.text) ? 4 : BAD.test(near[0]) && !GOOD.test(near[0]) && !/\d{3}/.test(near[0]) ? 1.5 : 0;
        const good = GOOD.test(l.text) ? 3 : GOOD.test(near[0]) ? 2.5 : GOOD.test(near[1]) ? 1 : 0;
        C.push({ n, i, y: l.y, bad, s: 2 * l.h / max + good - bad + (won ? .5 : 0), sign: /[-−–]\s*$/.test(pre) ? -1 : /\+\s*$/.test(pre) ? 1 : 0, sum: /합\s*계|총/.test(l.text) });
      }
    });
    const rank = (a, f = c => c.s) => [...new Set([...a].sort((x, y) => f(y) - f(x)).map(c => c.n))];

    const ys = (n, y) => { const c = C.filter(c => c.n === n).sort((a, b) => b.s - a.s)[0]; return c ? [Math.min(c.y, Math.abs((y ?? c.y) - c.y) < max * 8 ? y ?? c.y : c.y), Math.max(c.y, Math.abs((y ?? c.y) - c.y) < max * 8 ? y ?? c.y : c.y)] : null; };

    // 카드 이름이 있는 줄: "삼성카드(행복)"은 본이름과 괄호 속 이름을 나눠 본다.
    const T = items.map(it => ({ id: it.id, main: flat(it.name.replace(/\(.*?\)/g, '')), sub: flat((it.name.match(/\((.*?)\)/) || [])[1] || ''), iss: /카드/.test(it.name) ? ISS.find(x => x[1].test(it.name))?.[0] : undefined })).filter(t => t.main.length > 1);
    const spots = [];
    L.forEach((l, i) => {
      const iss = /카드|card/i.test(l.text) ? ISS.find(x => x[1].test(l.text))?.[0] : undefined;
      const q = T.filter(t => t.sub.length > 1 && l.f.includes(t.sub)), same = iss ? T.filter(t => t.iss === iss) : T.filter(t => l.f.includes(t.main));
      const t = q.length === 1 ? q[0] : same.length === 1 ? same[0] : null;
      if (t || iss || /[가-힣A-Z]{2}카드(?!값|결제|대금|사용|혜택|포인트)/.test(l.f) && !GOOD.test(l.text) && !BAD.test(l.text)) spots.push({ i, y: l.y, t, q: q.length === 1, iss: iss || t?.iss || '' });
    });
    const row = (p, a) => ({ kind: 'card', id: p.t?.id || '', issuer: p.iss, amount: a[0] || 0, options: a.slice(0, 5), ys: ys(a[0], p.y) });
    const kinds = new Set(spots.map(p => p.q ? 'q' + p.t.id : p.iss || p.t?.id || '?'));
    if (kinds.size > 1) {
      // 목록 화면: 이름과 금액이 서로에게 가장 가까울 때만 짝으로 본다. 위아래 순서는 앱마다 달라서 믿지 않는다.
      const U = C.filter(c => !c.sum && c.bad < 4), nearest = (y, a) => a.reduce((m, x) => !m || Math.abs(x.y - y) < Math.abs(m.y - y) ? x : m, null);
      const R = spots.map(p => { const c = nearest(p.y, U); return c && nearest(c.y, spots) === p ? { ...row(p, [c.n]), ys: [Math.min(c.y, p.y), Math.max(c.y, p.y)] } : null; }).filter(Boolean);
      if (R.length > 1) { const seen = new Set(); return R.map(x => { if (!x.id) return x; if (seen.has(x.id)) return { ...x, id: '' }; seen.add(x.id); return x; }); }
    }
    if (!spots.length && L.some(l => BANK.test(l.text))) {
      // 은행 입출금 화면: 월급으로 보이는 입금액
      const top = Math.max(1, ...C.filter(c => !c.bad && c.sign >= 0).map(c => c.n));
      const near = c => PAY.test(L[c.i].text) ? 3 : PAY.test(L[c.i - 1]?.text || '') ? 2 : 0;
      const a = rank(C.filter(c => c.sign >= 0 && c.bad < 4), c => near(c) + c.sign * 2 + 2 * c.n / top - c.bad);
      return [{ kind: 'income', id: incomes.length === 1 ? incomes[0].id : '', issuer: '', amount: a[0] || 0, options: a.slice(0, 5), ys: ys(a[0]) }];
    }
    const p = spots.find(p => p.q) || spots.find(p => p.t) || spots[0] || { t: null, iss: '' };
    return [row(p, rank(C))];
  }

  let worker = null;
  const lib = () => window.Tesseract ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'ocr/tesseract.min.js'; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('load')); }; document.head.append(s); });
  async function ready() {
    if (worker) return worker;
    await lib();
    const dir = new URL('ocr', location.href).href;
    const w = await Tesseract.createWorker('kor', 1, { workerPath: dir + '/worker.min.js', corePath: dir, langPath: dir, workerBlobURL: false, cacheMethod: 'none', gzip: true });
    await w.setParameters({ tessedit_pageseg_mode: '11', preserve_interword_spaces: '1', user_defined_dpi: '300' });
    return worker = w;
  }
  // 흑백으로 바꾸고 크기를 맞춘다. 어두운 화면이면 뒤집는다.
  async function prep(file) {
    const url = URL.createObjectURL(file);
    try {
      const im = new Image(); im.src = url; await im.decode();
      const k = Math.min(1400 / im.naturalWidth, 5000 / im.naturalHeight), c = document.createElement('canvas');
      c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
      const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
      const d = x.getImageData(0, 0, c.width, c.height), a = d.data; let sum = 0;
      for (let i = 0; i < a.length; i += 4) { a[i] = .3 * a[i] + .59 * a[i + 1] + .11 * a[i + 2]; sum += a[i]; }
      const inv = sum / (a.length / 4) < 110;
      for (let i = 0; i < a.length; i += 4) a[i] = a[i + 1] = a[i + 2] = inv ? 255 - a[i] : a[i];
      x.putImageData(d, 0, 0); return c;
    } finally { URL.revokeObjectURL(url); }
  }
  // 떨어져 인식된 낱말을 같은 높이끼리 한 줄로 묶는다.
  function lines(blocks) {
    const W = (blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines)).map(l => ({ text: l.text.trim(), x: l.bbox.x0, y: (l.bbox.y0 + l.bbox.y1) / 2, h: l.bbox.y1 - l.bbox.y0 })).filter(l => l.text).sort((a, b) => a.y - b.y), R = [];
    for (const w of W) { const r = R.find(r => Math.abs(r.y - w.y) < Math.min(r.h, w.h) * .5); r ? r.w.push(w) : R.push({ y: w.y, h: w.h, w: [w] }); }
    return R.map(r => ({ y: r.y, text: r.w.sort((a, b) => a.x - b.x).map(w => w.text).join('  '), h: Math.max(...r.w.map(w => w.h)) }));
  }
  window.scan = {
    parse,
    async read(file, items, incomes) { const w = await ready(), c = await prep(file), r = await w.recognize(c, {}, { blocks: true, text: false }), l = lines(r.data.blocks); scan.last = l;
      // 확인할 수 있게 읽은 부분만 잘라 함께 돌려준다.
      return parse(l, items, incomes).map(o => {
        const y0 = Math.max(0, (o.ys ? o.ys[0] : 0) - 90), y1 = Math.min(c.height, o.ys ? o.ys[1] + 90 : c.width * .7), k = document.createElement('canvas');
        k.width = c.width; k.height = y1 - y0; k.getContext('2d').drawImage(c, 0, y0, c.width, y1 - y0, 0, 0, c.width, y1 - y0);
        return { ...o, crop: k.toDataURL('image/jpeg', .7) };
      }); },
    async end() { const w = worker; worker = null; await w?.terminate(); }
  };
})();
