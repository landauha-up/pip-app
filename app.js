/* Diaper app prototype (IPD 5510, Hannah Landau). Rebuilt Nov 30 2026 from the approved
   "App screens v1" and "Demo walkthrough" mockups.
   Everything here is SAMPLE data for a pretend family (Henry, Dad, Mom, Nan).
   State lives only in this browser (localStorage). The device and Bluetooth distances are
   simulated: see Settings > Try it out, and tap a distance on the Team page. */

const APP = 'Pip';                 // the app's name
const KEY = 'diaper-app-v6';
const FEEDBACK_URL = 'https://docs.google.com/forms/d/e/1FAIpQLScaP8q5moJUXdaTbvfv9TCxrhUsxv41jsvfjWMHsFe-kJBadw/viewform';
const PIP_CODE = 'henry-pip-7q2x';  // must match PIP_CODE in the Arduino sketch (device/step10)
const BROKER = 'wss://broker.hivemq.com:8884/mqtt'; // free public MQTT server the real device posts to
const PASS_AFTER = 120;            // seconds before an unanswered alert passes on
const SNAP = 15;                   // minutes
const PXH_DAY = 44, PXH_WEEK = 13; // pixels per hour
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9);
const pad = n => String(n).padStart(2, '0');

/* ---------- Dates ---------- */
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => iso(new Date());
function addDays(s, n) { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); }
function dayDiff(a, b) { return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000); }
const weekday = s => new Date(s + 'T12:00:00').getDay();
const mondayOf = s => addDays(s, -((weekday(s) + 6) % 7));
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
function fmt(min, short) {
  min = ((min % 1440) + 1440) % 1440;
  const h = Math.floor(min / 60), m = min % 60, ap = h < 12 ? 'am' : 'pm', h12 = (h + 11) % 12 + 1;
  if (short) return m ? `${h12}:${pad(m)}` : `${h12}`;
  return m ? `${h12}:${pad(m)} ${ap}` : `${h12} ${ap}`;
}
const fmtEnd = m => (m >= 1440 ? 'midnight' : fmt(m));
const clock = ts => { const d = new Date(ts); return fmt(d.getHours() * 60 + d.getMinutes()); };
function dayLabel(s, long) {
  const n = dayDiff(today(), s);
  const base = new Date(s + 'T12:00:00').toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  if (n === 0) return long ? 'Today, ' + base : 'Today';
  if (n === 1) return long ? 'Tomorrow, ' + base : 'Tomorrow';
  return base;
}

/* ---------- People ---------- */
const PEOPLE = {
  dad: { id: 'dad', name: 'Dad', role: 'Admin', color: 'var(--dad)', hex: '#C9C0EC' },
  mom: { id: 'mom', name: 'Mom', role: 'Main caregiver', color: 'var(--mom)', hex: '#CCE5FF' },
  nan: { id: 'nan', name: 'Nan', role: 'Helper, only when scheduled', color: 'var(--nan)', hex: '#E8DCCF', helper: true },
};
const DIST = { near: { label: 'Nearby', m: 2 }, house: { label: 'In the house', m: 9 }, away: { label: 'Away', m: 999 } };
const nm = id => (id === S.me ? 'You' : PEOPLE[id].name);

/* ---------- Sample data ---------- */
function weekPattern(wd) {
  const H = h => Math.round(h * 60);
  const P = {
    0: [[0, 7, 'mom'], [7, 13, 'dad'], [13, 19, 'mom'], [19, 24, 'dad']],
    1: [[0, 6, 'dad'], [6, 14, 'mom'], [14, 21, 'dad'], [21, 24, 'mom']],
    2: [[0, 6, 'dad'], [6, 11, 'mom'], [11, 16, 'nan'], [16, 21.5, 'dad'], [21.5, 24, 'mom']],
    3: [[0, 7, 'mom'], [7, 15, 'mom'], [15, 22, 'dad'], [22, 24, 'dad']],
    4: [[0, 6.5, 'dad'], [6.5, 10.5, 'mom'], [10.5, 16.5, 'nan'], [16.5, 21, 'dad'], [21, 24, 'mom']],
    5: [[0, 6, 'mom'], [6, 13, 'dad'], [13, 20, 'mom'], [20, 24, 'dad']],
    6: [[0, 8, 'dad'], [8, 15, 'mom'], [15, 23, 'dad'], [23, 24, 'mom']],
  }[wd];
  // merge same-person neighbors
  const out = [];
  P.forEach(([a, b, p]) => {
    const last = out[out.length - 1];
    if (last && last[2] === p && last[1] === H(a)) last[1] = H(b); else out.push([H(a), H(b), p]);
  });
  return out;
}
function sampleState() {
  const t = today(), now = Date.now(), blocks = [];
  for (let i = -21; i <= 0; i++) {
    const d = addDays(t, i);
    weekPattern(weekday(d)).forEach(([a, b, p]) => blocks.push({ id: uid(), date: d, start: a, end: b, person: p }));
  }
  return {
    v: 6, me: 'dad', blocks,
    order: ['dad', 'mom', 'nan'],
    dist: { dad: 'near', mom: 'near', nan: 'away' },
    mode: 'closest',
    cal: { google: true, apple: false },
    alerts: { pee: 'silent', poop: 'vibrate' },
    busy: [
      { id: uid(), date: t, start: 11 * 60, end: 12 * 60 + 30, person: 'mom', what: 'Meeting', src: 'Google Calendar' },
      { id: uid(), date: addDays(t, 1), start: 9 * 60, end: 10 * 60, person: 'dad', what: 'Dentist', src: 'Google Calendar' },
    ],
    diaper: { kind: 'clean', level: 0, since: now - 72 * 60000 },
    lastChanged: now - 72 * 60000, changedBy: 'mom', changedHow: 'device',
    connected: true, battery: 80, pack: { tops: 2, plates: 8 },
    alert: null, night: 'auto', daycare: false,
    tipSeen: false, walkDone: false,
    log: [],
  };
}
let S;
function load() {
  try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) { S = null; }
  if (!S || S.v !== 6) S = sampleState();
  // keep sample week rolling: if the last stored day is before today, add history up to today
  const t = today();
  for (let i = -21; i <= 0; i++) {
    const d = addDays(t, i);
    if (!S.blocks.some(b => b.date === d) && dayDiff(d, t) >= 0 && !(S.cleared || []).includes(d))
      weekPattern(weekday(d)).forEach(([a, b, p]) => S.blocks.push({ id: uid(), date: d, start: a, end: b, person: p }));
  }
  S.blocks = S.blocks.filter(b => dayDiff(b.date, t) <= 35 || dayDiff(t, b.date) <= 35);
  if (!S.alerts) S.alerts = { pee: S.vibrateWet ? 'vibrate' : 'silent', poop: S.vibrate === false ? 'silent' : 'vibrate' };
}
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

/* ---------- Schedule logic ---------- */
const blocksOn = d => S.blocks.filter(b => b.date === d).sort((a, b) => a.start - b.start);
function suggestionsFor(d) {
  if (dayDiff(today(), d) <= 0) return [];
  // same weekday in 2 of the last 3 weeks (looking back from today)
  let back = d; while (dayDiff(back, today()) < 0) back = addDays(back, -7);
  const weeks = [back, addDays(back, -7), addDays(back, -14)].map(blocksOn), mine = blocksOn(d);
  return weeks[0].filter(b => weeks.slice(1).some(w => w.some(x => x.start === b.start && x.end === b.end && x.person === b.person)))
    .filter(b => !mine.some(x => x.person === b.person && x.start < b.end && b.start < x.end)) // a confirmed shift replaces that person's guess
    .map(b => ({ id: 'sug-' + d + '-' + b.start, date: d, start: b.start, end: b.end, person: b.person, sug: true }));
}
const planFor = d => [...blocksOn(d), ...suggestionsFor(d)].sort((a, b) => a.start - b.start);
const busyOn = d => (S.cal.google || S.cal.apple) ? S.busy.filter(b => b.date === d) : [];
function isBusy(p, d = today(), m = nowMin()) { return busyOn(d).find(b => b.person === p && b.start <= m && m < b.end); }
const ADMIN = Object.keys(PEOPLE).find(p => PEOPLE[p].role === 'Admin');
// with no confirmed shift at that time, the admin is on duty by default (faded suggestions don't count until confirmed)
function isDefaultDuty(d = today(), m = nowMin()) { return !blocksOn(d).some(b => b.start <= m && m < b.end); }
function dutyAll(d = today(), m = nowMin()) { if (isDefaultDuty(d, m)) return [ADMIN]; const on = blocksOn(d).filter(b => b.start <= m && m < b.end).map(b => b.person); return S.order.filter(p => on.includes(p)); }
function onDutyAt(d = today(), m = nowMin()) { return dutyAll(d, m)[0] || null; }
const nameList = ps => ps.map(p => p === S.me ? 'You' : PEOPLE[p].name).join(' and ');
function nextShiftFor(p) {
  const t = today(), m = nowMin();
  for (let i = 0; i < 8; i++) {
    const d = addDays(t, i);
    const list = planFor(d).filter(b => b.person === p && (i > 0 || b.start > m));
    if (list.length) {
      // merge a run that continues past midnight into one label
      return { date: d, start: list[0].start, end: list[0].end };
    }
  }
  return null;
}
function currentShiftFor(p) {
  const b = blocksOn(today()).find(b => b.person === p && b.start <= nowMin() && nowMin() < b.end);
  if (!b && p === ADMIN && isDefaultDuty()) { const nx = blocksOn(today()).find(x => x.start > nowMin()); return { start: nowMin(), end: nx ? nx.start : 1440, byDefault: true }; }
  return b || null;
}

