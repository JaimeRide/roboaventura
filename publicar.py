#!/usr/bin/env python3
"""Prepara la versión publicada de RoboAventura.

Ejecútalo antes de cada publicación:
    python3 publicar.py

- Genera los iconos de la app (img/app-192.png, img/app-512.png): la cara del mBot.
- Genera sw.js, que guarda todos los archivos para usar la app sin internet. Cada archivo
  va con la huella de su contenido: al publicar cambios, la tablet baja solo lo que ha
  cambiado y la app se recarga sola (al volver al mapa, para no cortar el Bluetooth).
"""
import hashlib
import json
from pathlib import Path

from PIL import Image, ImageDraw

WEB = Path(__file__).resolve().parent
NO_PUBLICAR = {"sw.js", "publicar.py", ".gitignore", "README.md"}


def icono(lado):
    """La cara del mBot sobre fondo azul, dibujada a 4x y reducida para suavizar bordes."""
    k = lado * 4 / 100
    img = Image.new("RGBA", (lado * 4, lado * 4), "#2f7de1")
    d = ImageDraw.Draw(img)
    r = lambda x0, y0, x1, y1: [x0 * k, y0 * k, x1 * k, y1 * k]
    d.rounded_rectangle(r(8, 46, 22, 86), 5 * k, fill="#1b2a44")       # ruedas
    d.rounded_rectangle(r(78, 46, 92, 86), 5 * k, fill="#1b2a44")
    d.rounded_rectangle(r(16, 24, 84, 80), 12 * k, fill="#6fa8f5", outline="#174a91", width=int(3 * k))  # cuerpo
    d.rounded_rectangle(r(26, 15, 74, 29), 4 * k, fill="#a9cbfa", outline="#174a91", width=int(2.5 * k))
    for cx in (36, 64):                                                   # ojos de ultrasonidos
        d.ellipse(r(cx - 11, 41, cx + 11, 63), fill="#e8ecf3", outline="#174a91", width=int(3 * k))
        d.ellipse(r(cx - 5, 47, cx + 5, 57), fill="#23304d")
    d.ellipse(r(22, 29, 28, 35), fill="#ff5d5d")                          # luces
    d.ellipse(r(72, 29, 78, 35), fill="#3cc35c")
    return img.resize((lado, lado), Image.LANCZOS)


def main():
    (WEB / "img").mkdir(exist_ok=True)
    for lado in (192, 512):
        icono(lado).save(WEB / "img" / f"app-{lado}.png")

    archivos = {}
    for f in sorted(WEB.rglob("*")):
        rel = f.relative_to(WEB).as_posix()
        if f.is_dir() or rel in NO_PUBLICAR or rel.startswith(".git/") or "__pycache__" in rel or rel.endswith(".map"):
            continue
        archivos[rel] = hashlib.sha1(f.read_bytes()).hexdigest()[:10]
    archivos = {"./": archivos["index.html"], **archivos}
    cache = "roboaventura-" + hashlib.sha1(json.dumps(archivos, sort_keys=True).encode()).hexdigest()[:10]

    (WEB / "sw.js").write_text(f"""// Generado por publicar.py: no editar a mano
const CACHE = "{cache}";
// archivo -> huella de su contenido; en la caché se guarda como "archivo?v=huella"
const ARCHIVOS = {json.dumps(archivos, indent=1)};

// Guarda un archivo: si no ha cambiado lo copia de la versión anterior; si no, lo baja.
async function guardar(cache, [archivo, huella]) {{
  const clave = `${{archivo}}?v=${{huella}}`;
  if (await cache.match(clave)) return;
  let r = await caches.match(clave);
  if (!r) {{
    r = await fetch(new Request(clave, {{cache: "reload"}}));
    if (!r.ok) throw new Error(`${{clave}}: ${{r.status}}`);
  }}
  await cache.put(clave, r);
}}

self.addEventListener("install", e => {{
  e.waitUntil((async () => {{
    const cache = await caches.open(CACHE);
    await Promise.all(Object.entries(ARCHIVOS).map(x => guardar(cache, x)));
    await self.skipWaiting();
  }})());
}});
self.addEventListener("activate", e => {{
  e.waitUntil(caches.keys()
    .then(claves => Promise.all(claves.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
}});
self.addEventListener("fetch", e => {{
  e.respondWith(caches.open(CACHE)
    .then(c => c.match(e.request, {{ignoreSearch: true}}))
    .then(r => r || fetch(e.request)));
}});
""")
    print(f"sw.js: {len(archivos)} archivos, caché {cache}")


if __name__ == "__main__":
    main()
