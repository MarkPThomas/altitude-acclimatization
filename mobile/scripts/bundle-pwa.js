// Bundle the canonical PWA (parent folder) into one self-contained HTML
// string for the native WebView shell. The PWA is the product UI; native
// only adds Today/Track capture around it. Generated file is committed
// (src/pwaHtml.ts) so EAS builds work even if parent sources aren't in
// the upload; eas-build-pre-install regenerates when they are present.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..', '..');
const out = path.join(__dirname, '..', 'src', 'pwaHtml.ts');
if (!fs.existsSync(path.join(root, 'index.html'))) {
  console.log('PWA sources not present; keeping committed pwaHtml.ts');
  process.exit(0);
}
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
let html = read('index.html');
// Inline CSS; drop web-only head links (manifest/icons) and mock bar.
html = html.replace(/<link rel="manifest"[^>]*>/, '')
  .replace(/<link rel="icon"[^>]*>/g, '')
  .replace(/<link rel="apple-touch-icon"[^>]*>/, '')
  .replace(/<link rel="stylesheet" href="styles\.css">/,
    () => '<style>' + read('styles.css') + '</style>')
  .replace(/<script src="preview\/mock-native\.js"[^>]*><\/script>/, '');
// Import map: every PWA module as a data URL, so app.js and its relative
// imports resolve unchanged inside the WebView (offline, no server).
const modules = fs.readdirSync(root)
  .filter(f => f.endsWith('.js') && f !== 'sw.js');
const imports = {};
for (const m of modules) {
  imports['./' + m] = 'data:text/javascript;base64,' +
    Buffer.from(read(m)).toString('base64');
}
const seeds = {
  'trips-seed.json': read('trips-seed.json'),
  'seed-data.json': read('seed-data.json'),
};
// Pre-module shim: seed fetch() from embedded JSON; native bridge merges
// Today/Track captures (check-ins, snapshots, SpO2) into the PWA's
// IndexedDB so native capture shows in the canonical graphs/log.
const shim = `<script>
(function(){
  var seeds=${JSON.stringify(seeds)};
  var origFetch=window.fetch&&window.fetch.bind(window);
  window.fetch=function(url,opts){
    var key=String(url).split('/').pop().split('?')[0];
    if(Object.prototype.hasOwnProperty.call(seeds,key)){
      return Promise.resolve(new Response(seeds[key],
        {headers:{'Content-Type':'application/json'}}));
    }
    return origFetch?origFetch(url,opts):Promise.reject(new Error('offline'));
  };
  function openDb(){return new Promise(function(res,rej){
    var r=indexedDB.open('altitude-app',3);
    r.onupgradeneeded=function(){['entries','trips','days','activities',
      'checkins','settings'].forEach(function(c){
      if(!r.result.objectStoreNames.contains(c))
        r.result.createObjectStore(c,{keyPath:'id'});});};
    r.onsuccess=function(){res(r.result)};r.onerror=function(){rej(r.error)};
  });}
  function putAll(db,store,rows){return new Promise(function(res,rej){
    var t=db.transaction(store,'readwrite'),s=t.objectStore(store);
    rows.forEach(function(row){s.put(row)});
    t.oncomplete=res;t.onerror=function(){rej(t.error)};
  });}
  function getAll(db,store){return new Promise(function(res,rej){
    var q=db.transaction(store,'readonly').objectStore(store).getAll();
    q.onsuccess=function(){res(q.result||[])};q.onerror=function(){rej(q.error)};
  });}
  window.__nativeBridge=function(payload){
    try{
      var hash=JSON.stringify(payload).length+':'+
        (payload.checkins||[]).length+':'+(payload.snapshots||[]).length+
        ':'+(payload.spo2||[]).length+':'+
        ((payload.snapshots||[])[0]||{}).timestamp+':'+
        ((payload.checkins||[])[0]||{}).updatedAt;
      if(localStorage.getItem('native-bridge-hash')===hash)return;
      openDb().then(async function(db){
        var existing=await getAll(db,'checkins');
        var byKey={};existing.forEach(function(c){
          byKey[c.date+'|'+c.context]=c;});
        var checkins=(payload.checkins||[]).filter(function(c){
          return c.date&&c.context&&
            (Object.keys(c.answers||{}).length||c.altitudeFt!=null);
        }).map(function(c){
          var prev=byKey[c.date+'|'+c.context];
          // Manual PWA answers govern over an answers-empty native row.
          if(prev&&Object.keys(prev.answers||{}).length&&
             !Object.keys(c.answers||{}).length)return prev;
          return Object.assign({},prev||{},c,
            {id:(prev&&prev.id)||('native-'+c.date+'-'+c.context)});
        });
        var entries=[];
        (payload.snapshots||[]).forEach(function(s){
          if(s.altitudeFt==null)return;
          entries.push({id:'native-snap-'+s.id,timestamp:s.timestamp,
            context:s.context,altitudeFt:s.altitudeFt,
            notes:'Native snapshot ('+(s.source||'phone')+')'});
        });
        (payload.spo2||[]).forEach(function(e){
          entries.push({id:'native-spo2-'+e.id,timestamp:e.timestamp,
            context:e.context,spo2:e.spo2,pi:e.pi,hr:e.hr,
            altitudeFt:e.altitudeFt,notes:e.note||''});
        });
        if(checkins.length)await putAll(db,'checkins',checkins);
        if(entries.length)await putAll(db,'entries',entries);
        localStorage.setItem('native-bridge-hash',hash);
        if(checkins.length||entries.length)location.reload();
      }).catch(function(){});
    }catch(e){}
  };
})();
</script>`;
html = html.replace('</head>', () =>
  '<script type="importmap">' + JSON.stringify({ imports }) +
  '</script>' + shim + '</head>');
fs.writeFileSync(out,
  '// GENERATED by mobile/scripts/bundle-pwa.js from the canonical PWA.\n' +
  '// Do not edit; regenerate after PWA changes.\n' +
  'export const PWA_HTML = ' + JSON.stringify(html) + ';\n');
console.log('bundled PWA html', html.length, 'chars,',
  modules.length, 'modules');
