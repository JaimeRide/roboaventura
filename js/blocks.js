// Bloques propios en castellano, generadores de código y entradas de la caja de herramientas.
'use strict';

const C = {
  start: '#FFBF00', move: '#4C97FF', look: '#9966FF', sound: '#CF63CF',
  control: '#FFAB19', sense: '#5CB1D6', math: '#59C059',
};

const num = (n) => ({ shadow: { type: 'math_number', fields: { NUM: n } } });

const COLORS = {
  rojo: [150, 0, 0], verde: [0, 150, 0], azul: [0, 0, 160], amarillo: [150, 110, 0],
  naranja: [160, 50, 0], morado: [110, 0, 150], rosa: [150, 20, 70], blanco: [120, 120, 120],
};
const NOTES = { do: 262, re: 294, mi: 330, fa: 349, sol: 392, la: 440, si: 494, do2: 523 };
const SPEEDS = { lenta: 90, normal: 150, rapida: 255 };

// ---------------------------------------------------------------------------
// Etiqueta de «acción»: letra azul sobre una pastilla amarilla.
class FieldAction extends Blockly.FieldLabel {
  static fromJson(o) { return new FieldAction(o.text); }
  initView() {
    this.createBorderRect_();
    this.createTextElement_();
    Blockly.utils.dom.addClass(this.fieldGroup_, 'roboAction');
  }
}
Blockly.fieldRegistry.register('field_action', FieldAction);

// ---------------------------------------------------------------------------
// Campo numérico con teclado propio. El teclado de Android saca a Chrome de la
// pantalla completa (y se pierde el bloqueo en horizontal), así que no lo usamos.
class FieldNumberPad extends Blockly.FieldNumber {
  showEditor_() {
    const field = this;
    let buf = String(this.getValue());
    let fresh = true; // la primera tecla sustituye el valor
    Blockly.DropDownDiv.clearContent(); // recrea el contenedor: pedirlo después
    const content = Blockly.DropDownDiv.getContentDiv();
    const pad = document.createElement('div');
    pad.className = 'numpad';
    const screen = document.createElement('div');
    screen.className = 'numpad-screen';
    pad.appendChild(screen);
    const show = () => { screen.textContent = buf.replace('.', ',') || '0'; };
    const apply = () => {
      const v = Number(buf);
      if (buf !== '' && !Number.isNaN(v)) field.setValue(v);
    };
    const press = (k) => {
      if (k === 'ok') { apply(); Blockly.DropDownDiv.hideIfOwner(field, true); return; }
      if (k === 'del') { buf = fresh ? '' : buf.slice(0, -1); fresh = false; }
      else if (k === ',') { if (fresh) buf = '0'; if (!buf.includes('.')) buf += (buf ? '' : '0') + '.'; fresh = false; }
      else { buf = fresh || buf === '0' ? k : buf + k; fresh = false; if (buf.length > 6) buf = buf.slice(0, 6); }
      show(); apply();
    };
    ['7', '8', '9', '4', '5', '6', '1', '2', '3', ',', '0', 'del', 'ok'].forEach((k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = k === 'del' ? '⌫' : k === 'ok' ? '✓ Vale' : k;
      if (k === 'ok') b.className = 'ok';
      b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); press(k); });
      pad.appendChild(b);
    });
    content.appendChild(pad);
    show();
    Blockly.DropDownDiv.setColour('#ffffff', '#c3cde6');
    Blockly.DropDownDiv.showPositionedByField(this, () => apply());
  }
}
Blockly.fieldRegistry.unregister('field_number');
Blockly.fieldRegistry.register('field_number', FieldNumberPad);

// ---------------------------------------------------------------------------
// Renderizador: zelos con un ancho mínimo común para los bloques de instrucción.
let MIN_WIDTH = 0;
class RoboRenderInfo extends Blockly.zelos.RenderInfo {
  computeBounds_() {
    super.computeBounds_();
    if (MIN_WIDTH && !this.outputConnection && this.width < MIN_WIDTH) {
      this.width = MIN_WIDTH;
      this.widthWithChildren = Math.max(this.widthWithChildren, MIN_WIDTH);
    }
  }
}
class RoboRenderer extends Blockly.zelos.Renderer {
  makeRenderInfo_(block) { return new RoboRenderInfo(this, block); }
}
Blockly.blockRendering.register('robo', RoboRenderer);

