const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'google-apps-script', 'access-tracker.gs'), 'utf8');

function createScript(initialRows = []) {
  const rows = initialRows.map(row => [...row]);
  const sheet = {
    getDataRange: () => ({ getValues: () => rows.map(row => [...row]) }),
    appendRow: row => rows.push([...row]),
    getRange: (row, column, height, width) => ({
      getValues: () => Array.from({ length: height }, (_, i) =>
        Array.from({ length: width }, (_, j) => rows[row - 1 + i]?.[column - 1 + j] ?? '')
      ),
      setValues: values => values.forEach((valueRow, i) => valueRow.forEach((value, j) => {
        if (!rows[row - 1 + i]) rows[row - 1 + i] = [];
        rows[row - 1 + i][column - 1 + j] = value;
      }))
    })
  };
  const context = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: () => sheet }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: text => ({ setMimeType: () => text })
    },
    console
  };
  vm.createContext(context);
  vm.runInContext(source, context);

  return {
    rows,
    send: record => JSON.parse(context.doPost({ postData: { contents: JSON.stringify(record) } }))
  };
}

test('afegeix capçaleres al full existent i desa el resum', () => {
  const script = createScript([['ID', 'Nom', 'Dia', 'Hora', 'Accessos', 'Rebut al núvol']]);
  const record = {
    id: 'abc', nom: 'usuari', dia: '2026-12-11', hora: '10', accessos: 2,
    resum: {
      preguntesErrors: 0, totalErrors: 0, preguntesRespostes: 3, totalRespostes: 4,
      idioma: 'ca-ES', navegador: 'Chrome 131', dispositiu: 'Ordinador'
    }
  };

  assert.equal(script.send(record).ok, true);
  assert.deepEqual(script.rows[0].slice(6), [
    'Preguntes amb errors', 'Total errors', 'Preguntes respostes', 'Total respostes',
    'Idioma', 'Navegador', 'Dispositiu', 'Estat'
  ]);
  assert.deepEqual(script.rows[1].slice(6), [0, 0, 3, 4, 'ca-ES', 'Chrome 131', 'Ordinador', 'final']);

  record.resum.totalRespostes = 5;
  assert.equal(script.send(record).ok, true);
  assert.equal(script.rows.length, 2);
  assert.equal(script.rows[1][9], 5);
});

test('crea les capçaleres en un full buit i admet registres sense resum', () => {
  const script = createScript();
  assert.equal(script.send({ id: 'antic', nom: 'u', dia: '2026-12-11', hora: '10', accessos: 1 }).ok, true);
  assert.equal(script.rows[0][0], 'ID');
  assert.equal(script.rows[0][12], 'Dispositiu');
  assert.deepEqual(script.rows[1].slice(6), ['', '', '', '', '', '', '', 'final']);
});

test('no sobreescriu capçaleres existents incompatibles', () => {
  const script = createScript([['ID', 'Nom', 'Dia', 'Hora', 'Accessos', 'Rebut al núvol', 'Altra dada']]);
  const result = script.send({ id: 'abc', nom: 'u', dia: '2026-12-11', hora: '10', accessos: 1 });
  assert.equal(result.ok, false);
  assert.equal(script.rows[0][6], 'Altra dada');
  assert.equal(script.rows.length, 1);
});

test('actualitza la mateixa fila i ignora un primer enviament tardà', () => {
  const script = createScript();
  const record = { id: 'abc', nom: 'u', dia: '2026-12-11', hora: '10', accessos: 1, fase: 'inicial' };
  assert.equal(script.send(record).ok, true);
  assert.equal(script.rows[1][13], 'inicial');

  assert.equal(script.send({ ...record, accessos: 3, fase: 'final', resum: { totalRespostes: 7 } }).ok, true);
  assert.equal(script.send(record).ok, true);
  assert.equal(script.rows.length, 2);
  assert.equal(script.rows[1][4], 3);
  assert.equal(script.rows[1][9], 7);
  assert.equal(script.rows[1][13], 'final');
});

test('no reemplaça una fotografia final amb una inicial tardana del mateix recompte', () => {
  const script = createScript();
  const record = { id: 'abc', nom: 'u', dia: '2026-12-11', hora: '10', accessos: 1 };
  assert.equal(script.send({ ...record, fase: 'final', resum: { totalRespostes: 7 } }).ok, true);
  assert.equal(script.send({ ...record, fase: 'inicial', resum: { totalRespostes: 2 } }).ok, true);
  assert.equal(script.rows[1][9], 7);
  assert.equal(script.rows[1][13], 'final');
});
