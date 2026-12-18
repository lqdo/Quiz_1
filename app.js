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
function sampleQuiz() {
  return {
    id: crypto.randomUUID(), title: 'Небесный город', description: 'Викторина по вымышленному фильму о городе над облаками.',
    category: 'Кино', icon: defaultQuizIcon, created: Date.now(),
    questions: [
      { text: 'Что освещает Небесный город после заката?', options: ['Солнечные фонари', 'Маяки', 'Неоновые вывески', 'Факелы'], correct: 0, seconds: 20, explanation: 'Фонари накапливают свет днём.' },
      { text: 'Кто отправляется искать пропавший маяк?', options: ['Хранитель архива', 'Пилот Лея Ветрова', 'Мастер часов', 'Смотритель моста'], correct: 1, seconds: 20, explanation: 'Поиски возглавляет пилот городского дирижабля.' },
      { text: 'Где герои находят карту облачных дорог?', options: ['В обсерватории', 'На рынке', 'В старой башне', 'В ангарах'], correct: 2, seconds: 20, explanation: 'Карта хранится в старой башне над садом.' }
    ]
  };
}
if(!quizzes.length){quizzes=[sampleQuiz()];save()}
function homeHtml() {
  return `<section class="catalog">
    <div class="catalog-heading"><h1 class="page-title">Мои викторины</h1>
      <button class="button primary" data-action="new">＋ Создать викторину</button></div>
    ${quizzes.length ? `<div class="catalog-table-wrap"><table class="catalog-table">
      <thead><tr><th scope="col">№</th><th scope="col">Викторина</th><th scope="col">Вопросов</th><th scope="col">Создана</th><th scope="col">Действия</th></tr></thead>
      <tbody>${quizzes.map(quizRow).join('')}</tbody></table></div>` :
      '<p class="catalog-empty">Викторин пока нет.</p>'}
  </section>`;
}
function plural(n,a,b,c){return n%10===1&&n%100!==11?a:n%10>=2&&n%10<=4&&(n%100<12||n%100>14)?b:c}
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
function workspaceMenu(id, label, buttons) {
  return `<button type="button" class="workspace-more" popovertarget="${id}" aria-label="${label}">•••</button>
    <div id="${id}" class="workspace-menu" popover>${buttons}</div>`;
}

document.addEventListener('click', event => {
  const button = event.target.closest('.workspace-more');
  if (!button) return;
  const menu = document.getElementById(button.getAttribute('popovertarget'));
  const anchor = button.getBoundingClientRect();
  const below = window.innerHeight - anchor.bottom;
  menu.style.left = Math.max(8, anchor.right - 164) + 'px';
  menu.style.top = (below >= 108 ? anchor.bottom + 5 : Math.max(8, anchor.top - 100)) + 'px';
});

function questionTypeIcon(question) {
  const type = question.type === 'video' ? 'video' : question.image ? 'image' : 'text';
  const paths = {
    video: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m3 17 5-4 3 2 4-5 6 6"/>',
    text: '<path d="M5 6h14M5 12h14M5 18h10"/>'
  };
  const labels = { video: 'Видео', image: 'Изображение', text: 'Текст' };
  return `<svg class="question-type-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${labels[type]}"><title>${labels[type]}</title>${paths[type]}</svg>`;
}

function refreshQuestionType(index, image) {
  const icon = document.querySelector(`[data-editor-row="${index}"] .question-type-icon`);
  if (icon) icon.outerHTML = questionTypeIcon({ image });
}

function questionListHtml() {
  return editing.questions.map((question, index) => {
    const title = esc(question.text || 'Новый вопрос');
    const active = selectedQuestionIndex === index;
    return `<div class="editor-question-row ${active ? 'is-selected' : ''}" data-editor-row="${index}">
      <button type="button" class="question-drag-handle" draggable="true" data-editor-drag="${index}" aria-label="Переместить вопрос ${index + 1}" title="Перетащите вопрос выше или ниже. С клавиатуры — Alt + ↑ или ↓">⠿</button>
      <button type="button" class="question-select" data-editor-command="select" data-index="${index}" aria-current="${active}" title="${title}"><span class="question-list-number">${index + 1}</span><span class="question-list-title">${title}</span></button>
      ${questionTypeIcon(question)}
      ${workspaceMenu('question-actions-' + index, 'Действия вопроса ' + (index + 1),
        `<button type="button" data-editor-command="duplicate" data-index="${index}">Дублировать</button>
          <button type="button" class="workspace-delete" data-action="remove-question" data-index="${index}">Удалить</button>`)}
    </div>`;
  }).join('');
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
  const count = q.questions.length;
  selectedQuestionIndex = Math.max(0, Math.min(selectedQuestionIndex, count - 1));
  const inQuestions = editorSection === 'questions';
  const settings = `<section class="editor-settings">
    <div class="editor-settings-identity">${coverEditorHtml()}<div>
      <div class="field"><label for="quiz-title">Название викторины *</label><input id="quiz-title" type="text" value="${esc(q.title || '')}" required maxlength="80"></div>
      <div class="field"><label for="quiz-desc">Краткое описание</label><textarea id="quiz-desc">${esc(q.description || '')}</textarea></div>
    </div></div>
    <div class="editor-settings-options"><div>${quizThemeFields(q.theme)}</div><div>
      <div class="switch-row"><label for="shuffle">Перемешать вопросы</label><input id="shuffle" class="switch" type="checkbox" ${q.shuffle ? 'checked' : ''}></div>
      <div class="switch-row"><label for="show-explanation">Показывать объяснение</label><input id="show-explanation" class="switch" type="checkbox" ${q.showExplanation !== false ? 'checked' : ''}></div>
      <div class="switch-row"><label for="auto-next">Автоматически переходить к следующему вопросу</label><input id="auto-next" class="switch" type="checkbox" ${q.autoNext === true ? 'checked' : ''}></div>
      <p class="tip">При автопереходе следующий вопрос открывается через 6 секунд после показа ответа.</p>
      <button class="button secondary" data-action="export-one">Экспортировать .json</button>
    </div></div>
  </section>`;
  return `<div class="quiz-editor">
    <div class="editor-heading"><button class="button secondary editor-back" data-editor-command="close" aria-label="К викторинам">←</button><h1 class="page-title">${esc(q.title || 'Новая викторина')}</h1>
      <div class="editor-section-tabs" aria-label="Раздел редактора">
        <button class="editor-section-tab ${inQuestions ? 'active' : ''}" data-editor-command="questions" aria-pressed="${inQuestions}">Вопросы</button>
        <button class="editor-section-tab ${inQuestions ? '' : 'active'}" data-editor-command="settings" aria-pressed="${!inQuestions}">Настройки</button></div>
    </div>
    <div class="quiz-editor-workspace ${inQuestions ? '' : 'is-settings'}">
      ${inQuestions ? `<aside class="editor-question-sidebar"><div class="editor-question-list" aria-label="Список вопросов">${questionListHtml()}</div></aside>` : ''}
      <section class="editor-question-panel" aria-label="${inQuestions ? 'Редактирование выбранного вопроса' : 'Общие настройки'}">${inQuestions ? (count ? questionHtml(q.questions[selectedQuestionIndex], selectedQuestionIndex) : '<div class="editor-empty">Добавьте первый вопрос.</div>') : settings}</section>
    </div>
    <footer class="editor-footer">
      <div class="editor-footer-actions"><button class="button primary" data-action="save-quiz">Сохранить</button><button class="button secondary" data-editor-command="close">Закрыть</button></div>
      <div class="editor-pager">
        <button class="button secondary" data-editor-command="select" data-index="${selectedQuestionIndex - 1}" aria-label="Предыдущий вопрос" ${selectedQuestionIndex > 0 ? '' : 'disabled'}>‹</button>
        <span>Вопрос ${count ? selectedQuestionIndex + 1 : 0} из ${count}</span>
        <button class="button secondary" data-editor-command="select" data-index="${selectedQuestionIndex + 1}" aria-label="Следующий вопрос" ${selectedQuestionIndex + 1 < count ? '' : 'disabled'}>›</button>
      </div>
      <button class="button primary editor-add-question" data-action="add-question">＋ Добавить вопрос</button>
    </footer>
  </div>`;
}

