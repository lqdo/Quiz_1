const STORE='kvizarium_quizzes_v1';
const colors=['cover-purple','cover-orange','cover-blue','cover-pink','cover-green','cover-dark'];
const defaultQuizIcon = '🎬';
let quizzes=load(), view='home', editing=null, activeQuiz=null, gameIndex=0, score=0, answered=false, timedOut=false, clockId=null, secondsLeft=0;
function load(){try{return JSON.parse(localStorage.getItem(STORE))||[]}catch{return []}}
function save(quiz) {
  if (quiz) {
    const index = quizzes.findIndex(item => item.id === quiz.id);
    if (index < 0) quizzes.unshift(quiz);
    else quizzes[index] = quiz;
  }
  localStorage.setItem(STORE, JSON.stringify(quizzes));
}
function esc(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function sampleQuiz(){return {id:crypto.randomUUID(),title:'Киновикторина: угадай фильм',description:'Проверьте, насколько хорошо вы знаете кино.',category:'Кино',icon:'🎬',questions:[{text:'Какой фильм получил первый в истории «Оскар» за лучший фильм?',options:['Крылья','Метрополис','Певец джаза','Рассвет'],correct:0,seconds:20,explanation:'В 1929 году награду получил фильм «Крылья». '},{text:'Как зовут волшебника из книг Дж. К. Роулинг?',options:['Фродо','Гарри Поттер','Перси Джексон','Артур Пендрагон'],correct:1,seconds:20,explanation:'Герой серии книг — Гарри Поттер.'},{text:'В каком городе разворачивается действие фильма «Мулен Руж!»?',options:['Лондон','Рим','Париж','Берлин'],correct:2,seconds:20,explanation:'Кабаре Мулен Руж находится в Париже.'}],created:Date.now()}}
if(!quizzes.length){quizzes=[sampleQuiz()];save()}
function setView(v){view=v;document.getElementById('crumb-current').textContent=({home:'Мои викторины',editor:'Редактор викторины',play:'Режим игры',join:'Войти в игру'})[v]||'Мои викторины';render()}
function render(){const root=document.getElementById('app');if(view==='home')root.innerHTML=homeHtml();if(view==='editor')root.innerHTML=editorHtml();if(view==='play')root.innerHTML=playHtml();if(view==='join')root.innerHTML=joinHtml();if(view==='play'&&activeQuiz&&gameIndex<activeQuiz.questions.length&&!answered)startClock()}
function homeHtml(){const total=quizzes.reduce((n,q)=>n+q.questions.length,0);return `<div class="welcome-row"><div><div class="eyebrow">КИНОТЕАТР «ЦЕНТРАЛЬНЫЙ»</div><h1 class="page-title">Добро пожаловать! 👋</h1><p class="subhead">Собирайте гостей кинотеатра на общую викторину.</p></div><button class="button primary" data-action="new"><span class="plus">＋</span>Создать викторину</button></div><div class="stats"><div class="stat-card"><div class="stat-icon">▤</div><div><strong>${quizzes.length}</strong><small>Мои викторины</small></div></div><div class="stat-card"><div class="stat-icon">☷</div><div><strong>${total}</strong><small>Всего вопросов</small></div></div></div><div class="section-heading"><h2>Мои викторины</h2></div><div class="quiz-grid">${quizzes.length?quizzes.map((q,i)=>quizCard(q,i)).join(''):`<div class="empty-state"><div class="big">✦</div><h3>Здесь появятся ваши викторины</h3><p>Создайте первую викторину, чтобы она появилась здесь.</p><button class="button primary" data-action="new">Создать первую викторину</button></div>`}</div>`}
function plural(n,a,b,c){return n%10===1&&n%100!==11?a:n%10>=2&&n%10<=4&&(n%100<12||n%100>14)?b:c}
function quizCard(q,i){return `<article class="quiz-card"><button type="button" class="quiz-delete" data-action="delete-quiz" data-id="${q.id}" title="Удалить викторину" aria-label="Удалить викторину «${esc(q.title)}»">×</button><div class="quiz-cover ${colors[i%colors.length]}" data-action="play" data-id="${q.id}">${coverImageHtml(q, 'card-cover-image') || `<span class="cover-icon">${esc(q.icon||defaultQuizIcon)}</span>`}<span class="cover-tag">${esc(q.category||'Моя викторина')}</span></div><div class="quiz-card-body"><h3 class="quiz-title" title="${esc(q.title)}">${esc(q.title)}</h3><div class="quiz-meta"><span>${q.questions.length} вопросов</span><span>Создано ${new Date(q.created||Date.now()).toLocaleDateString('ru-RU')}</span></div><div class="card-bottom"><span class="card-status">● Готова к игре</span><div class="card-actions"><button class="mini-action" data-action="edit" data-id="${q.id}">Изменить</button><button class="mini-action" data-action="play" data-id="${q.id}">Играть</button><button class="mini-action" data-action="share" data-id="${q.id}">QR-код</button></div></div></div></article>`}
let pendingCoverUpload = null;

function coverImageHtml(quiz, className) {
  const src = quiz.coverImage;
  if (typeof src !== 'string' || !/^data:image\/(?:jpeg|png|webp);base64,/i.test(src)) return '';
  return `<img class="${className}" src="${esc(src)}" alt="Обложка викторины">`;
}

function qrWithQuizCover(quiz, qrHtml) {
  const cover = coverImageHtml(quiz, 'qr-cover-image');
  return cover ? `<div class="quiz-qr-pair">${qrHtml}${cover}</div>` : qrHtml;
}

function coverPreviewHtml() {
  const cover = coverImageHtml(editing, 'editor-cover-image');
  const status = pendingCoverUpload ? '<span role="status">Подготавливаем обложку…</span>' : '';
  const remove = cover ? '<button type="button" class="button ghost small" data-action="remove-cover">Убрать обложку</button>' : '';
  return cover + status + remove;
}

function coverEditorHtml() {
  return `<div class="field quiz-cover-field">
    <label for="quiz-cover-file">Обложка викторины</label>
    <input type="file" id="quiz-cover-file" accept="image/*" aria-describedby="quiz-cover-hint">
    <small id="quiz-cover-hint" class="tip">Появится в списке викторин и рядом с QR-кодом.</small>
    <div id="quiz-cover-preview" class="quiz-cover-preview">${coverPreviewHtml()}</div>
  </div>`;
}

function refreshCoverPreview() {
  const preview = document.getElementById('quiz-cover-preview');
  if (preview) preview.innerHTML = coverPreviewHtml();
}

document.addEventListener('change', async event => {
  const input = event.target;
  if (input.id !== 'quiz-cover-file' || !input.files.length) return;
  const file = input.files[0];
  pendingCoverUpload = file;
  input.value = '';
  refreshCoverPreview();
  try {
    const image = await compressQuizPhoto(file, 100000, 'image/webp');
    if (pendingCoverUpload === file && view === 'editor') editing.coverImage = image;
  } catch (error) {
    if (pendingCoverUpload === file && view === 'editor') toast(error.message || 'Не удалось обработать обложку');
  } finally {
    if (pendingCoverUpload === file) {
      pendingCoverUpload = null;
      if (view === 'editor') refreshCoverPreview();
    }
  }
});

document.addEventListener('click', event => {
  if (!event.target.closest('[data-action="remove-cover"]')) return;
  pendingCoverUpload = null;
  delete editing.coverImage;
  refreshCoverPreview();
});

let selectedQuestionIndex = 0, editorSection = 'questions', savedEditorSnapshot = '', editorDragIndex = null, editorSaving = false;
function questionListHtml() {
  return editing.questions.map((question, index) => `<div class="editor-question-row ${editorSection === 'questions' && index === selectedQuestionIndex ? 'is-selected' : ''}" data-editor-row="${index}">
    <button type="button" class="question-drag-handle" draggable="true" data-editor-drag="${index}" aria-label="Переместить вопрос ${index + 1}" title="Перетащите вопрос выше или ниже. С клавиатуры — Alt + ↑ или ↓">✥</button>
    <button type="button" class="question-select" data-editor-command="select" data-index="${index}" aria-current="${editorSection === 'questions' && index === selectedQuestionIndex ? 'true' : 'false'}"><span class="question-list-number">${index + 1}</span><span class="question-list-title">${esc(question.text || 'Новый вопрос')}</span>${question.type === 'video' ? '<span class="question-video-badge" title="Видеовопрос">▶</span>' : ''}</button>
  </div>`).join('');
}
const quizThemeLabels = { site: 'Тема сайта', light: 'Светлая', dark: 'Тёмная', custom: 'Своя тема' };

function quizThemeFields(value) {
  const theme = CinemaQuizTheme.normalize(value);
  const defaults = CinemaQuizTheme.normalize({ mode: 'custom' });
  return `<div class="field"><label for="quiz-theme">Тема викторины</label>
    <select id="quiz-theme">${Object.entries(quizThemeLabels).map(([mode, label]) =>
      `<option value="${mode}" ${theme.mode === mode ? 'selected' : ''}>${label}</option>`).join('')}</select></div>
    <div id="quiz-theme-colors" class="quiz-theme-colors two-col" ${theme.mode === 'custom' ? '' : 'hidden'}>
      <div class="field"><label for="quiz-theme-background">Цвет фона</label><input type="color" id="quiz-theme-background" value="${theme.background ?? defaults.background}"></div>
      <div class="field"><label for="quiz-theme-accent">Цвет акцента</label><input type="color" id="quiz-theme-accent" value="${theme.accent ?? defaults.accent}"></div>
    </div>`;
}

document.addEventListener('change', event => {
  if (event.target.id !== 'quiz-theme') return;
  document.getElementById('quiz-theme-colors').hidden = event.target.value !== 'custom';
});

function editorHtml() {
  const q = editing;
  selectedQuestionIndex = Math.max(0, Math.min(selectedQuestionIndex, q.questions.length - 1));
  const settings = `<section class="editor-settings"><h2 class="panel-title">Настройки викторины</h2><div class="field"><label for="quiz-title">Название викторины *</label><input id="quiz-title" type="text" value="${esc(q.title || '')}" placeholder="Введите название" required maxlength="80"></div><div class="field"><label for="quiz-desc">Краткое описание</label><textarea id="quiz-desc" placeholder="О чём ваша игра?">${esc(q.description || '')}</textarea></div>${coverEditorHtml()}
    ${quizThemeFields(q.theme)}
    <div class="switch-row"><label for="shuffle">Перемешать вопросы</label><input id="shuffle" class="switch" type="checkbox" ${q.shuffle ? 'checked' : ''}></div>
    <div class="switch-row"><label for="show-explanation">Показывать объяснение</label><input id="show-explanation" class="switch" type="checkbox" ${q.showExplanation !== false ? 'checked' : ''}></div>
    <button class="button ghost" data-action="export-one">Экспортировать .json</button></section>`;
  return `<div class="quiz-editor"><div class="editor-heading"><div class="eyebrow">КОНСТРУКТОР ВИКТОРИНЫ</div><h1 class="page-title">${esc(q.title || 'Новая викторина')}</h1></div>
    <div class="quiz-editor-workspace"><aside class="editor-question-sidebar"><div class="editor-section-tabs"><button class="editor-section-tab ${editorSection === 'settings' ? 'active' : ''}" data-editor-command="settings" aria-pressed="${editorSection === 'settings'}">Настройки</button><button class="editor-section-tab ${editorSection === 'questions' ? 'active' : ''}" data-editor-command="questions" aria-pressed="${editorSection === 'questions'}">Вопросы <span>${q.questions.length}</span></button></div><div class="editor-question-list" aria-label="Список вопросов">${questionListHtml()}</div></aside>
    <section class="editor-question-panel" aria-label="Редактирование выбранного вопроса">${editorSection === 'settings' ? settings : q.questions.length ? questionHtml(q.questions[selectedQuestionIndex], selectedQuestionIndex) : '<div class="editor-empty"><h2>Добавьте первый вопрос</h2><p>Он появится в списке слева.</p></div>'}</section></div>
    <footer class="editor-footer"><button class="button ghost" data-editor-command="close">Закрыть</button><button class="button primary" data-action="save-quiz">Сохранить</button><button class="button secondary editor-add-question" data-action="add-question">＋ Добавить вопрос</button></footer></div>`;
}
function questionHtml(q,i){return `<div class="question-item" data-q-index="${i}"><div class="question-top"><span class="question-label">ВОПРОС ${i+1}</span><button class="question-remove" title="Удалить вопрос" data-action="remove-question" data-index="${i}">Удалить ×</button></div><div class="field question-text-field"><label>Текст вопроса<textarea data-q-text="${i}" placeholder="Введите текст вопроса" rows="4">${esc(q.text)}</textarea></label></div><div class="field"><label>Варианты ответа <span style="color:#818496;font-weight:400">— отметьте правильный</span></label><div class="option-list">${q.options.map((o,j)=>`<div class="option-row"><input type="radio" name="correct-${i}" data-correct="${i}" value="${j}" ${q.correct===j?'checked':''} aria-label="Правильный ответ"><input type="text" data-option="${i}-${j}" value="${esc(o)}" placeholder="Вариант ${j+1}"><button class="question-remove" data-action="remove-option" data-q="${i}" data-o="${j}" title="Удалить">×</button></div>`).join('')}</div><button class="add-option" data-action="add-option" data-index="${i}">＋ Добавить вариант ответа</button></div><div class="two-col"><div class="field"><label>Время на ответ (сек.)</label><input type="number" min="5" max="180" data-seconds="${i}" value="${q.seconds||20}"></div><div class="field"><label>Пояснение (необязательно)</label><input data-explanation="${i}" value="${esc(q.explanation||'')}" placeholder="Почему этот ответ верный?"></div></div></div>`}
function readEditor() {
  const questions = structuredClone(editing.questions);
  document.querySelectorAll('.question-item').forEach(element => {
    const index = Number(element.dataset.qIndex);
    const options = [...element.querySelectorAll(`[data-option^="${index}-"]`)].map(input => input.value.trim());
    questions[index] = { ...questions[index], text: element.querySelector(`[data-q-text="${index}"]`)?.value.trim() || '', options, correct: Number(element.querySelector(`[data-correct="${index}"]:checked`)?.value ?? 0), seconds: Number(element.querySelector(`[data-seconds="${index}"]`)?.value || 20), explanation: element.querySelector(`[data-explanation="${index}"]`)?.value.trim() || '' };
  });
  const themeSelect = document.getElementById('quiz-theme');
  const theme = CinemaQuizTheme.normalize(themeSelect ? {
    mode: themeSelect.value,
    accent: document.getElementById('quiz-theme-accent').value,
    background: document.getElementById('quiz-theme-background').value
  } : editing.theme);
  return { ...editing, id: editing.id || crypto.randomUUID(), title: (document.getElementById('quiz-title')?.value ?? editing.title ?? '').trim(), description: document.getElementById('quiz-desc')?.value.trim() ?? editing.description ?? '', category: editing.category || 'Общие знания', icon: editing.icon || defaultQuizIcon, shuffle: document.getElementById('shuffle')?.checked ?? editing.shuffle ?? false, showExplanation: document.getElementById('show-explanation')?.checked ?? (editing.showExplanation !== false), theme, questions, created: editing.created || Date.now() };
}
function startEdit(id=null){pendingCoverUpload=null;selectedQuestionIndex=0;editorSection=id?'questions':'settings';editing=id?structuredClone(quizzes.find(q=>q.id===id)): {id:crypto.randomUUID(),title:'',description:'',category:'Общие знания',icon:defaultQuizIcon,questions:[{text:'',options:['','','',''],correct:0,seconds:20,explanation:''}],created:Date.now()};setView('editor');savedEditorSnapshot=JSON.stringify(readEditor())}
function editorMediaBusy() {
  if (editorSaving) { toast('Подождите, викторина сохраняется'); return true; }
  if (pendingCoverUpload || document.querySelector('[data-image-file][data-processing="1"]') || window.CinemaQuizVideo?.isUploading()) { toast('Подождите, медиафайл ещё обрабатывается'); return true; }
  return false;
}
function scrollSelectedEditorQuestion() {
  const list = document.querySelector('.editor-question-list'), row = list?.querySelector('.is-selected');
  if (!row) return;
  const listBounds = list.getBoundingClientRect(), rowBounds = row.getBoundingClientRect();
  if (rowBounds.top < listBounds.top) list.scrollTop -= listBounds.top - rowBounds.top;
  else if (rowBounds.bottom > listBounds.bottom) list.scrollTop += rowBounds.bottom - listBounds.bottom;
}
document.addEventListener('click', event => {
  if (view === 'editor' && event.target.closest('[data-action="add-option"], [data-action="remove-option"]') && editorMediaBusy()) { event.preventDefault(); event.stopImmediatePropagation(); }
}, true);
document.addEventListener('change', event => {
  if (view !== 'editor' || !event.target.matches('[data-video-type]') || !editorMediaBusy()) return;
  event.target.value = editing.questions[Number(event.target.dataset.videoType)]?.type === 'video' ? 'video' : 'text';
  event.stopImmediatePropagation();
}, true);
function addEditorQuestion() {
  if (editorMediaBusy()) return;
  editing = readEditor();
  editing.questions.push({ text: '', options: ['', '', '', ''], correct: 0, seconds: 20, explanation: '' });
  selectedQuestionIndex = editing.questions.length - 1; editorSection = 'questions'; render();
}
function removeEditorQuestion(index) {
  if (editorMediaBusy()) return;
  editing = readEditor(); editing.questions.splice(index, 1);
  if (selectedQuestionIndex > index) selectedQuestionIndex--;
  selectedQuestionIndex = Math.max(0, Math.min(selectedQuestionIndex, editing.questions.length - 1)); render();
}
function moveEditorQuestion(from, to) {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= editing.questions.length || to >= editing.questions.length || from === to || editorMediaBusy()) return;
  const draft = readEditor(), selected = draft.questions[selectedQuestionIndex];
  draft.questions.splice(to, 0, draft.questions.splice(from, 1)[0]);
  selectedQuestionIndex = draft.questions.indexOf(selected); editing = draft; render();
}
document.addEventListener('click', event => {
  const button = event.target.closest('[data-editor-command]');
  if (!button || view !== 'editor' || editorMediaBusy()) return;
  const command = button.dataset.editorCommand;
  const draft = readEditor();
  if (command === 'close') {
    if (JSON.stringify(draft) !== savedEditorSnapshot && !confirm('Есть несохранённые изменения. Закрыть редактор без сохранения?')) return;
    setView('home'); return;
  }
  editing = draft;
  if (command === 'select') selectedQuestionIndex = Number(button.dataset.index);
  editorSection = command === 'settings' ? 'settings' : 'questions'; render();
});
document.addEventListener('input', event => {
  if (!event.target.matches('[data-q-text]')) return;
  const index = Number(event.target.dataset.qText), label = document.querySelector(`[data-editor-row="${index}"] .question-list-title`);
  if (label) label.textContent = event.target.value.trim() || 'Новый вопрос';
});
document.addEventListener('dragstart', event => {
  const handle = event.target.closest('[data-editor-drag]');
  if (!handle) return;
  if (editorMediaBusy()) { event.preventDefault(); return; }
  editorDragIndex = Number(handle.dataset.editorDrag);
  event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', String(editorDragIndex));
});
document.addEventListener('dragover', event => {
  const row = event.target.closest('[data-editor-row]');
  if (editorDragIndex === null || !row) return;
  event.preventDefault(); event.dataTransfer.dropEffect = 'move';
  editorTouchTarget(event);
});
document.addEventListener('drop', event => {
  const row = event.target.closest('[data-editor-row]');
  if (editorDragIndex === null || !row) return;
  event.preventDefault(); const from = editorDragIndex; editorDragIndex = null;
  moveEditorQuestion(from, Number(row.dataset.editorRow));
});
document.addEventListener('dragend', () => { editorDragIndex = null; document.querySelectorAll('.editor-question-row.drop-target').forEach(element => element.classList.remove('drop-target')); });
function editorTouchTarget(event) {
  const row = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-editor-row]');
  document.querySelectorAll('.editor-question-row.drop-target').forEach(element => element.classList.remove('drop-target'));
  row?.classList.add('drop-target');
  const list = row?.closest('.editor-question-list');
  if (list) { const bounds = list.getBoundingClientRect(); if (event.clientY < bounds.top + 32) list.scrollTop -= 20; else if (event.clientY > bounds.bottom - 32) list.scrollTop += 20; }
  return row;
}
document.addEventListener('pointerdown', event => {
  const handle = event.target.closest('[data-editor-drag]');
  if (event.pointerType !== 'touch' || !handle || editorMediaBusy()) return;
  editorDragIndex = Number(handle.dataset.editorDrag); handle.setPointerCapture(event.pointerId);
});
document.addEventListener('pointermove', event => {
  if (event.pointerType === 'touch' && editorDragIndex !== null) { event.preventDefault(); editorTouchTarget(event); }
});
document.addEventListener('pointerup', event => {
  if (event.pointerType !== 'touch' || editorDragIndex === null) return;
  const row = editorTouchTarget(event), from = editorDragIndex; editorDragIndex = null;
  if (row) moveEditorQuestion(from, Number(row.dataset.editorRow));
  document.querySelectorAll('.editor-question-row.drop-target').forEach(element => element.classList.remove('drop-target'));
});
document.addEventListener('pointercancel', event => { if (event.pointerType !== 'touch') return; editorDragIndex = null; document.querySelectorAll('.editor-question-row.drop-target').forEach(element => element.classList.remove('drop-target')); });
document.addEventListener('keydown', event => {
  const handle = event.target.closest('[data-editor-drag]');
  if (!handle || !event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
  event.preventDefault(); const from = Number(handle.dataset.editorDrag), to = from + (event.key === 'ArrowUp' ? -1 : 1);
  moveEditorQuestion(from, to); document.querySelector(`[data-editor-drag="${to}"]`)?.focus();
});
async function saveQuiz() {
  if (editorSaving) return;
  const q = readEditor();
  if (!q.title) {
    editing = q;
    if (editorSection !== 'settings') {
      editorSection = 'settings';
      render();
    }
    document.getElementById('quiz-title')?.focus();
    toast('Добавьте название викторины');
    return;
  }
  if(!q.questions.length){toast('Добавьте хотя бы один вопрос');return}for(let i=0;i<q.questions.length;i++){if(!q.questions[i].text||q.questions[i].options.filter(Boolean).length<2){toast(`Заполните вопрос ${i+1} и добавьте минимум два ответа`);return}if(q.questions[i].options[q.questions[i].correct]===''){toast(`Отметьте заполненный правильный ответ в вопросе ${i+1}`);return}}
  const button = document.querySelector('[data-action="save-quiz"]');
  if (button?.disabled) return;
  if (button) button.disabled = true;
  editorSaving = true;
  try {
    await save(q);
    if (!button || button.isConnected) {
      editing = q;
      savedEditorSnapshot = JSON.stringify(q);
      const heading = document.querySelector('.editor-heading .page-title');
      if (heading) heading.textContent = q.title;
    }
    toast('Викторина сохранена');
  } catch (error) {
    console.error(error);
    const tooLarge = error.name === 'QuotaExceededError' || /too large|maximum.*size|exceed.*size|longer than/i.test(error.message || '');
    toast(tooLarge ? 'Недостаточно места для викторины. Уменьшите одно из изображений.' : 'Не удалось сохранить викторину. Попробуйте ещё раз.');
  } finally {
    editorSaving = false;
    if (button) button.disabled = false;
  }
}
function playStart(id,source=null){clearInterval(clockId);const found=source||quizzes.find(q=>q.id===id);if(!found){toast('Эта викторина не найдена');return}activeQuiz=structuredClone(found);if(activeQuiz.shuffle)activeQuiz.questions.sort(()=>Math.random()-.5);gameIndex=0;score=0;answered=false;timedOut=false;setView('play')}
function playHtml(){if(!activeQuiz)return homeHtml();if(gameIndex>=activeQuiz.questions.length)return `<div class="play-wrap"><div class="play-card result-card"><div class="result-emoji">${score===activeQuiz.questions.length?'🏆':'🎉'}</div><h2>Игра завершена!</h2><p>${esc(activeQuiz.title)}</p><div class="result-score">${score} / ${activeQuiz.questions.length}</div><p>Правильных ответов: ${score} из ${activeQuiz.questions.length}</p><button class="button primary" data-action="home">К моим викторинам</button> <button class="button secondary" data-action="replay" data-id="${activeQuiz.id}">Сыграть ещё раз</button></div></div>`;const q=activeQuiz.questions[gameIndex];return `<div class="play-wrap"><div class="play-top"><div><div class="eyebrow">${esc(activeQuiz.category||'ВИКТОРИНА')}</div><h1 class="page-title" style="font-size:22px;margin-top:5px">${esc(activeQuiz.title)}</h1></div><button class="button ghost" data-action="home">Выйти</button></div><div class="play-progress"><span style="width:${gameIndex/activeQuiz.questions.length*100}%"></span></div><div class="play-card"><div class="play-counter">ВОПРОС ${gameIndex+1} ИЗ ${activeQuiz.questions.length}<span id="clock" style="float:right;color:#c0b5ff">${q.seconds||20} сек.</span></div><h2 class="play-question">${esc(q.text)}</h2><div class="play-options">${q.options.map((o,i)=>o?`<button class="answer-option ${answered&&i===q.correct?'correct':''}" data-action="answer" data-index="${i}" ${answered?'disabled':''}>${esc(o)}</button>`:'').join('')}</div>${answered?`<div class="feedback"><b>${timedOut?'Время вышло!': 'Ответ принят!'}</b>${activeQuiz.showExplanation&&q.explanation?`<br>${esc(q.explanation)}`:''}</div><button class="button primary" style="margin-top:17px" data-action="next">${gameIndex===activeQuiz.questions.length-1?'Показать результат':'Следующий вопрос →'}</button>`:''}</div></div>`}
function answer(idx){if(answered)return;clearInterval(clockId);answered=true;timedOut=false;const q=activeQuiz.questions[gameIndex];if(idx===q.correct)score++;render();const buttons=[...document.querySelectorAll('.answer-option')];if(idx!==q.correct)buttons[idx]?.classList.add('wrong');const fb=document.querySelector('.feedback');if(fb)fb.innerHTML=`<b>${idx===q.correct?'Верно! ✨':'Почти!'}</b>${activeQuiz.showExplanation&&q.explanation?`<br>${esc(q.explanation)}`:''}`}
function startClock(){clearInterval(clockId);const q=activeQuiz.questions[gameIndex];secondsLeft=Number(q.seconds)||20;const tick=()=>{const el=document.getElementById('clock');if(el)el.textContent=`${secondsLeft} сек.`;if(secondsLeft<=0){clearInterval(clockId);if(!answered){answered=true;timedOut=true;render()}return}secondsLeft--};tick();clockId=setInterval(tick,1000)}
function joinHtml(){return `<div class="play-wrap"><div class="eyebrow">ПОДКЛЮЧИТЬСЯ К ИГРЕ</div><h1 class="page-title">Войти в игру</h1><p class="subhead" style="margin-bottom:23px">Введите код, который сообщил ведущий.</p><div class="panel"><div class="field"><label>Код игры</label><input id="room-code" placeholder="Например, 482 193" maxlength="8"></div><div class="field"><label>Ваше имя</label><input id="player-name" placeholder="Как вас представить ведущему?" maxlength="24"></div><button class="button primary" style="width:100%" data-action="join-game">Продолжить →</button><p class="tip" style="margin:14px 0 0">Для сетевой игры нужно подключить облачную базу данных. В этой версии доступен локальный режим игры.</p></div></div>`}
function openModal(html) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-backdrop"><div class="modal">${html}</div></div>`;

  const backdrop = root.firstElementChild;
  backdrop.addEventListener('click', event => {
    if (event.target === backdrop) closeModal();
  });
}

