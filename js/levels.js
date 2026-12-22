// Fases del juego. Cada una añade bloques nuevos a los de la anterior.
'use strict';

const LEVELS = [
  {
    emoji: '🚗', title: '¡A moverse!', scene: 'libre',
    intro: 'Tu robot está esperando órdenes. Arrastra bloques debajo de «▶️ Al pulsar ¡Vamos!» y pulsa el botón verde.',
    add: ['mbot_forward', 'mbot_backward', 'mbot_turn'],
    challenges: [
      { text: 'Haz que el robot avance 2 segundos.', hint: 'Cambia el número del bloque «avanzar» tocándolo.' },
      { text: 'Ida y vuelta: avanza un poco y luego vuelve marcha atrás al mismo sitio.', hint: 'Si avanzas 2 segundos, ¿cuánto tienes que retroceder?' },
      { text: '¡Dibuja un cuadrado! Avanza, gira ¼ de vuelta… y otra vez, y otra…', hint: 'Un cuadrado tiene 4 lados y 4 esquinas.' },
    ],
  },
  {
    emoji: '💡', title: 'Luces y música', scene: 'libre',
    intro: 'El robot tiene dos luces de colores y un altavoz. ¡Y ahora puede esperar!',
    add: ['mbot_led', 'mbot_led_off', 'mbot_note', 'mbot_wait'],
    challenges: [
      { text: 'Semáforo: luz roja, espera, luz amarilla, espera, luz verde… ¡y arranca!', hint: 'Usa «esperar» entre cada luz para que dé tiempo a verlas.' },
      { text: 'Toca una canción: Do, Re, Mi, Fa, Sol…', hint: 'Mezcla notas cortas y largas.' },
      { text: 'Robot discoteca: un color a cada lado, ¡y que vayan cambiando!', hint: 'El bloque de luz deja elegir «la izquierda» o «la derecha».' },
    ],
  },
  {
    emoji: '🔁', title: 'Repetir', scene: 'libre',
    intro: '¿Cansado de poner los mismos bloques muchas veces? El bloque «repetir» lo hace por ti.',
    add: ['mbot_repeat'],
    challenges: [
      { text: 'El cuadrado otra vez… ¡pero con solo 2 bloques dentro de «repetir»!', hint: 'Repite 4 veces: avanzar y girar.' },
      { text: 'Sirena de policía: rojo, azul, rojo, azul… 5 veces.', hint: 'No olvides «esperar» para que se vea el cambio.' },
      { text: 'Baile: izquierda, derecha, izquierda, derecha… con música.', hint: '¿Y si pones un «repetir» dentro de otro?' },
    ],
  },
  {
    emoji: '⚡', title: 'Velocidad y para siempre', scene: 'libre',
    intro: 'Ahora el robot puede ir sin parar hasta que le digas «parar», más rápido o más despacio. Y hay un bloque que repite para siempre.',
    add: ['mbot_go', 'mbot_stop', 'mbot_speed', 'mbot_forever'],
    challenges: [
      { text: 'La tortuga y la liebre: 2 segundos lento y 2 segundos rápido.', hint: '«velocidad», «ir adelante», «esperar»… y al final «parar».' },
      { text: 'Faro: luces que parpadean para siempre. (Pulsa ⏹ para pararlo.)', hint: 'Luz, esperar, apagar, esperar… dentro de «para siempre».' },
      { text: 'Peonza: el robot da vueltas para siempre cambiando de color.', hint: '«ir girando» no se para solo.' },
    ],
  },
  {
    emoji: '🧱', title: 'Los ojos del robot', scene: 'obstaculos',
    intro: 'Los «ojos» del robot son un sensor de distancia: saben si hay algo delante. ¡Y el robot puede decidir qué hacer con «si… entonces»!',
    add: ['mbot_wait_until', 'mbot_if', 'mbot_ifelse', 'mbot_obstacle', 'mbot_button'],
    challenges: [
      { text: 'Frena a tiempo: avanza hasta que haya algo a menos de 15 cm y para.', hint: '«ir adelante», «esperar hasta que 🧱…», «parar».' },
      { text: 'Preparados, listos…: el robot espera a que pulses su botón y sale disparado.', hint: 'En el simulador el botón está debajo del dibujo.' },
      { text: 'Robot esquivador: para siempre, si hay algo cerca gira; si no, avanza.', hint: '«si… entonces… si no» dentro de «para siempre».' },
    ],
  },
  {
    emoji: '🛤️', title: 'Sigue la línea', scene: 'linea',
    intro: 'Debajo del robot hay dos sensores que ven si el suelo es negro o blanco. ¡Con ellos puede seguir un camino!',
    add: ['mbot_line'],
    challenges: [
      { text: '¿Qué ve?: luz verde si está sobre la línea negra y roja si no.', hint: 'Para siempre: si ve ⚫⚫ luz verde, si no luz roja.' },
      { text: 'Sigue la línea sin salirte.', hint: 'Si ve negro solo a la izquierda, gira un poquito a la izquierda. ¿Y a la derecha?' },
    ],
  },
  {
    emoji: '🔢', title: 'Números y variables', scene: 'obstaculos', variables: true,
    intro: 'El robot sabe medir cuántos centímetros hay hasta un obstáculo. Las variables son cajas donde guardar números.',
    add: ['mbot_distance', 'mbot_light', 'mbot_say', 'mbot_tone', 'math_number', 'math_arithmetic', 'math_random_int', 'logic_compare', 'text_join'],
    challenges: [
      { text: 'Dime la distancia: el robot dice cuántos cm tiene delante, para siempre.', hint: '«decir» con «📏 distancia» dentro.' },
      { text: 'Cuenta vueltas: usa una variable para contar cuántas veces gira el robot.', hint: 'Crea una variable en 📦 y súmale 1 en cada vuelta.' },
      { text: 'Alarma: cuanto más cerca esté algo, más aguda suena la nota.', hint: 'sonar (2000 − distancia × 10) Hz.' },
    ],
  },
  {
    emoji: '🛠️', title: 'Taller libre', scene: 'obstaculos', variables: true,
    intro: '¡Lo has conseguido todo! Aquí tienes todos los bloques. Inventa lo que quieras.',
    add: ['math_random_int', 'logic_operation', 'logic_negate', 'text'],
    challenges: [],
  },
];

// Bloques acumulados por fase.
(function () {
  let acc = [];
  LEVELS.forEach((l) => { acc = acc.concat(l.add.filter((t) => !acc.includes(t))); l.blocks = acc.slice(); });
})();

window.LEVELS = LEVELS;
