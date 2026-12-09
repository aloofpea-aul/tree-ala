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

var CACHE = 'tree-ala-v1';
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

/* หน้าเว็บกดปุ่ม "โหลดเลย" จะส่งคำนี้มา ให้ตัวใหม่ขึ้นทำงานทันที */
self.addEventListener('message', function (e) {
  if (e.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;                       /* ส่งข้อมูลขึ้นหลังบ้าน ปล่อยผ่าน */

  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;        /* ของนอกบ้าน ปล่อยผ่าน */

  if (req.mode === 'navigate') { e.respondWith(openApp(req)); return; }

  /* ไฟล์ประกอบ เช่น ไอคอน — เอาของในเครื่องก่อน แล้วแอบอัปเดตไว้ใช้รอบหน้า */
  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) {
        fetch(req).then(function (res) {
          if (res && res.ok) {
            var cp = res.clone();
            caches.open(CACHE).then(function (c) { c.put(req, cp); });
          }
        }).catch(function () {});
        return hit;
      }
      return fetch(req).then(function (res) {
        if (res && res.ok) {
          var cp = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, cp); });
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
   ถ้าเลขรุ่นไม่ตรงกับที่เก็บไว้ บอกทุกแท็บให้ขึ้นแถบ "มีรุ่นใหม่" */
function openApp(req) {
  var page = new URL('index.html', self.location.href).href;

  return caches.open(CACHE).then(function (c) {
    return c.match('index.html').then(function (hit) {

      var fresh = fetch(page, { cache: 'reload' }).then(function (res) {
        if (!res || !res.ok) return null;
        var cp = res.clone();
        return res.text().then(function (txt) {
          return c.put('index.html', cp).then(function () {
            if (!hit) return null;
            return hit.clone().text().then(function (old) {
              var a = buildOf(old), b = buildOf(txt);
              if (a && b && a !== b) tellAll('newbuild');
              return null;
            });
          });
        });
      }).catch(function () { return null; });

      if (hit) return hit;                               /* มีของในเครื่อง ขึ้นทันที */

      /* ครั้งแรกสุด ยังไม่มีอะไรในเครื่อง ต้องรอของจริง */
      return fresh
        .then(function () { return c.match('index.html'); })
        .then(function (h2) { return h2 || fetch(req); })
        .catch(function () { return fetch(req); });
    });
  });
}

function tellAll(msg) {
  self.clients.matchAll({ includeUncontrolled: true }).then(function (cs) {
    cs.forEach(function (c) { c.postMessage(msg); });
  });
}