function closeModal() {
  document.getElementById('modal-root').replaceChildren();
}
function confirmDeleteQuiz(id){const quiz=quizzes.find(item=>item.id===id);if(!quiz){toast('Эта викторина не найдена');return}openModal(`<h2>Удалить викторину?</h2><p>Викторина «${esc(quiz.title)}» будет удалена из списка. Это действие нельзя отменить.</p><div class="modal-actions"><button class="button ghost" data-action="close-modal">Отмена</button><button class="button danger" data-action="confirm-delete-quiz" data-id="${esc(id)}">Удалить</button></div>`)}
function deleteQuiz(id){const index=quizzes.findIndex(item=>item.id===id);if(index<0){closeModal();toast('Эта викторина не найдена');return}quizzes.splice(index,1);localStorage.setItem(STORE,JSON.stringify(quizzes));closeModal();render();toast('Викторина удалена')}
function toast(s){const t=document.getElementById('toast');t.textContent=s;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2300)}
document.addEventListener('click',e=>{const el=e.target.closest('[data-action]');if(!el)return;const a=el.dataset.action;const id=el.dataset.id;if(a==='home')setView('home');if(a==='new')startEdit();if(a==='edit')startEdit(id);if(a==='play')playStart(id);if(a==='share')shareQuiz(id);if(a==='delete-quiz')confirmDeleteQuiz(id);if(a==='confirm-delete-quiz'){el.disabled=true;deleteQuiz(id)}if(a==='copy-link'){const input=document.getElementById('share-link');if(input)navigator.clipboard?.writeText(input.value).then(()=>toast('Ссылка скопирована')).catch(()=>{input.select();document.execCommand('copy');toast('Ссылка скопирована')})}if(a==='download-qr'){const canvas=document.querySelector('#qr-stage canvas'),img=document.querySelector('#qr-stage img');const src=canvas?.toDataURL('image/png')||img?.src;if(src){const link=document.createElement('a');link.href=src;link.download='qr-viktorina.png';link.click()}else toast('QR-код пока не готов')}if(a==='save-quiz')saveQuiz();if(a==='add-question')addEditorQuestion();if(a==='remove-question')removeEditorQuestion(Number(el.dataset.index));if(a==='add-option'){const q=readEditor();q.questions[Number(el.dataset.index)].options.push('');editing=q;setView('editor')}if(a==='remove-option'){const q=readEditor();const qi=Number(el.dataset.q),oi=Number(el.dataset.o);if(q.questions[qi].options.length<=2){toast('Нужно оставить хотя бы два ответа');return}q.questions[qi].options.splice(oi,1);if(q.questions[qi].correct===oi)q.questions[qi].correct=0;else if(q.questions[qi].correct>oi)q.questions[qi].correct--;editing=q;setView('editor')}if(a==='next'){gameIndex++;answered=false;render()}if(a==='answer')answer(Number(el.dataset.index));if(a==='replay')playStart(id);if(a==='join')setView('join');if(a==='menu')document.getElementById('sidebar').classList.toggle('open');if(a==='close-modal')closeModal();if(a==='export-one')exportQuiz(readEditor());if(a==='export-all')exportAll();if(a==='import')document.getElementById('import-file').click();if(a==='join-game')toast('Сетевые комнаты подключаются после настройки облака')});
document.addEventListener('change',e=>{if(e.target.id==='import-file')importFile(e.target.files[0])});
function exportQuiz(q){download(`${slug(q.title)||'viktorina'}.json`,JSON.stringify(q,null,2),'application/json');toast('Файл викторины скачан')}
function exportAll(){download('moi-viktoriny.json',JSON.stringify(quizzes,null,2),'application/json');toast('Экспорт готов')}
function download(name,data,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type}));a.download=name;a.click();URL.revokeObjectURL(a.href)}
function slug(s){return s.toLowerCase().replace(/[^a-zа-яё0-9]+/gi,'-').replace(/^-|-$/g,'')}
function importFile(file){if(!file)return;const reader=new FileReader();reader.onload=()=>{try{const data=JSON.parse(reader.result),items=Array.isArray(data)?data:[data];const valid=items.filter(q=>q&&q.title&&Array.isArray(q.questions));if(!valid.length)throw 0;valid.forEach(q=>{if(!q.id)q.id=crypto.randomUUID();quizzes.unshift(q)});save();setView('home');toast(`Импортировано викторин: ${valid.length}`)}catch{toast('Не удалось прочитать файл викторины')}};reader.readAsText(file)}
document.addEventListener('click',e=>{if(e.target.id==='import-file')return});
function addDataTools(){const nav=document.querySelector('.nav');const b=document.createElement('button');b.className='nav-item';b.innerHTML='<span class="nav-icon">⇩</span>Импорт / экспорт';b.onclick=()=>openModal(`<h2>Перенос викторин</h2><p>Скачайте резервную копию всех своих викторин или загрузите файл .json, созданный в этом конструкторе.</p><input id="import-file" type="file" accept=".json,application/json" hidden><div class="modal-actions"><button class="button ghost" data-action="close-modal">Закрыть</button><button class="button secondary" data-action="import">Импортировать</button><button class="button primary" data-action="export-all">Скачать копию</button></div>`);nav.appendChild(b)}
function bytesToBase64Url(bytes){let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
function base64UrlToBytes(token){const base=token.replace(/-/g,'+').replace(/_/g,'/');const raw=atob(base+'='.repeat((4-base.length%4)%4));return Uint8Array.from(raw,c=>c.charCodeAt(0))}
async function encodeQuiz(q){const bytes=new TextEncoder().encode(JSON.stringify(q));if('CompressionStream'in window){try{const stream=new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));return 'g'+bytesToBase64Url(new Uint8Array(await new Response(stream).arrayBuffer()))}catch{}}return 'p'+bytesToBase64Url(bytes)}
async function decodeQuiz(token){const mode=token[0],bytes=base64UrlToBytes(token.slice(1));let payload=bytes;if(mode==='g'&&'DecompressionStream'in window){const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));payload=new Uint8Array(await new Response(stream).arrayBuffer())}return JSON.parse(new TextDecoder().decode(payload))}
async function makeShareLink(quiz) {
  const { coverImage, ...playableQuiz } = quiz;
  const url = new URL(location.href);
  url.hash = 'qz=' + await encodeQuiz(playableQuiz);
  return url.href;
}
async function shareQuiz(id){const q=quizzes.find(x=>x.id===id);if(!q)return;openModal(`<h2>Поделиться викториной</h2><p>Покажите QR-код игрокам. После сканирования викторина откроется на их телефонах.</p>${qrWithQuizCover(q, '<div id="qr-stage" class="qr-stage">Готовим QR-код…</div>')}<div class="field" style="margin:12px 0 0"><label>Ссылка на викторину</label><input id="share-link" class="share-link" readonly value="Создаём ссылку…"></div><div class="share-copy-row"><button class="button secondary" data-action="copy-link">Скопировать ссылку</button><button class="button primary" data-action="download-qr">Скачать QR-код</button></div><p class="tip qr-hint">Игроки проходят викторину каждый со своего устройства. Общий игровой экран и синхронные результаты требуют облачного режима.</p>`);try{const url=await makeShareLink(q);const input=document.getElementById('share-link');if(!input)return;input.value=url;const target=document.getElementById('qr-stage');target.innerHTML='';if(window.QRCode)new QRCode(target,{text:url,width:250,height:250,colorDark:'#151722',colorLight:'#f8f8fb',correctLevel:QRCode.CorrectLevel.M});else target.textContent='Не удалось загрузить генератор QR. Скопируйте ссылку ниже.'}catch{const target=document.getElementById('qr-stage');if(target)target.textContent='Не удалось сформировать ссылку'} }
async function openSharedQuiz(){const token=new URLSearchParams(location.hash.slice(1)).get('qz');if(!token)return;try{const q=await decodeQuiz(token);if(!q?.title||!Array.isArray(q.questions)||!q.questions.length)throw 0;history.replaceState(null,'',location.pathname+location.search);playStart(q.id,q)}catch{toast('Ссылка на викторину повреждена или не поддерживается')}}


