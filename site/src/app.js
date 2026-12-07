import { emptyState, checkpoints, topics, ranks, start, answer, advance, abandon, redeem, runClock, pauseClock, questionMs } from './core.js';
import { hostLine, makeSound } from './show.js';

const $ = selector => document.querySelector(selector);
const screen = $('#screen');
const dialog = $('#dialog');
const storageKey = 'archivo40-v1';
const soundKey = 'archivo40-sonido-v1';
const sound = makeSound();
let bank = [];
let state;
let choice = null;
let view = 'home';
let selectedTopic = 'mixto';
let soundEnabled = false;
let displayedSecond;

function persist(next) {
  localStorage.setItem(storageKey, JSON.stringify(next));
  state = next;
}

function refresh() {
  const stored = localStorage.getItem(storageKey);
  state = stored ? JSON.parse(stored) : emptyState();
}

function edit(transform) {
  try {
    refresh();
    persist(transform(state));
    return true;
  } catch (error) {
    const message = error instanceof DOMException ? 'No se pudo guardar. Comprueba el almacenamiento del navegador.' : error.message;
    const status = dialog.open ? $('#dialog-error') : $('#screen-error');
    if (status) status.textContent = message;
    return false;
  }
}

function ladder(correct = 0, index = -1) {
  return `<section class="ladder paper" aria-label="Escalera de 40 preguntas">
    <div class="panel-heading"><h2>La escalera</h2><span>${correct} / 40</span></div>
    <div class="steps">${Array.from({ length: 40 }, (_, i) => {
      const n = i + 1;
      const prize = checkpoints.get(n);
      const css = [n <= correct ? 'cleared' : '', i === index ? 'current' : '', prize ? 'checkpoint' : ''].join(' ');
      return `<span class="${css}" ${i === index ? 'aria-current="step"' : ''} title="${prize ? 'Control ' + n + ' · ' + prize + ' min' : 'Pregunta ' + n}">${prize ? '◆ ' : ''}${n}</span>`;
    }).join('')}</div>
    <div class="rewards">${[...checkpoints].map(([n, prize]) => `<div class="${correct >= n ? 'secured' : ''}"><small>CONTROL ${n}</small><strong>${prize} MIN</strong></div>`).join('')}</div>
  </section>`;
}

function home() {
  const active = state.attempt && state.attempt.phase !== 'finished';
  return `<section class="cover">
    <div class="cover-copy"><div class="kicker">QUIZ DE HISTORIA</div><h1>ARCHIVO<br><em>40.</em></h1>
    <p>Una escalera de historia.<br>Tres controles. Tiempo para tu consola.</p></div>
    <div class="portrait" role="img" aria-label="Ren, presentador del archivo"><span>REN <i>✦</i></span></div>
  </section>
  <div class="home-grid">
    <section class="paper mission"><div class="panel-heading"><h2>Tu próxima partida</h2><span>RÉCORD ${state.best}/40</span></div>
      <label for="topic">Tema</label><select id="topic">
        <option value="mixto">Imperialismo + Primera Guerra Mundial</option>
        ${Object.entries(topics).map(([id, name]) => `<option value="${id}">${name}</option>`).join('')}
      </select>
      <div class="rules"><p>Las primeras 20 preguntas de cada nueva partida se basan en los apuntes.</p>
        <p>Tienes 30 segundos por pregunta. Un fallo o quedarte sin tiempo cierra la partida y conserva los minutos asegurados.</p>
        <p>${active ? 'Tu partida en curso se puede continuar gratis.' : state.balance === 0 ? 'Con el saldo a cero, el intento es gratis.' : state.balance < 10 ? 'Con 1–9 min, puedes canjear el saldo que queda para volver a jugar gratis.' : 'Un nuevo intento descuenta 10 min del saldo.'}</p></div>
      <button id="start" class="primary" ${!active && state.balance > 0 && state.balance < 10 ? 'disabled' : ''}>${active ? 'Continuar partida' : state.balance === 0 ? 'Empezar gratis' : 'Empezar · −10 min'}</button>
      <p class="error" id="screen-error" role="alert"></p>
    </section>
    ${ladder()}
  </div>`;
}

function host(attempt) {
  return `<div class="host">
    <img src="./assets/ren.jpg" alt="" width="50" height="50">
    <div><strong>Ren</strong><p id="host-line">${hostLine(attempt)}</p></div>
  </div>`;
}

function secondsLeft(attempt, date = Date.now()) {
  return Math.max(0, Math.ceil((attempt.deadline == null ? attempt.remainingMs ?? questionMs : attempt.deadline - date) / 1000));
}

function countdown(attempt) {
  const seconds = secondsLeft(attempt);
  return `<div id="countdown" class="countdown${seconds <= 10 ? ' urgent' : ''}">
    <span class="on-air"><span aria-hidden="true">●</span> En directo</span>
    <span id="seconds" role="timer" aria-label="Segundos restantes">${seconds} s</span>
    <progress id="timebar" aria-label="Tiempo restante" max="30" value="${seconds}"></progress>
  </div>`;
}

