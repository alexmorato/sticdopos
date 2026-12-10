const SHEET_NAME = 'Accessos';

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

      const data = [
        record.id,
        record.nom,
        record.dia,
        record.hora,
        Number(record.accessos),
        new Date()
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

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(['ID', 'Nom', 'Dia', 'Hora', 'Accessos', 'Rebut al núvol']);
  }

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
}

function jsonResponse(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}
