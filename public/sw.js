var V="jsh-v3",SHELL=["./","index.html","manifest.webmanifest","icon-192.png","icon-512.png"];
self.addEventListener("install",function(e){e.waitUntil(caches.open(V).then(function(c){return c.addAll(SHELL)}).then(function(){return self.skipWaiting()}))});
self.addEventListener("activate",function(e){e.waitUntil(caches.keys().then(function(k){return Promise.all(k.filter(function(x){return x!==V}).map(function(x){return caches.delete(x)}))}).then(function(){return self.clients.claim()}))});
self.addEventListener("fetch",function(e){
  var r=e.request;if(r.method!=="GET")return;
  var u=new URL(r.url);
  if(u.pathname.indexOf("/api/")===0||u.pathname==="/ws")return;
  e.respondWith(fetch(r).then(function(x){var y=x.clone();caches.open(V).then(function(c){c.put(r,y)}).catch(function(){});return x}).catch(function(){return caches.match(r).then(function(m){return m||caches.match("index.html")})}));
});