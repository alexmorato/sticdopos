(function () {
  'use strict';

  const RETRY_INTERVAL_MS = 5 * 60 * 1000;
  const sendingIds = new Set();
  let endpoint = '';

  function getLocalDateParts(date) {
    const pad = value => String(value).padStart(2, '0');

    return {
      dia: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
      hora: pad(date.getHours())
    };
  }

  function getUserName() {
    return String(localStorage.getItem(LS_KEYS.USER_NAME) || '').trim() || 'no_login';
  }

  function createRecordId() {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
  }

  function readRecords() {
    const raw = localStorage.getItem(LS_KEYS.ACCESSOS);
    if (!raw) return [];

    try {
      const records = JSON.parse(raw);
      if (!Array.isArray(records)) {
        console.error('El registre local d\'accessos no és una llista vàlida.');
        return [];
      }

      return records.filter(record =>
        record &&
        typeof record.id === 'string' &&
        typeof record.nom === 'string' &&
        typeof record.dia === 'string' &&
        typeof record.hora === 'string' &&
        Number.isFinite(record.accessos) &&
        typeof record.enviat === 'boolean'
      );
    } catch (error) {
      console.error('No s\'ha pogut llegir el registre local d\'accessos:', error);
      return [];
    }
  }

  function writeRecords(records) {
    try {
      localStorage.setItem(LS_KEYS.ACCESSOS, JSON.stringify(records));
      return true;
    } catch (error) {
      console.error('No s\'ha pogut guardar el registre local d\'accessos:', error);
      return false;
    }
  }

  function registerAccess() {
    const nom = getUserName();
    const now = new Date();
    const { dia, hora } = getLocalDateParts(now);
    const records = readRecords();
    let current = records.find(record =>
      record.nom === nom && record.dia === dia && record.hora === hora
    );

    if (current) {
      current.accessos += 1;
      current.enviat = false;
    } else {
      current = {
        id: createRecordId(),
        nom,
        dia,
        hora,
        accessos: 1,
        enviat: false
      };
      records.push(current);
    }

    writeRecords(records.filter(record => !record.enviat));
  }

  function removeSentRecord(id, accessos) {
    const records = readRecords();
    const record = records.find(item => item.id === id);
    if (!record || record.accessos !== accessos) return;

    writeRecords(records.filter(item => item.id !== id));
  }

  async function sendRecord(record) {
    if (!endpoint || sendingIds.has(record.id)) return;

    sendingIds.add(record.id);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        redirect: 'follow',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8'
        },
        body: JSON.stringify({
          id: record.id,
          nom: record.nom,
          dia: record.dia,
          hora: record.hora,
          accessos: record.accessos
        })
      });

      if (!response.ok) {
        throw new Error(`Google Sheets ha retornat HTTP ${response.status}.`);
      }

      const result = await response.json();
      if (!result.ok) {
        throw new Error(result.error || 'Google Sheets no ha confirmat l\'enviament.');
      }

      removeSentRecord(record.id, record.accessos);
    } catch (error) {
      console.error(`No s'ha pogut enviar el registre ${record.id}:`, error);
    } finally {
      sendingIds.delete(record.id);
    }
  }

  async function sendCompletedRecords() {
    if (!endpoint) return;

    const { dia, hora } = getLocalDateParts(new Date());
    const pending = readRecords().filter(record =>
      !record.enviat &&
      (record.dia !== dia || record.hora !== hora)
    );

    await Promise.all(pending.map(sendRecord));
  }

  function scheduleNextHour() {
    const now = new Date();
    const nextHour = new Date(now);
    nextHour.setHours(now.getHours() + 1, 0, 0, 250);
    const delay = Math.max(1000, nextHour.getTime() - now.getTime());

    window.setTimeout(async function () {
      await sendCompletedRecords();
      scheduleNextHour();
    }, delay);
  }

  async function loadEndpoint() {
    try {
      const response = await fetch('assets/config.json');
      if (!response.ok) {
        throw new Error(`No s'ha pogut carregar config.json (HTTP ${response.status}).`);
      }

      const config = await response.json();
      endpoint = String(config.googleSheetsAccessUrl || '').trim();
      if (!endpoint) {
        console.warn('Google Sheets no està configurat: falta googleSheetsAccessUrl a assets/config.json.');
        return;
      }

      await sendCompletedRecords();
    } catch (error) {
      console.error('No s\'ha pogut configurar l\'enviament d\'accessos:', error);
    }
  }

  registerAccess();
  loadEndpoint();
  scheduleNextHour();

  window.setInterval(sendCompletedRecords, RETRY_INTERVAL_MS);
  window.addEventListener('online', sendCompletedRecords);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) sendCompletedRecords();
  });
})();
