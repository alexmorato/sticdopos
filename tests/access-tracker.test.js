const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const source = fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'access-tracker.js'), 'utf8');

function createBrowser(
  send = async () => ({ ok: true, json: async () => ({ ok: true }) }),
  navigatorData = {
    language: 'ca-ES',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'
  }
) {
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
    location: { search: '' },
    setTimeout: callback => { hourCallback = callback; },
    setInterval: () => {},
    addEventListener: () => {}
  };
  const context = {
    LS_KEYS: {
      USER_NAME: 'user', ACCESSOS: 'accessos',
      HISTORIAL_FALLOS: 'fallos', HISTORIAL_CONTESTADES: 'contestades'
    },
    localStorage,
    crypto: webcrypto,
    navigator: navigatorData,
    Date: Clock,
    Uint8Array,
    URLSearchParams,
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
    setSearch: search => { window.location.search = search; },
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

test('guarda i envia l’últim resum local de cada hora', async () => {
  const browser = createBrowser();
  browser.localStorage.setItem('fallos', JSON.stringify([{ count: 2 }, { count: 3 }]));
  browser.localStorage.setItem('contestades', JSON.stringify({ a: 4, b: 2, c: 1 }));
  await browser.load();
  browser.localStorage.setItem('fallos', JSON.stringify([{ count: 4 }]));
  browser.localStorage.setItem('contestades', JSON.stringify({ a: 5, b: 2 }));
  await browser.load();

  const expected = {
    preguntesErrors: 1, totalErrors: 4, preguntesRespostes: 2, totalRespostes: 7,
    idioma: 'ca-ES', navegador: 'Chrome 131', dispositiu: 'Ordinador'
  };
  assert.deepEqual(browser.records()[0].resum, expected);
  await browser.nextHour();
  assert.deepEqual(browser.requests[0].resum, expected);
});

test('no inventa totals quan l’historial és invàlid', async () => {
  const browser = createBrowser();
  browser.localStorage.setItem('fallos', '{');
  browser.localStorage.setItem('contestades', JSON.stringify({ a: 3 }));
  await browser.load();

  const resum = browser.records()[0].resum;
  assert.equal(resum.preguntesErrors, null);
  assert.equal(resum.totalErrors, null);
  assert.equal(resum.preguntesRespostes, 1);
  assert.equal(resum.totalRespostes, 3);
});

test('envia els registres antics sense atribuir-los el resum actual', async () => {
  const browser = createBrowser();
  browser.localStorage.setItem('accessos', JSON.stringify([
    { id: 'antic', nom: 'usuari', dia: '2026-12-10', hora: '10', accessos: 1, enviat: false }
  ]));
  browser.localStorage.setItem('contestades', JSON.stringify({ a: 3 }));
  await browser.load();

  assert.equal(browser.requests[0].id, 'antic');
  assert.equal('resum' in browser.requests[0], false);
  assert.equal(browser.records()[0].resum.totalRespostes, 3);
});

test('identifica Edge mòbil sense confondre’l amb Chrome', async () => {
  const browser = createBrowser(undefined, {
    language: 'es-ES',
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36 EdgA/131.0.0.0'
  });
  await browser.load();
  const resum = browser.records()[0].resum;

  assert.equal(resum.navegador, 'Edge 131');
  assert.equal(resum.dispositiu, 'Mòbil');
  assert.equal(resum.idioma, 'es-ES');
  assert.equal(resum.totalErrors, 0);
  assert.equal(resum.totalRespostes, 0);
});

test('trackertest envia immediatament els pendents, inclosa l’hora actual', async () => {
  const browser = createBrowser();
  browser.setSearch('?trackertest');
  browser.localStorage.setItem('accessos', JSON.stringify([
    { id: 'antic', nom: 'usuari', dia: '2026-12-10', hora: '10', accessos: 1, enviat: false }
  ]));
  await browser.load();

  assert.equal(browser.requests.length, 2);
  assert.equal(browser.requests[0].id, 'antic');
  assert.equal(browser.requests[1].nom, 'no_login');
  assert.equal(browser.requests[1].accessos, 1);
  assert.deepEqual(browser.records(), []);
});

test('trackertest conserva els registres si l’enviament falla', async () => {
  const browser = createBrowser(async () => ({ ok: false, status: 500 }));
  browser.setSearch('?trackertest');
  await browser.load();

  assert.equal(browser.requests.length, 1);
  assert.equal(browser.records().length, 1);
  assert.equal(browser.records()[0].enviat, false);
});
