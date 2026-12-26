/* bob-skills.js — what BOB can do. Every skill follows the same rule: look with
   the eyes (what is on screen, or a game's read-only state hook), decide with
   bob-brains.js, act with the hand from Autopilot.kit. No skill may call a
   program's internals to change something. Results go to Mind.played()/note(),
   which is how one thing leads to the next. */
"use strict";
(() => {
  const K = W98.Autopilot.kit, B = W98.Brains, teach = W98.Autopilot.teach;
  const { L, Mind, rnd, pick, check, sleep, sleepReal, until, tired, say, trace, beat, moveTo, aim, press, release, click, dblclick, drag, hold, letGo, tap, type, enter, retype, readTime, wheel, read, open, raise, grow, closeWin, tend, dialog, answer, menu, button, label, topWin, ponder, mine } = K;
  const chance = Mind.chance;
  const kids = (w, sel) => [...w.el.querySelectorAll(sel)];
  /* leave most things closed, some things open, like anyone */
  const leave = async (w, p) => { if (w && !w.closed && mine.has(w) && chance(p == null ? 0.82 : p)) await closeWin(w); };
  const focusOn = async (w) => { if (topWin() !== w) { await tend(); if (!w.closed && topWin() !== w) await raise(w); } };
  const linger = (a, b) => sleep(rnd(a || 700, b || 1700));

  /* ================================ cards ================================ */
  const RK = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"], SU = ["♣", "♦", "♥", "♠"];
  const cid = (c) => (c.r - 1) * 4 + c.s, face = (id) => RK[(id >> 2) + 1] + SU[id & 3];
  const cardEl = (w, id, skipHome) => {
    const homes = skipHome ? kids(w, ".sol-slot.ace").map(s => s.style.left + "/" + s.style.top) : [];
    return kids(w, ".card").find(e => { const c = e.querySelector(".corner"); return c && c.textContent === face(id) && !homes.includes(e.style.left + "/" + e.style.top); });
  };
  const total = (f) => f.reduce((a, b) => a + (b.length != null ? b.length : b), 0);

  /* ---- Solitaire: remembers every card that came past, imagines the rest ---- */
  teach("solitaire", { minutes: 5, run: async () => {
    const w = await open("solitaire"); if (!w || !w._sol) return;
    for (let deal = 0; deal < 4; deal++) {
      const seen = new Set(), avoid = new Set(); let idle = 0, fumbles = 0, cheered = 0;
      const eye = () => { const s = w._sol.state(), un = (e) => e.c; s.waste.forEach(e => seen.add(cid(un(e))));
        const f = [0, 0, 0, 0]; s.found.forEach(p => { if (p.length) { const t = p[p.length - 1], c = t.c || t; f[c.s] = p.length; } });
        return { tab: s.tab.map(c => ({ d: c.filter(e => !e.up).map(() => null), u: c.filter(e => e.up).map(e => cid(e.c)) })), stock: s.stock.map(e => seen.has(cid(e.c)) ? cid(e.c) : null), waste: s.waste.map(e => cid(e.c)), found: f, draw: w._sol.draw() }; };
      let stuck = false;
      for (;;) {
        check(); await focusOn(w); const s = eye(); if (total(s.found) === 52) break; if (tired() && idle) break;
        const r = B.klondike(s, { worlds: 45, avoid }), m = r.move; if (!m) { stuck = true; break; }
        avoid.add(B.kSig(s));
        if (m.k === "draw") {
          if (++idle > (s.stock.length + s.waste.length) / s.draw + 2) { stuck = true; break; }
          const top = kids(w, ".sol-slot")[0], st = top.style, c = kids(w, ".card.facedown").find(e => e.style.left === st.left && e.style.top === st.top);
          await click(c || top, { quick: idle > 1 }); await sleep(rnd(260, 620)); continue;     /* a glance at the new card */
        }
        idle = 0; await ponder(r.edge < 0.5 && r.options > 2);
        const before = B.kSig(s), wasteTop = s.waste[s.waste.length - 1];
        const id = m.k === "wf" || m.k === "wt" ? wasteTop : m.k === "tf" ? s.tab[m.i].u[s.tab[m.i].u.length - 1] : s.tab[m.i].u[m.a], from = cardEl(w, id, true);
        if (from) {
          if (m.k === "wf" || m.k === "tf") {
            if (chance(0.7)) await dblclick(from); else { const aces = kids(w, ".sol-slot.ace"), st = w._sol.state().found; let k = st.findIndex(p => p.length && (p[p.length - 1].c || p[p.length - 1]).s === (id & 3)); if (k < 0) k = st.findIndex(p => !p.length); await drag(from, aces[k]); }
          } else { const t = s.tab[m.j].u, slots = kids(w, ".sol-slot:not(.ace)"), to = t.length ? cardEl(w, t[t.length - 1], true) : slots[slots.length - 7 + m.j]; if (to) await drag(from, to); }
        }
        if (B.kSig(eye()) === before) { if (++fumbles > 5) { stuck = true; break; } if (fumbles > 1) await grow(w); } else { fumbles = 0; const n = total(eye().found); if (n >= 26 && !cheered) { cheered = 1; say(L("this one might actually go", "這局搞不好會贏")); } }
        await sleep(rnd(90, 300));
      }
      const home = total(eye().found), won = home === 52;
      if (won) { say(Mind.played("solitaire", { won: true, score: 52, unit: L(" cards", " 張") })); await sleep(rnd(4500, 7500)); const cv = w.el.querySelector("canvas"); if (cv) await click(cv); await tend(); if (tired() || !Mind.again(true)) break; }
      else if (stuck) { await linger(700, 1500); say(Mind.played("solitaire", { won: false, score: home, unit: L(" cards", " 張") })); await linger(600, 1400); if (tired() || !Mind.again(false)) break; }
      else { Mind.played("solitaire", { score: home, unit: L(" cards", " 張") }); say(L("i'll finish this some other time", "這局下次再說")); break; }
      if (!await menu(w, "Game", "Deal")) break; await linger(500, 1000);
    }
    await linger(500, 1200); await leave(w);
  } });

  /* ---- FreeCell: stare at it first, then play the plan ---- */
  teach("freecell", { minutes: 6, run: async () => {
    const w = await open("freecell"); if (!w || !w._fc) return;
    for (let deal = 0; deal < 2; deal++) {
      const eye = () => { const s = w._fc.state(), f = [0, 0, 0, 0]; s.found.forEach(p => { if (p.length) f[p[p.length - 1].s] = p.length; }); return { cols: s.cols.map(c => c.map(cid)), free: s.free.filter(Boolean).map(cid), found: f }; };
      const sig = (s) => s.cols.map(c => c.join()).join("|") + "/" + s.free.slice().sort().join() + "/" + s.found.join();
      let gave = false, fumbles = 0;
      while (total(eye().found) < 52 && !gave) {
        check(); await focusOn(w);
        const brain = B.freecell(eye()); let r; say(total(eye().found) ? "" : L("hmm. let me look at this first", "嗯，先看清楚再動")); const t0 = performance.now(); let lap = 0;
        do { r = brain.run(14); await sleepReal(4); if (++lap % 26 === 5 && !K.turbo) { const cs = kids(w, ".card"); const c = cs[(Math.random() * cs.length) | 0]; const p = c && K.spotOn(c); if (p) await moveTo(p.x, p.y, 60); } } while (!r.done);
        if (performance.now() - t0 < 900) await ponder(true);
        if (!r.plan.length) { gave = true; break; }
        for (const m of r.plan) {
          check(); await focusOn(w); const s0 = sig(eye()), from = cardEl(w, m.id, true); if (!from) break;
          await sleep(rnd(60, 260));
          if (m.to === "free" && chance(0.75)) await dblclick(from);
          else {
            await click(from); await sleep(rnd(70, 200)); const st = w._fc.state(), slots = kids(w, ".sol-slot"); let to;
            if (m.to === "found") { let k = st.found.findIndex(p => p.length && p[p.length - 1].s === m.suit); if (k < 0) k = st.found.findIndex(p => !p.length); const pile = st.found[k]; to = (pile.length && kids(w, ".card").find(e => e.style.left === kids(w, ".sol-slot.ace")[k].style.left && e.style.top === kids(w, ".sol-slot.ace")[k].style.top)) || kids(w, ".sol-slot.ace")[k]; }
            else if (m.to === "free") to = slots[st.free.indexOf(null)];
            else { const d = st.cols[m.j]; to = d.length ? cardEl(w, cid(d[d.length - 1]), true) : slots[8 + m.j]; }
            if (!to || !await click(to)) break;
          }
          if (sig(eye()) === s0) { if (++fumbles > 6) gave = true; else if (fumbles > 1) await grow(w); break; }           /* that did not take: look again */
          fumbles = 0; if (chance(0.05)) await sleep(rnd(700, 1800));                   /* checking the plan */
          if (tired() && total(eye().found) < 30 && performance.now() > (r.stop = r.stop || performance.now() + 90000)) { gave = true; break; }
        }
      }
      const home = total(eye().found), won = home === 52;
      say(Mind.played("freecell", { won: won ? true : gave ? false : null, score: home, unit: L(" cards home", " 張回家") })); await linger(900, 1900); await tend();
      if (tired() || !Mind.again(won)) break; if (!await menu(w, "Game", "New Game")) break; await linger();
    }
    await leave(w);
  } });

  /* ---- Spider: plan a run, carry it out until a new card turns over ---- */
  teach("spider", { minutes: 6, run: async () => {
    const w = await open("spider"); if (!w || !w._spider) return;
    const st = () => w._spider.state(), cw = () => Math.max(66, ((w.body.clientWidth || 740) - 24) / 10);
    const cell = (i, a) => { const c = st().colsFull[i], y = 96 + c.slice(0, a).reduce((n, x) => n + (x.up ? 22 : 8), 0), left = 8 + i * cw(); return kids(w, ".card").find(e => Math.abs(parseFloat(e.style.left) - left) < 2 && Math.abs(parseFloat(e.style.top) - y) < 2 && !e.style.cursor.includes("pointer")); };
    const slot = (i) => kids(w, ".sol-slot")[i];
    const go = async (m) => { const s0 = st().moves; const a = cell(m.i, m.a); if (!a) return false; await click(a); await sleep(rnd(70, 190)); const d = st().colsFull[m.j]; const b = d.length ? cell(m.j, d.length - 1) : slot(m.j); if (!b) return false; await click(b); return st().moves > s0; };
    let runs = st().done, miss = 0;
    while (st().done < 8 && !tired() && miss < 5) {
      check(); await focusOn(w); const s = st(), r = B.spider(s.colsFull, { depth: 8, beam: 45 }), down = (c) => c.reduce((n, x) => n + x.filter(y => !y.up).length, 0);
      if (r.plan.length) {
        await ponder(r.plan.length > 3);
        const hid = down(s.colsFull); for (const m of r.plan) { if (!await go(m)) { miss++; trace("spider: refused " + JSON.stringify(m)); await grow(w); break; } miss = 0; if (down(st().colsFull) < hid || st().done > runs) break; await sleep(rnd(60, 240)); }
        if (st().done > runs) { runs = st().done; Mind.think("", ""); say(runs === 1 ? L("one whole suit. look at that", "收了一整套，看看") : L(runs + " suits down", "收了 " + runs + " 套")); await linger(400, 900); }
        continue;
      }
      if (!s.stock) break;
      let e; while ((e = st().colsFull.findIndex(c => !c.length)) >= 0) {                 /* the dealer wants every column filled */
        const cols = st().colsFull, i = cols.map((c, k) => [c.length, k]).sort((p, q) => q[0] - p[0])[0][1], c = cols[i]; if (c.length < 2) break; let a = c.length - 1; while (a > 1 && c[a - 1].up && c[a - 1].s === c[a].s && c[a - 1].v === c[a].v + 1) a--; if (!await go({ i, a, j: e })) break; }
      if (st().colsFull.some(c => !c.length)) break;
      await linger(400, 1100); const stock = kids(w, ".card.facedown").find(x => x.style.cursor.includes("pointer")); if (!stock || !await click(stock)) break; await sleep(rnd(400, 900));
    }
    trace("spider: end stock=" + st().stock + " cols=" + st().cols.join() + " miss=" + miss); const won = st().done === 8; say(Mind.played("spider", { won: won ? true : tired() ? null : false, score: st().done, unit: L(" suits", " 套") })); await linger(900, 2000); await tend(); await leave(w);
  } });

  /* ---- Hearts: counts cards, notices who is out of a suit, ducks ---- */
  teach("hearts", { minutes: 4, run: async () => {
    const w = await open("hearts"); if (!w || !w._hearts) return; const eye = () => w._hearts.state(); let hands = 0, sum = 0;
    const handEls = () => { const H = eye().hand || [], els = kids(w, ".card:not(.facedown)").slice(-H.length); return H.map((c, i) => els[i]); };
    while (!w.closed) {
      let played = [], voids = [{}, {}, {}, {}], had = 0; const memo = new Set(), start = eye().points[0];
      const watch = () => { const s = eye(), t = s.trick; t.forEach((x, i) => { const k = x.c.s + "/" + x.c.r; if (!memo.has(k)) { memo.add(k); played.push(x.c); } if (i && x.c.s !== t[0].c.s) voids[x.p][t[0].c.s] = true; }); return s; };
      if (eye().phase === "pass") {
        await linger(700, 1500); const give = B.heartsPass(eye().hand);
        for (const i of give) { await click(handEls()[i]); await sleep(rnd(140, 420)); }
        const b = w.el.querySelector(".h-pass"); if (b) await click(b); await sleep(rnd(400, 800));
      }
      for (;;) {                                                       /* one hand, trick by trick */
        const s = await until(() => { beat(); const q = watch(); return (q.phase === "play" && (q.turn === 0 && q.trick.length < 4 || !q.hand.length)) || dialog(/Score/) ? q : null; }, 9000, 70); if (!s || !s.hand.length || dialog(/Score/)) break;
        const r = B.hearts({ hand: s.hand, trick: s.trick.slice(), broken: s.broken, first: s.first, played, voids, counts: s.counts, points: s.points[0] }, 40);
        await sleep(rnd(120, 420)); await ponder(r.edge < 0.35);
        const n = s.hand.length; if (r.card.s === 3 && r.card.r === 12 && s.trick.length) say(L("here. you have her", "來，黑桃皇后送你"));
        await click(handEls()[s.hand.indexOf(r.card)]); await sleep(120); if (eye().hand.length === n) { trace("hearts: refused"); await click(handEls()[0]); }
        had = eye().points[0];
      }
      await until(() => dialog(/Score/), 4000); const pts = eye().points, me = pts[0], best = Math.min(...pts); hands++; sum += me; void start; void had;
      say(Mind.played("hearts", { won: me === best, score: me, unit: L(" points", " 分"), low: true }));
      const d = dialog(/Score/); if (d) await answer(d, "OK"); await sleep(400);
      if (tired() || hands >= 3 || !Mind.again(me === best)) break;
    }
    await leave(w, 0.9);
  } });

  /* ---- Dou Dizhu: bids on how often he would win, then plays every idea out in his head ---- */
  teach("doudizhu", { minutes: 6, run: async () => {
    const w = await open("doudizhu"); if (!w || !w._ddz) return; const D = W98.Ddz, st = () => w._ddz.state(), names = st().names, els = () => kids(w, ".ddz-mine"); let hands = 0, booms = 0, told = "";
    const btn = (n) => kids(w, ".ddz-btns button").find(b => !b.disabled && label(n)(b)), once = (k, t) => { if (told !== k) { told = k; say(t); } };
    /* pick exactly these ranks up: neighbours with one sweep, strays one by one */
    const pickUp = async (ranks) => {
      for (let tries = 0; tries < 4; tries++) {
        const s = st(), want = new Set(), need = ranks.slice(); s.hand.forEach((c, i) => { const k = need.indexOf(c.r); if (k >= 0) { need.splice(k, 1); want.add(i); } });
        const up = new Set(s.hand.map((c, i) => s.picked.includes(c) ? i : -1).filter(i => i >= 0)), flip = s.hand.map((_, i) => i).filter(i => want.has(i) !== up.has(i)); if (!flip.length) return true;
        for (let i = 0; i < flip.length;) {
          let j = i; while (j + 1 < flip.length && flip[j + 1] === flip[j] + 1) j++; const a = els()[flip[i]], b = els()[flip[j]]; if (!a || !b) break;
          if (j - i >= 2 && await aim(a)) { const q = K.spotOn(b); if (!q) break; press(); await sleep(rnd(50, 110)); await moveTo(q.x, q.y, 16, true); await sleep(rnd(40, 100)); release(); } else for (let k = i; k <= j; k++) { await click(els()[flip[k]], { quick: true }); await sleep(rnd(20, 110)); }
          await sleep(rnd(40, 160)); i = j + 1;
        }
      }
      return false;
    };
    for (;;) {
      check(); beat(); const s = st();
      if (s.phase === "over") {
        await sleep(rnd(500, 1100)); const r = s.result, ally = s.lord !== 0 && r.won && s.left[0]; hands++;
        say(ally ? L("thank you, " + names[3 - s.lord].toLowerCase(), "謝啦，" + names[3 - s.lord]) : Mind.played("doudizhu", { won: r.won, score: r.won ? r.points : null, unit: L(" points", " 分") })); if (ally) Mind.played("doudizhu", { won: true, score: r.points, unit: L(" points", " 分") });
        const d = await until(() => dialog(/Next Hand|下一局/), 4000), more = !tired() && hands < 5 && (chance(0.55) || Mind.again(r.won)); if (d) await answer(d, more ? "Next Hand" : "Close"); if (!more) break; booms = 0; told = ""; await sleep(500); continue;
      }
      if (s.phase === "idle") { if (!await menu(w, "Game", "New Game")) break; continue; }
      if (s.bombs > booms) { booms = s.bombs; if (s.last && s.last.seat !== 0) say(pick([L("of course " + names[s.last.seat].toLowerCase() + " has a bomb", "果然，" + names[s.last.seat] + " 有炸彈"), L("oh no", "完了")])); }
      if (s.turn !== 0 || !/bid|play/.test(s.phase)) { await sleepReal(130); continue; }
      await focusOn(w);
      if (s.phase === "bid") {
        await sleep(rnd(700, 1700)); const p = B.ddzBid(s.hand.map(c => c.r)); let n = p >= 0.5 ? 3 : p >= 0.44 ? 2 : p >= 0.39 ? 1 : 0; if (n <= s.high) n = 0; trace("ddz: bid " + n + " at " + Math.round(p * 100) + "%");
        if (n === 3) say(L("oh, i want this one", "這手牌我要了")); else if (!n && p < 0.25) say(L("no. absolutely not", "這牌不行")); await click(btn(n ? String(n) : "No bid")); await until(() => st().turn !== 0 || st().phase !== "bid", 2500); continue;
      }
      if (s.lord === 0 && !s.seen.length) { once("lord", L("me against both of you, then", "那就我一個打你們兩個")); await sleep(rnd(1100, 2200)); }
      const known = s.bottom.filter(b => !s.seen.includes(b)).map(b => b.r), foe = (a, b) => (a === s.lord) !== (b === s.lord);
      const brain = B.ddz({ hand: s.hand.map(c => c.r), seat: 0, lord: s.lord, last: s.last, left: s.left, played: s.seen.map(c => c.r), lordHas: known, passed: s.passes.filter(p => foe(p.seat, p.by) && (p.t === "1" || p.t === "2")) }); let r; do { r = brain.run(12); await sleepReal(4); } while (!r.done);
      if (r.options > 1) await ponder(r.edge < 0.12); else await sleep(rnd(150, 500)); if (r.hope < -0.8 && s.left[0] > 4) once("bad", L("this is not going well", "情況不妙"));
      const n0 = s.left[0];
      if (!r.move) { if (chance(0.85)) await click(btn("I Pass")); else await tap(w, "p"); }
      else {
        if (/[bR]/.test(r.move.t)) say(r.move.t === "R" ? L("goodbye", "再見了") : L("boom", "炸！")); else if (n0 === D.cards(r.move)) say(L("and that's all of them", "全部出完"));
        if (await pickUp(D.ranksOf(r.move))) { await sleep(rnd(80, 320)); const how = Math.random(); if (how < 0.7 || !(await aim(els()[0]))) await click(btn("Play Cards")); else if (how < 0.9) { press(2); await sleep(70); release(); } else await tap(w, "Enter"); }
      }
      if (!await until(() => { const q = st(); return q.turn !== 0 || q.phase === "over" || q.left[0] < n0; }, 1600, 60)) { trace("ddz: refused " + JSON.stringify(r.move) + " picked " + st().picked.map(c => c.r) + " of " + st().hand.map(c => c.r) + " turn " + st().turn); const hb = btn("I Pass"); if (hb) await click(hb); else { await click(btn("Hint")); await sleep(300); await click(btn("Play Cards")); } }
      booms = st().bombs;
    }
    await linger(500, 1200); await leave(w, 0.9);
  } });

  /* ---- Minesweeper: exact odds; flags as he goes; clicks the number when it is satisfied ---- */
  teach("mine", { minutes: 4, run: async () => {
    const w = await open("minesweeper"); if (!w || !w._mine) return;
    for (let round = 0; round < 5; round++) {
      const g = w._mine.state(); if (g.won || g.dead) { await click(w.el.querySelector(".mine-face")); await sleep(rnd(200, 500)); }
      const { w: W, h: H, mines } = w._mine.state(), at = (i) => w.el.querySelector(`.mcell[data-x="${i % W}"][data-y="${(i / W) | 0}"]`), flags = new Set();
      kids(w, ".mcell.hid").forEach(c => { if (c.style.backgroundImage) flags.add(+c.dataset.y * W + +c.dataset.x); });
      const look = () => kids(w, ".mcell").map((c, i) => ({ open: c.classList.contains("open"), n: c.classList.contains("open") ? parseInt(c.textContent, 10) || 0 : 0, flag: flags.has(i) }));
      const near = (i) => { const o = []; for (let y = -1; y < 2; y++) for (let x = -1; x < 2; x++) { const X = i % W + x, Y = ((i / W) | 0) + y; if ((x || y) && X >= 0 && Y >= 0 && X < W && Y < H) o.push(Y * W + X); } return o; };
      const far = (i) => { const r = at(i).getBoundingClientRect(), s = K.scr(), p = K.pos; return Math.hypot(r.left - s.left + 8 - p[0], r.top - s.top + 8 - p[1]) + rnd(0, 26); };
      let guess = 1;
      for (let step = 0; step < 900; step++) {
        check(); await focusOn(w); const m = w._mine.state(); if (m.won || m.dead) break; const c = look();
        if (!c.some(x => x.open)) { await click(at(chance(0.7) ? ((H / 2) | 0) * W + ((W / 2) | 0) + ((rnd(-2, 3)) | 0) : pick([0, W - 1, W * H - 1]))); await sleep(rnd(200, 450)); continue; }
        const p = B.mineOdds(W, H, mines, c), safe = [], sure = [], chord = [];
        p.forEach((v, i) => { if (v === null) return; if (v < 1e-9) safe.push(i); else if (v > 1 - 1e-9 && !flags.has(i)) sure.push(i); });
        c.forEach((x, i) => { if (!x.open || !x.n) return; const a = near(i), hid = a.filter(j => !c[j].open && !flags.has(j)); if (hid.length > 1 && a.filter(j => flags.has(j)).length === x.n && hid.every(j => p[j] < 1e-9)) chord.push(i); });
        const close = (a) => a.length ? a.reduce((x, y) => far(y) < far(x) ? y : x) : -1; const f = close(sure), o = close(safe), ch = close(chord);
        if (ch >= 0 && chance(0.8)) { await click(at(ch), { quick: true }); await sleep(rnd(90, 260)); }
        else if (f >= 0 && (o < 0 || (far(f) < far(o) + 30 && chance(0.62)))) { if (o < 0 && !safe.length && sure.length && c.filter(x => !x.open).length === mines) break; await click(at(f), { button: 2, quick: true }); flags.add(f); await sleep(rnd(70, 210)); }
        else if (o >= 0) { await click(at(o), { quick: true }); await sleep(rnd(90, 330)); if (chance(0.08)) await sleep(rnd(400, 1000)); }
        else {                                                         /* nothing certain: the good player's sigh */
          let b = -1; p.forEach((v, i) => { if (v !== null && !flags.has(i) && (b < 0 || v < p[b] - 1e-9 || (Math.abs(v - p[b]) < 1e-9 && chance(0.4)))) b = i; }); if (b < 0) break;
          const alt = p.map((v, i) => [v, i]).filter(x => x[0] !== null && x[1] !== b && !flags.has(x[1])).sort((x, y) => x[0] - y[0])[0]; guess *= 1 - p[b];
          if (p[b] > 0.3) say(p[b] > 0.45 ? pick([L("fifty-fifty. great", "五五波，太好了"), L("eeny, meeny...", "點啊點水缸…")]) : L("have to guess here", "這裡只能猜了"));
          if (alt && !K.turbo) { await aim(at(alt[1])); await sleep(rnd(300, 800)); } await aim(at(b)); await sleep(rnd(350, 1300)); await click(at(b)); await sleep(rnd(250, 500));
        }
      }
      const e = w._mine.state(); await sleep(e.won ? 700 : 900); say(Mind.played("mine", e.won ? { won: true, score: e.time, unit: L(" seconds", " 秒"), low: true } : { won: false })); await linger(900, 1900); await tend();
      if (tired() || !Mind.again(e.won)) break; if (!e.won && chance(0.5)) say(pick([L("one more", "再一局"), L("again.", "再來。")]));
    }
    await leave(w);
  } });

  /* ================================ arcade ================================ */
  /* the "play again?" box, answered according to how he feels */
  const rematch = async (won) => { const d = await until(() => dialog(/again\?|再.{0,6}嗎？/i), 2600); const yes = !tired() && Mind.again(won); if (d) { await answer(d, yes ? "Yes" : "No"); await sleep(350); } return !!d && yes; };

  teach("stackz", { minutes: 4, run: async () => {
    const w = await open("stackz"); if (!w || !w._stk) return; const st = () => w._stk.state();
    do {
      let n = 0, said = 0;
      while (st().state === "play" && !tired()) {
        check(); await focusOn(w); const s = st(), b = B.stackz(s.grid, s.piece, s.next); if (!b) break;
        await sleepReal(rnd(70, 260)); for (let r = 0; r < b.rot; r++) { await tap(w, "ArrowUp", rnd(35, 70)); await sleepReal(rnd(35, 90)); }
        for (let k = 0; k < 14; k++) { const d = b.x - st().px; if (!d || st().state !== "play") break; await tap(w, d > 0 ? "ArrowRight" : "ArrowLeft", rnd(30, 60)); await sleepReal(rnd(25, 70)); }
        await sleepReal(rnd(30, 130)); if (st().px === b.x) await tap(w, " ", rnd(40, 70)); else await tap(w, "ArrowDown", 60); await sleepReal(rnd(60, 160)); n++;
        if (st().lines >= said + 25) { said += 25; const q = { 25: L("25 lines. do not talk to me", "25 行了，別跟我說話"), 50: L("i can see the shapes with my eyes closed", "我閉著眼睛都看得到方塊"), 100: L("a hundred. A HUNDRED", "一百行。一百！") }[said]; if (q) say(q); }
      }
      const over = st().state === "over"; say(Mind.played("stackz", { won: null, score: st().lines, unit: L(" lines", " 行") })); await linger(500, 1200); if (!over) { await tap(w, "p"); break; }
    } while (await rematch(false));
    await leave(w, 0.9);
  } });

  teach("worm", { minutes: 3, run: async () => {
    const w = await open("worm"); if (!w || !w._worm) return; const st = () => w._worm.state(), KEY = { "0,1": "ArrowRight", "0,-1": "ArrowLeft", "1,0": "ArrowDown", "-1,0": "ArrowUp" };
    do {
      let head = "", bites = 0, food = "";
      while (st().state === "play" && !(tired() && bites > 12)) {
        check(); const s = st(), h = s.snake[0].join(); if (food && food !== s.food.join()) { bites++; if (bites === 20) say(L("he is very long now", "牠現在好長")); } food = s.food.join();
        if (h !== head) { head = h; const d = B.worm(s.snake, s.dir, s.food, 26, 40); if (d[0] !== s.dir[0] || d[1] !== s.dir[1]) { hold(w, KEY[d.join()]); letGo(KEY[d.join()]); } } beat(); await sleepReal(16);
      }
      const over = st().state === "over"; say(Mind.played("worm", { won: over ? false : null, score: st().score, unit: L(" points", " 分") })); await linger(400, 900); if (!over) { await tap(w, "p"); break; }
    } while (await rematch(false));
    await leave(w, 0.9);
  } });

  teach("ski", { minutes: 3, run: async () => {
    const w = await open("ski"); if (!w || !w._ski) return; const st = () => w._ski.state();
    do {
      let saw = false, far = 0, crashes = 0, was = "";
      while (!/over/.test(st().state) && !(tired() && far > 900)) {
        check(); const s = st(); far = s.dist; if (s.state === "crash" && was !== "crash" && ++crashes === 1) say(L("that tree came out of nowhere", "那棵樹突然冒出來")); was = s.state;
        if (s.monster && !saw) { saw = true; say(L("what is THAT", "那是什麼東西")); }
        if (s.state === "eaten") { K.letGoAll(); beat(); await sleepReal(200); continue; }
        const d = B.ski({ x: s.player.x, dir: s.player.dir, v: s.speed, objs: s.objs, state: s.state, jumpT: s.jumpT, invuln: s.invuln }, 420), key = d.key < 0 ? "ArrowLeft" : d.key > 0 ? "ArrowRight" : null;
        if (key !== "ArrowLeft") letGo("ArrowLeft"); if (key !== "ArrowRight") letGo("ArrowRight"); if (key) hold(w, key); if (saw && !d.risk) hold(w, "ArrowDown"); else letGo("ArrowDown");
        beat(); await sleepReal(rnd(42, 66));
      }
      K.letGoAll(); const over = st().state === "over"; say(Mind.played("ski", { won: null, score: Math.floor(st().dist), unit: L(" metres", " 公尺") })); await linger(500, 1200); if (!over) break;
    } while (await rematch(false));
    await leave(w, 0.9);
  } });

  /* ---- WallBall: picks a cut, then waits for the atoms to drift clear of it ---- */
  teach("wallball", { minutes: 4, run: async () => {
    const w = await open("wallball"); if (!w || !w._wb) return; const st = () => w._wb.state(), CS = w._wb.CS, cv = w.el.querySelector("canvas"); let top = 1;
    const to = (p) => { const r = cv.getBoundingClientRect(), s = K.scr(); return [r.left - s.left + (p.c + 0.5) * CS * r.width / cv.width, r.top - s.top + (p.r + 0.5) * CS * r.height / cv.height]; };
    for (;;) {
      check(); const s = st(); top = Math.max(top, s.level);
      if (s.state === "won") { { const q = { 1: L("easy", "簡單"), 3: L("more of them. fine", "變多了，沒差"), 5: L("who keeps adding these", "是誰一直加球"), 8: L("level eight. eight!", "第八關，八！"), 11: L("i may live here now", "我可能要住在這裡了") }[s.level]; if (q) say(q); } const d = await until(() => dialog(/atoms multiply/), 2500); if (d) await answer(d, "Next Level"); await sleep(400); if (tired()) break; continue; }
      if (s.state === "over") { say(Mind.played("wallball", { won: top > 2 ? true : false, score: top, unit: L(" levels", " 關") })); if (!await rematch(false)) { await leave(w, 0.9); return; } top = 1; continue; }
      if (s.state !== "play") { await sleep(300); continue; }
      if (tired() && s.pct < 20) break;
      await focusOn(w); await until(() => !st().building, 6000, 40); const p = B.wallball(st(), CS); if (!p) { await sleepReal(250); continue; }
      const [x, y] = to(p); await moveTo(x, y, 14); if (st().vertical !== p.vert) { await click(null, { button: 2, quick: true }); await sleepReal(rnd(60, 160)); }
      /* finger over the button, waiting for the gap */
      for (let k = 0; k < 90; k++) { check(); beat(); if (st().state !== "play") break; const go = B.wallGo(st(), CS, p, 2); if (go === null) break; if (go) { press(); release(); trace("cut"); break; } await sleepReal(30); }
      await sleepReal(rnd(120, 320));
    }
    say(Mind.played("wallball", { won: null, score: top, unit: L(" levels", " 關") })); await leave(w, 0.95);
  } });

  teach("pinball", { minutes: 3, run: async () => {
    const w = await open("pinball"); if (!w || !w._pb) return; const pb = w._pb;
    do {
      let up = { z: 0, "/": 0 }, launched = 0;
      while (!pb.over() && !(tired() && pb.ballsLeft() < 2)) {
        check(); beat(); const now = performance.now(), [x, y] = pb.ballAt(), v = pb.dbg();
        if (x > 315 && y > 400 && Math.abs(v.vy) < 1.5 && now - launched > 1200) { await sleep(rnd(250, 700)); const want = rnd(8, 16); hold(w, " "); await until(() => pb.dbg().charge >= want, 2500, 30); letGo(" "); launched = performance.now(); continue; }
        /* where will it be in a few frames? bat it just as it reaches the blade */
        const t = 3, fx = x + v.vx * t, fy = y + v.vy * t + 0.125 * t * t;
        for (const [k, a, b] of [["z", 84, 172], ["/", 160, 256]]) {
          if (up[k] && now > up[k]) { letGo(k); up[k] = 0; }
          if (!up[k] && v.vy > 0 && fy > 474 && fy < 528 && fx > a && fx < b) { hold(w, k); up[k] = now + rnd(120, 190); }
        }
        await sleepReal(14);
      }
      K.letGoAll(); say(Mind.played("pinball", { won: null, score: pb.score(), unit: "" })); await linger(500, 1200); if (!pb.over()) break;
    } while (await rematch(false));
    await leave(w, 0.9);
  } });

  /* ---- CORRIDOR: heads for the exit, deals with goo on the way, fetches a medkit when hurt ---- */
  teach("corridor", { minutes: 4, run: async () => {
    const w = await open("corridor"); if (!w || !w._fps) return; const fps = w._fps, st = () => fps.state(), norm = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const wall = (m, x, y) => { const c = m[y | 0] && m[y | 0][x | 0]; return c === undefined || c === "#" || c === "=" || c === "%"; };
    const clear = (m, x0, y0, x1, y1, r) => { const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 0.12), nx = -(y1 - y0) / (d || 1) * r, ny = (x1 - x0) / (d || 1) * r; for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n; if (wall(m, x + nx, y + ny) || wall(m, x - nx, y - ny)) return false; } return true; };
    const steer = (d) => { if (d > 0.05) { letGo("ArrowLeft"); hold(w, "ArrowRight"); } else if (d < -0.05) { letGo("ArrowRight"); hold(w, "ArrowLeft"); } else { letGo("ArrowLeft"); letGo("ArrowRight"); } }; let lv = 0, shot = 0, retries = 0, spooked = 0;
    for (;;) {
      check(); beat(); const s = st(), m = fps.map();
      if (s.won) { K.letGoAll(); say(Mind.played("corridor", { won: true, score: s.secs, unit: L(" seconds", " 秒"), low: true })); const d = await until(() => dialog(/escaped/i), 2500); if (d) await answer(d, "No"); break; }
      if (s.over) { K.letGoAll(); say(Mind.played("corridor", { won: false })); const d = await until(() => dialog(/hug/i), 2500), yes = retries++ < 2 && !tired(); if (d) await answer(d, yes ? "Yes" : "No"); if (!yes) break; await sleep(300); continue; }
      if (s.level !== lv) { lv = s.level; say(L("sublevel " + (lv + 1) + ". it smells worse", "地下 " + (lv + 1) + " 層，更臭了")); }
      const foe = s.foes.map(f => ({ f, d: Math.hypot(f.x - s.px, f.y - s.py) })).filter(o => o.d < 6.5 && clear(m, s.px, s.py, o.f.x, o.f.y, 0.02)).sort((a, b) => a.d - b.d)[0];
      if (foe && s.ammo > 0) {
        if (!spooked) { spooked = 1; say(L("GOO!", "黏液怪！")); } letGo("w"); const d = norm(Math.atan2(foe.f.y - s.py, foe.f.x - s.px) - s.ang); steer(Math.abs(d) < 0.07 ? 0 : d); if (foe.d < 1.6) hold(w, "s"); else letGo("s");
        if (Math.abs(d) < 0.1 + 0.18 / Math.max(1, foe.d) && performance.now() - shot > 230) { shot = performance.now() + rnd(0, 90); hold(w, " "); letGo(" "); } await sleepReal(34); continue;
      }
      letGo("s"); const sx = s.px | 0, sy = s.py | 0, want = s.hp < 45 ? "med" : s.ammo < 7 ? "ammo" : null, item = want && s.pickups.filter(p => p.kind === want);
      const path = (item && item.length && B.route(m, sx, sy, (x, y) => item.some(p => (p.x | 0) === x && (p.y | 0) === y))) || B.route(m, sx, sy, (x, y) => m[y][x] === "X"); if (!path) { K.letGoAll(); break; }
      let i = Math.min(1, path.length - 1); while (i + 1 < path.length && i < 6 && clear(m, s.px, s.py, path[i + 1][0] + 0.5, path[i + 1][1] + 0.5, 0.24)) i++;      /* as far down the hall as he can see */
      const d = norm(Math.atan2(path[i][1] + 0.5 - s.py, path[i][0] + 0.5 - s.px) - s.ang); steer(d); if (Math.abs(d) < 0.55) hold(w, "w"); else letGo("w"); await sleepReal(34);
    }
    K.letGoAll(); await linger(); await leave(w, 0.95);
  } });

  /* ---- Thunder Wing: holds the trigger, works the whole plane, respects mines ---- */
  teach("thunder", { minutes: 4, run: async () => {
    const w = await open("thunder"); if (!w || !w._thunder) return; const st = () => w._thunder.state(); let side = 1, swap = 0, lv = 1;
    const steer = (x, y) => { for (const [k, on] of [["ArrowLeft", x < 0], ["ArrowRight", x > 0], ["ArrowUp", y < 0], ["ArrowDown", y > 0]]) if (on) hold(w, k); else letGo(k); };
    for (;;) {
      check(); beat(); const s = st();
      if (s.state === "title") { await sleep(rnd(500, 1100)); await tap(w, " ", 80); await sleepReal(200); hold(w, " "); continue; }
      if (s.state === "over") { K.letGoAll(); say(Mind.played("thunder", { won: null, score: s.score, unit: "" })); if (!await rematch(false)) break; await sleep(300); lv = 1; hold(w, " "); continue; }
      if (s.state !== "play") { steer(0, 0); await sleepReal(120); continue; }
      if (tired() && !s.foes.some(f => f.kind === "boss")) { K.letGoAll(); await tap(w, "p"); say(Mind.played("thunder", { won: null, score: s.score, unit: "" })); break; }
      hold(w, " "); if (s.level > lv) { lv = s.level; say(lv === 2 ? L("level 2. ok. sit up straight", "第 2 關，坐直一點") : lv === 3 ? L("level 3. i forgot to blink", "第 3 關，我忘了眨眼") : L("level " + lv + ". my hand hurts", "第 " + lv + " 關，手好痠")); }
      const px = s.player.x, py = s.player.y, boss = s.foes.find(f => f.kind === "boss");
      const danger = (x, y, t0) => { let g = 0;
        for (const b of s.fireballs) { const v2 = b.vx * b.vx + b.vy * b.vy || 1, bx = b.x + b.vx * t0, by = b.y + b.vy * t0, t = Math.max(0, Math.min(26, ((x - bx) * b.vx + (y - by) * b.vy) / v2)), d = Math.hypot(bx + b.vx * t - x, by + b.vy * t - y); if (d < 25) g += (25 - d) * (34 - t); }
        for (const f of s.foes) { const d = Math.hypot(f.x - x, f.y - y); if (f.kind === "mine") { if (d < 92) g += (92 - d) * 7; } else if (f.kind === "boss") { if (d < 74) g += (74 - d) * 9; } else if (Math.abs(f.x - x) < f.r + 17 && f.y > y - 78 && f.y < y + 22) g += 420 - Math.abs(f.x - x) * 6; }
        return g; };
      let tx = px; const chip = s.drops.filter(d => (d.t !== "P" || s.power < 3) && d.y > 120).sort((a, b) => Math.abs(a.x - px) - Math.abs(b.x - px))[0];
      if (chip) tx = chip.x; else if (boss) { if (performance.now() - swap > (boss.phase > 2 ? 1100 : 2300)) { side = -side; swap = performance.now(); } tx = boss.x + 20 * side; } else { const f = s.foes.filter(f => f.y > -10 && f.y < py - 40 && f.kind !== "mine").sort((a, b) => Math.abs(a.x - px) - Math.abs(b.x - px) - (b.y - a.y) * 0.15)[0]; if (f) tx = f.x + (f.vx || 0) * 20; }
      let best = null; for (const dx of [-72, -48, -28, -12, 0, 12, 28, 48, 72]) for (const dy of [0, -34, 30]) { const x = px + dx, y = py + dy; if (x < 14 || x > 346 || y < 230 || y > 424) continue; const t = Math.max(Math.abs(dx), Math.abs(dy)) / 4, c = danger(x, y, t) * 3 + danger(px + dx / 2, py + dy / 2, t / 2) * 1.5 + Math.abs(x - tx) + Math.abs(y - (chip ? chip.y : 388)) * 0.45; if (!best || c < best.c) best = { c, x, y }; }
      if (s.bombs > 0 && danger(px, py, 0) > 520 && best.c > 900) { await tap(w, "b", 40); say(L("BOMB", "炸彈！")); }
      steer(Math.abs(best.x - px) > 5 ? best.x - px : 0, Math.abs(best.y - py) > 5 ? best.y - py : 0); await sleepReal(28);
    }
    K.letGoAll(); await linger(); await leave(w, 0.92);
  } });

  /* ================================ writing ================================ */
  const lastFrom = (log, who) => { const d = [...log.children].filter(x => x.querySelector("b") && x.querySelector("b").textContent === who + ": ").pop(); return d ? d.textContent.slice(who.length + 2) : ""; };
  const fileDialog = async (name) => {               /* Open / Save As, typed or picked */
    const d = await until(() => WM.wins.find(w => w.opts.noTaskbar && w.el.querySelector(".lv-icons")), 2500); if (!d) return false; await sleep(rnd(400, 900));
    const it = kids(d, ".lv-bigitem").find(e => e.textContent.trim() === name), ok = button(d, "Save") || button(d, "Open");
    if (it && button(d, "Open")) await dblclick(it); else { await retype(d.el.querySelector("input"), name); await click(ok); }
    await sleep(350); const q = dialog(/already exists/); if (q) await answer(q, "Yes"); return true;
  };
  teach("diary", { minutes: 3, run: async () => {
    const name = L("bob diary.txt", "BOB 的日記.txt"), path = FS.DOCS + "/" + name, w = await open("notepad"); if (!w) return; const ta = w.el.querySelector("textarea"); let kept = false;
    const old = FS.exists(path) ? FS.readFile(path) || "" : "";
    if (old && old.length < 9000 && !ta.value) { if (await menu(w, "File", "Open...")) { kept = await fileDialog(name); await sleep(500); await read(ta, 2600); ta.selectionStart = ta.selectionEnd = ta.value.length; ta.scrollTop = ta.scrollHeight; } }
    await click(ta); ta.selectionStart = ta.selectionEnd = ta.value.length; await type(ta, (ta.value ? "\n" : "") + Mind.diary()); await linger(900, 2200);
    if (old.length < 9000) { if (kept) await menu(w, "File", "Save"); else if (await menu(w, "File", "Save As...")) await fileDialog(name); await sleep(500); }
    await leave(w, 0.9);
  } });
  teach("wordpad", { minutes: 3, run: async () => { const w = await open("wordpad"); if (!w) return; const ed = w.el.querySelector(".wp-editor"); if (!ed) return; await click(ed); await type(ed, Mind.letter()); await linger(1200, 2600); say(L("i'll send it later", "晚點再寄")); await leave(w, 0.95); } });

  /* ================================ people ================================ */
  teach("mail", { minutes: 4, run: async (a) => {
    const w = await open("mail"); if (!w) return; await linger(400, 900); const m = Mind.recall();
    const list = () => kids(w, ".listview tr").slice(1), inbox = kids(w, ".tree-row").find(r => /^(Inbox|收件匣)/.test(r.textContent.trim())); if (inbox && !inbox.classList.contains("sel")) await click(inbox);
    const facts = (r) => { const c = [...r.children].map(x => x.textContent.trim()); return { from: c[0], subj: c[1] }; };
    let todo = list().map((r, i) => ({ i, f: facts(r), fresh: r.style.fontWeight === "700" })); todo = (a.from ? todo.filter(t => t.f.from.includes(a.from)) : todo.filter(t => t.fresh)).slice(0, 3); if (!todo.length) todo = list().map((r, i) => ({ i, f: facts(r) })).filter(t => !m.replied.includes(t.f.from + t.f.subj)).slice(0, 2);
    if (!todo.length) { say(L("nothing. nobody writes anymore", "沒信。現在都沒人寫信了")); await linger(); return leave(w); }
    for (const t of todo) {
      check(); const r = list()[t.i]; if (!r) break; await click(r); const pane = kids(w, ".sunken").pop(); await read(pane, 9000); Mind.note("mail", "mail", t.f);
      if (/amazing|ten people|\$\$\$|forward/i.test(pane.textContent)) say(pick([L("oh, aunt carol", "唉，Carol 阿姨"), L("i don't think this is real", "我覺得這是假的")]));
      const text = Mind.reply(t.f.from, t.f.subj), key = t.f.from + t.f.subj; if (!text || m.replied.includes(key) || tired() || !chance(a.from ? 1 : 0.7)) continue;
      const before = new Set(WM.wins); await click(kids(w, ".tool-btn").find(b => /Reply|回覆/.test(b.textContent))); const c = await until(() => WM.wins.find(x => !before.has(x)), 2000); if (!c) continue; mine.add(c); await sleep(rnd(400, 900));
      const ta = c.el.querySelector("textarea"); await click(ta); ta.setSelectionRange(0, 0); ta.scrollTop = 0; await type(ta, text); await linger(700, 1500); await click(button(c, "Send")); m.replied.push(key); Mind.remember(); await sleep(500); await tend();
      if (chance(0.6)) { await click(kids(w, ".tool-btn").find(b => /Send\/Recv|傳送/.test(b.textContent))); await sleep(700); await tend(); await until(() => dialog(/server/i), 20000, 300); await tend(); }
    }
    await leave(w);
  } });

  teach("chat", { minutes: 3, run: async (a) => {
    const w = await open("pal"); if (!w) return; await linger(400, 1000);
    const pals = kids(w, ".lv-item").filter(r => !r.style.color), row = pals.find(r => a.friend && r.textContent.includes(a.friend)) || pick(pals); if (!row) { say(L("nobody is on", "沒人在線上")); return leave(w); }
    const who = row.querySelector(".nm").textContent, before = new Set(WM.wins); await dblclick(row); const c = await until(() => WM.wins.find(x => x.title.startsWith(who)), 2200); if (!c) return leave(w); if (!before.has(c)) mine.add(c);
    const inp = c.el.querySelector("input"), log = c.el.querySelector(".sunken"); let mine1 = Mind.opener(who), said = "";
    for (let turn = 0; turn < 2 + Math.random() * 3; turn++) {
      check(); if (turn) await sleep(clamp(readTime(said), 500, 2400) + rnd(300, 1100)); await click(inp); await type(inp, mine1); if (chance(0.8)) await enter(inp); else await click(button(c, "Send"));
      const n = log.children.length; const got = await until(() => log.children.length > n && !/is typing/.test(log.lastChild.textContent) && log.lastChild.textContent.startsWith(who) && lastFrom(log, who), 7000, 160); if (!got) break; said = got; Mind.note("chat", "talk", { who, said });
      if (/carol/i.test(said)) Mind.follow("mail", L("ok, ok. aunt carol", "好啦好啦，Carol 阿姨"), { from: "Aunt Carol" }); if (/carol|dinner|yelling/i.test(said) && turn) { mine1 = Mind.answer(said); await click(inp); await type(inp, mine1); await enter(inp); break; } mine1 = Mind.answer(said); if (tired()) break;
    }
    await linger(900, 1900); await closeWin(c); await leave(w);
  } });

  teach("claude", { minutes: 3, run: async () => {
    const w = await open("claude98"); if (!w) return; const inp = w.el.querySelector("textarea.field"), send = button(w, "Send"); if (!inp || !send) return; let q = Mind.question();
    for (let i = 0; i < 2 + (chance(0.4) ? 1 : 0); i++) {
      check(); await click(inp); await type(inp, q); if (chance(0.6)) await enter(inp); else await click(send); Mind.note("claude", "asked", { what: q });
      let last = "", still = 0; await sleep(900); for (let t = 0; t < 90 && still < 6; t++) { check(); beat(); const now = w.body.textContent; still = now === last ? still + 1 : 0; last = now; await sleepReal(250); }       /* 28.8k takes what it takes */
      await sleep(rnd(1400, 3200)); if (tired()) break; q = /joke|fact|笑話/.test(q) ? pick([L("another", "講個笑話"), L("thank you", "謝謝")]) : i ? L("thank you", "謝謝") : Mind.question();
    }
    await leave(w, 0.75);
  } });

  teach("bbs", { minutes: 2, run: async () => {
    const w = await open("hyperterm"); if (!w) return; await menu(w, "File", "Connect: Midnight Tower BBS");
    await sleep(4600); for (const k of ["m", "1", "q", "f", "q", "g"]) { check(); await tap(w, k); await sleep(k === "1" || k === "f" ? rnd(3200, 5200) : rnd(1000, 2100)); if (tired()) break; } Mind.note("bbs", "did"); await tend(); await leave(w, 0.95);
  } });

  /* ================================ the web, and looking things up ================================ */
  const SITES = [["www.weather98.com", "the weather", "天氣"], ["www.web-times.com", "the news", "新聞"], ["www.duckydance.com", "dancing ducks", "跳舞的鴨子"], ["games.web98.net", "a games page", "遊戲網站"], ["www.y2kwatch.org", "the y2k people", "Y2K 那群人"], ["www.compumart.com", "computers i cannot afford", "我買不起的電腦"], ["midi.web98.net", "midi songs", "MIDI 音樂"], ["members.geosities.com/~stardust", "stardust's cat page", "StarDust 的貓網頁"], ["www.cool-corner.net/webring", "the webring", "網站環"]];
  teach("browse", { minutes: 4, run: async () => {
    const w = await open("ie"); if (!w) return; const m = Mind.recall(), page = () => w.el.querySelector(".ie-page"), body = () => w.el.querySelector(".ie-page .webpage"); await until(body, 14000, 250); await linger(500, 1200);
    const fresh = SITES.filter(s => !m.seenSites.includes(s[0])), plan = pick(fresh.length ? fresh : SITES);
    for (let hop = 0; hop < 4; hop++) {
      check(); await focusOn(w); const links = [...page().querySelectorAll("a")].filter(a => /^http:\/\//.test(a.getAttribute("href") || "") && K.spotOn(a)), was = body(); let seen = null;
      const want = hop ? null : links.find(a => a.getAttribute("href").includes(plan[0].replace("www.", "").split("/")[0]));
      if (!hop && !want) { seen = plan; const bar = w.el.querySelector(".addrbar input"); if (!bar) break; await retype(bar, "www." === plan[0].slice(0, 4) ? plan[0] : "http://" + plan[0] + (plan[0].includes("/") ? "/" : "")); await enter(bar); }
      else { const a = want || (links.length && pick(links)); if (!a) { const back = kids(w, ".tool-btn").find(b => /Back|上一頁/.test(b.textContent) && !b.disabled); if (!back) break; await click(back); } else { const h = a.getAttribute("href"); seen = SITES.find(s => h.includes(s[0].replace("www.", "").split("/")[0])) || null; await click(a); } }
      await until(() => body() && body() !== was, 9000, 150); await sleep(rnd(300, 800)); await read(page(), 11000); if (seen && !m.seenSites.includes(seen[0])) { m.seenSites.push(seen[0]); Mind.remember(); } if (seen) Mind.note("browse", "site", { title: L(seen[1], seen[2]) });
      if (tired() || (hop > 0 && chance(0.4))) break;
    }
    await leave(w, 0.7);
  } });
  teach("encarta", { minutes: 3, run: async () => {
    const w = await open("encarta"); if (!w) return; const m = Mind.recall(), rows = () => kids(w, ".tree-row"); await linger(400, 1000);
    for (let i = 0; i < 2; i++) { check(); const all = rows(), fresh = all.filter(r => !m.read.includes(r.textContent.trim())), r = pick(fresh.length ? fresh : all); if (!r) break; const title = r.textContent.trim(); await click(r); await sleep(rnd(300, 700)); await read(kids(w, ".sunken").pop(), 15000); m.read.push(title); Mind.remember(); Mind.note("encarta", "read", { title });
      Mind.follow(pick(["claude", "diary"]), L("still thinking about " + title.toLowerCase(), "還在想" + title + "的事"), {}, 0.3); if (tired() || chance(0.4)) break; }
    await leave(w);
  } });

  /* ================================ tinkering ================================ */
  teach("dos", { minutes: 2, run: async () => {
    const w = await open("dos"); if (!w) return; const f = w.el.querySelector("textarea"); if (!f) return; const scrn = w.el.querySelector(".dos-screen"); await click(scrn || f); f.focus({ preventScroll: true }); await sleep(300);
    const key = async (s) => { for (const c of s) { check(); beat(); f.dispatchEvent(new KeyboardEvent("keydown", { key: c, bubbles: true, cancelable: true })); await sleep(rnd(70, 170)); } };
    for (const c of pick([["ver", "dir", "mem"], ["dir", "cd windows", "dir /w", "cd \\"], ["ping dave-pc", "ipconfig"], ["mem", "vol", "tree"]])) {
      if (chance(0.16) && c.length > 2) { const o = c[1] + c[0] + c.slice(2); await key(o); await sleep(rnd(250, 700)); if (chance(0.5)) { for (let i = 0; i < o.length; i++) { f.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true })); await sleep(rnd(50, 90)); } } else { await enter(f); await sleep(rnd(900, 1500)); say(L("typed it wrong", "打錯了")); } }
      const n = w.body.textContent.length; await key(c); await enter(f); await sleep(700); await sleep(clamp(readTime(w.body.textContent.slice(n)), 700, 4200));
    }
    Mind.note("dos", "did"); await leave(w);
  } });
  teach("calc", { minutes: 1, run: async () => {
    const w = await open("calc"); if (!w) return; const q = Mind.sum(), b = (t) => kids(w, "button").find(x => x.textContent.trim() === t); const ce = b("C"); if (ce) await click(ce);
    for (const c of q.keys) { check(); const e = b(c); if (!e) return leave(w); await click(e, { quick: true }); await sleep(rnd(40, 190)); } await click(b("=")); await sleep(500); const d = w.el.querySelector("input, .calc-display, .sunken"), r = d ? (d.value || d.textContent).trim().replace(/\.$/, "") : ""; if (r) { say(q.say(r)); Mind.note("calc", "sum", { what: q.say(r) }); } await linger(1300, 2600); await leave(w);
  } });
  teach("explorer", { minutes: 2, run: async () => {
    const w = await open("explorer"); if (!w) return; for (let i = 0; i < 2 + Math.random() * 2; i++) { check(); const it = kids(w, ".lv-bigitem").filter(e => /My Documents|Program Files|WINDOWS|Windows|\(C:\)|我的文件/.test(e.textContent)); if (!it.length) break; const t = w.title; await dblclick(pick(it)); await until(() => w.title !== t, 1500); await sleep(rnd(900, 2200)); } Mind.note("explorer", "did"); await leave(w);
  } });
  teach("desktop", { minutes: 1.5, run: async () => {
    const ic = [...document.querySelectorAll("#desktop .dicon")].filter(d => ["fs:cool sites.txt", "mycomputer", "mydocs", "network"].includes(d.dataset.key) && K.spotOn(d)); if (!ic.length) return K.fidget(); const before = new Set(WM.wins); await dblclick(pick(ic)); const w = await until(() => WM.wins.find(x => !before.has(x)), 2600); if (!w) return; mine.add(w);
    const t = w.el.querySelector("textarea"); if (t) await read(t, 7000); else await linger(1800, 3800); await leave(w, 0.9);
  } });

  /* programs he has never studied: look first, try what looks harmless */
  const ODD = ["magnifier", "osk", "clipbook", "addrbook", "display", "datetime", "sounds", "themes", "mouse", "regional", "sysprops", "media", "cdplayer", "charmap", "slides", "megademo", "netmeet", "regedit", "deskpet", "calendar", "stickies", "surreal", "zipmaster", "spreadsheet", "netgrab", "defrag", "vscan", "scandisk", "pagecrafter", "sysmon", "writer", "chatterbox", "dialer", "help"];
  const HANDS_OFF = /delete|remove|clear|format|empty|uninstall|reset|purge|apply|save|restore|default|disconnect|shut|log ?off|publish|new|add|清除|移除|刪除|套用|儲存|還原|預設|重設|新增|發佈/i;
  let lastOdd = "";
  teach("explore", { minutes: 2, run: async (a) => {
    const id = a.app || pick(ODD.filter(x => x !== lastOdd && W98.Apps[x])); lastOdd = id; const w = await open(id); if (!w) return; await sleep(clamp(readTime(w.body.innerText) * 0.5, 900, 3200));
    const settings = /display|datetime|sounds|themes|mouse|regional|sysprops/.test(id), tabs = kids(w, ".tab");
    for (const t of tabs.slice(1, 3)) { await click(t); await sleep(rnd(700, 1700)); if (chance(0.4)) break; }
    if (!settings) {
      const ok = () => kids(w, "button.btn, button.tool-btn").filter(b => { const t = b.textContent.trim(); return !b.disabled && t && t.length < 22 && !HANDS_OFF.test(t) && !/^(OK|Cancel|Close|關閉|取消|確定)$/.test(t) && K.spotOn(b); });
      for (let i = 0; i < 2; i++) { const o = ok(); if (!o.length || w.closed) break; await click(pick(o)); await sleep(rnd(800, 2000)); await tend(); if (chance(0.45)) break; }
      const rows = kids(w, ".tree-row, .lv-item, .lv-bigitem").filter(r => K.spotOn(r)).slice(0, 12); if (rows.length && !w.closed) { await click(pick(rows)); await sleep(rnd(700, 1500)); }
    }
    const pane = !w.closed && kids(w, "div").filter(d => d.scrollHeight > d.clientHeight + 60 && d.clientHeight > 60).pop(); if (pane) await read(pane, 6000); else await linger(900, 2200);
    if (chance(0.35)) say(pick([L("so that's what that does", "原來是這樣用的"), L("no idea what that was", "完全不知道那是什麼"), L("neat", "有意思")])); Mind.note("explore", "did"); if (!w.closed) await leave(w, 0.95); await tend();
  } });

  /* ================================ making things ================================ */
  const ring = (x, y, r, n, a) => Array.from({ length: (n || 14) + 1 }, (_, i) => [x + Math.cos((a || 0) + i * 6.283 / (n || 14)) * r, y + Math.sin((a || 0) + i * 6.283 / (n || 14)) * r * 1.25]);
  const PICS = [
    { what: ["house", "房子"], s: [["#804000", [[.25, .85], [.25, .5], [.75, .5], [.75, .85], [.25, .85]]], ["#c00000", [[.2, .5], [.5, .22], [.8, .5]]], ["#804000", [[.45, .85], [.45, .66], [.55, .66], [.55, .85]]], ["#00c0c0", [[.3, .58], [.4, .58], [.4, .68], [.3, .68], [.3, .58]]], ["#808080", [[.62, .32], [.62, .2], [.68, .2], [.68, .38]]]] },
    { what: ["cat", "貓"], s: [["#000000", ring(.5, .5, .17)], ["#000000", [[.36, .39], [.35, .22], [.44, .31]]], ["#000000", [[.56, .31], [.65, .22], [.64, .39]]], ["#008000", ring(.44, .46, .018, 7)], ["#008000", ring(.56, .46, .018, 7)], ["#ff00ff", [[.48, .55], [.52, .55], [.5, .58], [.48, .55]]], ["#000000", [[.43, .57], [.26, .54]]], ["#000000", [[.43, .6], [.27, .63]]], ["#000000", [[.57, .57], [.74, .54]]], ["#000000", [[.57, .6], [.73, .63]]]] },
    { what: ["computer", "電腦"], s: [["#808080", [[.28, .2], [.72, .2], [.72, .6], [.28, .6], [.28, .2]]], ["#0000ff", [[.33, .26], [.67, .26], [.67, .54], [.33, .54], [.33, .26]]], ["#808080", [[.44, .6], [.42, .68], [.58, .68], [.56, .6]]], ["#808080", [[.24, .76], [.76, .76], [.8, .88], [.2, .88], [.24, .76]]], ["#000000", [[.4, .36], [.4, .4]]], ["#000000", [[.6, .36], [.6, .4]]], ["#000000", [[.42, .46], [.5, .5], [.58, .46]]]] },
    { what: ["boat", "船"], s: [["#0000ff", [[.05, .7], [.2, .66], [.35, .72], [.5, .66], [.65, .72], [.8, .66], [.95, .7]]], ["#804000", [[.35, .7], [.4, .8], [.6, .8], [.65, .7], [.35, .7]]], ["#000000", [[.5, .7], [.5, .38], [.63, .56], [.5, .58]]], ["#ffff00", ring(.85, .2, .06)]] },
    { what: ["flower", "花"], s: [["#008000", [[.5, .92], [.5, .52]]], ["#008000", [[.5, .75], [.38, .66]]], ["#008000", [[.5, .8], [.62, .7]]], ["#ff0000", ring(.5, .27, .05)], ["#ff0000", ring(.59, .37, .05)], ["#ff0000", ring(.55, .48, .05)], ["#ff0000", ring(.45, .48, .05)], ["#ff0000", ring(.41, .37, .05)], ["#ffff00", ring(.5, .38, .035, 9)]] }];
  const rgb = (h) => { const n = parseInt(h.slice(1), 16); return "rgb(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + ")"; };
  const nearest = (chips, h) => { const v = (s) => (s.match(/\d+/g) || [0, 0, 0]).slice(0, 3).map(Number), t = v(rgb(h)); return chips.map(c => [v(getComputedStyle(c).backgroundColor).reduce((a, x, i) => a + (x - t[i]) ** 2, 0), c]).sort((a, b) => a[0] - b[0])[0]; };
  teach("paint", { minutes: 3, run: async () => {
    const w = await open("paint", { fresh: true }); if (!w) return; const cv = w.el.querySelector("canvas"); if (!cv) return; const p = pick(PICS); say(L("i'm going to draw a " + p.what[0], "我要畫一" + (p.what[1] === "貓" ? "隻" : "個") + p.what[1])); await linger(400, 1000); const hold1 = cv.parentElement.getBoundingClientRect(); let col = "";
    for (const [c, pts] of p.s) {
      check(); if (c !== col) { const chip = nearest(kids(w, ".pc"), c); if (chip) await click(chip[1], { quick: true }); col = c; } const r = cv.getBoundingClientRect(), s = K.scr(), W = Math.min(r.right, hold1.right) - r.left, H = Math.min(r.bottom, hold1.bottom) - r.top, S = Math.min(W, H * 1.25), at = (q) => [r.left - s.left + W / 2 + (q[0] - .5) * S * .92, r.top - s.top + H / 2 + (q[1] - .53) * S * .8 * .92];
      const a = at(pts[0]); await moveTo(a[0], a[1], 18); press(); for (const q of pts.slice(1)) { const b = at(q), d = Math.hypot(b[0] - K.pos[0], b[1] - K.pos[1]); await K.glide(b[0] + rnd(-1.2, 1.2), b[1] + rnd(-1.2, 1.2), 60 + d * rnd(2.4, 4), true); } release(); await sleep(rnd(150, 600)); if (chance(0.12)) await sleep(rnd(700, 1600));
    }
    Mind.note("paint", "drew", { what: L(p.what[0], p.what[1]) }); await K.glide(K.pos[0] + 60, K.pos[1] + 50, 400); say(pick([L("museum quality", "可以進博物館了"), L("the ears are wrong. it's fine", "有點歪，沒關係"), L("that's going on the fridge", "這張要貼冰箱")])); await linger(1600, 3200); await leave(w, 0.85);
  } });
  teach("photogoo", { minutes: 1.5, run: async () => { const w = await open("photogoo"); if (!w) return; const cv = w.el.querySelector("canvas"); if (!cv) return; const r = cv.getBoundingClientRect(), s = K.scr(), at = (x, y) => [r.left - s.left + r.width * x, r.top - s.top + r.height * y]; await linger(); for (let i = 0; i < 4; i++) { const a = at(rnd(.3, .7), rnd(.3, .7)); await moveTo(a[0], a[1], 40); press(); for (let k = 0; k < 4; k++) await K.glide(K.pos[0] + rnd(-34, 34), K.pos[1] + rnd(-26, 26), rnd(160, 340)); release(); await sleep(rnd(300, 900)); } say(L("i'm sorry, whoever you are", "不管你是誰，對不起")); await linger(1200, 2400); await leave(w); } });
  teach("composer", { minutes: 1.5, run: async () => { const w = await open("composer"); if (!w) return; const cv = w.el.querySelector("canvas"), step = kids(w, "[data-step], .step, .seq-cell"); await linger(); for (let i = 0; i < 9; i++) { check(); if (step.length) await click(pick(step), { quick: true }); else if (cv) { const r = cv.getBoundingClientRect(), s = K.scr(); await moveTo(r.left - s.left + r.width * (0.12 + i * 0.09), r.top - s.top + r.height * rnd(.15, .85), 16); await click(null, { quick: true }); } await sleep(rnd(120, 420)); } const p = kids(w, "button").find(b => /▶|Play|播放/.test(b.textContent)); if (p) { await click(p); await sleep(rnd(5000, 8500)); } const x = kids(w, "button").find(b => /■|Stop|停止/.test(b.textContent)); if (x) await click(x); say(L("it's experimental", "這是實驗音樂")); await linger(); await leave(w, 0.95); } });
  teach("sndrec", { minutes: 1, run: async () => { const w = await open("sndrec"); if (!w) return; const b = (t) => kids(w, "button").find(x => x.textContent.trim() === t); if (b("⏺")) { await click(b("⏺")); await sleep(700); await tend(); } if (b("▶")) { await click(b("▶")); await sleep(rnd(1500, 2600)); } await leave(w, 0.95); } });

  /* ================================ resting ================================ */
  teach("tv", { minutes: 2, run: async () => { const w = await open("tv98"); if (!w) return; const b = (re) => kids(w, "button").find(x => re.test(x.textContent.trim())), pw = b(/^⏻$/); let quip = false; if (pw && !w._tv.power()) { await click(pw); await sleep(rnd(900, 1700)); } for (let i = 0; i < 6 && !tired(); i++) { const ch = kids(w, "button").filter(x => /CH|▲|▼|\+|-/.test(x.textContent.trim())); if (!ch.length) break; if (i) await click(pick(ch)); const k = w._tv.chan(); if (k === "weather" && i && !quip && (quip = true)) say(L("sunny. as if i was going out", "晴天，好像我會出門一樣")); await sleep(k === "static" ? rnd(700, 1500) : rnd(3500, 9000)); } if (pw && w._tv.power()) await click(pw); await leave(w, 0.95); } });
  teach("music", { minutes: 2, run: async () => { const w = await open("megaamp"); if (!w) return; const b = (t) => kids(w, "button").find(x => x.textContent.trim() === t), pl = b("▶"); if (pl) await click(pl); await sleep(rnd(1500, 3000)); const t = w.title; if (b("⏭") && chance(0.5)) { say(L("not this one", "不要這首")); await click(b("⏭")); } for (let i = 0; i < 4 && !tired(); i++) { await sleep(rnd(3500, 6500)); if (chance(0.5)) await K.glide(K.pos[0] + rnd(-40, 40), K.pos[1] + rnd(-20, 20), 400); } void t; if (b("■")) await click(b("■")); await leave(w, 0.95); } });          /* he always turns it off */
  teach("idle", { minutes: 0.6, run: async () => { for (let i = 0; i < 2 + Math.random() * 2; i++) { await K.fidget(); await sleep(rnd(900, 2600)); } } });
})();
