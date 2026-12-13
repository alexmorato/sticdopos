const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'leer_ask.html'), 'utf8');
const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)];
const source = scripts.at(-1)[1];

function createGame(repeatQuestions) {
  const elements = new Map();
  const timers = new Map();
  const tones = [];
  let nextTimer = 1;
  const preferences = repeatQuestions === undefined ? {} : { repeatQuestions };
  const document = {
    hidden: false,
    addEventListener() {},
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, {
        textContent: '', hidden: false, disabled: false, style: {},
        classList: { add() {}, remove() {}, toggle() {} },
        addEventListener() {}
      });
      return elements.get(id);
    }
  };
  const audio = {
    state: 'running', currentTime: 0, destination: {},
    createOscillator() {
      return {
        frequency: { value: 0 }, connect() {}, disconnect() {},
        start(time) { tones.push({ frequency: this.frequency.value, start: time }); },
        stop(time) { tones[tones.length - 1].end = time; }
      };
    },
    createGain() {
      return {
        gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {}, disconnect() {}
      };
    }
  };
  const context = {
    document, navigator: {}, console, URLSearchParams, Date, Math,
    location: { search: '', pathname: '/leer_ask.html' },
    localStorage: { getItem: () => JSON.stringify(preferences) },
    window: { addEventListener() {} },
    setTimeout(callback, delay) {
      const id = nextTimer++;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
    clearInterval() {}
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  context.testAudio = audio;
  vm.runInContext(`
    gameData = { settings: {} };
    questions = [{ que: 'Primera pregunta', ans: 'Resposta' }];
    phase = 'between';
    tickAudioContext = testAudio;
  `, context);

  return {
    elements, tones, timers,
    finish: () => vm.runInContext('finishSession()', context),
    reset: () => vm.runInContext('resetSession()', context),
    runRestart() {
      for (const [id, timer] of [...timers]) {
        timers.delete(id);
        timer.callback();
      }
    }
  };
}

test('en acabar sona un avís i es torna a la primera pregunta per defecte', () => {
  const game = createGame();
  game.finish();
  assert.equal(game.tones.length, 6);
  assert.ok(game.tones[2].end - game.tones[2].start > game.tones[1].end - game.tones[1].start);
  assert.ok(game.tones[5].end - game.tones[5].start > game.tones[2].end - game.tones[2].start);
  assert.ok([...game.timers.values()][0].delay >= game.tones[5].end * 1000);
  assert.equal(game.elements.get('questionText').textContent, 'Sessió completada');
  game.runRestart();
  assert.equal(game.elements.get('questionText').textContent, 'Primera pregunta');
  assert.equal(game.elements.get('timerHint').textContent, 'Escoltant la pregunta');
});

test('si es desactiva la repetició, sona l’avís però la sessió no reinicia', () => {
  const game = createGame(false);
  game.finish();
  game.runRestart();
  assert.equal(game.tones.length, 6);
  assert.equal(game.elements.get('questionText').textContent, 'Sessió completada');
});

test('reiniciar manualment cancel·la el reinici automàtic pendent', () => {
  const game = createGame();
  game.finish();
  game.reset();
  game.runRestart();
  assert.equal(game.elements.get('questionText').textContent, 'Prem començar per iniciar el joc');
});