function questionHtml(q, i) {
  return `<div class="question-item" data-q-index="${i}">
    <div class="editor-question-controls"><!-- question-type --><div class="field"><label>Время на ответ, сек.<input type="number" min="5" max="180" data-seconds="${i}" value="${esc(q.seconds || 20)}"></label></div></div>
    <div class="field question-text-field"><label>Текст вопроса<textarea data-q-text="${i}" rows="2" placeholder="Введите текст вопроса">${esc(q.text)}</textarea></label></div>
    <!-- question-media -->
    <div class="field editor-answers"><label>Варианты ответа</label><div class="option-list">${q.options.map((option, index) => `<div class="option-row">
      <input type="radio" name="correct-${i}" data-correct="${i}" value="${index}" ${q.correct === index ? 'checked' : ''} aria-label="Вариант ${index + 1} — правильный ответ">
      <input type="text" data-option="${i}-${index}" value="${esc(option)}" placeholder="Вариант ${index + 1}" aria-label="Вариант ${index + 1}">
      <button class="question-remove" data-action="remove-option" data-q="${i}" data-o="${index}" aria-label="Удалить вариант ${index + 1}">×</button></div>`).join('')}</div>
      <button class="button secondary" data-action="add-option" data-index="${i}">＋ Добавить вариант ответа</button></div>
    <details class="editor-advanced"><summary>Дополнительные настройки</summary>
      <div class="field"><label>Пояснение (необязательно)<input data-explanation="${i}" value="${esc(q.explanation || '')}"></label></div>
    </details>
  </div>`;
}
function readEditor() {
  const questions = structuredClone(editing.questions);
  document.querySelectorAll('.question-item').forEach(element => {
    const index = Number(element.dataset.qIndex);
    const options = [...element.querySelectorAll(`[data-option^="${index}-"]`)].map(input => input.value.trim());
    questions[index] = { ...questions[index], text: element.querySelector(`[data-q-text="${index}"]`)?.value.trim() || '', options, correct: Number(element.querySelector(`[data-correct="${index}"]:checked`)?.value ?? 0), seconds: Number(element.querySelector(`[data-seconds="${index}"]`)?.value || 20), explanation: element.querySelector(`[data-explanation="${index}"]`)?.value.trim() || '' };
  });
  const themeSelect = document.getElementById('quiz-theme');
  const autoNext = document.getElementById('auto-next')?.checked ?? editing.autoNext === true;
  const theme = CinemaQuizTheme.normalize(themeSelect ? {
    mode: themeSelect.value,
    accent: document.getElementById('quiz-theme-accent').value,
    background: document.getElementById('quiz-theme-background').value
  } : editing.theme);
  return { ...editing, id: editing.id || crypto.randomUUID(), title: (document.getElementById('quiz-title')?.value ?? editing.title ?? '').trim(), description: document.getElementById('quiz-desc')?.value.trim() ?? editing.description ?? '', category: editing.category || 'Общие знания', icon: editing.icon || defaultQuizIcon, shuffle: document.getElementById('shuffle')?.checked ?? editing.shuffle ?? false, showExplanation: document.getElementById('show-explanation')?.checked ?? (editing.showExplanation !== false), autoNext, theme, questions, created: editing.created || Date.now() };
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
function leaveEditorAllowed(draft) {
  if (view !== 'editor') return true;
  if (editorMediaBusy()) return false;
  return JSON.stringify(draft || readEditor()) === savedEditorSnapshot ||
    confirm('Есть несохранённые изменения. Закрыть редактор без сохранения?');
}

document.addEventListener('click', event => {
  if (event.target.closest('.topbar [data-action="home"], .topbar [data-action="join"]') && !leaveEditorAllowed()) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}, true);

function addEditorQuestion() {
  if (editorMediaBusy()) return;
  editing = readEditor();
  editing.questions.push({ text: '', options: ['', '', '', ''], correct: 0, seconds: 20, explanation: '' });
  selectedQuestionIndex = editing.questions.length - 1; editorSection = 'questions'; render();
}
function removeEditorQuestion(index) {
  if (editorMediaBusy()) return;
  if (!editing.questions[index] || !confirm('Удалить вопрос ' + (index + 1) + ' из черновика?')) return;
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
    if (!leaveEditorAllowed(draft)) return;
    setView('home'); return;
  }
  editing = draft;
  const index = Number(button.dataset.index);
  if (command === 'duplicate' && draft.questions[index]) {
    draft.questions.splice(index + 1, 0, structuredClone(draft.questions[index]));
    selectedQuestionIndex = index + 1;
  }
  if (command === 'select' && draft.questions[index]) selectedQuestionIndex = index;
  editorSection = command === 'settings' ? 'settings' : 'questions'; render();
});
document.addEventListener('input', event => {
  if (!event.target.matches('[data-q-text]')) return;
  const index = Number(event.target.dataset.qText), label = document.querySelector(`[data-editor-row="${index}"] .question-list-title`);
  if (label) {
    label.textContent = event.target.value.trim() || 'Новый вопрос';
    label.closest('.question-select').title = label.textContent;
  }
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
  if (!q.questions.length) { toast('Добавьте хотя бы один вопрос'); return; }
  const invalid = q.questions.findIndex(questionProblem);
  if (invalid >= 0) {
    editing = q;
    selectedQuestionIndex = invalid;
    editorSection = 'questions';
    render();
    const missingContent = questionProblem(q.questions[invalid]) === 'content';
    document.querySelector(missingContent ? '[data-q-text]' : '[data-correct]')?.focus();
    toast(missingContent ? `Заполните вопрос ${invalid + 1} и добавьте минимум два ответа` :
      `Отметьте заполненный правильный ответ в вопросе ${invalid + 1}`);
    return;
  }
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
document.addEventListener('click',e=>{const el=e.target.closest('[data-action]');if(!el)return;const a=el.dataset.action;const id=el.dataset.id;if(a==='home')setView('home');if(a==='new')startEdit();if(a==='edit')startEdit(id);if(a==='play')playStart(id);if(a==='share')shareQuiz(id);if(a==='delete-quiz')confirmDeleteQuiz(id);if(a==='confirm-delete-quiz'){el.disabled=true;deleteQuiz(id)}if(a==='copy-link'){const input=document.getElementById('share-link');if(input)navigator.clipboard?.writeText(input.value).then(()=>toast('Ссылка скопирована')).catch(()=>{input.select();document.execCommand('copy');toast('Ссылка скопирована')})}if(a==='download-qr'){const canvas=document.querySelector('#qr-stage canvas'),img=document.querySelector('#qr-stage img');const src=canvas?.toDataURL('image/png')||img?.src;if(src){const link=document.createElement('a');link.href=src;link.download='qr-viktorina.png';link.click()}else toast('QR-код пока не готов')}if(a==='save-quiz')saveQuiz();if(a==='add-question')addEditorQuestion();if(a==='remove-question')removeEditorQuestion(Number(el.dataset.index));if(a==='add-option'){const q=readEditor();q.questions[Number(el.dataset.index)].options.push('');editing=q;setView('editor')}if(a==='remove-option'){const q=readEditor();const qi=Number(el.dataset.q),oi=Number(el.dataset.o);if(q.questions[qi].options.length<=2){toast('Нужно оставить хотя бы два ответа');return}q.questions[qi].options.splice(oi,1);if(q.questions[qi].correct===oi)q.questions[qi].correct=0;else if(q.questions[qi].correct>oi)q.questions[qi].correct--;editing=q;setView('editor')}if(a==='next'){gameIndex++;answered=false;render()}if(a==='answer')answer(Number(el.dataset.index));if(a==='replay')playStart(id);if(a==='join')setView('join');if(a==='close-modal')closeModal();if(a==='export-one')exportQuiz(readEditor());if(a==='export-all')exportAll();if(a==='import')document.getElementById('import-file').click();if(a==='join-game')toast('Сетевые комнаты подключаются после настройки облака')});
document.addEventListener('change',e=>{if(e.target.id==='import-file')importFile(e.target.files[0])});
function exportQuiz(q){download(`${slug(q.title)||'viktorina'}.json`,JSON.stringify(q,null,2),'application/json');toast('Файл викторины скачан')}
function exportAll(){download('moi-viktoriny.json',JSON.stringify(quizzes,null,2),'application/json');toast('Экспорт готов')}
function download(name,data,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type}));a.download=name;a.click();URL.revokeObjectURL(a.href)}
function slug(s){return s.toLowerCase().replace(/[^a-zа-яё0-9]+/gi,'-').replace(/^-|-$/g,'')}
function importFile(file){if(!file)return;const reader=new FileReader();reader.onload=()=>{try{const data=JSON.parse(reader.result),items=Array.isArray(data)?data:[data];const valid=items.filter(q=>q&&q.title&&Array.isArray(q.questions));if(!valid.length)throw 0;valid.forEach(q=>{if(!q.id)q.id=crypto.randomUUID();quizzes.unshift(q)});save();setView('home');toast(`Импортировано викторин: ${valid.length}`)}catch{toast('Не удалось прочитать файл викторины')}};reader.readAsText(file)}
document.addEventListener('click',e=>{if(e.target.id==='import-file')return});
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


