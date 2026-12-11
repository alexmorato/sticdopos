const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const source = fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'access-tracker.js'), 'utf8');

function createBrowser(send = async () => ({ ok: true, json: async () => ({ ok: true }) })) {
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
      return send();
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
  assert.deepEqual(browser.records(), []);
});

test('assigna IDs diferents als registres de navegadors diferents', async () => {
  const first = createBrowser();
  const second = createBrowser();
  await first.load();
  await second.load();

  assert.notEqual(first.records()[0].id, second.records()[0].id);
});

test('elimina els registres ja enviats i conserva els pendents en carregar', async () => {
  const browser = createBrowser();
  browser.localStorage.setItem('accessos', JSON.stringify([
    { id: 'enviat', nom: 'usuari', dia: '2026-12-10', hora: '10', accessos: 1, enviat: true },
    { id: 'pendent', nom: 'usuari', dia: '2026-12-11', hora: '10', accessos: 2, enviat: false }
  ]));

  await browser.load();

  assert.deepEqual(browser.records().map(record => record.id).includes('enviat'), false);
  assert.equal(browser.records().find(record => record.id === 'pendent').accessos, 2);
});

test('conserva un registre que ha canviat mentre s’estava enviant', async () => {
  let confirm;
  const browser = createBrowser(() => new Promise(resolve => { confirm = resolve; }));
  await browser.load();

  const sending = browser.nextHour();
  const records = browser.records();
  records[0].accessos += 1;
  browser.localStorage.setItem('accessos', JSON.stringify(records));
  confirm({ ok: true, json: async () => ({ ok: true }) });
  await sending;

  assert.equal(browser.records()[0].accessos, 2);
  assert.equal(browser.records()[0].enviat, false);
});

test('conserva el registre si el servei no confirma l’enviament', async () => {
  const browser = createBrowser(async () => ({ ok: true, json: async () => ({ ok: false, error: 'Error de prova' }) }));
  await browser.load();
  await browser.nextHour();

  assert.equal(browser.records().length, 1);
  assert.equal(browser.records()[0].enviat, false);
});
