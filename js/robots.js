// "Robots": misma interfaz para el mBot real (BLE) y para el simulador.
//   motors(l, r)  rgb(which, r, g, b)  tone(hz, ms)
//   readUltrasonic()  readLine()  readLight()  readButton()
//   quarterTurnMs()   stopAll()
'use strict';

const P = window.MBotProtocol;
const TURN_SPEED = 150;

// ---------------------------------------------------------------------------
// Base para robots que hablan el protocolo por un canal de bytes.
class ByteRobot {
  constructor() {
    this.pending = new Map();
    this.idx = 0;
    this.parser = new P.Parser((idx, v) => {
      const cb = this.pending.get(idx);
      if (cb) { this.pending.delete(idx); cb(v); }
    });
    this.queue = Promise.resolve();
    this.onDisconnect = null;
    this.quarterMs = 550;
  }
  _nextIdx() {
    do { this.idx = (this.idx % 250) + 1; } while (this.idx === 0x0d || this.idx === 0x0a);
    return this.idx;
  }
  send(bytes) {
    // Las escrituras GATT no pueden solaparse: las encolamos.
    this.queue = this.queue.then(() => this._write(bytes)).catch((e) => console.warn('write', e));
    return this.queue;
  }
  request(makePacket, timeoutMs = 600) {
    const idx = this._nextIdx();
    return new Promise((resolve) => {
      const t = setTimeout(() => { this.pending.delete(idx); resolve(null); }, timeoutMs);
      this.pending.set(idx, (v) => { clearTimeout(t); resolve(v); });
      this.send(makePacket(idx));
    });
  }
  motors(l, r) { return this.send(P.build.motors(l, r)); }
  rgb(which, r, g, b) { return this.send(P.build.rgb(which, r, g, b)); }
  tone(hz, ms) { return this.send(P.build.tone(hz, ms)); }
  readUltrasonic() { return this.request(P.build.ultrasonic); }
  readLine() { return this.request(P.build.line); }
  readLight() { return this.request(P.build.light); }
  readButton() { return this.request(P.build.button); }
  quarterTurnMs() { return this.quarterMs; }
  async stopAll() { await this.motors(0, 0); await this.rgb(0, 0, 0, 0); }
}

// ---------------------------------------------------------------------------
// mBot real por Web Bluetooth (Chrome en Android / PC).
const BLE_SERVICES = [
  '0000ffe1-0000-1000-8000-00805f9b34fb', // módulo BLE Makeblock (ffe2 notify / ffe3 write)
  '0000ffe0-0000-1000-8000-00805f9b34fb', // variante tipo HM-10
  '49535343-fe7d-4ae5-8fa9-9fafd205e455', // UART transparente Microchip
];

class BleRobot extends ByteRobot {
  get kind() { return 'ble'; }
  static available() { return !!(navigator.bluetooth && navigator.bluetooth.requestDevice); }

  async connect(anyDevice) {
    const opts = anyDevice
      ? { acceptAllDevices: true, optionalServices: BLE_SERVICES }
      : { filters: [{ namePrefix: 'Makeblock' }, { namePrefix: 'mBot' }, { services: [BLE_SERVICES[0]] }],
          optionalServices: BLE_SERVICES };
    this.device = await navigator.bluetooth.requestDevice(opts);
    this.device.addEventListener('gattserverdisconnected', () => this.onDisconnect && this.onDisconnect());
    const server = await this.device.gatt.connect();
    let writeChar = null, notifyChar = null;
    for (const uuid of BLE_SERVICES) {
      let svc;
      try { svc = await server.getPrimaryService(uuid); } catch (e) { continue; }
      for (const c of await svc.getCharacteristics()) {
        const p = c.properties;
        if (!writeChar && (p.writeWithoutResponse || p.write)) writeChar = c;
        if (!notifyChar && (p.notify || p.indicate)) notifyChar = c;
      }
      if (writeChar) break;
    }
    if (!writeChar) { server.disconnect(); throw new Error('Este dispositivo no parece un mBot (no encuentro el canal serie).'); }
    this.writeChar = writeChar;
    if (notifyChar) {
      notifyChar.addEventListener('characteristicvaluechanged', (ev) => {
        this.parser.push(new Uint8Array(ev.target.value.buffer));
      });
      await notifyChar.startNotifications();
    }
    this.name = this.device.name || 'mBot';
    console.log('[BLE] conectado', this.name, 'write', writeChar.uuid, 'notify', notifyChar && notifyChar.uuid);
  }
  async _write(bytes) {
    const c = this.writeChar;
    if (!c) return;
    if (c.properties.writeWithoutResponse && c.writeValueWithoutResponse) await c.writeValueWithoutResponse(bytes);
    else await c.writeValue(bytes);
  }
  disconnect() { try { this.device && this.device.gatt.disconnect(); } catch (e) { /* nada */ } }
}