// Online rooms use Cloud Firestore.
var firebaseApp=null,firebaseAuth=null,firebaseDb=null,firebaseStore=null,currentUser=null,liveRoom=null,roomPublic=null,roomPlayers={},roomAnswers={},roomRefs=[],liveClock=null,autoRevealRetryAt=0,revealingIdx=null;
// The display uses the host's monotonic clock. Firestore enforces the voting deadline.
const hostClockOrigin = Date.now() - performance.now();
const siteNavItems = document.querySelectorAll('.topbar .nav-item');
function updateSiteNavigation() {
  const section = ['home', 'editor', 'play', 'host'].includes(view) ? 'home'
    : ['join', 'player'].includes(view) ? 'join' : null;
  siteNavItems.forEach(button => {
    const active = button.dataset.action === section;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'location');
    else button.removeAttribute('aria-current');
  });
}
function render(){document.body.classList.toggle('workbench', !document.body.classList.contains('quiz-guest') && ['home', 'editor', 'admin'].includes(view));updateSiteNavigation();const root=document.getElementById('app');if(view==='home')root.innerHTML=homeHtml();if(view==='editor'){root.innerHTML=editorHtml();scrollSelectedEditorQuestion();}if(view==='play')root.innerHTML=playHtml();if(view==='join')root.innerHTML=joinHtml();if(view==='host'){updateFinalCeremony();const screen=document.querySelector('.live-projector');if(screen&&document.fullscreenElement===screen){const template=document.createElement('template');template.innerHTML=hostHtml();const nextScreen=template.content.querySelector('.live-projector');screen.className=nextScreen.className;screen.style.cssText=nextScreen.style.cssText;delete screen.dataset.videoLayout;screen.replaceChildren(...nextScreen.childNodes)}else root.innerHTML=hostHtml();}if(view==='player')root.innerHTML=playerHtml();if(view==='play'&&activeQuiz&&gameIndex<activeQuiz.questions.length&&!answered)startClock();if(view==='host')startHostClock();if(view==='player')startPlayerClock();applyCurrentQuizTheme();renderRoomStatus(root)}
function setView(v) {
  if (v !== view && liveRoom?.role === view) detachRoom();
  if (v !== 'join') roomRecovery = null;
  view = v;
  render();
}
function questionProblem(question) {
  const filled = value => typeof value === 'string' && value.trim();
  if (!filled(question?.text) || !Array.isArray(question.options) || question.options.filter(filled).length < 2) return 'content';
  return filled(question.options[question.correct]) ? '' : 'correct';
}

