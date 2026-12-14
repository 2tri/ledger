/* 가계부부 서비스 워커 (2026-12-14)

   왜 — 홈 화면 앱은 켤 때마다 앱 파일(압축해서 약 170KB)을 인터넷에서 새로 받는다.
        신호가 약하면 받는 동안 **흰 화면**이 길게 뜬다(사용자 보고: 껐다 켜도 흰 화면, 한참 뒤 저절로 뜸).
   어떻게 — 앱 파일을 폰에 한 벌 보관해 둔다.
     1) 켤 때 먼저 인터넷에서 새 판을 받아 본다. 3초 안에 오면 그것을 쓴다 → 고친 것이 바로 보인다.
     2) 3초가 넘거나 인터넷이 없으면 보관해 둔 판을 바로 띄운다. 받던 것은 마저 받아 두었다가 다음에 쓴다.
     3) 받아 온 것이 오류(404 등)면 보관본을 쓴다.
   건드리지 않는 것 — GitHub 창고(api.github.com) 요청 = 가계부·메모 동기화. 지금처럼 인터넷으로만 한다.
                      다른 주소의 페이지(test/ 등)도 건드리지 않는다.

   🚨 고장 나서 끄고 싶을 때: 이 파일의 내용을 아래 두 줄로 바꿔 올린다(폰은 다음에 켤 때 풀린다).
      self.addEventListener('install', function(){ self.skipWaiting(); });
      self.addEventListener('activate', function(){ self.registration.unregister(); });
*/
var CACHE = 'ledger-shell-v1';
var WAIT_MS = 3000;
var PAGE_KEY = new URL('./', self.registration.scope).href;   /* 앱 본체는 이 주소 하나로 보관 */

/* 깔릴 때 앱 파일을 한 벌 받아 둔다 — 그래야 바로 다음에 켤 때부터 막아 준다(못 받아도 깔리기는 한다) */
self.addEventListener('install', function(e){
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function(ch){
    return fetch(PAGE_KEY, { cache:'no-cache', credentials:'same-origin' }).then(function(r){ if(r && r.ok) return ch.put(PAGE_KEY, r); });
  })['catch'](function(){}));
});
self.addEventListener('activate', function(e){
  e.waitUntil(caches.keys().then(function(ks){
    return Promise.all(ks.filter(function(k){ return k.indexOf('ledger-shell-') === 0 && k !== CACHE; })
                         .map(function(k){ return caches['delete'](k); }));
  }).then(function(){ return self.clients.claim(); }));
});

/* 앱 본체 주소 — 「…/ledger/」 와 「…/ledger/index.html」 만 (뒤에 ?t= 가 붙어도 같은 것) */
function isApp(url){
  var root = new URL('./', self.registration.scope).pathname;
  return url.pathname === root || url.pathname === root + 'index.html';
}
self.addEventListener('fetch', function(e){
  var req = e.request, url = new URL(req.url);
  if(req.method !== 'GET' || url.origin !== self.location.origin) return;
  if(req.mode === 'navigate'){ if(isApp(url)) e.respondWith(appPage(e)); return; }
  /* 아이콘 · manifest — 보관본이 있으면 그것을, 없으면 받아서 보관 */
  if(/\/(manifest\.json|icon-\d+\.png)$/.test(url.pathname)){
    e.respondWith(caches.match(req).then(function(c){
      return c || fetch(req).then(function(r){
        if(r && r.ok){ var cp = r.clone(); caches.open(CACHE).then(function(ch){ return ch.put(req, cp); }); }
        return r;
      });
    }));
  }
});

function appPage(e){
  /* 'no-cache' = 폰에 남은 옛 사본을 그냥 쓰지 말고 서버에 바뀌었는지 물어본다(안 바뀌었으면 작게 끝난다) */
  var net = fetch(e.request.url, { cache:'no-cache', credentials:'same-origin' }).then(function(r){
    if(r && r.ok){
      var cp = r.clone();
      return caches.open(CACHE).then(function(ch){ return ch.put(PAGE_KEY, cp); }).then(function(){ return r; }, function(){ return r; });
    }
    return r;
  });
  e.waitUntil(net.then(function(){}, function(){}));          /* 보관본을 먼저 내줘도 받던 것은 끝까지 받아 둔다 */
  var kept = caches.open(CACHE).then(function(ch){ return ch.match(PAGE_KEY); })['catch'](function(){ return null; });
  return new Promise(function(resolve){
    var done = false;
    function give(r){ if(!done && r){ done = true; resolve(r); } }
    net.then(function(r){
      if(r && r.ok) give(r);
      else kept.then(function(c){ give(c || r); });
    }, function(){
      kept.then(function(c){ give(c || Response.error()); });
    });
    setTimeout(function(){ kept.then(function(c){ give(c); }); }, WAIT_MS);
  });
}