function question(attempt) {
  const entry = attempt.deck[attempt.index];
  const q = bank.find(q => q.id === entry.id);
  const feedback = attempt.phase === 'feedback';
  const correct = attempt.selected === 0;
  const prize = correct && checkpoints.get(attempt.correct);
  const body = `<section class="paper question">
    <div class="panel-heading"><span>PREGUNTA ${String(attempt.index + 1).padStart(2, '0')} / 40</span><span class="rank rank-${q.level}">${ranks[q.level - 1]}</span></div>
    ${feedback ? '' : countdown(attempt)}
    <div class="topic">${topics[q.topic]}${q.notesPages ? ' · Apuntes' : ''}</div><h1 id="question-title" tabindex="-1">${q.prompt}</h1>
    ${host(attempt)}
    <div class="options" role="group" aria-labelledby="question-title">
    ${entry.order.map((option, i) => {
      const pressed = (feedback ? attempt.selected : choice) === option;
      const decoration = feedback && option === 0 ? 'right' : feedback && pressed ? 'wrong' : '';
      return `<button class="option ${decoration}" data-option="${option}" aria-pressed="${pressed}" ${feedback ? 'disabled' : ''}><b>${'ABCD'[i]}</b><span>${q.options[option]}</span>${decoration ? `<strong aria-label="${decoration === 'right' ? 'Correcta' : 'Incorrecta'}">${decoration === 'right' ? '✓' : '×'}</strong>` : ''}</button>`;
    }).join('')}</div>
    ${feedback ? `<div id="answer-feedback" tabindex="-1" class="feedback ${correct ? 'positive' : 'negative'}"><strong>${prize ? '◆ Control asegurado · ' + prize + ' min en esta partida' : correct ? 'Correcto' : attempt.end === 'timeout' ? '¡Se acabó el tiempo!' : 'Fin de la escalada'}</strong><p>${q.explanation}</p>${q.notesPages ? `<p><small>Apuntes · pág. ${q.notesPages}</small></p>` : ''}</div>
      <button id="next" class="primary">${attempt.end ? 'Ver resultado' : 'Siguiente pregunta'}</button>` :
      '<button id="confirm-answer" class="primary" disabled>Confirmar respuesta</button>'}
    <button id="pause" class="flat">Guardar y salir</button><p class="error" id="screen-error" role="alert"></p>
  </section>`;
  return `<div class="session-grid">${body}${ladder(attempt.correct, attempt.index)}</div>`;
}

function results(attempt) {
  return `<div class="session-grid"><section class="paper result"><div class="kicker">${attempt.end === 'win' ? '◆ EXPEDIENTE COMPLETADO' : 'FIN DE PARTIDA'}</div>
    <h1 tabindex="-1">${attempt.end === 'win' ? '¡Cima alcanzada!' : 'Fin de la partida.'}</h1>
    ${attempt.end !== 'quit' ? host(attempt) : ''}
    <p><strong>${attempt.correct}/40</strong> aciertos · <strong>${attempt.earned} min</strong> ganados y guardados.</p>
    <button id="return" class="primary">Volver a la portada</button>
  </section>${ladder(attempt.correct)}</div>`;
}

function render(focus = false) {
  $('#balance').textContent = state.balance;
  const attempt = state.attempt;
  const timing = view === 'play' && attempt?.phase === 'question';
  $('#wallet').disabled = timing;
  $('#wallet').title = timing ? 'Guarda y sal para canjear durante una pregunta.' : '';
  screen.innerHTML = view === 'home' || !attempt ? home() : attempt.phase === 'finished' ? results(attempt) : question(attempt);
  displayedSecond = timing ? secondsLeft(attempt) || undefined : undefined;
  if (timing && displayedSecond <= 10) $('#host-line').textContent = hostLine(attempt, true);
  if ($('#topic')) $('#topic').value = selectedTopic;
  if (focus) ($('#answer-feedback') || $('#question-title') || screen.querySelector('h1'))?.focus({ preventScroll: true });
}

function playReaction() {
  if (!soundEnabled || state.attempt?.phase !== 'feedback') return;
  const { selected, correct } = state.attempt;
  sound.reaction(selected === 0 ? checkpoints.has(correct) ? 'prize' : 'correct' : 'end');
}

function tick() {
  const clock = $('#countdown');
  const attempt = state?.attempt;
  if (!clock || attempt?.deadline == null) return;
  const seconds = secondsLeft(attempt);
  if (seconds === displayedSecond) return;
  displayedSecond = seconds;
  $('#seconds').textContent = `${seconds} s`;
  $('#timebar').value = seconds;
  if (seconds === 0) {
    if (edit(s => s.attempt?.deadline === attempt.deadline && s.attempt.index === attempt.index ? answer(s, null) : s)) {
      choice = null;
      playReaction();
      render(true);
    }
    return;
  }
  if (seconds <= 10) {
    clock.classList.add('urgent');
    $('#host-line').textContent = hostLine(attempt, true);
    if (soundEnabled && !document.hidden) sound.pulse(seconds);
  }
}

