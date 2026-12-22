// Generado por publicar.py: no editar a mano
const CACHE = "roboaventura-7d9b29ccb6";
// archivo -> huella de su contenido; en la caché se guarda como "archivo?v=huella"
const ARCHIVOS = {
 "./": "4ec3f8ffef",
 "css/app.css": "ae34801821",
 "img/app-192.png": "700b195a37",
 "img/app-512.png": "6c9b2743e4",
 "index.html": "4ec3f8ffef",
 "js/app.js": "7f201e57fc",
 "js/blocks.js": "11bde9cb32",
 "js/levels.js": "28d3b9dabd",
 "js/protocol.js": "744f7f639d",
 "js/robots.js": "8d83b98df7",
 "manifest.webmanifest": "fced0d95d2",
 "vendor/blockly_compressed.js": "89d6358602",
 "vendor/blocks_compressed.js": "6a3734ff71",
 "vendor/es.js": "7ea1490d08",
 "vendor/javascript_compressed.js": "ec2023bc86",
 "vendor/media/1x1.gif": "d320e24aa3",
 "vendor/media/click.mp3": "74390831de",
 "vendor/media/delete-icon.svg": "29c8f3e555",
 "vendor/media/delete.mp3": "d4f2d4f6ce",
 "vendor/media/disconnect.mp3": "c942fcef87",
 "vendor/media/dropdown-arrow.svg": "d016f38753",
 "vendor/media/foldout-icon.svg": "f804804f54",
 "vendor/media/handclosed.cur": "41b7218ee0",
 "vendor/media/handdelete.cur": "8dd902ba26",
 "vendor/media/handopen.cur": "5a0e3062b7",
 "vendor/media/pilcrow.png": "41b4ec6cf3",
 "vendor/media/quote0.png": "cab2cb9e73",
 "vendor/media/quote1.png": "a4c9f2b433",
 "vendor/media/resize-handle.svg": "f9086388c6",
 "vendor/media/sprites.png": "10d452001d",
 "vendor/media/sprites.svg": "a68d56b1c2"
};

// Guarda un archivo: si no ha cambiado lo copia de la versión anterior; si no, lo baja.
async function guardar(cache, [archivo, huella]) {
  const clave = `${archivo}?v=${huella}`;
  if (await cache.match(clave)) return;
  let r = await caches.match(clave);
  if (!r) {
    r = await fetch(new Request(clave, {cache: "reload"}));
    if (!r.ok) throw new Error(`${clave}: ${r.status}`);
  }
  await cache.put(clave, r);
}

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(Object.entries(ARCHIVOS).map(x => guardar(cache, x)));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(claves => Promise.all(claves.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  e.respondWith(caches.open(CACHE)
    .then(c => c.match(e.request, {ignoreSearch: true}))
    .then(r => r || fetch(e.request)));
});