/* ---------- Routing ---------- */
function canBeAlerted(p) {
  if (isBusy(p)) return false;
  if (PEOPLE[p].helper && !dutyAll().includes(p)) return false;
  return true;
}
function pickTarget(declined = []) {
  const pool = S.order.filter(p => !declined.includes(p) && canBeAlerted(p));
  const onNow = dutyAll(), duty = pool.find(p => onNow.includes(p)) || null;
  if (!pool.length) return { to: null, why: 'Nobody else is free, so everyone is alerted.' };
  if (S.mode === 'closest') {
    const ranked = pool.slice().sort((a, b) => DIST[S.dist[a]].m - DIST[S.dist[b]].m);
    const best = ranked[0];
    if (DIST[S.dist[best]].m >= 999) {
      const d = duty && pool.includes(duty) ? duty : best;
      return { to: d, why: 'Nobody is nearby, so it goes to ' + (d === duty ? 'whoever is on duty.' : 'the next person in line.') };
    }
    const tied = ranked.filter(p => Math.abs(DIST[S.dist[p]].m - DIST[S.dist[best]].m) < 3);
    const tdu = tied.find(p => onNow.includes(p));
    if (tied.length > 1 && tdu) return { to: tdu, why: 'About the same distance, so whoever is on duty gets it.' };
    return { to: best, why: (best === S.me ? "You're" : PEOPLE[best].name + ' is') + ' closest.' };
  }
  if (duty && pool.includes(duty)) return { to: duty, why: (duty === S.me ? "You're" : PEOPLE[duty].name + ' is') + ' on duty.' };
  return { to: pool[0], why: 'Next in the backup order.' };
}
function startAlert() {
  const t = pickTarget([]);
  S.alert = { start: Date.now(), to: t.to, why: t.why, declined: [], onIt: null, deadline: Date.now() + PASS_AFTER * 1000 };
  save();
}
function passAlert(from, reason) {
  const a = S.alert; if (!a) return;
  a.declined.push(from);
  const t = pickTarget(a.declined);
  a.to = t.to; a.why = reason || t.why; a.deadline = Date.now() + PASS_AFTER * 1000; a.passedFrom = from;
  save();
}

/* ---------- Device events (simulated) ---------- */
function setDiaper(kind, level = 0) {
  if (!S.connected && kind !== 'off') { toast("The device isn't connected."); return; }
  const prev = S.diaper;
  S.diaper = { kind, level, since: Date.now(), prev: kind === 'gas' ? prev : null };
  if (kind === 'poop') startAlert();
  if (kind === 'pee') phoneAlert(S.alerts.pee, 'pee');
  save(); render();
}
function deviceButton() {
  if (!S.connected) { toast("The device isn't connected."); return; }
  const who = S.alert ? (S.alert.onIt || S.alert.to || S.me) : (onDutyAt() || S.me);
  S.lastChanged = Date.now(); S.changedBy = who; S.changedHow = 'device';
  S.diaper = { kind: 'clean', level: 0, since: Date.now() };
  S.alert = null;
  S.log.unshift({ at: Date.now(), by: who });
  if (S.pack.plates > 0) S.pack.plates--;
  save(); render();
  toast(`Diaper changed. Everyone's phone updated.`);
}


/* ---------- Real device link (Arduino, device/step10) ----------
   The board sends tiny events: pairing, paired, hi, gas, gasgone, poop, wet, dry, changed.
   Over Wi-Fi they come through the public MQTT server; over USB, Chrome reads lines like {"pip":"gas"}. */
let mq = null, usbPort = null, lastHi = 0, lastEv = '', lastEvAt = 0, wifiNote = 'Off';
const liveLink = () => !!(mq || usbPort);
function handlePip(ev) {
  const now = Date.now();
  if (ev === 'hi') { lastHi = now; if (!S.connected) { S.connected = true; save(); render(); } return; }
  if (ev === lastEv && now - lastEvAt < 1500) return; // same event from USB and Wi-Fi
  lastEv = ev; lastEvAt = now; lastHi = now;
  S.connected = true;
  const k = S.diaper.kind;
  if (ev === 'pairing') { save(); render(); toast("Pairing with Henry's device. Its light blinks blue."); }
  if (ev === 'paired') { save(); render(); toast("Henry's device is connected. Its light stays blue for 3 seconds."); }
  if (ev === 'gas' && k !== 'poop' && k !== 'gas') setDiaper('gas');
  if (ev === 'gasgone' && k === 'gas') { S.diaper = S.diaper.prev && S.diaper.prev.kind !== 'gas' ? S.diaper.prev : { kind: 'clean', level: 0, since: now }; save(); render(); }
  if (ev === 'wet' && k !== 'poop') { if (k === 'gas') S.diaper.prev = { kind: 'pee', level: .5, since: now }; else setDiaper('pee', .5); save(); render(); }
  if (ev === 'dry' && k === 'pee') { S.diaper = { kind: 'clean', level: 0, since: now }; save(); render(); }
  if (ev === 'poop' && k !== 'poop') { setDiaper('poop'); sub = null; tab = 'home'; alertHidden = false; render(); }
  if (ev === 'changed' && (k !== 'clean' || S.alert)) { sub = null; tab = 'home'; deviceButton(); }
}
function loadMqtt(cb) {
  if (window.mqtt) return cb();
  const sc = document.createElement('script'); sc.src = 'vendor/mqtt.min.js'; sc.onload = cb;
  sc.onerror = () => { wifiNote = "Couldn't load"; render(); }; document.head.appendChild(sc);
}
function wifiOn() {
  S.wifi = true; save(); wifiNote = 'Connecting…'; render();
  loadMqtt(() => {
    if (mq || !S.wifi) return;
    mq = window.mqtt.connect(BROKER, { clientId: 'pip-app-' + uid(), reconnectPeriod: 4000, connectTimeout: 10000 });
    mq.on('connect', () => { wifiNote = 'Listening'; mq.subscribe(`pip/${PIP_CODE}/events`); render(); });
    mq.on('reconnect', () => { wifiNote = 'Reconnecting…'; render(); });
    mq.on('offline', () => { wifiNote = 'No internet'; render(); });
    mq.on('message', (t, m) => { try { const d = JSON.parse(String(m)); if (d.pip) handlePip(d.pip); } catch (e) {} });
  });
}
function wifiOff() { S.wifi = false; save(); if (mq) { mq.end(true); mq = null; } wifiNote = 'Off'; render(); }
async function usbConnect() {
  if (!('serial' in navigator)) { toast('USB works in Chrome or Edge on a laptop.'); return; }
  try {
    const port = await navigator.serial.requestPort();
    await port.open({ baudRate: 9600 });
    usbPort = port; render(); toast('Reading Henry\'s device over USB.');
    const dec = new TextDecoderStream(); port.readable.pipeTo(dec.writable).catch(() => {});
    const r = dec.readable.getReader(); let buf = '';
    while (true) {
      const { value, done } = await r.read(); if (done) break;
      buf += value; let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = buf.slice(0, i).trim().match(/^\{"pip":"(\w+)"\}$/); buf = buf.slice(i + 1);
        if (m) handlePip(m[1]);
      }
    }
  } catch (e) {
    toast(usbPort ? 'The USB cable came out.' : 'No device picked. Close the Arduino Serial Monitor first, then try again.');
  }
  usbPort = null; render();
}

/* ---------- Diaper drawing ---------- */
const SHAPE = 'M22,30 Q22,18 34,18 H166 Q178,18 178,30 V62 Q178,82 158,90 Q132,101 127,128 Q123,150 100,150 Q77,150 73,128 Q68,101 42,90 Q22,82 22,62 Z';
const PTS = [[100, 132], [78, 104], [122, 100], [55, 72], [145, 70], [100, 72], [78, 48], [122, 46]];
const drop = (x, y) => `<g transform="translate(${x},${y}) scale(1.7)"><path d="M0,-8 C5,-1 6,3 0,6 C-6,3 -5,-1 0,-8 Z" fill="#E3A600"/><circle cx="-2" cy="1" r="1.5" fill="#fff" opacity=".9"/></g>`;
const bub = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" fill-opacity=".45" stroke="#5C8FD6" stroke-width="2.6"/><circle cx="${x - r * .35}" cy="${y - r * .35}" r="${r * .25}" fill="#fff"/>`;
const POOP = `<g fill="rgba(204,229,255,.14)" stroke="#CCE5FF" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">
  <path d="M-30,12 Q-34,-1 -18,-2 Q0,3 18,-2 Q34,-1 30,12 Q26,21 0,21 Q-26,21 -30,12 Z"/>
  <path d="M-20,-1 Q-25,-13 -10,-14 Q1,-10 10,-14 Q25,-13 20,-1"/>
  <path d="M-10,-14 Q-13,-26 0,-27 Q5,-28 6,-36 Q14,-28 10,-21 Q14,-18 10,-14"/></g>
  <g fill="none" stroke="#CCE5FF" stroke-width="4" stroke-linecap="round"><path d="M-20,-34 q-4,-5 0,-10 q4,-5 0,-10"/><path d="M20,-36 q-4,-5 0,-10 q4,-5 0,-10"/><path d="M1,-44 q-3,-4 0,-8 q3,-4 0,-8"/></g>`;