function quizRow(quiz, index) {
  const id = esc(quiz.id);
  const title = esc(quiz.title);
  const created = new Date(quiz.created || NaN);
  const date = Number.isFinite(created.getTime()) ? created.toLocaleDateString('ru-RU') : '—';
  return `<tr><td class="catalog-number"><span>${index + 1}</span></td>
    <th scope="row" class="catalog-name"><div>${coverImageHtml(quiz, 'catalog-thumbnail') || ' <span class="catalog-thumbnail catalog-fallback" aria-hidden="true">🎬</span>'}<span>${title}</span></div></th>
    <td class="catalog-count"><span class="catalog-mobile-label" aria-hidden="true">Вопросов </span>${quiz.questions.length}</td>
    <td class="catalog-date"><span class="catalog-mobile-label" aria-hidden="true">Создана </span>${date}</td>
    <td class="catalog-controls"><div class="card-actions">
      <button class="button secondary" data-action="edit" data-id="${id}">Изменить</button>
      <button class="button secondary" data-action="play" data-id="${id}">Играть отдельно</button>
      <button class="button primary" data-action="host-game" data-id="${id}">Экран ожидания</button>
      <div class="catalog-more">${workspaceMenu('quiz-actions-' + index, 'Действия викторины «' + title + '»',
        `<button type="button" class="workspace-delete" data-action="delete-quiz" data-id="${id}">Удалить викторину</button>`)}</div>
    </div></td></tr>`;
}
let roomConnection = null, roomRecovery = null, roomOffline = !navigator.onLine;
function roomIsReady() {
  return !roomOffline && (!roomConnection ||
    (roomConnection.public && roomConnection.answer && !roomConnection.error));
}
function roomIssue(error) {
  return ['permission-denied', 'unauthenticated'].includes(error.code) ? 'room-access' :
    String(error.code || '').startsWith('room-') ? error.code : 'room-unavailable';
}
const roomMessages = {
  'room-access': 'Нет доступа к комнате. Проверьте, под какой учётной записью вы вошли.',
  'room-owner': 'Комната принадлежит другой учётной записи. Войдите под аккаунтом ведущего, который её создал.',
  'room-missing': 'Комната недоступна или удалена. Проверьте код или ссылку у ведущего.',
  'room-finished': 'Игра уже завершилась. Итоги доступны участникам, которые вошли в эту комнату.',
  'room-snapshot': 'На этом устройстве нет снимка викторины. Откройте ссылку в исходном браузере и профиле ведущего.',
  'room-unavailable': 'Связь с комнатой потеряна. Проверьте интернет и дождитесь восстановления или нажмите «Повторить подключение».',
  'room-answer': 'Связь с комнатой есть. Проверяем, сохранился ли ваш ответ.'
};
function roomStatusHtml() {
  const error = roomRecovery?.error || roomConnection?.error;
  const state = error || (roomOffline ? 'room-unavailable' : roomRecovery?.running ? 'connecting' :
    roomConnection && !roomIsReady() ? (roomConnection.public ? 'room-answer' : roomConnection.stale ? 'room-unavailable' : 'connecting') :
      view === 'player' && pendingLiveAnswer?.unknown ? 'room-answer' : '');
  if (!state) return '';
  const action = ['room-owner', 'room-access'].includes(state) && roomRecovery?.role === 'host'
    ? '<button class="button secondary" type="button" onclick="showAdminLogin()">Войти</button>'
    : ['room-finished', 'room-snapshot'].includes(state) ? '' :
      '<button class="button secondary" data-action="room-retry">Повторить подключение</button>';
  return '<aside class="room-connection" role="status" data-room-status="' + state + '"><span>' +
    (roomMessages[state] || 'Подключаемся к комнате. Дождитесь актуального состояния.') + '</span>' + action + '</aside>';
}
function renderRoomStatus(root) {
  if (!['host', 'player', 'join'].includes(view)) return;
  const target = (view === 'host' ? root.querySelector('.live-projector') : root.querySelector('[data-phone-status]')) || root;
  target.insertAdjacentHTML('afterbegin', roomStatusHtml());
  if (view === 'host' && !roomIsReady()) {
    root.querySelectorAll('[data-action="live-start"],[data-action="live-reveal"],[data-action="live-next"],[data-action="live-finish"]').forEach(button => { button.disabled = true; });
  }
}
function livePlayerScore() {
  const score = roomPublic?.leaderboard?.find(row => row.nickname === liveRoom.nickname)?.score ??
    roomPlayers[liveRoom.uid]?.score ?? 0;
  return Number(score) || 0;
}
function detachRoom() {
  detachListenersOnly();
  finalCeremony = { code: null, status: null, started: null };
  liveRoom = null; roomPublic = null; roomPlayers = {}; roomAnswers = {};
  roomConnection = null; roomRecovery = null; pendingLiveAnswer = null;
}
function watchRef(ref, fn, channel) {
  const connection = roomConnection;
  const receive = snapshot => {
    if (roomConnection !== connection) return;
    if (snapshot.metadata?.fromCache || roomOffline) {
      if (channel) {
        if (channel === 'public' && connection.public && liveRoom.role === 'host') liveRoom.resumePending = true;
        connection[channel] = false;
        connection.stale = true;
        if (pendingLiveAnswer) pendingLiveAnswer.unknown = true;
        render();
      }
      return;
    }
    if (snapshot.metadata?.hasPendingWrites) return;
    if (channel) connection[channel] = true;
    fn(snapshot);
  };
  ref.on('value', receive, error => {
    if (roomConnection !== connection) return;
    connection.error = roomIssue(error);
    if (pendingLiveAnswer) pendingLiveAnswer.unknown = true;
    render();
  });
  roomRefs.push({ref, fn: receive});
}
function watchRoomState(base) {
  watchRef(base.child('public'), snapshot => {
    roomPublic = snapshot.val();
    if (roomPublic && liveRoom.resumePending) {
      liveRoom.resumePending = false;
      liveRoom.resumeVideoIndex = roomPublic.idx;
    }
    if (!roomPublic) roomConnection.error = 'room-missing';
    else if (roomConnection.error === 'room-missing') roomConnection.error = null;
    render();
  }, 'public');
}
function retryRoom() {
  if (roomOffline) return;
  if (liveRoom?.role === 'host') {
    liveRoom.resumePending = true;
    watchHostRoom();
  }
  else if (liveRoom?.role === 'player') watchPlayerRoom();
  else if (roomRecovery?.roleUnavailable) location.reload();
  else if (roomRecovery?.role === 'host') openRoomFromHash(roomRecovery.canHost);
  else if (roomRecovery?.role === 'player') {
    roomRecovery.running = false;
    recoverLivePlayer(roomRecovery.code, roomRecovery.nickname);
  }
  render();
}
window.addEventListener('offline', () => {
  roomOffline = true;
  if (roomRecovery?.running) roomRecovery = { ...roomRecovery, running: false, error: 'room-unavailable' };
  if (roomConnection) {
    roomConnection.public = false;
    roomConnection.answer = liveRoom?.role !== 'player';
    roomConnection.stale = true;
  }
  if (pendingLiveAnswer) pendingLiveAnswer.unknown = true;
  if (view === 'host' || view === 'player' || (view === 'join' && roomRecovery)) render();
});
window.addEventListener('online', () => {
  roomOffline = false;
  if (view === 'host' || view === 'player' || (view === 'join' && roomRecovery)) retryRoom();
});
function detachListenersOnly(){if(liveClock)clearInterval(liveClock);roomRefs.forEach(r=>r.ref.off('value',r.fn));roomRefs=[]}
function legacyHostHtml(){if(!liveRoom||!roomPublic)return `<div class="panel">Подключаем игру…</div>`;const code=liveRoom.code,players=Object.values(roomPlayers),status=roomPublic.status;let body='';if(status==='lobby')body=`<div class="live-lobby">${qrWithQuizCover(liveRoom.quiz, '<div class="qr-stage" id="room-qr">Загрузка QR-кода…</div>')}<div class="room-code-box"><small>КОД ИГРЫ</small><strong>${code}</strong><p>Зрители сканируют QR-код и вводят никнейм на телефоне.</p><div class="connected-count">${players.length} ${plural(players.length,'игрок подключён','игрока подключено','игроков подключено')}</div><div class="player-pills">${players.map(p=>`<span>${esc(p.nickname||'Игрок')}</span>`).join('')||'<span>Ожидаем участников…</span>'}</div><button class="button primary" data-action="live-start" ${players.length?'':'disabled'}>Начать викторину</button></div></div>`;else if(status==='question')body=`<div class="projector-question"><div class="projector-kicker">ВОПРОС ${roomPublic.idx+1} ИЗ ${roomPublic.total}</div><div class="projector-timer" id="host-timer">—</div><h2>${esc(roomPublic.question||'')}</h2><div class="projector-options">${(roomPublic.options||[]).map((x,i)=>`<div class="projector-option"><b>${String.fromCharCode(65+i)}</b>${esc(x)}</div>`).join('')}</div><p class="tip">Игроки отвечают на телефонах · ответили: ${Object.values(roomAnswers).filter(a=>a&&a[roomPublic.idx]!=null).length}</p><button class="button primary" data-action="live-reveal">Показать ответы</button></div>`;else if(status==='reveal')body=`<div class="projector-question"><div class="projector-kicker">ОТВЕТ</div><h2>${esc(roomPublic.question||'')}</h2><div class="projector-options">${(roomPublic.options||[]).map((x,i)=>`<div class="projector-option ${i===roomPublic.correctIndex?'is-correct':''}"><b>${String.fromCharCode(65+i)}</b>${esc(x)} ${i===roomPublic.correctIndex?'✓':''}</div>`).join('')}</div><div class="editor-tools"><button class="button primary" data-action="live-next">${roomPublic.idx+1>=roomPublic.total?'Завершить игру':'Следующий вопрос →'}</button>${roomPublic.idx+1<roomPublic.total?'<button class="button ghost" data-action="live-finish">Закончить игру</button>':''}</div></div>`;else body=`<div class="projector-question"><div class="result-emoji">🏆</div><h2>${status==='finished'?'Игра завершена':'Комната закрыта'}</h2><button class="button secondary" data-action="home">К моим викторинам</button></div>`;return `<div class="live-head"><div><div class="eyebrow">ТРАНСЛЯЦИЯ НА ЭКРАНЕ</div><h1 class="page-title">${esc(roomPublic.title)}</h1></div><div class="room-badge">КОД <b>${code}</b></div></div><div class="live-projector panel">${body}</div><div class="live-host-footer"><span>Подключено: ${players.length}</span><div><button class="button secondary" data-action="fullscreen">На весь экран</button> <button class="button ghost" data-action="leave-live">Выйти из комнаты</button></div></div>`}
function cinemaBrand() {
  return '<div class="cinema-brand"><span class="brand-mark" aria-hidden="true">Ц</span><span>Кинотеатр <b>Центральный</b></span></div>';
}
function cinemaHostHtml(video = false) {
  const { status, idx, total, options = [], correctIndex } = roomPublic;
  const waiting = status === 'lobby' && !video, watching = status === 'lobby' && video, revealed = status === 'reveal';
  const players = Object.keys(roomPlayers).length;
  const last = idx + 1 >= total;
  const controls = waiting
    ? `<button class="button primary" data-action="live-start" ${players ? '' : 'disabled'}>Начать викторину</button>`
    : watching ? '' : revealed ? (last ? '' : `<button class="button primary" data-action="live-next">Следующий вопрос →</button>
      <button class="button ghost" data-action="live-finish">Закончить игру</button>`)
      : '<button class="button primary" data-action="live-reveal">Показать ответы</button>';
  const toolbar = `<div class="cinema-controls">${controls}
    <button class="button ghost" data-action="fullscreen">На весь экран</button>
    <button class="button ghost" data-action="leave-live">Выйти из комнаты</button></div>`;
  const cover = coverImageHtml(liveRoom.quiz, 'cinema-cover') ||
    '<div class="cinema-cover cinema-cover-empty" aria-hidden="true">🎬</div>';
  const lobby = `<div class="cinema-lobby">
    <div class="cinema-lobby-title"><h1>${esc(roomPublic.title)}</h1>${cover}
      <p class="cinema-chip">Подключились: <strong>${players}</strong> ${plural(players, 'игрок', 'игрока', 'игроков')}</p></div>
    <div class="cinema-lobby-join"><p class="cinema-chip cinema-code">Код игры <strong>${esc(liveRoom.code)}</strong></p>
      <div id="room-qr" class="qr-stage cinema-qr">Загрузка QR-кода…</div>
      <p class="cinema-join-tip"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="6" y="2" width="12" height="20" rx="2"/><path d="M10 5h4m-3 14h2"/></svg><span>Отсканируйте QR-код<br>и присоединяйтесь к игре</span></p></div>
  </div>`;
  const media = video ? '<div class="cinema-video-slot"></div>' :
    roomPublic.image ? `<figure class="cinema-question-image"><img src="${esc(roomPublic.image)}" alt="Фото к вопросу"></figure>` : '';
  const count = Object.values(roomAnswers).filter(answers => answers?.[idx] != null).length;
  const timer = status !== 'question' || roomPublic.votingClosed ? '' : `<div class="cinema-timer" aria-label="Оставшееся время в секундах">
    <svg viewBox="0 0 104 104" aria-hidden="true"><circle cx="52" cy="52" r="46"/><circle class="cinema-timer-ring" cx="52" cy="52" r="46" pathLength="100"/></svg>
    <span id="host-timer">—</span></div>`;
  const question = `<header class="cinema-meta ${timer ? 'has-timer' : ''}"><span class="cinema-chip">Вопрос <strong>${idx + 1}</strong> из ${total}</span>
    ${watching ? '' : `<span class="cinema-chip" id="cinema-answer-count">Ответили: <strong>${count}</strong> из ${players}</span>`}${timer}</header>
    <div class="cinema-question ${media ? 'has-photo' : ''} ${revealed ? 'is-revealed' : ''}" style="--option-rows:${media ? options.length : Math.ceil(options.length / 2)}">${media}
      <div class="cinema-question-copy"><h2>${esc(roomPublic.question || '')}</h2><ol class="cinema-options">
        ${options.map((option, index) => {
          const correct = revealed && index === correctIndex;
          return `<li class="${correct ? 'is-correct' : ''}"><b>${String.fromCharCode(65 + index)}</b><span>${esc(option)}</span>${correct ? '<span aria-label="Правильный ответ">✓</span>' : ''}</li>`;
        }).join('')}</ol></div></div>`;
  return `<div class="live-projector panel cinema-stage ${waiting ? 'cinema-waiting' : 'cinema-round'}${video ? ' cinema-video-round' : ''}">
    <div class="cinema-seats" aria-hidden="true"></div>${cinemaBrand()}${waiting ? lobby : question}${toolbar}</div>`;
}
function hostHtml() {
  const status = roomPublic?.status;
  if (status === 'finished' && liveRoom) return cinemaFinalHtml();
  if (liveRoom && hasStartCountdown(roomPublic)) {
    return `<div class="live-projector panel cinema-stage cinema-waiting">
      <div class="cinema-seats" aria-hidden="true"></div>${cinemaBrand()}
      <div class="cinema-start-countdown"><h1>Викторина начинается</h1><strong id="start-countdown">${countdownSecondsLeft(roomPublic)}</strong></div>
      <div class="cinema-controls"><button class="button ghost" data-action="fullscreen">На весь экран</button><button class="button ghost" data-action="leave-live">Выйти из комнаты</button></div></div>`;
  }
  const isVideo = liveRoom?.quiz?.questions[roomPublic?.idx]?.type === 'video';
  return liveRoom && (status === 'lobby' && roomPublic.idx < 0 ||
    !isVideo && ['question', 'reveal'].includes(status)) ? cinemaHostHtml() : legacyHostHtml();
}
const startCountdownDuration = 7000;
const answerDisplayDuration = 6000;
let scheduledReveal = null;
let countdownRetryAt = 0;