// Realtime host/player rooms. Firebase credentials are entered once in Settings.
var firebaseApp=null,firebaseAuth=null,firebaseDb=null,firebaseStore=null,currentUser=null,liveRoom=null,roomPublic=null,roomPlayers={},roomAnswers={},roomRefs=[],liveClock=null,autoRevealed='',autoRevealRetryAt=0,revealingIdx=null;
// The display uses the host's monotonic clock. Firestore enforces the voting deadline.
const hostClockOrigin = Date.now() - performance.now();

function render(){const root=document.getElementById('app');if(view==='home')root.innerHTML=homeHtml();if(view==='editor'){root.innerHTML=editorHtml();scrollSelectedEditorQuestion();}if(view==='play')root.innerHTML=playHtml();if(view==='join')root.innerHTML=joinHtml();if(view==='host'){const screen=document.querySelector('.live-projector');if(screen&&document.fullscreenElement===screen){const template=document.createElement('template');template.innerHTML=hostHtml();const nextScreen=template.content.querySelector('.live-projector');screen.className=nextScreen.className;delete screen.dataset.videoLayout;screen.replaceChildren(...nextScreen.childNodes)}else root.innerHTML=hostHtml();}if(view==='player')root.innerHTML=playerHtml();if(view==='settings')root.innerHTML=settingsHtml();if(view==='play'&&activeQuiz&&gameIndex<activeQuiz.questions.length&&!answered)startClock();if(view==='host')startHostClock();if(view==='player')startPlayerClock();applyCurrentQuizTheme()}
function setView(v){view=v;document.getElementById('crumb-current').textContent=({home:'Мои викторины',editor:'Редактор викторины',play:'Одиночная игра',join:'Подключиться к игре',host:'Экран ведущего',player:'Игра на телефоне',settings:'Настройки подключения'})[v]||'Мои викторины';render()}
function quizCard(q,i){return `<article class="quiz-card"><button type="button" class="quiz-delete" data-action="delete-quiz" data-id="${q.id}" title="Удалить викторину" aria-label="Удалить викторину «${esc(q.title)}»">×</button><div class="quiz-cover ${colors[i%colors.length]}" data-action="play" data-id="${q.id}">${coverImageHtml(q, 'card-cover-image') || `<span class="cover-icon">${esc(q.icon||defaultQuizIcon)}</span>`}<span class="cover-tag">${esc(q.category||'Моя викторина')}</span></div><div class="quiz-card-body"><h3 class="quiz-title" title="${esc(q.title)}">${esc(q.title)}</h3><div class="quiz-meta"><span>${q.questions.length} вопросов</span><span>Создано ${new Date(q.created||Date.now()).toLocaleDateString('ru-RU')}</span></div><div class="card-bottom"><span class="card-status">● Готова к игре</span><div class="card-actions"><button class="mini-action" data-action="edit" data-id="${q.id}">Изменить</button><button class="mini-action" data-action="play" data-id="${q.id}">Играть отдельно</button><button class="mini-action" data-action="host-game" data-id="${q.id}">Запустить зал</button></div></div></div></article>`}
function settingsHtml(){const raw=localStorage.getItem('kviz_firebase_config')||'';return `<button class="back-link" data-action="home">← Мои викторины</button><div class="eyebrow">НАСТРОЙКА ОДИН РАЗ</div><h1 class="page-title">Подключение онлайн-игр</h1><p class="subhead" style="margin-bottom:20px">Вставьте конфигурацию веб-приложения Firebase. Инструкция и правила базы есть в README.</p><div class="panel" style="max-width:760px"><div class="field"><label>Firebase Web App config (JSON)</label><textarea id="firebase-config" style="min-height:180px" placeholder='{"apiKey":"…","authDomain":"…","databaseURL":"https://…-default-rtdb…","projectId":"…","appId":"…"}'>${esc(raw)}</textarea></div><div class="editor-tools"><button class="button primary" data-action="save-firebase">Сохранить и подключить</button><button class="button ghost" data-action="show-firebase-help">Где взять настройки?</button></div><p class="tip" style="margin-top:14px">Публичный Firebase web config не является паролем. Защиту данных обеспечивают правила Realtime Database из инструкции.</p></div>`}
function liveError(e){console.error(e);let m=e?.message||String(e);if(e?.code==='PERMISSION_DENIED')m='Firebase запретил доступ. Проверьте правила Realtime Database из README.';else if(e?.code?.includes('auth'))m='Не удалось войти анонимно. Включите Anonymous в Authentication → Sign-in method.';toast(m)}
async function ensureFirebase(){const cfg=JSON.parse(localStorage.getItem('kviz_firebase_config')||'null');if(!cfg)throw new Error('Сначала откройте Настройки и добавьте Firebase Web App config.');if(!window.firebase)throw new Error('Не загрузились библиотеки Firebase. Проверьте интернет-подключение.');if(!firebaseApp){firebaseApp=firebase.apps.length?firebase.app():firebase.initializeApp(cfg);firebaseAuth=firebase.auth();firebaseDb=firebase.database();}if(!currentUser){const cred=await firebaseAuth.signInAnonymously();currentUser=cred.user;}return currentUser}
function detachRoom(){if(liveClock)clearInterval(liveClock);roomRefs.forEach(r=>r.ref.off('value',r.fn));roomRefs=[];liveRoom=null;roomPublic=null;roomPlayers={};roomAnswers={};}
function watchRef(ref,fn){ref.on('value',fn,e=>liveError(e));roomRefs.push({ref,fn})}
async function createLiveRoom(id){try{const user=await ensureFirebase();const quiz=quizzes.find(q=>q.id===id);if(!quiz)throw new Error('Викторина не найдена.');let code,ref;for(let i=0;i<8;i++){code=String(Math.floor(100000+Math.random()*900000));ref=firebaseDb.ref('rooms/'+code);if(!(await ref.child('hostUid').once('value')).exists())break;code=null;}if(!code)throw new Error('Не удалось подобрать свободный код. Попробуйте ещё раз.');await ref.child('hostUid').set(user.uid);await ref.child('public').set({title:quiz.title,status:'lobby',idx:-1,total:quiz.questions.length,updatedAt:Date.now()});const hostQuiz=structuredClone(quiz);if(hostQuiz.shuffle)hostQuiz.questions.sort(()=>Math.random()-.5);localStorage.setItem('kviz_host_'+code,JSON.stringify(hostQuiz));liveRoom={code,role:'host',uid:user.uid,quiz:hostQuiz};roomPublic={title:quiz.title,status:'lobby',idx:-1,total:quiz.questions.length};roomPlayers={};roomAnswers={};location.hash='host='+code;watchHostRoom();setView('host')}catch(e){liveError(e)}}
function watchHostRoom(){if(!liveRoom)return;detachListenersOnly();const code=liveRoom.code,base=firebaseDb.ref('rooms/'+code);watchRef(base.child('public'),s=>{roomPublic=s.val();render()});watchRef(base.child('players'),s=>{roomPlayers=s.val()||{};render()});watchRef(base.child('answers'),s=>{roomAnswers=s.val()||{}})}
function detachListenersOnly(){if(liveClock)clearInterval(liveClock);roomRefs.forEach(r=>r.ref.off('value',r.fn));roomRefs=[]}
function hostHtml(){if(!liveRoom||!roomPublic)return `<div class="panel">Подключаем игру…</div>`;const code=liveRoom.code,players=Object.values(roomPlayers),status=roomPublic.status;let body='';if(status==='lobby')body=`<div class="live-lobby">${qrWithQuizCover(liveRoom.quiz, '<div class="qr-stage" id="room-qr">Загрузка QR-кода…</div>')}<div class="room-code-box"><small>КОД ИГРЫ</small><strong>${code}</strong><p>Зрители сканируют QR-код и вводят никнейм на телефоне.</p><div class="connected-count">${players.length} ${plural(players.length,'игрок подключён','игрока подключено','игроков подключено')}</div><div class="player-pills">${players.map(p=>`<span>${esc(p.nickname||'Игрок')}</span>`).join('')||'<span>Ожидаем участников…</span>'}</div><button class="button primary" data-action="live-start" ${players.length?'':'disabled'}>Начать викторину</button></div></div>`;else if(status==='question')body=`<div class="projector-question"><div class="projector-kicker">ВОПРОС ${roomPublic.idx+1} ИЗ ${roomPublic.total}</div><div class="projector-timer" id="host-timer">—</div><h2>${esc(roomPublic.question||'')}</h2><div class="projector-options">${(roomPublic.options||[]).map((x,i)=>`<div class="projector-option"><b>${String.fromCharCode(65+i)}</b>${esc(x)}</div>`).join('')}</div><p class="tip">Игроки отвечают на телефонах · ответили: ${Object.values(roomAnswers).filter(a=>a&&a[roomPublic.idx]!=null).length}</p><button class="button primary" data-action="live-reveal">Показать ответы</button></div>`;else if(status==='reveal')body=`<div class="projector-question"><div class="projector-kicker">ОТВЕТ</div><h2>${esc(roomPublic.question||'')}</h2><div class="projector-options">${(roomPublic.options||[]).map((x,i)=>`<div class="projector-option ${i===roomPublic.correctIndex?'is-correct':''}"><b>${String.fromCharCode(65+i)}</b>${esc(x)} ${i===roomPublic.correctIndex?'✓':''}</div>`).join('')}</div><h3>Таблица лидеров</h3>${leaderboardHtml()}<div class="editor-tools"><button class="button primary" data-action="live-next">${roomPublic.idx+1>=roomPublic.total?'Завершить игру':'Следующий вопрос →'}</button>${roomPublic.idx+1<roomPublic.total?'<button class="button ghost" data-action="live-finish">Закончить игру</button>':''}</div></div>`;else body=`<div class="projector-question"><div class="result-emoji">🏆</div><h2>${status==='finished'?'Игра завершена':'Комната закрыта'}</h2><h3>Итоговая таблица</h3>${leaderboardHtml()}<button class="button secondary" data-action="home">К моим викторинам</button></div>`;return `<div class="live-head"><div><div class="eyebrow">ТРАНСЛЯЦИЯ НА ЭКРАНЕ</div><h1 class="page-title">${esc(roomPublic.title)}</h1></div><div class="room-badge">КОД <b>${code}</b></div></div><div class="live-projector panel">${body}</div><div class="live-host-footer"><span>Подключено: ${players.length}</span><div><button class="button secondary" data-action="fullscreen">На весь экран</button> <button class="button ghost" data-action="leave-live">Выйти из комнаты</button></div></div>`}
function leaderboardHtml(){const list=Object.values(roomPlayers).sort((a,b)=>(b.score||0)-(a.score||0));return `<div class="leaderboard">${list.length?list.map((p,i)=>`<div class="leader-row"><span class="leader-rank">${i+1}</span><b>${esc(p.nickname||'Игрок')}</b><strong>${p.score||0}</strong></div>`).join(''):'<p class="tip">Пока нет игроков</p>'}</div>`}
function startHostClock(){if(liveClock)clearInterval(liveClock);if(view!=='host'||!roomPublic)return;if(roomPublic.status==='lobby'){const code=liveRoom.code,target=document.getElementById('room-qr');if(target&&window.QRCode){target.innerHTML='';new QRCode(target,{text:roomJoinUrl(code),width:250,height:250,correctLevel:QRCode.CorrectLevel.M})}return}if(roomPublic.status!=='question')return;const tick=()=>{if(!roomPublic||roomPublic.status!=='question')return;const left=Math.max(0,Math.ceil((roomPublic.deadline-hostClockOrigin-performance.now())/1000));const el=document.getElementById('host-timer');if(el)el.textContent=left+' сек.';if((roomPublic.votingClosed||left===0)&&performance.now()>=autoRevealRetryAt){autoRevealRetryAt=performance.now()+2000;revealLiveQuestion(true)}};tick();liveClock=setInterval(tick,500)}
function liveQuestionData(i){const q=liveRoom.quiz.questions[i];return {status:'question',idx:i,total:liveRoom.quiz.questions.length,title:liveRoom.quiz.title,question:q.text,options:q.options,seconds:q.seconds||20,deadline:Date.now()+(q.seconds||20)*1000,correctIndex:null}}
async function startLiveQuestion(i){const ref=firebaseDb.ref('rooms/'+liveRoom.code+'/public');await ref.update(liveQuestionData(i));roomAnswers={};autoRevealed='';revealingIdx=null}
async function revealLiveQuestion(){if(!liveRoom||!roomPublic||roomPublic.status!=='question')return;const idx=roomPublic.idx;if(revealingIdx===idx)return;revealingIdx=idx;try{const q=liveRoom.quiz.questions[idx],ref=firebaseDb.ref('rooms/'+liveRoom.code),snap=await ref.child('answers').once('value'),answers=snap.val()||{};for(const uid of Object.keys(roomPlayers)){const ans=answers[uid]?.[idx];if(ans&&Number(ans.option)===q.correct){const score=(roomPlayers[uid].score||0)+1000;await ref.child('players/'+uid+'/score').set(score);roomPlayers[uid].score=score}}await ref.child('public').update({status:'reveal',correctIndex:q.correct,scoredIndex:idx});}catch(e){revealingIdx=null;liveError(e)}}
async function hostNext(){if(roomPublic.idx+1>=liveRoom.quiz.questions.length){await firebaseDb.ref('rooms/'+liveRoom.code+'/public').update({status:'finished'});return}await startLiveQuestion(roomPublic.idx+1)}
async function joinLiveRoom(){try{const code=(document.getElementById('room-code')?.value||'').replace(/\D/g,'').slice(0,6),nickname=(document.getElementById('player-name')?.value||'').trim();if(code.length!==6)throw new Error('Введите шестизначный код игры.');if(nickname.length<2||nickname.length>20)throw new Error('Никнейм должен содержать от 2 до 20 символов.');const user=await ensureFirebase(),base=firebaseDb.ref('rooms/'+code),pub=(await base.child('public').once('value')).val();if(!pub||pub.status==='finished')throw new Error('Игра не найдена или уже завершена.');const players=(await base.child('players').once('value')).val()||{};const dup=Object.entries(players).some(([uid,p])=>uid!==user.uid&&(p.nickname||'').toLocaleLowerCase()===nickname.toLocaleLowerCase());if(dup)throw new Error('Такой никнейм уже занят. Придумайте другой.');await base.child('players/'+user.uid+'/nickname').set(nickname);if(!players[user.uid])await base.child('players/'+user.uid+'/score').set(0);liveRoom={code,role:'player',uid:user.uid,nickname};roomPublic=pub;roomPlayers=players;roomPlayers[user.uid]={...(roomPlayers[user.uid]||{}),nickname,score:roomPlayers[user.uid]?.score||0};watchPlayerRoom();setView('player')}catch(e){liveError(e)}}
function watchPlayerRoom(){detachListenersOnly();const base=firebaseDb.ref('rooms/'+liveRoom.code);watchRef(base.child('public'),s=>{roomPublic=s.val();if(!roomPublic||roomPublic.status==='finished'){render();return}render()});watchRef(base.child('players'),s=>{roomPlayers=s.val()||{};render()});watchRef(base.child('answers/'+liveRoom.uid),s=>{roomAnswers=s.val()||{};render()})}
function playerHtml(){if(!liveRoom||!roomPublic)return `<div class="panel">Подключаемся…</div>`;const ans=roomAnswers?.[roomPublic.idx],status=roomPublic.status;const submitting=pendingLiveAnswer===liveRoom.code+'/'+liveRoom.uid+'/'+roomPublic.idx;let body='';if(status==='lobby')body=`<div class="waiting-mark">✓</div><h2>Вы в игре, ${esc(liveRoom.nickname)}!</h2><p>Ведущий скоро запустит викторину. Смотрите на большой экран.</p><div class="waiting-dots">Ожидаем начало<span>•••</span></div>`;else if(status==='question')body=`<div class="phone-counter">ВОПРОС ${roomPublic.idx+1} ИЗ ${roomPublic.total}<span id="player-timer">— сек.</span></div><h2 class="phone-question">${esc(roomPublic.question||'')}</h2>${ans?`<div class="phone-wait">Ответ принят ✓<small>Ждём остальные ответы и ведущего…</small></div>`:roomPublic.votingClosed?`<div class="phone-wait">Голосование закрыто</div>`:`<div class="phone-answers">${(roomPublic.options||[]).map((x,i)=>`<button class="phone-answer" data-action="live-answer" data-option="${i}" ${submitting?'disabled':''}>${esc(x)}</button>`).join('')}</div>`}`;else if(status==='reveal'){const mine=roomAnswers?.[roomPublic.idx],correct=mine&&Number(mine.option)===Number(roomPublic.correctIndex);body=`<div class="projector-kicker">${correct?'ВЕРНО! +1000':'ВОПРОС ЗАВЕРШЁН'}</div><h2>${esc(roomPublic.question||'')}</h2><div class="phone-answer-reveal">${(roomPublic.options||[]).map((x,i)=>`<div class="projector-option ${i===roomPublic.correctIndex?'is-correct':''}">${esc(x)} ${i===roomPublic.correctIndex?'✓':''}</div>`).join('')}</div><h3>Таблица лидеров</h3>${leaderboardHtml()}<p class="tip">Следующий вопрос появится после команды ведущего.</p>`}else body=`<div class="result-emoji">🏁</div><h2>Игра окончена</h2><p>${esc(liveRoom.nickname)}, ваш счёт: <b>${roomPublic.leaderboard?.find(row=>row.nickname===liveRoom.nickname)?.score??roomPlayers[liveRoom.uid]?.score??0}</b></p>${leaderboardHtml()}`;return `<div class="phone-game"><div class="phone-brand">ЦЕНТРАЛЬНЫЙ <span>№ ${liveRoom.code}</span></div><div class="panel phone-panel">${body}</div><button class="button ghost" data-action="leave-live">Выйти из игры</button></div>`}
function joinHtml(){return `<div class="join-wrap"><div class="eyebrow">ИГРА В ЗАЛЕ</div><h1 class="page-title">Подключиться к викторине</h1><p class="subhead">Отсканируйте QR-код на экране или введите код игры. Придумайте никнейм — под ним вы появитесь в таблице лидеров.</p><div class="panel join-panel"><div class="field"><label>Код игры</label><input id="room-code" inputmode="numeric" placeholder="Например, 482193" maxlength="6" value="${(new URLSearchParams(location.hash.slice(1)).get('room') || '').replace(/\D/g, '').slice(0,6)}"></div><div class="field"><label>Ваш никнейм</label><input id="player-name" maxlength="20" placeholder="Например, Киноман"></div><button class="button primary" style="width:100%" data-action="join-live">Войти в игру →</button><p class="tip" style="margin-top:13px">Никнейм виден ведущему и другим участникам.</p></div></div>`}
function saveFirebaseConfig(){try{const cfg=JSON.parse(document.getElementById('firebase-config').value);if(!cfg.apiKey||!cfg.projectId||!cfg.databaseURL)throw new Error('В конфигурации должны быть apiKey, projectId и databaseURL.');localStorage.setItem('kviz_firebase_config',JSON.stringify(cfg));firebaseApp=null;firebaseAuth=null;firebaseDb=null;firebaseStore=null;currentUser=null;toast('Настройки сохранены. Подключение будет при запуске игры.')}catch(e){liveError(e)}}
function openRoomFromHash(){const params=new URLSearchParams(location.hash.slice(1));const code=params.get('room'),hostCode=params.get('host');if(code){setView('join');return}if(hostCode){const quiz=JSON.parse(localStorage.getItem('kviz_host_'+hostCode)||'null');if(quiz){ensureFirebase().then(user=>firebaseDb.ref('rooms/'+hostCode+'/hostUid').once('value').then(s=>{if(s.val()!==user.uid)throw new Error('Эта комната создана в другом браузере.');liveRoom={code:hostCode,role:'host',uid:user.uid,quiz};watchHostRoom();setView('host')})).catch(liveError)}}}
document.addEventListener('click',async e=>{const el=e.target.closest('[data-action]');if(!el)return;const a=el.dataset.action;try{if(a==='open-settings'){setView('settings')}if(a==='save-firebase')saveFirebaseConfig();if(a==='show-firebase-help')openModal(`<h2>Как подключить Firebase</h2><p>1. Создайте проект Firebase и добавьте веб-приложение. 2. Включите Anonymous в Authentication. 3. Создайте Realtime Database. 4. Скопируйте объект config и вставьте в поле настроек сайта. 5. Вставьте правила из README в раздел Rules.</p><div class="modal-actions"><button class="button primary" data-action="close-modal">Понятно</button></div>`);if(a==='host-game')createLiveRoom(el.dataset.id);if(a==='join-live')joinLiveRoom();if(a==='live-start')await startLiveQuestion(0);if(a==='live-reveal')await revealLiveQuestion();if(a==='live-next')await hostNext();if(a==='live-finish')await firebaseDb.ref('rooms/'+liveRoom.code+'/public').update({status:'finished'});if(a==='live-answer')await submitLiveAnswer(Number(el.dataset.option));if(a==='leave-live'){detachRoom();location.hash='';setView('home')} }catch(err){liveError(err)}});
/* Access bootstrap renders after Firebase restores the signed-in user. */
async function joinLiveRoom(){try{const code=(document.getElementById('room-code')?.value||'').replace(/\D/g,'').slice(0,6);let nickname=(document.getElementById('player-name')?.value||'').trim();if(code.length!==6)throw new Error('Введите шестизначный код игры.');if(nickname.length<2||nickname.length>20)throw new Error('Никнейм должен содержать от 2 до 20 символов.');const user=await ensureFirebase(),base=firebaseDb.ref('rooms/'+code),pub=(await base.child('public').once('value')).val();if(!pub||pub.status==='finished')throw new Error('Игра не найдена или уже завершена.');const players=(await base.child('players').once('value')).val()||{};if(players[user.uid]?.nickname)nickname=players[user.uid].nickname;const dup=Object.entries(players).some(([uid,p])=>uid!==user.uid&&(p.nickname||'').toLocaleLowerCase()===nickname.toLocaleLowerCase());if(dup)throw new Error('Такой никнейм уже занят. Придумайте другой.');if(!players[user.uid]){await base.child('players/'+user.uid+'/nickname').set(nickname);await base.child('players/'+user.uid+'/score').set(0)}liveRoom={code,role:'player',uid:user.uid,nickname};roomPublic=pub;roomPlayers=players;roomPlayers[user.uid]={...(roomPlayers[user.uid]||{}),nickname,score:roomPlayers[user.uid]?.score||0};watchPlayerRoom();setView('player')}catch(e){liveError(e)}}
function startPlayerClock(){if(liveClock)clearInterval(liveClock);if(view!=='player'||roomPublic?.status!=='question')return;const tick=()=>{if(roomPublic?.status!=='question')return;const left=Math.max(0,Math.ceil((votingDeadline(roomPublic)-Date.now())/1000)),el=document.getElementById('player-timer');if(el)el.textContent=left+' сек.'};tick();liveClock=setInterval(tick,500)}
document.addEventListener('click',e=>{const el=e.target.closest('[data-action="fullscreen"]');if(el){const target=document.querySelector('.live-projector');if(target?.requestFullscreen)target.requestFullscreen().catch(()=>toast('Не удалось включить полный экран'))}});
function settingsHtml(){const raw=localStorage.getItem('kviz_firebase_config')||JSON.stringify(window.KVIZ_FIREBASE_CONFIG||{},null,2);return `<button class="back-link" data-action="home">← Мои викторины</button><div class="eyebrow">НАСТРОЙКА ОДИН РАЗ</div><h1 class="page-title">Подключение онлайн-игр</h1><p class="subhead" style="margin-bottom:20px">Для всех телефонов внесите config в файл firebase-config.js перед публикацией. Это поле сохраняет config только в текущем браузере.</p><div class="panel" style="max-width:760px"><div class="field"><label>Firebase Web App config (JSON)</label><textarea id="firebase-config" style="min-height:180px" placeholder='{"apiKey":"…","authDomain":"…","databaseURL":"https://…-default-rtdb…","projectId":"…","appId":"…"}'>${esc(raw)}</textarea></div><div class="editor-tools"><button class="button primary" data-action="save-firebase">Сохранить в этом браузере</button><button class="button ghost" data-action="show-firebase-help">Где взять настройки?</button></div><p class="tip" style="margin-top:14px">Публичный Firebase web config не является паролем. Защиту данных обеспечивают правила Realtime Database из README.</p></div>`}
async function ensureFirebase(){const cfg=JSON.parse(localStorage.getItem('kviz_firebase_config')||'null')||window.KVIZ_FIREBASE_CONFIG;if(!cfg||!cfg.apiKey||cfg.apiKey.startsWith('PASTE_'))throw new Error('Внесите Firebase Web App config в firebase-config.js.');if(!window.firebase)throw new Error('Не загрузились библиотеки Firebase. Проверьте интернет-подключение.');if(firebaseApp&&firebaseApp.options.projectId!==cfg.projectId){await firebaseApp.delete();firebaseApp=null;firebaseAuth=null;firebaseDb=null;firebaseStore=null;currentUser=null}if(!firebaseApp){firebaseApp=firebase.apps.length?firebase.app():firebase.initializeApp(cfg);firebaseAuth=firebase.auth();firebaseDb=firebase.database()}if(firebaseAuth.currentUser){currentUser=firebaseAuth.currentUser}else if(!currentUser){const cred=await firebaseAuth.signInAnonymously();currentUser=cred.user}return currentUser}