const swirl = (x, y) => `<g transform="translate(${x},${y}) scale(.5)" stroke-width="1">${POOP}</g>`;
function motif(kind, top, x0, x1, n) {
  let out = '', i = 0;
  for (const [x, y] of PTS) {
    if (y - 10 < top || !(x0 + 10 < x && x < x1 - 10)) continue;
    if (i >= n) break;
    out += kind === 'pee' ? drop(x, y) : kind === 'gas' ? bub(x, y, (4 + (i % 3) * 2) * 1.6) : swirl(x, y);
    i++;
  }
  return out;
}
const LED = { clean: [null, 'off'], pair: ['#3D6BFF', 'blinking blue'], paired: ['#3D6BFF', 'blue for 3 seconds'], pee: ['#FFC21A', 'yellow'], gas: ['#E5383B', 'blinking red'], poop: ['#E5383B', 'solid red'], off: [null, 'off'] };
function ledIcon(c, blink, bright) {
  const light = c ? `<g class="${blink ? 'ledblink' : ''}"><circle cx="22" cy="13" r="${bright ? 10 : 8}" fill="${c}" opacity="${bright ? .5 : .35}"/><circle cx="22" cy="13" r="3.8" fill="${c}"/></g>` : '<circle cx="22" cy="13" r="3.8" fill="#D9DCE6" stroke="#B9BDCC" stroke-width="1"/>';
  return `<svg viewBox="0 0 44 30" width="44" height="30" aria-hidden="true"><rect x="3" y="5" width="38" height="21" rx="10.5" fill="#fff" stroke="#0E004A" stroke-width="1.5"/><path d="M9,20 Q22,25 35,20" fill="none" stroke="#0E004A" stroke-width="1" opacity=".25"/>${light}</svg>`;
}
function lightLegend() {
  const rows = [[null, 0, 0, 'Off', 'Clean, and reading'], ['#FFC21A', 0, 0, 'Yellow', 'Wet. No alert unless you turn it on'], ['#E5383B', 1, 0, 'Blinking red', 'Gas. It fades on its own'], ['#E5383B', 0, 1, 'Solid red', 'Gas that stays means poop. Needs a change'], ['#3D6BFF', 1, 0, 'Blinking blue', 'Pairing, then blue for 3 seconds']];
  return `<div class="legendl">${rows.map(([c, bl, br, name, t]) => `<div>${ledIcon(c, bl, br)}<span><b>${name}</b> ${t}</span></div>`).join('')}</div>`;
}
function diaperSVG(kind, level, night) {
  const id = 'd' + uid(), line = night ? '#CCE5FF' : '#0E004A';
  const blob = (c, r, cy = 105, op = 1) => `<circle cx="100" cy="${cy}" r="${r}" fill="${c}" opacity="${op}" filter="url(#b${id})"/>`;
  let inner = '', style = '', dash = '';
  if (kind === 'pee') inner = blob('#FFE27A', 30 + level * 80) + motif('pee', 150 - level * 110, 40, 160, level < .5 ? 3 : 6);
  if (kind === 'gas') inner = blob('#9CC7F2', 70, 95, .9) + blob('#CCE5FF', 40, 80) + motif('gas', 60, 30, 170, 6);
  if (kind === 'poop') { inner = blob(night ? '#0B0638' : '#0E004A', 95, 110, .95) + `<g transform="translate(100,104) scale(.72)" stroke-width="1">${POOP}</g>`; style = `filter:drop-shadow(0 0 14px ${night ? 'rgba(204,229,255,.55)' : 'rgba(92,106,165,.6)'})`; }
  if (kind === 'off') dash = 'stroke-dasharray="8 8" opacity=".55"';
  return `<svg viewBox="0 0 200 165" style="${style}" aria-hidden="true"><defs><clipPath id="c${id}"><path d="${SHAPE}"/></clipPath>
    <filter id="b${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter></defs>
    <path d="${SHAPE}" fill="#FFFFFF" ${kind === 'off' ? 'opacity=".5"' : ''}/><g clip-path="url(#c${id})">${inner}</g>
    <path d="${SHAPE}" fill="none" stroke="${line}" stroke-width="3.5" stroke-linejoin="round" ${dash}/>
    <path d="M22,40 H178" stroke="${line}" stroke-width="2" opacity=".25"/>
    <rect x="12" y="30" width="16" height="22" rx="6" fill="${line}" opacity=".18"/><rect x="172" y="30" width="16" height="22" rx="6" fill="${line}" opacity=".18"/></svg>`;
}

/* ---------- Shell ---------- */
let tab = 'home', sched = { view: 'day', date: today() }, sub = null;
const isNight = () => S.night === 'on' || (S.night === 'auto' && (new Date().getHours() >= 20 || new Date().getHours() < 6));
const ICONS = {
  home: '<svg viewBox="0 0 24 24"><path d="M3 11 L12 4 L21 11 V20 H14 V14 H10 V20 H3 Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
  schedule: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 10 H21 M8 3 V7 M16 3 V7" stroke="currentColor" stroke-width="2"/></svg>',
  team: '<svg viewBox="0 0 24 24"><circle cx="9" cy="9" r="3.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17" cy="10" r="2.8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 20 C3 15 15 15 15 20 M14 19 C15 15 21 15 21 19" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  gear: '<svg width="22" height="22" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
};
function renderTabs() {
  $('#tabs').innerHTML = ['home', 'schedule', 'team'].map(t =>
    `<button class="tab ${tab === t && !sub ? 'active' : ''}" data-tab="${t}" aria-label="${t}">${ICONS[t]}<span>${t[0].toUpperCase() + t.slice(1)}</span></button>`).join('');
}
function render() {
  const night = isNight();
  const ph = $('#phone');
  ph.classList.toggle('night', night);
  ['clean', 'pee', 'gas', 'poop', 'plain'].forEach(k => ph.classList.remove('bg-' + k));
  if (!night) ph.classList.add('bg-' + (tab === 'home' && !sub ? (!S.connected ? 'plain' : S.diaper.kind) : 'plain'));
  renderTabs();
  const scr = $('#screen');
  const keep = tab === 'schedule' && !sub && $('.tl', scr) ? $('.tl', scr).scrollTop : null;
  scr.innerHTML = sub === 'settings' ? settingsView() : tab === 'home' ? homeView() : tab === 'schedule' ? scheduleView() : teamView();
  if (tab === 'schedule' && !sub) afterSchedule(keep);
  renderAlert();
}

/* ---------- Home ---------- */
function dayBar(d = today(), withNow = true) {
  const list = layoutCols(planFor(d));
  const pct = m => (m / 1440 * 100).toFixed(2) + '%';
  // people on at the same time share the bar's height
  const segs = list.map(b => `<span style="left:${pct(b.start)};width:${pct(b.end - b.start)};background:${PEOPLE[b.person].hex}${b.n > 1 ? `;top:${b.col * 100 / b.n}%;height:${100 / b.n}%` : ''}"></span>`).join('');
  const groups = [];
  list.forEach(b => { const g = groups.find(g => b.start < g.end && g.start < b.end); if (g) { g.end = Math.max(g.end, b.end); g.start = Math.min(g.start, b.start); if (!g.ps.includes(b.person)) g.ps.push(b.person); } else groups.push({ start: b.start, end: b.end, ps: [b.person] }); });
  const names = groups.filter(g => g.end - g.start >= 150).map(g => `<span style="left:${pct((g.start + g.end) / 2)};transform:translateX(-50%);white-space:nowrap"><b>${g.ps.map(p => PEOPLE[p].name).join(' + ')}</b></span>`).join('');
  const ticks = [[0, '12a'], [360, '6a'], [720, '12p'], [1080, '6p'], [1440, '12a']]
    .map(([m, l]) => `<span style="left:${pct(m)};${m === 1440 ? 'transform:translateX(-100%)' : m ? 'transform:translateX(-50%)' : ''}">${l}</span>`).join('');
  return `<div class="dbar wrap"><div class="dbar" style="margin:0">${segs}</div>${withNow ? `<i style="left:${pct(nowMin())}"></i>` : ''}</div>
    <div class="tk">${ticks}</div><div class="tk" style="margin-top:2px">${names}</div>`;
}
function statusWords() {
  const d = S.diaper, a = S.alert;
  if (!S.connected || d.kind === 'off') return ['Unable to read', "The device isn't connected. Check the battery or press and hold its button."];
  if (d.kind === 'poop') {
    if (!a) return ['Needs a change', ''];
    if (a.onIt) return [a.onIt === S.me ? "You're on it" : `${PEOPLE[a.onIt].name}'s on it`, 'Press the device button when the change is done.'];
    if (!a.to) return ['Needs a change', 'Nobody else is free, so everyone was alerted.'];
    if (a.to === S.me) return ['Needs a change', a.why];
    return [a.passedFrom ? `Passed to ${PEOPLE[a.to].name}` : 'Needs a change', a.passedFrom ? `${nm(a.passedFrom)} couldn't, so ${PEOPLE[a.to].name} has the alert.` : `${PEOPLE[a.to].name} has the alert. ${a.why}`];
  }
  if (d.kind === 'gas') return ['Just gas', 'No change needed. Nobody gets an alert.'];
  if (d.kind === 'pee') return [d.level < .5 ? 'A little wet' : 'Wet', d.level < .5 ? 'Not time yet.' : 'Not time yet. Pee alone doesn’t send an alert.'];
  return ['Clean', `Changed at ${clock(S.lastChanged)}`];
}
function homeView() {
  const night = isNight(), d = S.diaper, [word, hint] = statusWords();
  const duties = dutyAll(), duty = duties[0] || null, cur = duty && currentShiftFor(duty), busy = duty && isBusy(duty);
  const mine = currentShiftFor(S.me), next = nextShiftFor(S.me);
  let dutyLine = 'Nobody is scheduled', dutySub = 'Alerts go to whoever is closest.';
  if (duties.length > 1) {
    dutyLine = nameList(duties);
    const busyOnes = duties.filter(p => isBusy(p));
    dutySub = duties.map(p => `${PEOPLE[p].name} until ${fmtEnd(currentShiftFor(p).end)}`).join(', ') + '.' + (busyOnes.length ? ` ${nameList(busyOnes)} ${busyOnes.length > 1 ? 'are' : 'is'} busy, so alerts skip them.` : ' Whoever is closest gets the alert.');
  } else if (duty && cur && cur.byDefault) { dutyLine = `${duty === S.me ? 'You' : PEOPLE[duty].name}, by default`; dutySub = busy ? `${PEOPLE[duty].name} is busy until ${fmt(busy.end)} (${busy.src}). Alerts go to the next person.` : 'No confirmed shift right now, so the admin is on duty.'; }
  else if (duty) { dutyLine = `${duty === S.me ? 'You' : PEOPLE[duty].name}, until ${fmtEnd(cur.end)}`; dutySub = busy ? `${PEOPLE[duty].name} is busy until ${fmt(busy.end)} (${busy.src}). Alerts go to the next person.` : ''; }
  let youT = "YOU'RE NEXT", youL = 'Nothing planned yet';
  if (mine && duties.includes(S.me)) youT = "YOU'RE NEXT AFTER THIS";
  else if (mine) { youT = "YOU'RE ON NOW"; youL = `Until ${fmtEnd(mine.end)}`; }
  if (!(mine && !duties.includes(S.me)) && next) youL = `${dayLabel(next.date)}, ${fmt(next.start)} to ${fmtEnd(next.end)}`;
  const t = new Date();
  return `<div class="top"><h1 style="font-size:26px">Henry</h1><div class="row" style="gap:4px"><span class="r">${fmt(t.getHours() * 60 + t.getMinutes())}</span><button class="icon-btn" data-act="settings" aria-label="Settings">${ICONS.gear}</button></div></div>
  <div class="hero" id="heroBox">${diaperSVG(S.connected ? d.kind : 'off', d.level, night)}
    <div class="word">${esc(word)}</div>${hint ? `<div class="hint">${esc(hint)}</div>` : ''}
    ${d.kind === 'poop' && S.alert && S.alert.to === S.me && !S.alert.onIt ? `<button class="btn primary" style="margin-top:14px" data-act="openAlert">Open the alert</button>` : ''}
  </div>
  <div id="dutyBox">
  <div class="glass"><div class="row">${duty ? `<span class="avs">${duties.map(p => `<span class="av" style="background:${PEOPLE[p].hex}">${PEOPLE[p].name[0]}</span>`).join('')}</span>` : `<span class="av" style="background:var(--track)">?</span>`}
    <div><div class="tiny">On duty now</div><div class="who">${esc(dutyLine)}</div>${dutySub ? `<div class="meta">${esc(dutySub)}</div>` : ''}</div></div></div>
  <div class="glass tappable" data-act="toSched" role="button" tabindex="0" aria-label="Open today's schedule"><div class="row"><span class="av" style="background:${PEOPLE[S.me].hex}">${PEOPLE[S.me].name[0]}</span>
    <div class="grow"><div class="tiny">${youT}</div><div class="who">${esc(youL)}</div></div><span class="chev" aria-hidden="true">›</span></div>${dayBar()}</div>
  </div>`;
}