function hasStartCountdown(room) {
  return room?.status === 'lobby' && room.idx === -1 && firestoreMillis(room.countdownStartedAt) != null;
}

function countdownSecondsLeft(room) {
  const elapsed = Date.now() - firestoreMillis(room.countdownStartedAt);
  return Math.max(0, Math.min(7, Math.ceil((startCountdownDuration - elapsed) / 1000)));
}

function startCountdownClock(onElapsed) {
  const tick = () => {
    if (!hasStartCountdown(roomPublic)) return;
    const remaining = countdownSecondsLeft(roomPublic);
    const label = document.getElementById('start-countdown');
    if (label) label.textContent = remaining || '…';
    if (!remaining) onElapsed?.();
  };
  liveClock = setInterval(tick, 100);
  tick();
}

function startHostClock() {
  if (liveClock) clearInterval(liveClock);
  const lastReveal = view === 'host' && liveRoom && roomPublic?.status === 'reveal' &&
    roomPublic.idx + 1 >= liveRoom.quiz.questions.length;
  const autoAdvance = view === 'host' && roomPublic?.status === 'reveal' &&
    (lastReveal || liveRoom?.quiz.autoNext === true);
  if (!autoAdvance) scheduledReveal = null;
  if (view !== 'host' || !roomPublic) return;
  if (hasStartCountdown(roomPublic)) {
    startCountdownClock(() => {
      if (!roomIsReady() || performance.now() < countdownRetryAt) return;
      countdownRetryAt = performance.now() + 2000;
      advanceLiveRoom('lobby', -1, () => ({ ...liveQuestionData(0), countdownStartedAt: null }),
        room => hasStartCountdown(room) && countdownSecondsLeft(room) === 0).catch(liveError);
    });
    return;
  }
  if (autoAdvance) {
    const { code } = liveRoom, { idx } = roomPublic;
    if (scheduledReveal?.code !== code || scheduledReveal.idx !== idx) {
      scheduledReveal = { code, idx, nextAttempt: performance.now() + answerDisplayDuration };
    }
    const reveal = scheduledReveal;
    liveClock = setInterval(async () => {
      if (scheduledReveal !== reveal || !roomIsReady() || performance.now() < reveal.nextAttempt) return;
      const video = document.querySelector('.cinema-video-round .video-stage video');
      if (video && !video.paused && !video.ended) return;
      reveal.nextAttempt = performance.now() + 2000;
      try {
        await hostNext();
      } catch (error) {
        if (scheduledReveal === reveal && roomIsReady()) liveError(error);
      }
    }, 500);
    return;
  }
  if (roomPublic.status === 'lobby') {
    const target = document.getElementById('room-qr');
    if (!target) return;
    if (!window.QRCode) { target.textContent = 'QR-код недоступен. Введите код игры на телефоне.'; return; }
    target.innerHTML = '';
    new QRCode(target, { text: roomJoinUrl(liveRoom.code), width: 250, height: 250, correctLevel: QRCode.CorrectLevel.M });
    return;
  }
  if (roomPublic.status !== 'question' || !roomIsReady()) return;
  const tick = () => {
    if (!roomPublic || roomPublic.status !== 'question' || !roomIsReady()) return;
    const remaining = roomPublic.deadline - hostClockOrigin - performance.now();
    const left = Math.max(0, Math.ceil(remaining / 1000));
    const label = document.getElementById('host-timer');
    if (label) {
      const ring = label.closest('.cinema-timer');
      label.textContent = left;
      if (ring) {
        ring.classList.toggle('is-low', left <= 5);
        const percent = Math.max(0, Math.min(100, remaining / ((roomPublic.seconds || 20) * 10)));
        ring.style.setProperty('--ring-offset', String(100 - percent));
      }
    }
    if ((roomPublic.votingClosed || left === 0) && performance.now() >= autoRevealRetryAt) {
      autoRevealRetryAt = performance.now() + 2000;
      revealLiveQuestion(true);
    }
  };
  tick();
  liveClock = setInterval(tick, 500);
}
function phoneIcon(type) {
  const paths = {
    lobby: '<circle cx="12" cy="7" r="3"/><path d="M5 20v-3a7 7 0 0 1 14 0v3zM4 10a2.5 2.5 0 0 1 1-4m15 4a2.5 2.5 0 0 0-1-4M2 19v-3a4 4 0 0 1 3-4m17 7v-3a4 4 0 0 0-3-4"/>',
    watching: '<rect x="3" y="10" width="13" height="10" rx="2"/><circle cx="6" cy="6" r="3"/><circle cx="13" cy="5" r="4"/><path d="m16 13 5-3v10l-5-3"/>',
    accepted: '<circle cx="12" cy="12" r="10"/><path d="m7 12 3 3 7-7"/>'
  };
  return `<svg class="phone-state-icon" width="76" height="76" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[type]}</svg>`;
}

function mobileRoomHtml(state, body, footer = '') {
  return `<div class="mobile-room" data-phone-state="${state}">
    ${cinemaBrand()}<div data-phone-status></div>
    <div class="phone-panel">${body}</div>${footer}
  </div>`;
}

function phoneQuestionMeta(showTimer = false) {
  return `<div class="phone-counter">
    <span>Вопрос <b>${roomPublic.idx + 1}</b> из ${roomPublic.total}</span>
    ${showTimer ? '<span id="player-timer" aria-label="Оставшееся время в секундах">—</span>' : ''}
  </div>`;
}

function phoneOptions(mine, reveal = false) {
  return `<ol class="phone-answers">${(roomPublic.options || []).map((option, index) => {
    const letter = `<b>${String.fromCharCode(65 + index)}</b>`;
    const label = `<span>${esc(option)}</span>`;
    if (!reveal) return `<li><button type="button" class="phone-answer" data-action="live-answer" data-option="${index}">${letter}${label}</button></li>`;
    const correct = index === roomPublic.correctIndex;
    const wrong = !correct && mine?.option != null && Number(mine.option) === index;
    const mark = correct ? '<span aria-label="Правильный ответ">✓</span>' :
      wrong ? '<span aria-label="Ваш неправильный ответ">×</span>' : '';
    return `<li><div class="phone-reveal-option ${correct ? 'is-correct' : wrong ? 'is-wrong' : ''}">${letter}${label}${mark}</div></li>`;
  }).join('')}</ol>`;
}

function playerVotingHtml() {
  const key = String(roomPublic.idx);
  if (pendingLiveAnswer?.key === key) {
    const message = pendingLiveAnswer.unknown ? 'Подтверждения пока нет. Дождитесь проверки ответа.' : 'Отправляем ответ…';
    return `<div class="phone-wait" role="status">${message}</div>`;
  }
  if (roomPublic.votingClosed) return '<div class="phone-wait">Голосование закрыто</div>';
  if (!roomIsReady()) return '<div class="phone-wait">Ждём актуальное состояние голосования</div>';
  return phoneOptions();
}

