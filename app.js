"use strict";
(() => {
  const P = window.PROGRAM;
  const $ = (s) => document.querySelector(s);
  const view = $("#view"), dock = $("#dock"), tabs = $("#tabs");
  if (!P) {
    view.innerHTML = '<h1>Програмата не се зареди</h1><p>Вероятно има грешка в <b>program.js</b>, най-често липсваща запетая или кавичка след последната промяна. Записаният дневник не е засегнат.</p>';
    return;
  }

  // Навик с няколко часа става по един ред за всеки час, а дихателният цикъл се разгръща в стъпки.
  const HABITS = P.habits.flatMap((h) => {
    const b = h.breath, steps = b
      ? [["Приготви се", b.prep || 5], ...Array.from({ length: b.cycles }, (_, i) =>
        [["Вдишване", b.in, "in"], ["Задържане", b.hold, "hold"], ["Издишване", b.out, "out"]].filter((s) => s[1] > 0).map((s) => [...s, `${i + 1} от ${b.cycles}`])).flat()]
      : h.steps;
    return (h.times || [h.time]).map((time, i) => ({ ...h, steps, time, id: h.times ? `${h.id}-${i + 1}` : h.id }));
  });

  /* ---------- Дати и текст ---------- */
  const DAYS = ["неделя", "понеделник", "вторник", "сряда", "четвъртък", "петък", "събота"];
  const MONTHS = ["януари", "февруари", "март", "април", "май", "юни", "юли", "август", "септември", "октомври", "ноември", "декември"];
  const TYPES = { training: "Тренировка", rest: "Почивка", fast: "Пост" };
  const pad = (n) => String(n).padStart(2, "0");
  const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const date = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d, 12); };
  const shift = (k, n) => { const d = date(k); d.setDate(d.getDate() + n); return key(d); };
  const today = () => key(new Date());
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  const longDate = (k) => { const d = date(k); return `${cap(DAYS[d.getDay()])}, ${d.getDate()} ${MONTHS[d.getMonth()]}`; };
  const shortDate = (k) => { const d = date(k); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`; };
  const fullDate = (k) => `${shortDate(k)}.${k.slice(0, 4)}`;
  const range = (a) => (a[0] === a[1] ? `${a[0]}` : `${a[0]}–${a[1]}`);
  const num = (n) => String(Math.round(n * 10) / 10).replace(".", ",");
  const parse = (s) => { const n = parseFloat(String(s).replace(",", ".")); return Number.isFinite(n) ? n : null; };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const clock = (s) => `${Math.floor(s / 60)}:${pad(s % 60)}`;

  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const I = {
    prev: svg('<path d="M15 5l-7 7 7 7"/>'), next: svg('<path d="M9 5l7 7-7 7"/>'), close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    today: svg('<path d="M8 3v18M8 7h12M8 12h12M8 17h8"/>'), log: svg('<path d="M5 4h14v16H5zM9 9h6M9 13h6"/>'),
    body: svg('<path d="M4 18l5-6 4 3 7-9M4 21h16"/>'), more: svg('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>'),
  };
  const tick = `<span class="tick">${I.check}</span>`;

  /* ---------- Данни, само в това устройство ---------- */
  const STORE = "trenirovki";
  const empty = () => ({ v: 1, days: {}, measures: {}, settings: { sound: true } });
  const isObj = (o) => !!o && typeof o === "object" && !Array.isArray(o);
  let db = empty(), broken = false;
  try {
    const raw = localStorage.getItem(STORE);
    if (raw) {
      const saved = JSON.parse(raw);
      if (!valid(saved)) throw new Error("format");
      db = withIds({ ...empty(), ...saved });
    }
  } catch { broken = true; }

  /* Сливане на два дневника. Всеки запис е отделен лист с път, например "meals/mixl".
     В "t" стои кога последно е променен или изтрит, за да победи по-новата промяна. */
  function withIds(o) {
    for (const d of Object.values(o.days)) {
      const seen = {};
      (d.extra || []).forEach((x) => { const n = `${x.n}|${x.g}`; seen[n] = (seen[n] || 0) + 1; x.id ||= `${n}|${seen[n]}`; });
    }
    return o;
  }
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  function leaves(d) {
    const out = {};
    for (const f of ["type", "menu"]) if (d[f]) out[f] = d[f];
    for (const f of ["habits", "meals"]) for (const [id, v] of Object.entries(d[f] || {})) out[`${f}/${id}`] = v;
    for (const x of d.extra || []) out[`extra/${x.id}`] = x;
    for (const [id, { ex, ...state }] of Object.entries(d.sets || {})) {
      if (Object.keys(state).length) out[`state/${id}`] = state;
      for (const [e, x] of Object.entries(ex || {})) out[`ex/${id}/${e}`] = x;
    }
    return out;
  }
  function fromLeaves(l, t) {
    const d = {};
    for (const [p, v] of Object.entries(l)) {
      const [f, id, e] = p.split("/");
      if (f === "type" || f === "menu") d[f] = v;
      else if (f === "habits" || f === "meals") (d[f] ||= {})[id] = v;
      else if (f === "extra") (d.extra ||= []).push(v);
      else if (f === "state") Object.assign(((d.sets ||= {})[id] ||= {}), v);
      else if (f === "ex") ((((d.sets ||= {})[id] ||= {}).ex ||= {})[e] = v);
    }
    if (Object.keys(t).length) d.t = t;
    return d;
  }
  const flat = (m) => Object.fromEntries(Object.entries(m || {}).flatMap(([k, x]) => ["kg", "cm"].filter((f) => x[f] != null).map((f) => [`${k}/${f}`, x[f]])));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // Слага време на всичко, което е различно от последния запис, включително на изтритото.
  let last = {};
  function snapshot() {
    last = { m: flat(db.measures) };
    for (const [k, d] of Object.entries(db.days)) last[k] = leaves(d);
    last = JSON.parse(JSON.stringify(last));
  }
  function stamp() {
    const now = Date.now(), mark = (rec, a, b) => { for (const p of new Set([...Object.keys(a), ...Object.keys(b)])) if (!same(a[p], b[p])) (rec.t ||= {})[p] = now; };
    for (const [k, d] of Object.entries(db.days)) mark(d, last[k] || {}, leaves(d));
    const mt = { t: db.mt };
    mark(mt, last.m || {}, flat(db.measures)); if (mt.t) db.mt = mt.t;
    snapshot();
  }
  function mergeLeaves(a, ta = {}, b, tb = {}) {
    const out = {}, t = { ...ta };
    for (const p of new Set([...Object.keys(a), ...Object.keys(b), ...Object.keys(tb)])) {
      const x = ta[p] || 0, y = tb[p] || 0;
      const v = y > x ? b[p] : x > y ? a[p] : a[p] ?? b[p];
      if (v != null) out[p] = v;
      if (Math.max(x, y)) t[p] = Math.max(x, y);
    }
    return [out, t];
  }
  // Добавя записите от o към тези в устройството. Връща колко дни и измервания са се променили.
  function merge(o) {
    withIds(o);
    let days = 0, measures = 0;
    const one = P.meals.flatMap((m) => [...new Set(m.items.map((i) => i.one).filter(Boolean))].map((g) => m.items.filter((i) => i.one === g)));
    for (const [k, d] of Object.entries(o.days)) {
      const mine = db.days[k] || {}, before = leaves(mine), [l, t] = mergeLeaves(before, mine.t, leaves(d), d.t);
      for (const g of one) {
        const on = g.map((i) => `meals/${i.id}`).filter((p) => l[p] != null);
        if (on.length > 1) { const keep = on.reduce((a, b) => ((t[b] || 0) > (t[a] || 0) || ((t[b] || 0) === (t[a] || 0) && before[b] != null) ? b : a)); on.forEach((p) => { if (p !== keep) delete l[p]; }); }
      }
      const was = JSON.stringify(Object.entries(before).sort()), now = JSON.stringify(Object.entries(l).sort());
      if (was !== now) days++;
      if (Object.keys(l).length || Object.keys(t).length) db.days[k] = fromLeaves(l, t);
    }
    const [l, t] = mergeLeaves(flat(db.measures), db.mt, flat(o.measures), o.mt), next = {};
    for (const [p, v] of Object.entries(l)) { const [k, f] = p.split("/"); (next[k] ||= {})[f] = v; }
    for (const k of new Set([...Object.keys(next), ...Object.keys(db.measures)])) if (next[k]?.kg !== db.measures[k]?.kg || next[k]?.cm !== db.measures[k]?.cm) measures++;
    db.measures = next; if (Object.keys(t).length) db.mt = t;
    if (o.settings?.protein && !db.settings.protein) db.settings.protein = o.settings.protein;
    snapshot(); // времената идват от двата дневника, не се слагат нови
    return { days, measures };
  }

  function valid(o) {
    const times = (t) => t === undefined || (isObj(t) && Object.values(t).every((n) => typeof n === "number"));
    return isObj(o) && o.v === 1 && isObj(o.days) && isObj(o.measures) && times(o.mt) && (o.settings === undefined || (isObj(o.settings) && [o.settings.protein, o.settings.backup].every((n) => n == null || typeof n === "number"))) &&
      Object.entries(o.days).every(([k, d]) => /^\d{4}-\d\d-\d\d$/.test(k) && isObj(d) && times(d.t) &&
        ["sets", "meals", "habits"].every((f) => d[f] === undefined || isObj(d[f])) && (d.extra === undefined || Array.isArray(d.extra)) &&
        Object.values(d.sets || {}).every((s) => isObj(s) && (s.ex === undefined || (isObj(s.ex) && Object.values(s.ex).every((x) => isObj(x) && [x.r, x.rir, x.kg].every((n) => n == null || typeof n === "number"))))) &&
        Object.values(d.meals || {}).every((g) => typeof g === "number") && (d.extra || []).every((x) => isObj(x) && typeof x.g === "number")) &&
      Object.entries(o.measures).every(([k, m]) => /^\d{4}-\d\d-\d\d$/.test(k) && isObj(m) &&
        [m.kg, m.cm].every((n) => n == null || typeof n === "number"));
  }
  function save() {
    if (broken) { toast("Записаните данни са повредени. Виж „Още“."); return false; }
    stamp();
    try { localStorage.setItem(STORE, JSON.stringify(db)); return true; }
    catch { toast("Записът не успя. Направи резервно копие от „Още“."); return false; }
  }
  const day = (k) => db.days[k] || {};
  const edit = (k) => (db.days[k] ||= {});
  const typeOf = (k) => day(k).type || P.week[DAYS[date(k).getDay()]] || "rest";
  const menuOf = (k) => day(k).menu || P.menus[0].id;
  const setLog = (k, id) => day(k).sets?.[id] || {};
  const setById = (id) => P.sets.find((s) => s.id === id);
  const protein = (k) => Object.values(day(k).meals || {}).reduce((a, b) => a + b, 0) + (day(k).extra || []).reduce((a, x) => a + x.g, 0);
  const target = (k) => (typeOf(k) === "fast" ? P.proteinTargetFast : db.settings.protein || P.proteinTarget);

  // История на упражнение, от най-новото към най-старото
  function history(exId, before = "9999") {
    const out = [];
    for (const k of Object.keys(db.days).sort().reverse()) {
      if (k >= before) continue;
      for (const s of Object.values(db.days[k].sets || {})) if (s.ex?.[exId]?.r != null) out.push({ d: k, ...s.ex[exId] });
    }
    return out;
  }
  const result = (e) => [`${e.r} повт.`, e.rir != null && `RIR ${e.rir}${e.rir === 4 ? "+" : ""}`, e.kg != null && `${num(e.kg)} кг`].filter(Boolean).join(", ");

  /* ---------- Известия и таймер ---------- */
  let toastT;
  function toast(t) {
    const el = $("#toast"); el.textContent = t; el.classList.add("on");
    clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove("on"), 3500);
  }
  let audio, lock, timer = null, tickT;
  function unlockAudio() {
    if (!db.settings.sound) return;
    try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); if (audio.state !== "running") audio.resume(); } catch { /* без звук */ }
  }
  function beep(times) {
    navigator.vibrate?.(Array(times).fill([250, 150]).flat());
    if (!db.settings.sound || !audio) return;
    if (audio.state !== "running") audio.resume();
    for (let i = 0; i < times; i++) {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.4;
      o.frequency.value = 880; o.connect(g).connect(audio.destination);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.7, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o.start(t); o.stop(t + 0.32);
    }
  }
  // Дишането се следи и със затворени очи: всяка фаза има свой тон и своя вибрация.
  const PHASE = { in: [523, [400]], hold: [784, [120, 100, 120]], out: [349, [120, 80, 120, 80, 120]] };
  function phaseSound(kind) {
    const [freq, vib] = PHASE[kind];
    navigator.vibrate?.(vib);
    if (!db.settings.sound || !audio) return;
    if (audio.state !== "running") audio.resume();
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
    o.frequency.value = freq; o.connect(g).connect(audio.destination);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    o.start(t); o.stop(t + 0.85);
  }
  async function keepAwake() {
    if (!timer || lock || document.visibilityState !== "visible") return;
    try {
      const l = await navigator.wakeLock?.request("screen");
      if (!l) return;
      if (!timer) return l.release();
      lock = l; l.addEventListener("release", () => { if (lock === l) lock = null; });
    } catch { /* устройството не го позволява */ }
  }
  function startTimer(steps, done) {
    unlockAudio();
    timer = { steps, i: 0, end: Date.now() + steps[0][1] * 1000, done, over: 0 };
    clearInterval(tickT); tickT = setInterval(tickTimer, 200);
    keepAwake(); drawDock();
  }
  function stopTimer() {
    timer = null; clearInterval(tickT); lock?.release(); lock = null;
    dock.hidden = true; dock.innerHTML = ""; document.body.classList.remove("docked");
  }
  function tickTimer() {
    if (!timer) return;
    const now = Date.now();
    if (timer.over) { if (now - timer.over > 8000) stopTimer(); return; }
    let moved = false;
    while (now >= timer.end && timer.i < timer.steps.length - 1) {
      timer.i++; timer.end += timer.steps[timer.i][1] * 1000; moved = true;
    }
    if (now >= timer.end) {
      timer.over = now; beep(3);
      if (timer.done) { timer.done(); render(); }
      return drawDock();
    }
    if (moved) { const kind = timer.steps[timer.i][2]; if (kind) phaseSound(kind); else beep(2); return drawDock(); }
    const t = dock.querySelector(".t"); if (t) t.textContent = clock(Math.ceil((timer.end - now) / 1000));
  }
  function drawDock() {
    dock.hidden = false; document.body.classList.add("docked"); dock.classList.toggle("over", !!timer.over);
    const [label, sec, kind, cycle] = timer.steps[timer.i], left = Math.max(0, timer.end - Date.now()), guided = timer.steps.some((s) => s[2]);
    dock.innerHTML = timer.over
      ? `<div><span class="l" role="status"><b>${timer.steps.length > 1 ? "Готово" : "Почивката свърши"}</b></span><button class="btn" data-a="timer-stop">Затвори</button></div>`
      : `<div><span class="t" role="timer">${clock(Math.ceil(left / 1000))}</span><span class="l">${kind ? `<b class="phase">${label}</b><br>${cycle}` : esc(label)}</span>
         ${guided ? "" : `<button class="btn" data-a="timer-add" aria-label="Добави 30 секунди">+30</button>`}<button class="btn" data-a="timer-stop">Стоп</button></div>${kind ? `<div class="breath ${kind}" aria-hidden="true"><i style="animation-duration:${sec}s;animation-delay:-${(sec - left / 1000).toFixed(2)}s"></i></div>` : ""}`;
  }

  /* ---------- Екран „Днес“ ---------- */
  let viewDay = null; // null = днес
  const cur = () => viewDay || today();

  // На широк екран всяка част от деня е отделна колона.
  const PARTS = [["Сутрин", "00:00", "10:00"], ["Около обяд", "10:00", "15:00"], ["Следобед", "15:00", "18:00"], ["Вечер", "18:00", "99:99"]];

  function itemsFor(m, k) { return m.items.filter((i) => !i.menu || i.menu === menuOf(k) || day(k).meals?.[i.id] != null); }

  function pageToday() {
    const k = cur(), t = typeOf(k), d = day(k), future = k > today(), dis = future ? " disabled" : "";
    const sets = t === "training" ? P.sets : P.sets.filter((s) => d.sets?.[s.id]);
    const doneN = sets.filter((s) => setLog(k, s.id).done).length;
    const next = future ? null : sets.find((s) => !setLog(k, s.id).done && !setLog(k, s.id).skipped);
    const g = protein(k), tg = target(k);
    const rows = [
      ...HABITS.map((h) => ({ time: h.time, done: !!d.habits?.[h.id], html: rowHabit(h, d, dis), show: h.when })),
      ...sets.map((s) => ({ time: s.time, done: !!setLog(k, s.id).done, cls: "set", html: rowSet(s, k, s === next, dis) })),
      ...P.meals.filter((m) => m.days.includes(t)).map((m) => ({ time: m.time, done: m.items.some((i) => d.meals?.[i.id] != null), html: rowMeal(m, k, dis) })),
    ].sort((a, b) => a.time.localeCompare(b.time));
    const rel = k === today() ? "Днес" : k === shift(today(), -1) ? "Вчера" : k === shift(today(), 1) ? "Утре" : fullDate(k);
    const note = P.dayNotes?.[DAYS[date(k).getDay()]];
    const logged = Object.values(db.days).some((x) => x.sets) || Object.keys(db.measures).length;
    const stale = k === today() && logged && Date.now() - (db.settings.backup || firstUse()) > 21 * 864e5;
    return `
      <header class="head"><button class="icon" data-a="day" data-n="-1" aria-label="Предишен ден">${I.prev}</button>
        <div><p class="muted small">${rel}</p><h1>${longDate(k)}</h1></div>
        <button class="icon" data-a="day" data-n="1" aria-label="Следващ ден"${k >= shift(today(), 7) ? " disabled" : ""}>${I.next}</button></header>
      ${k !== today() ? '<p style="text-align:center"><button class="link" data-a="go-today">Към днешния ден</button></p>' : ""}
      <section class="panel" aria-label="Обобщение">
        <div class="sum"><div>${t === "training" ? `<b>${doneN}<small> от ${sets.length}</small></b><br><span>сета</span>` : `<b>${TYPES[t]}</b><br><span>${t === "fast" ? "до вечеря" : "без сетове"}</span>`}</div>
          <div><b>${num(g)}<small> / ${tg} г</small></b><br><span>протеин</span></div></div>
        <div class="bar"><i style="width:${Math.min(100, (g / tg) * 100)}%"></i></div>
        ${t === "fast" ? "<p>Постът започна вчера след вечеря и свършва тази вечер. Пий вода.</p>" : ""}
        ${note && t !== "fast" ? `<p>${esc(note)}</p>` : ""}
      </section>
      ${stale ? '<p class="notice">Отдавна няма резервно копие. <a href="#more" style="color:inherit">Направи го от „Още“.</a></p>' : ""}
      ${future ? '<p class="notice">Това е планът за деня. Записва се, когато денят дойде.</p>' : ""}
      <div class="parts">${PARTS.map(([name, from, to]) => [name, rows.filter((r) => r.time >= from && r.time < to)]).filter(([, rs]) => rs.length).map(([name, rs]) => `<section class="part"><h2 class="wide-only">${name}</h2>
        <ol class="day">${rs.map((r) => `<li class="${r.cls || ""}${r.done ? " done" : ""}"><time>${r.time}</time><div class="body">${r.html}</div></li>`).join("")}</ol></section>`).join("")}</div>
      ${future ? "" : `<div class="extra"><section class="panel"><h2>Друга храна</h2>
        <div class="row">${P.extras.map((x, i) => `<button class="btn" data-a="extra" data-i="${i}">${esc(x.name)} <span class="num">+${x.g}</span></button>`).join("")}</div>
        <form class="row" data-f="extra"><label class="field grow">Протеин в грамове<input type="text" inputmode="decimal" name="g" autocomplete="off"></label><button class="btn" style="align-self:end">Добави</button></form>
        ${(d.extra || []).map((x, i) => `<div class="row"><span class="grow">${esc(x.n)}, <span class="num">${num(x.g)} г</span></span><button class="btn" data-a="extra-del" data-i="${i}" aria-label="Махни ${esc(x.n)}">Махни</button></div>`).join("")}
      </section>
      <section class="panel"><h2>Промени този ден</h2>
        <p class="muted small">Ако преместиш тренировка или поста.</p>
        <div class="seg">${Object.entries(TYPES).map(([id, n]) => `<button data-a="type" data-id="${id}" aria-pressed="${t === id}">${n}</button>`).join("")}</div>
      </section></div>`}`;
  }
  const firstUse = () => { const k = Object.keys(db.days).concat(Object.keys(db.measures)).sort()[0]; return k ? date(k).getTime() : Date.now(); };

  function rowHabit(h, d, dis) {
    const on = !!d.habits?.[h.id];
    return `<button class="chip" data-a="habit" data-id="${h.id}" aria-pressed="${on}"${dis}>${tick}<span><b>${esc(h.name)}</b><br><span class="muted small">${esc(h.detail)}</span></span></button>
      ${h.warn ? `<p class="muted small">${esc(h.warn)}</p>` : ""}
      ${h.steps && !on && !dis ? `<button class="btn" data-a="habit-timer" data-id="${h.id}">Пусни таймера</button>` : ""}`;
  }
  function rowSet(s, k, next, dis) {
    const l = setLog(k, s.id), n = Object.keys(l.ex || {}).length;
    const state = l.done ? "Направен" : l.skipped ? "Пропуснат" : n ? `Започнат, ${n} от ${s.exercises.length}` : s.minutes;
    return `<h2>${esc(s.name)}</h2><p class="small ${l.done ? "" : "muted"}">${esc(state)}</p>
      <p class="muted small">${s.exercises.map((e) => esc(e.name)).join(" · ")}</p>
      ${s.note && !l.done && !l.skipped ? `<p class="small">${esc(s.note)}</p>` : ""}
      ${dis ? "" : `<button class="btn wide ${next ? "main" : ""}" data-a="open-set" data-id="${s.id}">${l.done || l.skipped ? "Отвори" : n ? "Продължи" : "Започни"}</button>`}`;
  }
  function rowMeal(m, k, dis) {
    const d = day(k), menu = m.items.some((i) => i.menu);
    return `<h3>${esc(m.name)}</h3>
      ${menu ? `<div class="seg" role="group" aria-label="Бобово за деня">${P.menus.map((x) => `<button data-a="menu" data-id="${x.id}" aria-pressed="${menuOf(k) === x.id}"${dis}>${esc(x.name)}</button>`).join("")}</div>` : ""}
      <div class="chips">${itemsFor(m, k).map((i) => `<button class="chip" data-a="meal" data-id="${i.id}" aria-pressed="${d.meals?.[i.id] != null}"${dis}>${tick}<span>${esc(i.name)}</span><span class="g">${i.g} г</span></button>`).join("")}</div>
      ${m.note ? `<p class="muted small">${esc(m.note)}</p>` : ""}`;
  }

  /* ---------- Екран на сет ---------- */
  let S = null; // {k, id, i, short, draft}
  const list = () => { const s = setById(S.id); return S.short && s.short ? s.exercises.slice(0, s.short) : s.exercises; };

  function openSet(id) {
    const k = cur(), s = setById(id), l = setLog(k, id);
    const first = s.exercises.findIndex((e) => !l.ex?.[e.id]);
    S = { k, id, i: first < 0 ? 0 : first, short: !!l.short };
    if (S.i >= list().length) S.i = 0;
    S.summary = !!(l.done || l.skipped);
    loadDraft();
    location.hash = "set";
  }
  function loadDraft() {
    const e = list()[S.i], now = setLog(S.k, S.id).ex?.[e.id], last = history(e.id, S.k)[0];
    if (now) S.draft = { ...now };
    else S.draft = e.noLog ? {} : { r: last?.r ?? e.reps[0], rir: null, kg: last?.kg ?? null, note: last?.note || "", pain: false };
  }
  function advice(e, before) {
    if (e.warmup || e.noLog) return "";
    const [a, b] = history(e.id, before);
    if (a?.pain) return "Миналия път имаше болка в става. Избери по-лесен вариант.";
    if (a && b && a.r >= e.reps[1] && b.r >= e.reps[1] && !b.pain && (a.kg ?? null) === (b.kg ?? null) && (a.note || "") === (b.note || ""))
      return `Два пъти поред стигна ${e.reps[1]}. Време е за ${e.load ? "повече тежест" : "по-труден наклон или вариант"}.`;
    return "";
  }
  function pageSet() {
    const s = setById(S.id), l = setLog(S.k, S.id), ex = list();
    const top = `<header class="head left"><button class="icon" data-a="close-set" aria-label="Затвори сета">${I.close}</button><div><h2>${esc(s.name)}</h2><p class="muted small">${S.k === today() ? esc(s.minutes) : longDate(S.k)}</p></div></header>`;
    if (S.summary) return top + `
      <section class="panel"><h1>${l.skipped ? "Пропуснат сет" : "Сетът е готов"}</h1>
        <table><tbody>${s.exercises.map((e, i) => { const x = l.ex?.[e.id];
          return `<tr><td>${esc(e.name)}${x?.pain ? '<br><span class="pain">Болка в става</span>' : ""}</td><td class="n">${x ? (x.r != null ? result(x) : "готово") : "–"}</td><td class="n"><button class="link" style="padding:0" data-a="edit-ex" data-i="${i}" aria-label="Промени ${esc(e.name)}">Промени</button></td></tr>`; }).join("")}</tbody></table>
        <button class="btn main wide" data-a="close-set">Към деня</button></section>`;
    const e = ex[S.i], d = S.draft, last = history(e.id, S.k)[0], adv = advice(e, S.k), end = S.i === ex.length - 1;
    const label = end ? "Запиши и завърши" : e.rest ? `Запиши и почивай ${clock(e.rest)}` : "Запиши и продължи";
    return top + `
      <ol class="exlist wide-only">${ex.map((x, i) => { const y = l.ex?.[x.id];
        return `<li><button data-a="goto" data-i="${i}" class="${y ? "ok" : ""}"${i === S.i ? ' aria-current="step"' : ""}>${tick}<span><b>${esc(x.name)}</b><br><span class="muted small">${y ? (y.r != null ? result(y) : "готово") : x.noLog ? "загряване" : `${range(x.reps)} повт.${x.perLeg ? " на крак" : ""} · RIR ${range(x.rir)}`}</span></span></button></li>`; }).join("")}</ol>
      <div class="exmain"><div class="dots">${ex.map((x, i) => `<button data-a="goto" data-i="${i}" aria-label="${esc(x.name)}" class="${l.ex?.[x.id] ? "logged" : ""}"${i === S.i ? ' aria-current="step"' : ""}><i></i></button>`).join("")}</div>
      <p class="muted">Упражнение ${S.i + 1} от ${ex.length}</p>
      <h1>${esc(e.name)}</h1>
      ${e.noLog ? "" : `<p class="target">${range(e.reps)} повт.${e.perLeg ? " на крак" : ""} · RIR ${range(e.rir)}</p>`}
      ${e.note ? `<p>${esc(e.note)}</p>` : ""}
      ${e.noLog ? "" : `<p class="muted small">Темпо ${esc(P.tempo)}: ${esc(P.tempoText)}</p>`}
      ${last ? `<p class="notice"><b>Миналия път</b> (${shortDate(last.d)}): ${result(last)}${last.note ? `, ${esc(last.note)}` : ""}${adv ? `<br>${esc(adv)}` : ""}</p>` : ""}
      <form class="panel" data-f="ex">
        ${e.noLog ? "" : `<div><div class="step"><button type="button" data-a="rep" data-n="-1" aria-label="Едно повторение по-малко">−</button>
          <input type="number" inputmode="numeric" name="r" min="0" max="200" value="${d.r}" aria-label="Повторения"><button type="button" data-a="rep" data-n="1" aria-label="Едно повторение повече">+</button></div>
          <p class="unit">повторения${e.perLeg ? " на крак" : ""}</p></div>
        <div><p class="small muted">RIR: още колко можеше да направиш</p><div class="seg">${[0, 1, 2, 3, 4].map((n) => `<button type="button" data-a="rir" data-n="${n}" aria-pressed="${d.rir === n}">${n === 4 ? "4+" : n}</button>`).join("")}</div></div>
        <div class="row" style="align-items:end">${e.load ? `<label class="field" style="width:104px">Тежест, кг<input type="text" inputmode="decimal" name="kg" value="${d.kg == null ? "" : num(d.kg)}" autocomplete="off"></label>` : ""}
          <label class="field grow">Наклон или бележка<input type="text" name="note" maxlength="120" value="${esc(d.note)}" autocomplete="off"></label></div>
        <button type="button" class="chip" data-a="pain" aria-pressed="${!!d.pain}">${tick}<span>Имаше болка в става</span></button>`}
        <button class="btn main wide save">${label}</button>
      </form>
      <div class="row">
        ${end ? "" : '<button class="link grow" data-a="skip-ex">Прескочи упражнението</button>'}
        ${s.short && !S.short && S.i < s.short ? `<button class="link grow" data-a="short">Само първите ${s.short}</button>` : ""}
        ${S.short ? '<button class="link grow" data-a="long">Всички упражнения</button>' : ""}
        ${l.done ? "" : `<button class="link grow" data-a="skip-set">${Object.keys(l.ex || {}).length ? "Завърши дотук" : "Пропусни сета"}</button>`}
      </div></div>`;
  }
  function readForm() {
    const f = $("form[data-f=ex]"); if (!f || !f.r) return;
    const r = parse(f.r.value); S.draft.r = r == null ? null : Math.min(200, Math.max(0, Math.round(r)));
    if (f.kg) { const kg = parse(f.kg.value); S.draft.kg = kg != null && kg >= 0 ? kg : null; }
    S.draft.note = f.note.value.trim();
  }
  const setRec = () => ((edit(S.k).sets ||= {})[S.id] ||= {});
  function saveEx() {
    readForm();
    const ex = list(), e = ex[S.i];
    if (!e.noLog && S.draft.r == null) return toast("Въведи повторенията.");
    const rec = setRec(), was = rec.done;
    const x = { n: e.name };
    if (!e.noLog) { x.r = S.draft.r; if (S.draft.rir != null) x.rir = S.draft.rir; if (S.draft.kg != null) x.kg = S.draft.kg; if (S.draft.note) x.note = S.draft.note; if (S.draft.pain) x.pain = true; }
    (rec.ex ||= {})[e.id] = x; delete rec.skipped;
    if (was) { if (save()) toast("Записано."); S.summary = true; return render(true); }
    if (S.i === ex.length - 1) { finish(rec); }
    else { save(); S.i++; loadDraft(); if (e.rest) startTimer([[`Следва ${list()[S.i].name}`, e.rest]]); else unlockAudio(); }
    render(true);
  }
  function finish(rec) { rec.done = Date.now(); if (S.short) rec.short = true; save(); stopTimer(); S.summary = true; navigator.storage?.persist?.(); }

  /* ---------- Дневник ---------- */
  let logTab = "days", logEx = null;
  function pageLog() {
    const seg = `<h1>Дневник</h1><div class="seg" style="margin:14px 0">
      <button data-a="logtab" data-id="days" aria-pressed="${logTab === "days"}">По дни</button><button data-a="logtab" data-id="ex" aria-pressed="${logTab === "ex"}">По упражнения</button></div>`;
    if (logTab === "days") {
      const ks = Object.keys(db.days).filter((k) => Object.values(day(k).sets || {}).some((s) => s.ex) || protein(k) > 0).sort().reverse();
      return seg + (ks.length ? `<div class="cards">${ks.slice(0, 60).map((k) => {
        const ss = Object.entries(day(k).sets || {}).filter(([, s]) => s.ex);
        return `<details class="panel"><summary><span>${longDate(k)}<br><span class="muted small">${[ss.length && `${ss.length} ${ss.length === 1 ? "сет" : "сета"}`, protein(k) && `${num(protein(k))} г протеин`].filter(Boolean).join(" · ")}</span></span></summary>
          ${ss.map(([id, s]) => `<h3>${esc(setById(id)?.name || "Стар сет")}</h3><table><tbody>${Object.values(s.ex).map((x) => `<tr><td>${esc(x.n)}${x.note ? `<br><span class="muted small">${esc(x.note)}</span>` : ""}${x.pain ? '<br><span class="pain">Болка в става</span>' : ""}</td><td class="n">${x.r != null ? result(x) : "готово"}</td></tr>`).join("")}</tbody></table>`).join("")}
          <button class="btn" data-a="open-day" data-k="${k}">Отвори деня</button></details>`; }).join("")}</div>`
        : '<p class="panel">Тук ще се появят тренировките, след като запишеш първия сет от „Днес“.</p>');
    }
    const names = new Map();
    P.sets.forEach((s) => s.exercises.forEach((e) => { if (!e.noLog) names.set(e.id, e.name); }));
    Object.keys(db.days).forEach((k) => Object.values(day(k).sets || {}).forEach((s) => Object.entries(s.ex || {}).forEach(([id, x]) => { if (x.r != null && !names.has(id)) names.set(id, x.n); })));
    if (!names.has(logEx)) logEx = [...names.keys()].find((id) => history(id).length) || [...names.keys()][0];
    const h = history(logEx);
    return seg + `<label class="field">Упражнение<select data-c="logex">${[...names].map(([id, n]) => `<option value="${esc(id)}"${id === logEx ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
      <section class="panel exlog" style="margin-top:14px">${h.length ? `<div><h2>Повторения</h2>${chart("reps", h.map((x) => ({ d: x.d, y: x.r, t: result(x) })).reverse(), "")}</div>
        <table><thead><tr><th>Дата</th><th class="n">Повт.</th><th class="n">RIR</th><th class="n">Кг</th><th>Бележка</th></tr></thead><tbody>${h.map((x) => `<tr><td>${shortDate(x.d)}</td><td class="n">${x.r}</td><td class="n">${x.rir == null ? "–" : x.rir === 4 ? "4+" : x.rir}</td><td class="n">${x.kg == null ? "–" : num(x.kg)}</td><td>${esc(x.note || "")}${x.pain ? ' <span class="pain">Болка</span>' : ""}</td></tr>`).join("")}</tbody></table>`
        : "<p>Още няма записи за това упражнение.</p>"}</section>`;
  }

  /* ---------- Графика: една линия, докосване показва точката ---------- */
  const charts = {}, wide = matchMedia("(min-width: 1000px)");
  function chart(id, pts, unit) {
    if (pts.length < 2) return `<p class="muted">Графиката се появява след втория запис.</p>`;
    pts = pts.slice(-60);
    const W = wide.matches ? 620 : 340, H = wide.matches ? 260 : 190, L = 34, R = 14, T = 12, B = 28;
    let lo = Math.min(...pts.map((p) => p.y)), hi = Math.max(...pts.map((p) => p.y));
    const step = [1, 2, 5, 10, 20, 50].find((s) => (hi - lo) / s <= 3) || 100;
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step; if (hi === lo) { lo -= step; hi += step; } lo = Math.max(0, lo);
    const t0 = date(pts[0].d).getTime(), t1 = date(pts.at(-1).d).getTime();
    const x = (d) => L + 6 + ((date(d).getTime() - t0) / (t1 - t0 || 1)) * (W - L - R - 6), y = (v) => H - B - ((v - lo) / (hi - lo)) * (H - T - B);
    let grid = ""; for (let v = lo; v <= hi + 1e-9; v += step) grid += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 7}" y="${y(v) + 5}" text-anchor="end">${num(v)}</text>`;
    charts[id] = pts.map((p) => ({ ...p, x: x(p.d), unit, W }));
    const lastI = pts.length - 1;
    return `<p class="read" id="read-${id}" aria-live="polite">${readout(charts[id][lastI])}</p>
      <svg class="chart" data-chart="${id}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Графика от ${fullDate(pts[0].d)} до ${fullDate(pts[lastI].d)}. Стойностите са в таблицата отдолу.">${grid}
      <text x="${L + 6}" y="${H - 6}">${shortDate(pts[0].d)}</text>${t1 > t0 ? `<text x="${W - R}" y="${H - 6}" text-anchor="end">${shortDate(pts[lastI].d)}</text>` : ""}
      <polyline class="ln" points="${pts.map((p) => `${x(p.d).toFixed(1)},${y(p.y).toFixed(1)}`).join(" ")}"/>
      ${pts.map((p, i) => `<circle cx="${x(p.d).toFixed(1)}" cy="${y(p.y).toFixed(1)}" r="${pts.length > 25 && i < lastI ? 3 : 5}" class="${i === lastI ? "sel" : ""}"/>`).join("")}</svg>`;
  }
  const readout = (p) => `${fullDate(p.d)}: ${p.t || `${num(p.y)} ${p.unit}`}`;
  function touchChart(ev) {
    const el = ev.target.closest?.("[data-chart]"); if (!el) return;
    const pts = charts[el.dataset.chart], b = el.getBoundingClientRect(), px = ((ev.clientX - b.left) / b.width) * pts[0].W;
    let best = 0; pts.forEach((p, i) => { if (Math.abs(p.x - px) < Math.abs(pts[best].x - px)) best = i; });
    el.querySelectorAll("circle").forEach((c, i) => c.classList.toggle("sel", i === best));
    $(`#read-${el.dataset.chart}`).textContent = readout(pts[best]);
  }

  /* ---------- Тегло и талия ---------- */
  function pageBody() {
    const ks = Object.keys(db.measures).sort(), m = db.measures;
    const part = (f, name, unit) => {
      const pts = ks.filter((k) => m[k][f] != null).map((k) => ({ d: k, y: m[k][f] }));
      if (!pts.length) return "";
      const diff = pts.at(-1).y - pts[0].y;
      return `<section class="panel"><h2>${name}</h2>${pts.length > 1 ? `<p class="muted">${diff ? `${diff > 0 ? "+" : "−"}${num(Math.abs(diff))} ${unit}` : "Без промяна"} от ${fullDate(pts[0].d)}</p>` : ""}${chart(f, pts, unit)}</section>`;
    };
    return `<h1>Тегло и талия</h1><div class="bodygrid">
      <form class="panel" data-f="body" style="margin-top:14px"><p>Веднъж седмично, сутрин, преди хранене.</p>
        <label class="field">Дата<input type="date" name="d" value="${today()}" max="${today()}" required></label>
        <div class="row"><label class="field grow">Тегло, кг<input type="text" inputmode="decimal" name="kg" autocomplete="off"></label><label class="field grow">Талия, см<input type="text" inputmode="decimal" name="cm" autocomplete="off"></label></div>
        <button class="btn main wide">Запиши</button></form>
      ${part("kg", "Тегло", "кг")}${part("cm", "Талия", "см")}
      ${ks.length ? `<section class="panel"><h2>Всички записи</h2><table><thead><tr><th>Дата</th><th class="n">Кг</th><th class="n">См</th><th></th></tr></thead><tbody>${[...ks].reverse().map((k) => `<tr><td>${fullDate(k)}</td><td class="n">${m[k].kg == null ? "–" : num(m[k].kg)}</td><td class="n">${m[k].cm == null ? "–" : num(m[k].cm)}</td><td class="n"><button class="link" style="padding:0" data-a="body-del" data-k="${k}" aria-label="Изтрий записа от ${fullDate(k)}">Изтрий</button></td></tr>`).join("")}</tbody></table></section>` : ""}</div>`;
  }

  /* ---------- Още ---------- */
  function pageMore() {
    const b = db.settings.backup;
    return `<h1>Още</h1><div class="cols">
      ${broken ? '<section class="panel" style="margin-top:14px"><h2>Данните не се четат</h2><p>Нищо не е изтрито, но записът е спрян. Изтегли суровите данни, после възстанови от копие или започни начисто.</p><button class="btn" data-a="raw">Изтегли суровите данни</button></section>' : ""}
      <section class="panel" style="margin-top:14px"><h2>Резервно копие</h2>
        <p>Дневникът е само в това устройство. Запазвай копие веднъж месечно, например в облака си.</p><p>Телефонът и компютърът имат отделни дневници. За да събереш записите, запази копие на единия и го добави на другия. Нищо не се изтрива и не се удвоява. Ако един запис е променян и на двете места, остава по-новият.</p>
        <p class="muted small">${b ? `Последно копие: ${fullDate(key(new Date(b)))}` : "Още няма копие."}</p>
        <button class="btn main wide" data-a="export"${broken ? " disabled" : ""}>Запази копие</button>
        <label class="field">Добави записите от копие<input type="file" accept=".json,application/json" data-c="import" style="display:block;width:100%;padding:10px 0"></label></section>
      <section class="panel"><h2>Настройки</h2>
        <form data-f="protein" class="row"><label class="field grow">Дневна цел за протеин, г<input type="text" inputmode="numeric" name="g" value="${db.settings.protein || P.proteinTarget}"></label><button class="btn" style="align-self:end">Запази</button></form>
        <button class="chip" data-a="sound" aria-pressed="${!!db.settings.sound}">${tick}<span>Звук на таймера</span></button>
        <p class="muted small">На iPhone звукът не се чува в безшумен режим. Таймерът държи екрана включен, но ако го заключиш, може да не прозвучи.</p></section>
      <section class="panel"><h2>Правила</h2><ul class="plain">${P.tips.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></section>
      <section class="panel"><h2>Цялата програма</h2>
        <p>${Object.entries(P.week).filter(([, t]) => t === "training").map(([d], i) => (i ? d : cap(d))).join(", ")}. Темпо ${esc(P.tempo)}.</p>
        ${P.sets.map((s) => `<details><summary>${s.time} · ${esc(s.name)}</summary><table><tbody>${s.exercises.map((e) => `<tr><td>${esc(e.name)}</td><td class="n">${e.noLog ? "загряване" : `${range(e.reps)}${e.perLeg ? " на крак" : ""}<br><span class="muted">RIR ${range(e.rir)}</span>`}</td></tr>`).join("")}</tbody></table></details>`).join("")}
        <p class="muted small">Версия на програмата: ${esc(P.version)}</p></section>
      <section class="panel"><h2>Като приложение</h2><p><b>iPhone:</b> отвори страницата в Safari, натисни Споделяне и „Към начален екран“.</p><p><b>Android:</b> отвори менюто на Chrome и избери „Добавяне към началния екран“.</p><p><b>Компютър:</b> в Chrome или Edge натисни иконата за инсталиране в края на адресното поле.</p>
        <p>Направи го преди първия запис и после отваряй само от иконата. На iPhone иконата и Safari пазят отделни дневници.</p></section>
      <section class="panel"><h2>Изтриване</h2><button class="btn bad" data-a="wipe">Изтрий всички записи</button></section></div>`;
  }
  async function download(text, name) {
    const file = new File([text], name, { type: "application/json" });
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return true; }
      catch (e) { if (e.name === "AbortError") return false; }
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = name;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return true;
  }
  async function restore(file) {
    let o; try { o = JSON.parse(await file.text()); } catch { /* невалиден файл */ }
    if (!valid(o)) { toast("Това не е копие от това приложение. Нищо не е променено."); return render(); }
    if (broken && !confirm("Повредените данни в това устройство ще бъдат заменени с копието. Да продължа ли?")) return render();
    broken = false;
    const n = merge(o);
    if (save()) toast(n.days + n.measures ? `Добавено от копието: дни ${n.days}, измервания ${n.measures}.` : "Всичко от копието вече е тук.");
    render();
  }

  /* ---------- Действия ---------- */
  const A = {
    day(b) { const k = shift(cur(), +b.dataset.n); viewDay = k === today() ? null : k; render(true); },
    "go-today"() { viewDay = null; render(true); },
    "open-day"(b) { viewDay = b.dataset.k === today() ? null : b.dataset.k; location.hash = "today"; },
    type(b) { const d = edit(cur()); d.type = b.dataset.id; if (d.type === P.week[DAYS[date(cur()).getDay()]]) delete d.type; save(); render(); },
    menu(b) { edit(cur()).menu = b.dataset.id; save(); render(); },
    habit(b) { const h = (edit(cur()).habits ||= {}); if (h[b.dataset.id]) delete h[b.dataset.id]; else h[b.dataset.id] = true; save(); render(); },
    "habit-timer"(b) {
      const h = HABITS.find((x) => x.id === b.dataset.id), k = cur();
      startTimer(h.steps, () => { (edit(k).habits ||= {})[h.id] = true; save(); });
    },
    meal(b) {
      const id = b.dataset.id, meal = P.meals.find((m) => m.items.some((i) => i.id === id)), it = meal.items.find((i) => i.id === id), m = (edit(cur()).meals ||= {});
      if (m[id] != null) delete m[id];
      else { if (it.one) meal.items.forEach((i) => { if (i.one === it.one) delete m[i.id]; }); m[id] = it.g; }
      save(); render();
    },
    extra(b) { const x = P.extras[+b.dataset.i]; (edit(cur()).extra ||= []).push({ n: x.name, g: x.g, id: newId() }); save(); render(); },
    "extra-del"(b) { edit(cur()).extra.splice(+b.dataset.i, 1); save(); render(); },
    "open-set"(b) { unlockAudio(); openSet(b.dataset.id); },
    "close-set"() { location.hash = "today"; },
    goto(b) { S.i = +b.dataset.i; loadDraft(); render(true); },
    "edit-ex"(b) { S.short = false; S.i = +b.dataset.i; S.summary = false; loadDraft(); render(true); },
    rep(b) { readForm(); S.draft.r = Math.min(200, Math.max(0, (S.draft.r ?? 0) + +b.dataset.n)); $("form[data-f=ex]").r.value = S.draft.r; },
    rir(b) { readForm(); const n = +b.dataset.n; S.draft.rir = S.draft.rir === n ? null : n; render(); },
    pain() { readForm(); S.draft.pain = !S.draft.pain; render(); },
    "skip-ex"() { S.i++; loadDraft(); render(true); },
    short() { readForm(); S.short = true; render(); },
    long() { readForm(); S.short = false; render(); },
    "skip-set"() {
      const rec = setRec();
      if (Object.keys(rec.ex || {}).length) { finish(rec); return render(true); }
      rec.skipped = true; save(); stopTimer(); location.hash = "today";
    },
    logtab(b) { logTab = b.dataset.id; render(); },
    "body-del"(b) { if (confirm(`Да изтрия ли записа от ${fullDate(b.dataset.k)}?`)) { delete db.measures[b.dataset.k]; save(); render(); } },
    async export() {
      const s = JSON.stringify(db, null, 1);
      if (await download(s, `trenirovki-${today()}.json`)) { db.settings.backup = Date.now(); save(); render(); }
    },
    raw() { download(localStorage.getItem(STORE) || "", `trenirovki-povredeni-${today()}.json`); },
    sound() { db.settings.sound = !db.settings.sound; save(); if (db.settings.sound) { unlockAudio(); beep(1); } render(); },
    wipe() { if (confirm("Да изтрия ли всички записи от това устройство? Това не може да се върне без резервно копие.")) { broken = false; db = empty(); last = {}; S = null; save(); render(); toast("Всички записи са изтрити."); } },
    "timer-stop"() { stopTimer(); },
    "timer-add"() { unlockAudio(); if (timer && !timer.over) { timer.end += 30000; drawDock(); } },
  };
  const F = {
    ex: saveEx,
    extra(f) { const g = parse(f.g.value); if (g == null || g <= 0 || g > 200) return toast("Въведи грамове между 1 и 200."); (edit(cur()).extra ||= []).push({ n: "Друга храна", g, id: newId() }); save(); render(); },
    body(f) {
      const kg = parse(f.kg.value), cm = parse(f.cm.value), k = f.d.value;
      if (!k || k > today()) return toast("Избери дата до днес.");
      if (kg == null && cm == null) return toast("Въведи тегло или талия.");
      if ((kg != null && (kg < 30 || kg > 300)) || (cm != null && (cm < 40 || cm > 250))) return toast("Провери числата, изглеждат необичайни.");
      const m = (db.measures[k] ||= {}); if (kg != null) m.kg = kg; if (cm != null) m.cm = cm;
      if (save()) toast("Записано."); render();
    },
    protein(f) { const g = parse(f.g.value); if (g == null || g < 30 || g > 300) return toast("Въведи цел между 30 и 300 г."); db.settings.protein = Math.round(g); if (save()) toast("Целта е запазена."); render(); },
  };
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-a]"); if (b && !b.disabled) A[b.dataset.a]?.(b); });
  document.addEventListener("submit", (e) => { const f = e.target.closest("[data-f]"); if (f) { e.preventDefault(); F[f.dataset.f](f); } });
  document.addEventListener("change", (e) => {
    const c = e.target.dataset.c;
    if (c === "logex") { logEx = e.target.value; render(); }
    if (c === "import" && e.target.files[0]) restore(e.target.files[0]);
  });
  document.addEventListener("pointerdown", touchChart);
  document.addEventListener("pointermove", touchChart);

  /* ---------- Навигация ---------- */
  const PAGES = { today: pageToday, set: pageSet, log: pageLog, body: pageBody, more: pageMore };
  const TABS = [["today", "Днес", I.today], ["log", "Дневник", I.log], ["body", "Тегло", I.body], ["more", "Още", I.more]];
  let shown;
  function render(top) {
    let page = location.hash.slice(1); if (!PAGES[page] || (page === "set" && !S)) page = "today";
    const a = document.activeElement?.dataset, sel = a?.a && `[data-a="${a.a}"]` + ["id", "i", "n", "k"].map((x) => (a[x] != null ? `[data-${x}="${CSS.escape(a[x])}"]` : "")).join("");
    view.innerHTML = PAGES[page]();
    tabs.innerHTML = TABS.map(([id, n, i]) => `<a href="#${id}"${id === page || (id === "today" && page === "set") ? ' aria-current="page"' : ""}>${i}${n}</a>`).join("");
    document.body.classList.toggle("in-set", page === "set"); document.body.dataset.page = page;
    if (top || page !== shown) scrollTo(0, 0); else if (sel) view.querySelector(sel)?.focus({ preventScroll: true });
    shown = page;
  }
  addEventListener("hashchange", () => render(true));
  wide.addEventListener("change", () => { if (shown === "log" || shown === "body") render(); });
  let lastDay = today();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    tickTimer(); keepAwake();
    if (today() !== lastDay) { lastDay = today(); if (shown === "today") { viewDay = null; render(true); } }
  });
  // Ако приложението е отворено в два прозореца, вторият взема новите записи.
  addEventListener("storage", (e) => {
    if (e.key !== STORE || !e.newValue) return;
    try { const o = JSON.parse(e.newValue); if (valid(o)) { db = withIds({ ...empty(), ...o }); snapshot(); if (shown !== "set") render(); } } catch { /* пропусни */ }
  });

  snapshot();
  render(true);
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