/* ---------- Alert (full screen, for the person it is routed to) ---------- */
let alertHidden = false;
/* A poop alert vibrates the phone until someone answers. iPhone Safari has no vibration API, so there it stays silent. */
const canVibrate = typeof navigator !== 'undefined' && 'vibrate' in navigator;
let buzzTimer = null;
let audioCtx = null;
function chime(kind) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const notes = kind === 'poop' ? [660, 880, 660] : [520, 660];
    notes.forEach((f, i) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain(), t0 = audioCtx.currentTime + i * 0.22;
      o.type = 'sine'; o.frequency.value = f; o.connect(g); g.connect(audioCtx.destination);
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
      o.start(t0); o.stop(t0 + 0.22);
    });
  } catch (e) {}
}
// what a phone does for an event: 'silent', 'sound', 'vibrate' or 'both'
function phoneAlert(mode, kind) {
  if (mode === 'vibrate' || mode === 'both') { if (canVibrate) try { navigator.vibrate(kind === 'poop' ? [500, 200, 500, 200, 500] : [200, 120, 200]); } catch (e) {} }
  if (mode === 'sound' || mode === 'both') chime(kind);
}
function buzz(on) {
  on = on && S.alerts.poop !== 'silent';
  if (on && !buzzTimer) {
    const go = () => phoneAlert(S.alerts.poop, 'poop');
    go(); buzzTimer = setInterval(go, 8000);
  } else if (!on && buzzTimer) {
    clearInterval(buzzTimer); buzzTimer = null;
    try { navigator.vibrate(0); } catch (e) {}
  }
}
function renderAlert() {
  const el = $('#alert'), a = S.alert;
  const show = a && a.to === S.me && !a.onIt && S.diaper.kind === 'poop' && !alertHidden;
  el.classList.toggle('hidden', !show);
  buzz(show);
  if (!show) return;
  const night = isNight();
  el.classList.toggle('night', night);
  const left = Math.max(0, Math.round((a.deadline - Date.now()) / 1000));
  const nextP = pickTarget([...a.declined, S.me]).to;
  el.innerHTML = `<div class="when">${clock(a.start).toUpperCase()} · ${esc(a.why.toUpperCase())}</div>
    <div class="spacer"></div>
    <div class="hero" style="margin:0">${diaperSVG('poop', 1, night)}</div>
    <div class="word">Henry needs a change</div>
    <div class="hint">${{ silent: 'Silent alert. ', sound: 'Alert with sound. ', vibrate: 'Vibrating alert. ', both: 'Sound and vibrating alert. ' }[S.alerts.poop] || ''}Press the device button when you're done.</div>
    <div class="spacer"></div>
    <div class="actions"><button class="btn primary" data-act="onIt">I'm on it</button>
    <button class="btn outline" data-act="cant">Can't right now</button></div>
    <div class="pass">${nextP ? `Passes to ${PEOPLE[nextP].name} in ${Math.floor(left / 60)}:${pad(left % 60)} if you don't answer` : 'Nobody else is free right now'}</div>`;
}

