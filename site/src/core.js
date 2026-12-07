export const checkpoints = new Map([[15, 10], [30, 30], [40, 60]]);
export const topics = { imperialismo: 'Imperialismo', guerra: 'Primera Guerra Mundial' };
export const ranks = ['4.º ESO · Medio-alto', '4.º ESO · Sobresaliente', 'Desafío universitario'];
const counts = [15, 15, 10];
const notesCounts = [15, 5, 0];
export const questionMs = 30_000;
export const emptyState = () => ({ balance: 0, attempt: null, recent: [], ledger: [], best: 0 });

export function shuffle(items, random = Math.random) {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

export function makeDeck(bank, topic, recent = [], random = Math.random) {
  const activeTopics = topic === 'mixto' ? Object.keys(topics) : [topic];
  const recentIds = new Set(recent);
  const orderPool = pool => [
    ...shuffle(pool.filter(q => !recentIds.has(q.id)), random),
    ...shuffle(pool.filter(q => recentIds.has(q.id)), random)
  ];
  return counts.flatMap((count, level) => {
    const queues = activeTopics.map(key => {
      const pool = bank.filter(q => q.topic === key && q.level === level + 1);
      return {
        notes: orderPool(pool.filter(q => q.notesPages)),
        general: orderPool(pool.filter(q => !q.notesPages))
      };
    });
    const offset = Math.floor(random() * queues.length);
    return Array.from({ length: count }, (_, i) => {
      const { notes, general } = queues[(i + offset) % queues.length];
      const question = i < notesCounts[level] ? notes.shift() : general.shift() ?? notes.shift();
      if (!question) throw Error('El banco de preguntas no cubre este tramo.');
      return { id: question.id, order: shuffle([0, 1, 2, 3], random) };
    });
  });
}

function transacted(state, delta, label, date) {
  return { ...state, balance: state.balance + delta,
    ledger: [{ delta, label, date }, ...state.ledger].slice(0, 50) };
}

export function start(state, bank, topic, date = Date.now(), random = Math.random) {
  if (state.attempt && state.attempt.phase !== 'finished') throw Error('Ya hay una partida en marcha.');
  if (state.balance > 0 && state.balance < 10) throw Error('Necesitas 10 min o un saldo de 0 para empezar.');
  const deck = makeDeck(bank, topic, state.recent, random);
  const next = state.balance ? transacted(state, -10, 'Nuevo intento', date) : state;
  return { ...next, recent: deck.map(q => q.id), attempt: {
    topic, deck, index: 0, correct: 0, earned: 0, phase: 'question', selected: null, end: null
  } };
}

export function answer(state, selected, date = Date.now()) {
  const current = state.attempt;
  if (current?.phase !== 'question') return state;
  const timedOut = current.deadline != null && date >= current.deadline;
  if (timedOut) return { ...state, attempt: { ...current, selected: null, phase: 'feedback', end: 'timeout', deadline: null, remainingMs: null } };
  if (!Number.isInteger(selected) || selected < 0 || selected > 3) return state;
  const correct = current.correct + Number(selected === 0);
  const earned = checkpoints.get(correct) ?? current.earned;
  const delta = earned - current.earned;
  const next = delta ? transacted(state, delta, 'Control ' + correct, date) : state;
  return { ...next, best: Math.max(next.best, correct),
    attempt: { ...current, selected, correct, earned, phase: 'feedback', deadline: null, remainingMs: null,
      end: selected !== 0 ? 'wrong' : correct === 40 ? 'win' : null } };
}

export function runClock(state, date = Date.now()) {
  const attempt = state.attempt;
  if (attempt?.phase !== 'question') return state;
  if (attempt.deadline != null) return answer(state, null, date);
  return { ...state, attempt: { ...attempt, deadline: date + (attempt.remainingMs ?? questionMs), remainingMs: null } };
}

export function pauseClock(state, date = Date.now()) {
  const attempt = state.attempt;
  if (attempt?.phase !== 'question' || attempt.deadline == null) return state;
  if (date >= attempt.deadline) return answer(state, null, date);
  return { ...state, attempt: { ...attempt, deadline: null, remainingMs: attempt.deadline - date } };
}

export function advance(state) {
  const attempt = state.attempt;
  if (attempt?.phase !== 'feedback') return state;
  return { ...state, attempt: attempt.end
    ? { ...attempt, phase: 'finished' }
    : { ...attempt, index: attempt.index + 1, selected: null, phase: 'question' } };
}

export function abandon(state) {
  return { ...state, attempt: { ...state.attempt, phase: 'finished', end: 'quit' } };
}

export function redeem(state, amount, date = Date.now()) {
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > state.balance) {
    throw Error('Introduce un número entero de minutos entre 1 y tu saldo.');
  }
  return transacted(state, -amount, 'Tiempo de consola canjeado', date);
}