// Paleta de ancho fijo (el de los bloques de instrucción), para que al cambiar de
// pestaña no se mueva el área de trabajo.
class FixedFlyout extends Blockly.VerticalFlyout {
  reflowInternal_() {
    super.reflowInternal_();
    if (!MIN_WIDTH) return;
    const w = (MIN_WIDTH + this.MARGIN * 1.5 + this.tabWidth_) * this.workspace_.scale + Blockly.Scrollbar.scrollbarThickness;
    if (this.width_ < w) {
      this.width_ = w;
      this.position();
      this.targetWorkspace.resizeContents();
      this.targetWorkspace.recordDragTargets();
    }
  }
}

// ---------------------------------------------------------------------------
// Bloques de instrucción en dos líneas: «icono + acción» arriba y los valores debajo.
// instr(color, tipo, icono, acción, segundaLínea, args, extra): la segunda línea usa %1, %2…
function instr(colour, type, icon, action, line2, args, extra) {
  const head = [{ type: 'field_action', text: action }];
  let message0 = `${icon} %1`;
  if (line2) {
    head.push({ type: 'input_end_row' });
    message0 += ' %2 ' + line2.replace(/%(\d+)/g, (_, n) => '%' + (Number(n) + 2));
  }
  return Object.assign({
    type, message0, args0: head.concat(args || []),
    previousStatement: null, nextStatement: null, colour, inputsInline: true,
  }, extra);
}
const V = (name, check) => ({ type: 'input_value', name, check });
const DD = (name, options) => ({ type: 'field_dropdown', name, options });
const BODY = (name) => ({ type: 'input_statement', name });

