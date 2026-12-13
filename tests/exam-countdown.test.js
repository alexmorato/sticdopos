const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'exam-countdown.js'), 'utf8');

function createPage(start = '2027-02-25T09:00:00+01:00') {
  let now = Date.parse(start);
  let nextTimerId = 1;
  let reducedMotion = false;
  const intervals = new Map();
  const timeouts = new Map();
  const storage = new Map();
  const elements = {};
  for (const id of [
    'examCountdown', 'examCountdownDialog', 'examCountdownDays',
    'examCountdownTime', 'examCountdownMessage', 'examCountdownClose'
  ]) {
    elements[id] = {
      textContent: '',
      listeners: {},
      classList: {
        values: new Set(),
        add(value) { this.values.add(value); },
        remove(value) { this.values.delete(value); },
        contains(value) { return this.values.has(value); }
      },
      addEventListener(event, callback) { this.listeners[event] = callback; }
    };
  }
  const dialog = elements.examCountdownDialog;
  dialog.showModal = function() { this.open = true; };
  dialog.close = function() { this.open = false; this.listeners.close(); };

  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const errors = [];
  const context = {
    Date: Clock,
    Math,
    Number,
    LS_KEYS: { EXAM_POPUP_DATE: 'exam-date' },
    document: { getElementById: id => elements[id] },
    window: {
      setInterval: (callback, delay) => {
        const id = nextTimerId++;
        intervals.set(id, { callback, delay });
        return id;
      },
      clearInterval: id => intervals.delete(id),
      setTimeout: (callback, delay) => {
        const id = nextTimerId++;
        timeouts.set(id, { callback, delay });
        return id;
      },
      clearTimeout: id => timeouts.delete(id),
      matchMedia: () => ({ matches: reducedMotion })
    },
    localStorage: {
      getItem: key => storage.has(key) ? storage.get(key) : null,
      setItem: (key, value) => storage.set(key, value)
    },
    console: { error: (...args) => errors.push(args) }
  };
  vm.createContext(context);
  vm.runInContext(source, context);

  return {
    elements,
    errors,
    create: (config = {
      examDate: '2027-02-27T10:00:00+01:00',
      examMotivationalMessages: ['Ànims!']
    }) => context.createExamCountdown(config),
    setTime: value => {
      now = Date.parse(value);
      for (const timer of intervals.values()) if (timer.delay === 1000) timer.callback();
    },
    setReducedMotion: value => { reducedMotion = value; },
    runIntervals: delay => {
      for (const timer of [...intervals.values()]) if (timer.delay === delay) timer.callback();
    },
    runTimeouts: delay => {
      for (const [id, timer] of [...timeouts]) {
        if (timer.delay === delay) {
          timeouts.delete(id);
          timer.callback();
        }
      }
    },
    intervalCount: delay => [...intervals.values()].filter(timer => timer.delay === delay).length
  };
}

test('mostra dies, hores i minuts restants i no mostra temps negatiu', () => {
  const page = createPage();
  page.create();
  assert.equal(page.elements.examCountdown.textContent, 'Queden 2 dies ⏳');
  assert.equal(page.elements.examCountdownDays.textContent, '2 dies');
  assert.equal(page.elements.examCountdownTime.textContent, '1 h 0 min');

  page.setTime('2027-02-26T09:30:00+01:00');
  assert.equal(page.elements.examCountdown.textContent, 'Queda 1 dia ⏳');
  assert.equal(page.elements.examCountdownTime.textContent, '0 h 30 min');

  page.setTime('2027-02-27T10:01:00+01:00');
  assert.equal(page.elements.examCountdown.textContent, 'Queden 0 dies ⏳');
  assert.equal(page.elements.examCountdownTime.textContent, '0 h 0 min');
});

test('mostra el popup un cop al dia per usuari i el botó el tanca', () => {
  const page = createPage();
  const countdown = page.create();
  const dialog = page.elements.examCountdownDialog;

  countdown.showIfNeeded('anna', false);
  assert.equal(dialog.open, true);
  assert.equal(page.elements.examCountdownMessage.textContent, 'Ànims!');
  page.elements.examCountdownClose.listeners.click();
  assert.equal(dialog.open, false);
  countdown.showIfNeeded('anna', false);
  assert.equal(dialog.open, false);
  countdown.showIfNeeded('joan', false);
  assert.equal(dialog.open, true);
  dialog.close();

  page.setTime('2027-02-26T09:00:00+01:00');
  countdown.showIfNeeded('anna', false);
  assert.equal(dialog.open, true);
});

test('el paràmetre forçat mostra el popup encara que ja s’hagi tancat o no hi hagi usuari', () => {
  const page = createPage();
  const countdown = page.create();
  const dialog = page.elements.examCountdownDialog;
  countdown.showIfNeeded(null, false);
  assert.notEqual(dialog.open, true);
  countdown.showIfNeeded('anna', false);
  dialog.close();
  countdown.showIfNeeded('anna', true);
  assert.equal(dialog.open, true);
  dialog.close();
  countdown.showIfNeeded(null, true);
  assert.equal(dialog.open, true);
});

test('informa d’una configuració invàlida', () => {
  const page = createPage();
  assert.equal(page.create({ examDate: 'incorrecta', examMotivationalMessages: ['Ànims!'] }), null);
  assert.equal(page.errors.length, 1);
});

test('canvia el missatge cada quatre segons amb desaparició i aparició suaus', () => {
  const page = createPage();
  const countdown = page.create({
    examDate: '2027-02-27T10:00:00+01:00',
    examMotivationalMessages: ['Primer', 'Segon']
  });
  countdown.showIfNeeded('anna', false);
  const message = page.elements.examCountdownMessage;
  const first = message.textContent;

  assert.equal(page.intervalCount(4000), 1);
  page.runIntervals(4000);
  assert.equal(message.classList.contains('is-fading'), true);
  assert.equal(message.textContent, first);
  page.runTimeouts(350);
  assert.notEqual(message.textContent, first);
  assert.equal(message.classList.contains('is-fading'), false);

  page.runIntervals(4000);
  page.elements.examCountdownDialog.close();
  page.runTimeouts(350);
  assert.equal(page.intervalCount(4000), 0);
  assert.equal(message.classList.contains('is-fading'), false);
  assert.notEqual(message.textContent, first);
});

test('amb moviment reduït canvia el missatge immediatament i sense fade', () => {
  const page = createPage();
  page.setReducedMotion(true);
  const countdown = page.create({
    examDate: '2027-02-27T10:00:00+01:00',
    examMotivationalMessages: ['Primer', 'Segon']
  });
  countdown.showIfNeeded('anna', false);
  const message = page.elements.examCountdownMessage;
  const first = message.textContent;
  page.runIntervals(4000);
  assert.notEqual(message.textContent, first);
  assert.equal(message.classList.contains('is-fading'), false);
});
