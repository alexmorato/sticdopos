/**
 * @OnlyCurrentDoc
 */
const SHEET_NAME = 'Accessos';
const HEADERS = [
  'ID', 'Nom', 'Dia', 'Hora', 'Accessos', 'Rebut al núvol',
  'Preguntes amb errors', 'Total errors', 'Preguntes respostes', 'Total respostes',
  'Idioma', 'Navegador', 'Dispositiu', 'Estat'
];

function doPost(event) {
  try {
    const record = JSON.parse(event.postData.contents);
    validateRecord(record);

    const lock = LockService.getScriptLock();
    lock.waitLock(10000);

    try {
      const sheet = getOrCreateSheet();
      const values = sheet.getDataRange().getValues();
      let row = -1;

      for (let index = 1; index < values.length; index += 1) {
        if (String(values[index][0]) === record.id) {
          row = index + 1;
          break;
        }
      }

      let fase = record.fase || 'final';
      if (row !== -1) {
        const previous = values[row - 1];
        const previousCount = Number(previous[4]);
        const previousPhase = previous[13] || 'final';
        if (Number(record.accessos) < previousCount ||
            (Number(record.accessos) === previousCount && previousPhase === 'final' && fase === 'inicial')) {
          return jsonResponse({ ok: true, id: record.id });
        }
        if (previousPhase === 'final') fase = 'final';
      }

      const resum = record.resum || {};
      const data = [
        record.id,
        record.nom,
        record.dia,
        record.hora,
        Number(record.accessos),
        new Date(),
        resum.preguntesErrors ?? '',
        resum.totalErrors ?? '',
        resum.preguntesRespostes ?? '',
        resum.totalRespostes ?? '',
        resum.idioma ?? '',
        resum.navegador ?? '',
        resum.dispositiu ?? '',
        fase
      ];

      if (row === -1) {
        sheet.appendRow(data);
      } else {
        sheet.getRange(row, 1, 1, data.length).setValues([data]);
      }

      return jsonResponse({ ok: true, id: record.id });
    } finally {
      lock.releaseLock();
    }
  } catch (error) {
    console.error(error);
    return jsonResponse({
      ok: false,
      error: error.message
    });
  }
}

function getOrCreateSheet() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = spreadsheet.getSheetByName(SHEET_NAME);

  if (!sheet) {
    sheet = spreadsheet.insertSheet(SHEET_NAME);
  }

  const headerRange = sheet.getRange(1, 1, 1, HEADERS.length);
  const existing = headerRange.getValues()[0];
  if (existing.some((value, index) => value !== '' && value !== HEADERS[index])) {
    throw new Error('El full Accessos ja té capçaleres incompatibles.');
  }
  headerRange.setValues([HEADERS]);

  return sheet;
}

function validateRecord(record) {
  if (
    !record ||
    typeof record.id !== 'string' ||
    typeof record.nom !== 'string' ||
    !record.dia ||
    !record.hora ||
    !Number.isFinite(Number(record.accessos))
  ) {
    throw new Error('Registre d\'accés no vàlid.');
  }

  if (Number(record.accessos) < 1) {
    throw new Error('El nombre d\'accessos ha de ser positiu.');
  }

  if (record.fase != null && record.fase !== 'inicial' && record.fase !== 'final') {
    throw new Error('Fase d\'accés no vàlida.');
  }

  if (record.resum != null) {
    if (typeof record.resum !== 'object' || Array.isArray(record.resum)) {
      throw new Error('Resum d\'accés no vàlid.');
    }
    for (const key of ['preguntesErrors', 'totalErrors', 'preguntesRespostes', 'totalRespostes']) {
      const value = record.resum[key];
      if (value != null && (!Number.isFinite(value) || value < 0)) {
        throw new Error(`Valor no vàlid: ${key}`);
      }
    }
    for (const key of ['idioma', 'navegador', 'dispositiu']) {
      if (record.resum[key] != null && typeof record.resum[key] !== 'string') {
        throw new Error(`Valor no vàlid: ${key}`);
      }
    }
  }
}

function jsonResponse(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}
