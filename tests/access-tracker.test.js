const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const source = fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'access-tracker.js'), 'utf8');

function createBrowser() {
  const values = new Map();
  const requests = [];
  let now = new Date(2026, 11, 11, 10, 30).getTime();
  let hourCallback;

  const localStorage = {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  };
  class Clock extends Date {
    constructor(...args) {
      super(...(args.length ? args : [now]));
    }
  }
  const window = {
    setTimeout: callback => { hourCallback = callback; },
    setInterval: () => {},
    addEventListener: () => {}
  };
  const context = {
    LS_KEYS: { USER_NAME: 'user', ACCESSOS: 'accessos' },
    localStorage,
    crypto: webcrypto,
    Date: Clock,
    Uint8Array,
    window,
    document: { addEventListener: () => {} },
    console,
    fetch: async (url, options) => {
      if (url === 'assets/config.json') {
        return { ok: true, json: async () => ({ googleSheetsAccessUrl: 'https://example.test/exec' }) };
      }
      requests.push(JSON.parse(options.body));
      return { ok: true, json: async () => ({ ok: true }) };
    }
  };

  return {
    localStorage,
    requests,
    records: () => JSON.parse(values.get('accessos')),
    load: async () => {
      vm.runInNewContext(source, context);
      await new Promise(resolve => setImmediate(resolve));
    },
    nextHour: async () => {
      now = new Date(2026, 11, 11, 11, 0).getTime();
      await hourCallback();
    }
  };
}

test('compta i envia els accessos sense sessió i anònims quan acaba l’hora', async () => {
  const browser = createBrowser();
  await browser.load();
  await browser.load();
  browser.localStorage.setItem('user', 'anonim');
  await browser.load();

  assert.deepEqual(browser.records().map(({ nom, accessos, enviat }) => ({ nom, accessos, enviat })), [
    { nom: 'no_login', accessos: 2, enviat: false },
    { nom: 'anonim', accessos: 1, enviat: false }
  ]);
  assert.equal(browser.requests.length, 0);

  await browser.nextHour();
  assert.deepEqual(browser.requests.map(({ nom, accessos }) => ({ nom, accessos })), [
    { nom: 'no_login', accessos: 2 },
    { nom: 'anonim', accessos: 1 }
  ]);
  assert.ok(browser.records().every(record => record.enviat));
});

test('assigna IDs diferents als registres de navegadors diferents', async () => {
  const first = createBrowser();
  const second = createBrowser();
  await first.load();
  await second.load();

  assert.notEqual(first.records()[0].id, second.records()[0].id);
});
