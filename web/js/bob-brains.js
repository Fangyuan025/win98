/* bob-brains.js — how BOB decides. Pure functions only: a position goes in, a
   decision comes out. No DOM, no timers, no reaching into a game's internals,
   so every brain can be exam-tested in bulk outside the browser.
   House rule: a brain may only use what a person at the screen could know.
   Face-down cards are guessed (sampled), never read. */
"use strict";
W98.Brains = (() => {
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

  /* ================= Minesweeper: exact odds along the frontier =================
     cells: row-major [{open, n, flag}]. Returns p(mine) per cell (null = open). */
  function mineOdds(w, h, mines, cells) {
    const nb = (i) => { const x = i % w, y = (i / w) | 0, o = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if ((dx || dy) && nx >= 0 && ny >= 0 && nx < w && ny < h) o.push(ny * w + nx); } return o; };
    const odds = cells.map(c => c.open ? null : c.flag ? 1 : -1);
    const cons = [], touching = new Map();
    cells.forEach((c, i) => {
      if (!c.open || !c.n) return;
      const around = nb(i), hid = around.filter(j => !cells[j].open && !cells[j].flag);
      if (!hid.length) return;
      const k = cons.push({ hid, need: c.n - around.filter(j => cells[j].flag).length }) - 1;
      hid.forEach(j => { if (!touching.has(j)) touching.set(j, []); touching.get(j).push(k); });
    });
    const hidden = cells.map((c, i) => i).filter(i => !cells[i].open && !cells[i].flag);
    const left = mines - cells.filter(c => c.flag && !c.open).length;
    /* split the frontier into independent puzzles */
    const comps = [], seen = new Set();
    for (const s of touching.keys()) {
      if (seen.has(s)) continue;
      const q = [s], vs = []; seen.add(s);
      while (q.length) { const v = q.shift(); vs.push(v); for (const k of touching.get(v)) for (const u of cons[k].hid) if (!seen.has(u)) { seen.add(u); q.push(u); } }
      comps.push(vs);
    }
    let blown = false;
    const tables = comps.map(vs => {
      const idx = new Map(vs.map((v, i) => [v, i]));
      const cs = [...new Set(vs.flatMap(v => touching.get(v)))].map(k => ({ need: cons[k].need, open: cons[k].hid.length }));
      const map = [...new Set(vs.flatMap(v => touching.get(v)))]; const at = new Map(map.map((k, i) => [k, i]));
      const mine = new Uint8Array(vs.length), table = new Map(); let budget = 220000;
      const rec = (i, m) => {
        if (budget-- < 0) { blown = true; return; }
        if (i === vs.length) { let t = table.get(m); if (!t) table.set(m, t = { ways: 0, by: new Float64Array(vs.length) }); t.ways++; for (let q = 0; q < mine.length; q++) if (mine[q]) t.by[q]++; return; }
        const ks = touching.get(vs[i]);
        for (const bit of [0, 1]) {
          let ok = true;
          for (const k of ks) { const c = cs[at.get(k)]; c.open--; c.need -= bit; if (c.need < 0 || c.need > c.open) ok = false; }
          if (ok) { mine[i] = bit; rec(i + 1, m + bit); mine[i] = 0; }
          for (const k of ks) { const c = cs[at.get(k)]; c.open++; c.need += bit; }
          if (blown) return;
        }
      };
      rec(0, 0); void idx;
      return { vs, table };
    });
    const sea = hidden.filter(i => !touching.has(i));
    if (blown || tables.some(t => !t.table.size)) {        /* too tangled: eyeball it */
      for (const i of hidden) { const ks = touching.get(i); odds[i] = ks ? Math.max(...ks.map(k => cons[k].need / cons[k].hid.length)) : left / Math.max(1, hidden.length); }
      return odds;
    }
    /* weigh every combination by how many ways the open sea can hold the rest */
    const lc = (n, k) => { if (k < 0 || k > n) return -Infinity; let s = 0; for (let i = 0; i < k; i++) s += Math.log((n - i) / (i + 1)); return s; };
    const conv = (skip) => { let acc = new Map([[0, 1]]); tables.forEach((t, i) => { if (i === skip) return; const nx = new Map(); for (const [a, wa] of acc) for (const [m, e] of t.table) nx.set(a + m, (nx.get(a + m) || 0) + wa * e.ways); acc = nx; }); return acc; };
    const all = conv(-1); let base = -Infinity;
    for (const m of all.keys()) base = Math.max(base, lc(sea.length, left - m));
    const wt = (m) => Math.exp(lc(sea.length, left - m) - base);
    let total = 0, seaMines = 0;
    for (const [m, ways] of all) { total += ways * wt(m); seaMines += ways * wt(m) * (left - m); }
    if (!(total > 0)) { hidden.forEach(i => { odds[i] = left / hidden.length; }); return odds; }
    tables.forEach((t, ti) => {
      const rest = conv(ti), p = new Float64Array(t.vs.length);
      for (const [m, e] of t.table) for (const [r, wr] of rest) { const f = wr * wt(m + r); if (f) for (let q = 0; q < p.length; q++) p[q] += e.by[q] * f; }
      t.vs.forEach((v, q) => { odds[v] = p[q] / total; });
    });
    sea.forEach(i => { odds[i] = seaMines / total / sea.length; });
    return odds;
  }

  /* ================= Klondike: imagine the hidden cards, play it out, repeat =================
     id = (rank-1)*4 + suit; suits 1,2 are red. State: { tab:[{d:[ids],u:[ids]}], stock, waste, found:[n×4], draw }.
     Unknown cards are listed as null; each imagined deal fills them with the unseen ones. */
  const kR = (id) => (id >> 2) + 1, kRed = (id) => { const s = id & 3; return s === 1 || s === 2; };
  const kFits = (id, on) => kR(on) === kR(id) + 1 && kRed(on) !== kRed(id);
  const kClone = (s) => ({ tab: s.tab.map(c => ({ d: c.d.slice(), u: c.u.slice() })), stock: s.stock.slice(), waste: s.waste.slice(), found: s.found.slice(), draw: s.draw });
  const kHome = (s, id) => id != null && s.found[id & 3] === kR(id) - 1;
  function kMoves(s) {
    const out = [], w = s.waste.length ? s.waste[s.waste.length - 1] : null, tails = s.tab.map(c => c.u.length ? c.u[c.u.length - 1] : null);
    if (kHome(s, w)) out.push({ k: "wf" });
    tails.forEach((t, i) => { if (kHome(s, t)) out.push({ k: "tf", i }); });
    const kingWaits = (w != null && kR(w) === 13) || s.tab.some(c => c.d.length && c.u.length && kR(c.u[0]) === 13);
    let emptyDone = false;
    for (let j = 0; j < 7; j++) {
      const empty = !s.tab[j].u.length;
      if (empty && emptyDone) continue;
      if (empty) emptyDone = true;
      if (w != null && (empty ? kR(w) === 13 : kFits(w, tails[j]))) out.push({ k: "wt", j });
      for (let i = 0; i < 7; i++) {
        if (i === j) continue; const c = s.tab[i];
        for (let a = 0; a < c.u.length; a++) {
          const id = c.u[a];
          if (empty ? !(kR(id) === 13 && a === 0 && c.d.length) : !kFits(id, tails[j])) continue;
          if (a === 0 ? (c.d.length || kingWaits) : (kHome(s, c.u[a - 1]) || (w != null && kFits(w, c.u[a - 1])))) out.push({ k: "tt", i, a, j });
        }
      }
    }
    if (s.stock.length || s.waste.length) out.push({ k: "draw" });
    return out;
  }
  function kApply(s, m) {
    const flip = (c) => { if (!c.u.length && c.d.length) c.u.push(c.d.pop()); };
    if (m.k === "wf") s.found[s.waste.pop() & 3]++;
    else if (m.k === "tf") { s.found[s.tab[m.i].u.pop() & 3]++; flip(s.tab[m.i]); }
    else if (m.k === "wt") s.tab[m.j].u.push(s.waste.pop());
    else if (m.k === "tt") { s.tab[m.j].u.push(...s.tab[m.i].u.splice(m.a)); flip(s.tab[m.i]); }
    else if (s.stock.length) for (let n = Math.min(s.draw, s.stock.length); n > 0; n--) s.waste.push(s.stock.pop());
    else while (s.waste.length) s.stock.push(s.waste.pop());
    return s;
  }
  const kSig = (s) => s.tab.map(c => c.d.length + ":" + c.u.join(",")).sort().join("|") + "/" + s.stock.length + "/" + s.waste.length + "/" + s.found.join("");
  function kRollout(s) {
    let idle = 0;
    for (let n = 0; n < 260; n++) {
      if (s.found[0] + s.found[1] + s.found[2] + s.found[3] === 52) return 80;
      const ms = kMoves(s); if (!ms.length) break;
      let best = null, bs = -1;
      for (const m of ms) {
        let v;
        if (m.k === "draw") v = 1;
        else if (m.k === "wf" || m.k === "tf") { const id = m.k === "wf" ? s.waste[s.waste.length - 1] : s.tab[m.i].u[s.tab[m.i].u.length - 1]; const opp = kRed(id) ? Math.min(s.found[0], s.found[3]) : Math.min(s.found[1], s.found[2]); v = kR(id) <= opp + 2 ? 100 : (m.k === "tf" && s.tab[m.i].u.length === 1 && s.tab[m.i].d.length ? 82 : 40); }
        else if (m.k === "tt") v = m.a === 0 ? (s.tab[m.i].d.length ? 80 + s.tab[m.i].d.length : 20) : 30;
        else v = 60;
        v += Math.random() * 12;
        if (v > bs) { bs = v; best = m; }
      }
      if (best.k === "draw") { if (++idle > (s.stock.length + s.waste.length) / s.draw + 3) break; } else idle = 0;
      kApply(s, best);
    }
    return s.found.reduce((a, b) => a + b, 0) + (21 - s.tab.reduce((a, c) => a + c.d.length, 0)) * 0.6;
  }
  /* pick a move. opts: worlds (imagined deals), avoid (Set of signatures already visited) */
  function klondike(s, opts) {
    const worlds = (opts && opts.worlds) || 24, avoid = opts && opts.avoid;
    const seen = new Set([].concat(...s.tab.map(c => c.d.concat(c.u)), s.stock, s.waste).filter(v => v != null));
    for (let su = 0; su < 4; su++) for (let r = 1; r <= s.found[su]; r++) seen.add((r - 1) * 4 + su);
    const unseen = []; for (let i = 0; i < 52; i++) if (!seen.has(i)) unseen.push(i);
    let cands = kMoves(s).map(m => ({ m, sum: 0 }));
    if (avoid) cands = cands.filter(c => c.m.k === "draw" || c.m.k === "tf" || c.m.k === "wf" || (c.m.k === "tt" && c.m.a === 0 && s.tab[c.m.i].d.length) || !avoid.has(kSig(kApply(kClone(s), c.m))));
    if (cands.length <= 1) return { move: cands[0] ? cands[0].m : null, options: cands.length, edge: 99 };
    for (let n = 0; n < worlds; n++) {
      const deal = shuffle(unseen.slice()), base = kClone(s), fill = (a) => { for (let i = 0; i < a.length; i++) if (a[i] == null) a[i] = deal.pop(); };
      base.tab.forEach(c => fill(c.d)); fill(base.stock); fill(base.waste);
      for (const c of cands) c.sum += kRollout(kApply(kClone(base), c.m));
    }
    cands.sort((a, b) => b.sum - a.sum);
    return { move: cands[0].m, second: cands[1].m, options: cands.length, edge: (cands[0].sum - cands[1].sum) / worlds };
  }

  /* ================= FreeCell: a patient best-first search =================
     cards as ids like above. Returns a stepper: call run(ms) until done. */
  function freecell(start) {
    const key = (s) => s.cols.map(c => String.fromCharCode(...c.map(x => x + 40))).sort().join("~") + "!" + s.free.slice().sort((a, b) => a - b).join(",");
    const h = (s) => {
      let v = 0;
      for (let su = 0; su < 4; su++) v += (13 - s.found[su]) * 5;
      for (const c of s.cols) {
        let low = 99;
        for (let i = 0; i < c.length; i++) {
          if (kR(c[i]) > low) v += 2; else low = kR(c[i]);                      /* sits on something smaller */
          if (i && !kFits(c[i], c[i - 1])) v += 1;
          if (s.found[c[i] & 3] === kR(c[i]) - 1) v += (c.length - 1 - i) * 3;  /* the next card home is buried */
        }
        if (!c.length) v -= 5;
      }
      return v + s.free.length * 4;
    };
    const safe = (s, id) => { const r = kR(id); if (s.found[id & 3] !== r - 1) return false; return r <= 2 || r <= (kRed(id) ? Math.min(s.found[0], s.found[3]) : Math.min(s.found[1], s.found[2])) + 2; };
    const expand = (s) => {
      const out = [], empties = s.cols.filter(c => !c.length).length, slots = 4 - s.free.length;
      const nx = (fn, mv) => { const t = { cols: s.cols.map(c => c.slice()), free: s.free.slice(), found: s.found.slice() }; fn(t); out.push([t, mv]); };
      const forced = [];
      s.cols.forEach((c, i) => { const id = c[c.length - 1]; if (c.length && s.found[id & 3] === kR(id) - 1) forced.push([safe(s, id), (t) => { t.cols[i].pop(); t.found[id & 3]++; }, { id, n: 1, to: "found", suit: id & 3 }]); });
      s.free.forEach((id) => { if (s.found[id & 3] === kR(id) - 1) forced.push([safe(s, id), (t) => { t.free.splice(t.free.indexOf(id), 1); t.found[id & 3]++; }, { id, n: 1, to: "found", suit: id & 3 }]); });
      const sure = forced.find(f => f[0]);
      if (sure) { nx(sure[1], sure[2]); return out; }
      forced.forEach(f => nx(f[1], f[2]));
      const firstEmpty = s.cols.findIndex(c => !c.length);
      s.cols.forEach((c, i) => {
        if (!c.length) return;
        let run = 1; while (run < c.length && kFits(c[c.length - run], c[c.length - run - 1])) run++;
        s.cols.forEach((d, j) => {
          if (i === j) return;
          if (!d.length) { if (j !== firstEmpty) return; const cap = (slots + 1) * Math.pow(2, empties - 1); const n = Math.min(run, cap); if (n < c.length) nx(t => { t.cols[j].push(...t.cols[i].splice(-n)); }, { id: c[c.length - n], n, to: "col", j }); return; }
          const cap = (slots + 1) * Math.pow(2, empties);
          for (let n = Math.min(run, cap); n > 0; n--) if (kFits(c[c.length - n], d[d.length - 1])) { nx(t => { t.cols[j].push(...t.cols[i].splice(-n)); }, { id: c[c.length - n], n, to: "col", j }); break; }
        });
        if (slots) { const id = c[c.length - 1]; nx(t => { t.cols[i].pop(); t.free.push(id); }, { id, n: 1, to: "free" }); }
      });
      s.free.forEach((id) => s.cols.forEach((d, j) => { if (d.length ? kFits(id, d[d.length - 1]) : j === firstEmpty) nx(t => { t.free.splice(t.free.indexOf(id), 1); t.cols[j].push(id); }, { id, n: 1, to: "col", j }); }));
      return out;
    };
    const buckets = [], seen = new Set([key(start)]); let lowest = 0, nodes = 0, best = null, bestHome = -1, answer = null, dead = false;
    const push = (n) => { const f = Math.max(0, h(n.s) + (n.g >> 1)); (buckets[f] || (buckets[f] = [])).push(n); if (f < lowest) lowest = f; };
    push({ s: start, g: 0, prev: null, mv: null });
    const path = (n) => { const p = []; while (n && n.mv) { p.push(n.mv); n = n.prev; } return p.reverse(); };
    return {
      run(ms) {
        const t0 = Date.now();
        while (!answer && !dead) {
          while (lowest < buckets.length && !(buckets[lowest] && buckets[lowest].length)) lowest++;
          if (lowest >= buckets.length || nodes > 160000) { dead = true; break; }
          const n = buckets[lowest].pop(); nodes++;
          const home = n.s.found.reduce((a, b) => a + b, 0);
          if (home > bestHome) { bestHome = home; best = n; }
          if (home === 52) { answer = path(n); break; }
          for (const [t, mv] of expand(n.s)) { const k = key(t); if (!seen.has(k)) { seen.add(k); push({ s: t, g: n.g + 1, prev: n, mv }); } }
          if (!(nodes & 63) && Date.now() - t0 > ms) return { done: false, nodes };
        }
        return { done: true, solved: !!answer, plan: answer || path(best), home: answer ? 52 : bestHome, nodes };
      }
    };
  }

  /* ================= Spider: search a few moves deep, keep columns tidy =================
     cols: [[{v,s,up}]], hidden cards carry no v/s. */
  const SW = { done: 900, empty: 95, same: 9, mixed: 2, gap: 7, down: 60, clear: 60, king: 10 };   /* tuned over ~1000 deals */
  function spiderEval(cols, done) {
    let v = done * SW.done, empties = 0;
    for (const c of cols) {
      if (!c.length) { v += SW.empty * (empties++ ? 0.7 : 1); continue; }
      let down = 0;
      for (let i = 0; i < c.length; i++) {
        if (!c[i].up) { down++; continue; }
        if (!i || !c[i - 1].up) continue;
        v += c[i - 1].v !== c[i].v + 1 ? -SW.gap : c[i - 1].s === c[i].s ? SW.same : SW.mixed;
      }
      v += (down ? 0 : SW.clear) - down * SW.down;
      if (!down && c[0].v === 13) v += SW.king;
    }
    return v;
  }
  function spiderMoves(cols) {
    const out = []; let e0 = cols.findIndex(c => !c.length);
    cols.forEach((c, i) => {
      for (let a = c.length - 1; a >= 0; a--) {
        if (!c[a].up || (a < c.length - 1 && !(c[a].s === c[a + 1].s && c[a].v === c[a + 1].v + 1))) break;
        cols.forEach((d, j) => { if (i === j) return; if (d.length ? d[d.length - 1].v === c[a].v + 1 : (j === e0 && a > 0)) out.push({ i, a, j }); });
      }
    });
    return out;
  }
  function spiderApply(cols, m) {
    const nx = cols.slice(); nx[m.j] = cols[m.j].concat(cols[m.i].slice(m.a)); const src = cols[m.i].slice(0, m.a);
    if (src.length && !src[src.length - 1].up) src[src.length - 1] = { up: true, v: -9, s: "?" };   /* flips to who-knows */
    nx[m.i] = src; let done = 0; const t = nx[m.j];
    if (t.length >= 13) { const tail = t.slice(-13); if (tail.every((c, k) => c.up && c.s === tail[0].s && c.v === 13 - k)) { nx[m.j] = t.slice(0, -13); done = 1; const r = nx[m.j]; if (r.length && !r[r.length - 1].up) r[r.length - 1] = { up: true, v: -9, s: "?" }; } }
    return { cols: nx, done };
  }
  const spiderSig = (cols) => cols.map(c => c.map(x => x.up ? x.v + x.s : "#").join("")).join("|");
  /* returns a whole plan: carry it out until a new card turns up, then think again */
  function spider(cols, opts) {
    const o = opts || {}, base = spiderEval(cols, 0), local = new Set([spiderSig(cols)]);
    let beam = [{ cols, done: 0, path: [], v: base }], best = null;
    for (let depth = 1; depth <= (o.depth || 7); depth++) {
      const next = [];
      for (const b of beam) {
        for (const m of spiderMoves(b.cols)) {
          const r = spiderApply(b.cols, m), sig = spiderSig(r.cols);
          if (local.has(sig)) continue;
          local.add(sig);
          const done = b.done + r.done, n = { cols: r.cols, done, path: b.path.concat(m), v: spiderEval(r.cols, done) - depth * 1.2 };
          next.push(n); if (!best || n.v > best.v) best = n;
        }
      }
      next.sort((p, q) => q.v - p.v); beam = next.slice(0, o.beam || 36); if (!beam.length) break;
    }
    const good = best && best.v > base + 1;
    return { plan: good ? best.path : [], gain: best ? best.v - base : 0, any: spiderMoves(cols) };
  }

  /* ================= Hearts: deal the unseen cards to the others, play it out =================
     cards {r,s}; s: 0 clubs, 1 diamonds, 2 hearts, 3 spades. */
  const hv = (c) => c.r === 1 ? 14 : c.r, hQ = (c) => c.s === 3 && c.r === 12, hPts = (c) => c.s === 2 ? 1 : hQ(c) ? 13 : 0;
  const hRisk = (c) => hQ(c) ? 100 : c.s === 3 && hv(c) >= 13 ? 60 + hv(c) : c.s === 2 ? 20 + hv(c) : hv(c);
  function heartsLegal(hand, trick, broken, first) {
    if (!trick.length) {
      if (first) { const two = hand.filter(c => c.s === 0 && c.r === 2); if (two.length) return two; }
      if (!broken) { const n = hand.filter(c => c.s !== 2); if (n.length) return n; }
      return hand.slice();
    }
    const f = hand.filter(c => c.s === trick[0].c.s); if (f.length) return f;
    if (first) { const clean = hand.filter(c => !hPts(c)); if (clean.length) return clean; }
    return hand.slice();
  }
  function heartsPolicy(hand, trick, broken, first) {
    const legal = heartsLegal(hand, trick, broken, first), lo = (f) => legal.reduce((a, b) => f(b) < f(a) ? b : a);
    if (!trick.length) return lo(hRisk);
    const lead = trick[0].c.s; let win = trick[0].c; for (const t of trick) if (t.c.s === lead && hv(t.c) > hv(win)) win = t.c;
    if (legal[0].s !== lead) return lo(c => -hRisk(c));
    const under = legal.filter(c => hv(c) < hv(win)); if (under.length) return under.reduce((a, b) => hv(b) > hv(a) ? b : a);
    return trick.length === 3 && !trick.some(t => hPts(t.c)) ? lo(c => hQ(c) ? 99 : -hv(c)) : lo(hv);
  }
  function heartsPass(hand) {
    const by = [0, 1, 2, 3].map(s => hand.filter(c => c.s === s)), sp = by[3].length;
    const score = (c) => {
      const len = by[c.s].length;
      if (c.s === 3) return hv(c) < 12 ? -30 : sp >= 5 ? -5 : hQ(c) ? 95 : 70 + hv(c);  /* long spades guard the queen */
      if (c.s === 2) return hv(c) * 3.4 - (hv(c) <= 5 ? 20 : 0);
      return hv(c) * 2.4 + (len <= 3 ? (4 - len) * 9 : 0) - (hv(c) <= 4 ? 18 : 0);      /* voids are worth having */
    };
    return hand.map((c, i) => [score(c), i]).sort((a, b) => b[0] - a[0]).slice(0, 3).map(x => x[1]);
  }
  /* o: {hand, trick:[{p,c}], broken, first, played:[cards], voids:[{suit:true}×4], counts:[n×4]} → card */
  function hearts(o, worlds) {
    const legal = heartsLegal(o.hand, o.trick, o.broken, o.first);
    if (legal.length === 1) return { card: legal[0], edge: 99 };
    const id = (c) => c.s * 13 + c.r, gone = new Set([...o.hand, ...o.played, ...o.trick.map(t => t.c)].map(id)), unseen = [];
    for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++) if (!gone.has(s * 13 + r)) unseen.push({ r, s });
    const score = legal.map(c => ({ c, sum: 0 })), N = worlds || 36;
    for (let n = 0; n < N; n++) {
      let deal = null;
      for (let tries = 0; tries < 12 && !deal; tries++) {
        const h = [null, [], [], []], pool = shuffle(unseen.slice()).sort((a, b) => [1, 2, 3].filter(p => !(o.voids[p] || {})[a.s]).length - [1, 2, 3].filter(p => !(o.voids[p] || {})[b.s]).length);
        let ok = true;
        for (const c of pool) { const can = [1, 2, 3].filter(p => h[p].length < o.counts[p] && (tries > 8 || !(o.voids[p] || {})[c.s])); if (!can.length) { ok = false; break; } h[can[(Math.random() * can.length) | 0]].push(c); }
        if (ok) deal = h;
      }
      if (!deal) continue;
      for (const e of score) {
        const hs = [o.hand.filter(c => c !== e.c), deal[1].slice(), deal[2].slice(), deal[3].slice()], pts = [0, 0, 0, 0];
        let trick = o.trick.concat({ p: 0, c: e.c }), broken = o.broken || e.c.s === 2, first = o.first, turn = 1;
        for (;;) {
          while (trick.length < 4) { const c = heartsPolicy(hs[turn], trick, broken, first); hs[turn].splice(hs[turn].indexOf(c), 1); trick.push({ p: turn, c }); if (c.s === 2) broken = true; turn = (turn + 1) % 4; }
          let w = trick[0]; for (const t of trick) if (t.c.s === trick[0].c.s && hv(t.c) > hv(w.c)) w = t;
          pts[w.p] += trick.reduce((a, t) => a + hPts(t.c), 0); trick = []; first = false; turn = w.p;
          if (!hs[0].length) break;
        }
        const had = (o.points || 0) + pts[0];
        e.sum += had === 26 ? -8 : pts[0];
      }
    }
    score.sort((a, b) => a.sum - b.sum || hRisk(b.c) - hRisk(a.c));
    return { card: score[0].c, edge: (score[1].sum - score[0].sum) / N };
  }

  /* ================= Stackz: this piece and the next one ================= */
  const rot = (p) => p[0].map((_, c) => p.map(r => r[c]).reverse());
  function drops(g, piece) {
    const H = g.length, W = g[0].length, out = []; let shape = piece; const seen = new Set();
    for (let r = 0; r < 4; r++, shape = rot(shape)) {
      const k = JSON.stringify(shape.map(a => a.map(v => v ? 1 : 0))); if (seen.has(k)) continue; seen.add(k);
      for (let x = 0; x <= W - shape[0].length; x++) {
        const hit = (y) => shape.some((row, sy) => row.some((v, sx) => v && (y + sy >= H || g[y + sy][x + sx])));
        if (hit(0)) continue; let y = 0; while (!hit(y + 1)) y++;
        const n = g.map(a => a.slice()); shape.forEach((row, sy) => row.forEach((v, sx) => { if (v) n[y + sy][x + sx] = 1; }));
        const keep = n.filter(a => !a.every(v => v)), lines = H - keep.length; while (keep.length < H) keep.unshift(new Array(W).fill(0));
        out.push({ rot: r, x, g: keep, lines });
      }
    }
    return out;
  }
  function stackEval(g, lines) {
    const H = g.length, W = g[0].length, hs = []; let holes = 0;
    for (let x = 0; x < W; x++) { let y = 0; while (y < H && !g[y][x]) y++; hs.push(H - y); for (; y < H; y++) if (!g[y][x]) holes++; }
    let bump = 0; for (let x = 1; x < W; x++) bump += Math.abs(hs[x] - hs[x - 1]);
    return lines * 0.76 - hs.reduce((a, b) => a + b, 0) * 0.51 - holes * 0.55 - bump * 0.184 - (Math.max(...hs) > H * 0.7 ? 6 : 0);
  }
  function stackz(grid, piece, next) {
    let best = null;
    for (const d of drops(grid, piece)) {
      let v = stackEval(d.g, d.lines);
      if (next) { const f = drops(d.g, next); v = f.length ? Math.max(...f.map(e => stackEval(e.g, d.lines + e.lines))) : -999; }
      if (!best || v > best.v) best = { rot: d.rot, x: d.x, v };
    }
    return best;
  }

  /* ================= Worm: eat only if there is a way back out ================= */
  function worm(snake, dir, food, H, W) {
    const D = [[0, 1], [1, 0], [0, -1], [-1, 0]], id = (p) => p[0] * W + p[1], inside = (p) => p[0] > 0 && p[1] > 0 && p[0] < H - 1 && p[1] < W - 1;
    const bfs = (from, to, body) => {
      const block = new Set(body.map(id)), prev = new Map([[id(from), null]]), q = [from]; block.delete(id(to));
      while (q.length) { const p = q.shift(); if (id(p) === id(to)) { const path = []; let c = p; while (prev.get(id(c))) { path.push(c); c = prev.get(id(c)); } return path.reverse(); }
        for (const d of D) { const n = [p[0] + d[0], p[1] + d[1]]; if (inside(n) && !block.has(id(n)) && !prev.has(id(n))) { prev.set(id(n), p); q.push(n); } } }
      return null;
    };
    const head = snake[0], toward = (p) => [p[0] - head[0], p[1] - head[1]], back = (d) => d[0] === -dir[0] && d[1] === -dir[1];
    const p = bfs(head, food, snake);
    if (p && p.length && !back(toward(p[0]))) {
      const after = p.slice().reverse().concat(snake).slice(0, snake.length + 9), out = bfs(after[0], after[after.length - 1], after.slice(0, -1));
      if (out && out.length > 1) return toward(p[0]);
    }
    /* no safe meal: stretch out along whatever keeps the most room */
    let best = null;
    for (const d of D) {
      if (back(d)) continue; const n = [head[0] + d[0], head[1] + d[1]]; const body = snake;          /* the tail counts: it has not moved yet */
      if (!inside(n) || body.some(s => id(s) === id(n))) continue;
      const seen = new Set(body.map(id)); seen.add(id(n)); const q = [n]; let room = 0;
      while (q.length && room < 700) { const c = q.pop(); room++; for (const e of D) { const m = [c[0] + e[0], c[1] + e[1]]; if (inside(m) && !seen.has(id(m))) { seen.add(id(m)); q.push(m); } } }
      const tail = snake[snake.length - 1], v = room * 10 + (Math.abs(tail[0] - n[0]) + Math.abs(tail[1] - n[1])) * 0.5 + (d[0] === dir[0] && d[1] === dir[1] ? 0.4 : 0);
      if (!best || v > best.v) best = { v, d };
    }
    return best ? best.d : dir;
  }

  /* ================= Powder Hill: picture a few lines down the slope, pick one ================= */
  function ski(st, W) {
    const BOX = { tree: [11, 12], rock: [12, 8], stump: [9, 7], dog: [12, 10] };
    let best = null;
    for (const a of [-1, 0, 1]) for (const b of a ? [0, -a, a] : [0]) for (const t1 of a ? [4, 9, 15, 24] : [0]) {
      let x = st.x, dir = st.dir, v = -Math.abs(a) * 1.5; const air = st.state === "air" ? st.jumpT || 20 : 0;
      for (let t = 1; t <= 62; t++) {
        const k = t <= t1 ? a : t <= t1 * 2 ? b : 0;
        dir = k < 0 ? Math.max(-2, dir - 0.2) : k > 0 ? Math.min(2, dir + 0.2) : dir * 0.9;
        x = Math.max(8, Math.min(W - 8, x + dir * 2.6));
        if (t < air || t < (st.invuln || 0)) continue; let end = false;
        for (const o of st.objs) {
          const dy = Math.abs(o.y - st.v * t - 92), dx = Math.abs(o.x + (o.vx || 0) * t - x);
          if (o.type === "ramp") { if (dx < 14 && dy < 10) { v += 46 - t * 0.3; end = true; } }
          else { const [bx, by] = BOX[o.type] || [12, 12]; if (dx < bx + 5 && dy < by + 3) { v -= (o.type === "dog" ? 60 : 320) * (1 - t / 90) * (dx < bx + 1 && dy < by + 1 ? 1 : 0.35); if (dx < bx + 1 && dy < by + 1) end = true; } }
          if (end) break;
        }
        if (end) break;
      }
      v -= Math.abs(x - W / 2) * 0.05;
      if (!best || v > best.v) best = { v, key: a, risk: v < -60 };
    }
    return best;
  }

  /* ================= WallBall: watch where the atoms will be, not where they are ================= */
  function atomPaths(balls, solid, CS, T) {
    return balls.map(b => { let { x, y, vx, vy } = b; const p = [[x, y]]; for (let t = 0; t < T; t++) { if (solid(x + vx, y)) vx = -vx; if (solid(x, y + vy)) vy = -vy; x += vx; y += vy; p.push([x, y]); } return p; });
  }
  function wallTimes(grid, r, c, vert) {           /* how many ticks until each end lands */
    const H = grid.length, W = grid[0].length; let a = 0, b = 0;
    if (vert) { while (r - a - 1 >= 0 && !grid[r - a - 1][c]) a++; while (r + b + 1 < H && !grid[r + b + 1][c]) b++; }
    else { while (c - a - 1 >= 0 && !grid[r][c - a - 1]) a++; while (c + b + 1 < W && !grid[r][c + b + 1]) b++; }
    return [a, b];
  }
  function wallSafe(paths, r, c, vert, a, b, CS, from, slack) {
    const ticks = 2 * Math.max(a, b) + 4;
    for (let t = 0; t <= ticks; t++) {
      const g = Math.floor(t / 2) + 1, lo = Math.min(a, g), hi = Math.min(b, g);
      const x0 = (vert ? c : c - lo) * CS, x1 = (vert ? c + 1 : c + hi + 1) * CS, y0 = (vert ? r - lo : r) * CS, y1 = (vert ? r + hi + 1 : r + 1) * CS;
      for (const p of paths) { const q = p[Math.min(p.length - 1, from + t)]; if (Math.hypot(q[0] - Math.max(x0, Math.min(x1, q[0])), q[1] - Math.max(y0, Math.min(y1, q[1]))) < 6.5 + slack) return false; }
    }
    return true;
  }
  function wallball(st, CS) {
    const g = st.grid, H = g.length, W = g[0].length, solid = (x, y) => { const c = Math.floor(x / CS), r = Math.floor(y / CS); return c < 0 || r < 0 || c >= W || r >= H || g[r][c] === 1; };
    const paths = atomPaths(st.balls, solid, CS, 190); let best = null;
    const measure = (r, c, vert, a, b, at) => {
      const mark = Array.from({ length: H }, () => new Uint8Array(W)); for (let i = -a; i <= b; i++) { if (vert) mark[r + i][c] = 1; else mark[r][c + i] = 1; }
      let total = 0, per = 0;
      for (const p of paths) { const s0 = [Math.floor(p[at][1] / CS), Math.floor(p[at][0] / CS)]; if (s0[0] < 0 || s0[1] < 0 || s0[0] >= H || s0[1] >= W || g[s0[0]][s0[1]]) continue; if (mark[s0[0]][s0[1]] > 1) { per += sizes[mark[s0[0]][s0[1]]]; continue; }
        const q = [s0]; let n = 0; const tag = 2 + sizes.length % 250; sizes[tag] = 0; mark[s0[0]][s0[1]] = tag;
        while (q.length) { const [y, x] = q.pop(); n++; for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ny = y + dy, nx = x + dx; if (ny >= 0 && nx >= 0 && ny < H && nx < W && !g[ny][nx] && !mark[ny][nx]) { mark[ny][nx] = tag; q.push([ny, nx]); } } }
        sizes[tag] = n; total += n; per += n; }
      return total + per * 0.45;
    };
    let sizes = [];
    const spots = [];
    for (let i = 0; i < 90; i++) spots.push([(Math.random() * H) | 0, (Math.random() * W) | 0, i & 1]);
    for (const [r, c, vert] of spots) {
      if (g[r][c]) continue; const [a, b] = wallTimes(g, r, c, vert); if (a + b < 2) continue;
      let ok = 0, at = 0; for (let from = 22; from <= 82; from += 6) if (wallSafe(paths, r, c, vert, a, b, CS, from, 2)) { ok++; if (!at) at = from + 2 * Math.max(a, b); }
      if (!ok) continue; sizes = [0, 0]; const left = measure(r, c, vert, a, b, Math.min(188, at));
      const v = -left - (11 - ok) * 14; if (!best || v > best.v) best = { v, r, c, vert: !!vert, a, b, odds: ok / 11 };
    }
    return best;
  }
  function wallGo(st, CS, pick, lead) {              /* is this the moment to click? */
    const g = st.grid, H = g.length, W = g[0].length, solid = (x, y) => { const c = Math.floor(x / CS), r = Math.floor(y / CS); return c < 0 || r < 0 || c >= W || r >= H || g[r][c] === 1; };
    if (g[pick.r][pick.c]) return null; const [a, b] = wallTimes(g, pick.r, pick.c, pick.vert);
    return wallSafe(atomPaths(st.balls, solid, CS, 2 * Math.max(a, b) + 14), pick.r, pick.c, pick.vert, a, b, CS, lead || 1, 1.5);
  }

  /* ================= Dou Dizhu: deal out what he cannot see, play each idea to the end =================
     v: { hand:[ranks], seat, lord, last:{seat,m}|null, left:[n×3], played:[ranks everyone has seen],
          lordHas:[ranks of the turned-up cards not played yet], passed:[{t,n,r,seat}] }. Steps like freecell(). */
  function ddzWorlds(v, D) {
    const c = D.count(v.hand), gone = D.count(v.played), pool = []; const fixed = v.lord != null && v.lord !== v.seat ? v.lordHas || [] : [], fx = D.count(fixed);
    for (let r = D.LO; r <= D.BJ; r++) for (let n = (r >= D.SJ ? 1 : 4) - c[r] - gone[r] - fx[r]; n > 0; n--) pool.push(r);
    return () => {
      let best = null, bad = 99;
      for (let k = 0; k < 5 && bad > 0; k++) {                  /* prefer deals that explain why somebody passed */
        const p = shuffle(pool.slice()), hs = [0, 1, 2].map(s => s === v.seat ? c : null); let odd = 0;
        for (const s of [0, 1, 2]) if (s !== v.seat) { const own = s === v.lord ? fixed : []; hs[s] = D.count(own.concat(p.splice(0, v.left[s] - own.length))); }
        for (const q of v.passed || []) if (hs[q.seat]) for (let r = q.r + 1; r <= (q.t === "1" ? 14 : 13); r++) if (q.t === "1" ? hs[q.seat][r] === 1 : hs[q.seat][r] === 2) { odd++; break; }
        if (odd < bad) { bad = odd; best = hs; }
      }
      return best;
    };
  }
  function ddz(v) {
    const D = W98.Ddz, c = D.count(v.hand), world = ddzWorlds(v, D); let cands;
    if (v.last) cands = D.answers(c, v.last.m).concat(null);
    else cands = D.leads(c, true).map(m => ({ m, x: D.split(D.minus(c, m)).cost + m.r * 0.012 })).sort((a, b) => a.x - b.x).slice(0, 13).map(o => o.m);
    const now = cands.find(m => m && D.cards(m) === v.hand.length); if (now) return { run: () => ({ done: true, move: now, edge: 99, options: 1 }) };
    const list = cands.map(m => ({ m, sum: 0 })), friend = (s) => (s === v.lord) === (v.seat === v.lord); let n = 0;
    const most = list.length === 1 ? 0 : 150;
    return { run(ms) {
      const t0 = Date.now();
      while (n < most) {
        const w = world(); n++;
        for (const e of list) {
          const hs = w.slice(), left = v.left.slice(); let last = v.last, bombs = 0; if (e.m) { hs[v.seat] = D.minus(hs[v.seat], e.m); last = { seat: v.seat, m: e.m }; if (/[bR]/.test(e.m.t)) bombs++; }
          const r = D.finish(hs, v.lord, (v.seat + 1) % 3, last, 0.12); void left; e.sum += (friend(r.won) ? 1 : -1) * Math.pow(2, Math.min(3, bombs + r.bombs));
        }
        if (n === 24) { list.sort((a, b) => b.sum - a.sum); if (list.length > 6) list.length = 6; }        /* stop thinking about the silly ones */
        if (Date.now() - t0 > ms && n < most) return { done: false };
      }
      list.sort((a, b) => b.sum - a.sum); return { done: true, move: list[0].m, options: list.length, edge: list.length > 1 ? (list[0].sum - list[1].sum) / Math.max(1, n) : 99, hope: list[0].sum / Math.max(1, n) };
    } };
  }
  /* how often would he win if he took it? */
  function ddzBid(hand) {
    const D = W98.Ddz, rest = [], c = D.count(hand); for (let r = D.LO; r <= D.BJ; r++) for (let n = (r >= D.SJ ? 1 : 4) - c[r]; n > 0; n--) rest.push(r); let w = 0; const N = 160;
    for (let i = 0; i < N; i++) { const p = shuffle(rest.slice()); if (D.finish([D.count(hand.concat(p.slice(0, 3))), D.count(p.slice(3, 20)), D.count(p.slice(20))], 0, 0, null, 0.12).won === 0) w++; }
    return w / N;
  }

  /* ================= mazes: next cell on the shortest way there ================= */
  function route(map, sx, sy, goal) {
    const open = (x, y) => { const c = map[y] && map[y][x]; return c !== undefined && c !== "#" && c !== "=" && c !== "%"; }, k = (x, y) => y * 64 + x, prev = new Map([[k(sx, sy), null]]), q = [[sx, sy]];
    while (q.length) { const [x, y] = q.shift(); if (goal(x, y)) { const path = []; let c = [x, y]; while (c) { path.push(c); c = prev.get(k(c[0], c[1])); } return path.reverse(); }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (open(x + dx, y + dy) && !prev.has(k(x + dx, y + dy))) { prev.set(k(x + dx, y + dy), [x, y]); q.push([x + dx, y + dy]); } }
    return null;
  }

  return { mineOdds, klondike, kSig, kApply, kClone, kMoves, freecell, spider, SW, spiderSig, spiderApply, heartsLegal, heartsPolicy, heartsPass, hearts, stackz, stackDrops: drops, worm, ski, wallball, wallGo, atomPaths, route, ddz, ddzBid };
})();