/* ---------- Schedule ---------- */
function scheduleView() {
  const d = sched.date, wk = sched.view === 'week';
  const label = wk ? (() => { const m = mondayOf(d); return `${new Date(m + 'T12:00:00').toLocaleDateString([], { month: 'short', day: 'numeric' })} to ${new Date(addDays(m, 6) + 'T12:00:00').toLocaleDateString([], { month: 'short', day: 'numeric' })}`; })() : dayLabel(d, true);
  const tip = S.tipSeen ? '' : `<div class="tipcard"><b>Faded shifts are guesses</b><br>We learn from the last few weeks. Double-tap one to confirm it, or double-tap and drag to confirm several. Drag a shift's edge to change its time.<button class="btn" data-act="tipOk">Got it</button></div>`;
  return `<div class="top"><h1>Schedule</h1><button class="icon-btn" data-act="addShift" aria-label="Add a shift" style="font-size:26px">+</button></div>
  ${tip}
  <div class="dhead"><button class="arrow" data-act="prev" aria-label="Previous">‹</button><b>${label}</b><button class="arrow" data-act="next" aria-label="Next">›</button>
    <div class="seg"><button class="${wk ? '' : 'on'}" data-act="dayView">Day</button><button class="${wk ? 'on' : ''}" data-act="weekView">Week</button></div></div>
  <div id="swipeArea">${wk ? weekGrid() : dayGrid()}</div>
  ${!wk && suggestionsFor(d).length ? `<div class="small" style="margin-top:6px"><b style="color:var(--ink)">Not confirmed yet.</b> Until someone confirms, ${PEOPLE[ADMIN].name} (admin) is on duty for any time without a confirmed shift.</div>` : ''}
  <div class="legend"><i style="background:var(--mom)"></i>Mom <i style="background:var(--dad)"></i>Dad <i style="background:var(--nan)"></i>Nan <i class="hatch"></i>Busy (calendar) <i style="border:1.5px dashed var(--indigo);opacity:.6"></i>Suggested</div>`;
}
function layoutCols(list) {
  // overlapping shifts sit side by side: give each a column within its group
  const items = list.slice().sort((a, b) => a.start - b.start || a.end - b.end);
  let group = [], colsEnd = [], groupEnd = -1;
  const flush = () => { group.forEach(x => (x.n = colsEnd.length)); group = []; colsEnd = []; };
  items.forEach(b => {
    if (b.start >= groupEnd) { flush(); groupEnd = -1; }
    let c = colsEnd.findIndex(e => e <= b.start); if (c < 0) { c = colsEnd.length; colsEnd.push(0); }
    colsEnd[c] = b.end; b.col = c; group.push(b); groupEnd = Math.max(groupEnd, b.end);
  });
  flush();
  return items;
}
function blockHTML(b, pxh, compact) {
  const top = b.start / 60 * pxh, h = (b.end - b.start) / 60 * pxh - 2;
  const txt = compact ? (h > 14 ? (b.n > 1 ? PEOPLE[b.person].name[0] : PEOPLE[b.person].name) : '') : `<b>${PEOPLE[b.person].name}${b.sug ? '?' : ''}</b>${h > 34 ? `${fmt(b.start)} to ${fmtEnd(b.end)}` : ''}`;
  const edges = b.sug ? '' : `<div class="edge t" data-edge="start"></div><div class="edge b" data-edge="end"></div>`;
  return `<div class="blk ${b.sug ? 'sug' : ''}" data-id="${b.id}" data-date="${b.date}" style="top:${top}px;height:${h}px;background:${PEOPLE[b.person].hex};--c:${PEOPLE[b.person].hex}${b.n > 1 ? `;right:auto;left:calc(${b.col * 100 / b.n}% + ${b.col ? 1 : 0}px);width:calc(${100 / b.n}% - 1px)` : ''}">${txt}${edges}</div>`;
}
function busyHTML(b, pxh, compact) {
  const top = b.start / 60 * pxh, h = (b.end - b.start) / 60 * pxh - 2;
  return `<div class="busy" style="top:${top}px;height:${h}px" title="${esc(PEOPLE[b.person].name)} busy">${compact ? '' : `<b>${PEOPLE[b.person].name} busy</b>${esc(b.src)} · alerts go to the next person`}</div>`;
}
function dayGrid() {
  const d = sched.date, list = layoutCols(planFor(d));
  const hours = Array.from({ length: 13 }, (_, i) => i * 2).map(h => `<div class="hr" style="top:${h * PXH_DAY}px">${h === 24 ? '' : fmt(h * 60, true) + (h < 12 ? 'a' : 'p')}</div>`).join('');
  const now = d === today() ? `<div class="nowline" style="top:${nowMin() / 60 * PXH_DAY}px"></div>` : '';
  return `<div class="tl" id="tl"><div class="tl-inner" style="height:${24 * PXH_DAY}px">${hours}
    <div class="lane" data-date="${d}" data-pxh="${PXH_DAY}">${list.map(b => blockHTML(b, PXH_DAY)).join('')}${busyOn(d).map(b => busyHTML(b, PXH_DAY)).join('')}</div>${now}</div></div>`;
}
function weekGrid() {
  const m = mondayOf(sched.date);
  const cols = Array.from({ length: 7 }, (_, i) => addDays(m, i)).map(d => {
    const list = layoutCols(planFor(d));
    const nd = new Date(d + 'T12:00:00');
    return `<div class="wc"><button class="wd" data-act="openDay" data-date="${d}" style="width:100%">${nd.toLocaleDateString([], { weekday: 'narrow' })}<b class="${d === today() ? 'today' : ''}">${nd.getDate()}</b></button>
      <div class="wl lane" data-date="${d}" data-pxh="${PXH_WEEK}" style="height:${24 * PXH_WEEK}px">${list.map(b => blockHTML(b, PXH_WEEK, true)).join('')}${busyOn(d).map(b => busyHTML(b, PXH_WEEK, true)).join('')}
      ${d === today() ? `<div class="nowline" style="left:0;top:${nowMin() / 60 * PXH_WEEK}px"></div>` : ''}</div></div>`;
  }).join('');
  const hrs = `<div class="wc whrs"><div class="wd">&nbsp;<b>&nbsp;</b></div><div class="wl" style="height:${24 * PXH_WEEK}px">${[0, 6, 12, 18].map(h => `<span style="top:${h * PXH_WEEK}px">${h === 0 ? '12a' : h === 12 ? '12p' : h < 12 ? h + 'a' : (h - 12) + 'p'}</span>`).join('')}</div></div>`;
  return `<div class="week">${hrs}${cols}</div><div class="small" style="margin-top:6px">Tap a day for detail. Faded shifts are suggestions: double-tap one to confirm it, or double-tap and drag to confirm several. Until they're confirmed, ${PEOPLE[ADMIN].name} (admin) is on duty by default.</div>`;
}
let swipe = null, swipeJustEnded = false;
function onSwipeDown(e) {
  if (e.target.closest('.edge') || sel || drag) return;
  swipe = { x: e.clientX, y: e.clientY, t: Date.now() };
}
function onSwipeUp(e) {
  if (!swipe || sel || drag) { swipe = null; return; }
  const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y; swipe = null;
  if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
  swipeJustEnded = true; setTimeout(() => (swipeJustEnded = false), 80);
  clearTimeout(tapTimer);
  sched.date = addDays(sched.date, (sched.view === 'week' ? 7 : 1) * (dx < 0 ? 1 : -1));
  render();
  const g = $('#swipeArea'); if (g) { g.classList.add(dx < 0 ? 'in-left' : 'in-right'); }
}
function afterSchedule(keep) {
  const area = $('#swipeArea');
  if (area) { area.addEventListener('pointerdown', onSwipeDown); area.addEventListener('pointerup', onSwipeUp); area.addEventListener('pointercancel', () => (swipe = null)); }
  const tl = $('#tl');
  if (tl) tl.scrollTop = keep != null ? keep : Math.max(0, (sched.date === today() ? nowMin() / 60 - 2 : 6) * PXH_DAY);
  $$('.lane').forEach(lane => {
    lane.addEventListener('pointerdown', onLaneDown);
    lane.addEventListener('click', onLaneClick);
  });
}
/* tap, double-tap, and double-tap-and-drag */
let lastDown = { t: 0, x: 0, y: 0 }, tapTimer = null, sel = null, selJustEnded = false;
function later(fn) { clearTimeout(tapTimer); tapTimer = setTimeout(fn, 320); } // wait to see if a second tap is coming
function onLaneClick(e) {
  if (dragJustEnded || selJustEnded || swipeJustEnded) return;
  const lane = e.currentTarget, blk = e.target.closest('.blk'), d = lane.dataset.date, pxh = +lane.dataset.pxh;
  if (e.target.closest('.busy')) { const b = busyOn(d)[0]; toast(`From ${b ? b.src : 'your calendar'}. Alerts skip that person while they're busy.`); return; }
  if (blk && blk.classList.contains('sug')) return later(() => toast('Suggested from past weeks. Double-tap to confirm it, or double-tap and drag to confirm several.'));
  if (pxh === PXH_WEEK) return later(() => { sched.date = d; sched.view = 'day'; render(); });
  if (blk) { const b = S.blocks.find(x => x.id === blk.dataset.id); return later(() => editShift(b)); }
  const r = lane.getBoundingClientRect(), m = Math.floor((e.clientY - r.top) / pxh * 60 / 60) * 60;
  later(() => editShift(null, d, Math.max(0, Math.min(1380, m))));
}
const laneMin = (lane, y) => { const r = lane.getBoundingClientRect(); return Math.max(0, Math.min(1440, Math.round((y - r.top) / +lane.dataset.pxh * 60 / SNAP) * SNAP)); };
function laneAtX(x) { return $$('.lane').find(l => { const r = l.getBoundingClientRect(); return x >= r.left - 2 && x <= r.right + 2; }); }
function clearSel() { $$('.selbox').forEach(x => x.parentNode.removeChild(x)); }
function startSelect(e, lane) {
  clearTimeout(tapTimer); e.preventDefault();
  const blk = e.target.closest('.blk.sug');
  sel = { lane, x0: e.clientX, y0: e.clientY, m0: laneMin(lane, e.clientY), m1: laneMin(lane, e.clientY), d0: lane.dataset.date, d1: lane.dataset.date, moved: false, blk: blk && blk.dataset.id };
  lane.setPointerCapture(e.pointerId);
  lane.addEventListener('pointermove', onSelMove);
  lane.addEventListener('pointerup', onSelEnd, { once: true });
  lane.addEventListener('pointercancel', onSelEnd, { once: true });
}
function selDates(x) {
  const a = x.d0 < x.d1 ? x.d0 : x.d1, n = Math.abs(dayDiff(x.d0, x.d1));
  return Array.from({ length: n + 1 }, (_, i) => addDays(a, i));
}
function drawSel() {
  clearSel();
  const lo = Math.min(sel.m0, sel.m1), hi = Math.max(sel.m0, sel.m1, lo + SNAP);
  for (const d of selDates(sel)) {
    const lane = $(`.lane[data-date="${d}"]`); if (!lane) continue;
    const pxh = +lane.dataset.pxh, box = document.createElement('div');
    box.className = 'selbox'; box.style.top = lo / 60 * pxh + 'px'; box.style.height = (hi - lo) / 60 * pxh + 'px';
    lane.appendChild(box);
  }
}
function onSelMove(e) {
  if (!sel) return;
  if (Math.hypot(e.clientX - sel.x0, e.clientY - sel.y0) > 6) sel.moved = true;
  if (!sel.moved) return;
  const l = +sel.lane.dataset.pxh === PXH_WEEK ? laneAtX(e.clientX) : sel.lane;
  if (l) sel.d1 = l.dataset.date;
  sel.m1 = laneMin(sel.lane, e.clientY);
  drawSel();
}
function onSelEnd() {
  if (!sel) return;
  const s0 = sel; sel = null; selJustEnded = true; setTimeout(() => (selJustEnded = false), 60);
  s0.lane.removeEventListener('pointermove', onSelMove);
  clearSel();
  if (!s0.moved) { if (s0.blk) confirmBlocks([suggestionsFor(s0.d0).find(b => b.id === s0.blk)]); return; }
  const lo = Math.min(s0.m0, s0.m1), hi = Math.max(s0.m0, s0.m1, lo + SNAP);
  confirmBlocks(selDates(s0).flatMap(d => suggestionsFor(d).filter(b => b.start < hi && lo < b.end)));
}
function confirmBlocks(list) {
  list = list.filter(Boolean);
  if (!list.length) return toast('Nothing suggested there to confirm.');
  list.forEach(b => S.blocks.push({ id: uid(), date: b.date, start: b.start, end: b.end, person: b.person }));
  save(); render();
  const b = list[0];
  toast(list.length === 1 ? `Confirmed ${PEOPLE[b.person].name}, ${dayLabel(b.date)} ${fmt(b.start)} to ${fmtEnd(b.end)}.` : `Confirmed ${list.length} shifts.`);
}
// keep a touch double-tap-and-drag from scrolling the page
document.addEventListener('touchmove', e => { if (sel) e.preventDefault(); }, { passive: false });
/* drag edges: the neighboring shift's edge follows and snaps */
let drag = null, dragJustEnded = false;
function onLaneDown(e) {
  const edge = e.target.closest('.edge');
  if (!edge) {
    const now = Date.now(), dbl = now - lastDown.t < 400 && Math.hypot(e.clientX - lastDown.x, e.clientY - lastDown.y) < 30;
    lastDown = dbl ? { t: 0, x: 0, y: 0 } : { t: now, x: e.clientX, y: e.clientY };
    if (dbl) startSelect(e, e.currentTarget);
    return;
  }
  e.preventDefault(); e.stopPropagation();
  const blkEl = edge.closest('.blk'), lane = e.currentTarget, b = S.blocks.find(x => x.id === blkEl.dataset.id); if (!b) return;
  const which = edge.dataset.edge, list = blocksOn(b.date).filter(x => x.id === b.id || x.end <= b.start || x.start >= b.end);
  const neighbor = which === 'end' ? list.find(x => x.start === b.end && x.id !== b.id) : list.find(x => x.end === b.start && x.id !== b.id);
  const after = list.find(x => x.start >= b.end && x.id !== b.id), before = [...list].reverse().find(x => x.end <= b.start && x.id !== b.id);
  drag = { b, which, neighbor, lane, pxh: +lane.dataset.pxh, y0: e.clientY, orig: b[which], nOrig: neighbor ? neighbor[which === 'end' ? 'start' : 'end'] : null,
    min: which === 'end' ? b.start + SNAP : (before && !neighbor ? before.end : neighbor ? neighbor.start + SNAP : 0),
    max: which === 'end' ? (neighbor ? neighbor.end - SNAP : after ? after.start : 1440) : b.end - SNAP, el: blkEl, nEl: neighbor && lane.querySelector(`[data-id="${neighbor.id}"]`) };
  blkEl.classList.add('dragging');
  edge.setPointerCapture(e.pointerId);
  edge.addEventListener('pointermove', onDragMove);
  edge.addEventListener('pointerup', onDragEnd, { once: true });
  edge.addEventListener('pointercancel', onDragEnd, { once: true });
}
function onDragMove(e) {
  if (!drag) return;
  const dm = (e.clientY - drag.y0) / drag.pxh * 60;
  let v = Math.round((drag.orig + dm) / SNAP) * SNAP;
  v = Math.max(drag.min, Math.min(drag.max, v));
  drag.b[drag.which] = v;
  if (drag.neighbor) drag.neighbor[drag.which === 'end' ? 'start' : 'end'] = v;
  const place = (el, x) => { if (!el) return; el.style.top = x.start / 60 * drag.pxh + 'px'; el.style.height = (x.end - x.start) / 60 * drag.pxh - 2 + 'px'; };
  place(drag.el, drag.b); place(drag.nEl, drag.neighbor || {});
  let tip = drag.lane.querySelector('.snaptip');
  if (!tip) { tip = document.createElement('div'); tip.className = 'snaptip'; drag.lane.appendChild(tip); }
  tip.textContent = fmt(v) + (drag.neighbor ? ' · ' + PEOPLE[drag.neighbor.person].name + ' follows' : '');
  tip.style.top = Math.max(0, v / 60 * drag.pxh - 24) + 'px';
  if (drag.pxh === PXH_WEEK) { tip.style.right = 'auto'; tip.style.left = '0'; tip.style.whiteSpace = 'nowrap'; }
}
function onDragEnd() {
  if (!drag) return;
  const changed = drag.b[drag.which] !== drag.orig;
  drag = null; dragJustEnded = true; setTimeout(() => (dragJustEnded = false), 50);
  save(); render();
  if (changed) toast('Shift updated. The next shift snapped to match.');
}
function editShift(b, d, startMin) {
  const isNew = !b;
  const draft = b ? { ...b } : { date: d || sched.date, start: startMin ?? 9 * 60, end: Math.min(1440, (startMin ?? 9 * 60) + 120), person: S.me };
  const people = [draft.person];
  const draw = () => {
    $('#sheetCard').innerHTML = `<h2>${isNew ? 'Add a shift' : 'Edit shift'}</h2><div class="meta">${dayLabel(draft.date, true)}. Pick one person or more. More than one can be on at the same time.</div>
      <div class="pick">${S.order.map(p => `<button class="${people.includes(p) ? 'on' : ''}" data-p="${p}" aria-pressed="${people.includes(p)}">${PEOPLE[p].name}</button>`).join('')}</div>
      <div class="stepper"><span>Starts ${fmt(draft.start)}</span><div><button data-s="-1">−</button><button data-s="1">+</button></div></div>
      <div class="stepper"><span>Ends ${fmtEnd(draft.end)}</span><div><button data-e="-1">−</button><button data-e="1">+</button></div></div>
      <button class="btn primary" data-save>Save</button>${isNew ? '' : '<button class="btn soft" data-del>Remove this shift</button>'}<button class="btn soft" data-close>Cancel</button>`;
  };
  openSheet(draw, e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.p) { const i = people.indexOf(t.dataset.p); if (i < 0) people.push(t.dataset.p); else if (people.length > 1) people.splice(i, 1); }
    if (t.dataset.s) draft.start = Math.max(0, Math.min(draft.end - SNAP, draft.start + 30 * t.dataset.s));
    if (t.dataset.e) draft.end = Math.min(1440, Math.max(draft.start + SNAP, draft.end + 30 * t.dataset.e));
    if (t.hasAttribute('data-save')) {
      // each person gets their own shift; it only replaces that same person's overlapping time
      const ids = b ? [b.id] : [];
      let blocks = S.blocks.filter(x => !b || x.id !== b.id);
      const order = b && people.includes(b.person) ? [b.person, ...people.filter(p => p !== b.person)] : people;
      order.forEach((p, i) => {
        const nb = { ...draft, person: p, id: i === 0 && b ? b.id : uid() };
        const keep = [];
        blocks.forEach(x => {
          if (x.date !== nb.date || x.person !== p || x.end <= nb.start || x.start >= nb.end) return keep.push(x);
          if (x.start < nb.start) keep.push({ ...x, end: nb.start });
          if (x.end > nb.end) keep.push({ ...x, id: uid(), start: nb.end });
        });
        // join it with that person's shifts it touches, so one shift doesn't show as three pieces
        const touch = keep.filter(x => x.date === nb.date && x.person === p && (x.end === nb.start || x.start === nb.end));
        touch.forEach(x => { nb.start = Math.min(nb.start, x.start); nb.end = Math.max(nb.end, x.end); });
        blocks = keep.filter(x => !touch.includes(x)).concat([nb]);
      });
      S.blocks = blocks;
      closeSheet(); save(); render(); toast(people.length > 1 ? `Saved. ${nameList(people)} are both on.`.replace('both', people.length > 2 ? 'all' : 'both') : 'Saved.'); return;
    }
    if (t.hasAttribute('data-del')) { S.blocks = S.blocks.filter(x => x.id !== b.id); closeSheet(); save(); render(); toast('Shift removed.'); return; }
    if (t.hasAttribute('data-close')) { closeSheet(); return; }
    draw();
  });
}

