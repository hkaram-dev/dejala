'use strict';
/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
let store = {}; try { store = localStorage; } catch {}
let lang = store.lang || (navigator.language?.startsWith('fr') ? 'fr' : 'en');
const t = (k, l = lang) => STR[l][k] ?? k;
const fmt = (d, l = lang) => new Date(d).toLocaleString(l === 'fr' ? 'fr-FR' : 'en-GB', { dateStyle:'medium', timeStyle:'medium' });
const fmtTz = (p, l) => `${fmt(p.at, l)} (UTC${p.tz >= 0 ? '+' : '-'}${Math.abs(p.tz) / 60})`;
const stepsFor = (ph, optional) => STEPS.filter(s => (!s.only || s.only === ph) && (optional || !s.opt));
const stepName = (id, l = lang) => id === 'extra' ? t('extra', l) : STEPS.find(s => s.id === id)[l][0];
let toastTimer;
const toast = m => { const e = $('#toast'); e.textContent = m; e.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => e.classList.remove('on'), 3200); };
const fail = e => { console.error(e); toast(t(e?.name === 'QuotaExceededError' ? 'full' : 'err')); };
let urls = [];
const url = b => { const u = URL.createObjectURL(b); urls.push(u); return u; };
const P = window.DEJALA_TEST || null; // set only by the private test page, which has no URL routes or direct downloads
const go = h => { if (P) P.go(h); else location.hash = h; };
const ask = (msg, yes = t('del'), no = t('cancel'), cls = 'danger') => new Promise(ok => {
  const d = document.createElement('dialog');
  d.innerHTML = `<form method="dialog" class="stack"><p>${esc(msg)}</p><button class="btn ${cls}" value="yes">${esc(yes)}</button><button class="btn" value="no" autofocus>${esc(no)}</button></form>`;
  d.onclose = () => { ok(d.returnValue === 'yes'); d.remove(); };
  document.body.append(d); d.showModal();
});