var questionHtmlBeforePhoto=questionHtml;
questionHtml=function(q,i){
 const html=questionHtmlBeforePhoto(q,i);
 const img=q.image?'<div class="q-image-preview"><img src="'+esc(q.image)+'" alt="Фото к вопросу"><button class="question-remove" data-action="remove-image" data-index="'+i+'">Убрать фото</button></div>':'<div class="q-image-preview image-preview-empty">Фото к вопросу не добавлено</div>';
 const field='<div class="field image-question-field"><label>Фото к вопросу (необязательно)</label><div class="image-upload-row"><label class="image-upload-label">＋ Добавить фотографию<input type="file" data-image-file="'+i+'" accept="image/*"></label><span class="image-limit-note">Изображение автоматически сожмётся</span></div>'+img+'<input type="hidden" data-q-image="'+i+'" value="'+esc(q.image||'')+'"></div>';
 return html.replace('<div class="field"><label>Варианты ответа',field+'<div class="field"><label>Варианты ответа');
};
var readEditorBeforePhoto=readEditor;
readEditor=function(){const q=readEditorBeforePhoto();document.querySelectorAll('.question-item').forEach(element=>{const i=Number(element.dataset.qIndex);q.questions[i].image=element.querySelector('[data-q-image="'+i+'"]')?.value||''});return q};
async function compressQuizPhoto(file, targetLength = 180000, format = 'image/jpeg'){
 if(!file.type.startsWith('image/'))throw new Error('Выберите файл изображения.');
 const bitmap=await createImageBitmap(file);
 let scale=Math.min(1,1100/Math.max(bitmap.width,bitmap.height)),quality=.82,data='';
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
 for(let n=0;n<10;n++){
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  data=canvas.toDataURL(format,quality);
  if(data.length<=targetLength)break;
  if(quality>.54)quality-=.1;else scale*=.82;
 }
 bitmap.close?.();
 if(data.length>targetLength+50000)throw new Error('Фото слишком большое. Выберите другое изображение.');
 return data;
}
document.addEventListener('change',async e=>{
 const input=e.target.closest('[data-image-file]');
 if(!input||!input.files||!input.files[0])return;
 const item=input.closest('.question-item'),index=input.dataset.imageFile,hidden=item.querySelector('[data-q-image="'+index+'"]'),preview=item.querySelector('.q-image-preview');
 input.dataset.processing='1';preview.className='q-image-preview image-preview-empty';preview.textContent='Подготавливаем фото…';
 try{
  const data=await compressQuizPhoto(input.files[0]);
  if(!input.isConnected)return;
  hidden.value=data;preview.className='q-image-preview';preview.innerHTML='<img src="'+data+'" alt="Фото к вопросу"><button class="question-remove" data-action="remove-image" data-index="'+index+'">Убрать фото</button>';
  toast('Фото добавлено к вопросу');
 }catch(err){if(input.isConnected){input.value='';preview.className='q-image-preview image-preview-empty';preview.textContent='Фото не добавлено'}toast(err.message||'Не удалось обработать фото')}
 finally{input.dataset.processing=''}
});
document.addEventListener('click',e=>{
 const remove=e.target.closest('[data-action="remove-image"]');
 if(remove){const item=remove.closest('.question-item'),idx=remove.dataset.index;item.querySelector('[data-q-image="'+idx+'"]').value='';const input=item.querySelector('[data-image-file="'+idx+'"]');if(input)input.value='';const preview=item.querySelector('.q-image-preview');preview.className='q-image-preview image-preview-empty';preview.textContent='Фото к вопросу не добавлено'}
});
var renderBeforePhotos=render;
render=function(){
 renderBeforePhotos();
 let src='',target=null;
 if(view==='play'&&activeQuiz&&activeQuiz.questions[gameIndex]){src=activeQuiz.questions[gameIndex].image||'';target=document.querySelector('.play-question')}
 else if(view==='host'&&roomPublic?.image){src=roomPublic.image;target=document.querySelector('.projector-question h2')}
 else if(view==='player'&&roomPublic?.image){src=roomPublic.image;target=document.querySelector(roomPublic.status==='question'?'.phone-question':'.phone-panel h2')}
 if(src&&target){const img=document.createElement('img');img.className='question-image';img.src=src;img.alt='Фото к вопросу';target.insertAdjacentElement('afterend',img)}
};
function liveQuestionData(i){const q=liveRoom.quiz.questions[i];return {status:'question',idx:i,total:liveRoom.quiz.questions.length,title:liveRoom.quiz.title,question:q.text,options:q.options,image:q.image||'',seconds:q.seconds||20,deadline:Date.now()+(q.seconds||20)*1000,correctIndex:null}}
var saveQuizBeforePhoto=saveQuiz;
saveQuiz=function(){if(pendingCoverUpload){toast('Подождите, обложка ещё обрабатывается');return}if(document.querySelector('[data-image-file][data-processing="1"]')){toast('Подождите, фото ещё обрабатывается');return}return saveQuizBeforePhoto()};


