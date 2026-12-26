/* ddz-rules.js — the rules of Dou Dizhu (鬥地主) and how the table regulars play it.
   Pure functions, no DOM. The table (apps/doudizhu.js) uses it to judge plays and
   to run the two opponents; BOB's brain uses the same rules to imagine a hand
   being played out. Ranks: 3-10, 11 J, 12 Q, 13 K, 14 A, 15 the 2, 16/17 the jokers.
   A "combo" is { t, r, n, k }: type, lowest main rank, chain length, kicker ranks.
   Types: 1 2 3 = single, pair, triple; 31 32 = triple with a kicker / a pair;
   s ss = runs of singles / pairs; p p1 p2 = planes bare / with singles / with pairs;
   41 42 = four with two singles / two pairs; b = bomb; R = rocket. */
"use strict";
W98.Ddz = (() => {
  const LO = 3, ACE = 14, TWO = 15, SJ = 16, BJ = 17;
  const count = (ranks) => { const c = new Array(18).fill(0); for (const r of ranks) c[r]++; return c; };
  const size = (c) => c.reduce((a, b) => a + b, 0);
  const ranksOf = (m) => {                                /* every rank a combo uses, main cards first */
    const o = [], add = (r, n) => { while (n--) o.push(r); }, n = m.n || 1;
    if (m.t === "R") return [BJ, SJ];
    const w = m.t === "b" || m.t[0] === "4" ? 4 : m.t === "1" || m.t === "s" ? 1 : m.t === "2" || m.t === "ss" ? 2 : 3;
    for (let i = 0; i < n; i++) add(m.r + i, w);
    const kw = m.t === "32" || m.t === "p2" || m.t === "42" ? 2 : 1; (m.k || []).forEach(r => add(r, kw));
    return o;
  };
  const cards = (m) => ranksOf(m).length;
  const beats = (a, b) => a.t === "R" ? true : b.t === "R" ? false : a.t === "b" ? b.t !== "b" || a.r > b.r : a.t === b.t && (a.n || 1) === (b.n || 1) && a.r > b.r;

  /* all the things a set of cards could legally be (333444555777 is a plane two ways) */
  function classify(ranks) {
    const c = count(ranks), n = ranks.length, have = []; for (let r = LO; r <= BJ; r++) if (c[r]) have.push(r);
    const out = []; if (!n) return out; const lo = have[0], kinds = have.length;
    if (kinds === 1) { if (n === 1) out.push({ t: "1", r: lo, n: 1 }); if (n === 2) out.push({ t: "2", r: lo, n: 1 }); if (n === 3) out.push({ t: "3", r: lo, n: 1 }); if (n === 4) out.push({ t: "b", r: lo, n: 1 }); return out; }
    if (n === 2 && c[SJ] && c[BJ]) return [{ t: "R", r: SJ, n: 1 }];
    const seq = have.every((r, i) => r === lo + i) && have[kinds - 1] <= ACE, each = (w) => have.every(r => c[r] === w);
    if (seq && each(1) && kinds >= 5) out.push({ t: "s", r: lo, n: kinds });
    if (seq && each(2) && kinds >= 3) out.push({ t: "ss", r: lo, n: kinds });
    const rest = (r, L, w) => { const d = c.slice(); for (let i = 0; i < L; i++) d[r + i] -= w; const k = []; d.forEach((x, q) => { for (; x > 0; x--) k.push(q); }); return k; };
    const paired = (k) => { const p = []; for (let i = 0; i < k.length; i += 2) { if (k[i] !== k[i + 1]) return null; p.push(k[i]); } return p; };
    for (const [w, t, kw] of [[3, "", 0], [4, "1", 1], [5, "2", 2]]) {                  /* triples and planes */
      if (n % w) continue; const L = n / w; for (let r = ACE - (L > 1 ? L - 1 : -1); r >= LO; r--) { let ok = true; for (let i = 0; i < L; i++) if (!(c[r + i] >= 3)) { ok = false; break; } if (!ok) continue;
        const k = rest(r, L, 3), kk = kw === 2 ? paired(k) : k; if (!kk) continue; if (kw === 1 && L === 1 && k[0] === r) continue;
        out.push({ t: (L === 1 ? "3" : "p") + t, r, n: L, k: kw ? kk : undefined }); }
    }
    if (n === 6 || n === 8) for (let r = TWO; r >= LO; r--) if (c[r] === 4) { const k = rest(r, 1, 4), kk = n === 8 ? paired(k) : k; if (kk) out.push({ t: n === 6 ? "41" : "42", r, n: 1, k: kk }); }
    return out;
  }

  /* ---------- a hand as a set of plays: roughly, how many times must I get the lead? ---------- */
  function price(t, r, n) {
    if (t === "1") return r === BJ ? 0.1 : r === SJ ? 0.25 : r === TWO ? 0.5 : r === ACE ? 0.8 : 1.05 + (10 - r) * 0.012;
    if (t === "2") return r === TWO ? 0.35 : r === ACE ? 0.62 : r === 13 ? 0.82 : 1 + (10 - r) * 0.012;
    if (t === "3") return r >= ACE ? 0.05 : 0.42 + (10 - r) * 0.01;
    if (t === "s") return 0.92 - (n - 5) * 0.05 - r * 0.008; if (t === "ss") return 0.85 - (n - 3) * 0.07 - r * 0.008;
    if (t === "p") return 0.85 - n * 0.6; if (t === "b") return -0.75; return -0.95;
  }
  let memo = new Map();
  function split(c) {
    const key = c.join(""); const hit = memo.get(key); if (hit) return hit; if (memo.size > 240000) memo = new Map();
    let r = LO; while (r <= BJ && !c[r]) r++;
    let best; if (r > BJ) best = { cost: 0, list: [] };
    else {
      best = { cost: Infinity };
      const attempt = (t, n, w) => { const d = c.slice(); for (let i = 0; i < n; i++) d[r + i] -= w; const s = split(d), v = s.cost + price(t, r, n); if (v < best.cost - 1e-9) best = { cost: v, list: [{ t, r, n }, ...s.list] }; };
      if (r === SJ && c[BJ]) best = { cost: price("R"), list: [{ t: "R", r: SJ, n: 1 }] };
      else {
        const k = c[r]; attempt(k === 4 ? "b" : String(k), 1, k);
        if (r <= 10) { let L = 1; while (r + L <= ACE && c[r + L]) L++; for (let n = 5; n <= L; n++) attempt("s", n, 1); }
        if (k >= 2 && r <= 12) { let L = 1; while (r + L <= ACE && c[r + L] >= 2) L++; for (let n = 3; n <= L; n++) attempt("ss", n, 2); }
        if (k >= 3 && r <= 13) { let L = 1; while (r + L <= ACE && c[r + L] >= 3) L++; for (let n = 2; n <= L; n++) attempt("p", n, 3); }
        if (k === 4) attempt("3", 1, 3);
      }
    }
    memo.set(key, best); return best;
  }
  const minus = (c, m) => { const d = c.slice(); for (const r of ranksOf(m)) d[r]--; return d; };

  /* the least useful cards to throw in as kickers, not touching ranks already used */
  function kickers(c, need, w, ban) {
    const d = c.slice(); ban.forEach(r => { d[r] = 0; }); const pick = [], s = split(d).list;
    const loose = s.filter(m => (w === 1 ? m.t === "1" : m.t === "2") && m.r < TWO).map(m => m.r); for (const r of loose) { if (pick.length === need) break; pick.push(r); d[r] -= w; }
    if (w === 1) for (const m of s) { if (need - pick.length >= 2 && m.t === "2" && m.r < 13) { pick.push(m.r, m.r); d[m.r] -= 2; } }
    for (let r = LO; r <= BJ && pick.length < need; r++) while (d[r] >= w && pick.length < need && !(w === 1 && r >= SJ && c[SJ] && c[BJ])) { pick.push(r); d[r] -= w; }
    return pick.length === need ? pick.sort((a, b) => a - b) : null;
  }
  const withKick = (c, base, t) => { const w = t === "32" || t === "p2" || t === "42" ? 2 : 1, main = []; for (let i = 0; i < base.n; i++) main.push(base.r + i); const k = kickers(c, t[0] === "4" ? 2 : base.n, w, main); return k ? { t, r: base.r, n: base.n, k } : null; };

  /* every sensible answer to `last` (kickers chosen for you) */
  function answers(c, last) {
    const out = [], { t, r, n } = last, chain = (w, max) => { for (let q = r + 1; q + n - 1 <= max; q++) { let ok = true; for (let i = 0; i < n; i++) if (c[q + i] < w) { ok = false; break; } if (ok) yes(q); } }; let yes;
    if (t === "1") { yes = (q) => out.push({ t, r: q, n: 1 }); chain(1, BJ); } else if (t === "2") { yes = (q) => out.push({ t, r: q, n: 1 }); chain(2, TWO); }
    else if (t === "s") { yes = (q) => out.push({ t, r: q, n }); chain(1, ACE); } else if (t === "ss") { yes = (q) => out.push({ t, r: q, n }); chain(2, ACE); }
    else if (t[0] === "3" || t[0] === "p") { yes = (q) => { const m = t.length === 1 ? { t, r: q, n } : withKick(c, { r: q, n }, t); if (m) out.push(m); }; chain(3, n > 1 ? ACE : TWO); }
    else if (t[0] === "4") { yes = (q) => { const m = withKick(c, { r: q, n: 1 }, t); if (m) out.push(m); }; chain(4, TWO); }
    if (t !== "R") { for (let q = t === "b" ? r + 1 : LO; q <= TWO; q++) if (c[q] === 4) out.push({ t: "b", r: q, n: 1 }); if (c[SJ] && c[BJ]) out.push({ t: "R", r: SJ, n: 1 }); }
    return out;
  }
  /* things worth leading */
  function leads(c, wide) {
    const s = split(c).list, out = [], seen = new Set(), add = (m) => { if (!m) return; const k = m.t + m.r + "/" + m.n + "/" + (m.k || ""); if (!seen.has(k)) { seen.add(k); out.push(m); } };
    const whole = classify([].concat(...c.map((n, r) => new Array(n).fill(r)))); whole.forEach(add);
    for (const m of s) {
      if (m.t === "3" || m.t === "p") { add(withKick(c, m, m.t + "1")); add(withKick(c, m, m.t + "2")); add(m); }
      else { add(m); if (m.t === "b") { add(withKick(c, m, "41")); add(withKick(c, m, "42")); } }
    }
    if (wide) { for (let r = LO; r <= BJ; r++) { if (c[r]) add({ t: "1", r, n: 1 }); if (c[r] >= 2) add({ t: "2", r, n: 1 }); } }
    return out;
  }

  /* ---------- how a decent player chooses ----------
     v: { c, seat, lord, last: {seat, m} | null, left: [n,n,n] }  →  combo, or null to pass */
  function choose(v, wobble) {
    const { c, seat, lord, last, left } = v, next = (seat + 1) % 3, foe = (s) => (s === lord) !== (seat === lord), jig = () => wobble ? Math.random() * wobble : 0;
    const foes = [0, 1, 2].filter(s => s !== seat && foe(s)), low = Math.min(...foes.map(s => left[s])), mine = size(c), now = split(c).cost;
    const after = (m) => { const d = minus(c, m), s = split(d).cost; return size(d) === 0 ? -99 : s; };
    if (!last) {
      let best = null; const mateNext = seat !== lord && next !== lord;
      for (const m of leads(c)) {
        const s = after(m); if (s === -99) return m; let x = s + jig() + (m.t === "b" ? 0.9 : m.t === "R" ? 1.1 : 0); const z = cards(m);
        if (m.t[0] === "3" || m.t[0] === "p") x += m.r >= ACE ? 0.5 : m.r >= 13 ? 0.22 : 0;
        if (m.t === "1" && m.r >= TWO) x += 0.35; if (m.t === "2" && m.r >= ACE) x += 0.25;
        if (z === 1 && low === 1) x += (BJ + 1 - m.r) * 0.24; if (z === 2 && low === 2 && m.t === "2") x += (TWO + 1 - m.r) * 0.16;
        if (z > low) x -= 0.12; if (mateNext && left[next] === z && (z === 1 || z === 2)) x -= 2.2 - m.r * 0.05;
        if (s <= 0.12) x -= 0.6; x += m.r * 0.004;
        if (!best || x < best.x) best = { x, m };
      }
      return best.m;
    }
    const ms = answers(c, last.m), fromFoe = foe(last.seat); let gain;
    if (fromFoe) gain = low <= 2 ? 3 : low <= 5 ? 0.85 : low <= 9 ? 0.42 : 0.2;
    else gain = left[last.seat] <= 3 ? -99 : next === lord && last.m.r <= 10 && cards(last.m) <= 2 ? -0.3 : -0.92;
    let best = null;
    for (const m of ms) {
      const s = after(m); if (s === -99) return m; if (!fromFoe && (m.t === "b" || m.t === "R" || m.r >= TWO)) continue;
      let x = s + jig(); if (s <= 0.15) x -= 1.2; else if (s <= 1.12 && (m.t === "b" || m.t === "R")) x -= 1;
      if (fromFoe && low === 1 && m.t === "1") x -= m.r * 0.05; if (mine - cards(m) <= 2) x -= 0.25;
      if (!best || x < best.x) best = { x, m };
    }
    return best && best.x < now + gain ? best.m : null;
  }

  /* bidding by feel. Calibrated on 40,000 dealt hands: about 50%, 45% and 41% wins as landlord. */
  const FEEL = { 3: 4.4, 2: 5.5, 1: 6.6 };
  const bid = (ranks, high) => { const x = split(count(ranks)).cost + (Math.random() - 0.5) * 0.5; const want = x < FEEL[3] ? 3 : x < FEEL[2] ? 2 : x < FEEL[1] ? 1 : 0; return want > high ? want : 0; };

  /* play a hand out from any position; returns who went out and how many bombs flew */
  function finish(hs, lord, turn, last, wobble) {
    const left = hs.map(size); let bombs = 0, played = [0, 0, 0];
    for (let guard = 0; guard < 300; guard++) {
      if (last && last.seat === turn) last = null;
      const m = choose({ c: hs[turn], seat: turn, lord, last, left }, wobble);
      if (m) { hs[turn] = minus(hs[turn], m); left[turn] -= cards(m); played[turn]++; if (m.t === "b" || m.t === "R") bombs++; last = { seat: turn, m }; if (!left[turn]) return { won: turn, bombs, played }; }
      turn = (turn + 1) % 3;
    }
    return { won: lord, bombs, played };
  }
  return { LO, ACE, TWO, SJ, BJ, FEEL, count, size, ranksOf, cards, beats, classify, split, minus, answers, leads, choose, bid, finish };
})();
