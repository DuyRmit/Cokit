/* ═════════ FUNCTION TESTS (save, reset, export) ═════════
   The uploaded file runs in a sandboxed iframe (no access to this page).
   localStorage is replaced with an in-memory copy, so real data is never touched. */
(() => {
const PRINT_W = 718; // A4 portrait at 96dpi with about 10mm margins

/* Runs INSIDE the tested file */
function harness(cfg) {
  const post = (type, data) => parent.postMessage(Object.assign({ t: cfg.token, type }, data), '*');
  const makeStore = (seed, report) => {
    const m = Object.assign({}, seed), sync = () => report && post('store', { store: m });
    return {
      getItem: k => Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null,
      setItem: (k, v) => { m[k] = String(v); sync(); },
      removeItem: k => { delete m[k]; sync(); },
      clear: () => { Object.keys(m).forEach(k => delete m[k]); sync(); },
      key: i => Object.keys(m)[i] || null,
      get length() { return Object.keys(m).length; }
    };
  };
  Object.defineProperty(window, 'localStorage', { value: makeStore(cfg.store, true), configurable: true });
  Object.defineProperty(window, 'sessionStorage', { value: makeStore({}), configurable: true });
  const errors = [], log = { printed: 0, opened: 0, files: [], alerts: [], print: null };
  addEventListener('error', e => /fonts\.g/.test(e.target.href || '') || errors.push(e.message || 'A resource failed to load: ' + (e.target.src || e.target.href)), true);
  addEventListener('unhandledrejection', e => errors.push(String(e.reason)));
  post('ready', {});

  const shown = el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
  const label = el => (el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.classList[0] ? '.' + el.classList[0] : ''));
  const fields = () => [...document.querySelectorAll('input,select,textarea,[contenteditable=""],[contenteditable=true]')]
    .filter(f => !['button', 'submit', 'reset', 'file', 'hidden', 'image'].includes(f.type));
  const snapshot = () => fields().map(f => ({ name: label(f),
    value: f.type === 'checkbox' || f.type === 'radio' ? String(f.checked) : f.value !== undefined ? f.value : f.textContent }));
  const fire = (el, types) => types.forEach(t => el.dispatchEvent(new Event(t, { bubbles: true })));

  function fill(long) {
    const text = long ? 'This is a long test answer to check that nothing gets cut off. '.repeat(25) + 'END-OF-ANSWER' : 'Test answer 123';
    fields().forEach(f => {
      if (f.disabled || f.readOnly) return;
      if (f.type === 'checkbox' || f.type === 'radio') { if (!f.checked) f.click(); return; }
      if (f.tagName === 'SELECT') {
        const o = [...f.options].find(x => x.value === f.getAttribute('rel')) || f.options[f.options.length - 1];
        if (o) f.value = o.value;
      } else if (f.value === undefined) f.textContent = text;
      else if (f.type === 'number' || f.type === 'range') f.value = '3';
      else if (f.type === 'date') f.value = '2026-01-15';
      else if (f.type === 'email') f.value = 'test@example.com';
      else f.value = text;
      fire(f, ['input', 'change', 'keyup', 'blur']);
    });
  }

  const WORDS = {
    save: /save|lưu/i,
    reset: /reset|start over|clear|restart|làm lại|đặt lại|xo[aá]/i,
    export: /pdf|export|download|print|xuất|tải|\bin\b/i,
    confirm: /^(yes|ok|confirm|reset|clear|delete|đồng ý)/i
  };
  const find = kind => [...document.querySelectorAll('button,[role=button],input[type=button],input[type=submit],input[type=reset],a[download]')]
    .find(b => shown(b) && WORDS[kind].test(kind === 'confirm' ? (b.textContent || b.value || '').trim()
      : [b.textContent, b.value, b.id, b.getAttribute('aria-label')].join(' ')));

  /* Layout checks under print styles at A4 width */
  function checkPrint() {
    const changed = []; let printRules = 0;
    [...document.styleSheets].forEach(s => { try {
      [...s.cssRules].forEach(r => {
        if (r.media && /print/.test(r.media.mediaText)) { printRules++; changed.push([r.media, r.media.mediaText]); r.media.mediaText = 'all'; }
      });
    } catch (e) {} });
    const root = document.documentElement, old = root.style.width;
    root.style.width = PRINT_WIDTH + 'px';
    const bad = [];
    document.querySelectorAll('body, body *').forEach(el => {
      const s = getComputedStyle(el), box = el.getBoundingClientRect();
      if (!shown(el) || box.width < 3 || box.height < 3) return;
      const tall = el.scrollHeight - el.clientHeight > 4, wide = el.scrollWidth - el.clientWidth > 4;
      if (el.tagName === 'TEXTAREA') { if (tall) bad.push(label(el) + ': textarea only prints the visible lines'); }
      else if (el.tagName === 'INPUT') { if (wide && /text|search|email/.test(el.type)) bad.push(label(el) + ': typed text is wider than the box'); }
      else if ((tall && s.overflowY !== 'visible') || (wide && s.overflowX !== 'visible')) bad.push(label(el) + ': content is hidden inside a fixed-size or scrolling box');
      if (box.right > PRINT_WIDTH + 4) bad.push(label(el) + ': wider than an A4 page');
      if (s.position === 'fixed') bad.push(label(el) + ': position fixed, can repeat or cover text on every page');
    });
    root.style.width = old;
    changed.forEach(([m, t]) => { m.mediaText = t; });
    return { bad: [...new Set(bad)], printRules };
  }
  const doPrint = () => { log.printed++; dispatchEvent(new Event('beforeprint')); log.print = checkPrint(); dispatchEvent(new Event('afterprint')); };

  if (!cfg.manual) {
    window.alert = m => log.alerts.push(String(m));
    window.confirm = () => true;
    window.prompt = () => 'Test';
    window.print = doPrint;
    window.open = () => { log.opened++; return { document: { write() {}, close() {}, open() {} }, focus() {}, print: doPrint, close() {}, addEventListener() {} }; };
    const blobs = {}, make = URL.createObjectURL.bind(URL);
    URL.createObjectURL = o => { const u = make(o); blobs[u] = o; return u; };
    const grab = a => { if (a.tagName === 'A' && a.hasAttribute('download')) { log.files.push({ name: a.getAttribute('download') || 'export', blob: blobs[a.href] || null }); return true; } return false; };
    const click = HTMLAnchorElement.prototype.click, send = EventTarget.prototype.dispatchEvent;
    HTMLAnchorElement.prototype.click = function () { if (!grab(this)) click.call(this); };
    HTMLAnchorElement.prototype.dispatchEvent = function (e) { return e.type === 'click' && grab(this) ? true : send.call(this, e); };
    addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[download]'); if (a && grab(a)) e.preventDefault(); });
  }

  addEventListener('message', e => {
    const d = e.data; if (!d || d.t !== cfg.token || e.source !== parent) return;
    let out;
    if (d.cmd === 'snapshot') out = snapshot();
    if (d.cmd === 'fill') out = fill(d.arg);
    if (d.cmd === 'press') { const b = find(d.arg); if (b) b.click(); out = !!b; }
    if (d.cmd === 'log') out = Object.assign({ errors }, log);
    post('reply', { id: d.id, out });
  });
}

const wait = ms => new Promise(r => setTimeout(r, ms));
let source = '', fileName = '';

function buildDoc(cfg) {
  const code = '<script>(' + harness.toString().replace(/PRINT_WIDTH/g, PRINT_W) + ')(' + JSON.stringify(cfg).replace(/</g, '\\u003c') + ')<\/script>';
  const m = source.match(/<head[^>]*>/i) || source.match(/<!doctype[^>]*>/i);
  return m ? source.replace(m[0], () => m[0] + code) : code + source;
}

/* Loads the file in a fresh iframe and returns a remote control for it */
function load(store, size, manual) {
  return new Promise((resolve, reject) => {
    const token = 't' + Math.random().toString(36).slice(2);
    const frame = document.createElement('iframe');
    frame.title = 'Test preview';
    frame.sandbox = manual ? 'allow-scripts allow-modals allow-downloads allow-popups' : 'allow-scripts';
    frame.style.cssText = `width:${size.w}px;height:${size.h}px;border:1px solid #dbdbdb;`;
    const api = { store: Object.assign({}, store), reloaded: false };
    const pending = {}; let readies = 0, n = 0;
    const onMsg = e => {
      const d = e.data; if (!d || d.t !== token) return;
      if (d.type === 'ready' && ++readies > 1) api.reloaded = true;
      if (d.type === 'store' && !api.reloaded) api.store = d.store;
      if (d.type === 'reply' && pending[d.id]) pending[d.id](d.out);
    };
    addEventListener('message', onMsg);
    api.send = (cmd, arg) => new Promise((res, rej) => {
      const id = ++n, timer = setTimeout(() => rej(new Error('The file stopped responding (it may have navigated away).')), 8000);
      pending[id] = out => { clearTimeout(timer); res(out); };
      frame.contentWindow.postMessage({ t: token, cmd, arg, id }, '*');
    });
    api.close = () => { removeEventListener('message', onMsg); frame.remove(); };
    const fail = setTimeout(() => reject(new Error('The file took too long to load.')), 15000);
    frame.onload = async () => { frame.onload = null; clearTimeout(fail); await wait(700); resolve(api); };
    frame.srcdoc = buildDoc({ token, store, manual });
    document.getElementById('stage').replaceChildren(frame);
  });
}

function add(status, title, detail) {
  const li = document.createElement('li');
  li.className = 't-' + status;
  li.innerHTML = `<strong>${{ pass: 'Pass', fail: 'Fail', warn: 'Check', skip: 'Skipped' }[status]}: </strong>`;
  li.append(title + '. ' + detail);
  document.getElementById('results').appendChild(li);
  return li;
}
const diff = (a, b) => a.filter((f, i) => !b[i] || b[i].value !== f.value).map(f => f.name);
const list = a => a.slice(0, 6).join(', ') + (a.length > 6 ? ` and ${a.length - 6} more` : '');

async function testSaveReset(size) {
  let p = await load({}, size);
  const initial = await p.send('snapshot');
  if (!initial.length) return add('skip', 'Save and reset', 'No form fields found. Custom controls (star buttons, drag and drop) need a manual test.');
  await p.send('fill', false); await wait(500);
  const filled = await p.send('snapshot');
  const hasSave = await p.send('press', 'save'); await wait(600);
  const saved = p.store; p.close();

  p = await load(saved, size);
  const lost = diff(filled, await p.send('snapshot'));
  if (!Object.keys(saved).length) add('fail', 'Save progress', 'Nothing was written to localStorage.');
  else if (lost.length) add('fail', 'Save progress', `Not restored after reload: ${list(lost)}.`);
  else add('pass', 'Save progress', `All ${filled.length} fields came back after reload (${hasSave ? 'Save button' : 'autosave'}).`);

  await p.send('fill', false); await wait(400); await p.send('press', 'save'); await wait(400);
  if (!await p.send('press', 'reset')) return add('skip', 'Reset', 'No reset button found.');
  await wait(400);
  if (!p.reloaded) { await p.send('press', 'confirm'); await wait(500); }
  const after = p.store, now = p.reloaded ? null : await p.send('snapshot'); p.close();
  p = await load(after, size);
  const kept = diff(initial, await p.send('snapshot'));
  const onScreen = now ? diff(initial, now) : [];
  if (kept.length) add('fail', 'Reset', `Old answers come back after reload: ${list(kept)}.`);
  else if (onScreen.length) add('fail', 'Reset', `Storage is cleared but the screen still shows answers: ${list(onScreen)}.`);
  else add('pass', 'Reset', 'Fields return to their starting state, also after reload.');
}

async function testExport(size) {
  const p = await load({}, size);
  await p.send('fill', true); await wait(500);
  if (!await p.send('press', 'export')) return add('skip', 'PDF export', 'No export, download or print button found.');
  let log;
  for (let i = 0; i < 16; i++) { await wait(500); log = await p.send('log'); if (log.printed || log.files.length) break; }
  if (log.print) {
    if (log.print.bad.length) add('fail', 'PDF text cut-off', list(log.print.bad) + '.');
    else add('pass', 'PDF text cut-off', 'No clipped boxes at A4 width. Page breaks still need a visual check.');
    if (!log.print.printRules) add('warn', 'Print styles', 'No @media print rules. Add them to expand boxes, hide buttons and set break-inside: avoid.');
  }
  log.files.forEach(f => {
    const li = add('warn', 'Exported file', `${f.name} was created. Open it and check the page breaks. `);
    if (f.blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(f.blob); a.download = f.name; a.textContent = 'Download it'; li.appendChild(a); }
  });
  if (/html2pdf|html2canvas/i.test(source) && !/pagebreak/i.test(source))
    add('warn', 'Canvas-based PDF', 'html2canvas or html2pdf slices an image into pages and can cut through a line of text. Set the pagebreak option.');
  if (!log.printed && !log.files.length)
    add(log.opened ? 'warn' : 'fail', 'PDF export', log.opened ? 'It opens a new window. Canvas or pop-up blockers may stop it, so test by hand.' : 'The button did not print or download anything within 8 seconds.');
}

async function run(manual) {
  const results = document.getElementById('results'), buttons = document.querySelectorAll('.t-btn');
  results.innerHTML = '';
  if (!source) return add('skip', 'No file', 'Choose an .html file in step 1 first.');
  const size = { w: +document.getElementById('tw').value || 800, h: +document.getElementById('th').value || 600 };
  buttons.forEach(b => b.disabled = true);
  try {
    if (manual) await load({}, size, true);
    else {
      await testSaveReset(size);
      await testExport(size);
      const p = await load({}, size), log = await p.send('log'); p.close();
      add(log.errors.length ? 'fail' : 'pass', 'Errors on load', log.errors.length ? list(log.errors) : 'No JavaScript errors.');
    }
  } catch (e) { add('fail', 'Test stopped', e.message); }
  buttons.forEach(b => b.disabled = false);
}

document.head.insertAdjacentHTML('beforeend', `<style>
  #stage{overflow:auto;margin-top:14px} .t-row{display:flex;gap:12px;flex-wrap:wrap;align-items:center}
  .t-row input{width:90px;padding:6px 8px;border:1px solid var(--line);border-radius:var(--radius)}
  #results{list-style:none;margin-top:14px;font-size:12pt}
  #results li{padding:8px 14px;margin-bottom:8px;background:var(--panel);border-left:4px solid var(--yellow)}
  #results .t-fail{border-left-color:var(--red)} #results .t-pass{border-left-color:var(--navy)}
</style>`);
document.querySelector('.page').insertAdjacentHTML('beforeend', `
  <section class="step" aria-labelledby="h-test">
    <div class="step-head"><h2 id="h-test">Test the functions</h2><span class="tag">Optional</span></div>
    <p class="step-desc" style="margin-left:0">Uses the file from step 1. This runs its JavaScript in an isolated frame at the size of your Canvas iframe.</p>
    <div class="t-row">
      <label>Width <input type="number" id="tw" value="800"></label>
      <label>Height <input type="number" id="th" value="600"></label>
      <button type="button" class="btn-primary t-btn" id="runTests">Run tests</button>
      <button type="button" class="btn-secondary t-btn" id="tryIt">Try it myself</button>
    </div>
    <ul id="results" aria-live="polite"></ul>
    <div id="stage"></div>
  </section>`);

function read(file) {
  if (!file || !/\.html?$/i.test(file.name)) return;
  file.text().then(t => { source = t; fileName = file.name; document.getElementById('results').innerHTML = ''; document.getElementById('stage').innerHTML = ''; });
}
document.getElementById('file').addEventListener('change', e => read(e.target.files[0]));
document.getElementById('drop').addEventListener('drop', e => read(e.dataTransfer.files[0]));
document.getElementById('clearScan').addEventListener('click', () => { source = ''; document.getElementById('results').innerHTML = ''; document.getElementById('stage').innerHTML = ''; });
document.getElementById('runTests').addEventListener('click', () => run(false));
document.getElementById('tryIt').addEventListener('click', () => run(true));
})();
