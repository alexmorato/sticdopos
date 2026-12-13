function createExamCountdown(config) {
  const examTime = Date.parse(config.examDate);
  if (!Number.isFinite(examTime)) {
    console.error('La data de l’examen no és vàlida a config.json.');
    return null;
  }

  const messages = config.examMotivationalMessages;
  if (!Array.isArray(messages) || messages.length === 0 ||
      messages.some(message => typeof message !== 'string' || !message.trim())) {
    console.error('Els missatges de l’examen no són vàlids a config.json.');
    return null;
  }

  const counter = document.getElementById('examCountdown');
  const dialog = document.getElementById('examCountdownDialog');
  const daysElement = document.getElementById('examCountdownDays');
  const timeElement = document.getElementById('examCountdownTime');
  const messageElement = document.getElementById('examCountdownMessage');
  let seenKey = null;
  let shownDate = null;
  let messageIndex = -1;
  let messageInterval = null;
  let fadeTimeout = null;

  function localDate() {
    const date = new Date();
    const pad = value => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function update() {
    const remaining = Math.max(0, examTime - Date.now());
    const totalMinutes = Math.floor(remaining / 60000);
    const days = Math.floor(totalMinutes / 1440);
    const hours = Math.floor(totalMinutes % 1440 / 60);
    const minutes = totalMinutes % 60;

    counter.textContent = days === 1 ? 'Queda 1 dia ⏳' : `Queden ${days} dies ⏳`;
    daysElement.textContent = `${days} ${days === 1 ? 'dia' : 'dies'}`;
    timeElement.textContent = `${hours} h ${minutes} min`;
  }

  function showNextMessage() {
    let nextIndex = Math.floor(Math.random() * (messages.length - (messageIndex === -1 ? 0 : 1)));
    if (messageIndex !== -1 && nextIndex >= messageIndex) nextIndex += 1;
    messageIndex = nextIndex;
    messageElement.textContent = messages[messageIndex];
  }

  function rotateMessages() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      showNextMessage();
      return;
    }
    messageElement.classList.add('is-fading');
    fadeTimeout = window.setTimeout(function() {
      showNextMessage();
      messageElement.classList.remove('is-fading');
      fadeTimeout = null;
    }, 350);
  }

  dialog.addEventListener('close', function() {
    window.clearInterval(messageInterval);
    window.clearTimeout(fadeTimeout);
    messageInterval = null;
    fadeTimeout = null;
    messageElement.classList.remove('is-fading');
    if (!seenKey) return;
    try {
      localStorage.setItem(seenKey, shownDate);
    } catch (error) {
      console.error('No s’ha pogut guardar que s’ha vist el compte enrere:', error);
    }
    seenKey = null;
    shownDate = null;
  });
  document.getElementById('examCountdownClose').addEventListener('click', () => dialog.close());
  update();
  window.setInterval(update, 1000);

  return {
    showIfNeeded(username, force) {
      if (dialog.open || (!username && !force)) return;
      const date = localDate();
      const key = username ? `${LS_KEYS.EXAM_POPUP_DATE}:${encodeURIComponent(username)}` : null;
      if (key && !force) {
        try {
          if (localStorage.getItem(key) === date) return;
        } catch (error) {
          console.error('No s’ha pogut consultar el compte enrere vist:', error);
        }
      }

      messageIndex = -1;
      showNextMessage();
      update();
      dialog.showModal();
      seenKey = key;
      shownDate = date;
      if (messages.length > 1) messageInterval = window.setInterval(rotateMessages, 4000);
    }
  };
}