Blockly.defineBlocksWithJsonArray([
  { type: 'mbot_start', message0: '▶️ Al pulsar %1', args0: [{ type: 'field_action', text: '¡Vamos!' }],
    nextStatement: null, style: 'start_blocks', tooltip: 'Aquí empieza tu programa' },

  instr(C.move, 'mbot_forward', '⬆️', 'avanzar', '%1 segundos', [V('SECS', 'Number')]),
  instr(C.move, 'mbot_backward', '⬇️', 'retroceder', '%1 segundos', [V('SECS', 'Number')]),
  instr(C.move, 'mbot_turn', '🔄', 'girar', '%1 %2', [
    DD('DIR', [['a la izquierda', 'left'], ['a la derecha', 'right']]),
    DD('AMT', [['¼ de vuelta', '1'], ['½ vuelta', '2'], ['1 vuelta entera', '4'], ['un poquito', '0.5']]),
  ]),
  instr(C.move, 'mbot_go', '🚗', 'ir', '%1', [
    DD('DIR', [['adelante', 'fwd'], ['atrás', 'back'], ['girando a la izquierda', 'left'], ['girando a la derecha', 'right']]),
  ], { tooltip: 'El robot se mueve hasta que le digas «parar»' }),
  instr(C.move, 'mbot_stop', '✋', 'parar motores'),
  instr(C.move, 'mbot_speed', '⚡', 'velocidad', '%1', [
    DD('SPEED', [['🐢 lenta', 'lenta'], ['🚶 normal', 'normal'], ['🐇 rápida', 'rapida']]),
  ]),

  instr(C.look, 'mbot_led', '💡', 'encender luz', '%1 en %2', [
    DD('COLOR', [['🔴 roja', 'rojo'], ['🟢 verde', 'verde'], ['🔵 azul', 'azul'], ['🟡 amarilla', 'amarillo'],
      ['🟠 naranja', 'naranja'], ['🟣 morada', 'morado'], ['🩷 rosa', 'rosa'], ['⚪ blanca', 'blanco']]),
    DD('WHICH', [['los dos lados', '0'], ['la izquierda', '2'], ['la derecha', '1']]),
  ]),
  instr(C.look, 'mbot_led_off', '🌑', 'apagar luces'),
  instr(C.look, 'mbot_say', '💬', 'decir', '%1', [V('TEXT')]),
  instr(C.sound, 'mbot_note', '🎵', 'tocar nota', '%1 %2', [
    DD('NOTE', [['Do', 'do'], ['Re', 're'], ['Mi', 'mi'], ['Fa', 'fa'], ['Sol', 'sol'], ['La', 'la'], ['Si', 'si'], ['Do agudo', 'do2']]),
    DD('LEN', [['corta', '250'], ['larga', '600']]),
  ]),
  instr(C.sound, 'mbot_tone', '🎵', 'sonar', '%1 Hz durante %2 segundos', [V('HZ', 'Number'), V('SECS', 'Number')]),

  instr(C.control, 'mbot_wait', '⏳', 'esperar', '%1 segundos', [V('SECS', 'Number')]),
  instr(C.control, 'mbot_repeat', '🔁', 'repetir', '%1 veces', [V('TIMES', 'Number')],
    { message1: '%1', args1: [BODY('DO')] }),
  instr(C.control, 'mbot_forever', '♾️', 'repetir para siempre', null, null,
    { message1: '%1', args1: [BODY('DO')], nextStatement: undefined }),
  instr(C.control, 'mbot_if', '🤔', 'si', '%1 entonces', [V('COND', 'Boolean')],
    { message1: '%1', args1: [BODY('DO')] }),
  instr(C.control, 'mbot_ifelse', '🤔', 'si', '%1 entonces', [V('COND', 'Boolean')],
    { message1: '%1', args1: [BODY('DO')], message2: '%1', args2: [{ type: 'field_action', text: 'si no' }],
      message3: '%1', args3: [BODY('ELSE')] }),
  instr(C.control, 'mbot_wait_until', '⏳', 'esperar hasta que', '%1', [V('COND', 'Boolean')]),

  // Sensores: van dentro de otros bloques, así que en una sola línea y sin pastilla.
  { type: 'mbot_obstacle', message0: '🧱 hay algo a menos de %1 cm', args0: [V('CM', 'Number')],
    output: 'Boolean', colour: C.sense, inputsInline: true },
  { type: 'mbot_button', message0: '🔘 botón del robot pulsado', output: 'Boolean', colour: C.sense },
  { type: 'mbot_line', message0: '🛤️ el sensor de línea ve %1',
    args0: [DD('STATE', [['⚫⚫ negro en los dos', '0'], ['⚫⚪ negro solo a la izquierda', '1'],
      ['⚪⚫ negro solo a la derecha', '2'], ['⚪⚪ todo blanco', '3']])],
    output: 'Boolean', colour: C.sense },
  { type: 'mbot_distance', message0: '📏 distancia (cm)', output: 'Number', colour: C.sense },
  { type: 'mbot_light', message0: '☀️ luz', output: 'Number', colour: C.sense },
]);

// ---------------------------------------------------------------------------
// Calcula el ancho del bloque de instrucción más ancho (probando todas las opciones
// de sus desplegables) y lo fija como ancho mínimo común. Se mide en el propio
// dispositivo para que cuadre con sus fuentes.
function computeCommonWidth() {
  const div = document.createElement('div');
  div.style.cssText = 'position:absolute;left:-5000px;top:0;width:1500px;height:800px;';
  document.body.appendChild(div);
  const ws = Blockly.inject(div, { renderer: 'robo', theme: ROBO_THEME });
  MIN_WIDTH = 0;
  let max = 0;
  const types = ['mbot_start'].concat(Object.keys(TOOLBOX_ITEMS).filter((t) => t.startsWith('mbot_')));
  for (const t of types) {
    const item = TOOLBOX_ITEMS[t] || {};
    const b = Blockly.serialization.blocks.append(Object.assign({ type: t }, item.inputs ? { inputs: item.inputs } : {}), ws);
    if (b.outputConnection) { b.dispose(); continue; }
    // Para cada desplegable, deja puesta la opción que hace el bloque más ancho.
    for (const input of b.inputList) {
      for (const f of input.fieldRow) {
        if (!(f instanceof Blockly.FieldDropdown)) continue;
        let best = f.getValue(), bestW = 0;
        for (const [, value] of f.getOptions(false)) {
          f.setValue(value); b.render();
          const w = b.getHeightWidth().width;
          if (w > bestW) { bestW = w; best = value; }
        }
        f.setValue(best);
      }
    }
    b.render();
    max = Math.max(max, b.getHeightWidth().width);
  }
  ws.dispose();
  div.remove();
  MIN_WIDTH = Math.ceil(max);
  return MIN_WIDTH;
}