/* ---------- Team ---------- */
function teamView() {
  const duties = dutyAll();
  const rows = S.order.map((p, i) => {
    const dk = S.dist[p];
    return `<div class="lrow"><span class="tiny" style="width:12px;font-size:14px">${i + 1}</span><span class="av" style="background:${PEOPLE[p].hex}">${PEOPLE[p].name[0]}</span>
      <div class="grow"><div class="who" style="font-size:15px">${PEOPLE[p].name}${p === S.me ? ' (you)' : ''}${duties.includes(p) ? ' <span class="dutytag">On duty</span>' : ''}</div><div class="meta">${PEOPLE[p].role}${isBusy(p) ? ' · busy now' : ''}</div></div>
      <button class="dist ${dk === 'away' ? 'away' : ''}" data-act="dist" data-p="${p}" aria-label="Distance for ${PEOPLE[p].name}"><i></i>${DIST[dk].label}</button>
      <div style="display:flex;flex-direction:column;gap:4px"><button class="mini" data-act="up" data-p="${p}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button><button class="mini" data-act="down" data-p="${p}" ${i === S.order.length - 1 ? 'disabled' : ''} aria-label="Move down">↓</button></div></div>`;
  }).join('');
  const t = pickTarget([]);
  return `<div class="top"><h1>Team</h1><button class="r" data-act="invite">+ Invite</button></div>
  <div class="glass"><div class="tiny">Who gets the alert first</div>
    <div class="seg wide" style="margin-top:8px"><button class="${S.mode === 'closest' ? 'on' : ''}" data-act="mode" data-m="closest">Closest</button><button class="${S.mode === 'schedule' ? 'on' : ''}" data-act="mode" data-m="schedule">On schedule</button></div>
    <div class="small" style="margin-top:8px">${S.mode === 'closest' ? 'Closest by Bluetooth goes first. If two people are about as close, whoever is on duty gets it.' : 'Whoever is on duty goes first. If they are busy in their calendar, it goes down the list.'}</div>
    <div class="small" style="margin-top:6px"><b style="color:var(--ink)">Right now:</b> ${t.to ? (t.to === S.me ? 'you' : PEOPLE[t.to].name) : 'everyone'}. ${esc(t.why)}</div></div>
  <div class="glass"><div class="tiny">Backup order</div>${rows}
    <div class="small" style="margin-top:6px">If nobody answers within 2 minutes, it goes down the list. Nan is only alerted when she's on the schedule. Tap a distance to pretend someone moved.</div></div>
  <div class="glass"><div class="row"><span class="devic">${S.connected ? ledIcon(LED[S.diaper.kind] ? LED[S.diaper.kind][0] : null, S.diaper.kind === 'gas', S.diaper.kind === 'poop') : ledIcon(null)}</span>
    <div class="grow"><div class="who" style="font-size:15px">Henry's device</div><div class="meta">${S.connected ? `Connected · ${S.battery}% battery` : 'Not connected'}</div></div></div></div>`;
}