// ---------------------------------------------------------------------------
// Puente nativo (la APK de Android expone window.AndroidBLE).
class BridgeRobot extends ByteRobot {
  get kind() { return 'bridge'; }
  static available() { return !!window.AndroidBLE; }
  connect() {
    return new Promise((resolve, reject) => {
      window.__bleBridge = {
        onConnected: (name) => { this.name = name || 'mBot'; resolve(); },
        onError: (msg) => reject(new Error(msg)),
        onData: (b64) => this.parser.push(Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))),
        onDisconnected: () => this.onDisconnect && this.onDisconnect(),
      };
      window.AndroidBLE.connect();
    });
  }
  async _write(bytes) { window.AndroidBLE.write(btoa(String.fromCharCode.apply(null, bytes))); }
  disconnect() { window.AndroidBLE.disconnect(); }
}

// ---------------------------------------------------------------------------
// Simulador 2D. Unidades en cm, ángulo en radianes (y hacia abajo).
const ARENA = { w: 200, h: 140 };
const SIM_V = 45;          // cm/s a velocidad 255
const WHEEL_BASE = 11;     // cm entre ruedas
const ROBOT_R = 8;         // radio para colisiones

const SCENES = {
  libre: { start: { x: 40, y: 100, th: 0 }, obstacles: [], line: false },
  obstaculos: {
    start: { x: 30, y: 70, th: 0 },
    obstacles: [{ x: 120, y: 45, w: 18, h: 50 }, { x: 60, y: 0, w: 14, h: 30 }, { x: 70, y: 115, w: 30, h: 25 }],
    line: false,
  },
  linea: { start: { x: 100, y: 25, th: 0 }, obstacles: [], line: { cx: 100, cy: 70, hw: 75, hh: 45, r: 35, width: 3 } },
};

