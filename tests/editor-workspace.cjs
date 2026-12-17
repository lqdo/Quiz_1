// Reuses the isolated browser test harness and its generated MP4.
const assert = require('node:assert/strict');
const path = require('node:path');
module.exports = async function({ evaluate, waitFor, cdp, getDrag, profile, fs }) {
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await evaluate(`(async()=>{
    const canvas=document.createElement('canvas');canvas.width=32;canvas.height=32;canvas.getContext('2d').fillRect(0,0,32,32);
    window.editorPhoto=canvas.toDataURL('image/png');
    window.workspaceQuiz={...structuredClone(window.legacyFixture),id:'editor-workspace',title:'Проверка редактора',category:'Кино',icon:'🎞️',description:'Описание',questions:[
      {...window.legacyFixture.questions[0],text:'Первый вопрос',image:window.editorPhoto},
      {...structuredClone(window.videoFixture.questions[0]),text:'Видеовопрос'},
      {...window.legacyFixture.questions[1],text:'Третий вопрос'}
    ]};await save(window.workspaceQuiz);startEdit(window.workspaceQuiz.id);
  })()`);
  assert.equal(await evaluate("document.querySelectorAll('.question-item').length"), 1);
  assert.equal(await evaluate("document.querySelectorAll('[data-editor-row]').length"), 3);
  assert.equal(await evaluate("!document.getElementById('quiz-category') && !document.getElementById('quiz-icon')"), true);
  assert.equal(await evaluate("document.querySelector('.editor-question-sidebar').getBoundingClientRect().right <= document.querySelector('.editor-question-panel').getBoundingClientRect().left"), true);
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.question-type-icon'), icon => icon.getAttribute('aria-label'))"), ['Изображение', 'Видео', 'Текст']);
  await evaluate("document.querySelector('[popovertarget=question-actions-1]').click()");
  assert.equal(await evaluate("document.querySelector('#question-actions-1').matches(':popover-open')"), true);
  await evaluate("document.querySelector('#question-actions-1 [data-editor-command=duplicate]').click()");
  assert.equal(await evaluate("editing.questions.length === 4 && selectedQuestionIndex === 2 && JSON.stringify(editing.questions[1]) === JSON.stringify(editing.questions[2]) && editing.questions[1].video !== editing.questions[2].video"), true);
  await evaluate("window.originalEditorConfirm=window.confirm;window.confirm=()=>true;document.querySelector('[popovertarget=question-actions-2]').click();document.querySelector('#question-actions-2 [data-action=remove-question]').click();window.confirm=window.originalEditorConfirm");
  assert.equal(await evaluate("editing.questions.length === 3 && editing.questions[2].text === 'Третий вопрос'"), true);
  await evaluate("document.querySelector('.question-select').click()");
  await evaluate("document.querySelector('[data-q-text]').value='Изменённый первый\\nВторая строка';document.querySelector('[data-q-text]').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-correct][value=\"1\"]').checked=true;document.querySelector('[data-editor-command=select][data-index=\"1\"]').click()");
  assert.equal(await evaluate("editing.questions[0].text"), 'Изменённый первый\nВторая строка');
  assert.equal(await evaluate("editing.questions[0].image===window.editorPhoto"), true);
  assert.equal(await evaluate("document.querySelector('.question-item').dataset.qIndex"), '1');
  await evaluate("document.querySelector('[data-q-text]').value='Изменённый видеовопрос';document.querySelector('[data-video-setting=mode]').value='D';document.querySelector('[data-video-setting=volume]').value='42';document.querySelector('[data-video-setting=autoplay]').checked=true;document.querySelector('[data-editor-command=settings]').click()");
  await evaluate("document.getElementById('quiz-desc').value='Новое описание';document.getElementById('shuffle').checked=true;document.getElementById('show-explanation').checked=false");
  await evaluate(`{const bytes=Uint8Array.from(atob(window.editorPhoto.split(',')[1]),c=>c.charCodeAt(0)),file=new File([bytes],'cover.png',{type:'image/png'}),transfer=new DataTransfer();transfer.items.add(file);const input=document.getElementById('quiz-cover-file');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));}`);
  await waitFor("!pendingCoverUpload && !!editing.coverImage", 'cover saved while settings tab is open');
  await evaluate("document.querySelector('[data-editor-command=select][data-index=\"0\"]').click()");
  assert.equal(await evaluate("readEditor().description==='Новое описание' && readEditor().shuffle && !readEditor().showExplanation"), true);
  assert.equal(await evaluate("readEditor().questions[1].video.mode==='D' && readEditor().questions[1].video.volume===0.42 && readEditor().questions[1].video.autoplay && readEditor().questions[1].video.source.id===window.videoFixture.questions[0].video.source.id && !!readEditor().questions[1].video.answer"), true);
  // Switching and structural edits are blocked while a media upload owns the question.
  await evaluate("window.originalUploadCheck=CinemaQuizVideo.isUploading;CinemaQuizVideo.isUploading=()=>true;document.querySelector('[data-editor-command=select][data-index=\"2\"]').click()");
  assert.equal(await evaluate("selectedQuestionIndex"), 0);
  await evaluate("CinemaQuizVideo.isUploading=window.originalUploadCheck");
  // Drag the handle using Chrome's native drag interception, rather than calling the move helper.
  await cdp('Input.setInterceptDrags', { enabled: true });
  const points = await evaluate("(()=>{const from=document.querySelector('[data-editor-drag=\"1\"]').getBoundingClientRect(),to=document.querySelector('[data-editor-row=\"0\"]').getBoundingClientRect();return {from:{x:from.x+from.width/2,y:from.y+from.height/2},to:{x:to.x+to.width/2,y:to.y+to.height/2}}})()");
  await evaluate("window.editorDragEvents=[];for(const name of ['mousedown','mousemove','dragstart','dragend','pointerdown','pointercancel'])document.addEventListener(name,e=>window.editorDragEvents.push({name,target:e.target.className,buttons:e.buttons}),{capture:true})");
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', ...points.from });
  await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1, ...points.from });
  for (let step = 1; step <= 6; step++) await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', button: 'left', buttons: 1, x: points.from.x + (points.to.x - points.from.x) * step / 6, y: points.from.y + (points.to.y - points.from.y) * step / 6 });
  for (let i = 0; i < 30 && !getDrag(); i++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.ok(getDrag(), 'native drag started from the handle ' + JSON.stringify({ points, state: await evaluate("({drag:editorDragIndex,saving:editorSaving,events:window.editorDragEvents,upload:CinemaQuizVideo.isUploading()})") }));
  for (const type of ['dragEnter', 'dragOver', 'drop']) await cdp('Input.dispatchDragEvent', { type, ...points.to, data: getDrag() });
  await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', buttons: 0, clickCount: 1, ...points.to });
  await cdp('Input.setInterceptDrags', { enabled: false });
  assert.equal(await evaluate("editing.questions[0].type==='video' && editing.questions[1].image===window.editorPhoto && selectedQuestionIndex===1"), true, JSON.stringify(await evaluate("({questions:editing.questions.map(q=>({text:q.text,type:q.type,image:q.image===window.editorPhoto})),selected:selectedQuestionIndex,drag:editorDragIndex,events:window.editorDragEvents})")));
  await evaluate("document.querySelector('[data-editor-drag=\"1\"]').focus()");
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown', modifiers: 1 });
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowDown', code: 'ArrowDown', modifiers: 1 });
  assert.equal(await evaluate("selectedQuestionIndex===2 && editing.questions[2].correct===1"), true);
  await evaluate("document.querySelector('.editor-footer [data-action=add-question]').click()");
  assert.equal(await evaluate("selectedQuestionIndex===3 && editing.questions.length===4 && document.querySelectorAll('.question-item').length===1"), true);
  await evaluate("document.querySelector('[data-q-text]').value='Добавленный вопрос';document.querySelector('[data-option=\"3-0\"]').value='Да';document.querySelector('[data-option=\"3-1\"]').value='Нет'");
  // A failed write keeps the current draft and allows another save attempt.
  await evaluate("window.normalEditorTransaction=CinemaQuizLocalTest.db.runTransaction;CinemaQuizLocalTest.db.runTransaction=()=>Promise.reject(new Error('Simulated save failure'));saveQuiz()");
  await waitFor("!editorSaving && !document.querySelector('[data-action=save-quiz]').disabled", 'failed save unlocks editor');
  assert.equal(await evaluate("view==='editor' && document.querySelector('[data-q-text]').value==='Добавленный вопрос' && !CinemaQuizLocalTest.read('adminQuizzes/editor-workspace').questions.some(q=>q.text==='Добавленный вопрос')"), true);
  await evaluate("CinemaQuizLocalTest.db.runTransaction=window.normalEditorTransaction;window.keptQuestionInput=document.querySelector('[data-q-text]');saveQuiz()");
  await waitFor("!editorSaving && CinemaQuizLocalTest.read('adminQuizzes/editor-workspace').questions.length===4", 'save reordered draft');
  assert.equal(await evaluate("view==='editor' && selectedQuestionIndex===3 && document.querySelector('[data-q-text]')===window.keptQuestionInput"), true);
  assert.equal(await evaluate("(()=>{const q=CinemaQuizLocalTest.read('adminQuizzes/editor-workspace');return q.category==='Кино' && q.icon==='🎞️' && q.coverImage===editing.coverImage && q.questions[0].type==='video' && q.questions[2].image===window.editorPhoto && q.questions[2].correct===1 && q.questions[0].video.mode==='D' && q.description==='Новое описание'})()"), true);
  await evaluate("document.querySelector('[data-editor-command=close]').click()");
  assert.equal(await evaluate('view'), 'home');
  await fs.writeFile(path.join(profile, 'quiz-catalog.png'), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  assert.deepEqual(await evaluate("[...document.querySelectorAll('.catalog-table thead th')].map(cell => cell.textContent)"),
    ['№', 'Викторина', 'Вопросов', 'Создана', 'Действия']);
  for (const width of [1280, 981, 561, 375, 320]) {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 0, y: 0 });
    const row = await evaluate(`(() => {
      const actions = document.querySelector('[data-action=host-game][data-id=editor-workspace]').parentElement;
      const bounds = [...actions.querySelectorAll(':scope > button')].map(button => {
        const label = document.createRange();
        label.selectNodeContents(button);
        const { y, height, right } = button.getBoundingClientRect();
        return { y, height, right, lines: label.getClientRects().length };
      });
      return { bounds, right: actions.getBoundingClientRect().right };
    })()`);
    const first = row.bounds[0];
    assert.ok(row.bounds.every(button => (width < 1020 || button.y === first.y) && button.height === first.height &&
      button.lines === 1 && button.right <= row.right + 1), 'catalog action row at ' + width + ' ' + JSON.stringify(row));
  }
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await evaluate("startEdit('editor-workspace');document.querySelector('[data-editor-command=select][data-index=\"2\"]').click()");
  const screenshot = await cdp('Page.captureScreenshot', { format: 'png' });
  await fs.writeFile(path.join(profile, 'quiz-editor.png'), Buffer.from(screenshot.data, 'base64'));
  await evaluate("document.querySelector('.question-select').click();document.querySelector('[data-video-command=preview]').click()");
  await waitFor("document.querySelector('.video-preview video')?.readyState >= 2", 'video editor preview for comparison');
  await fs.writeFile(path.join(profile, 'quiz-video-editor.png'), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  assert.equal(await evaluate(`(() => {
    const form = document.querySelector('.editor-question-panel');
    const footer = document.querySelector('.editor-footer');
    const bottom = footer.getBoundingClientRect().bottom;
    form.scrollTop = form.scrollHeight;
    const visible = form.scrollTop > 0 && footer.getBoundingClientRect().bottom === bottom && bottom <= innerHeight;
    form.scrollTop = 0;
    return visible;
  })()`), true, 'editor actions stay visible when the video form scrolls');
  await evaluate("document.querySelector('[data-editor-command=settings]').click()");
  await fs.writeFile(path.join(profile, 'quiz-settings.png'), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  await evaluate(`{
    const original = download;
    try {
      download = (name, data) => { window.exportedWorkspace = JSON.parse(data); };
      document.querySelector('[data-action=export-one]').click();
    } finally { download = original; }
  }`);
  assert.equal(await evaluate("window.exportedWorkspace.questions[0].video.source.id === editing.questions[0].video.source.id"), true);
  await evaluate("document.querySelector('[data-editor-command=questions]').click()");
  await evaluate("document.querySelectorAll('.question-select')[2].click()");
  await evaluate("window.confirm=()=>true;document.querySelector('[popovertarget=question-actions-2]').click();document.querySelector('#question-actions-2 [data-action=remove-question]').click();window.confirm=window.originalEditorConfirm;saveQuiz()");
  await waitFor("!editorSaving && CinemaQuizLocalTest.read('adminQuizzes/editor-workspace').questions.length===3", 'remove selected question');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 375, height: 900, deviceScaleFactor: 1, mobile: false });
  await evaluate("document.querySelector('[data-editor-command=select][data-index=\"0\"]').click();scrollTo(0,0)");
  assert.equal(await evaluate("document.documentElement.scrollWidth<=innerWidth && document.querySelectorAll('.question-item').length===1 && !!document.querySelector('[data-video-setting=mode]')"), true, 'mobile video editor fits viewport');
  await cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await waitFor("(()=>{const handle=document.querySelector('[data-editor-drag=\"1\"]'),r=handle.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===handle})()", 'mobile sidebar transition finished');
  const touch = await evaluate("(()=>{const a=document.querySelector('[data-editor-drag=\"1\"]').getBoundingClientRect(),b=document.querySelector('[data-editor-row=\"0\"]').getBoundingClientRect();return {from:{x:a.x+a.width/2,y:a.y+a.height/2},to:{x:b.x+b.width/2,y:b.y+b.height/2}}})()");
  await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch.from] });
  for (let step = 1; step <= 5; step++) await cdp('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: touch.from.x+(touch.to.x-touch.from.x)*step/5, y: touch.from.y+(touch.to.y-touch.from.y)*step/5 }] });
  await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.equal(await evaluate("editing.questions[1].type==='video' && selectedQuestionIndex===1"), true, 'touch reorder preserves selected video question ' + JSON.stringify({ touch, state: await evaluate("({selected:selectedQuestionIndex,drag:editorDragIndex,questions:editing.questions.map(q=>({text:q.text,type:q.type})),events:window.editorDragEvents.slice(-8)})") }));
  await cdp('Emulation.setTouchEmulationEnabled', { enabled: false });
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await evaluate("window.realEditorConfirm=window.confirm;window.confirm=()=>false;document.querySelector('[data-q-text]').value='Несохранённый черновик';document.querySelector('[data-editor-command=close]').click()");
  assert.equal(await evaluate('view'), 'editor');
  await evaluate("window.confirm=()=>true;document.querySelector('[data-editor-command=close]').click();window.confirm=window.realEditorConfirm");
  assert.equal(await evaluate('view'), 'home');
  assert.equal(await evaluate("CinemaQuizLocalTest.read('adminQuizzes/editor-workspace').questions.some(q=>q.text==='Несохранённый черновик')"), false);
  await evaluate(`{
    document.getElementById('profile-data').click();
    const input = document.getElementById('import-file'), transfer = new DataTransfer();
    const copy = { ...window.exportedWorkspace, id: 'editor-import', title: 'Путешествие к маяку' };
    transfer.items.add(new File([JSON.stringify(copy)], 'journey.json', { type: 'application/json' }));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }`);
  await waitFor("document.querySelector('[data-action=edit][data-id=editor-import]')", 'imported copy in catalog');
  for (const id of ['editor-workspace', 'editor-import']) {
    await evaluate(`{
      const action = document.querySelector('[data-action=delete-quiz][data-id=${id}]');
      action.closest('.catalog-more').querySelector('.workspace-more').click();
      action.click();
      document.querySelector('[data-action=confirm-delete-quiz]').click();
    }`);
    await waitFor(`!document.querySelector('[data-action=edit][data-id=${id}]')`, 'catalog deletion confirmed');
  }
  console.log('PASS two-column question editor, native drag/touch/keyboard reorder, add/remove, selected-question drafts, media/settings preservation, save-in-place/failure, close and aligned catalog actions');
  console.log('Editor evidence: ' + path.join(profile, 'quiz-editor.png'));
};