/* Firestore migration: compat adapter keeps the existing room UI while storing
   the room, players, and answers as separate Firestore documents. */

var pendingLiveAnswer = null;

async function submitLiveAnswer(option) {
  if (!liveRoom || liveRoom.role !== 'player' || roomPublic?.status !== 'question' || roomPublic.votingClosed) return;
  if (!Number.isInteger(option) || option < 0 || option >= roomPublic.options.length) return;
  const { code, uid } = liveRoom;
  const index = roomPublic.idx;
  const key = String(index);
  const requestId = code + '/' + uid + '/' + key;
  if (pendingLiveAnswer === requestId || roomAnswers?.[key]) return;
  pendingLiveAnswer = requestId;
  render();
  try {
    const ref = firebaseDb.collection('rooms').doc(code).collection('answers').doc(uid);
    await ref.set({ byQuestion: { [key]: { option, at: firebase.firestore.FieldValue.serverTimestamp() } } }, { merge: true });
    if (liveRoom?.code === code && liveRoom.uid === uid) roomAnswers[key] ??= { option };
  } catch (error) {
    if (error.code === 'permission-denied') throw new Error('Ответ не принят. Голосование закрыто или ответ уже получен.');
    throw error;
  } finally {
    if (pendingLiveAnswer === requestId) pendingLiveAnswer = null;
    if (liveRoom?.code === code && liveRoom.uid === uid) render();
  }
}

