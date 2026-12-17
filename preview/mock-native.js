// Mock native layer for browser preview (?preview=1). Fake GPS/barometer/
// notifications/snapshot timers so native flow is testable without a device.
(function () {
  if (!new URLSearchParams(location.search).has('preview')) return;
  const state = { altFt: 10152, timer: null };
  const bar = document.createElement('div');
  bar.style.cssText = 'position:fixed;bottom:0;left:0;right:0;z-index:9999;background:#111;color:#eee;padding:8px;font:13px system-ui;display:flex;gap:8px;flex-wrap:wrap;align-items:center';
  bar.innerHTML = `<strong>Mock native</strong>
    <label>Alt ft <input id="mn-alt" type="number" value="10152" style="width:80px"></label>
    <button id="mn-snap">Snapshot now</button>
    <button id="mn-1min">Snapshot in 1 min</button>
    <button id="mn-notif">Test notification</button>
    <span id="mn-log" aria-live="polite"></span>`;
  document.body.appendChild(bar);
  // Fixed bar must not hide page bottom (Mark Dec 17): reserve exactly its
  // height as body bottom padding so content scrolls clear of it, and set
  // scroll-padding so scrollIntoView/focus land above it too. Bar wraps to
  // 2+ rows on narrow screens, so track its real height, not a constant.
  const syncBarSpace = () => {
    const h = bar.offsetHeight;
    document.body.style.paddingBottom = h + 'px';
    document.documentElement.style.scrollPaddingBottom = (h + 8) + 'px';
  };
  syncBarSpace();
  if (window.ResizeObserver) new ResizeObserver(syncBarSpace).observe(bar);
  window.addEventListener('resize', syncBarSpace);
  const log = (m) => { bar.querySelector('#mn-log').textContent = m; };
  function snapshot(src) {
    const alt = +bar.querySelector('#mn-alt').value;
    const rec = { ts: new Date().toISOString(), altFt: alt, source: src,
      gps: { lat: 39.25, lon: -106.29, accM: 8 }, pressureHpa: 696 };
    (window.__mockSnapshots ??= []).push(rec);
    log(`📍 ${alt.toLocaleString()} ft @ ${new Date().toLocaleTimeString()} (${src}) — check-in optional`);
    toast(rec);
    return rec;
  }
  function toast(rec) {
    const t = document.createElement('button');
    t.textContent = `Altitude logged: ${rec.altFt.toLocaleString()} ft — tap to check in (optional)`;
    t.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:10000;padding:12px 16px;border-radius:10px;background:#14532d;color:#fff;border:0;cursor:pointer';
    t.onclick = () => { document.querySelector('#checkin-card')?.scrollIntoView({behavior:'smooth'}); t.remove(); };
    document.body.appendChild(t); setTimeout(() => t.remove(), 8000);
  }
  bar.querySelector('#mn-snap').onclick = () => snapshot('manual/highpoint');
  bar.querySelector('#mn-1min').onclick = () => { log('⏱ snapshot in 60s…'); clearTimeout(state.timer);
    state.timer = setTimeout(() => snapshot('scheduled-auto'), 60000); };
  bar.querySelector('#mn-notif').onclick = () => toast(snapshot('notification-test'));
  window.__mockNative = { snapshot, state };
})();
