/* doudizhu.js — Dou Dizhu (鬥地主, Fight the Landlord): the card game that ate every
   Chinese lunch break the year the online game rooms opened. One landlord, two
   farmers, three face-down cards and a lot of bombs. The rules and the regulars'
   play live in ddz-rules.js; this file is the table. */
"use strict";
W98.Apps = W98.Apps || {};
W98.Apps.doudizhu = {
  name: "Dou Dizhu", icon: "doudizhu", single: true,
  launch() {
    const D = W98.Ddz, T = W98.tr;
    const SUITS = ["♣", "♦", "♥", "♠"], FACE = { 11: "J", 12: "Q", 13: "K", 14: "A", 15: "2" };
    const NAMES = [Store.get("userName", "") || T("You"), "CoolDave", "StarDust"];     /* 1 plays after you, 2 before you */
    const face = (r) => FACE[r] || String(r);
    const byRank = (a, b) => b.r - a.r || b.s - a.s;

    let phase = "idle", hands = [[], [], []], bottom = [], lord = -1, turn = -1, starter = (Math.random() * 3) | 0;
    let bids = [null, null, null], high = 0, highSeat = -1, last = null, shown = [null, null, null], passed = [false, false, false];
    let sel = new Set(), seen = [], passes = [], bombs = 0, plays = [0, 0, 0], dealt = 0, result = null, hint = { key: "", i: -1 }, note = "", gen = 0, idleT = null, noteT = null;
    let counter = Store.get("ddzCounter", false);
    const stats = () => Store.get("ddz", { score: 0, hands: 0, won: 0, lordHands: 0, lordWon: 0, best: 0, streak: 0 });

    const felt = el("div", { class: "sol-felt" });
    const win = WM.create({
      title: "Dou Dizhu", icon: "doudizhu", appId: "doudizhu",
      width: 768, height: 570, minWidth: 720, minHeight: 530,
      statusbar: [{ text: "" }, { text: "", width: 170 }, { text: "", width: 150 }],
      menus: [
        { label: "Game", items: () => [
          { label: "New Game", accel: "F2", click: newHand },
          { label: "Hint", accel: "H", disabled: !myMove(), click: giveHint },
          "-",
          { label: "Statistics...", click: showStats },
          "-",
          { label: "Exit", click: () => win.close() }
        ]},
        { label: "View", items: () => [
          { label: "Card Counter", checked: counter, click: () => { counter = !counter; Store.set("ddzCounter", counter); render(); } }
        ]},
        { label: "Help", items: () => [
          { label: "How to Play", click: () => WM.msgbox({ title: "Dou Dizhu", icon: "info", width: 430,
            text: "Three players, one deck, both jokers. Bid 1, 2 or 3 for the right to be the landlord: he takes the three spare cards and leads, and the other two gang up on him. The first player with no cards left wins for his side.\n\nBeat the last play with the same kind of cards, only higher, or pass. When both others pass, you lead anything you like.\n\nCards rank 3 up to K, A, 2, small joker, big joker.\n\nClick cards to pick them up, or drag across several. Right-click plays them. Enter plays, P passes, H is a hint, Esc puts them down." }) },
          { label: "Combinations", click: () => WM.msgbox({ title: "Dou Dizhu", icon: "info", width: 430,
            text: "Single, pair, triple\nTriple with one card or with a pair:  777+4   777+44\nRun of five or more:  5 6 7 8 9   (no 2s, no jokers)\nRun of three or more pairs:  33 44 55\nPlane, two or more triples in a row:  888 999\nPlane with as many singles, or as many pairs:  888 999 + 3 5\nFour with two singles or two pairs:  6666 + 3 9   (not a bomb)\nBomb, four of a kind: beats anything but a higher bomb\nRocket, both jokers: beats everything\n\nEvery bomb or rocket doubles the stakes. So does a spring: winning before the other side has played a card." }) },
          "-",
          { label: "About Dou Dizhu", click: () => Dialogs.about("Dou Dizhu", "doudizhu", ["Fight the Landlord, for one person", "and two regulars who never leave."]) }
        ]}
      ],
      onResize: () => render(),
      onClose: () => { gen++; clearTimeout(idleT); clearTimeout(noteT); }
    });
    win.body.append(felt);

    /* ---------- noises ---------- */
    function boom(rocket) {
      const bus = Sound.audio && Sound.audio(); if (!bus) return; const ac = bus.ctx, t = ac.currentTime, dur = 0.7;
      const buf = ac.createBuffer(1, (ac.sampleRate * dur) | 0, ac.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2);
      const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), at = t + (rocket ? 0.42 : 0); src.buffer = buf; f.type = "lowpass"; f.frequency.setValueAtTime(1100, at); f.frequency.exponentialRampToValueAtTime(70, at + dur); g.gain.value = 0.2;
      src.connect(f); f.connect(g); g.connect(bus.master); src.start(at);
      if (rocket) { const o = ac.createOscillator(), h = ac.createGain(); o.type = "sawtooth"; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(1500, t + 0.42); h.gain.setValueAtTime(0.05, t); h.gain.linearRampToValueAtTime(0.0001, t + 0.44); o.connect(h); h.connect(bus.master); o.start(t); o.stop(t + 0.46); }
    }
    function shout(text, big) {
      const e = el("div", { class: "ddz-shout", style: `font-size:${big ? 54 : 30}px;color:${big ? "#ffe040" : "#fff"}`, text });
      felt.append(e); if (e.animate) e.animate([{ opacity: 0, transform: "translate(-50%,-50%) scale(.4)" }, { opacity: 1, transform: "translate(-50%,-50%) scale(1.15)", offset: 0.25 }, { opacity: 1, transform: "translate(-50%,-50%) scale(1)", offset: 0.75 }, { opacity: 0, transform: "translate(-50%,-50%) scale(1)" }], { duration: big ? 1300 : 900 });
      if (big && felt.animate) felt.animate([0, 7, -6, 5, -4, 2, 0].map((x, i) => ({ transform: `translate(${x}px,${i % 2 ? -x / 2 : x / 2}px)` })), { duration: 420 });
      setTimeout(() => e.remove(), big ? 1280 : 880);
    }

    /* ---------- a hand, start to finish ---------- */
    const later = (ms, fn) => { const g = gen; setTimeout(() => { if (g === gen && !win.closed) fn(); }, ms); };
    const myMove = () => phase === "play" && turn === 0;
    function tell(t, ms) { note = t; clearTimeout(noteT); if (ms) noteT = setTimeout(() => { note = ""; if (!win.closed) render(); }, ms); }
    function newHand() {
      gen++; const deck = []; for (let r = D.LO; r <= D.TWO; r++) for (let s = 0; s < 4; s++) deck.push({ r, s }); deck.push({ r: D.SJ, s: 0 }, { r: D.BJ, s: 2 });
      for (let i = deck.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [deck[i], deck[j]] = [deck[j], deck[i]]; }
      hands = [deck.slice(0, 17), deck.slice(17, 34), deck.slice(34, 51)]; bottom = deck.slice(51);
      lord = -1; turn = -1; bids = [null, null, null]; high = 0; highSeat = -1; last = null; shown = [null, null, null]; passed = [false, false, false]; sel.clear(); seen = []; passes = []; bombs = 0; plays = [0, 0, 0]; result = null; hint = { key: "", i: -1 }; note = "";
      phase = "deal"; dealt = 0; const step = () => { dealt++; if (dealt % 3 === 1) Sound.play("click"); if (dealt < 17) { render(); later(42, step); } else { hands.forEach(h => h.sort(byRank)); phase = "bid"; turn = starter; render(); promptBid(); } }; step();
    }
    function promptBid() { if (turn === 0) { tell(""); render(); return; } later(650 + Math.random() * 700, () => bid(turn, D.bid(hands[turn].map(c => c.r), high))); }
    function bid(seat, n) {
      if (phase !== "bid" || seat !== turn) return; if (n && n <= high) n = 0;
      bids[seat] = n; if (n) { high = n; highSeat = seat; Sound.play("ding"); } else Sound.play("click");
      if (high === 3 || bids.every(b => b !== null)) {
        if (!high) { tell("Nobody wants it. Dealing again."); render(); later(1500, () => { starter = (starter + 1) % 3; newHand(); }); return; }
        turn = -1; render(); later(700, () => { lord = highSeat; hands[lord] = hands[lord].concat(bottom).sort(byRank); phase = "play"; turn = lord; bids = [null, null, null]; if (lord === 0) bottom.forEach(c => sel.add(c)); shout(lord === 0 ? "You are the landlord" : NAMES[lord] + T(" is the landlord")); render(); if (lord === 0) later(1200, () => { if (!plays[0]) { sel.clear(); render(); } }); next(); });
        return;
      }
      turn = (turn + 1) % 3; render(); promptBid();
    }
    /* whose move is it, and are they the machine's? */
    function next() {
      clearTimeout(idleT); if (last && last.seat === turn) last = null; if (!last) passed = [false, false, false];
      shown[turn] = null; passed[turn] = false; render();
      if (turn === 0) { const g = gen; if (last && !D.answers(D.count(hands[0].map(c => c.r)), last.m).length) tell("Nothing of yours beats that."); else tell(""); render(); idleT = setTimeout(() => { if (g === gen && myMove() && !win.closed) { tell(T("StarDust: hurry up, the flowers are wilting"), 5000); render(); } }, 25000); return; }
      const seat = turn; later(700 + Math.random() * 800 + (last && last.m.t.length > 1 ? 250 : 0), () => {
        const m = D.choose({ c: D.count(hands[seat].map(c => c.r)), seat, lord, last, left: hands.map(h => h.length) }, 0.18);
        if (!m) return pass(seat); const need = D.ranksOf(m), pool = hands[seat].slice(), cards = need.map(r => pool.splice(pool.findIndex(c => c.r === r), 1)[0]); put(seat, m, cards);
      });
    }
    function pass(seat) { if (phase !== "play" || seat !== turn || !last) return; passed[seat] = true; shown[seat] = null; passes.push({ seat, by: last.seat, t: last.m.t, r: last.m.r, n: last.m.n }); if (seat === 0) { sel.clear(); tell(""); } Sound.play("click"); turn = (turn + 1) % 3; next(); }
    function put(seat, m, cards) {
      hands[seat] = hands[seat].filter(c => !cards.includes(c)); seen.push(...cards); last = { seat, m }; shown[seat] = { m, cards }; passed[seat] = false; plays[seat]++; if (seat === 0) { sel.clear(); tell(""); hint = { key: "", i: -1 }; }
      const big = m.t === "b" || m.t === "R"; if (big) { bombs++; boom(m.t === "R"); } else Sound.play("click");
      render(); if (big) shout(m.t === "R" ? "ROCKET!" : "BOMB!", true); else if (m.t[0] === "p") shout("PLANE"); else if (m.t === "s" && m.n > 6) shout("LONG RUN");
      if (!hands[seat].length) return over(seat); if (hands[seat].length <= 2 && !big) later(260, () => Sound.play("warn"));
      turn = -1; later(big ? 700 : 60, () => { turn = (seat + 1) % 3; next(); });      /* nobody's turn until the dust settles */
    }
    function over(seat) {
      clearTimeout(idleT); const lordWon = seat === lord, others = [0, 1, 2].filter(s => s !== lord), spring = lordWon ? others.every(s => !plays[s]) : plays[lord] <= 1;
      const stake = high * Math.pow(2, bombs + (spring ? 1 : 0)), won = (lord === 0) === lordWon, points = (won ? 1 : -1) * stake * (lord === 0 ? 2 : 1), st = stats();
      st.hands++; st.score += points; if (won) st.won++; if (lord === 0) { st.lordHands++; if (won) st.lordWon++; } st.best = Math.max(st.best, points); st.streak = won ? Math.max(1, st.streak + 1) : Math.min(-1, st.streak - 1); Store.set("ddz", st);
      starter = seat; turn = -1; phase = "over"; result = { won, points, spring, lordWon, stake }; tell(""); render(); if (spring) shout("SPRING!", true); const g = gen; later(spring ? 1500 : 900, () => { Sound.play(won ? "tada" : "warn"); if (g === gen) scoreBox(); });
    }
    function scoreBox() {
      const r = result, dw = WM.create({ title: r.won ? "You win!" : "You lose.", icon: "doudizhu", width: 300, height: 0, resizable: false, minimizable: false, maximizable: false, noTaskbar: true, center: true }); dw.el.style.height = "auto";
      const g = el("div", { style: "display:grid;grid-template-columns:1fr auto;gap:5px 18px;padding:14px 18px 6px" }), row = (a, b, bold) => g.append(el(bold ? "b" : "span", { text: a }), el(bold ? "b" : "span", { text: b }));
      row(r.lordWon ? "The landlord wins" : "The farmers win", r.lordWon ? NAMES[lord] : NAMES.filter((_, i) => i !== lord).join(" + ")); row("Winning bid", String(high)); if (bombs) row("Bombs and rockets", "×" + Math.pow(2, bombs)); if (r.spring) row("Spring", "×2"); if (lord === 0) row("You were the landlord", "×2"); row("This hand", (r.points > 0 ? "+" : "") + r.points, true); row("Total score", String(stats().score), true);
      const b = el("div", { class: "msgbox-btns" }), again = el("button", { class: "btn default", text: "Next Hand" }), no = el("button", { class: "btn", text: "Close" });
      again.addEventListener("click", () => { dw.close(true); if (!win.closed) newHand(); }); no.addEventListener("click", () => dw.close(true)); b.append(again, no); dw.body.append(g, b); setTimeout(() => again.focus(), 50);
    }
    function showStats() {
      const s = stats(), pc = (a, b) => b ? Math.round(100 * a / b) + "%" : "-";
      WM.msgbox({ title: "Dou Dizhu", icon: "info", text: T("Hands played: ") + s.hands + "\n" + T("Won: ") + s.won + " (" + pc(s.won, s.hands) + ")\n" + T("As landlord: ") + s.lordWon + " / " + s.lordHands + " (" + pc(s.lordWon, s.lordHands) + ")\n" + T("Best hand: ") + "+" + s.best + "\n" + T("Total: ") + s.score });
    }

    /* ---------- your side of the table ---------- */
    function playSel() {
      if (!myMove()) return; const cards = hands[0].filter(c => sel.has(c)); if (!cards.length) { tell("Pick some cards first.", 1800); render(); return; }
      const all = D.classify(cards.map(c => c.r)), m = last ? all.find(x => D.beats(x, last.m)) : all[0];
      if (!m) { Sound.play("warn"); tell(all.length ? "That does not beat what is on the table." : "That is not a combination.", 2200); render(); return; }
      cards.sort((a, b) => cards.filter(c => c.r === b.r).length - cards.filter(c => c.r === a.r).length || a.r - b.r); put(0, m, cards);
    }
    function giveHint() {
      if (!myMove()) return; const c = D.count(hands[0].map(x => x.r)), key = hands[0].length + "/" + (last ? last.seat + last.m.t + last.m.r : ""); let opts = last ? D.answers(c, last.m) : D.leads(c);
      if (!opts.length) { tell("Nothing of yours beats that.", 2000); render(); return; }
      const v = (m) => D.split(D.minus(c, m)).cost + m.r * 0.01 + (/[bR]/.test(m.t) ? 1 : 0); opts = opts.map(m => [v(m), m]).sort((a, b) => a[0] - b[0]).map(x => x[1]); if (!last) { const best = D.choose({ c, seat: 0, lord, last: null, left: hands.map(h => h.length) }); opts = [best, ...opts.filter(m => JSON.stringify(m) !== JSON.stringify(best))]; }
      hint = hint.key === key ? { key, i: (hint.i + 1) % opts.length } : { key, i: 0 }; const need = D.ranksOf(opts[hint.i]), pool = hands[0].slice(); sel.clear(); need.forEach(r => sel.add(pool.splice(pool.findIndex(x => x.r === r), 1)[0])); Sound.play("click"); render();
    }
    /* click a card, or sweep across several */
    felt.addEventListener("mousedown", (e) => {
      const at = (t) => t && t.closest && t.closest(".ddz-mine") ? +t.closest(".ddz-mine").dataset.i : -1, from = at(e.target); if (from < 0 || e.button !== 0 || !/bid|play/.test(phase)) return; e.preventDefault(); let to = from;
      const paint = () => $$(".ddz-mine", felt).forEach(n => n.classList.toggle("ddz-sweep", +n.dataset.i >= Math.min(from, to) && +n.dataset.i <= Math.max(from, to)));
      const mm = (ev) => { const i = at(ev.target); if (i >= 0 && i !== to) { to = i; paint(); } }, mu = () => { window.removeEventListener("mousemove", mm); window.removeEventListener("mouseup", mu); hands[0].slice(Math.min(from, to), Math.max(from, to) + 1).forEach(c => sel.has(c) ? sel.delete(c) : sel.add(c)); Sound.play("click"); render(); };
      paint(); window.addEventListener("mousemove", mm); window.addEventListener("mouseup", mu);
    });
    felt.addEventListener("contextmenu", (e) => { if (myMove() && sel.size) { e.preventDefault(); e.stopPropagation(); playSel(); } });

    /* ---------- drawing the table ---------- */
    function cardEl(c, w) {
      const joker = c.r >= D.SJ, red = joker ? c.r === D.BJ : c.s === 1 || c.s === 2, d = el("div", { class: "card " + (red ? "red" : "black") }), small = w && w < 60;
      if (w) { d.style.width = w + "px"; d.style.height = Math.round(w * 1.35) + "px"; }
      if (joker) { d.append(el("div", { class: "corner ddz-joker" }, "JOKER")); if (!small) d.append(el("div", { class: "big" }, red ? "★" : "☆")); return d; }
      d.append(el("div", { class: "corner" }, face(c.r), el("small", {}, SUITS[c.s]))); if (!small) d.append(c.r > 10 && c.r < 14 ? el("div", { class: "courtbox" }, face(c.r) + SUITS[c.s]) : el("div", { class: "big" }, SUITS[c.s])); return d;
    }
    const back = (w) => { const d = el("div", { class: "card facedown" }); d.style.width = w + "px"; d.style.height = Math.round(w * 1.35) + "px"; return d; };
    function row(cards, x, y, w, step, align) { const total = (cards.length - 1) * step + w, x0 = align === "r" ? x - total : align === "c" ? x - total / 2 : x; cards.forEach((c, i) => { const e = cardEl(c, w); e.style.left = Math.round(x0 + i * step) + "px"; e.style.top = Math.round(y) + "px"; felt.append(e); }); }
    const word = (text, x, y, cls, align) => felt.append(el("div", { class: "ddz-word " + (cls || ""), style: `left:${Math.round(x)}px;top:${Math.round(y)}px;transform:translateX(${align === "c" ? "-50%" : align === "r" ? "-100%" : "0"})`, text }));
    function render() {
      $$(".card,.ddz-word,.ddz-btns,.ddz-count", felt).forEach(n => n.remove()); const W = felt.clientWidth, H = felt.clientHeight; if (!W) return; const st = stats();
      win.setStatus(0, phase === "bid" ? T("Bidding") : high && lord >= 0 ? T("Landlord: ") + NAMES[lord] + "  ·  " + T("Stakes: ") + high * Math.pow(2, bombs) : ""); win.setStatus(1, T("Score: ") + st.score); win.setStatus(2, st.hands ? T("Won: ") + st.won + " / " + st.hands : "");
      if (phase === "idle") { word("Press F2 to deal", W / 2, H / 2 - 10, "", "c"); return; }

      /* the three spare cards */
      const bx = W / 2 - 87; for (let i = 0; i < 3; i++) { const e = lord >= 0 ? cardEl(bottom[i], 50) : back(50); e.style.left = bx + i * 62 + "px"; e.style.top = "8px"; felt.append(e); }
      /* the regulars */
      const tag = (s) => (s === lord ? "♛ " : "") + NAMES[s];
      for (const s of [1, 2]) {
        const n = phase === "deal" ? dealt : hands[s].length, right = s === 1, x = right ? W - 66 : 14, open = phase === "over";
        word(tag(s), right ? W - 14 : 14, 74, (s === lord ? "ddz-lord" : "") + (turn === s ? " ddz-turn" : ""), right ? "r" : "l");
        if (open) hands[s].forEach((c, i) => { const e = cardEl(c, 52); e.style.left = x + "px"; e.style.top = 94 + i * Math.min(17, 200 / Math.max(1, n)) + "px"; felt.append(e); });
        else { const k = Math.min(9, n); for (let i = 0; i < k; i++) { const e = back(52); e.style.left = x + "px"; e.style.top = 94 + i * 7 + "px"; felt.append(e); } if (n) word(String(n), x + 26, 94 + k * 7 + 14, "ddz-left" + (n <= 2 ? " ddz-few" : ""), "c"); }
        const px = right ? W - 84 : 84, py = 112; if (shown[s]) { const step = Math.min(19, (W / 2 - 150) / Math.max(1, shown[s].cards.length - 1)); row(shown[s].cards, px, py, 52, step, right ? "r" : "l"); }
        else if (phase === "bid" && bids[s] !== null) word(bids[s] ? String(bids[s]) : "No bid", px, py + 20, "ddz-say", right ? "r" : "l"); else if (passed[s]) word("I Pass", px, py + 20, "ddz-say", right ? "r" : "l"); else if (turn === s) word("...", px, py + 20, "ddz-say", right ? "r" : "l");
      }
      /* you */
      const h = phase === "deal" ? hands[0].slice(0, dealt) : hands[0], step = h.length > 1 ? Math.min(36, (W - 40 - 71) / (h.length - 1)) : 0, x0 = W / 2 - ((h.length - 1) * step + 71) / 2, hy = H - 104;
      h.forEach((c, i) => { const e = cardEl(c); e.classList.add("ddz-mine"); e.dataset.i = i; e.style.left = Math.round(x0 + i * step) + "px"; e.style.top = hy - (sel.has(c) ? 17 : 0) + "px"; felt.append(e); });
      word(tag(0), 14, H - 146, (lord === 0 ? "ddz-lord" : "") + (turn === 0 ? " ddz-turn" : ""));
      if (shown[0]) row(shown[0].cards, W / 2, H - 252, 58, 24, "c"); else if (phase === "bid" && bids[0] !== null) word(bids[0] ? String(bids[0]) : "No bid", W / 2, H - 220, "ddz-say", "c"); else if (passed[0]) word("I Pass", W / 2, H - 220, "ddz-say", "c");
      if (note) word(note, W / 2, H - 188, "ddz-note", "c");
      const box = el("div", { class: "ddz-btns", style: `top:${H - 156}px` }), add = (label, fn, off, def) => { const b = el("button", { class: "btn" + (def ? " default" : ""), text: label }); b.disabled = !!off; b.addEventListener("click", fn); box.append(b); };
      if (phase === "bid" && turn === 0) { add("No bid", () => bid(0, 0)); [1, 2, 3].forEach(n => add(String(n), () => bid(0, n), n <= high)); } else if (myMove()) { add("I Pass", () => pass(0), !last); add("Hint", giveHint); add("Play Cards", playSel, !sel.size, true); }
      if (box.children.length) felt.append(box);
      if (counter && lord >= 0) {                      /* what is still out there: only things you could have counted yourself */
        const out = D.count(seen.concat(hands[0]).map(c => c.r)), t = el("div", { class: "ddz-count" }); for (let r = D.BJ; r >= D.LO; r--) { const n = (r >= D.SJ ? 1 : 4) - out[r]; t.append(el("div", {}, el("b", {}, r === D.BJ ? "★" : r === D.SJ ? "☆" : face(r)), el("span", { style: n === 4 ? "color:#ffe040" : n ? "" : "color:#70a070" }, String(n)))); } felt.append(t);
      }
    }

    win.el.tabIndex = -1;
    win.el.addEventListener("keydown", (e) => {
      const k = e.key; if (k === "F2") { e.preventDefault(); newHand(); } else if (k === "Enter" && myMove()) { e.preventDefault(); playSel(); } else if (k === "Escape" && sel.size) { sel.clear(); render(); } else if (/^h$/i.test(k)) giveHint(); else if (/^p$/i.test(k) && myMove()) pass(0); else if (/^[0-3]$/.test(k) && phase === "bid" && turn === 0 && (+k === 0 || +k > high)) bid(0, +k);
    });
    win.ctxMenu = () => [{ label: "Hint", accel: "H", disabled: !myMove(), click: giveHint }, { label: "New Game", accel: "F2", click: newHand }];

    newHand(); setTimeout(() => { render(); win.el.focus(); }, 60);
    /* what anyone at the table can see (their cards stay face down) */
    win._ddz = { state: () => ({ phase, turn, lord, high, bids: bids.slice(), hand: hands[0].slice(), left: hands.map(h => h.length), last, seen: seen.slice(), passes: passes.slice(), bottom: lord >= 0 ? bottom.slice() : null, picked: hands[0].filter(c => sel.has(c)), bombs, result, names: NAMES.slice() }) };
    return win;
  }
};