function playerHtml() {
  const exit = '<details class="phone-exit"><summary>Выйти из игры</summary><button class="button ghost" data-action="leave-live">Подтвердить выход</button></details>';
  if (!liveRoom || !roomPublic) return mobileRoomHtml('connecting', '<p class="phone-wait">Подключаемся…</p>', exit);
  const { status, idx, correctIndex, videoMode, videoPhase, image } = roomPublic;
  const mine = roomAnswers?.[idx];
  const score = `<span class="phone-score">Ваш счёт: <strong>${livePlayerScore()}</strong></span>`;
  if (status === 'lobby') {
    if (hasStartCountdown(roomPublic)) return mobileRoomHtml('lobby', `<div class="phone-message phone-start-countdown">
      <h2>Викторина начинается</h2><strong id="start-countdown">${countdownSecondsLeft(roomPublic)}</strong></div>`, exit);
    if (videoPhase === 'watching') return mobileRoomHtml('watching', `${phoneQuestionMeta()}
      <div class="phone-message">${phoneIcon('watching')}<h2>Смотрите на большой экран</h2>
        <p>${videoMode === 'B' ? 'Голосование откроется с началом видео.' : 'Голосование откроется после просмотра.'}</p></div>`, exit);
    return mobileRoomHtml('lobby', `<div class="phone-message">${phoneIcon('lobby')}
      <h2>Вы в игре, ${esc(liveRoom.nickname)}!</h2><p>Ожидаем начала викторины.</p></div>`, exit);
  }
  if (status === 'finished') return phoneFinalHtml(exit);
  const photo = !videoMode && image ? `<img class="phone-question-image" src="${esc(image)}" alt="Фото к вопросу">` : '';
  const question = `${photo}<h2 class="phone-question">${esc(roomPublic.question || '')}</h2>`;
  if (status === 'reveal') {
    const correct = mine && Number(mine.option) === Number(correctIndex);
    const pending = !mine && !roomIsReady();
    const result = pending ? 'Проверяем ваш ответ' : correct ? 'Верно! +1000' : mine ? 'Ваш ответ неверный' : 'Ответ пропущен';
    return mobileRoomHtml(correct ? 'correct' : mine ? 'incorrect' : pending ? 'checking' : 'skipped',
      `${phoneQuestionMeta()}${question}${phoneOptions(mine, true)}
        <p class="phone-result">${result} · ${score}</p>`, exit);
  }
  if (mine) return mobileRoomHtml('accepted', `${phoneQuestionMeta()}
    <div class="phone-message phone-wait" role="status">${phoneIcon('accepted')}<h2>Ответ принят!</h2><p>Ожидаем остальных игроков.</p></div>`, exit);
  return mobileRoomHtml(videoMode ? 'video-vote' : 'question',
    `${phoneQuestionMeta(roomIsReady() && !roomPublic.votingClosed)}
      ${videoMode === 'B' ? '<p class="video-phone-hint">Смотрите на большой экран · отвечайте ниже</p>' : ''}
      ${question}${playerVotingHtml()}<div class="phone-score-line">${score}</div>`, exit);
}

function joinHtml() {
  if (roomRecovery?.role === 'host') return `<div class="join-wrap"><a class="back-link" href="#" data-action="leave-live">← К викторинам</a><h1 class="page-title">Возврат в комнату ${esc(roomRecovery.code)}</h1></div>`;
  const linkedCode = (new URLSearchParams(location.hash.slice(1)).get('room') || '').replace(/\D/g, '').slice(0, 6);
  const code = roomRecovery?.code || linkedCode;
  const input = `<label for="room-code">Код игры</label><input id="room-code" inputmode="numeric" placeholder="Например, 482193" maxlength="6" value="${esc(code)}">`;
  return mobileRoomHtml('join', `<div class="phone-join">
    <h1>Подключиться к викторине</h1>
    <p>${linkedCode ? 'Введите никнейм, чтобы присоединиться.' : 'Введите код с экрана ведущего и свой никнейм.'}</p>
    <div class="phone-join-fields">
      ${linkedCode ? `<details class="phone-join-code"><summary>Код игры <b>${esc(code)}</b></summary>${input}</details>` : input}
      <label for="player-name">Никнейм</label><input id="player-name" value="${esc(roomRecovery?.nickname || '')}" maxlength="20" placeholder="Ваш никнейм" autocomplete="nickname">
      <button class="phone-join-submit" type="button" data-action="join-live">Присоединиться</button>
    </div></div>`, '<a href="#" class="phone-back" data-action="leave-live">Назад</a>');
}
document.addEventListener('click',async e=>{const el=e.target.closest('[data-action]');if(!el)return;const a=el.dataset.action;try{if(a==='room-retry'){retryRoom();return}if(['live-start','live-reveal','live-next','live-finish','live-answer'].includes(a)&&!roomIsReady())return;if(a==='host-game')createLiveRoom(el.dataset.id);if(a==='join-live')joinLiveRoom();if(a==='live-start')await beginLiveQuiz();if(a==='live-reveal')await revealLiveQuestion();if(a==='live-next')await hostNext();if(a==='live-finish')await firebaseDb.ref('rooms/'+liveRoom.code+'/public').update({status:'finished'});if(a==='live-answer')await submitLiveAnswer(Number(el.dataset.option));if(a==='leave-live'){detachRoom();location.hash='';setView('home')} }catch(err){liveError(err)}});
/* Access bootstrap renders after Firebase restores the signed-in user. */
function startPlayerClock(){if(liveClock)clearInterval(liveClock);if(view!=='player'||!roomIsReady())return;if(hasStartCountdown(roomPublic)){startCountdownClock();return}if(roomPublic?.status!=='question')return;const tick=()=>{if(roomPublic?.status!=='question')return;const left=Math.max(0,Math.ceil((votingDeadline(roomPublic)-Date.now())/1000)),el=document.getElementById('player-timer');if(el)el.textContent=left};tick();liveClock=setInterval(tick,500)}
document.addEventListener('click',e=>{const el=e.target.closest('[data-action="fullscreen"]');if(el){const target=document.querySelector('.live-projector');if(target?.requestFullscreen)target.requestFullscreen().catch(()=>toast('Не удалось включить полный экран'))}});

var questionHtmlBeforePhoto=questionHtml;
questionHtml=function(q,i){
 const html=questionHtmlBeforePhoto(q,i);
 const img=q.image?'<div class="q-image-preview"><img src="'+esc(q.image)+'" alt="Фото к вопросу"><button class="question-remove" data-action="remove-image" data-index="'+i+'">Убрать фото</button></div>':'<div class="q-image-preview image-preview-empty">Фото к вопросу не добавлено</div>';
 const field='<div class="field image-question-field"><label>Фото к вопросу (необязательно)</label><div class="image-upload-row"><label class="image-upload-label">＋ Добавить фотографию<input type="file" data-image-file="'+i+'" accept="image/*"></label><span class="image-limit-note">Изображение автоматически сожмётся</span></div>'+img+'<input type="hidden" data-q-image="'+i+'" value="'+esc(q.image||'')+'"></div>';
 return q.type === 'video' ? html.replace('<!-- question-media -->', '<input type="hidden" data-q-image="'+i+'" value="'+esc(q.image||'')+'">') : html.replace('<!-- question-media -->',field);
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
  refreshQuestionType(index, data);
  toast('Фото добавлено к вопросу');
 }catch(err){if(input.isConnected){input.value='';preview.className='q-image-preview image-preview-empty';preview.textContent='Фото не добавлено'}toast(err.message||'Не удалось обработать фото')}
 finally{input.dataset.processing=''}
});
document.addEventListener('click',e=>{
 const remove=e.target.closest('[data-action="remove-image"]');
 if(remove){const item=remove.closest('.question-item'),idx=remove.dataset.index;item.querySelector('[data-q-image="'+idx+'"]').value='';const input=item.querySelector('[data-image-file="'+idx+'"]');if(input)input.value='';const preview=item.querySelector('.q-image-preview');preview.className='q-image-preview image-preview-empty';preview.textContent='Фото к вопросу не добавлено';refreshQuestionType(idx, '')}
});
var renderBeforePhotos=render;
render=function(){
 renderBeforePhotos();
 let src='',target=null;
 if(view==='play'&&activeQuiz&&activeQuiz.questions[gameIndex]){src=activeQuiz.questions[gameIndex].image||'';target=document.querySelector('.play-question')}
 else if(view==='host'&&roomPublic?.image&&!document.querySelector('.cinema-stage')){src=roomPublic.image;target=document.querySelector('.projector-question h2')}
 if(src&&target){const img=document.createElement('img');img.className='question-image';img.src=src;img.alt='Фото к вопросу';target.insertAdjacentElement('afterend',img)}
};
var saveQuizBeforePhoto=saveQuiz;
saveQuiz=function(){if(pendingCoverUpload){toast('Подождите, обложка ещё обрабатывается');return}if(document.querySelector('[data-image-file][data-processing="1"]')){toast('Подождите, фото ещё обрабатывается');return}return saveQuizBeforePhoto()};


