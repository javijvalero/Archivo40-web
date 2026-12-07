const lines = {
  opening: ['¡Luces, cámara, pregunta! Público imaginario, un aplauso.', '¡Al aire! El presupuesto solo daba para un foco y mucho suspense.'],
  question: [
    'Producción me pide tensión. Yo he pedido un bocadillo.',
    'El público contiene la respiración. El de cartón, como siempre.',
    'Cuatro opciones. Y ninguna acepta sobornos en forma de galletas.',
    'La cámara hace un zoom dramático. Yo intento no parpadear.',
    'Redoble imaginario. El batería está en el descanso.',
    'Dale una vuelta. La silla del plató ya ha dado tres.',
    'Dicen que el silencio da audiencia. Probemos.',
    'Nos miran millones. Concretamente, dos focos y una planta.'
  ],
  pressure: ['Últimos 10 segundos. Hasta la planta se ha puesto nerviosa.', 'Últimos 10 segundos. Regidor, haz tu cara de suspense.', 'Últimos 10 segundos. El reloj se ha tomado esto muy en serio.'],
  correct: ['¡Bien! Que alguien avise al público de cartón para que aplauda.', '¡Correcto! Subimos un escalón. Esta vez no me tropiezo.', '¡Tenemos acierto! Producción, pon el confeti imaginario.'],
  wrong: ['Corte a publicidad imaginaria. Vamos a ver la solución.', 'El plató se queda en silencio. Veamos qué respuesta escondía la tarjeta.'],
  timeout: ['El reloj se llevó el protagonismo. Veamos la solución con calma.', 'Se acabó el tiempo. Ahora sí, hasta el reloj puede sentarse.'],
  closing: ['Nos vamos a publicidad. Te guardo el sitio para el próximo programa.', 'Hasta el próximo programa. El foco y la planta seguirán aquí.'],
  win: ['¡Cuarenta! Ahora sí, me he ganado un bocadillo.', '¡Aplausos de pie! Hasta la planta del plató.']
};

export function hostLine(attempt, urgent = false) {
  const seed = attempt.deck[0]?.order[0] ?? 0;
  if (attempt.phase === 'finished') {
    const closing = attempt.end === 'win' ? lines.win : lines.closing;
    return closing[seed % closing.length];
  }
  const prize = attempt.selected === 0 && checkpoints.get(attempt.correct);
  if (prize) return `¡Control asegurado! ${prize} minutos en esta partida. ¡Que entren los aplausos!`;
  const group = attempt.end === 'timeout' ? 'timeout' : attempt.end === 'wrong' ? 'wrong'
    : attempt.phase === 'feedback' ? 'correct' : urgent ? 'pressure' : attempt.index === 0 ? 'opening' : 'question';
  return lines[group][(attempt.index + seed) % lines[group].length];
}

export function makeSound() {
  let context;
  function tone(frequency, delay, duration, volume, type = 'sine') {
    if (context?.state !== 'running') return;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const time = context.currentTime + delay;
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(time);
    oscillator.stop(time + duration);
  }
  return {
    async unlock() {
      try {
        const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
        if (!Audio) return false;
        context ??= new Audio();
        await context.resume();
        return context.state === 'running';
      } catch {
        return false;
      }
    },
    pulse(seconds) {
      tone(seconds <= 3 ? 146 : 110, 0, 0.16, 0.095, 'triangle');
      if (seconds <= 5) tone(90, 0.18, 0.14, 0.065, 'triangle');
    },
    reaction(kind) {
      const notes = kind === 'prize' ? [440, 554, 660, 880] : kind === 'correct' ? [523, 659] : [230, 155];
      notes.forEach((frequency, index) => tone(frequency, index * 0.11, 0.22, 0.065, 'triangle'));
    }
  };
}
import { checkpoints } from './core.js';