// ---------------------------------------------------------------------------
// Generadores. Todo el código es asíncrono y llama a `api` (ver runner en app.js).
const G = javascript.javascriptGenerator;
const O = javascript.Order;
G.STATEMENT_PREFIX = 'await api.step(%1);\n';
G.addReservedWords('api');

const val = (b, name, def) => G.valueToCode(b, name, O.NONE) || def;
const body = (b, name) => G.statementToCode(b, name);
const loopVar = () => G.nameDB_.getDistinctName('vuelta', Blockly.Names.NameType.VARIABLE);

Object.assign(G.forBlock, {
  mbot_start: () => '',
  mbot_forward: (b) => `await api.move('fwd', ${val(b, 'SECS', '1')});\n`,
  mbot_backward: (b) => `await api.move('back', ${val(b, 'SECS', '1')});\n`,
  mbot_turn: (b) => `await api.turn('${b.getFieldValue('DIR')}', ${Number(b.getFieldValue('AMT'))});\n`,
  mbot_go: (b) => `await api.go('${b.getFieldValue('DIR')}');\n`,
  mbot_stop: () => 'await api.stop();\n',
  mbot_speed: (b) => `api.setSpeed(${SPEEDS[b.getFieldValue('SPEED')]});\n`,
  mbot_led: (b) => `await api.led(${b.getFieldValue('WHICH')}, ${JSON.stringify(COLORS[b.getFieldValue('COLOR')])});\n`,
  mbot_led_off: () => 'await api.led(0, [0, 0, 0]);\n',
  mbot_note: (b) => `await api.tone(${NOTES[b.getFieldValue('NOTE')]}, ${Number(b.getFieldValue('LEN'))});\n`,
  mbot_tone: (b) => `await api.tone(${val(b, 'HZ', '440')}, 1000 * (${val(b, 'SECS', '0.5')}));\n`,
  mbot_wait: (b) => `await api.wait(${val(b, 'SECS', '1')});\n`,
  mbot_repeat: (b) => {
    const v = loopVar();
    return `for (let ${v} = 0, ${v}_fin = Number(${val(b, 'TIMES', '0')}); ${v} < ${v}_fin; ${v}++) {\n${body(b, 'DO')}  await api.tick();\n}\n`;
  },
  mbot_forever: (b) => `while (true) {\n${body(b, 'DO')}  await api.tick();\n}\n`,
  mbot_if: (b) => `if (${val(b, 'COND', 'false')}) {\n${body(b, 'DO')}}\n`,
  mbot_ifelse: (b) => `if (${val(b, 'COND', 'false')}) {\n${body(b, 'DO')}} else {\n${body(b, 'ELSE')}}\n`,
  mbot_wait_until: (b) => `while (!(${val(b, 'COND', 'false')})) {\n  await api.tick();\n}\n`,
  mbot_obstacle: (b) => [`(await api.distance() < ${val(b, 'CM', '20')})`, O.ATOMIC],
  mbot_button: () => ['(await api.button())', O.ATOMIC],
  mbot_line: (b) => [`(await api.line() === ${Number(b.getFieldValue('STATE'))})`, O.ATOMIC],
  mbot_distance: () => ['(await api.distance())', O.ATOMIC],
  mbot_light: () => ['(await api.light())', O.ATOMIC],
  mbot_say: (b) => `await api.say(${val(b, 'TEXT', "''")});\n`,
});

