/* autopilot.js — Autopilot 98: hand the computer to BOB, a ghost user who works
   the machine like it is 1998. This file is his BODY: a hand that moves, hovers,
   clicks, drags and types through real DOM events at whatever is actually under
   the cursor; eyes that read at reading speed; and the loop that lets him finish
   what he starts. What he wants is bob-mind.js, how he decides is bob-brains.js,
   what he can do is bob-skills.js.
   While he works, real mouse and keyboard input is ignored; only ESC takes the
   machine back. Test hooks: _solo / _probe / _trace. */
"use strict";
W98.Autopilot = (() => {
  const Mind = W98.BobMind;
  let active = false, session = 0;
  let cursorEl = null, banner = null, thought = null, shield = null;
  let cx = 400, cy = 300;
  const STOP = Symbol("autopilot-stop");
  const TRACE = [];
  const trace = (m) => { TRACE.push(m); if (TRACE.length > 120) TRACE.shift(); };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const L = Mind.L;

  /* ================= time =================
     Worker timers: page timers slow to 1s when the window is hidden, and BOB
     keeps working while minimized. Every pending wait can be cancelled at once,
     which is what makes stopping (or abandoning a task) immediate. */
  let abortAct = false, turbo = false, task = null;
  const check = () => { if (!active || abortAct) throw STOP; };
  const beat = () => { if (task) task.beat = performance.now(); };
  let waker = null, seq = 0; const waits = new Map();
  try {
    waker = new Worker(URL.createObjectURL(new Blob(["onmessage=function(e){setTimeout(function(){postMessage(e.data.id)},e.data.ms)}"], { type: "application/javascript" })));
    waker.onmessage = (e) => { const w = waits.get(e.data); waits.delete(e.data); if (w) w(); };
  } catch (e) { waker = null; }
  function sleepReal(ms) {                       /* game time: never compressed */
    return new Promise((res, rej) => {
      if (!active || abortAct) { rej(STOP); return; }
      const id = ++seq;
      waits.set(id, () => (active && !abortAct) ? res() : rej(STOP));
      if (waker) waker.postMessage({ id, ms }); else setTimeout(() => { const w = waits.get(id); waits.delete(id); if (w) w(); }, ms);
    });
  }
  const sleep = (ms) => sleepReal(turbo ? Math.max(1, ms / 15) : ms * Mind.tempo());
  function wakeAll() { const all = [...waits.values()]; waits.clear(); all.forEach(w => w()); }
  async function until(fn, ms, step) { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > ms) return null; await sleepReal(step || 90); } }

  /* BOB's patience for the current task: past `soft` he wraps up at the next good moment */
  const tired = () => !!task && performance.now() > task.soft;

  /* ================= what is on his mind (the caption) ================= */
  let lastSaid = 0;
  function say(text) {
    if (!text) return;
    trace("say " + text); const at = lastSaid = performance.now();
    if (!thought) return;
    thought.textContent = "BOB: " + text; thought.style.display = "";
    setTimeout(() => { if (thought && lastSaid === at) thought.style.display = "none"; }, 5000 + text.length * 60);   /* thoughts pass */
  }

  /* ================= the hand ================= */
  const held = { mouse: null, keys: new Map() };
  const SHAPES = {
    default: ['<polygon points="1,1 1,17 5,13 8,20 11,19 8,12 14,12" fill="#fff" stroke="#000"/>', 0, 0],
    text: ['<path d="M3 1h3M8 1h3M3 19h3M8 19h3M7 2v16" stroke="#000" stroke-width="1.6" fill="none"/>', 7, 10],
    pointer: ['<path d="M6 1c1.4 0 2 .8 2 2v6l6 1.4c1.4.4 2 1.2 1.8 2.6l-1 7H6L2 13c-.6-1.2.8-2.4 2-1.4V3c0-1.200.6-2 2-2z" fill="#fff" stroke="#000"/>', 6, 1],
    wait: ['<path d="M3 1h12M3 20h12M4 2c0 6 4 6 4 8.500S4 13 4 19h10c0-6-4-6-4-8.500S14 8 14 2z" fill="#fff" stroke="#000"/><path d="M6 17h6l-3-3z"/>', 9, 10],
    crosshair: ['<path d="M9 0v18M0 9h18" stroke="#000" stroke-width="1.200"/>', 9, 9]
  };
  let shape = "";
  function dress(kind) {
    if (!SHAPES[kind]) kind = "default"; if (kind === shape || !cursorEl) return; shape = kind;
    const s = SHAPES[kind];
    cursorEl.innerHTML = `<svg width="20" height="22" viewBox="0 0 20 22" style="display:block;margin:${-s[2]}px 0 0 ${-s[1]}px">${s[0]}</svg>`;
  }
  function makeCursor() {
    cursorEl = el("div", { style: "position:absolute;z-index:99990;pointer-events:none;width:20px;height:22px;filter:drop-shadow(1px 1px 1px rgba(0,0,0,.5))" });
    shape = ""; dress("default");
    cursorEl.style.left = cx + "px"; cursorEl.style.top = cy + "px";
    $("#screen").append(cursorEl);
  }
  const scr = () => $("#screen").getBoundingClientRect();

  /* the topmost real thing at a point: covered windows cannot be clicked */
  function under(x, y) {
    const s = scr();
    for (const e of document.elementsFromPoint(x + s.left, y + s.top)) if (e !== shield) return e;
    return null;
  }
  function fire(target, type, extra) {
    if (!target) return true;
    const s = scr();
    return target.dispatchEvent(new MouseEvent(type, Object.assign({ bubbles: true, cancelable: true, view: window, clientX: cx + s.left, clientY: cy + s.top, buttons: held.mouse ? 1 : 0 }, extra)));
  }
  let over = null;
  function hover() {
    const now = under(cx, cy);
    if (now !== over) {
      const chain = (e) => { const c = []; for (; e && e.nodeType === 1; e = e.parentElement) c.push(e); return c; };
      const was = over && over.isConnected ? chain(over) : [], is = chain(now);
      if (was.length) { fire(over, "mouseout", { relatedTarget: now }); was.filter(e => !is.includes(e)).forEach(e => fire(e, "mouseleave", { bubbles: false, relatedTarget: now })); }
      if (now) { fire(now, "mouseover", { relatedTarget: over }); is.filter(e => !was.includes(e)).reverse().forEach(e => fire(e, "mouseenter", { bubbles: false, relatedTarget: over })); }
      over = now;
      const c = now ? getComputedStyle(now).cursor : "";
      dress(document.body.classList.contains("hourglass") ? "wait" : now && (/^(TEXTAREA)$/.test(now.tagName) || (now.tagName === "INPUT" && /^(text|search|)$/.test(now.type)) || now.isContentEditable || c === "text") ? "text" : /pointer$/.test(c) ? "pointer" : /crosshair$/.test(c) ? "crosshair" : "default");
    }
    if (now) fire(now, "mousemove");
  }
  function place(x, y) {
    cx = x; cy = y; beat();
    if (cursorEl) { cursorEl.style.left = x + "px"; cursorEl.style.top = y + "px"; }
    hover();
  }
  /* one ballistic movement: slow start, fast middle, slow landing, slightly bowed */
  async function glide(tx, ty, ms, straight) {
    const sx = cx, sy = cy, d = Math.hypot(tx - sx, ty - sy) || 1, bow = straight ? 0 : rnd(-1, 1) * Math.min(d * 0.1, 42), nx = -(ty - sy) / d, ny = (tx - sx) / d;
    if (turbo) ms = Math.max(20, ms / 12);
    const t0 = performance.now();
    for (;;) {
      check();
      const u = Math.min(1, (performance.now() - t0) / ms), e = u * u * u * (10 + u * (-15 + 6 * u)), b = 4 * e * (1 - e) * bow, j = u < 1 && !straight ? 0.5 : 0;
      place(sx + (tx - sx) * e + nx * b + rnd(-j, j), sy + (ty - sy) * e + ny * b + rnd(-j, j));
      if (u >= 1) return;
      await sleepReal(14);
    }
  }
  /* Fitts's law: far and small takes longer. Long throws sometimes overshoot and get corrected. */
  async function moveTo(tx, ty, size, straight) {
    check();
    const s = scr(); tx = clamp(tx, 1, s.width - 2); ty = clamp(ty, 1, s.height - 2);
    const d = Math.hypot(tx - cx, ty - cy); if (d < 2) { place(tx, ty); return; }
    const ms = (90 + 112 * Math.log2(d / clamp(size || 26, 7, 150) + 1)) * Mind.tempo() * rnd(0.85, 1.22);
    if (d > 240 && !straight && Math.random() < 0.3) {
      const k = 1 + rnd(0.03, 0.075); await glide(cx + (tx - cx) * k + rnd(-9, 9), cy + (ty - cy) * k + rnd(-9, 9), ms * 0.9);
      await sleep(rnd(45, 120)); await glide(tx, ty, rnd(110, 210));
    } else await glide(tx, ty, ms, straight);
  }

  const ownerWin = (e) => { const n = e && e.closest && e.closest(".win"); return n ? WM.wins.find(w => w.el === n) : null; };
  const topWin = () => WM.wins.filter(w => !w.minimized).sort((a, b) => (parseInt(b.el.style.zIndex, 10) || b.z) - (parseInt(a.el.style.zIndex, 10) || a.z))[0];

  /* a spot on the target that can actually be seen, near its middle like people aim */
  function spotOn(target) {
    const s = scr(), r = target.getBoundingClientRect(), w = r.width, h = r.height; if (!w || !h) return null;
    for (let i = 0; i < 26; i++) {
      const spread = i < 12 ? 0.16 : 0.44, x = r.left - s.left + w * clamp(0.5 + (Math.random() + Math.random() - 1) * spread, 0.04, 0.96), y = r.top - s.top + h * clamp(0.5 + (Math.random() + Math.random() - 1) * spread, 0.04, 0.96);
      const hit = under(x, y); if (hit && (target === hit || target.contains(hit))) return { x, y, size: Math.min(w, h) };
    }
    /* mostly covered (a card in a fan): walk the edges for the visible sliver */
    for (const fy of [0.06, 0.12, 0.9, 0.5]) for (const fx of [0.5, 0.2, 0.8, 0.06, 0.94]) { const x = r.left - s.left + w * fx, y = r.top - s.top + h * fy, hit = under(x, y); if (hit && (target === hit || target.contains(hit))) return { x, y, size: 14 }; }
    return null;
  }
  async function aim(target) {
    check();
    if (!target || !target.isConnected) { trace("gone: " + (target && target.className)); return false; }
    let p = spotOn(target);
    if (!p) { target.scrollIntoView({ block: "nearest" }); await sleep(160); p = spotOn(target); }
    if (!p) { const w = ownerWin(target); if (w && w !== topWin()) { await raise(w); p = spotOn(target); } }
    if (!p) { trace("hidden: " + (target.className || target.tagName)); return false; }
    await moveTo(p.x, p.y, p.size);
    /* it may have moved or been redrawn while he was reaching for it */
    if (!target.isConnected) return true;
    const now = under(cx, cy); if (now && (target === now || target.contains(now))) return true;
    p = spotOn(target); if (p) await moveTo(p.x, p.y, p.size); return !!p;
  }
  function press(button) {
    const t = under(cx, cy); button = button || 0; beat(); held.mouse = { t, button };
    if (cursorEl) cursorEl.style.transform = "scale(.88)";
    const ok = fire(t, "mousedown", { button, buttons: button === 2 ? 2 : 1 });
    if (ok && t && t.closest) { const f = t.closest("input,textarea,select,button,[tabindex],[contenteditable=true]"); if (f && !f.disabled) f.focus({ preventScroll: true }); }
    return t;
  }
  function release() {
    const h = held.mouse; held.mouse = null; if (cursorEl) cursorEl.style.transform = ""; if (!h) return;
    const t = under(cx, cy); fire(t, "mouseup", { button: h.button });
    if (h.button === 2) { fire(t, "contextmenu", { button: 2 }); return; }
    let c = t; while (c && h.t && !c.contains(h.t)) c = c.parentElement;        /* a click belongs to what was pressed AND released */
    if (c && !(c.disabled)) fire(h.t && h.t.isConnected && t && (h.t === t || t.contains(h.t)) ? h.t : c, "click", { button: 0, detail: 1 });
  }
  async function click(target, o) {
    o = o || {};
    if (target) { if (!await aim(target)) return false; trace("click " + (target.className || target.tagName)); }
    await sleep(o.quick ? rnd(25, 70) : rnd(70, 210)); check();
    press(o.button); await sleep(rnd(55, 105)); release();
    await sleep(rnd(30, 80));
    return true;
  }
  async function dblclick(target) {
    if (target && !await aim(target)) return false;
    trace("dblclick " + (target ? target.className || target.tagName : ""));
    await sleep(rnd(70, 180));
    press(); await sleep(rnd(45, 80)); release(); await sleep(rnd(70, 130)); press(); await sleep(rnd(45, 80)); release();
    fire(under(cx, cy), "dblclick", { detail: 2 });
    await sleep(rnd(60, 140)); return true;
  }
  async function dragTo(x, y, size) { press(); await sleep(rnd(70, 140)); await moveTo(x, y, size || 40); await sleep(rnd(50, 130)); release(); await sleep(rnd(60, 150)); }
  async function drag(from, to) {
    if (!await aim(from)) return false; trace("drag " + (from.className || from.tagName));
    const s = scr(), r = to.getBoundingClientRect(), f = from.getBoundingClientRect(), gx = cx + s.left - f.left, gy = cy + s.top - f.top;
    await sleep(rnd(60, 160)); await dragTo(r.left - s.left + clamp(gx, r.width * 0.3, r.width * 0.7) + rnd(-5, 5), r.top - s.top + Math.min(r.height * 0.7, Math.max(12, gy)) + rnd(-3, 3), 46);
    return true;
  }

  /* ---------- keys ---------- */
  const keyEv = (t, type, key) => t.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, cancelable: true }));
  function hold(w, key) { if (held.keys.has(key)) return; beat(); held.keys.set(key, w.el); keyEv(w.el, "keydown", key); }
  function letGo(key) { const t = held.keys.get(key); if (!t) return; held.keys.delete(key); if (t.isConnected) keyEv(t, "keyup", key); }
  function letGoAll() { [...held.keys.keys()].forEach(letGo); if (held.mouse) { held.mouse = null; fire(document.body, "mouseup"); } }
  async function tap(w, key, ms) { hold(w, key); await sleepReal(ms || rnd(45, 95)); letGo(key); }

  /* ================= typing: bursts, stalls, slips, second thoughts ================= */
  const NEAR = { q: "wa", w: "qes", e: "wrd", r: "etf", t: "ryg", y: "tuh", u: "yij", i: "uok", o: "ipl", p: "ol", a: "sqz", s: "adw", d: "sfe", f: "dgr", g: "fht", h: "gjy", j: "hku", k: "jli", l: "ko", z: "xa", x: "zc", c: "xv", v: "cb", b: "vn", n: "bm", m: "n" };
  const FAST = new Set("th he in er an re on at en nd ti es or te of ed is it al ar st to nt ng se ha as ou io le ve co me de hi ri ro ic ne ea ra ce li ch ll be ma si om ur".split(" "));
  const isCJK = (c) => /[\u3400-\u9fff\u3000-\u303f\uff00-\uffef]/.test(c);
  function put(f, s) {
    beat();
    if (f.isContentEditable) { if (!document.execCommand("insertText", false, s)) f.append(s); return; }
    f.setRangeText(s, f.selectionStart, f.selectionEnd, "end"); f.scrollTop = f.scrollHeight;
    f.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function rub(f) {
    beat();
    if (f.isContentEditable) { document.execCommand("delete"); return; }
    const p = f.selectionStart; if (f.selectionEnd > p) f.setRangeText("", p, f.selectionEnd, "end"); else if (p) f.setRangeText("", p - 1, p, "end");
    f.dispatchEvent(new Event("input", { bubbles: true }));
  }
  async function erase(f, n) { await sleep(rnd(160, 420)); for (let i = 0; i < n; i++) { check(); rub(f); await sleep(i ? rnd(48, 90) : rnd(110, 200)); } await sleep(rnd(60, 180)); }
  async function keys(f, text) {
    let prev = "", debt = 0;                      /* debt: characters typed since an unnoticed slip */
    let pending = null;
    for (let i = 0; i < text.length; i++) {
      check(); const ch = text[i];
      if (isCJK(ch)) {                            /* an input method commits a word at a time */
        let j = i; const n = 1 + ((Math.random() * 3) | 0); while (j < text.length && j < i + n && isCJK(text[j])) j++;
        await sleep(rnd(170, 330) * (j - i) + rnd(40, 160)); put(f, text.slice(i, j)); if (/[，。！？、]/.test(text[j - 1])) await sleep(rnd(220, 620)); i = j - 1; prev = ""; continue;
      }
      const low = ch.toLowerCase(), pair = prev + low;
      let ms = FAST.has(pair) ? rnd(62, 108) : prev === low ? rnd(70, 105) : rnd(88, 172);
      if (/[A-Z!?"$:]/.test(ch)) ms += rnd(35, 90); if (/[0-9*/+=]/.test(ch)) ms += rnd(50, 140);
      if (prev === " " && Math.random() < 0.11) ms += rnd(220, 850);        /* looking for the word */
      if (/[.!?]/.test(prev) && ch === " ") ms += rnd(260, 900); if (ch === "\n") ms += rnd(160, 420);
      await sleep(ms);
      if (!pending && NEAR[low] && ch === low && i < text.length - 3 && Math.random() < Mind.sloppy()) {
        const r = Math.random(), nxt = text[i + 1];
        if (r < 0.3 && NEAR[nxt]) { put(f, nxt); await sleep(rnd(60, 110)); put(f, ch); pending = { at: i, wrong: 2 }; i++; debt = 0; prev = low; continue; }   /* teh */
        put(f, r < 0.8 ? pick(NEAR[low].split("")) : ch + ch); pending = { at: i, wrong: r < 0.8 ? 1 : 2 }; debt = 0; prev = low; continue;
      }
      put(f, ch); prev = low;
      if (pending && (++debt >= 1 + Math.random() * 4 || i === text.length - 1)) {          /* wait — */
        await erase(f, pending.wrong + debt); i = pending.at - 1; pending = null; prev = "";
      }
    }
  }
  /* {{wrote~meant}}: he types the first, reads it back, and changes his mind */
  async function type(f, text) {
    if (document.activeElement !== f) f.focus({ preventScroll: true });
    for (const part of text.split(/(\{\{[^}]*\}\})/)) {
      const m = part.match(/^\{\{(.*)~(.*)\}\}$/);
      if (!m) { if (part) await keys(f, part); continue; }
      if (Math.random() < 0.55) { await keys(f, m[1]); await sleep(rnd(500, 1300)); await erase(f, m[1].length); }
      await keys(f, m[2]);
    }
  }
  async function enter(f) { await sleep(rnd(140, 420)); beat(); keyEv(f, "keydown", "Enter"); keyEv(f, "keyup", "Enter"); }
  async function retype(f, text) { await click(f); f.select && f.select(); await sleep(rnd(120, 300)); if (f.value) rub(f); await type(f, text); }

  /* ================= reading ================= */
  const readTime = (t) => { t = (t || "").replace(/\s+/g, " ").trim(); const cjk = (t.match(/[\u3400-\u9fff]/g) || []).length; return (cjk / 6.5 + (t.length - cjk) / 19) * 1000 * rnd(0.75, 1.15); };
  async function wheel(box, notches) {
    const dir = Math.sign(notches);
    for (let i = 0; i < Math.abs(notches); i++) { check(); beat(); for (let k = 0; k < 3; k++) { box.scrollTop += dir * rnd(14, 21); await sleepReal(turbo ? 1 : 15); } await sleep(rnd(70, 190)); }
  }
  /* take in a scrolling pane: eyes on the text, wheel when he reaches the bottom of it */
  async function read(box, maxMs) {
    if (!box || !box.isConnected) return;
    const t0 = performance.now(), cap = () => performance.now() - t0 < (turbo ? maxMs / 15 : maxMs) && !tired(), r = box.getBoundingClientRect(), s = scr();
    await moveTo(r.left - s.left + r.width * rnd(0.35, 0.8), r.top - s.top + r.height * rnd(0.35, 0.75), 120);
    const pages = Math.max(1, box.scrollHeight / Math.max(60, box.clientHeight)), per = clamp(readTime(box.innerText) / pages, 900, 5200);
    while (cap()) {
      await sleep(per * rnd(0.6, 1.05));
      if (box.scrollTop + box.clientHeight >= box.scrollHeight - 6) break;
      await wheel(box, 2 + Math.round(rnd(0, 3)));
      if (Math.random() < 0.12) { await sleep(rnd(500, 1100)); await wheel(box, -2); await sleep(rnd(700, 1600)); }      /* wait, what did that say */
      if (Math.random() < 0.3) await glide(clamp(cx + rnd(-50, 50), r.left - s.left + 8, r.right - s.left - 8), clamp(cy + rnd(-24, 24), r.top - s.top + 8, r.bottom - s.top - 8), rnd(180, 420));
    }
  }

  /* ================= windows ================= */
  const mine = new WeakSet();                    /* windows BOB opened. Yours are not his to tidy. */
  const txt = (b) => b.textContent.trim();
  const label = (...names) => { const set = new Set(names.flatMap(n => [n, W98.tr(n)])); return (e) => set.has(txt(e)); };
  const button = (w, ...names) => [...w.el.querySelectorAll("button")].find(label(...names));
  const TITLE = { notepad: /- Notepad$/, wordpad: /WordPad/, paint: /- Paint$/, ie: /Internet Explorer/, explorer: /^Exploring|My Documents|^C:|Control Panel/, dos: /MS-DOS/ };
  const isApp = (w, id) => !w.opts.noTaskbar && (w.opts.appId ? w.opts.appId === id : TITLE[id] ? TITLE[id].test(w.title) : false);
  async function raise(w) {
    if (!w || w.closed) return; if (w === topWin() && !w.minimized) return;
    const bar = w.minimized ? null : w.el.querySelector(".titlebar"), p = bar && spotOn(bar);
    if (p) { await moveTo(p.x, p.y, 18); await click(null, { quick: true }); }
    else {
      const r = W98.Taskbar.buttonRect && W98.Taskbar.buttonRect(w.id), s = scr();
      if (r) { await moveTo(r.left - s.left + r.width * rnd(0.3, 0.7), r.top - s.top + r.height / 2, 20); await click(null, { quick: true }); }
    }
    await sleep(rnd(120, 260)); if (!w.closed && (w.minimized || w !== topWin())) w.focus();
  }
  /* things running off the bottom of the window? make the window bigger, like anyone would */
  async function grow(w) { if (!w || w.closed || w.maximized || w.opts.maximizable === false) return false; const b = [...w.el.querySelectorAll(".t-btn")]; trace("maximize " + w.title); await click(b[b.length - 2]); await sleep(350); return w.maximized; }
  const newest = (before) => WM.wins.filter(w => !w.closed && !before.has(w)).pop();
  async function closeWin(w) {
    if (!w || w.closed) return;
    await raise(w); const x = [...w.el.querySelectorAll(".t-btn")].pop(); if (w.closed) return;
    if (!x || !await click(x)) { w.close(); }
    await sleep(320); await tend({ save: false });
    if (!w.closed && mine.has(w)) w.close(true);
  }

  /* ---------- dialogs: read them, then press the button a person would ---------- */
  const DIALS = [
    [/Play again|Fly again|Ski again|Try again|Deal again/i, ["No"]], [/Do you want to save|save the changes/i, null], [/already exists/i, ["Yes"]], [/Dial-up Connection/, ["Connect"]],
    [/Connection Established/, ["OK"]], [/fastest time/i, ["OK"]]];
  async function tend(o) {
    o = o || {};
    for (let i = 0; i < 5; i++) {
      const d = WM.wins.filter(w => !w.closed && w.opts.noTaskbar && !(o.except && o.except === w)).pop(); if (!d) return;
      const s = d.title + " " + d.el.innerText, btns = [...d.el.querySelectorAll("button")].filter(b => !b.disabled && !b.classList.contains("t-btn") && txt(b));
      const rule = DIALS.find(r => r[0].test(s) || r[0].test(d.title)), save = rule && rule[1] === null;
      trace("dialog " + d.title);
      await sleep(clamp(readTime(s) * 0.7, 420, 3200));
      const want = save ? [o.save ? "Yes" : "No"] : (rule && rule[1]) || ["OK", "Close", "No", "Finish", "Cancel", "Next >"];
      let b = null; for (const n of want) { b = btns.find(label(n)); if (b) break; }
      if (/fastest time/i.test(s)) { const inp = d.el.querySelector("input"); if (inp) await retype(inp, "BOB"); }
      if (b) await click(b); else { const x = [...d.el.querySelectorAll(".t-btn")].pop(); if (!x || !await click(x)) d.close(true); }
      if (!d.closed) await sleep(260);
      if (!d.closed && i > 2) d.close(true);
      if (rule && /Dial-up/.test(String(rule[0]))) { await until(() => WM.wins.some(w => /Established/.test(w.title)) || (W98.Net && W98.Net.connected), 16000, 250); }
    }
  }
  const dialog = (re) => WM.wins.find(w => !w.closed && w.opts.noTaskbar && re.test(w.title + " " + w.el.innerText));
  async function answer(d, ...names) { await sleep(clamp(readTime(d.el.innerText) * 0.6, 500, 2600)); const b = [...d.el.querySelectorAll("button")].find(label(...names)); if (b) await click(b); else await tend(); }

  /* ---------- menus, walked with the pointer ---------- */
  const rows = () => [...document.querySelectorAll(".menu-pop")].map(m => [...m.querySelectorAll(".menu-item")]);
  const rowText = (r) => { const s = [...r.children].find(c => c.tagName === "SPAN" && !/accel|mi-noicon|sub-arrow/.test(c.className)); return (s || r).textContent.trim(); };
  async function walkMenu(path) {                  /* labels, outermost first; the first level is already open */
    for (let i = 0; i < path.length; i++) {
      const want = new Set([path[i], W98.tr(path[i])].map(t => t.replace("&", "")));
      const row = await until(() => (rows()[i] || []).find(r => want.has(rowText(r))), 1500); if (!row) { Menu.closeAll(); trace("menu: no " + path[i]); return false; }
      const s = scr(), r = row.getBoundingClientRect(), y = r.top - s.top + r.height * rnd(0.35, 0.65), x = r.left - s.left + Math.min(r.width * 0.6, rnd(30, 90));
      if (i) await moveTo(x, cy, 60, true);          /* sideways into the submenu first, so it does not fold away */
      await moveTo(x, y, 20, true); await sleep(rnd(60, 200));
      if (i === path.length - 1) { press(); await sleep(rnd(50, 90)); release(); return true; }
      if (!await until(() => rows()[i + 1], 900)) { press(); await sleep(60); release(); await sleep(200); }
      await sleep(rnd(90, 260));
    }
  }
  const findApp = (id) => { const go = (items, path) => { for (const it of items || []) { if (!it || it === "-") continue; if (it.click && String(it.click).includes('launch("' + id + '"')) return path.concat(it.label); const sub = typeof it.sub === "function" ? it.sub() : it.sub, r = sub && go(sub, path.concat(it.label)); if (r) return r; } return null; }; return go(W98.Taskbar.menuTree(), []); };
  async function menu(w, top, item) {               /* a window's own menu bar */
    await raise(w); const m = [...w.el.querySelectorAll(".menubar > span")].find(e => new Set([top, W98.tr(top)]).has(txt(e))); if (!m || !await aim(m)) return false;
    await sleep(rnd(60, 160)); press(); await sleep(rnd(50, 90)); release();
    if (!await until(() => rows()[0], 900)) return false; await sleep(rnd(160, 380)); return !!await walkMenu([item]);
  }

  /* ---------- opening a program, one of the ways people did ---------- */
  const RUNNABLE = { calc: "calc", notepad: "notepad", paint: "mspaint", minesweeper: "winmine", solitaire: "sol", freecell: "freecell", hearts: "mshearts", doudizhu: "ddz", regedit: "regedit", charmap: "charmap", wordpad: "wordpad", dos: "command", defrag: "defrag" };
  const APPLET = { display: "Display", themes: "Desktop Themes", datetime: "Date/Time", mouse: "Mouse", sounds: "Sounds", sysprops: "System", regional: "Regional Settings" };
  function desktopIcon(id) {
    return [...document.querySelectorAll("#desktop .dicon")].find(d => { const k = d.dataset.key; if (k === id) return true; if (!k.startsWith("fs:")) return false; try { return FS.readFile(FS.DESKTOP + "/" + k.slice(3)) === "app:" + id; } catch (e) { return false; } });
  }
  async function open(id, o) {
    o = o || {}; check(); await tend();
    if (!o.fresh) { const w = WM.wins.find(x => isApp(x, id) && (mine.has(x) || !/notepad|wordpad|paint/.test(id))); if (w) { await raise(w); return w; } }
    const before = new Set(WM.wins), arrived = (ms) => until(() => { const w = newest(before); return w && (isApp(w, id) || w.opts.noTaskbar || !TITLE[id]) ? w : null; }, ms || 2600);
    let w = null; const icon = desktopIcon(id), path = findApp(id);
    if (icon && spotOn(icon) && Math.random() < (path ? 0.55 : 1)) { trace("open " + id + " via desktop"); await dblclick(icon); w = await arrived(); }
    if (!w && RUNNABLE[id] && Math.random() < 0.16) {
      trace("open " + id + " via run"); await click($("#start-btn")); await sleep(rnd(200, 450)); await walkMenu(["Run..."]);
      const r = await until(() => WM.wins.find(x => x.opts.appId === "run"), 1800);
      if (r) { mine.add(r); before.add(r); const i = r.el.querySelector("input"); if (i.value) i.select(); await type(i, RUNNABLE[id]); if (Math.random() < 0.6) await enter(i); else await click(button(r, "OK")); w = await arrived(); if (!r.closed) await closeWin(r); }
    }
    if (!w && (path || APPLET[id])) {
      trace("open " + id + " via start menu"); await click($("#start-btn")); await sleep(rnd(200, 480));
      if (path) { await walkMenu(path); w = await arrived(); }
      else if (await walkMenu(["Settings", "Control Panel"])) {
        const cp = await until(() => newest(before), 2200); if (cp) { mine.add(cp); before.add(cp); await sleep(rnd(500, 1100)); const it = [...cp.el.querySelectorAll(".lv-bigitem,.lv-item,tbody tr")].find(e => txt(e).startsWith(APPLET[id]) || txt(e).startsWith(W98.tr(APPLET[id]))); if (it) { await dblclick(it); w = await arrived(); } }
      }
    }
    if (!w) { Menu.closeAll(); trace("open " + id + " directly"); w = W98.launch(id) || await arrived(1500); }
    if (w && /Dial-up/.test(w.title)) { say(L("ok, dial-up first", "好，先撥號")); await tend(); w = await until(() => WM.wins.find(x => isApp(x, id)), 3000) || newest(before); }
    WM.wins.forEach(x => { if (!before.has(x)) mine.add(x); });
    await sleep(rnd(350, 900)); return w && !w.closed ? w : null;
  }

  /* ================= small habits ================= */
  async function fidget() {
    const s = scr(), r = Math.random();
    if (r < 0.3) { const c = document.querySelector("#clock"); if (c) { await aim(c); await sleep(rnd(900, 1800)); if (new Date().getHours() >= 23) say(L("it got late", "已經這麼晚了")); } }
    else if (r < 0.6 && !under(s.width * 0.8, s.height * 0.5).closest(".win")) { await moveTo(s.width * rnd(0.6, 0.75), s.height * rnd(0.3, 0.45), 90); await dragTo(s.width * rnd(0.8, 0.94), s.height * rnd(0.6, 0.8), 90); await sleep(rnd(200, 600)); await click(null); }   /* drawing selection boxes on the desktop */
    else { for (let i = 0; i < 2 + Math.random() * 3; i++) { await glide(clamp(cx + rnd(-70, 70), 8, s.width - 8), clamp(cy + rnd(-45, 45), 8, s.height - 40), rnd(200, 520)); await sleep(rnd(150, 900)); } }
  }
  /* hesitation while deciding, longer when the choice is close */
  async function ponder(hard) { if (turbo) return; await sleep(hard ? rnd(500, 1500) : rnd(90, 340)); if (hard && Math.random() < 0.35) { await glide(cx + rnd(-60, 60), cy + rnd(-40, 40), rnd(220, 480)); await sleep(rnd(200, 700)); } }

  /* ================= skills register here (mods can too: W98.Autopilot.teach) ================= */
  const SKILLS = new Map();
  /* spec: { run(args), minutes: how long he will happily keep at it, stall: seconds of stillness that mean he is stuck } */
  const teach = (id, spec) => { SKILLS.set(id, Object.assign({ minutes: 2, stall: 45 }, spec)); };

  /* do one thing properly: patience instead of a guillotine, and no ghosts left behind */
  async function perform(id, args) {
    const sk = SKILLS.get(id), t0 = performance.now(), before = new Set(WM.wins), k = turbo ? 0.4 : 1;
    task = { id, beat: t0, soft: t0 + sk.minutes * 60000 * Mind.patience() * k, hard: t0 + (sk.minutes * 60000 * 1.7 + 60000) * k };
    abortAct = false; trace("act " + id);
    const guard = setInterval(() => { const now = performance.now(); if (task && (now > task.hard || now - task.beat > sk.stall * 1000)) { trace("watchdog " + id + (now > task.hard ? " (time)" : " (stuck)")); abortAct = true; wakeAll(); } }, 1000);
    let ok = true;
    try { await sk.run(args || {}); }                /* always wait for it to really end */
    catch (e) { ok = false; if (e !== STOP) { trace("err " + id + ": " + (e && e.message)); if (active) console.warn("BOB fumbled " + id, e); } }
    clearInterval(guard); letGoAll(); const gaveUp = abortAct; abortAct = false; task = null;
    if (!active) throw STOP;
    if (!ok || gaveUp) { Menu.closeAll(); say(L("never mind", "算了")); await tend(); for (const w of WM.wins.filter(w => !before.has(w) && mine.has(w))) await closeWin(w); }
    Mind.finished(id, (performance.now() - t0) / 1000);
  }

  async function runLoop(me) {
    try {
      Mind.begin(); await sleep(700);
      say(Mind.recall().sessions > 1 ? L("back again. today: ", "我又來了。今天：") + Mind.plan.map(p => p.what).join(L(", ", "、")) : L("ooh, a computer. today: ", "哦，電腦。今天：") + Mind.plan.map(p => p.what).join(L(", ", "、")));
      await sleep(rnd(1600, 2800));
      while (active && me === session) {
        await tend();
        const n = Mind.next([...SKILLS.keys()]); say(n.why); await sleep(rnd(500, 1300));
        await perform(n.id, n.args);
        /* tidy up after himself, the way people do: eventually */
        const his = WM.wins.filter(w => !w.closed && !w.opts.noTaskbar && mine.has(w));
        if (his.length > 2) await closeWin(his[0]);
        await sleep(rnd(700, 2400)); if (Math.random() < 0.3) await fidget();
      }
    } catch (e) { if (e !== STOP) { console.error("autopilot:", e); if (me === session) stop(false); } }
  }

  /* ================= takeover / handback ================= */
  const SWALLOW = ["mousedown", "mouseup", "mousemove", "click", "dblclick", "contextmenu", "wheel", "keydown", "keyup", "keypress"];
  function realInput(e) {                          /* the person's own input, not BOB's */
    if (!active || !e.isTrusted) return;
    if (e.type === "keydown" && e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); stop(true); return; }
    e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault();
  }
  function start() {
    if (active) return;
    active = true; const me = ++session; cx = scr().width / 2; cy = scr().height / 2; over = null;
    makeCursor();
    shield = el("div", { style: "position:absolute;inset:0;z-index:99900;background:transparent" }); $("#screen").append(shield);
    thought = el("div", { style: "margin-top:3px;color:#ffff80;display:none;max-width:420px" });
    banner = el("div", { style: "position:absolute;bottom:36px;right:8px;z-index:99991;background:#000080;color:#fff;font-family:Tahoma,sans-serif;font-size:11px;padding:4px 10px;border:1px solid #fff;pointer-events:none;opacity:0.92" },
      el("span", { text: W98.tr("AUTOPILOT — BOB is using this computer. Press ESC to take it back.") }), thought);
    $("#screen").append(banner); Sound.play("info");
    SWALLOW.forEach(t => window.addEventListener(t, realInput, { capture: true, passive: false }));
    runLoop(me);
  }
  function stop(byUser) {
    if (!active) return;
    letGoAll(); active = false; wakeAll(); Menu.closeAll();
    SWALLOW.forEach(t => window.removeEventListener(t, realInput, { capture: true }));
    [cursorEl, shield, banner].forEach(n => n && n.remove()); cursorEl = shield = banner = thought = null; over = null;
    if (byUser) {
      Sound.play("ding");
      const toast = el("div", { style: "position:absolute;top:6px;right:8px;z-index:99991;background:#c0c0c0;color:#000;font-family:Tahoma,sans-serif;font-size:11px;padding:4px 10px;border:2px solid;border-color:#fff #404040 #404040 #fff" }, el("span", { text: W98.tr("You have taken back control. BOB says goodbye.") }));
      $("#screen").append(toast); setTimeout(() => toast.remove(), 3500);
    }
  }
  function confirmStart() {
    WM.msgbox({ title: "Autopilot 98", icon: "claude98", buttons: ["Engage", "Cancel"],
      text: W98.tr("Hand this computer to BOB?\n\nBOB will browse, write, chat and play a respectable game\nof Minesweeper. Your mouse and keyboard rest while he\nworks. Press ESC at any time to take back control.") }).then(r => { if (r === "Engage") start(); });
  }

  /* one skill in isolation, through the same perform() the real loop uses */
  async function solo(id, fast, args) {
    if (active) return "busy";
    active = true; ++session; turbo = !!fast; cx = 400; cy = 300; over = null; makeCursor(); if (!Mind.mood) Mind.begin();
    try { await perform(id, args); return "done"; } catch (e) { if (e !== STOP) throw e; return "stopped"; } finally { turbo = false; stop(false); }
  }

  return { start, stop, confirmStart, teach, get active() { return active; }, _trace: TRACE, _solo: solo, _probe: (app, fast) => solo("explore", fast, { app }), _skills: () => [...SKILLS.keys()],
    /* the kit skills are written with */
    kit: { STOP, L, Mind, rnd, pick, check, sleep, sleepReal, until, tired, say, trace, beat, under, scr, place, glide, moveTo, aim, press, release, click, dblclick, drag, dragTo, hold, letGo, letGoAll, tap, type, erase, enter, retype, readTime, wheel, read,
      open, raise, grow, closeWin, tend, dialog, answer, menu, button, label, isApp, topWin, spotOn, fidget, ponder, mine, get pos() { return [cx, cy]; }, get turbo() { return turbo; } } };
})();
