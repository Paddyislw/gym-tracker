const CACHE="gym-v5";
const FILES=["./", "index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "images/assist_0.jpg", "images/assist_1.jpg", "images/bench_0.jpg", "images/bench_1.jpg", "images/bor_0.jpg", "images/bor_1.jpg", "images/calf_0.jpg", "images/calf_1.jpg", "images/carry_0.jpg", "images/carry_1.jpg", "images/cgpd_0.jpg", "images/cgpd_1.jpg", "images/crunch_0.jpg", "images/crunch_1.jpg", "images/curl_0.jpg", "images/curl_1.jpg", "images/dead_0.jpg", "images/dead_1.jpg", "images/face_0.jpg", "images/face_1.jpg", "images/hammer_0.jpg", "images/hammer_1.jpg", "images/hang_0.jpg", "images/hang_1.jpg", "images/icurl_0.jpg", "images/icurl_1.jpg", "images/incline_0.jpg", "images/incline_1.jpg", "images/iso_0.jpg", "images/iso_1.jpg", "images/lat_0.jpg", "images/lat_1.jpg", "images/latm_0.jpg", "images/latm_1.jpg", "images/legc_0.jpg", "images/legc_1.jpg", "images/legp_0.jpg", "images/legp_1.jpg", "images/legx_0.jpg", "images/legx_1.jpg", "images/ohtri_0.jpg", "images/ohtri_1.jpg", "images/pallof_0.jpg", "images/pallof_1.jpg", "images/pec_0.jpg", "images/pec_1.jpg", "images/plank_0.jpg", "images/plank_1.jpg", "images/plpd_0.jpg", "images/plpd_1.jpg", "images/preach_0.jpg", "images/preach_1.jpg", "images/pulldown_0.jpg", "images/pulldown_1.jpg", "images/push_0.jpg", "images/push_1.jpg", "images/rdl_0.jpg", "images/rdl_1.jpg", "images/row_0.jpg", "images/row_1.jpg", "images/rpec_0.jpg", "images/rpec_1.jpg", "images/sapd_0.jpg", "images/sapd_1.jpg", "images/side_0.jpg", "images/side_1.jpg", "images/spress_0.jpg", "images/spress_1.jpg", "images/squat_0.jpg", "images/squat_1.jpg", "images/tbar_0.jpg", "images/tbar_1.jpg"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener("fetch",e=>{
  if(e.request.method!=="GET")return;
  const url=new URL(e.request.url);
  if(url.origin!==location.origin){
    e.respondWith(caches.open(CACHE).then(c=>c.match(e.request).then(hit=>hit||fetch(e.request).then(r=>{const cl=r.clone();c.put(e.request,cl);return r}).catch(()=>hit))));
    return;
  }
  if(e.request.mode==="navigate"){
    e.respondWith(fetch(e.request).then(r=>{const cl=r.clone();caches.open(CACHE).then(c=>c.put("index.html",cl));return r}).catch(()=>caches.match("index.html")));
    return;
  }
  e.respondWith(caches.match(e.request).then(hit=>hit||fetch(e.request).then(r=>{if(r.ok&&url.pathname.includes("/images/full/")){const cl=r.clone();caches.open(CACHE).then(c=>c.put(e.request,cl))}return r})));
});