/* ---------- Settings ---------- */
function settingsView() {
  const tog = on => `<span class="tog ${on ? 'on' : ''}"></span>`;
  const sec = (t, rows) => `<div class="tiny section-t">${t}</div><div class="glass" style="padding:2px 16px">${rows}</div>`;
  return `<div class="top"><h1>Settings</h1><button class="r" data-act="closeSettings">Done</button></div>
  ${sec("Henry's device", `<div class="sr"><span>Status</span><span>${S.connected ? 'Connected' : 'Not connected'}</span></div><div class="sr"><span>Battery</span><span>${S.battery}%</span></div><div class="sr"><span>Pack</span><span>${S.pack.tops} tops, ${S.pack.plates} plates left</span></div>`)}
  ${sec('Real device (Arduino prototype)', `<button class="sr" data-act="wifi"><span>Over Wi-Fi <small style="color:var(--sub)">· ${S.wifi ? wifiNote : 'Off'}</small></span>${tog(S.wifi)}</button>
    <button class="sr" data-act="usb"><span>By USB cable</span><span>${usbPort ? 'Reading' : ('serial' in navigator ? 'Connect ›' : 'Chrome on a laptop')}</span></button>`)}
  ${sec('Alerts', `<button class="sr" data-act="toTeam"><span>Who goes first</span><span>${S.mode === 'closest' ? 'Closest' : 'On schedule'} ›</span></button><div class="sr"><span>Same distance</span><span>On duty wins</span></div><div class="sr"><span>Pass on after</span><span>2 min</span></div>`)}
  ${sec('What your phone does', [['pee', 'When it\'s wet (pee)'], ['poop', 'When it needs a change (poop)']].map(([k, label]) => `<div class="sr col"><span>${label}</span><div class="seg wide">${[['silent', 'Silent'], ['sound', 'Sound'], ['vibrate', 'Vibrate'], ['both', 'Both']].map(([m, t]) => `<button class="${S.alerts[k] === m ? 'on' : ''}" data-act="alertMode" data-k="${k}" data-m="${m}">${t}</button>`).join('')}</div></div>`).join('') + `<div class="sr"><small style="color:var(--sub)">A poop alert always fills the screen. ${canVibrate ? 'Vibrate works on Android.' : 'This browser can\'t vibrate (iPhone Safari doesn\'t allow it), so use Sound.'}</small></div>`)}
  ${sec('Calendars', `<button class="sr" data-act="cal" data-c="google"><span>Google Calendar</span>${tog(S.cal.google)}</button><button class="sr" data-act="cal" data-c="apple"><span>Apple Calendar</span>${tog(S.cal.apple)}</button>`)}
  ${sec('Night', `<div class="sr"><span>Night mode</span><div class="seg">${['auto', 'on', 'off'].map(n => `<button class="${S.night === n ? 'on' : ''}" data-act="night" data-n="${n}">${n === 'auto' ? 'After dark' : n[0].toUpperCase() + n.slice(1)}</button>`).join('')}</div></div>`)}
  ${sec('Daycare', `<button class="sr" data-act="daycare"><span>Connect a daycare</span><span>${S.daycare ? 'Connected' : 'Add ›'}</span></button>`)}
  ${sec('Try it out (pretend to be the device)', `
    <button class="sr" data-act="sim" data-k="pee1"><span>Henry pees a little</span><span>›</span></button>
    <button class="sr" data-act="sim" data-k="pee2"><span>Henry pees more</span><span>›</span></button>
    <button class="sr" data-act="sim" data-k="gas"><span>Henry passes gas (fades)</span><span>›</span></button>
    <button class="sr" data-act="sim" data-k="poop"><span>Henry poops (sends an alert)</span><span>›</span></button>
    <button class="sr" data-act="sim" data-k="other"><span>The other person answers "I'm on it"</span><span>›</span></button>
    <button class="sr" data-act="sim" data-k="otherCant"><span>The other person taps "Can't right now"</span><span>›</span></button>
    <button class="sr" data-act="sim" data-k="button"><span>Press the device button (changed)</span><span>›</span></button>
    <button class="sr" data-act="sim" data-k="conn"><span>${S.connected ? 'Disconnect the device' : 'Reconnect the device'}</span><span>›</span></button>`)}
  ${sec('Help', `<button class="sr" data-act="walk"><span>Replay the walkthrough</span><span>›</span></button>
    <a class="sr" href="${FEEDBACK_URL}" target="_blank" rel="noopener" style="text-decoration:none"><span>Give feedback (2 min)</span><span>›</span></a>
    <button class="sr" data-act="reset"><span>Reset sample data</span><span>›</span></button>`)}
  <div class="small" style="text-align:center;margin:14px 0">Prototype with a pretend family. Nothing leaves this browser; the real device link only listens.</div>`;
}

