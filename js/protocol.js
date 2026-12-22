// Protocolo serie del firmware de fábrica del mBot (mCore / "Orion protocol").
// Petición:  FF 55 <len> <idx> <acción> <dispositivo> [puerto] [datos...]
//            len = nº de bytes que siguen a len.
// Respuesta: FF 55 <idx> <tipo> <valor...> 0D 0A     (lecturas)
//            FF 55 0D 0A                             (ack de órdenes RUN)
(function (root) {
  'use strict';

  const ACTION = { GET: 1, RUN: 2, RESET: 4, START: 5 };
  const DEVICE = {
    ULTRASONIC: 1, LIGHT: 3, JOYSTICK: 5, RGBLED: 8, MOTOR: 10,
    LINEFOLLOWER: 17, TONE: 34, BUTTON_INNER: 35,
  };
  const PORT = { ULTRASONIC: 3, LINEFOLLOWER: 2, LIGHT_ONBOARD: 6, LED_ONBOARD: 7, BUTTON_ONBOARD: 7 };
  // Índices de los LED de la placa: 0 = los dos, 1 = derecho, 2 = izquierdo.
  const LED = { BOTH: 0, RIGHT: 1, LEFT: 2 };

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
  const s16 = (v) => { v = clamp(v, -32768, 32767) & 0xffff; return [v & 0xff, v >> 8]; };
  const u16 = (v) => { v = clamp(v, 0, 65535); return [v & 0xff, v >> 8]; };
  const u8 = (v) => clamp(v, 0, 255);

  function packet(idx, action, device, data) {
    const body = [idx & 0xff, action, device].concat(data || []);
    return new Uint8Array([0xff, 0x55, body.length].concat(body));
  }

  const build = {
    // Los dos motores a la vez. En el mBot el motor izquierdo va montado al revés:
    // para avanzar, izquierdo = -v y derecho = +v (igual que hace mBlock).
    motors: (left, right) => packet(0, ACTION.RUN, DEVICE.JOYSTICK, s16(left).concat(s16(right))),
    rgb: (which, r, g, b) => packet(0, ACTION.RUN, DEVICE.RGBLED,
      [PORT.LED_ONBOARD, 2, u8(which), u8(r), u8(g), u8(b)]),
    tone: (hz, ms) => packet(0, ACTION.RUN, DEVICE.TONE, u16(hz).concat(u16(ms))),
    reset: () => new Uint8Array([0xff, 0x55, 0x02, 0x00, ACTION.RESET]),
    ultrasonic: (idx) => packet(idx, ACTION.GET, DEVICE.ULTRASONIC, [PORT.ULTRASONIC]),
    line: (idx) => packet(idx, ACTION.GET, DEVICE.LINEFOLLOWER, [PORT.LINEFOLLOWER]),
    light: (idx) => packet(idx, ACTION.GET, DEVICE.LIGHT, [PORT.LIGHT_ONBOARD]),
    // El firmware devuelve (byte extra) XOR (pulsado). Con 0 => 1 si está pulsado.
    // Verificado con el robot: con 1 devuelve 1 sin pulsar; con 0 devuelve 0 sin pulsar.
    button: (idx) => packet(idx, ACTION.GET, DEVICE.BUTTON_INNER, [PORT.BUTTON_ONBOARD, 0]),
  };

  // Tamaño del valor según el tipo de respuesta.
  const TYPE_SIZE = { 1: 1, 2: 4, 3: 2, 5: 4 };

  class Parser {
    constructor(onValue) { this.buf = []; this.onValue = onValue; }
    push(bytes) {
      for (let i = 0; i < bytes.length; i++) this.buf.push(bytes[i]);
      this._parse();
    }
    _parse() {
      const b = this.buf;
      for (;;) {
        let start = -1;
        for (let i = 0; i + 1 < b.length; i++) if (b[i] === 0xff && b[i + 1] === 0x55) { start = i; break; }
        if (start < 0) { // conserva un posible 0xFF suelto al final
          const keep = b.length && b[b.length - 1] === 0xff ? 1 : 0;
          b.splice(0, b.length - keep);
          return;
        }
        if (start > 0) b.splice(0, start);
        if (b.length < 4) return;
        if (b[2] === 0x0d && b[3] === 0x0a) { b.splice(0, 4); continue; } // ack
        const idx = b[2], type = b[3];
        let n = TYPE_SIZE[type];
        if (type === 4) { if (b.length < 5) return; n = 1 + b[4]; }
        if (n === undefined) { b.splice(0, 2); continue; }
        if (b.length < 4 + n + 2) return;
        if (b[4 + n] !== 0x0d || b[5 + n] !== 0x0a) { b.splice(0, 2); continue; }
        const raw = new Uint8Array(b.slice(4, 4 + n));
        const dv = new DataView(raw.buffer);
        let value;
        switch (type) {
          case 1: value = raw[0]; break;
          case 2: case 5: value = dv.getFloat32(0, true); break;
          case 3: value = dv.getInt16(0, true); break;
          case 4: value = String.fromCharCode.apply(null, raw.slice(1)); break;
        }
        b.splice(0, 6 + n);
        this.onValue(idx, value);
      }
    }
  }

  const api = { ACTION, DEVICE, PORT, LED, build, Parser };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MBotProtocol = api;
})(typeof self !== 'undefined' ? self : this);