class SimRobot {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.lightOn = true;
    this.buttonDown = false;
    this.setScene('libre');
    this.last = performance.now();
    const loop = (t) => {
      const dt = Math.min(0.05, (t - this.last) / 1000);
      this.last = t;
      this.update(dt);
      this.draw();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  get kind() { return 'sim'; }
  get name() { return 'Simulador'; }
  setScene(name) { this.scene = SCENES[name] || SCENES.libre; this.reset(); }
  reset() {
    const s = this.scene.start;
    this.x = s.x; this.y = s.y; this.th = s.th;
    this.ml = 0; this.mr = 0;
    this.leds = [[0, 0, 0], [0, 0, 0]]; // [izquierdo, derecho]
    this.trail = [[this.x, this.y]];
    this.bump = 0;
  }

  async motors(l, r) { this.ml = l; this.mr = r; }
  async rgb(which, r, g, b) {
    if (which === P.LED.BOTH || which === P.LED.LEFT) this.leds[0] = [r, g, b];
    if (which === P.LED.BOTH || which === P.LED.RIGHT) this.leds[1] = [r, g, b];
  }
  async tone(hz, ms) {
    try {
      this.audio = this.audio || new (window.AudioContext || window.webkitAudioContext)();
      const a = this.audio, o = a.createOscillator(), g = a.createGain();
      o.type = 'square'; o.frequency.value = hz;
      g.gain.setValueAtTime(0.08, a.currentTime);
      g.gain.setValueAtTime(0.08, a.currentTime + ms / 1000 - 0.02);
      g.gain.linearRampToValueAtTime(0, a.currentTime + ms / 1000);
      o.connect(g).connect(a.destination);
      o.start(); o.stop(a.currentTime + ms / 1000);
    } catch (e) { /* sin audio */ }
  }
  async readUltrasonic() {
    const fx = Math.cos(this.th), fy = Math.sin(this.th);
    for (let d = 0; d < 400; d += 0.5) {
      const px = this.x + fx * (9 + d), py = this.y + fy * (9 + d);
      if (this._blocked(px, py, 0)) return Math.round(d * 10) / 10;
    }
    return 400;
  }
  async readLine() {
    // 0: los dos en negro · 1: solo izquierdo · 2: solo derecho · 3: ninguno
    const l = this._onLine(7, -0.9), r = this._onLine(7, 0.9);
    return (l ? 0 : 2) + (r ? 0 : 1);
  }
  async readLight() { return this.lightOn ? 700 : 60; }
  async readButton() { return this.buttonDown ? 1 : 0; }
  quarterTurnMs() {
    const w = (2 * (TURN_SPEED / 255) * SIM_V) / WHEEL_BASE;
    return (Math.PI / 2) / w * 1000;
  }
  async stopAll() { this.ml = 0; this.mr = 0; this.leds = [[0, 0, 0], [0, 0, 0]]; }

  // --- física -------------------------------------------------------------
  _blocked(px, py, rad) {
    if (px < rad || py < rad || px > ARENA.w - rad || py > ARENA.h - rad) return true;
    for (const o of this.scene.obstacles) {
      const cx = Math.max(o.x, Math.min(px, o.x + o.w)), cy = Math.max(o.y, Math.min(py, o.y + o.h));
      if ((px - cx) ** 2 + (py - cy) ** 2 < rad * rad + 1e-9) return true;
    }
    return false;
  }
  _onLine(fx, fy) {
    const L = this.scene.line;
    if (!L) return false;
    const c = Math.cos(this.th), s = Math.sin(this.th);
    const px = this.x + c * fx - s * fy, py = this.y + s * fx + c * fy;
    // distancia con signo a un rectángulo redondeado
    const qx = Math.abs(px - L.cx) - (L.hw - L.r), qy = Math.abs(py - L.cy) - (L.hh - L.r);
    const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - L.r;
    return Math.abs(d) < L.width / 2;
  }
  update(dt) {
    const vl = (-this.ml / 255) * SIM_V, vr = (this.mr / 255) * SIM_V;
    const v = (vl + vr) / 2, w = (vr - vl) / WHEEL_BASE;
    this.th -= w * dt; // rueda derecha más rápida => gira a la izquierda (antihorario en pantalla)
    const nx = this.x + Math.cos(this.th) * v * dt, ny = this.y + Math.sin(this.th) * v * dt;
    if (!this._blocked(nx, ny, ROBOT_R)) { this.x = nx; this.y = ny; }
    else if (Math.abs(v) > 0.1) this.bump = 0.4;
    this.bump = Math.max(0, this.bump - dt);
    const last = this.trail[this.trail.length - 1];
    if (Math.hypot(last[0] - this.x, last[1] - this.y) > 1) {
      this.trail.push([this.x, this.y]);
      if (this.trail.length > 3000) this.trail.shift();
    }
  }

  // --- dibujo -------------------------------------------------------------
  draw() {
    const cv = this.canvas, dpr = window.devicePixelRatio || 1;
    const W = cv.clientWidth, H = cv.clientHeight;
    if (!W) return;
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const k = (cv.width / ARENA.w);
    const ctx = this.ctx;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.fillStyle = '#fbf7ee'; ctx.fillRect(0, 0, ARENA.w, ARENA.h);
    ctx.strokeStyle = 'rgba(80,100,160,0.12)'; ctx.lineWidth = 0.4;
    for (let x = 20; x < ARENA.w; x += 20) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, ARENA.h); ctx.stroke(); }
    for (let y = 20; y < ARENA.h; y += 20) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(ARENA.w, y); ctx.stroke(); }

    const L = this.scene.line;
    if (L) {
      ctx.strokeStyle = '#222'; ctx.lineWidth = L.width;
      ctx.beginPath();
      ctx.roundRect(L.cx - L.hw, L.cy - L.hh, 2 * L.hw, 2 * L.hh, L.r);
      ctx.stroke();
    }
    for (const o of this.scene.obstacles) {
      ctx.fillStyle = '#c98b4a'; ctx.fillRect(o.x, o.y, o.w, o.h);
      ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 0.8; ctx.strokeRect(o.x, o.y, o.w, o.h);
    }
    // estela
    ctx.strokeStyle = 'rgba(255,120,40,0.7)'; ctx.lineWidth = 1; ctx.lineJoin = 'round';
    ctx.beginPath();
    this.trail.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.lineTo(this.x, this.y);
    ctx.stroke();

    // robot
    ctx.save();
    ctx.translate(this.x, this.y); ctx.rotate(this.th);
    ctx.fillStyle = '#222';
    ctx.fillRect(-6, -8.5, 7, 2.5); ctx.fillRect(-6, 6, 7, 2.5);
    ctx.fillStyle = this.bump > 0 ? '#ff5a5a' : '#2f7de1';
    ctx.beginPath(); ctx.roundRect(-9, -6, 17, 12, 2.5); ctx.fill();
    ctx.fillStyle = '#d9dde6';
    ctx.beginPath(); ctx.arc(8.5, -2.5, 1.7, 0, 7); ctx.arc(8.5, 2.5, 1.7, 0, 7); ctx.fill();
    this.leds.forEach(([r, g, b], i) => {
      const lit = r + g + b > 0;
      const s = lit ? 255 / Math.max(r, g, b) : 1;
      const col = lit ? `rgb(${r * s | 0},${g * s | 0},${b * s | 0})` : '#9aa3b5';
      ctx.shadowColor = col; ctx.shadowBlur = lit ? 4 : 0;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(4, i === 0 ? -4 : 4, 1.5, 0, 7); ctx.fill();
    });
    ctx.restore();
  }
}

window.Robots = { BleRobot, BridgeRobot, SimRobot, TURN_SPEED };
