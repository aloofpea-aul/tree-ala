/* งานตัดต้นไม้ กฟส.อ่าวลึก — ตัวช่วยให้แอปเปิดไว และเปิดได้แม้สัญญาณอ่อน
 *
 * ทำอะไร
 *   เก็บตัวแอปไว้ในเครื่อง เปิดครั้งถัดไปขึ้นจากเครื่องทันทีไม่ต้องรอเน็ต
 *   แล้วค่อยแอบไปดูของใหม่เงียบ ๆ เจอรุ่นใหม่เมื่อไรค่อยบอกหน้าเว็บให้ขึ้นแถบให้กด
 *
 * ไม่ทำอะไร
 *   ไม่ยุ่งกับคำสั่งที่ส่งไปหลังบ้านเลย เพราะเป็น POST ข้ามโดเมน ปล่อยผ่านทั้งหมด
 *   ไม่ยุ่งกับแผนที่ Longdo และฟอนต์ ปล่อยให้เบราว์เซอร์จัดการเองตามเดิม
 *
 * ถ้าวันไหนอยากปิดชั่วคราว เปิดแอปด้วย ?nosw ต่อท้าย เช่น .../tree-ala/?nosw
 * หน้าเว็บจะถอนตัวนี้ออกและล้างของที่เก็บไว้ให้เอง
 */

var CACHE = 'tree-ala-v2';
var LATEST = '__latest_build';          /* ช่องจำเลขรุ่นล่าสุดที่เห็นจากเน็ต */
var SHELL = [
  './',
  'index.html',
  'tree-manifest.json',
  'tree-icon-180.png',
  'tree-icon-192.png',
  'tree-icon-512.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      /* ไฟล์ไหนโหลดไม่ได้ก็ข้ามไป ไม่ให้ติดตั้งล้มทั้งชุด */
      return Promise.all(SHELL.map(function (u) {
        return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
      }));
    })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (ks) {
      return Promise.all(ks.map(function (k) {
        return k === CACHE ? null : caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('message', function (e) {
  var d = e.data;

  /* หน้าเว็บกดปุ่ม "โหลดเลย" — ให้ตัวใหม่ขึ้นทำงานทันที */
  if (d === 'skipWaiting') { self.skipWaiting(); return; }

  /* หน้าเว็บถามว่าเลขรุ่นล่าสุดที่เห็นจากเน็ตคืออะไร
     ถามเอาเองแบบนี้กันพลาด เผื่อข้อความที่เราส่งไปสวนทางกับจังหวะโหลดหน้า */
  if (d === 'checkbuild') {
    e.waitUntil(
      caches.open(CACHE).then(function (c) { return c.match(LATEST); })
        .then(function (r) { return r ? r.text() : ''; })
        .then(function (b) {
          if (e.source) e.source.postMessage({ latest: b });
        }).catch(function () {})
    );
  }
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;                       /* ส่งข้อมูลขึ้นหลังบ้าน ปล่อยผ่าน */

  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;        /* ของนอกบ้าน ปล่อยผ่าน */

  if (req.mode === 'navigate') { e.respondWith(openApp(e)); return; }
  if (url.search) return;                                 /* ขอแบบมีหางคำถาม ไม่ต้องเก็บ */

  /* ไฟล์ประกอบ เช่น ไอคอน — เอาของในเครื่องก่อน แล้วแอบอัปเดตไว้ใช้รอบหน้า */
  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) {
        e.waitUntil(
          fetch(req).then(function (res) {
            if (res && res.ok) {
              var cp = res.clone();
              return caches.open(CACHE).then(function (c) { return c.put(req, cp); });
            }
          }).catch(function () {})
        );
        return hit;
      }
      return fetch(req).then(function (res) {
        if (res && res.ok) {
          var cp = res.clone();
          e.waitUntil(caches.open(CACHE).then(function (c) { return c.put(req, cp); }));
        }
        return res;
      });
    })
  );
});

/* เลขรุ่นที่เขียนไว้ในไฟล์ ใช้เทียบว่ามีรุ่นใหม่หรือยัง */
function buildOf(txt) {
  var m = String(txt).match(/const BUILD = '([^']+)'/);
  return m ? m[1] : '';
}

/* เปิดแอป — คืนของในเครื่องทันที แล้วแอบไปดูของใหม่
   ต้องใช้ waitUntil ครอบงานเบื้องหลังไว้ ไม่งั้นตัวช่วยถูกปิดก่อนโหลดเสร็จ */
function openApp(e) {
  var page = new URL('index.html', self.location.href).href;

  return caches.open(CACHE).then(function (c) {
    return c.match('index.html').then(function (hit) {

      var fresh = fetch(page, { cache: 'reload' }).then(function (res) {
        if (!res || !res.ok) return null;
        var cp = res.clone();
        return res.text().then(function (txt) {
          var b = buildOf(txt);
          return c.put('index.html', cp)
            .then(function () {
              if (b) return c.put(LATEST, new Response(b));
            })
            .then(function () {
              if (!hit || !b) return null;
              return hit.clone().text().then(function (old) {
                var a = buildOf(old);
                if (a && a !== b) tellAll('newbuild');
              });
            });
        });
      }).catch(function () { return null; });

      e.waitUntil(fresh);          /* อย่าเพิ่งปิดตัวช่วย รอให้ดูของใหม่เสร็จก่อน */

      if (hit) return hit;         /* มีของในเครื่อง ขึ้นทันที */

      /* ครั้งแรกสุด ยังไม่มีอะไรในเครื่อง ต้องรอของจริง */
      return fresh
        .then(function () { return c.match('index.html'); })
        .then(function (h2) { return h2 || fetch(e.request); })
        .catch(function () { return fetch(e.request); });
    });
  });
}

function tellAll(msg) {
  self.clients.matchAll({ includeUncontrolled: true }).then(function (cs) {
    cs.forEach(function (c) { c.postMessage(msg); });
  });
}