function firestoreRoomRef(path){
 const parts=String(path||'').split('/').filter(Boolean);
 const db=firebaseDb,subs=new Map();
 function roomDoc(){return db.collection('rooms').doc(parts[1])}
 function playerCol(){return roomDoc().collection('players')}
 function answerCol(){return roomDoc().collection('answers')}
 function valFrom(doc){
  if(parts[2]==='players'&&parts.length===3){const out={};doc.forEach(d=>out[d.id]=d.data()||{});return out}
  if(parts[2]==='answers'&&parts.length===3){const out={};doc.forEach(d=>out[d.id]=(d.data()||{}).byQuestion||{});return out}
  let val=doc.data?doc.data()||{}:null;
  if(parts.length===2)return val;
  if(parts[2]==='players'){
   val=parts.length<=4?val:(val?.[parts[4]]);
   return val??null
  }
  if(parts[2]==='answers'){
   val=parts.length<=4?(val?.byQuestion||{}):(val?.byQuestion||{})[parts[4]];
   return val??null
  }
  return val?.[parts[2]]??null
 }
 function snap(value){return {val:()=>value,exists:()=>value!==null&&value!==undefined}}
 function get(){
  if(parts.length===2)return roomDoc().get().then(s=>snap(valFrom(s)));
  if(parts[2]==='players'&&parts.length===3)return playerCol().get().then(s=>snap(valFrom(s)));
  if(parts[2]==='answers'&&parts.length===3)return answerCol().get().then(s=>snap(valFrom(s)));
  if(parts[2]==='players'&&parts.length>=4)return playerCol().doc(parts[3]).get().then(s=>snap(valFrom(s)));
  if(parts[2]==='answers'&&parts.length>=4)return answerCol().doc(parts[3]).get().then(s=>snap(valFrom(s)));
  return roomDoc().get().then(s=>snap(valFrom(s)))
 }
 function patchNested(ref,field,value){
  return db.runTransaction(async tx=>{
   const s=await tx.get(ref),data=s.exists?s.data()||{}:{};
   const next=JSON.parse(JSON.stringify(data));
   let at=next;
   for(let i=0;i<field.length-1;i++)at=at[field[i]]||(at[field[i]]={});
   at[field[field.length-1]]=value;tx.set(ref,next,{merge:false})
  })
 }
 return {
  child(p){return firestoreRoomRef(parts.concat(String(p).split('/').filter(Boolean)).join('/'))},
  once(event){if(event!=='value')return Promise.reject(new Error('Unsupported Firestore event'));return get()},
  on(event,fn,err){
   if(event!=='value')return;
   let source,coll=false;
   if(parts.length===2)source=roomDoc();
   else if(parts[2]==='players'&&parts.length===3){source=playerCol();coll=true}
   else if(parts[2]==='answers'&&parts.length===3){source=answerCol();coll=true}
   else if(parts[2]==='players'&&parts.length>=4)source=playerCol().doc(parts[3]);
   else if(parts[2]==='answers'&&parts.length>=4)source=answerCol().doc(parts[3]);
   else source=roomDoc();
   const unsub=source.onSnapshot(s=>fn(snap(coll?valFrom(s):valFrom(s))),e=>err&&err(e));
   subs.set(fn,unsub)
  },
  off(event,fn){const u=subs.get(fn);if(u){u();subs.delete(fn)}},
  set(value){
   if(parts.length===2)return roomDoc().set(value);
   if(parts[2]==='players'&&parts.length===4)return playerCol().doc(parts[3]).set(value);
   if(parts[2]==='answers'&&parts.length===4)return answerCol().doc(parts[3]).set({byQuestion:value},{merge:true});
   if(parts[2]==='answers'&&parts.length===5)return patchNested(answerCol().doc(parts[3]),['byQuestion',parts[4]],value);
   if(parts[2]==='players'&&parts.length===5)return db.runTransaction(async tx=>{const ref=playerCol().doc(parts[3]),s=await tx.get(ref),data=s.exists?s.data()||{}:{};data[parts[4]]=value;tx.set(ref,data)});
   if(parts[2]==='public')return roomDoc().set({public:value},{merge:true});
   if(parts[2]==='hostUid')return roomDoc().set({hostUid:value},{merge:true});
   return Promise.reject(new Error('Unsupported Firestore write path: '+parts.join('/')))
  },
  update(value){
   if(parts.length===2)return roomDoc().set(value,{merge:true});
   if(parts[2]==='public')return db.runTransaction(async tx=>{const ref=roomDoc(),s=await tx.get(ref),old=s.exists?(s.data()?.public||{}):{};tx.set(ref,{public:{...old,...value}},{merge:true})});
   if(parts[2]==='players'&&parts.length===4)return playerCol().doc(parts[3]).set(value,{merge:true});
   return Promise.reject(new Error('Unsupported Firestore update path: '+parts.join('/')))
  }
 }
}
async function ensureFirebase(){
 const cfg=JSON.parse(localStorage.getItem('kviz_firebase_config')||'null')||window.KVIZ_FIREBASE_CONFIG;
 if(!cfg||!cfg.apiKey||cfg.apiKey.startsWith('PASTE_')||!cfg.projectId)throw new Error('Внесите Firebase Web App config в firebase-config.js.');
 if(!window.firebase)throw new Error('Не загрузились библиотеки Firebase. Проверьте интернет-подключение.');
 if(firebaseApp&&firebaseApp.options.projectId!==cfg.projectId){await firebaseApp.delete();firebaseApp=null;firebaseAuth=null;firebaseDb=null;firebaseStore=null;currentUser=null}
 if(!firebaseApp){firebaseApp=firebase.apps.length?firebase.app():firebase.initializeApp(cfg);firebaseAuth=firebase.auth();firebaseStore=firebase.firestore();firebaseDb={ref:firestoreRoomRef,collection:firebaseStore.collection.bind(firebaseStore),batch:firebaseStore.batch.bind(firebaseStore),runTransaction:firebaseStore.runTransaction.bind(firebaseStore)}}
 if(!currentUser){const cred=await firebaseAuth.signInAnonymously();currentUser=cred.user}
 return currentUser
}
function liveError(e){console.error(e);let m=e?.message||String(e);if(e?.code==='permission-denied'||e?.code==='PERMISSION_DENIED')m='Firestore запретил доступ. Проверьте правила Firestore в README.';else if(e?.code?.includes('auth'))m='Не удалось войти анонимно. Включите Anonymous в Firebase Authentication.';toast(m)}
function roomNicknameKey(name){return encodeURIComponent(name.trim().toLocaleLowerCase().normalize('NFC'))}
function roomJoinUrl(code) {
  const url = new URL(location.href);
  const params = new URLSearchParams({ room: code });
  const theme = CinemaQuizTheme.normalize(roomPublic?.theme ?? liveRoom?.quiz?.theme);
  if (theme.mode !== 'site') params.set('theme', theme.mode);
  if (theme.mode === 'custom') {
    params.set('accent', theme.accent);
    params.set('background', theme.background);
  }
  url.hash = params.toString();
  return url.href;
}