/* ---------- storage (IndexedDB, on this phone only) ---------- */
const dbp = new Promise((ok, no) => {
  const r = indexedDB.open('dejala', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('trips', { keyPath:'id' }); r.result.createObjectStore('photos', { keyPath:'id' }).createIndex('trip', 'tripId'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function tx(names, mode, fn) {
  const db = await dbp;
  return new Promise((ok, no) => {
    const x = db.transaction(names, mode), req = fn(x);
    x.oncomplete = () => ok(req?.result); x.onerror = x.onabort = () => no(x.error);
  });
}
const getTrips = () => tx('trips', 'readonly', x => x.objectStore('trips').getAll());
const getTrip = id => tx('trips', 'readonly', x => x.objectStore('trips').get(id));
const putTrip = v => tx('trips', 'readwrite', x => x.objectStore('trips').put(v));
const getPhoto = id => tx('photos', 'readonly', x => x.objectStore('photos').get(id));
// Sorted by time, with each close-up right after the damage photo it belongs to (p.of).
const getPhotos = async id => {
  const ps = await tx('photos', 'readonly', x => x.objectStore('photos').index('trip').getAll(id)), ids = new Map(ps.map(p => [p.id, p]));
  for (const p of ps) Object.defineProperty(p, 'parent', { value: ids.get(p.of) }); // not enumerable, so never saved
  return ps.sort((a, b) => (a.parent || a).at - (b.parent || b).at || a.at - b.at);
};
let resume = null; // guided camera to return to after a damage photo
// Any change to the evidence makes the previously sent report out of date.
const change = (tripId, phase, fn) => tx(['trips', 'photos'], 'readwrite', x => {
  fn(x.objectStore('photos'));
  const s = x.objectStore('trips'), g = s.get(tripId);
  g.onsuccess = () => { const v = g.result; v[phase].sentAt = null; s.put(v); };
});
const delTrip = (id, photos) => tx(['trips', 'photos'], 'readwrite', x => { photos.forEach(p => x.objectStore('photos').delete(p.id)); x.objectStore('trips').delete(id); });

/* ---------- shared views ---------- */
function plan(have, cur, link) {
  const dots = STEPS.filter(s => s.x).map(s => {
    const c = `class="${have.has(s.id) ? 'has' : ''} ${cur === s.id ? 'cur' : ''}"`;
    const m = `<circle class="dot" cx="${s.x}" cy="${s.y}" r="${link ? 11 : 13}"/>${have.has(s.id) && cur !== s.id ? `<path class="ck" d="M${s.x - 5} ${s.y}l4 4 7-8"/>` : ''}`;
    return link ? `<a href="${link(s.id)}" ${c} aria-label="${esc(s[lang][0])}"><circle cx="${s.x}" cy="${s.y}" r="19" fill="transparent"/>${m}</a>` : `<g ${c}>${m}</g>`;
  }).join('');
  return `<svg class="plan" viewBox="0 0 200 322" ${link ? '' : 'aria-hidden="true"'}><path class="body" d="M58 78Q60 46 100 44Q140 46 142 78V246Q140 278 100 280Q60 278 58 246Z"/><path class="gl" d="M66 118Q100 78 134 118L126 140H74ZM74 236H126L132 254Q100 266 68 254ZM64 130L70 146V228L64 240ZM136 130L130 146V228L136 240Z"/>${dots}</svg>`;
}
const SHAPES = {
  box:'<path d="M5 30V5H40M160 5H195V30M195 120V145H160M40 145H5V120"/>',
  front:'<path d="M30 128V82Q32 66 48 60L62 28Q100 18 138 28L152 60Q168 66 170 82V128H148V116H52V128ZM62 58Q100 52 138 58M40 84H62M138 84H160M80 98H120V108H80Z"/>',
  side:'<path d="M8 104V80Q12 66 46 62L74 36Q108 26 142 38L166 62Q190 66 193 82V104H174A19 19 0 0 0 136 104H68A19 19 0 0 0 30 104Z"/><circle cx="49" cy="106" r="14"/><circle cx="155" cy="106" r="14"/>',
  wheel:'<circle cx="100" cy="75" r="68"/><circle cx="100" cy="75" r="44"/>'
};
// The outline faces left; seen from the car's right side, the nose points right.
const outline = (v, s) => { const g = BODIES[v.body ?? guessBody(v.car)]?.[s.shape] || SHAPES[s.shape]; return s.id === 'right' ? `<g transform="matrix(-1 0 0 1 200 0)">${g}</g>` : g; };
const topBar = (back, right = '') => `<div class="top"><a class="lnk" href="${back}">‹ ${t('back')}</a>${right}</div>`;
const phaseStatus = (trip, ph, n) => trip[ph].sentAt ? `<span class="ok">${t('sent')} ${esc(fmt(trip[ph].sentAt))}</span>` : n ? `<span class="warn">${t('notSent')}</span>` : `<span class="mut">${t('notStarted')}</span>`;

/* ---------- screens ---------- */
async function home() {
  const trips = (await getTrips()).sort((a, b) => b.createdAt - a.createdAt);
  const cards = await Promise.all(trips.map(async v => {
    const ps = await getPhotos(v.id), n = ph => ps.filter(p => p.phase === ph).length;
    return `<a class="card tight" href="#/t/${v.id}"><div class="row"><h2>${esc(v.agency)}</h2>${v.plate ? `<span class="plate">${esc(v.plate)}</span>` : ''}</div>
      ${['pickup', 'return'].map(ph => `<div class="row"><span>${t(ph)}</span>${phaseStatus(v, ph, n(ph))}</div>`).join('')}</a>`;
  }));
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  app.innerHTML = `<div class="stack"><div class="top" style="margin:0"><h1 class="logo" role="img" aria-label="Déjàlà">D<i class="up">e</i>j<i class="dn">a</i>l<i class="dn">a</i></h1><button class="lnk" id="lang" lang="${lang === 'fr' ? 'en' : 'fr'}">${lang === 'fr' ? 'English' : 'Français'}</button></div>
    ${trips.length ? '' : `${plan(new Set(['front', 'fl', 'wfl', 'left']), 'wrl')}<p class="slogan">${t('slogan')}</p><p>${t('tagline')}</p>`}
    <a class="btn pri" href="#/new">${t('newTrip')}</a>${cards.join('')}
    <p class="mut">${t('private')}</p>${P ? `<p class="mut">${t('testNote')}</p>` : installed ? '' : `<p class="mut">${t('install')}</p>`}</div>`;
  $('#lang').onclick = () => { lang = lang === 'fr' ? 'en' : 'fr'; try { store.lang = lang; } catch {} route(); };
}

async function form(id, next) {
  const v = id ? await getTrip(id) : { name: store.name || '', reportLang: 'fr' };
  if (!v) return go('#/');
  const f = (k, a = '', hint = '') => `<label>${t(k)}<input name="${k}" value="${esc(v[k])}" ${a}>${hint && `<small>${hint}</small>`}</label>`;
  app.innerHTML = `${topBar(id ? `#/t/${id}` : '#/')}<form class="stack" novalidate><h1>${id ? t('edit') : t('newTrip')}</h1>
    ${f('agency', 'required autocomplete="off"')}${f('email', 'type="email" inputmode="email" autocapitalize="off" autocomplete="off"', t('emailHint'))}
    <div class="two">${f('plate', 'autocapitalize="characters" autocomplete="off"')}${f('car', 'autocomplete="off" list="models"')}</div><datalist id="models">${SUGGEST.map(m => `<option value="${m}">`).join('')}</datalist>
    <label>${t('body')}<select name="body"><option value="">${t('std')}</option>${Object.entries(BODIES).map(([k, b]) => `<option value="${k}">${b[lang]}</option>`).join('')}</select><small>${t('bodyHint')}</small></label>
    ${f('contract', 'autocomplete="off"')}${f('name', 'autocomplete="name"')}
    <label>${t('reportLang')}<select name="reportLang"><option value="fr">Français</option><option value="en">English</option></select></label>
    <button class="btn pri">${id ? t('save') : t('start')}</button></form>`;
  const fm = $('form'); fm.reportLang.value = v.reportLang; fm.body.value = v.body ?? guessBody(v.car);
  let manual = !!v.body && v.body !== guessBody(v.car);
  fm.body.onchange = () => { manual = true; };
  fm.car.oninput = () => { if (!manual) fm.body.value = guessBody(fm.car.value); };
  fm.onsubmit = async e => {
    e.preventDefault();
    if (!fm.agency.value.trim()) return fm.agency.focus(), fm.agency.reportValidity();
    if (!fm.email.checkValidity()) return fm.email.focus(), toast(t('invalid'));
    const d = Object.fromEntries([...new FormData(fm)].map(([k, x]) => [k, x.trim()]));
    d.plate = d.plate.toUpperCase();
    try {
      const n = id ? { ...await getTrip(id), ...d } : { id: crypto.randomUUID(), createdAt: Date.now(), pickup: {}, return: {}, ...d };
      await putTrip(n); try { store.name = d.name; } catch {}
      navigator.storage?.persist?.();
      const dest = next ? `#/t/${id}/send/${next}` : `#/t/${id}`;
      if (id) P ? go(dest) : location.replace(dest);
      else if (P) go(`#/t/${n.id}/cam/pickup`);
      else { history.replaceState(null, '', `#/t/${n.id}`); go(`#/t/${n.id}/cam/pickup`); }
    } catch (x) { fail(x); }
  };
}

async function tripView(id, ph) {
  resume = null;
  const v = await getTrip(id); if (!v) return go('#/');
  const ps = await getPhotos(id), has = p => ps.some(x => x.phase === p);
  ph ||= v.pickup.sentAt || has('return') ? 'return' : 'pickup';
  const cur = ps.filter(p => p.phase === ph), by = new Map(cur.filter(p => p.step !== 'extra').map(p => [p.step, p]));
  const S = stepsFor(ph), n = S.filter(s => by.has(s.id)).length;
  const link = s => by.has(s) ? `#/t/${id}/p/${by.get(s).id}` : `#/t/${id}/cam/${ph}/${s}`;
  app.innerHTML = `${topBar('#/', `<a class="lnk" href="#/t/${id}/edit">${t('edit')}</a>`)}<div class="stack">
    <div class="tight"><h1>${esc(v.agency)}</h1><div class="row" style="justify-content:flex-start">${v.plate ? `<span class="plate">${esc(v.plate)}</span>` : ''}<span class="mut">${esc(v.car)}</span></div></div>
    <div class="two" role="group">${['pickup', 'return'].map(p => `<a class="btn ${p === ph ? 'pri' : ''}" ${p === ph ? 'aria-current="page"' : ''} href="#/t/${id}/${p}">${t(p)}</a>`).join('')}</div>
    <div class="row"><strong>${n}/${S.length} ${t('shots')}</strong>${phaseStatus(v, ph, cur.length)}</div>
    ${plan(new Set(by.keys()), null, link)}
    <a class="btn ${n < S.length ? 'pri' : ''}" href="#/t/${id}/cam/${ph}">${t(!cur.length ? 'takePhotos' : n < S.length ? 'cont' : 'addPhotos')}</a>
    <section class="card stack"><div class="tight"><h2>${t('dashT')}</h2><p class="mut">${t('dashHint')}</p></div>
    <div class="two"><label>${t('odo')}<input id="odo" inputmode="numeric" placeholder="km" value="${esc(v[ph].odo)}"></label><label>${t('fuel')}<input id="fuel" placeholder="${t('fuelPh')}" value="${esc(v[ph].fuel)}"></label></div>
    <div class="two gauge">${[['dash', 'addPic'], ...(by.has('dash') || by.has('dash2') ? [['dash2', 'addPic2']] : [])].map(([k, add]) => `<a class="th" href="${link(k)}" aria-label="${esc(stepName(k))}">${by.has(k) ? `<img src="${url(by.get(k).blob)}" alt="">` : `<span class="ph">${t(add)}</span>`}</a>`).join('')}</div></section>
    ${cur.length ? `<a class="btn ${n === S.length && !v[ph].sentAt ? 'pri' : ''}" href="#/t/${id}/send/${ph}">${t('prepare')}</a>` : `<p class="mut">${t('needPhotos')}</p>`}
    ${has('pickup') && has('return') ? `<a class="btn" href="#/t/${id}/compare">${t('compare')}</a>` : ''}
    <div class="grid">${S.map(s => `<a class="th" href="${link(s.id)}">${by.has(s.id) ? `<img src="${url(by.get(s.id).blob)}" alt="">` : `<span class="ph">+</span>`}${esc(s[lang][0])}</a>`).join('')}
    ${cur.filter(p => p.step === 'extra').map(p => `<a class="th" href="#/t/${id}/p/${p.id}"><img src="${url(p.blob)}" alt="">${esc(p.of ? t('close') : p.note || t('extra'))}</a>`).join('')}</div>
    <button class="lnk bad" id="del">${t('delTrip')}</button></div>`;
  for (const k of ['odo', 'fuel']) $('#' + k).onchange = async e => {
    try { const w = await getTrip(id); w[ph][k] = e.target.value.trim(); w[ph].sentAt = null; await putTrip(w); } catch (x) { fail(x); }
  };
  $('#del').onclick = async () => { if (await ask(t('delTripQ'))) try { await delTrip(id, ps); go('#/'); } catch (x) { fail(x); } };
}

async function photoView(id, pid) {
  const p = await getPhoto(pid); if (!p) return go(`#/t/${id}`);
  const all = await getPhotos(id), closeUps = all.filter(q => q.of === pid), title = p.of ? t('close') : stepName(p.step);
  const back = p.of ? `#/t/${id}/p/${p.of}` : `#/t/${id}/${p.phase}`;
  app.innerHTML = `${topBar(back)}<div class="stack"><h1>${esc(title)}</h1><img class="full" src="${url(p.blob)}" alt="${esc(stepName(p.step))}">
    <p class="mut">${t('taken')} ${esc(fmtTz(p, lang))}<br>${p.lat != null ? `${t('gps')} ${p.lat.toFixed(5)}, ${p.lng.toFixed(5)} (±${Math.round(p.acc)} m)` : t('noGps')}</p>
    <label>${t('note')}<textarea id="note" placeholder="${esc(t('notePh'))}">${esc(p.note)}</textarea></label>
    ${p.step === 'extra' && !p.of ? `<section class="card stack"><div class="tight"><h2>${t('closeUps')}</h2><p class="mut">${t('closeHint')}</p></div>
      ${closeUps.length ? `<div class="grid">${closeUps.map(q => `<a class="th" href="#/t/${id}/p/${q.id}"><img src="${url(q.blob)}" alt="${t('close')}"></a>`).join('')}</div>` : ''}
      <a class="btn ${closeUps.length ? '' : 'pri'}" href="#/t/${id}/cam/${p.phase}/extra/${pid}">${t(closeUps.length ? 'closeMore' : 'closeTake')}</a></section>` : ''}
    <button class="btn ${p.step === 'extra' && !p.of && !closeUps.length ? '' : 'pri'}" id="keep">${t('keep')}</button>${p.step === 'extra' ? '' : `<a class="btn" href="#/t/${id}/cam/${p.phase}/${p.step}">${t('retake')}</a>`}
    <button class="lnk bad" id="del">${t('del')}</button></div>`;
  const save = async () => { const note = $('#note')?.value.trim(); if (note !== undefined && note !== p.note) { p.note = note; await change(id, p.phase, s => s.put(p)); } };
  $('#note').onchange = () => save().catch(fail);
  $('#keep').onclick = async () => { try { await save(); go(!p.of && p.step === 'extra' && resume || back); } catch (x) { fail(x); } };
  $('#del').onclick = async () => { if (await ask(t('delPhotoQ'))) try { await change(id, p.phase, s => { s.delete(pid); closeUps.forEach(q => { q.of = null; s.put(q); }); }); go(back); } catch (x) { fail(x); } };
}

async function compare(id) {
  const v = await getTrip(id); if (!v) return go('#/');
  const ps = await getPhotos(id), find = (ph, s) => ps.find(p => p.phase === ph && p.step === s);
  const cell = (p, k) => `<div class="th"><strong>${t(k)}</strong>${p ? `<a href="#/t/${id}/p/${p.id}"><img src="${url(p.blob)}" alt="${t(k)}"></a>${esc(p.note)}` : `<span class="ph">${t('none')}</span>`}</div>`;
  app.innerHTML = `${topBar(`#/t/${id}`)}<div class="stack"><h1>${t('compare')}</h1>${stepsFor('pickup', true).filter(s => find('pickup', s.id) || find('return', s.id)).map(s => `<section class="tight note"><h2>${esc(s[lang][0])}</h2><div class="two" style="align-items:start">${cell(find('pickup', s.id), 'pickup')}${cell(find('return', s.id), 'return')}</div></section>`).join('')}
    ${ps.some(p => p.step === 'extra') ? `<section class="tight note"><h2>${t('extra')}</h2><div class="two" style="align-items:start">${ps.filter(p => p.step === 'extra').map(p => cell(p, p.phase)).join('')}</div></section>` : ''}</div>`;
}

/* ---------- camera ---------- */
let stopCam = null;
async function toJpeg(src, w, h, max, q) {
  const k = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
  if (!blob) throw new Error('encode');
  const out = { blob, w: c.width, h: c.height }; c.width = c.height = 0; return out;
}
// Some phones can show a photo in an <img> that createImageBitmap refuses.
const decode = f => createImageBitmap(f).catch(() => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('photo format')); i.src = url(f); }));
// Simple on-phone check, no AI. A photo is "blurry" only if even its sharpest area lacks detail,
// because plain paintwork is smooth in a perfectly sharp photo too.
const LIMITS = { dark: 38, sharp: 20 }; // on sample photos: blurred scored under 9, sharp over 49
function measure(src, w, h) {
  const k = Math.min(1, 800 / Math.max(w, h)), W = Math.round(w * k), H = Math.round(h * k), c = document.createElement('canvas');
  c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, W, H);
  const d = x.getImageData(0, 0, W, H).data, g = new Float32Array(W * H); let light = 0;
  for (let i = 0; i < g.length; i++) light += g[i] = .299 * d[i * 4] + .587 * d[i * 4 + 1] + .114 * d[i * 4 + 2];
  const N = 8, n = new Float64Array(N * N), s = new Float64Array(N * N), q = new Float64Array(N * N);
  for (let r = 1; r < H - 1; r++) for (let j = 1; j < W - 1; j++) {
    const i = r * W + j, l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - W] - g[i + W], z = (r * N / H | 0) * N + (j * N / W | 0);
    n[z]++; s[z] += l; q[z] += l * l;
  }
  const v = [...n].map((m, z) => m ? q[z] / m - (s[z] / m) ** 2 : 0).sort((a, b) => b - a);
  return { light: light / g.length, sharp: v[3] };
}
const problem = m => m.light < LIMITS.dark ? 'dark' : m.sharp < LIMITS.sharp ? 'blurry' : null;
async function camera(id, ph, startStep, closeOf) {
  const v = await getTrip(id); if (!v || !v[ph]) return go('#/');
  const one = STEPS.find(s => s.opt && s.id === startStep), S = one ? [one] : stepsFor(ph), ps = await getPhotos(id);
  const taken = new Map(ps.filter(p => p.phase === ph && p.step !== 'extra').map(p => [p.step, p]));
  const before = new Map(ps.filter(p => p.phase === 'pickup').map(p => [p.step, p]));
  let i = startStep ? S.findIndex(s => s.id === startStep) : S.findIndex(s => !taken.has(s.id));
  let extra = i < 0, ghost = false, busy = false, stream = null, pos = null, dead = false;
  if (extra) { i = S.length - 1; if (startStep !== 'extra') toast(t('allDone')); }
  app.innerHTML = `<div class="cam"><div class="hd"><span id="mini"></span><div><h1 id="ti"></h1><p id="tip"></p></div><span class="cnt" id="cnt"></span></div>
    <div class="stage"><video playsinline muted autoplay></video><img class="gh" id="gh" alt="" hidden><svg class="fr" id="frame" viewBox="0 0 200 150" aria-hidden="true"></svg><div class="fl" id="fl"></div>
      <div class="fb" id="fb" hidden><p>${t('noCam')}</p><label class="btn pri filebtn">${t('openCam')}<input type="file" id="file" accept="image/*" capture="environment"></label><label class="btn filebtn">${t('choose')}<input type="file" id="file2" accept="image/*"></label><button class="lnk" id="retry" style="justify-content:center;color:#8fc0ff">${t('retry')}</button></div></div>
    <div class="tools"><button class="t" id="dmg" aria-pressed="false">${t('damage')}</button><button class="t" id="ghb" aria-pressed="false" hidden>${t('ghost')}</button><button class="t" id="tor" aria-pressed="false" hidden>${t('torch')}</button></div>
    <div class="bar"><button class="t" id="fin">${t('finish')}</button><button class="shut" id="shut" aria-label="${t('shutter')}" disabled></button><button class="t" id="skip">${t('skip')}</button></div></div>`;
  const video = $('video');
  let ghUrl;
  const draw = () => {
    const s = S[i], b = !extra && ph === 'return' && before.get(s.id);
    $('#mini').innerHTML = plan(new Set(taken.keys()), extra ? null : s.id);
    $('#ti').textContent = extra ? t(closeOf ? 'close' : 'extra') : s[lang][0]; $('#tip').textContent = extra ? t(closeOf ? 'closeTip' : 'extraTip') : s[lang][1];
    $('#dmg').hidden = !!closeOf;
    $('#cnt').textContent = extra ? '' : `${i + 1}/${S.length}`;
    $('#frame').innerHTML = extra ? SHAPES.box : outline(v, s); $('#dmg').setAttribute('aria-pressed', extra);
    $('#ghb').hidden = !b; $('#ghb').setAttribute('aria-pressed', ghost); $('#gh').hidden = !b || !ghost; $('#frame').style.display = b && ghost ? 'none' : '';
    if (ghUrl) { URL.revokeObjectURL(ghUrl); ghUrl = null; }
    if (b) $('#gh').src = ghUrl = URL.createObjectURL(b.blob); else $('#gh').removeAttribute('src');
  };
  const next = () => {
    if (i + 1 < S.length) { i++; draw(); return; }
    go(`#/t/${id}/${ph}`);
  };
  const shoot = async (src, w, h, source) => {
    if (busy) return; busy = true; $('#shut').disabled = true;
    try {
      const at = Date.now(), step = extra ? 'extra' : S[i].id;
      const j = await toJpeg(src, w, h, 2560, .86);
      let bad = null; try { bad = problem(measure(src, w, h)); } catch (x) { console.warn(x); }
      if (bad && await ask(t(bad), t('retake'), t('keepAnyway'), 'pri')) return;
      const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', await j.blob.arrayBuffer()));
      const p = { id: crypto.randomUUID(), tripId: id, phase: ph, step, note: '', at, tz: -new Date(at).getTimezoneOffset(), source, hash: [...sum].map(x => x.toString(16).padStart(2, '0')).join(''), ...j };
      if (pos && at - pos.timestamp < 300000) Object.assign(p, { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy });
      if (closeOf) p.of = closeOf;
      const old = step !== 'extra' && taken.get(step);
      if (old) p.note = old.note;
      await change(id, ph, s => { if (old) s.delete(old.id); s.put(p); });
      if (dead) return;
      const f = $('#fl'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
      if (closeOf) return go(`#/t/${id}/p/${closeOf}`);
      if (step === 'extra') { resume = S.some(s => !taken.has(s.id)) ? `#/t/${id}/cam/${ph}` : null; return go(`#/t/${id}/p/${p.id}`); }
      taken.set(step, p);
      if (startStep) return go(`#/t/${id}/${ph}`);
      next();
    } catch (x) { fail(x); } finally { busy = false; if (!dead) $('#shut').disabled = false; }
  };
  $('#shut').onclick = () => { if (!$('#fb').hidden) $('#file').click(); else if (video.videoWidth) shoot(video, video.videoWidth, video.videoHeight, 'live'); };
  $('#skip').onclick = () => { if (closeOf) go(`#/t/${id}/p/${closeOf}`); else if (extra && !startStep && S.some(s => !taken.has(s.id))) { extra = false; draw(); } else extra || startStep ? go(`#/t/${id}/${ph}`) : next(); };
  $('#fin').onclick = () => go(closeOf ? `#/t/${id}/p/${closeOf}` : `#/t/${id}/${ph}`);
  $('#dmg').onclick = () => { extra = !extra; draw(); };
  $('#ghb').onclick = () => { ghost = !ghost; draw(); };
  $('#retry').onclick = () => open(true);
  $('#file').onchange = $('#file2').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const b = await decode(f); await shoot(b, b.naturalWidth || b.width, b.naturalHeight || b.height, 'file'); e.target.value = ''; } catch (x) { fail(x); }
  };
  const fallback = () => { if (dead) return; stream = null; $('#fb').hidden = false; $('#shut').disabled = false; };
  const watch = navigator.geolocation?.watchPosition(p => { pos = p; }, () => {}, { enableHighAccuracy: true, maximumAge: 60000 });
  const kill = () => { stream?.getTracks().forEach(x => { x.onended = null; x.stop(); }); stream = null; };
  let opening = false;
  const open = async retry => {
    if (opening) return; opening = true; kill(); $('#shut').disabled = true;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1440 } } });
      if (dead) return s.getTracks().forEach(x => x.stop());
      stream = s; video.srcObject = s; await video.play().catch(() => {});
      const tr = s.getVideoTracks()[0]; tr.onended = fallback;
      if (tr.getCapabilities?.().torch) {
        $('#tor').hidden = false; $('#tor').setAttribute('aria-pressed', false);
        $('#tor').onclick = async () => { const on = $('#tor').getAttribute('aria-pressed') !== 'true'; try { await tr.applyConstraints({ advanced: [{ torch: on }] }); $('#tor').setAttribute('aria-pressed', on); } catch (x) { fail(x); } };
      }
      if (video.readyState < 2) await new Promise(r => { video.onloadeddata = r; setTimeout(r, 4000); });
      if (!dead) { $('#fb').hidden = true; $('#shut').disabled = false; }
    } catch (x) { console.warn(x); fallback(); if (retry && !dead) toast(t('stillNo')); } finally { opening = false; }
  };
  // Phones suspend the camera when the app goes to the background; reopen it on return.
  const vis = () => { if (!document.hidden && (!stream || stream.getVideoTracks()[0].readyState !== 'live' || stream.getVideoTracks()[0].muted) && $('#fb').hidden) open(); };
  document.addEventListener('visibilitychange', vis);
  stopCam = () => { dead = true; kill(); if (watch != null) navigator.geolocation.clearWatch(watch); document.removeEventListener('visibilitychange', vis); if (ghUrl) URL.revokeObjectURL(ghUrl); };
  draw(); open();
}