function openDialog(content) {
  dialog.innerHTML = content;
  if (!dialog.open) dialog.showModal();
}

function wallet() {
  const canAbandon = state.attempt && state.attempt.phase !== 'finished';
  openDialog(`<div class="panel-heading"><h2 id="dialog-title">Tiempo de consola</h2><button class="flat" data-close aria-label="Cerrar">✕</button></div>
    <p class="wallet-total">${state.balance} <small>min disponibles</small></p>
    <form id="redeem-form"><label for="minutes">¿Cuántos minutos quieres canjear?</label>
      <div class="input-row"><input id="minutes" type="number" inputmode="numeric" min="1" max="${state.balance}" step="1" required ${state.balance ? '' : 'disabled'}>
      <button class="primary" ${state.balance ? '' : 'disabled'}>Canjear</button></div>
    </form>
    <p class="error" id="dialog-error" role="alert"></p>
    <details><summary>Movimientos del saldo</summary><ul class="ledger">${state.ledger.map(item => `<li><span>${item.label}</span><b>${item.delta > 0 ? '+' : '−'}${Math.abs(item.delta)} min</b></li>`).join('') || '<li>Sin movimientos.</li>'}</ul></details>
    ${canAbandon && view === 'home' ? '<button id="quit" class="flat">Abandonar partida guardada</button>' : ''}`);
}

screen.addEventListener('change', event => { if (event.target.id === 'topic') selectedTopic = event.target.value; });
screen.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.option !== undefined) {
    choice = Number(button.dataset.option);
    screen.querySelectorAll('.option').forEach(item => item.setAttribute('aria-pressed', Number(item.dataset.option) === choice));
    $('#confirm-answer').disabled = false;
    return;
  }
  switch (button.id) {
    case 'start':
      if (soundEnabled) void sound.unlock();
      if (!edit(s => runClock(!s.attempt || s.attempt.phase === 'finished' ? start(s, bank, selectedTopic) : s))) return;
      choice = null; view = 'play'; render(true); break;
    case 'confirm-answer':
      if (choice !== null && edit(s => answer(s, choice))) { choice = null; playReaction(); render(true); }
      break;
    case 'next':
      if (edit(s => runClock(advance(s)))) { choice = null; render(true); window.scrollTo(0, 0); }
      break;
    case 'pause':
      if (!edit(s => pauseClock(s))) return;
    case 'return':
      view = 'home'; render(); window.scrollTo(0, 0); break;
  }
});

function showSoundStatus() {
  $('#sound').setAttribute('aria-pressed', String(soundEnabled));
  $('#sound').title = soundEnabled ? 'Silenciar efectos de sonido' : 'Activar efectos de sonido';
}

$('#sound').addEventListener('click', async () => {
  soundEnabled = !soundEnabled && await sound.unlock();
  showSoundStatus();
  try { localStorage.setItem(soundKey, String(soundEnabled)); } catch {}
  if (soundEnabled) sound.pulse(10);
});
$('#wallet').addEventListener('click', wallet);
dialog.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (button?.hasAttribute('data-close')) dialog.close();
  if (button?.id === 'quit') openDialog('<h2 id="dialog-title">¿Abandonar la partida?</h2><p>Los minutos asegurados se quedan en tu saldo. Se cierra la partida en curso.</p><p id="dialog-error" class="error" role="alert"></p><div class="input-row"><button data-close>Volver</button><button id="quit-confirm" class="primary">Sí, abandonar</button></div>');
  if (button?.id === 'quit-confirm' && edit(abandon)) { dialog.close(); render(); }
});
dialog.addEventListener('submit', event => {
  event.preventDefault();
  const amount = $('#minutes').valueAsNumber;
  if (edit(s => redeem(s, amount))) {
    render(); wallet(); $('#dialog-error').textContent = `Canje confirmado. ${amount} min para jugar a la consola.`;
  }
});
window.addEventListener('storage', event => {
  if (event.key !== storageKey) return;
  refresh(); choice = null; render();
  if (dialog.open) wallet();
});

try {
  const response = await fetch('./bank/questions.json');
  if (!response.ok) throw Error('Banco no disponible');
  bank = await response.json();
  refresh();
  soundEnabled = localStorage.getItem(soundKey) === 'true';
  showSoundStatus();
  render();
  window.setInterval(tick, 160);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
} catch {
  screen.innerHTML = '<section class="paper"><h1>No se pudo abrir el archivo.</h1><p>Recarga con conexión y comprueba que el navegador permite guardar el progreso.</p></section>';
}