/* Firestore migration: compat adapter keeps the existing room UI while storing
   the room, players, and answers as separate Firestore documents. */

var pendingLiveAnswer = null;

async function submitLiveAnswer(option) {
  if (!roomIsReady() || !liveRoom || liveRoom.role !== 'player' || roomPublic?.status !== 'question' || roomPublic.votingClosed) return;
  if (!Number.isInteger(option) || option < 0 || option >= roomPublic.options.length) return;
  const { code, uid } = liveRoom;
  const key = String(roomPublic.idx);
  if (pendingLiveAnswer?.key === key || roomAnswers?.[key]) return;
  const request = { key, unknown: false };
  pendingLiveAnswer = request;
  const timeout = setTimeout(() => {
    if (pendingLiveAnswer !== request) return;
    request.unknown = true;
    render();
  }, 5000);
  render();
  try {
    const ref = firebaseDb.collection('rooms').doc(code).collection('answers').doc(uid);
    await ref.set({ byQuestion: { [key]: { option, at: firebase.firestore.FieldValue.serverTimestamp() } } }, { merge: true });
    if (liveRoom?.code === code && liveRoom.uid === uid) roomAnswers[key] ??= { option };
    if (pendingLiveAnswer === request) pendingLiveAnswer = null;
  } catch (error) {
    if (pendingLiveAnswer === request) {
      request.unknown = true;
      if (roomIsReady()) watchPlayerRoom();
    }
    if (error.code === 'permission-denied') throw new Error('Сервер отклонил эту отправку. Проверяем, сохранился ли ответ ранее.');
    if (!['unavailable', 'deadline-exceeded', 'cancelled'].includes(error.code)) throw error;
  } finally {
    clearTimeout(timeout);
    if (pendingLiveAnswer === request && !request.unknown) pendingLiveAnswer = null;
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
   let source;
   if(parts.length===2)source=roomDoc();
   else if(parts[2]==='players'&&parts.length===3)source=playerCol();
   else if(parts[2]==='answers'&&parts.length===3)source=answerCol();
   else if(parts[2]==='players'&&parts.length>=4)source=playerCol().doc(parts[3]);
   else if(parts[2]==='answers'&&parts.length>=4)source=answerCol().doc(parts[3]);
   else source=roomDoc();
   const unsub=source.onSnapshot({includeMetadataChanges:true},
    s=>fn({...snap(valFrom(s)),metadata:s.metadata}),e=>err&&err(e));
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
 if(!cfg||!cfg.apiKey||cfg.apiKey.startsWith('PASTE_')||!cfg.projectId)throw new Error('Внесите Firebase Web App config в index.html.');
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
 roomConnection = { public: false, answer: true };
 watchRoomState(base);
 watchRef(base.child('players'),s=>{roomPlayers=s.val()||{};render()});
 watchRef(base.child('answers'),s=>{
  roomAnswers=s.val()||{};
  const counter=document.querySelector('#cinema-answer-count strong');
  if(counter && roomPublic) counter.textContent=Object.values(roomAnswers).filter(answers=>answers?.[roomPublic.idx]!=null).length;
 })
}
function watchPlayerRoom(){
 detachListenersOnly();const base=firebaseDb.ref('rooms/'+liveRoom.code);
 roomConnection = { public: false, answer: false };
 watchRoomState(base);
 watchRef(base.child('answers/'+liveRoom.uid),s=>{
  roomAnswers=Object.fromEntries(Object.entries(s.val()||{}).filter(([, answer])=>answer.at!=null));
  if (pendingLiveAnswer && (pendingLiveAnswer.unknown || roomAnswers[pendingLiveAnswer.key])) pendingLiveAnswer = null;
  render();
 }, 'answer');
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
 if (!roomIsReady() || liveRoom?.role !== 'host' || roomPublic?.status !== 'question') return;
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
 const idx = roomPublic?.idx;
 if (roomPublic?.status !== 'reveal') return;
 const next = idx + 1;
 await advanceLiveRoom('reveal', idx,
   () => next >= liveRoom.quiz.questions.length ? { status: 'finished' } : liveQuestionData(next));
}

const pendingRoomTransitions = new Set();
async function advanceLiveRoom(status, index, makeUpdate, canAdvance = () => true) {
 if (!roomIsReady() || liveRoom?.role !== 'host' || roomPublic?.status !== status || roomPublic.idx !== index) return;
 const { code } = liveRoom;
 if (pendingRoomTransitions.has(code)) return;
 const ref = firebaseDb.collection('rooms').doc(code);
 pendingRoomTransitions.add(code);
 try {
  await firebaseDb.runTransaction(async transaction => {
   const current = (await transaction.get(ref)).data()?.public;
   if (view !== 'host' || liveRoom?.code !== code || current?.status !== status || current.idx !== index || !canAdvance(current)) return;
   transaction.set(ref, { public: { ...current, ...makeUpdate() } }, { merge: true });
  });
 } finally {
  pendingRoomTransitions.delete(code);
 }
}

async function beginLiveQuiz() {
 if (!Object.keys(roomPlayers).length) return;
 await advanceLiveRoom('lobby', -1,
  () => ({ countdownStartedAt: firebase.firestore.FieldValue.serverTimestamp() }),
  room => !hasStartCountdown(room));
}

document.addEventListener('keydown', event => {
 if (view !== 'host' || liveRoom?.role !== 'host' || !roomIsReady() || !roomPublic ||
     event.defaultPrevented || event.repeat || event.isComposing ||
     event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
     event.target.closest?.('input, textarea, select, [contenteditable], [role="dialog"]') ||
     !['PageDown', 'ArrowRight', 'ArrowDown', 'Enter', ' '].includes(event.key)) return;
 const screen = document.querySelector('.live-projector');
 if (!screen || document.getElementById('modal-root')?.childElementCount) return;
 const { status, videoPhase } = roomPublic;
 let selector;
 if (status === 'lobby' && videoPhase === 'watching' && screen.querySelector('video')?.paused) {
  selector = '[data-video-command="play"]';
 } else if (status === 'lobby' && !hasStartCountdown(roomPublic)) {
  selector = '[data-action="live-start"]';
 } else if (status === 'question') {
  selector = '[data-action="live-reveal"]';
 } else if (status === 'reveal') {
  selector = '[data-action="live-next"]';
 }
 const control = selector && screen.querySelector(selector);
 if (!control || control.disabled) return;
 event.preventDefault();
 control.click();
});
async function joinLiveRoom(){
 const code = (document.getElementById('room-code')?.value || '').replace(/\D/g, '');
 const nickname = (document.getElementById('player-name')?.value || '').trim();
 if (code.length !== 6) { toast('Введите шестизначный код игры.'); return; }
 if (nickname.length < 2 || nickname.length > 20) { toast('Никнейм должен содержать от 2 до 20 символов.'); return; }
 await recoverLivePlayer(code, nickname);
}
function setRoomIssue(attempt, error) {
 if (roomRecovery !== attempt || view !== 'join') return;
 attempt.running = false;
 attempt.error = roomIssue(error);
 render();
}
async function recoverLivePlayer(code, nickname = '') {
 if (!/^\d{6}$/.test(code) || (roomRecovery?.running && roomRecovery.code === code && roomRecovery.nickname === nickname)) return;
 const attempt = roomRecovery = { code, role: 'player', nickname, running: !roomOffline };
 if (roomOffline) { setRoomIssue(attempt, { code: 'room-unavailable' }); return; }
 render();
 try {
  const user = await ensureFirebase(), room = firebaseDb.collection('rooms').doc(code);
  const player = room.collection('players').doc(user.uid);
  const [roomSnapshot, playerSnapshot] = await Promise.all([room.get({ source: 'server' }), player.get({ source: 'server' })]);
  const pub = roomSnapshot.data()?.public;
  if (roomRecovery !== attempt || view !== 'join' || currentUser?.uid !== user.uid) return;
  if (!pub) { setRoomIssue(attempt, { code: 'room-missing' }); return; }
  let participant = playerSnapshot.data();
  if (!participant) {
   if (pub.status === 'finished') { setRoomIssue(attempt, { code: 'room-finished' }); return; }
   if (!nickname) { roomRecovery = null; render(); return; }
   const nicknameKey = roomNicknameKey(nickname), nickRef = room.collection('nicknames').doc(nicknameKey);
   participant = await firebaseDb.runTransaction(async tx => {
    const [existing, nick, latest] = await Promise.all([tx.get(player), tx.get(nickRef), tx.get(room)]);
    if (existing.exists) return existing.data();
    if (!latest.data()?.public) throw Object.assign(new Error(), { code: 'room-missing' });
    if (latest.data().public.status === 'finished') throw Object.assign(new Error(), { code: 'room-finished' });
    if (nick.exists && nick.data().uid !== user.uid) throw Object.assign(new Error('Такой никнейм уже занят. Придумайте другой.'), { code: 'nickname-taken' });
    const data = { nickname, nicknameKey, score: 0 };
    tx.set(player, data);
    tx.set(nickRef, { uid: user.uid, nickname });
    return data;
   });
  }
  if (roomRecovery !== attempt || view !== 'join' || currentUser?.uid !== user.uid) return;
  detachRoom();
  liveRoom = { code, role: 'player', uid: user.uid, nickname: participant.nickname };
  roomPublic = pub; roomPlayers = { [user.uid]: participant };
  history.replaceState(null, '', roomJoinUrl(code));
  watchPlayerRoom(); setView('player');
 } catch (error) {
  if (error.code === 'nickname-taken' && roomRecovery === attempt) { attempt.running = false; render(); toast(error.message); }
  else setRoomIssue(attempt, error);
 }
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
function leaderboardHtml(list = roomPublic?.leaderboard || [], nickname) {
 if (!list.length) return '<p class="final-empty">Пока нет игроков</p>';
 return `<div class="final-table-wrap" tabindex="0" role="region" aria-label="Итоговый рейтинг">
   <table class="live-leaderboard results-table">
    <thead><tr><th scope="col">Место</th><th scope="col">Игрок</th><th scope="col">Баллы</th><th scope="col">Время</th></tr></thead>
    <tbody>${list.map(player => {
      const own = player.nickname === nickname;
      return `<tr class="${own ? 'is-self' : ''}" ${own ? 'aria-current="true"' : ''}>
        <td>${player.place ?? '—'}</td><th scope="row">${esc(player.nickname || 'Игрок')}</th>
        <td>${Number(player.score || 0)}</td><td>${finalAnswerTime(player.correctTimeMs)}</td></tr>`;
    }).join('')}</tbody></table></div>`;
}

const finalTimeFormat = new Intl.NumberFormat('ru', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
function finalAnswerTime(ms) {
 return Number.isFinite(ms) ? finalTimeFormat.format(ms / 1000) + ' с' : '—';
}

function podiumHtml(list) {
 const groups = [2, 1, 3].map(place => ({ place, players: list.filter(player => player.place === place) }))
   .filter(group => group.players.length);
 if (!groups.length) return '';
 return `<section class="final-podium" aria-label="Пьедестал">
   ${groups.map(({ place, players }) => `<div class="final-tier" data-place="${place}">
     <span class="final-medal" aria-label="Место ${place}">${place}</span>
     <ul>${players.slice(0, 2).map(player => `<li>${esc(player.nickname)}</li>`).join('')}</ul>
     ${players.length > 2 ? `<span class="final-tie">Ещё ${players.length - 2} на этом месте</span>` : ''}
     <strong>${Number(players[0].score || 0)} баллов</strong>
   </div>`).join('')}</section>`;
}

const finalCeremonyRooms = new Set();
let finalCeremony = { code: null, status: null, started: null };

function updateFinalCeremony() {
 const code = liveRoom?.code, status = roomPublic?.status;
 const sameRoom = code === finalCeremony.code;
 let started = sameRoom && status === 'finished' ? finalCeremony.started : null;
 if (sameRoom && finalCeremony.status === 'reveal' && status === 'finished' && !finalCeremonyRooms.has(code)) {
   finalCeremonyRooms.add(code);
   started = performance.now();
 }
 finalCeremony = { code, status, started };
}

function cinemaFinalHtml() {
 const list = roomPublic.leaderboard || [];
 const elapsed = finalCeremony.started == null ? Infinity : (performance.now() - finalCeremony.started) / 1000;
 const animated = elapsed < 5.7;
 return `<div class="live-projector panel cinema-stage cinema-final ${animated ? 'with-ceremony' : ''}"
      ${animated ? `style="--final-elapsed:${-elapsed}s"` : ''}>
   <div class="cinema-seats" aria-hidden="true"></div>${cinemaBrand()}
   <h1 class="final-title">Итоги игры</h1>
   <div class="cinema-final-results">
     ${podiumHtml(list)}
     <section class="final-list" aria-label="Лучшие 10 игроков">${leaderboardHtml(list.slice(0, 10))}</section>
   </div>
   <footer class="final-footer">
     ${list.length ? '<p>Поздравляем победителей!</p>' : ''}
     <div class="cinema-controls"><button class="button ghost" data-action="fullscreen">На весь экран</button>
       <button class="button primary" data-action="leave-live">К моим викторинам</button></div>
   </footer></div>`;
}

function phoneFinalHtml(exit) {
 const list = roomPublic.leaderboard || [];
 const nickname = liveRoom.nickname;
 const own = list.find(player => player.nickname === nickname);
 const score = own ? Number(own.score || 0) : livePlayerScore();
 const correct = score / 1000;
 return mobileRoomHtml('finished', `<h2 class="final-title">Итоги игры</h2>
   <dl class="phone-final-personal" aria-label="Ваш результат">
     <div><dt>Ваше место</dt><dd>${own?.place != null ? `${own.place} из ${list.length}` : '—'}</dd></div>
     <div><dt>Баллы</dt><dd data-final-score>${score}</dd></div>
     <div><dt>Правильные ответы</dt><dd>${Number.isInteger(correct) && correct >= 0 ? correct : '—'}</dd></div>
     <div><dt>Время правильных ответов</dt><dd>${finalAnswerTime(own?.correctTimeMs)}</dd></div>
   </dl>
   ${podiumHtml(list)}
   ${leaderboardHtml(list, nickname)}
   <p class="phone-final-thanks">Спасибо за игру!</p>`, exit);
}
async function openRoomFromHash(canHost, roleUnavailable = false) {
 const params = new URLSearchParams(location.hash.slice(1)), code = params.get('room'), hostCode = params.get('host');
 if (!code && !hostCode) return;
 if (view === 'host' && liveRoom?.role === 'host' && liveRoom.code === hostCode && !code) return;
 if (view === 'player' && liveRoom?.role === 'player' && liveRoom.code === code) return;
 setView('join');
 if (code) { await recoverLivePlayer(code); return; }
 const attempt = roomRecovery = { code: hostCode, role: 'host', canHost, roleUnavailable, running: !roomOffline };
 render();
 if (roleUnavailable || roomOffline) { setRoomIssue(attempt, { code: 'room-unavailable' }); return; }
 if (!canHost) { setRoomIssue(attempt, { code: 'room-access' }); return; }
  if (!/^\d{6}$/.test(hostCode)) { setRoomIssue(attempt, { code: 'room-missing' }); return; }
 try {
  const user = await ensureFirebase();
  const snapshot = await firebaseDb.collection('rooms').doc(hostCode).get({ source: 'server' });
  if (roomRecovery !== attempt || view !== 'join' || currentUser?.uid !== user.uid) return;
  const data = snapshot.data();
  if (!data?.public) { setRoomIssue(attempt, { code: 'room-missing' }); return; }
  if (data.hostUid !== user.uid) { setRoomIssue(attempt, { code: 'room-owner' }); return; }
  let quiz;
  try { quiz = JSON.parse(sessionStorage.getItem('kviz_host_' + hostCode) || localStorage.getItem('kviz_host_' + hostCode)); }
  catch { /* Missing or unreadable local snapshot. */ }
  if (!quiz?.questions?.length || (data.public.idx >= 0 && !quiz.questions[data.public.idx])) {
   setRoomIssue(attempt, { code: 'room-snapshot' }); return;
  }
  detachRoom();
  liveRoom = { code: hostCode, role: 'host', uid: user.uid, quiz, resumePending: true, resumeVideoIndex: data.public.idx };
  roomPublic = data.public;
  watchHostRoom(); setView('host');
 } catch (error) { setRoomIssue(attempt, error); }
}