/* ---------- report ---------- */
const loadPdf = () => window.jspdf ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/jspdf.umd.min.js'; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('pdf lib')); }; document.head.append(s); });
// The built-in PDF font covers Western European characters only.
const safe = s => String(s ?? '').replace(/[\u202f\u2009\u2007]/g, ' ').replace(/[^\n\x20-\x7e\xa0-\xff\u20ac\u2018\u2019\u201c\u201d\u2026\u2013\u2014\u0152\u0153]/g, '?');
const reading = (v, p) => p.step !== 'dash' ? '' : [v[p.phase].odo && `${v[p.phase].odo} km`, v[p.phase].fuel].filter(Boolean).join(', ');
const labelled = (p, l, v) => { const x = [v && reading(v, p), p.note || p.parent?.note].filter(Boolean).join(', '); return (p.of ? t('close', l) : stepName(p.step, l)) + (x ? ` : ${x}` : ''); };
async function buildPdf(v, ph, all) {
  await loadPdf();
  const l = v.reportLang, T = k => t(k, l), doc = new jspdf.jsPDF({ unit:'mm', format:'a4', compress:true });
  const M = 15, W = 180, H = 280; let y = 20;
  const need = h => { if (y + h > H) { doc.addPage(); y = 18; } };
  const text = (s, size = 10, o = {}) => {
    doc.setFont(o.mono ? 'courier' : 'helvetica', o.bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(o.mut ? 85 : 18);
    for (const ln of doc.splitTextToSize(safe(s), o.w || W)) { need(size * .45); doc.text(ln, o.x || M, y); y += size * .45; }
  };
  const small = async p => { const b = await createImageBitmap(p.blob); try { const j = await toJpeg(b, p.w, p.h, 1300, .74); return new Uint8Array(await j.blob.arrayBuffer()); } finally { b.close(); } };
  const meta = p => `${fmtTz(p, l)}${p.lat != null ? `\n${T('gps')} ${p.lat.toFixed(5)}, ${p.lng.toFixed(5)} (±${Math.round(p.acc)} m)` : `\n${T('noGps')}`}${p.source === 'file' ? `\n(${T('r_file')})` : ''}`;
  const pic = async (p, x, y0, w, h) => { const k = Math.min(w / p.w, h / p.h); doc.addImage(await small(p), 'JPEG', x, y0, p.w * k, p.h * k); return p.h * k; };

  const cur = all.filter(p => p.phase === ph), order = [...stepsFor(ph, true).map(s => s.id), 'extra'];
  const sorted = [...cur].sort((a, b) => order.indexOf(a.step) - order.indexOf(b.step));
  text(T('r_title_' + ph), 20, { bold:true }); y += 3;
  const now = Date.now();
  for (const [k, val] of [['agency', v.agency], ['plate', v.plate], ['car', v.car], ['contract', v.contract], ['name', v.name], ['odo', v[ph].odo && `${v[ph].odo} km`], ['fuel', v[ph].fuel], ['r_generated', fmtTz({ at: now, tz: -new Date(now).getTimezoneOffset() }, l)]]) {
    if (!val) continue; need(6); const y0 = y; text(T(k), 10, { mut:true, w:50 }); const y1 = y; y = y0; text(val, 10, { bold:true, x:M + 55, w:W - 55 }); y = Math.max(y, y1) + 1.2;
  }
  y += 4; text(T('r_reserves'), 13, { bold:true }); y += 1;
  const notes = sorted.filter(p => p.note || p.step === 'extra' && !p.of);
  if (notes.length) notes.forEach(p => text(`- ${labelled(p, l, 0)}`)); else text(T('r_noreserves'));
  const miss = stepsFor(ph).filter(s => !cur.some(p => p.step === s.id));
  if (miss.length) { y += 3; text(`${T('r_missing')} : ${miss.map(s => s[l][0]).join(', ')}`, 9, { mut:true }); }
  y += 6;
  if (ph === 'pickup') {
    const cw = 87, ch = 66;
    for (let i = 0; i < sorted.length; i += 2) {
      const pair = sorted.slice(i, i + 2);
      const hs = pair.map(p => { doc.setFontSize(10); return doc.splitTextToSize(safe(labelled(p, l, v)), cw).length * 4.5; });
      need(ch + Math.max(...hs) + 20); const y0 = y; let end = y;
      for (const [k, p] of pair.entries()) {
        const x = M + k * (cw + 6); y = y0 + await pic(p, x, y0, cw, ch) + 5;
        text(labelled(p, l, v), 10, { bold:true, x, w:cw }); text(meta(p), 8, { mut:true, x, w:cw }); end = Math.max(end, y);
      }
      y = end + 5;
    }
  } else {
    const cw = 87, ch = 66;
    // Damage recorded at pickup belongs in the return report too: it proves what was already there.
    for (const p of [...sorted, ...all.filter(q => q.phase === 'pickup' && q.step === 'extra')]) {
      const b = p.step !== 'extra' && all.find(q => q.phase === 'pickup' && q.step === p.step);
      doc.setFontSize(11); const hh = doc.splitTextToSize(safe(labelled(p, l, v)), W).length * 5;
      need(hh + ch + 26); text(labelled(p, l, v), 11, { bold:true }); y += 1; const y0 = y; let end = y;
      for (const [k, q, name] of [[0, b, 'pickup'], [1, p, p.phase]]) {
        if (!q) continue; const x = M + (b ? k : 0) * (cw + 6); y = y0 + await pic(q, x, y0, cw, ch) + 5;
        text(T(name), 9, { bold:true, x, w:cw }); text(meta(q), 8, { mut:true, x, w:cw });
        if (q === b && (q.note || reading(v, q))) text([reading(v, q), q.note].filter(Boolean).join(', '), 8, { x, w:cw }); end = Math.max(end, y);
      }
      y = end + 6;
    }
  }
  need(50); text(T('r_integrity'), 13, { bold:true }); y += 1; text(T('r_integrityTxt'), 9, { mut:true }); y += 3;
  const listed = ph === 'return' ? [...all.filter(p => p.phase === 'pickup'), ...sorted] : sorted;
  for (const p of listed) { need(9); text(`${T(p.phase)}, ${stepName(p.step, l)}, ${fmtTz(p, l)}`, 8); text(p.hash, 7.5, { mono:true }); y += 1; }
  const N = doc.getNumberOfPages();
  for (let i = 1; i <= N; i++) { doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(85); doc.text(safe(`${v.plate || v.agency}   ${T('r_page')} ${i}/${N}`), M, 290); }
  return doc.output('blob');
}
function mail(v, ph, all) {
  const l = v.reportLang, T = k => t(k, l), ref = [v.plate, v.contract].filter(Boolean).join(', ');
  const notes = all.filter(p => p.phase === ph && p.note).map(p => `- ${labelled(p, l)}`);
  const facts = [['agency', v.agency], ['plate', v.plate], ['contract', v.contract], ['odo', v[ph].odo && `${v[ph].odo} km`], ['fuel', v[ph].fuel]].filter(x => x[1]).map(([k, x]) => `${T(k)} : ${x}`);
  return { subject: T('m_subj_' + ph) + (ref ? ` (${ref})` : ''), body: [T('m_hello'), '', T('m_' + ph), '', ...facts, '', ...(notes.length ? [T('m_res'), ...notes, ''] : []), T('m_bye'), v.name].join('\n') };
}
function download(blob, name) {
  if (P) return P.download(blob, name).catch(x => { console.warn(x); toast(t('dlFail')); });
  const a = document.createElement('a'); a.href = url(blob); a.download = name; a.click();
}

let viewId = 0;
async function sendView(id, ph) {
  const me = viewId, v = await getTrip(id); if (!v || !v[ph]) return go('#/');
  const all = await getPhotos(id), cur = all.filter(p => p.phase === ph); if (!cur.length) return go(`#/t/${id}/${ph}`);
  if (me !== viewId) return;
  app.innerHTML = `${topBar(`#/t/${id}/${ph}`)}<h1>${t('sendTitle')}</h1><p class="mut" style="margin-top:16px" role="status">${t('building')}</p>`;
  let blob; try { blob = await buildPdf(v, ph, all); } catch (x) { fail(x); return go(`#/t/${id}/${ph}`); }
  if (me !== viewId) return;
  const clean = s => s.normalize('NFD').replace(/[^\w-]+/g, '');
  const base = ['etat', ph === 'pickup' ? 'depart' : 'retour', clean(v.plate || v.agency)].filter(Boolean).join('-');
  const file = new File([blob], base + '.pdf', { type:'application/pdf' }), m = mail(v, ph, all);
  const canShare = !P && !!navigator.canShare?.({ files:[file] });
  const miss = stepsFor(ph).filter(s => !cur.some(p => p.step === s.id)).length;
  const mailto = `mailto:${encodeURIComponent(v.email || '').replace('%40', '@')}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body.replace(/\n/g, '\r\n'))}`;
  const copy = () => navigator.clipboard?.writeText(v.email).then(() => true, () => false) ?? Promise.resolve(false);
  app.innerHTML = `${topBar(`#/t/${id}/${ph}`)}<div class="stack"><h1>${t('sendTitle')}</h1>
    <div class="card tight"><strong>${esc(file.name)}</strong><span class="mut">${(blob.size / 1048576).toFixed(1)} ${lang === 'fr' ? 'Mo' : 'MB'}</span>${v.email ? `<span style="overflow-wrap:anywhere">${esc(v.email)}</span><button class="lnk" id="copy">${t('copy')}</button>` : `<span class="warn">${t('noEmail')}</span><a class="lnk" href="#/t/${id}/edit/${ph}">${t('addEmail')}</a>`}</div>
    ${miss ? `<p class="warn">${miss} ${t('missing')}</p>` : ''}<p id="off" class="warn" ${navigator.onLine ? 'hidden' : ''}>${t('offline')}</p>
    ${v.email ? `<p>${t(P ? 'howTest' : canShare ? 'howShare' : 'howMail')}</p><button class="btn pri" id="send">${t('send')}</button>` : ''}
    <p class="mut">${t('when')}</p>
    <div class="tight note"><p class="mut">${t('markHint')}</p>${v[ph].sentAt ? `<p class="ok">${t('sent')} ${esc(fmt(v[ph].sentAt))}</p>` : `<button class="btn" id="mark">${t('mark')}</button>`}</div>
    <div class="tight">${canShare && v.email ? `<a class="btn" href="${esc(mailto)}">${t('openMail')}</a>` : ''}<button class="btn" id="dl">${t('dl')}</button><button class="btn" id="orig">${t('originals')}</button></div></div>`;
  if ($('#copy')) $('#copy').onclick = async () => toast(await copy() ? t('copied') : v.email);
  if ($('#send')) $('#send').onclick = async () => {
    if (P) { copy(); download(blob, file.name); return; }
    if (!canShare) { download(blob, file.name); setTimeout(() => { location.href = mailto; }, 600); return; }
    copy();
    try { await navigator.share({ files:[file], title:m.subject, text:m.body }); } catch (x) { if (x.name !== 'AbortError') { console.warn(x); download(blob, file.name); } }
  };
  $('#dl').onclick = () => download(blob, file.name);
  $('#orig').onclick = async () => {
    if (P && cur.length > 1) { for (const [i, p] of cur.entries()) await download(p.blob, `${base}-${String(i + 1).padStart(2, '0')}-${p.step}.jpg`); return; }
    const fs = cur.map((p, i) => new File([p.blob], `${base}-${String(i + 1).padStart(2, '0')}-${p.step}.jpg`, { type:'image/jpeg' }));
    if (navigator.canShare?.({ files: fs })) { try { await navigator.share({ files: fs }); return; } catch (x) { if (x.name === 'AbortError') return; } }
    for (const f of fs) { download(f, f.name); await new Promise(r => setTimeout(r, 250)); }
  };
  if ($('#mark')) $('#mark').onclick = async () => { try { const w = await getTrip(id); w[ph].sentAt = Date.now(); await putTrip(w); toast(t('marked')); go(`#/t/${id}/${ph}`); } catch (x) { fail(x); } };
}
for (const e of ['online', 'offline']) addEventListener(e, () => { const o = $('#off'); if (o) o.hidden = navigator.onLine; });

/* ---------- router ---------- */
async function route() {
  viewId++; stopCam?.(); stopCam = null;
  const old = urls; urls = []; document.documentElement.lang = lang;
  const [a, id, b, c, d, e] = (P ? P.hash() : location.hash).slice(2).split('/');
  try {
    if (a === 'new') await form();
    else if (a !== 't') await home();
    else if (b === 'edit') await form(id, c);
    else if (b === 'cam') await camera(id, c, d, e);
    else if (b === 'p') await photoView(id, c);
    else if (b === 'send') await sendView(id, c);
    else if (b === 'compare') await compare(id);
    else await tripView(id, b);
  } catch (x) { fail(x); }
  setTimeout(() => old.forEach(u => URL.revokeObjectURL(u)), 60000);
  scrollTo(0, 0);
}
if (P) P.route = route; else addEventListener('hashchange', route);
route();
if (!P && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.warn);
