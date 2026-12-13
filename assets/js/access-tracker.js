(function () {
  'use strict';

  const RETRY_INTERVAL_MS = 5 * 60 * 1000;
  const sendingIds = new Set();
  const forceSendOnLoad = new URLSearchParams(window.location.search).has('trackertest');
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

  function getHistorySummary(key, isErrors) {
    try {
      const raw = localStorage.getItem(key);
      const data = raw === null ? (isErrors ? [] : {}) : JSON.parse(raw);
      if (isErrors ? !Array.isArray(data) : !data || typeof data !== 'object' || Array.isArray(data)) {
        throw new Error('Format d’historial no vàlid');
      }

      const counts = isErrors
        ? data.map(item => {
          if (!item || typeof item !== 'object') throw new Error('Pregunta no vàlida');
          return item.count == null ? 0 : item.count;
        })
        : Object.values(data);
      if (counts.some(count => typeof count !== 'number' || !Number.isFinite(count) || count < 0)) {
        throw new Error('Comptador d’historial no vàlid');
      }

      return { preguntes: counts.length, total: counts.reduce((sum, count) => sum + count, 0) };
    } catch (error) {
      console.error(`No s'ha pogut llegir l'historial ${key}:`, error);
      return { preguntes: null, total: null };
    }
  }

  function getBrowserInfo() {
    const userAgent = navigator.userAgent || '';
    const browsers = [
      ['Edge', /Edg(?:A|iOS)?\/([\d.]+)/],
      ['Opera', /(?:OPR|OPT)\/([\d.]+)/],
      ['Samsung Internet', /SamsungBrowser\/([\d.]+)/],
      ['Firefox', /(?:Firefox|FxiOS)\/([\d.]+)/],
      ['Chrome', /(?:Chrome|CriOS)\/([\d.]+)/],
      ['Safari', /Version\/([\d.]+).*Safari/]
    ];
    let navegador = 'Desconegut';
    for (const [name, pattern] of browsers) {
      const match = userAgent.match(pattern);
      if (match) {
        navegador = `${name} ${match[1].split('.')[0]}`;
        break;
      }
    }

    let dispositiu = 'Desconegut';
    if (/iPad|Tablet|Android(?!.*Mobile)/i.test(userAgent) ||
        (/Macintosh/i.test(userAgent) && navigator.maxTouchPoints > 1)) {
      dispositiu = 'Tauleta';
    } else if (/Mobi|iPhone|iPod/i.test(userAgent)) {
      dispositiu = 'Mòbil';
    } else if (/Windows|Macintosh|Linux|CrOS/i.test(userAgent)) {
      dispositiu = 'Ordinador';
    }

    return { idioma: navigator.language || '', navegador, dispositiu };
  }

  function getSnapshot() {
    const errors = getHistorySummary(LS_KEYS.HISTORIAL_FALLOS, true);
    const respostes = getHistorySummary(LS_KEYS.HISTORIAL_CONTESTADES, false);
    return {
      preguntesErrors: errors.preguntes,
      totalErrors: errors.total,
      preguntesRespostes: respostes.preguntes,
      totalRespostes: respostes.total,
      ...getBrowserInfo()
    };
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

    delete current.resum;
    writeRecords(records.filter(record => !record.enviat));
  }

  function removeSentRecord(id, accessos) {
    const records = readRecords();
    const record = records.find(item => item.id === id);
    if (!record || record.accessos !== accessos) return;

    writeRecords(records.filter(item => item.id !== id));
  }

  function markInitialSent(id) {
    const records = readRecords();
    const record = records.find(item => item.id === id);
    if (!record) return;

    record.inicialEnviat = true;
    writeRecords(records);
  }

  function isCurrentHour(record) {
    const { dia, hora } = getLocalDateParts(new Date());
    return record.dia === dia && record.hora === hora;
  }

  async function sendRecord(record, fase) {
    if (!endpoint || sendingIds.has(record.id)) return;

    sendingIds.add(record.id);
    let recheckCompleted = false;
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
          accessos: record.accessos,
          fase,
          resum: getSnapshot()
        })
      });

      if (!response.ok) {
        throw new Error(`Google Sheets ha retornat HTTP ${response.status}.`);
      }

      const result = await response.json();
      if (!result.ok) {
        throw new Error(result.error || 'Google Sheets no ha confirmat l\'enviament.');
      }

      if (fase === 'inicial') {
        markInitialSent(record.id);
        recheckCompleted = !isCurrentHour(record);
      } else {
        removeSentRecord(record.id, record.accessos);
      }
    } catch (error) {
      console.error(`No s'ha pogut enviar el registre ${record.id}:`, error);
    } finally {
      sendingIds.delete(record.id);
    }
    if (recheckCompleted) await sendPendingRecords();
  }

  async function sendPendingRecords(forceCurrent = false) {
    if (!endpoint) return;

    const pending = readRecords().filter(record => !record.enviat);
    await Promise.all(pending.map(record => {
      if (!isCurrentHour(record)) return sendRecord(record, 'final');
      if (forceCurrent || !record.inicialEnviat) return sendRecord(record, 'inicial');
    }));
  }

  function scheduleNextHour() {
    const now = new Date();
    const nextHour = new Date(now);
    nextHour.setHours(now.getHours() + 1, 0, 0, 250);
    const delay = Math.max(1000, nextHour.getTime() - now.getTime());

    window.setTimeout(async function () {
      await sendPendingRecords();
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

      await sendPendingRecords(forceSendOnLoad);
    } catch (error) {
      console.error('No s\'ha pogut configurar l\'enviament d\'accessos:', error);
    }
  }

  registerAccess();
  loadEndpoint();
  scheduleNextHour();

  window.setInterval(() => sendPendingRecords(), RETRY_INTERVAL_MS);
  window.addEventListener('online', () => sendPendingRecords());
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) sendPendingRecords();
  });
})();