function applyCurrentQuizTheme() {
  let theme;
  if (view === 'play') theme = activeQuiz?.theme;
  if (view === 'host') theme = roomPublic?.theme ?? liveRoom?.quiz?.theme;
  if (view === 'player') theme = roomPublic?.theme;
  if (view === 'join') {
    const params = new URLSearchParams(location.hash.slice(1));
    const code = document.getElementById('room-code')?.value;
    if (code && code === params.get('room')) {
      theme = { mode: params.get('theme'), accent: params.get('accent'), background: params.get('background') };
    }
  }
  CinemaQuizTheme.setQuiz(theme);
}

document.addEventListener('input', event => {
  if (view === 'join' && event.target.id === 'room-code') applyCurrentQuizTheme();
});

async function createLiveRoom(id){
 try{
  const user=await ensureFirebase(),quiz=quizzes.find(q=>q.id===id);if(!quiz)throw new Error('Викторина не найдена.');
  let code,ref;
  for(let i=0;i<8;i++){code=String(Math.floor(100000+Math.random()*900000));ref=firebaseDb.collection('rooms').doc(code);if(!(await ref.get()).exists)break;code=null}
  if(!code)throw new Error('Не удалось подобрать свободный код. Попробуйте ещё раз.');
  const hostQuiz=structuredClone(quiz);if(hostQuiz.shuffle)hostQuiz.questions.sort(()=>Math.random()-.5);
  const cacheKey = 'kviz_host_' + code;
  const snapshot = JSON.stringify(hostQuiz);
  try {
    localStorage.setItem(cacheKey, snapshot);
    sessionStorage.removeItem(cacheKey);
  } catch (error) {
    if (error.name !== 'QuotaExceededError') throw error;
    sessionStorage.setItem(cacheKey, snapshot);
  }
  const lobby = { title: quiz.title, status: 'lobby', idx: -1, total: quiz.questions.length, updatedAt: Date.now(), leaderboard: [] };
  const theme = CinemaQuizTheme.normalize(quiz.theme);
  if (theme.mode !== 'site') lobby.theme = theme;
  await ref.set({ hostUid: user.uid, public: lobby });
  liveRoom={code,role:'host',uid:user.uid,quiz:hostQuiz};roomPublic=lobby;roomPlayers={};roomAnswers={};location.hash='host='+code;watchHostRoom();setView('host')
 }catch(e){liveError(e)}
}
function watchHostRoom(){
 if(!liveRoom)return;detachListenersOnly();const code=liveRoom.code,base=firebaseDb.ref('rooms/'+code);
 watchRef(base.child('public'),s=>{roomPublic=s.val();render()});
 watchRef(base.child('players'),s=>{roomPlayers=s.val()||{};render()});
 watchRef(base.child('answers'),s=>{roomAnswers=s.val()||{}})
}
function watchPlayerRoom(){
 detachListenersOnly();const base=firebaseDb.ref('rooms/'+liveRoom.code);
 watchRef(base.child('public'),s=>{roomPublic=s.val();render()});
 watchRef(base.child('answers/'+liveRoom.uid),s=>{roomAnswers=Object.fromEntries(Object.entries(s.val()||{}).filter(([, answer])=>answer.at!=null));render()});
 watchRef(base.child('players/'+liveRoom.uid),s=>{const p=s.val()||{};roomPlayers={[liveRoom.uid]:p};render()})
}
function liveQuestionData(i){
 const q=liveRoom.quiz.questions[i];
 const duration = Number(q.seconds);
 const seconds = Number.isFinite(duration) && duration > 0 ? duration : 20;
 return {status:'question',idx:i,questionKey:String(i),total:liveRoom.quiz.questions.length,title:liveRoom.quiz.title,question:q.text,options:q.options,image:q.image||'',seconds,deadline:Math.round(hostClockOrigin+performance.now()+seconds*1000),votingStartedAt:firebase.firestore.FieldValue.serverTimestamp(),votingClosed:null,correctIndex:null}
}
async function startLiveQuestion(i){
 roomAnswers={};autoRevealRetryAt=0;
 await firebaseDb.ref('rooms/'+liveRoom.code+'/public').update(liveQuestionData(i));
}
function firestoreMillis(value) {
 return value?.seconds == null ? null : value.seconds * 1000 + Math.floor(value.nanoseconds / 1000000);
}
function votingDeadline(question) {
 const start = firestoreMillis(question.votingStartedAt);
 return start == null ? question.deadline : start + Math.round(question.seconds * 1000);
}
async function revealLiveQuestion(automatic = false) {
 if (liveRoom?.role !== 'host' || roomPublic?.status !== 'question') return;
 const { code, quiz } = liveRoom;
 const { idx } = roomPublic;
 const key = code + '/' + idx;
 if (revealingIdx === key) return;
 revealingIdx = key;
 const ref = firebaseDb.collection('rooms').doc(code);
 try {
  const closed = await firebaseDb.runTransaction(async transaction => {
   const current = (await transaction.get(ref)).data()?.public;
   if (current?.status !== 'question' || current.idx !== idx) return null;
   if (!current.votingClosed) transaction.set(ref, { public: { ...current, votingClosed: automatic ? 'timer' : 'manual' } }, { merge: true });
   return current;
  });
  if (!closed) return;
  const correctIndex = quiz.questions[idx].correct;
  const [playerSnapshot, answerSnapshot] = await Promise.all([
   ref.collection('players').get({ source: 'server' }),
   ref.collection('answers').get({ source: 'server' })
  ]);
  const previous = new Map((closed.leaderboard || []).map(row => [row.nickname, row]));
  const answers = new Map();
  answerSnapshot.forEach(doc => answers.set(doc.id, doc.data()?.byQuestion?.[idx]));
  const start = firestoreMillis(closed.votingStartedAt);
  const deadline = votingDeadline(closed);
  const rows = [];
  playerSnapshot.forEach(doc => {
   const player = doc.data(), nickname = player.nickname || 'Игрок';
   const prior = previous.get(nickname), score = prior?.score ?? player.score ?? 0;
   const answer = answers.get(doc.id), received = firestoreMillis(answer?.at);
   const timed = start != null && received != null && received >= start && received < deadline;
   const correct = answer?.option === correctIndex && (start == null || timed);
   const previousTime = prior?.correctTimeMs ?? (score === 0 ? 0 : null);
   const correctTimeMs = correct
    ? (timed && previousTime != null ? previousTime + received - start : null)
    : previousTime;
   rows.push({ nickname, score: score + (correct ? 1000 : 0), correctTimeMs });
  });
  const leaderboard = rankLivePlayers(rows);
  await firebaseDb.runTransaction(async transaction => {
   const current = (await transaction.get(ref)).data()?.public;
   if (current?.status !== 'question' || current.idx !== idx || !current.votingClosed) return;
   transaction.set(ref, { public: { ...current, status: 'reveal', correctIndex, scoredIndex: idx, leaderboard } }, { merge: true });
  });
 } catch (error) {
  if (automatic && error.code === 'permission-denied') console.warn(error.message);
  else liveError(error);
 } finally {
  if (revealingIdx === key) revealingIdx = null;
 }
}
async function hostNext(){
 if(roomPublic.idx+1>=liveRoom.quiz.questions.length){await firebaseDb.ref('rooms/'+liveRoom.code+'/public').update({status:'finished'});return}
 await startLiveQuestion(roomPublic.idx+1)
}
async function joinLiveRoom(){
 try{
  const code=(document.getElementById('room-code')?.value||'').replace(/\D/g,'').slice(0,6);let nickname=(document.getElementById('player-name')?.value||'').trim();
  if(code.length!==6)throw new Error('Введите шестизначный код игры.');if(nickname.length<2||nickname.length>20)throw new Error('Никнейм должен содержать от 2 до 20 символов.');
  const user=await ensureFirebase(),room=firebaseDb.collection('rooms').doc(code),roomSnap=await room.get(),pub=roomSnap.data()?.public;
  if(!pub)throw new Error('Игра не найдена или уже завершена.');
  const player=room.collection('players').doc(user.uid),nickRef=room.collection('nicknames').doc(roomNicknameKey(nickname));
  await firebaseDb.runTransaction(async tx=>{
   const [ps,ns]=await Promise.all([tx.get(player),tx.get(nickRef)]);
   if(ps.exists){const existing=ps.data();nickname=existing.nickname;return}
   if(pub.status==='finished')throw new Error('Игра уже завершена.');
   if(ns.exists&&ns.data().uid!==user.uid)throw new Error('Такой никнейм уже занят. Придумайте другой.');
   tx.set(player,{nickname,nicknameKey:roomNicknameKey(nickname),score:0});
   tx.set(nickRef,{uid:user.uid,nickname})
  });
  liveRoom={code,role:'player',uid:user.uid,nickname};roomPublic=pub;roomPlayers={[user.uid]:{nickname,score:0}};roomAnswers={};watchPlayerRoom();setView('player')
 }catch(e){liveError(e)}
}
function rankLivePlayers(players) {
 const compare = (a, b) => b.score - a.score ||
  (a.correctTimeMs ?? Number.MAX_SAFE_INTEGER) - (b.correctTimeMs ?? Number.MAX_SAFE_INTEGER);
 const sorted = players.slice().sort((a, b) => compare(a, b) || a.nickname.localeCompare(b.nickname, 'ru'));
 let place = 0;
 return sorted.map((player, index) => {
  if (index === 0 || compare(sorted[index - 1], player) !== 0) place = index + 1;
  return { ...player, place };
 });
}
function leaderboardHtml(){
 const list = roomPublic?.leaderboard || [];
 if (!list.length) return '<div class="leaderboard"><p class="tip">Пока нет игроков</p></div>';
 const number = new Intl.NumberFormat('ru', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
 const header = '<div class="leader-row leader-header"><span>Место</span><span>Игрок</span><span>Баллы</span><span>Время</span></div>';
 const rows = list.map((player, index) => {
  const time = player.correctTimeMs == null ? '—' : number.format(player.correctTimeMs / 1000) + ' с';
  return '<div class="leader-row"><span class="leader-rank">' + (player.place ?? index + 1) +
   '</span><b>' + esc(player.nickname || 'Игрок') + '</b><strong>' + Number(player.score || 0) +
   '</strong><span class="leader-time">' + time + '</span></div>';
 });
 return '<div class="leaderboard live-leaderboard">' + header + rows.join('') + '</div>';
}
function saveFirebaseConfig(){
 try{const cfg=JSON.parse(document.getElementById('firebase-config').value);if(!cfg.apiKey||!cfg.projectId)throw new Error('В конфигурации должны быть apiKey и projectId.');localStorage.setItem('kviz_firebase_config',JSON.stringify(cfg));firebaseApp=null;firebaseAuth=null;firebaseDb=null;firebaseStore=null;currentUser=null;toast('Настройки сохранены. Подключение будет при запуске игры.')}catch(e){liveError(e)}
}
function settingsHtml(){
 const raw=localStorage.getItem('kviz_firebase_config')||JSON.stringify(window.KVIZ_FIREBASE_CONFIG||{},null,2);
 return '<button class="back-link" data-action="home">← Мои викторины</button><div class="eyebrow">НАСТРОЙКА ОДИН РАЗ</div><h1 class="page-title">Подключение онлайн-игр</h1><p class="subhead" style="margin-bottom:20px">Онлайн-игры используют Firestore. Веб-конфигурация уже включена в файл сайта.</p><div class="panel" style="max-width:760px"><div class="field"><label>Firebase Web App config (JSON)</label><textarea id="firebase-config" style="min-height:180px" placeholder=\'{"apiKey":"…","authDomain":"…","projectId":"…","appId":"…"}\'>'+esc(raw)+'</textarea></div><div class="editor-tools"><button class="button primary" data-action="save-firebase">Сохранить в этом браузере</button><button class="button ghost" data-action="show-firebase-help">Где взять настройки?</button></div><p class="tip" style="margin-top:14px">Доступ к документам ограничивается правилами Firestore; ключи веб-конфигурации публичны.</p></div>'
}
function openRoomFromHash(){
 const params=new URLSearchParams(location.hash.slice(1)),code=params.get('room'),hostCode=params.get('host');
 if(code){setView('join');return}
 if(hostCode){const quiz=JSON.parse(sessionStorage.getItem('kviz_host_'+hostCode)||localStorage.getItem('kviz_host_'+hostCode)||'null');if(quiz){ensureFirebase().then(user=>firebaseDb.collection('rooms').doc(hostCode).get().then(s=>{if(s.data()?.hostUid!==user.uid)throw new Error('Эта комната создана в другом браузере.');liveRoom={code:hostCode,role:'host',uid:user.uid,quiz};watchHostRoom();setView('host')})).catch(liveError)}}
}