/* ---------- Walkthrough ---------- */
const W = [
  { part: 'Welcome', h: `Meet ${APP}`, b: '[One-line promise: the right person knows when your baby needs a change, and nobody else wakes up.]', r: 'Hero: device on a diaper, phone beside it', cta: 'Start the walkthrough', first: true },
  { part: "What's in the box", h: 'Your pack', b: '3 sensor tops (one is always charging) and 10 soft inner plates, plus the punch.', r: 'Flat lay: 3 tops, 10 plates, punch, charger' },
  { part: "What's in the box", h: 'Charge a top first', b: '[Charging time.] The light glows while it charges.', r: 'Top sitting on the charger, light on', tip: 'Keep one top charging while the other is on your baby.' },
  { part: 'Sync', h: 'Turn on Bluetooth', b: `${APP} uses Bluetooth to find the device and to tell who's closest.`, r: 'Phone with the Bluetooth toggle', cta: 'Turn on' },
  { part: 'Sync', h: 'Press and hold the button', b: 'Hold for 3 seconds, like pairing headphones, until the light blinks blue.', r: 'Close-up: thumb holding the button, light blinking blue', search: true },
  { part: 'Sync', h: 'Connected', b: "This device is now paired to your baby. The light stays blue for 3 seconds, then turns off.", r: 'Device with a solid blue light and a check mark', connected: true },
  { part: 'Put it on', h: 'Punch a small hole', b: 'Front of the diaper, just below the waistband. Lay it flat first.', r: 'Punch going through a flat diaper, hole location marked' },
  { part: 'Put it on', h: 'Push the plate in', b: "From inside the diaper, push the soft plate's post through the hole. The smooth side faces your baby.", r: 'Hand inside the diaper pushing the plate post through', tip: "The plate is bigger than the hole, so it can't pull through." },
  { part: 'Put it on', h: 'Snap the device on', b: 'Press the device onto the post until it clicks.', r: "Device snapping onto the post, 'click' callout" },
  { part: 'Put it on', h: 'Check the light', b: "The light on the device tells you the same thing as the app. When your baby is clean, the light is off. Then put the diaper on as usual.", r: 'Diaper on a baby doll, device light off', cta: 'Looks good', lights: true },
  { coach: '#heroBox', h: "Your baby's diaper", b: 'This is your baby\'s diaper right now. It fills yellow for pee, glows light blue for gas, and turns navy for poop.' },
  { coach: '#dutyBox', h: "Who's on", b: "Who's on duty now, and when you're next. The bar shows today at a glance." },
  { coach: '.alert .actions', alert: true, h: 'Try an alert', b: 'When your baby needs a change, whoever is closest gets this. Tap "I\'m on it", or "Can\'t right now" to pass it on.', above: true },
  { part: 'Done', h: "You're all set", b: '[Short closing line.] You can replay this walkthrough any time in Settings.', r: 'Family moment: everyone asleep, one phone glowing', cta: 'Go to Home', last: true },
];
let wi = -1, searchTimer = null, saved = null;
function startWalk() { wi = 0; saved = JSON.stringify(S); tab = 'home'; sub = null; render(); drawWalk(); }
function endWalk() {
  const done = true;
  $('#walk').classList.add('hidden'); $('#walk').classList.remove('coach'); wi = -1;
  if (saved) { const keepWalk = JSON.parse(saved); S = keepWalk; }
  S.walkDone = done; S.alert = null; alertHidden = false; save(); render();
}
function drawWalk() {
  const s = W[wi], el = $('#walk'), n = W.length;
  clearTimeout(searchTimer);
  el.classList.remove('hidden');
  if (s.coach) {
    el.classList.add('coach');
    if (s.alert) { S.diaper = { kind: 'poop', level: 1, since: Date.now() }; S.alert = { start: Date.now(), to: S.me, why: "You're closest", declined: [], onIt: null, deadline: Date.now() + PASS_AFTER * 1000 }; }
    else { S.diaper = { kind: 'clean', level: 0, since: Date.now() }; S.alert = null; }
    tab = 'home'; sub = null; render();
    requestAnimationFrame(() => {
      const t = $(s.coach), ph = $('#phone').getBoundingClientRect();
      const r = t ? t.getBoundingClientRect() : { top: 80, left: 20, width: ph.width - 40, height: 200 };
      const top = r.top - ph.top - 6, h = r.height + 12;
      const cardTop = s.above ? Math.max(16, top - 190) : top + h + 12;
      el.innerHTML = `<div class="hole" style="left:${r.left - ph.left - 6}px;width:${r.width + 12}px;top:${top}px;height:${h}px"></div>
        <div class="cm" style="top:${Math.min(cardTop, ph.height - 200)}px"><div class="stepn">Step ${wi + 1} of ${n}</div><b>${s.h}</b><br>${esc(s.b)}
        <div style="display:flex;gap:8px"><button class="btn soft" style="flex:none;width:auto;padding:8px 16px;border:2px solid #D5D9E8" data-w="back">Back</button><button class="btn primary" data-w="next">Next</button></div></div>`;
    });
    return;
  }
  el.classList.remove('coach');
  const pct = Math.round(wi / (n - 1) * 100);
  el.innerHTML = `<div class="wtop"><span>${s.part.toUpperCase()}</span>${s.last ? '' : '<button data-w="skip">Skip</button>'}</div>
    <div class="prog"><i style="width:${pct}%"></i></div><div class="stepn">Step ${wi + 1} of ${n}</div>
    <div class="ph"><svg width="34" height="34" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="#8A90B0" stroke-width="1.5"/><circle cx="9" cy="10" r="2" fill="#8A90B0"/><path d="M4 18 l6 -5 l4 3 l3 -2 l4 4" fill="none" stroke="#8A90B0" stroke-width="1.5"/></svg><b>RENDER</b><span>${esc(s.r)}</span></div>
    <div class="wh">${esc(s.h)}</div><div class="wb">${esc(s.b)}</div>
    ${s.lights ? lightLegend() : ''}
    ${s.tip ? `<div class="tipb"><b>Tip</b> ${esc(s.tip)}</div>` : ''}
    ${s.search ? `<div class="srch" id="srch"><span class="spin"></span>Looking for the device...</div>` : ''}
    ${s.connected ? `<div class="glass" style="background:#fff;margin:0"><div class="between"><b>Your baby's device</b><span style="color:#2F7A3E;font-weight:900">✓ ${S.battery}%</span></div></div>` : ''}
    <div class="wfoot">${s.first ? '' : '<button class="back" data-w="back">Back</button>'}<button class="btn primary" data-w="next" ${s.search ? 'disabled style="opacity:.5"' : ''}>${s.search ? 'Searching...' : esc(s.cta || 'Next')}</button></div>`;
  if (s.search) searchTimer = setTimeout(() => {
    const sr = $('#srch'); if (sr) sr.innerHTML = '<span style="color:#2F7A3E;font-weight:900">✓</span> Found your baby\'s device';
    const b = $('[data-w="next"]', el); if (b) { b.disabled = false; b.style.opacity = 1; b.textContent = 'I see it blinking'; }
  }, 2200);
}
$('#walk').addEventListener('click', e => {
  const t = e.target.closest('[data-w]'); if (!t || t.disabled) return;
  const w = t.dataset.w;
  if (w === 'skip') return endWalk();
  if (w === 'back') { wi = Math.max(0, wi - 1); return drawWalk(); }
  if (w === 'next') { if (wi >= W.length - 1) return endWalk(); wi++; drawWalk(); }
});

/* ---------- Sheet, toast ---------- */
let sheetHandler = null;
function openSheet(draw, handler) { draw(); $('#sheet').classList.remove('hidden'); sheetHandler = handler; }
function closeSheet() { $('#sheet').classList.add('hidden'); sheetHandler = null; }
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') return closeSheet(); if (sheetHandler) sheetHandler(e); });
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), 3200); }

/* ---------- Actions ---------- */
document.addEventListener('click', e => {
  const tb = e.target.closest('.tab');
  if (tb) { tab = tb.dataset.tab; sub = null; alertHidden = false; render(); $('#screen').scrollTop = 0; return; }
  const a = e.target.closest('[data-act]'); if (!a || a.closest('#walk')) return;
  const act = a.dataset.act;
  const A = {
    settings: () => { sub = 'settings'; render(); $('#screen').scrollTop = 0; },
    closeSettings: () => { sub = null; render(); },
    toTeam: () => { sub = null; tab = 'team'; render(); },
    toSched: () => { sub = null; tab = 'schedule'; sched.date = today(); sched.view = 'day'; render(); $('#screen').scrollTop = 0; },
    openAlert: () => { alertHidden = false; render(); },
    onIt: () => { S.alert.onIt = S.me; save(); render(); toast("Everyone sees you're on it. Press the device button when you're done."); },
    cant: () => {
      if (wi >= 0) { toast('In the real app this passes it on. Tap Next to keep going.'); return; }
      passAlert(S.me); render(); toast(S.alert.to ? `Passed to ${PEOPLE[S.alert.to].name}.` : 'Nobody else is free, so everyone was alerted.');
    },
    prev: () => { sched.date = addDays(sched.date, sched.view === 'week' ? -7 : -1); render(); },
    next: () => { sched.date = addDays(sched.date, sched.view === 'week' ? 7 : 1); render(); },
    dayView: () => { sched.view = 'day'; render(); },
    weekView: () => { sched.view = 'week'; render(); },
    openDay: () => { sched.date = a.dataset.date; sched.view = 'day'; render(); },
    addShift: () => editShift(null, sched.date, 9 * 60),
    tipOk: () => { S.tipSeen = true; save(); render(); },
    mode: () => { S.mode = a.dataset.m; save(); render(); },
    dist: () => { const k = ['near', 'house', 'away']; S.dist[a.dataset.p] = k[(k.indexOf(S.dist[a.dataset.p]) + 1) % 3]; save(); render(); },
    up: () => { const i = S.order.indexOf(a.dataset.p); if (i > 0) { [S.order[i - 1], S.order[i]] = [S.order[i], S.order[i - 1]]; save(); render(); } },
    down: () => { const i = S.order.indexOf(a.dataset.p); if (i < S.order.length - 1) { [S.order[i + 1], S.order[i]] = [S.order[i], S.order[i + 1]]; save(); render(); } },
    invite: () => toast('In the real app this texts them a link to join Henry\'s team.'),
    cal: () => { S.cal[a.dataset.c] = !S.cal[a.dataset.c]; save(); render(); },
    alertMode: () => { S.alerts[a.dataset.k] = a.dataset.m; save(); render(); phoneAlert(a.dataset.m, a.dataset.k); },
    night: () => { S.night = a.dataset.n; save(); render(); },
    daycare: () => { S.daycare = !S.daycare; save(); render(); toast(S.daycare ? 'Pretend daycare connected. Teachers would see Henry on their room tablet.' : 'Daycare disconnected.'); },
    walk: () => startWalk(),
    reset: () => { if (confirmReset()) { S = sampleState(); S.walkDone = true; save(); sub = null; tab = 'home'; render(); toast('Sample data reset.'); } },
    sim: () => sim(a.dataset.k),
    wifi: () => (S.wifi ? wifiOff() : wifiOn()),
    usb: () => usbConnect(),
  };
  if (A[act]) A[act]();
});
function confirmReset() { return true; }
function sim(k) {
  const other = S.alert && S.alert.to && S.alert.to !== S.me ? S.alert.to : null;
  if (k === 'pee1') { setDiaper('pee', .3); toast('A little wet. No alert.'); }
  if (k === 'pee2') { setDiaper('pee', .75); toast('Wet. Still no alert.'); }
  if (k === 'gas') { setDiaper('gas'); toast('Just gas. It fades on its own in 15 seconds.'); }
  if (k === 'poop') {
    setDiaper('poop');
    sub = null; tab = 'home'; alertHidden = false; render();
    if (S.alert && S.alert.to !== S.me) toast(S.alert.to ? `${PEOPLE[S.alert.to].name} was alerted. ${S.alert.why}` : 'Everyone was alerted.');
  }
  if (k === 'other') { if (!other) return toast('Nobody else has an alert right now. Try "Henry poops" first.'); S.alert.onIt = other; save(); sub = null; tab = 'home'; render(); toast(`${PEOPLE[other].name} is on it.`); }
  if (k === 'otherCant') { if (!other) return toast('Nobody else has an alert right now. Try "Henry poops" first.'); passAlert(other); sub = null; tab = 'home'; alertHidden = false; render(); toast(S.alert.to ? `Passed to ${nm(S.alert.to)}.` : 'Everyone was alerted.'); }
  if (k === 'button') { sub = null; tab = 'home'; deviceButton(); }
  if (k === 'conn') { S.connected = !S.connected; save(); render(); toast(S.connected ? 'Device reconnected.' : 'Device disconnected. The app shows it can\'t read, never Clean.'); }
}

/* ---------- Timers ---------- */
setInterval(() => {
  let changed = false;
  if (S.diaper.kind === 'gas' && !liveLink() && Date.now() - S.diaper.since > 15000) { S.diaper = S.diaper.prev && S.diaper.prev.kind !== 'gas' ? S.diaper.prev : { kind: 'clean', level: 0, since: Date.now() }; changed = true; }
  if (S.alert && !S.alert.onIt && S.alert.to && Date.now() > S.alert.deadline && wi < 0) { const from = S.alert.to; passAlert(from, `${PEOPLE[from].name} didn't answer in 2 minutes.`); changed = true; }
  if (liveLink() && S.connected && lastHi && Date.now() - lastHi > 20000) { S.connected = false; changed = true; } // the device went quiet
  if (changed) { save(); render(); }
  else if (!$('#alert').classList.contains('hidden')) renderAlert();
}, 1000);
setInterval(() => { if (!drag && $('#sheet').classList.contains('hidden') && wi < 0) render(); }, 60000);

/* ---------- Start ---------- */
load(); save(); render();
if (S.wifi) wifiOn();
if (!S.walkDone) startWalk();
