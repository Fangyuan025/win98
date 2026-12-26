/* bob-mind.js — who BOB is. Memory that survives reboots, a mood that moves
   with what happens to him, plans for the session, and an opinion about what to
   do next. Everything BOB writes (diary, letters, chat) is put together from
   things that actually happened, so he never claims a game he did not play.
   No DOM in here: autopilot.js is the body, bob-brains.js is the card sense. */
"use strict";
W98.BobMind = (() => {
  const zh = () => W98.uiLang === "zh-TW";
  const L = (en, tw) => zh() ? tw : en;
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const chance = (p) => Math.random() < p;
  const clamp01 = (v) => Math.max(0, Math.min(1, v));

  /* ---------- long-term memory (one Store key, bounded) ---------- */
  let mem = null;
  const blank = () => ({ v: 1, sessions: 0, acts: {}, games: {}, replied: [], read: [], seenSites: [], told: {} });
  function recall() { if (!mem) { const s = Store.get("bob", null); mem = s && s.v === 1 ? Object.assign(blank(), s) : blank(); } return mem; }
  function remember() { const m = recall(); ["replied", "read", "seenSites"].forEach(k => { m[k] = m[k].slice(-40); }); Store.set("bob", m); }

  /* ---------- this sitting ---------- */
  let mood, log, threads, plan, cats, t0, lastThought = "";
  function begin() {
    const m = recall(); m.sessions++; remember();
    const h = new Date().getHours(), night = h >= 23 || h < 6;
    mood = { energy: night ? 0.45 : h < 10 ? 0.65 : 0.85, fun: 0.55, irked: 0, night };
    log = []; threads = []; cats = []; t0 = Date.now();
    const ideas = [["mail", L("check the mail", "收信")], ["mine", L("one round of minesweeper", "踩一局地雷")], ["browse", L("see what is new on the web", "上網看看")],
      ["diary", L("write in the diary", "寫日記")], ["encarta", L("look something up", "查點東西")], ["paint", L("draw something", "畫張圖")], ["chat", L("see who is online", "看看誰在線上")]];
    const fav = Object.entries(m.games).filter(g => g[1].n > 1).sort((a, b) => b[1].n - a[1].n)[0];
    if (fav && GAMES[fav[0]]) ideas.push([fav[0], L("beat my best at ", "打破自己的紀錄：") + gname(fav[0])]);
    plan = []; while (plan.length < 3 && ideas.length) { const i = ideas.splice((Math.random() * ideas.length) | 0, 1)[0]; plan.push({ id: i[0], what: i[1], done: false }); }
  }
  const minutes = () => (Date.now() - t0) / 60000;

  const GAMES = {
    mine: ["minesweeper", "踩地雷"], solitaire: ["solitaire", "接龍"], freecell: ["freecell", "新接龍"], hearts: ["hearts", "傷心小棧"], spider: ["spider", "蜘蛛接龍"], doudizhu: ["dou dizhu", "鬥地主"],
    stackz: ["stackz", "疊疊樂"], worm: ["worm", "貪吃蟲"], ski: ["the ski game", "滑雪"], pinball: ["pinball", "彈珠台"], wallball: ["wallball", "WallBall"],
    corridor: ["corridor", "走廊 98"], thunder: ["thunder wing", "雷霆之翼"] };
  const gname = (id) => GAMES[id] ? L(GAMES[id][0], GAMES[id][1]) : id;

  const CAT = { mine: "cards", solitaire: "cards", freecell: "cards", hearts: "cards", spider: "cards", doudizhu: "cards", stackz: "arcade", worm: "arcade", ski: "arcade", pinball: "arcade", wallball: "arcade", corridor: "arcade", thunder: "arcade",
    diary: "write", wordpad: "write", mail: "people", chat: "people", claude: "people", bbs: "people", browse: "web", encarta: "learn", dos: "tinker", calc: "tinker", explorer: "tinker", desktop: "tinker", explore: "tinker",
    paint: "make", composer: "make", photogoo: "make", sndrec: "make", tv: "rest", music: "rest", idle: "rest" };
  const BASE = { mine: 3, solitaire: 2.4, freecell: 1.6, hearts: 1.8, spider: 1.4, doudizhu: 2.2, stackz: 1.8, worm: 1.2, ski: 1.6, pinball: 1.6, wallball: 1.5, corridor: 1.3, thunder: 1.7,
    diary: 2.4, wordpad: 1.3, mail: 2.4, chat: 2.2, claude: 1.8, bbs: 1, browse: 3, encarta: 2, dos: 1.4, calc: 1, explorer: 1, desktop: 1, explore: 3, paint: 2.2, composer: 1, photogoo: 1, sndrec: 0.7, tv: 1.6, music: 1.2, idle: 0.8 };

  /* ---------- what next? ---------- */
  function next(ids) {
    const m = recall();
    /* an unfinished thought beats a fresh one */
    threads = threads.filter(t => Date.now() < t.until && ids.includes(t.id));
    if (threads.length && chance(0.7)) { const t = threads.shift(); return { id: t.id, why: t.why, args: t.args || {} }; }
    const last = cats[cats.length - 1], prev = cats[cats.length - 2];
    const weigh = (id) => {
      const c = CAT[id] || "tinker", a = m.acts[id];
      let w = (BASE[id] || 1) * (a ? Math.max(0.5, Math.min(1.9, 1 + (a.like || 0))) : 1.25);
      if (log.some(e => e.act === id)) { const ago = (Date.now() - log.filter(e => e.act === id).pop().at) / 60000; w *= Math.min(1, 0.08 + ago / 22); }
      if (c === last) w *= 0.3; if (c === prev) w *= 0.75;
      const game = c === "cards" || c === "arcade";
      if (game) w *= (1 - mood.irked * 0.85) * (c === "arcade" ? 0.35 + mood.energy : 1);
      if (c === "rest") w *= 1.7 - mood.energy + mood.irked;
      if (c === "write" || c === "people") w *= 0.8 + Math.min(1, log.length / 5);        /* more to say later on */
      const p = plan.find(x => x.id === id && !x.done); if (p) w *= 2.6;
      return Math.max(0.01, w);
    };
    const ws = ids.map(weigh); let r = Math.random() * ws.reduce((a, b) => a + b, 0), i = 0;
    while (i < ids.length - 1 && (r -= ws[i]) > 0) i++;
    const id = ids[i], p = plan.find(x => x.id === id && !x.done);
    return { id, args: {}, why: p ? L("on my list: ", "清單上的：") + p.what : reason(id) };
  }
  function reason(id) {
    const c = CAT[id], g = recall().games[id];
    if (mood.irked > 0.55 && c === "rest") return L("i need a minute", "我需要冷靜一下");
    if (GAMES[id]) {
      if (g && g.best && chance(0.6)) return L("my best at " + gname(id) + " is " + g.best + ". it can be beaten", gname(id) + " 我的紀錄是 " + g.best + "，應該能破");
      return pick([L("just one game of " + gname(id), "玩一局" + gname(id) + "就好"), L(gname(id) + ". five minutes. tops", gname(id) + "，最多五分鐘")]);
    }
    const R = { browse: [L("let's see what the internet is up to", "看看網路上有什麼"), L("the phone is free. quick, go online", "電話沒人用，快上網")], mail: [L("did anyone write?", "有人寫信給我嗎？")], diary: [L("i should write this down", "這個得記下來")],
      wordpad: [L("i owe somebody a letter", "我還欠人家一封信")], paint: [L("i feel like drawing", "想畫點東西")], encarta: [L("i was wondering about something", "有件事想查一下")], claude: [L("i'll ask claude", "問問 Claude")], chat: [L("who's online?", "誰在線上？")],
      tv: [L("what's on tv", "電視在演什麼")], music: [L("one song", "聽首歌")], dos: [L("the black window. i know what i'm doing", "黑視窗，我很懂的")], explore: [L("what does this one do?", "這個是幹嘛的？")], bbs: [L("let's call the bbs", "撥去 BBS 看看")],
      idle: [L("where was i", "我剛剛要做什麼來著")], calc: [L("let me work something out", "算一下")] };
    return pick(R[id] || [L("let's try this", "來試試這個")]);
  }
  function follow(id, why, args, p) { if (chance(p == null ? 1 : p) && !threads.some(t => t.id === id)) threads.push({ id, why, args, until: Date.now() + 15 * 60000 }); }

  /* ---------- things happen; BOB is changed by them ---------- */
  function finished(id, seconds) {
    const m = recall(), a = m.acts[id] || (m.acts[id] = { n: 0, like: 0 });
    a.n++; a.last = Date.now(); cats.push(CAT[id] || "tinker");
    if (!log.some(e => e.act === id && Date.now() - e.at < 1000 * (seconds + 5))) log.push({ act: id, at: Date.now(), k: "did" });
    mood.energy = clamp01(mood.energy + (CAT[id] === "rest" ? 0.12 : -0.035 * Math.min(3, seconds / 60)));
    mood.irked *= CAT[id] === "rest" ? 0.35 : 0.72;
    const p = plan.find(x => x.id === id && !x.done); if (p) p.done = true;
    remember();
  }
  function note(act, k, d) { log.push(Object.assign({ act, k, at: Date.now() }, d || {})); if (log.length > 60) log.shift(); }
  /* r: {won, score, unit} → what he makes of it. Lower-is-better scores pass low:true */
  function played(id, r) {
    const m = recall(), g = m.games[id] || (m.games[id] = { n: 0, won: 0, streak: 0 }), a = m.acts[id] || (m.acts[id] = { n: 0, like: 0 });
    const had = g.best, record = r.score != null && (had == null ? false : r.low ? r.score < had : r.score > had);
    g.n++; if (r.won) g.won++;
    if (r.won != null) g.streak = r.won ? Math.max(1, g.streak + 1) : Math.min(-1, g.streak - 1);
    if (r.score != null && (had == null || record)) g.best = r.score;
    const good = record || r.won === true;
    mood.fun = clamp01(mood.fun + (good ? 0.22 : r.won === false ? -0.08 : 0.04));
    mood.irked = clamp01(mood.irked + (good ? -0.4 : r.won === false ? 0.2 + 0.08 * Math.max(0, -g.streak) : 0));
    a.like = Math.max(-0.5, Math.min(0.9, (a.like || 0) + (good ? 0.12 : r.won === false ? -0.04 : 0.02)));
    note(id, "game", { won: r.won, score: r.score, unit: r.unit || "", record });
    if (good) { follow("chat", L("dave has to hear about this", "這個一定要跟 Dave 說"), { friend: "CoolDave2000" }, record ? 0.6 : 0.35); follow("diary", L("writing this one down", "這局要記下來"), {}, 0.25); }
    else if (mood.irked > 0.5) follow("diary", L("i need to complain to somebody", "我需要抱怨一下"), {}, 0.4);
    remember();
    if (record) return pick([L("NEW RECORD: " + r.score + "!!", "新紀錄：" + r.score + "！！"), L(r.score + "! that beats " + had, r.score + "！超過上次的 " + had)]);
    if (r.won) return g.streak > 2 ? L(g.streak + " in a row. i am unstoppable", "連贏 " + g.streak + " 局，擋不住了") : pick([L("ha! got it", "哈！贏了"), L("and THAT is how you do it", "就是這樣玩的"), L("did anybody see that?", "有人看到嗎？")]);
    if (r.won === false) return g.streak < -2 ? L("that's " + -g.streak + " losses in a row. the mouse is broken", "連輸 " + -g.streak + " 局，一定是滑鼠壞了") : pick([L("oh come on", "喔不是吧"), L("i knew it. i KNEW it", "我就知道"), L("that doesn't count", "這局不算")]);
    return pick([L("not bad", "還行"), L("ok. good enough", "可以了")]);
  }
  /* one more? depends on how it went and how he feels */
  const again = (won) => chance(won ? 0.22 : 0.62 - mood.irked * 0.45);
  const tempo = () => 1.12 - mood.energy * 0.22 + (mood.irked > 0.5 ? -0.08 : 0) + (mood.night ? 0.08 : 0);
  const sloppy = () => 0.018 + (1 - mood.energy) * 0.02 + mood.irked * 0.02;
  const patience = () => 0.75 + mood.fun * 0.5 - mood.irked * 0.35;

  /* ---------- what BOB writes. {{a~b}} means he types a, thinks again, writes b ---------- */
  function lineFor(e) {
    const g = gname(e.act);
    if (e.k === "game") {
      const s = e.score != null ? e.score + e.unit : "";
      if (e.record) return L("new record at " + g + ": " + s + ". nobody was watching, so i am writing it down.", g + "破了自己的紀錄：" + s + "。沒人看到，所以我寫下來。");
      if (e.won) return pick([L("won at " + g + (s ? " (" + s + ")" : "") + ". {{obviously~finally}}.", g + "贏了" + (s ? "（" + s + "）" : "") + "。{{當然~終於}}。"), L("beat " + g + " today. felt good.", "今天贏了" + g + "，很爽。")]);
      if (e.won === false) return pick([L("lost at " + g + (s ? " with " + s : "") + ". i blame the {{mouse~chair}}.", g + "輸了" + (s ? "，" + s : "") + "。都怪{{滑鼠~椅子}}。"), L(g + " beat me. we will meet again.", g + "贏了我。後會有期。")]);
      return L("got " + (s || "somewhere") + " in " + g + ".", g + "玩到 " + (s || "一半") + "。");
    }
    if (e.k === "read") return L("read about \"" + e.title + "\" in the encyclopedia. {{interesting~more interesting than school}}.", "在百科全書讀了「" + e.title + "」。{{有趣~比上課有趣}}。");
    if (e.k === "site") return L("the internet had " + e.title + " on it.", "網路上看了" + e.title + "。");
    if (e.k === "mail") return L(e.from + " wrote. subject: \"" + e.subj + "\".", e.from + " 寄信來，主旨「" + e.subj + "」。");
    if (e.k === "talk") return L("talked to " + e.who + ". they said \"" + e.said + "\"", "跟 " + e.who + " 聊天，對方說「" + e.said + "」");
    if (e.k === "drew") return L("drew a " + e.what + ". it looks like a " + e.what + ", mostly.", "畫了" + e.what + "，大致上看得出是" + e.what + "。");
    if (e.k === "sum") return L("worked out that " + e.what + ".", "算出來 " + e.what + "。");
    if (e.k === "asked") return L("asked claude: " + e.what + ".", "問了 Claude：" + e.what + "。");
    return null;
  }
  function diary() {
    const m = recall(), used = log.filter(e => !e.told), seen = new Set(), lines = [];
    for (const e of used.slice().reverse()) { const s = lineFor(e); if (!s || seen.has(e.act + e.k) || lines.length >= 4) continue; seen.add(e.act + e.k); lines.unshift(s); }
    used.forEach(e => { e.told = true; });
    const d = new Date(), when = L(d.toLocaleDateString("en-US", { weekday: "long" }).toLowerCase() + ", " + fmtTime(d).toLowerCase(), "星期" + "日一二三四五六"[d.getDay()] + " " + fmtTime(d));
    if (!lines.length) lines.push(pick([L("just sat down. the computer made the noise. all is well.", "剛坐下來。電腦發出了那個聲音，一切正常。"), L("nothing has happened yet. it is {{early~still early}}.", "還沒發生什麼事，{{很早~還早}}。")]));
    const mind = mood.irked > 0.5 ? L("not my best day.", "今天不太順。") : mood.fun > 0.7 ? L("good day.", "今天不錯。") : pick([L("ok. back to it.", "好，繼續。"), L("the fan is making the sound again.", "風扇又在叫了。"), L("should call mom.", "該打電話給媽了。")]);
    const todo = plan.filter(p => !p.done && p.id !== "diary").slice(0, 2).map(p => "- " + p.what);
    return when + "\n\n" + lines.join("\n") + "\n" + mind + (todo.length && m.sessions % 2 ? "\n\n" + L("still to do:", "還沒做的：") + "\n" + todo.join("\n") : "") + "\n";
  }
  function letter() {
    const news = log.map(lineFor).filter(Boolean).slice(-2);
    return pick([
      L("Dear Aunt Carol,\n\nThank you for the forwards. All of them.\n", "親愛的 Carol 阿姨：\n\n謝謝您轉寄的信，每一封都收到了。\n"),
      L("Dear PenPal,\n\nHow is the weather there? Here it is mostly\nmodem sounds.\n", "親愛的筆友：\n\n你那邊天氣如何？我這邊主要是數據機的聲音。\n"),
      L("To whom it may concern,\n\nI am writing to {{ask for~formally request}} more RAM.\n", "敬啟者：\n\n本人在此{{拜託~正式申請}}增加記憶體。\n")]) +
      (news.length ? "\n" + news.join("\n") + "\n" : "") + L("\nYours,\nBOB\n", "\nBOB 敬上\n");
  }
  function reply(from, subj) {
    const news = log.filter(e => e.k === "game" || e.k === "read").map(lineFor).filter(Boolean).pop();
    const tail = (news ? "\n\n" + news : "") + "\n\n- BOB";
    if (/carol/i.test(from)) return pick([L("Hi Aunt Carol,\n\nI {{deleted~read}} it, don't worry. I will forward it to ten\npeople as soon as I know ten people.", "Carol 阿姨您好：\n\n我{{刪了~看了}}，別擔心。等我認識十個人就轉寄出去。"), (new Date().getDay() === 5 ? L("Hi Aunt Carol,\n\nGot it. It is Friday and nothing amazing has happened,\nbut the day is not over. How is the casserole?", "Carol 阿姨您好：\n\n收到了。今天就是星期五，還沒發生什麼神奇的事，不過今天還沒過完。燉菜還好嗎？") : L("Hi Aunt Carol,\n\nGot it. Nothing amazing has happened yet but it is not\nFriday. How is the casserole?", "Carol 阿姨您好：\n\n收到了。目前還沒發生什麼神奇的事，不過還不到星期五。燉菜還好嗎？"))]) + tail;
    if (/stardust/i.test(from)) return L("hi!!\n\nthe guestbook was fun. i might sign it again. tell Pixel\ni said hello.", "嗨！！\n\n留言簿很好玩，我可能會再簽一次。幫我跟 Pixel 問好。") + tail;
    if (/billing/i.test(from)) return L("Dear My ISP,\n\n150 hours is a lot of hours. I would like to know who used\nthem. (It was me.)", "親愛的 ISP：\n\n150 小時很多。我想知道是誰用掉的。（是我。）") + "\n\n- BOB";
    return null;                                    /* he does not answer strangers with $$$ in the subject */
  }
  /* chat: answer what the friend actually said, otherwise bring up his own news */
  const TALK = [
    [/cat page|cat \(/i, "pixel is the best one on there. tell him i said so", "Pixel 是上面最棒的，幫我轉達"], [/feeding the cat/i, "ok. say hi to pixel", "好，跟 Pixel 說嗨"], [/FTP/i, "mine did that too. i upload everything twice now", "我的也會，我現在都上傳兩次"], [/guestbook/i, "that was me. ok it was me both times", "那是我。好啦兩次都是我"],
    [/midi/i, "the duck one. always the duck one", "鴨子那首，永遠是鴨子那首"], [/webring/i, "what do i have to do. is there a form", "要怎麼加入？要填表嗎"],
    [/99 seconds/i, () => { const b = (recall().games.mine || {}).best; return b ? L("mine is " + b + " on beginner. do not say anything", "我初級是 " + b + " 秒，你什麼都別說") : L("i don't believe you. do it again", "我不信，再來一次"); }],
    [/lan party/i, "i'm in. do i bring the monitor too", "我要去，螢幕也要帶嗎"], [/56k/i, "56!! what do you even do with all that speed", "56！！那麼快是要做什麼"], [/both mouse buttons/i, "clicking the number works too. changed my life", "直接點數字也行，改變了我的人生"], [/defrag/i, "i just like watching the little blocks", "我就是喜歡看那些小方塊"], [/quake or hearts/i, "hearts. i know how that sounds", "傷心小棧。我知道聽起來怎樣"],
    [/2 MILLION|pinball/i, () => { const b = (recall().games.pinball || {}).best; return b ? L("i got " + b + ". it's a start", "我 " + b + " 分，算是個開始") : L("photo or it didn't happen", "沒照片就是沒有"); }],
    [/monster|ski game/i, () => { const b = (recall().games.ski || {}).best; return b > 2000 ? L("I SAW IT. at " + b + " metres", "我看到了！！在 " + b + " 公尺") : L("i only got to " + (b || "like 300") + " metres. now i'm scared", "我才滑到 " + (b || "300 左右") + " 公尺，現在有點怕"); }],
    [/HI HONEY/i, "hi mom. yes it's me", "嗨媽，對，是我"], [/bigger/i, "view, then text size. no, the other one mom", "檢視，然後文字大小。不是，另一個，媽"], [/SENDING/i, "it's sending mom. i can see it", "有傳出來，媽，我看得到"], [/carol/i, "ok ok i'll write to her today", "好好好，我今天就回她"], [/dinner/i, "ok. can it be 6:15", "好。6:15 可以嗎"], [/CAPITALS/i, "press caps lock mom. once", "按一下 Caps Lock，媽。一下就好"],
    [/whats up/i, "not much. computer stuff", "沒幹嘛，玩電腦"], [/mixtape/i, "11 songs!! is one of them a duck", "11 首！！有鴨子那首嗎"], [/book report/i, "mine is about a manual. it had chapters", "我寫的是說明書，它有分章節"], [/phone in 5|g2g|yelling/i, "ok go go go", "好快去快去"]];
  function opener(friend) {
    const e = log.filter(x => x.k === "game" && !x.bragged).pop(), art = log.filter(x => x.k === "read").pop();
    if (friend === "Mom") return pick([L("hi mom", "嗨媽"), L("mom did you need the phone", "媽你要用電話嗎")]);
    if (e) { e.bragged = true; const s = e.score != null ? e.score + e.unit : ""; if (e.record) return L("guess who just got " + s + " at " + gname(e.act), "猜猜誰剛在" + gname(e.act) + "拿到 " + s); if (e.won) return L("just won " + gname(e.act) + ". casually", "剛贏了一局" + gname(e.act) + "，隨便玩玩"); if (e.won === false) return L("do you ever lose at " + gname(e.act) + " on purpose. asking for a friend", "你會故意輸" + gname(e.act) + "嗎，幫朋友問的"); }
    if (art && chance(0.6)) return L("did you know there is a whole article about " + art.title, "你知道百科裡有一整篇在講" + art.title + "嗎");
    return pick([L("hey, you there?", "嘿，在嗎"), L("what are you up to", "在幹嘛"), L("is your internet slow or is it me", "你網路慢嗎還是只有我")]);
  }
  function answer(said) {
    for (const t of TALK) if (t[0].test(said)) return typeof t[1] === "function" ? t[1]() : L(t[1], t[2]);
    return pick([L("haha", "哈哈"), L("really??", "真的？？"), L("tell me about it", "就是說啊")]);
  }
  function question() {                             /* what to ask Claude, given the day so far */
    if (zh()) return pick(["講個笑話", "你能做什麼", "我是誰", "47 * 12"]);
    const g = log.filter(e => e.k === "game").pop(), r = log.filter(e => e.k === "read").pop(), q = [];
    if (r) q.push("write a haiku about " + r.title.toLowerCase()); if (g) q.push("write a haiku about " + gname(g.act));
    q.push("tell me a joke", "tell me a fun fact", "who is dave", "what's the weather", "are you a computer", "what time is it", ((12 + Math.random() * 80) | 0) + " * " + ((3 + Math.random() * 20) | 0));
    return q.slice(0, 2).some(x => /haiku/.test(x)) && chance(0.6) ? q[0] : pick(q);
  }
  /* a sum worth doing */
  function sum() {
    const hrs = 2 + ((Math.random() * 9) | 0), n = 3 + ((Math.random() * 7) | 0);
    return pick([{ keys: "2.95*" + hrs, say: (r) => L(hrs + " extra hours online costs $" + (+r).toFixed(2), "多上網 " + hrs + " 小時要 $" + (+r).toFixed(2)) }, { keys: "19.95*12", say: (r) => L("a year of internet is $" + (+r).toFixed(2), "一年的網路費是 $" + (+r).toFixed(2)) },
      { keys: "1440/" + n * 10, say: (r) => L("one disk holds " + Math.floor(+r) + " files of " + n * 10 + "K", "一片磁片裝得下 " + Math.floor(+r) + " 個 " + n * 10 + "K 的檔案") }, { keys: "365*" + (24 + n), say: (r) => L((24 + n) + " years is " + r + " days", (24 + n) + " 年是 " + r + " 天") }]);
  }
  const think = (en, tw) => { lastThought = L(en, tw); return lastThought; };

  return { begin, next, finished, note, played, again, tempo, sloppy, patience, follow, diary, letter, reply, opener, answer, question, sum, think, gname, L, chance, pick, recall, remember, CAT,
    get mood() { return mood; }, get plan() { return plan; }, get log() { return log; }, minutes };
})();