// ---------------------------------------------------------------------------
// Cómo aparece cada bloque en la caja de herramientas y a qué categoría pertenece.
const TOOLBOX_ITEMS = {
  mbot_forward: { cat: 'move', inputs: { SECS: num(1) } },
  mbot_backward: { cat: 'move', inputs: { SECS: num(1) } },
  mbot_turn: { cat: 'move' },
  mbot_go: { cat: 'move' },
  mbot_stop: { cat: 'move' },
  mbot_speed: { cat: 'move' },
  mbot_led: { cat: 'look' },
  mbot_led_off: { cat: 'look' },
  mbot_say: { cat: 'look', inputs: { TEXT: { shadow: { type: 'text', fields: { TEXT: '¡Hola!' } } } } },
  mbot_note: { cat: 'sound' },
  mbot_tone: { cat: 'sound', inputs: { HZ: num(440), SECS: num(0.3) } },
  mbot_wait: { cat: 'control', inputs: { SECS: num(1) } },
  mbot_repeat: { cat: 'control', inputs: { TIMES: num(4) } },
  mbot_forever: { cat: 'control' },
  mbot_if: { cat: 'control' },
  mbot_ifelse: { cat: 'control' },
  mbot_wait_until: { cat: 'control' },
  mbot_obstacle: { cat: 'sense', inputs: { CM: num(20) } },
  mbot_button: { cat: 'sense' },
  mbot_line: { cat: 'sense' },
  mbot_distance: { cat: 'sense' },
  mbot_light: { cat: 'sense' },
  math_number: { cat: 'math' },
  math_arithmetic: { cat: 'math', inputs: { A: num(1), B: num(1) } },
  math_random_int: { cat: 'math', inputs: { FROM: num(1), TO: num(10) } },
  logic_compare: { cat: 'math' },
  logic_operation: { cat: 'math' },
  logic_negate: { cat: 'math' },
  text: { cat: 'math' },
  text_join: { cat: 'math' },
};
// Pestañas de la paleta: una por tipo de bloque (color), identificadas solo con un icono.
const CATEGORIES = [
  { id: 'move', icon: '🚗', colour: C.move },
  { id: 'look', icon: '💡', colour: C.look },
  { id: 'sound', icon: '🎵', colour: C.sound },
  { id: 'control', icon: '🔁', colour: C.control },
  { id: 'sense', icon: '👀', colour: C.sense },
  { id: 'math', icon: '🔢', colour: C.math },
  { id: 'var', icon: '📦', colour: '#FF8C1A' },
];

// Contenido de la paleta para una pestaña. `topGap` deja hueco arriba para la barra de pestañas.
function flyoutFor(types, catId, ws, topGap) {
  const item = (t) => Object.assign({ kind: 'block', type: t }, TOOLBOX_ITEMS[t] && TOOLBOX_ITEMS[t].inputs ? { inputs: TOOLBOX_ITEMS[t].inputs } : {});
  let contents = catId === 'var'
    ? Blockly.Variables.flyoutCategory(ws, false)
    : types.filter((t) => catOf(t) === catId).map(item);
  if (topGap) contents = [{ kind: 'sep', gap: topGap }].concat(contents);
  return { kind: 'flyoutToolbox', contents };
}

const ROBO_THEME = Blockly.Theme.defineTheme('robo', {
  base: Blockly.Themes.Classic,
  blockStyles: {
    start_blocks: { colourPrimary: C.start, colourSecondary: '#E6AC00', colourTertiary: '#CC9900', hat: 'cap' },
    math_blocks: { colourPrimary: C.math, colourSecondary: '#46B946', colourTertiary: '#389438' },
    logic_blocks: { colourPrimary: C.math, colourSecondary: '#46B946', colourTertiary: '#389438' },
    text_blocks: { colourPrimary: C.math, colourSecondary: '#46B946', colourTertiary: '#389438' },
    variable_blocks: { colourPrimary: '#FF8C1A', colourSecondary: '#FF8000', colourTertiary: '#DB6E00' },
  },
  componentStyles: {
    workspaceBackgroundColour: '#f4f7ff', toolboxBackgroundColour: '#e4ebff',
    flyoutBackgroundColour: '#e4ebff', flyoutOpacity: 1, scrollbarColour: '#b8c4e6',
  },
  fontStyle: { family: '"Nunito", "Segoe UI", system-ui, sans-serif', weight: 'bold', size: 13 },
});

const catOf = (t) => (TOOLBOX_ITEMS[t] || { cat: 'math' }).cat;
window.RoboBlocks = { FixedFlyout, flyoutFor, CATEGORIES, ROBO_THEME, SPEEDS, catOf, computeCommonWidth };
