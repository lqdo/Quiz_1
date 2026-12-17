/* CinemaQuiz Video Engine. Media stays on the screen computer, never in room data. */
(() => {
  'use strict';
  const isVideo = q => q?.type === 'video';
  const modes = { A: 'Сначала видео, затем голосование', B: 'Видео и голосование одновременно', C: 'Стоп-кадр и видеоответ', D: 'Сначала видео, затем текст вопроса' };
  const providers = new Map();
  let database;
  function openDatabase() {
    if (!database) database = new Promise((resolve, reject) => {
      const request = indexedDB.open('cinemaquiz-video', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('files');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Закройте другие вкладки редактора и повторите.'));
    }).catch(error => { database = null; throw error; });
    return database;
  }
  async function filesTransaction(mode, operation) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('files', mode);
      const request = operation(transaction.objectStore('files'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error || new Error('Не удалось сохранить видео.'));
    });
  }
  providers.set('local', {
    async resolve(source) {
      const blob = await filesTransaction('readonly', store => store.get(source.id));
      if (!blob) throw new Error('Видео отсутствует на этом компьютере. Выберите MP4 заново в редакторе.');
      return { url: URL.createObjectURL(blob), release: url => URL.revokeObjectURL(url) };
    }
  });
  async function resolveSource(source) {
    const provider = providers.get(source?.provider);
    if (!provider) throw new Error('Источник видео не поддерживается.');
    return provider.resolve(source);
  }
  function validate(question) {
    if (!isVideo(question)) return;
    const v = question.video || {};
    if (!v.source || !providers.has(v.source.provider)) throw new Error('Выберите видеофайл MP4.');
    for (const source of [v.source, v.answer].filter(Boolean)) {
      if (!providers.has(source.provider) || !Number.isFinite(source.duration) || source.duration <= 0 || (source.provider === 'local' && (typeof source.id !== 'string' || !source.id))) throw new Error('Некорректная ссылка на видео. Выберите MP4 заново.');
    }
    if (!Object.hasOwn(modes, v.mode) || !['full', 'split'].includes(v.layout)) throw new Error('Выберите режим и отображение видео.');
    if (!Number.isFinite(v.start) || !Number.isFinite(v.end) || v.start < 0 || v.end <= v.start || v.end > v.source.duration) throw new Error('Конец фрагмента должен быть позже начала и в пределах видео.');
    if (!Number.isFinite(v.volume) || v.volume < 0 || v.volume > 1) throw new Error('Громкость должна быть от 0 до 100%.');
  }
  async function inspectFile(file) {
    if (!/\.mp4$/i.test(file.name) || (file.type && file.type !== 'video/mp4')) throw new Error('Выберите файл MP4.');
    const url = URL.createObjectURL(file), video = document.createElement('video');
    try {
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Не удалось прочитать MP4 за 15 секунд.')), 15000);
        video.onloadedmetadata = () => { clearTimeout(timeout); resolve(); };
        video.onerror = () => { clearTimeout(timeout); reject(new Error('MP4 повреждён или использует неподдерживаемый кодек.')); };
        video.src = url;
      });
      if (!Number.isFinite(video.duration) || video.duration <= 0) throw new Error('Не удалось определить длительность MP4.');
      return video.duration;
    } finally { video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url); }
  }
  window.CinemaQuizVideo = {
    validate, resolveSource, isUploading: () => uploads > 0,
    registerProvider(name, provider) {
      if (!name || providers.has(name) || typeof provider?.resolve !== 'function') throw new Error('Некорректный видеопровайдер.');
      providers.set(name, provider);
    }
  };

  const originalQuestionHtml = questionHtml;
  questionHtml = function(q, i) {
    const v = q.video || {}, source = v.source, answer = v.answer;
    const controls = `<div class="field"><label>Тип вопроса<select data-video-type="${i}"><option value="text">Обычный вопрос</option><option value="video" ${isVideo(q) ? 'selected' : ''}>Видеовопрос</option></select></label></div>`;
    const fields = isVideo(q) ? `<section class="video-editor" data-video-editor="${i}">
      <div class="field"><label>Видеофайл MP4<input type="file" accept=".mp4,video/mp4" data-video-file="${i}" data-video-kind="source"></label><small>${esc(source?.name || 'Видео не выбрано')}</small></div>
      <div class="field"><label>Видео правильного ответа (необязательно)<input type="file" accept=".mp4,video/mp4" data-video-file="${i}" data-video-kind="answer"></label><small>${esc(answer?.name || 'Видеоответ не выбран')}</small></div>
      <div class="editor-tools"><button type="button" class="button secondary" data-video-command="preview" data-index="${i}">Предпросмотр фрагмента</button>${answer ? `<button type="button" class="button ghost" data-video-command="preview-answer" data-index="${i}">Предпросмотр ответа</button><button type="button" class="button ghost" data-video-command="remove-answer" data-index="${i}">Убрать видеоответ</button>` : ''}</div>
      <div class="video-preview" data-video-preview="${i}"></div><p class="tip editor-video-note">Видео хранится в этом браузере. На компьютере ведущего загрузите файлы заранее. JSON содержит только ссылки на локальные файлы.</p>
      <div class="editor-video-fields">
      <div class="two-col"><label class="field">Начало, сек.<input type="number" min="0" step="0.01" data-video-setting="start" value="${esc(v.start ?? 0)}"></label><label class="field">Конец, сек.<input type="number" min="0" step="0.01" data-video-setting="end" value="${esc(v.end ?? 0)}"></label></div>
      <label class="field">Громкость, %<input type="number" min="0" max="100" data-video-setting="volume" value="${esc(Math.round((v.volume ?? 1) * 100))}"></label>
      <label class="field">Режим<select data-video-setting="mode">${Object.entries(modes).map(([key, label]) => `<option value="${key}" ${(v.mode || 'A') === key ? 'selected' : ''}>${key} — ${label}</option>`).join('')}</select></label>
      <label class="video-autoplay-option"><input type="checkbox" data-video-setting="autoplay" ${v.autoplay === true ? 'checked' : ''}> Автоматически запускать видео при появлении вопроса</label>
      <label class="field">Отображение на киноэкране<select data-video-setting="layout"><option value="full">Видео на весь экран</option><option value="split" ${v.layout === 'split' ? 'selected' : ''}>Видео рядом с вопросом</option></select></label>
      </div>
    </section>` : '';
    return originalQuestionHtml(q, i).replace('<!-- question-type -->', controls)
      .replace('<div class="field editor-answers">', fields + '<div class="field editor-answers">');
  };
  const originalReadEditor = readEditor;
  readEditor = function() {
    const result = originalReadEditor();
    document.querySelectorAll('.question-item').forEach(element => {
      const i = Number(element.dataset.qIndex);
      if (element.querySelector('[data-video-type]')?.value !== 'video') { delete result.questions[i].type; delete result.questions[i].video; return; }
      const old = editing.questions[i]?.video || {};
      const field = name => element.querySelector(`[data-video-setting="${name}"]`);
      result.questions[i].type = 'video';
      result.questions[i].video = { ...old, start: Number(field('start')?.value ?? 0), end: Number(field('end')?.value ?? 0), volume: Number(field('volume')?.value ?? 100) / 100, mode: field('mode')?.value || 'A', layout: field('layout')?.value || 'full', autoplay: field('autoplay')?.checked === true };
    });
    return result;
  };
  let uploads = 0;
  const originalSaveQuiz = saveQuiz;
  saveQuiz = function() {
    if (uploads) { toast('Подождите, видео ещё сохраняется.'); return; }
    try {
      const draft = readEditor();
      if (draft.title) draft.questions.forEach(validate);
    } catch (error) { toast(error.message); return; }
    return originalSaveQuiz();
  };
  document.addEventListener('change', async event => {
    const input = event.target;
    if (input.matches('[data-video-type]')) {
      const index = Number(input.dataset.videoType), next = readEditor();
      if (input.value === 'video') {
        next.questions[index].type = 'video';
        next.questions[index].video ||= { start: 0, end: 0, volume: 1, mode: 'A', layout: 'full' };
      }
      editing = next; render(); return;
    }
    if (!input.matches('[data-video-file]') || !input.files[0]) return;
    const file = input.files[0], index = Number(input.dataset.videoFile), kind = input.dataset.videoKind;
    const owner = editing, question = owner.questions[index];
    uploads++; input.disabled = true;
    try {
      const duration = await inspectFile(file), id = crypto.randomUUID();
      await filesTransaction('readwrite', store => store.put(file, id));
      if (view !== 'editor' || editing !== owner || editing.questions[index] !== question) return;
      const next = readEditor();
      next.questions[index].video[kind] = { provider: 'local', id, name: file.name, duration };
      if (kind === 'source') Object.assign(next.questions[index].video, { start: 0, end: duration });
      editing = next; render(); toast('Видео сохранено на этом компьютере.');
    } catch (error) { toast(error.name === 'QuotaExceededError' ? 'Недостаточно места для видео в браузере.' : error.message); }
    finally { uploads--; input.disabled = false; input.value = ''; }
  });

  // One media element survives host rerenders, including player joins and scores.
  let current = null, preview = null, preloaded = null, preloadToken = 0;
  function dispose(session) {
    if (!session) return;
    session.disposed = true;
    clearInterval(session.monitor);
    clearTimeout(session.loadTimeout);
    session.video.pause(); session.video.removeAttribute('src'); session.video.load();
    session.resource?.release?.(session.resource.url);
  }
  function mediaPanel() {
    return `<section class="video-stage"><div class="video-surface"></div><div class="video-message" role="status">Подготавливаем видео…</div><div class="editor-tools video-controls">
      <button class="button primary" data-video-command="play">Воспроизвести</button><button class="button secondary" data-video-command="pause">Пауза</button><button class="button secondary" data-video-command="restart">Сначала</button>
      <button class="button ghost" data-video-command="skip">Перейти к голосованию</button><button class="button ghost" data-video-command="answer">Показать видеоответ</button><button class="button ghost" data-video-command="layout">Сменить отображение</button><button class="button ghost" data-video-command="fullscreen">На весь экран</button>
    </div></section>`;
  }
  function message(session, value, needsAction = false) {
    if (!session || session.disposed) return;
    session.panel.querySelector('.video-message').textContent = value;
    const controls = session.panel.querySelector('.cinema-video-tools');
    if (needsAction && controls) controls.open = true;
  }
  function loadMedia(panel, config, source, completed) {
    const video = document.createElement('video');
    video.playsInline = true; video.preload = 'auto'; video.volume = config.volume;
    panel.querySelector('.video-surface').append(video);
    const session = { panel, video, config, completed, disposed: false, ended: false };
    const fail = () => message(session, 'Ошибка воспроизведения. Повторите запуск или перейдите к голосованию.', true);
    video.onerror = fail;
    video.onwaiting = () => message(session, 'Видео загружается…');
    video.onplaying = () => message(session, 'Воспроизведение');
    const finish = () => {
      if (session.disposed || session.ended) return;
      session.ended = true; video.pause();
      if (config.mode === 'C') video.currentTime = Math.max(config.start, config.end - 0.04);
      message(session, 'Фрагмент завершён.');
      Promise.resolve(session.completed?.()).catch(error => message(session, error.message));
    };
    video.onended = finish;
    video.onloadedmetadata = () => {
      clearTimeout(session.loadTimeout);
      if (config.start >= video.duration || config.end > video.duration + 0.05) { message(session, 'Фрагмент выходит за пределы видео. Исправьте настройки.', true); return; }
      video.currentTime = config.start; session.ready = true; message(session, 'Видео готово. Нажмите «Воспроизвести».');
      maybeAutoplay(session);
    };
    // Local checks never send time updates to Firestore or to any player.
    session.monitor = setInterval(() => {
      if (video.currentTime >= config.end && !video.paused) finish();
    }, 30);
    video.ontimeupdate = () => { if (video.currentTime >= config.end) finish(); };
    session.loadTimeout = setTimeout(() => message(session, 'Видео не загрузилось за 15 секунд. Повторите запуск или пропустите видео.', true), 15000);
    resolveSource(source).then(resource => {
      if (session.disposed) resource.release?.(resource.url);
      else { session.resource = resource; video.src = resource.url; }
    }).catch(error => { clearTimeout(session.loadTimeout); message(session, error.message, true); });
    return session;
  }
  async function playSession(session, restart = false) {
    if (!session?.ready) { message(session, 'Видео ещё не готово. Проверьте файл или повторите предпросмотр.'); return false; }
    if (restart || session.ended) { session.video.currentTime = session.config.start; session.ended = false; }
    try { await session.video.play(); return true; }
    catch (error) { message(session, error.name === 'NotAllowedError' ? 'Браузер заблокировал запуск. Нажмите «Воспроизвести» ещё раз.' : 'Не удалось воспроизвести MP4. Проверьте кодек файла.', true); return false; }
  }
  function maybeAutoplay(session) {
    if (session !== current || !session.ready || session.disposed || session.autoAttempted || session.config.autoplay !== true) return;
    const context = questionContext();
    if (!context || context.key !== session.key || (context.host ? roomPublic.status !== 'lobby' : session.voting || answered)) return;
    if (context.host && (!roomIsReady() || liveRoom.resumeVideoIndex === context.index)) return;
    session.autoAttempted = true;
    playSession(session).then(started => {
      if (started && session.config.mode === 'B') return openVoting(session);
    }).catch(error => message(session, error.message));
  }
  function questionContext() {
    if (view === 'host' && liveRoom?.role === 'host' && roomPublic && ['lobby', 'question', 'reveal'].includes(roomPublic.status) && roomPublic.idx >= 0) return { question: liveRoom.quiz.questions[roomPublic.idx], index: roomPublic.idx, quiz: liveRoom.quiz, key: liveRoom.code + '/' + roomPublic.idx, host: true };
    if (view === 'play' && activeQuiz?.questions[gameIndex]) return { question: activeQuiz.questions[gameIndex], index: gameIndex, quiz: activeQuiz, key: 'solo/' + activeQuiz.id + '/' + gameIndex, host: false };
    return null;
  }
  const originalLiveData = liveQuestionData;
  liveQuestionData = function(i) {
    const data = originalLiveData(i), question = liveRoom.quiz.questions[i];
    // Explicitly clear flags when a legacy question follows a video question.
    Object.assign(data, { videoPhase: '', videoMode: '' });
    if (!isVideo(question)) return data;
    return { ...data, status: 'lobby', deadline: null, votingStartedAt: null, videoPhase: 'watching', videoMode: question.video.mode, question: question.video.mode === 'D' ? '' : data.question, options: [], image: '' };
  };
  const originalCreateRoom = createLiveRoom;
  createLiveRoom = async function(id) {
    try {
      const quiz = quizzes.find(q => q.id === id);
      for (const q of quiz?.questions || []) {
        validate(q);
        if (!isVideo(q)) continue;
        for (const source of [q.video.source, q.video.answer].filter(Boolean)) {
          const resource = await resolveSource(source); resource.release?.(resource.url);
        }
      }
      return originalCreateRoom(id);
    } catch (error) { toast(error.message); }
  };
  async function openVoting(session) {
    if (!session || session.disposed || session.opening) return;
    const context = questionContext();
    if (!context || context.key !== session.key || (context.host && (roomPublic.status !== 'lobby' || !roomIsReady()))) return;
    session.opening = true;
    try {
      if (context.host) {
        const data = originalLiveData(context.index);
        await firebaseDb.ref('rooms/' + liveRoom.code + '/public').update({ ...data, videoPhase: 'voting', videoMode: context.question.video.mode });
      } else { session.voting = true; render(); }
    } finally { session.opening = false; }
  }
  const originalHostHtml = hostHtml;
  hostHtml = function() {
    const context = questionContext();
    if (!context?.host || !isVideo(context.question)) return originalHostHtml();
    return cinemaHostHtml(true);
  };
  function applyHostLayout(target, session, waiting, mode) {
    const changeable = waiting && mode !== 'D';
    const layout = waiting ? (changeable ? session.layout || session.config.layout : 'full') : 'split';
    target.dataset.videoLayout = layout;
    if (session.hostLayout === 'full' && layout === 'split' && !waiting) {
      target.querySelector('.cinema-question-copy').classList.add('cinema-balance-enter');
    }
    session.hostLayout = layout;
    session.panel.querySelector('[data-video-command="layout"]').hidden = !changeable;
    session.panel.querySelector('[data-video-command="layout"]').textContent = layout === 'full' ? 'Показать вопрос рядом' : 'Видео на весь экран';
  }
  function prepareHostControls(session, open = false) {
    if (session.panel.querySelector('.cinema-video-tools')) return;
    const message = session.panel.querySelector('.video-message');
    const controls = session.panel.querySelector('.video-controls');
    const details = document.createElement('details');
    details.className = 'cinema-video-tools';
    details.open = open;
    details.innerHTML = '<summary>Управление видео</summary><div class="cinema-video-toolbox"></div>';
    const toolbox = details.lastElementChild;
    toolbox.append(message, controls);
    const volume = document.createElement('label');
    volume.innerHTML = '<span>Громкость</span><input type="range" min="0" max="100">';
    const input = volume.lastElementChild;
    input.value = Math.round(session.video.volume * 100);
    input.addEventListener('input', () => { session.video.volume = Number(input.value) / 100; });
    toolbox.append(volume);
    session.panel.append(details);
  }
  const originalHostClock = startHostClock, originalSoloClock = startClock;
  startHostClock = function() { if (roomPublic?.videoPhase === 'watching') { clearInterval(liveClock); return; } originalHostClock(); };
  startClock = function() {
    const q = activeQuiz?.questions[gameIndex];
    if (isVideo(q) && (!current || current.key !== 'solo/' + activeQuiz.id + '/' + gameIndex || !current.voting)) { clearInterval(clockId); return; }
    originalSoloClock();
  };
  let soloDeadline = null;
  const originalPlayStart = playStart;
  playStart = function(id, source = null) {
    try { (source || quizzes.find(q => q.id === id))?.questions.forEach(validate); }
    catch (error) { toast(error.message); return; }
    dispose(current); current = null; soloDeadline = null; return originalPlayStart(id, source);
  };
  async function preloadNext(context) {
    const next = context.quiz.questions[context.index + 1];
    const source = isVideo(next) ? next.video.source : null;
    const key = source ? JSON.stringify(source) : '';
    if (preloaded?.key === key) return;
    const token = ++preloadToken; dispose(preloaded); preloaded = null;
    if (!source) return;
    const holder = document.createElement('div'); holder.innerHTML = mediaPanel();
    const session = await loadMedia(holder.firstElementChild, next.video, source);
    if (token !== preloadToken) dispose(session);
    else { session.key = key; preloaded = session; }
  }
  const originalRender = render;
  render = function() {
    dispose(preview); preview = null;
    const context = questionContext();
    const videoQuestion = context && isVideo(context.question);
    const retained = videoQuestion && current?.key === context.key ? current : null;
    if (!retained) { dispose(current); current = null; soloDeadline = null; }
    // Keep fullscreen container and playback node while refreshing the rest of the UI.
    const projector = retained && document.querySelector('.live-projector');
    const panel = retained?.panel;
    panel?.remove();
    originalRender();
    if (projector && document.fullscreenElement === projector && document.querySelector('.live-projector') !== projector) {
      const replacement = document.querySelector('.live-projector');
      if (replacement) { projector.replaceChildren(...replacement.childNodes); replacement.replaceWith(projector); }
    }
    if (!videoQuestion) {
      if (context) preloadNext(context).catch(console.error);
      else { ++preloadToken; dispose(preloaded); preloaded = null; }
      return;
    }
    const target = document.querySelector(context.host ? '.live-projector' : '.play-card');
    if (!target) return;
    const mediaTarget = context.host ? target.querySelector('.cinema-video-slot') : target;
    if (retained) mediaTarget.prepend(panel);
    else {
      if (preloaded?.key === JSON.stringify(context.question.video.source)) {
        current = preloaded; preloaded = null;
        mediaTarget.prepend(current.panel);
      } else {
        mediaTarget.insertAdjacentHTML('afterbegin', mediaPanel());
        current = loadMedia(mediaTarget.querySelector('.video-stage'), context.question.video, context.question.video.source);
      }
      current.key = context.key;
      const session = current;
      session.completed = () => openVoting(session);
      maybeAutoplay(session);
    }
    target.classList.add('has-video');
    const disconnected = context.host && !roomIsReady();
    current.panel.querySelectorAll('[data-video-command="play"],[data-video-command="restart"],[data-video-command="skip"],[data-video-command="answer"]').forEach(button => {
      button.disabled = disconnected;
    });
    if (disconnected) {
      current.autoAttempted = true;
      current.video?.pause();
    }
    const waiting = context.host ? roomPublic.status === 'lobby' : !current.voting;
    if (context.host) {
      prepareHostControls(current);
      applyHostLayout(target, current, waiting, context.question.video.mode);
    } else target.dataset.videoLayout = current.layout || context.question.video.layout;
    target.classList.toggle('video-watching', waiting);
    target.classList.toggle('video-hide-question', waiting && context.question.video.mode === 'D');
    const reveal = context.host ? roomPublic.status === 'reveal' : answered;
    current.panel.querySelector('[data-video-command="answer"]').hidden = !reveal || !context.question.video.answer;
    current.panel.querySelector('[data-video-command="skip"]').hidden = !waiting;
    if (!context.host && !waiting && !answered) {
      soloDeadline ||= Date.now() + (context.question.seconds || 20) * 1000;
      clearInterval(clockId);
      const tick = () => {
        const left = Math.max(0, Math.ceil((soloDeadline - Date.now()) / 1000));
        const timer = document.getElementById('clock'); if (timer) timer.textContent = left + ' сек.';
        if (!left) { clearInterval(clockId); answered = true; timedOut = true; render(); }
      };
      tick(); if (!answered) clockId = setInterval(tick, 500);
    }
    preloadNext(context).catch(console.error);
  };
  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-video-command]');
    if (!button) return;
    const command = button.dataset.videoCommand;
    if (view === 'host' && !roomIsReady() && ['play', 'restart', 'skip', 'answer'].includes(command)) return;
    try {
      if (['preview', 'preview-answer', 'remove-answer'].includes(command)) {
        editing = readEditor(); const index = Number(button.dataset.index), q = editing.questions[index];
        if (command === 'remove-answer') { delete q.video.answer; render(); return; }
        validate(q); dispose(preview);
        const container = document.querySelector(`[data-video-preview="${index}"]`);
        container.innerHTML = mediaPanel();
        const config = command === 'preview-answer' ? { ...q.video, start: 0, end: q.video.answer.duration } : q.video;
        preview = await loadMedia(container.firstElementChild, config, command === 'preview-answer' ? q.video.answer : q.video.source);
        preview.panel.querySelectorAll('[data-video-command="skip"], [data-video-command="answer"], [data-video-command="layout"]').forEach(el => { el.hidden = true; });
        return;
      }
      const session = button.closest('.video-preview') ? preview : current;
      if (!session) return;
      if (command === 'pause') { session.video.pause(); message(session, 'Пауза'); }
      if (command === 'play' || command === 'restart') {
        if (await playSession(session, command === 'restart') && session === current && session.config.mode === 'B') await openVoting(session);
      }
      if (command === 'skip') { session.video.pause(); await openVoting(session); }
      if (command === 'fullscreen') await (session.panel.closest('.live-projector, .play-card, .video-preview') || session.panel).requestFullscreen();
      if (command === 'layout') {
        const target = session.panel.closest('.live-projector, .play-card');
        session.layout = target.dataset.videoLayout === 'split' ? 'full' : 'split';
        const context = questionContext();
        if (context?.host) applyHostLayout(target, session, roomPublic.status === 'lobby', context.question.video.mode);
        else target.dataset.videoLayout = session.layout;
      }
      if (command === 'answer') {
        const context = questionContext();
        if (!context || !(context.host ? roomPublic.status === 'reveal' : answered) || !context.question.video.answer) return;
        const controlsOpen = session.panel.querySelector('.cinema-video-tools')?.open;
        dispose(session);
        const oldPanel = session.panel; oldPanel.innerHTML = document.createRange().createContextualFragment(mediaPanel()).firstElementChild.innerHTML;
        const config = { ...context.question.video, start: 0, end: context.question.video.answer.duration };
        current = await loadMedia(oldPanel, config, context.question.video.answer);
        current.key = context.key; current.voting = true; current.panel.querySelector('[data-video-command="skip"]').hidden = true;
        if (context.host) {
          prepareHostControls(current, controlsOpen);
          applyHostLayout(oldPanel.closest('.live-projector'), current, false, context.question.video.mode);
        }
      }
    } catch (error) { toast(error.message || 'Не удалось выполнить действие с видео.'); }
  });
  // Prevent hidden solo answer buttons from accepting input before video finishes.
  const originalAnswer = answer;
  answer = function(index) { if (view === 'play' && isVideo(activeQuiz?.questions[gameIndex]) && !current?.voting) return; return originalAnswer(index); };
  window.addEventListener('pagehide', () => { dispose(current); dispose(preview); dispose(preloaded); });
})();
