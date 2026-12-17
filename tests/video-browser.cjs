// Run with Node.js 22+ and Chrome. No Firebase SDK, network services or npm packages.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const port = 8011, debugPort = 9224;
const chromePath = process.env.CINEMAQUIZ_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let server, browser, socket, profile;
async function main() {
  profile = await fs.mkdtemp(path.join(os.tmpdir(), 'cinemaquiz-video-test-'));
  server = spawn(process.execPath, [path.join(root, 'tools/dev-server.cjs'), '--test', '--port', String(port)], { windowsHide: true, stdio: 'ignore' });
  browser = spawn(chromePath, ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-background-timer-throttling', '--no-first-run', '--remote-debugging-port=' + debugPort, '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  browser.on('error', error => console.error(error.message));
  let targets;
  for (let i = 0; i < 100; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json(); break; } catch { await sleep(100); }
  }
  assert.ok(targets?.[0], 'Chrome debugging endpoint is available');
  socket = new WebSocket(targets[0].webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let sequence = 0, interceptedDrag = null;
  const pending = new Map(), errors = [], network = [];
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const callback = pending.get(message.id); pending.delete(message.id);
      message.error ? callback.reject(new Error(message.error.message)) : callback.resolve(message.result);
    }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    if (message.method === 'Network.requestWillBeSent') network.push(message.params.request.url);
    if (message.method === 'Input.dragIntercepted') interceptedDrag = message.params.data;
  };
  const cdp = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  const waitFor = async (expression, label) => {
    for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(50); }
    throw new Error('Timeout: ' + label + ' ' + JSON.stringify(await evaluate("({toast:document.getElementById('toast')?.textContent,status:roomPublic?.status,phase:roomPublic?.videoPhase,media:document.querySelector('.video-message')?.textContent,phone:document.getElementById('test-phone')?.contentDocument?.body?.innerText,phoneToast:document.getElementById('test-phone')?.contentDocument?.getElementById('toast')?.textContent})")) + ' Errors: ' + errors.join('\n'));
  };
  await cdp('Runtime.enable'); await cdp('Network.enable'); await cdp('Page.enable');
  await cdp('Page.navigate', { url: `http://127.0.0.1:${port}/` });
  await cdp('Page.bringToFront');
  await waitFor("document.querySelector('[data-action=new]')", 'local author catalog');
  assert.equal(await evaluate("window.KVIZ_FIREBASE_CONFIG.projectId"), 'cinemaquiz-local-test');
  console.log('PASS isolated local startup and legacy catalog');
  await evaluate(`(async()=>{
    const mime = ['video/mp4;codecs=avc1.42001E','video/mp4'].find(type => MediaRecorder.isTypeSupported(type));
    if (!mime) throw Error('Chrome MP4 encoder not available');
    const canvas = document.createElement('canvas'); canvas.width=160; canvas.height=90;
    const context = canvas.getContext('2d'); const stream=canvas.captureStream(10);
    const recorder=new MediaRecorder(stream,{mimeType:mime}); const chunks=[];
    recorder.ondataavailable=e=>chunks.push(e.data);
    const stopped=new Promise(resolve=>recorder.onstop=resolve);
    let frame=0; const timer=setInterval(()=>{context.fillStyle=++frame%2?'#b63c47':'#e8c477';context.fillRect(0,0,160,90)},70);
    recorder.start(); await new Promise(resolve=>setTimeout(resolve,2200)); recorder.stop(); await stopped;
    clearInterval(timer); stream.getTracks().forEach(track=>track.stop());
    window.testMp4=new File(chunks,'nebesny-gorod.mp4',{type:'video/mp4'});
  })()`);
  await evaluate("document.querySelector('[data-action=new]').click()");
  assert.equal(await evaluate("editorSection==='settings' && !!document.querySelector('label[for=quiz-title]')"), true);
  await evaluate(`document.querySelector('[data-editor-command=questions]').click();
    document.querySelector('[data-q-text]').value='Черновик вопроса';
    document.querySelector('[data-action=save-quiz]').click();`);
  assert.equal(await evaluate("editorSection==='settings' && document.activeElement.id==='quiz-title' && editing.questions[0].text==='Черновик вопроса'"), true);
  await evaluate(`document.getElementById('quiz-title').value='Video Engine Test';
    document.querySelector('[data-editor-command=questions]').click();
    document.querySelector('[data-q-text]').value='Какой кадр показан?';
    document.querySelector('[data-option="0-0"]').value='Первый';
    document.querySelector('[data-option="0-1"]').value='Второй';
    const selector=document.querySelector('[data-video-type]'); selector.value='video'; selector.dispatchEvent(new Event('change',{bubbles:true}));`);
  const upload = async kind => {
    await evaluate(`{const input=document.querySelector('[data-video-kind=${kind}]');const files=new DataTransfer();files.items.add(window.testMp4);input.files=files.files;input.dispatchEvent(new Event('change',{bubbles:true}));}`);
    await waitFor(`editing.questions[0].video.${kind}?.duration > 1`, 'MP4 ' + kind + ' stored');
  };
  await upload('source'); await upload('answer');
  await evaluate(`document.querySelector('[data-video-setting=start]').value='0.2';document.querySelector('[data-video-setting=end]').value='0.8';document.querySelector('[data-video-setting=volume]').value='35';document.querySelector('[data-video-command=preview]').click();`);
  await waitFor("document.querySelector('.video-preview video')?.readyState >= 2", 'MP4 preview decoded');
  assert.equal(await evaluate("document.querySelector('.video-preview video').volume"), 0.35);
  await evaluate("document.querySelector('.video-preview [data-video-command=play]').click()");
  await waitFor("document.querySelector('.video-preview video').currentTime >= 0.79 && document.querySelector('.video-preview video').paused", 'preview trim end');
  await evaluate("document.querySelector('[data-action=save-quiz]').click()");
  await waitFor("view === 'editor' && quizzes.some(q=>q.title==='Video Engine Test')", 'video saved without closing editor');
  await evaluate("document.querySelector('[data-editor-command=close]').click()");
  await waitFor("view === 'home'", 'close saved editor');
  assert.equal(await evaluate("quizzes.find(q=>q.title==='Video Engine Test').questions[0].video.volume"), 0.35);
  console.log('PASS MP4 upload, preview, clip boundaries, volume, answer asset and save');
  // A reload proves IndexedDB is used, rather than an in-memory File/object URL.
  await cdp('Page.reload');
  await waitFor("typeof CinemaQuizVideo !== 'undefined' && quizzes.some(q=>q.title==='Video Engine Test')", 'reload catalog');
  assert.equal(await evaluate("(async()=>{const r=await CinemaQuizVideo.resolveSource(quizzes.find(q=>q.title==='Video Engine Test').questions[0].video.source);const ok=r.url.startsWith('blob:');r.release(r.url);return ok})()"), true);
  await evaluate("window.videoFixture=structuredClone(quizzes.find(q=>q.title==='Video Engine Test')); window.legacyFixture=sampleQuiz();");
  await require('./editor-workspace.cjs')({ evaluate, waitFor, cdp, getDrag: () => interceptedDrag, profile, fs });
  await require('./room-recovery.cjs')({ evaluate, waitFor });
  await require('./cinema-screen.cjs')({ evaluate, waitFor, cdp, profile, fs });
  await require('./video-cinema-screen.cjs')({ evaluate, waitFor, cdp, profile, fs });
  await require('./mobile-player.cjs')({ evaluate, waitFor, cdp, profile, fs });
  await require('./final-screens.cjs')({ evaluate, waitFor, cdp });
  for (const mode of ['A', 'B', 'C', 'D']) {
    await evaluate(`(async()=>{
      detachRoom(); const quiz=structuredClone(window.videoFixture);quiz.questions[0].video.mode='${mode}';
      quiz.questions.push(structuredClone(quiz.questions[0]));quiz.questions.push(structuredClone(window.legacyFixture.questions[0]));
      if ('${mode}' === 'D') quiz.questions[2].seconds = 3;
      liveRoom={code:'123456',uid:'local-author',role:'host',quiz}; roomAnswers={};roomPlayers={p:{nickname:'Игрок',score:0}};
      if (['C', 'D'].includes('${mode}')) await CinemaQuizLocalTest.db.collection('rooms').doc('123456').collection('answers').doc('test-phone').delete();
      await CinemaQuizLocalTest.db.collection('rooms').doc('123456').set({hostUid:'local-author',public:{status:'lobby',idx:-1,total:3}});
      watchHostRoom(); await startLiveQuestion(0);setView('host');
    })()`);
    await waitFor("document.querySelector('.video-stage video')?.readyState >= 2", mode + ' host loaded');
    if (mode === 'A') {
      await evaluate(`{const frame=document.createElement('iframe');frame.id='test-phone';frame.src='/?player=test-phone#room=123456';frame.hidden=true;document.body.append(frame)}`);
      await waitFor("document.getElementById('test-phone').contentDocument?.querySelector('#player-name')", 'real phone join form');
      await evaluate("{const doc=document.getElementById('test-phone').contentDocument;doc.getElementById('player-name').value='Телефон';doc.querySelector('[data-action=join-live]').click()}");
    }
    await waitFor("document.getElementById('test-phone').contentDocument?.querySelector('.phone-panel')?.textContent.includes('Смотрите на большой экран')", 'phone watching state');
    assert.equal(await evaluate("document.getElementById('test-phone').contentDocument.querySelectorAll('video').length"), 0);
    assert.equal(await evaluate("roomPublic.status"), 'lobby');
    assert.equal(await evaluate("roomPublic.votingStartedAt"), null);
    assert.equal(await evaluate("roomPublic.options.length"), 0);
    assert.equal(await evaluate("document.querySelector('.cinema-video-round').dataset.videoLayout==='full' && !document.querySelector('.cinema-timer') && !document.querySelector('.cinema-video-tools').open"), true);
    assert.equal(await evaluate("JSON.stringify(roomPublic).includes('provider') || JSON.stringify(roomPublic).includes('blob:')"), false);
    assert.equal(await evaluate("playerHtml().includes('Смотрите на большой экран') && !playerHtml().includes('<video')"), true);
    if (mode === 'D') assert.equal(await evaluate("roomPublic.question"), '');
    await evaluate("CinemaQuizLocalTest.resetMetrics();document.querySelector('[data-video-command=play]').click()");
    if (mode === 'B') {
      await waitFor("roomPublic.status === 'question'", 'B concurrent voting');
      assert.equal(await evaluate("document.querySelector('.video-stage video').paused"), false);
    }
    await waitFor("roomPublic.status === 'question' && document.querySelector('.video-stage video').paused", mode + ' completed and voting');
    assert.equal(await evaluate("document.querySelector('.cinema-video-round').dataset.videoLayout==='split' && !!document.querySelector('.cinema-timer')"), true);
    await waitFor("document.getElementById('test-phone').contentDocument.querySelectorAll('.phone-answer').length===4", 'phone voting opens');
    assert.equal(await evaluate('CinemaQuizLocalTest.metrics.writes'), 1, 'only the voting boundary is written, no playback progress writes');
    assert.equal(await evaluate("roomPublic.options.length"), 4);
    if (mode === 'C') assert.ok(await evaluate("Math.abs(document.querySelector('.video-stage video').currentTime-0.76)<0.08"));
    assert.ok(await evaluate("firestoreMillis(roomPublic.votingStartedAt) <= Date.now() && votingDeadline(roomPublic) > Date.now()"));
    if (mode === 'B') {
      await evaluate(`{
        const phone = document.getElementById('test-phone').contentWindow;
        phone.CinemaQuizLocalTest.holdNextAnswer(true);
        phone.document.querySelector('.phone-answer').click();
      }`);
      await waitFor("document.getElementById('test-phone').contentDocument.querySelector('.phone-wait')?.textContent.includes('Отправляем')", 'answer is sending');
      await evaluate("document.getElementById('test-phone').contentWindow.CinemaQuizLocalTest.setOffline(true); CinemaQuizLocalTest.setOffline(true)");
      await waitFor("document.getElementById('test-phone').contentDocument.querySelector('.phone-wait')?.textContent.includes('Подтверждения пока нет') && document.querySelector('[data-action=live-reveal]').disabled", 'unknown answer and blocked host controls');
      await evaluate("document.getElementById('test-phone').contentWindow.CinemaQuizLocalTest.setOffline(false); CinemaQuizLocalTest.setOffline(false)");
      await waitFor("document.getElementById('test-phone').contentDocument.querySelector('.phone-wait')?.textContent.includes('Ответ принят')", 'server-stamped answer accepted');
      await evaluate("document.getElementById('test-phone').contentWindow.location.reload()");
      await waitFor("document.getElementById('test-phone').contentDocument.querySelector('.phone-wait')?.textContent.includes('Ответ принят')", 'answer survives reconnect');
    }
    if (mode === 'C') {
      await evaluate(`{
        const phone = document.getElementById('test-phone').contentWindow;
        phone.CinemaQuizLocalTest.holdNextAnswer(false);
        phone.document.querySelector('.phone-answer').click();
        phone.CinemaQuizLocalTest.setOffline(true);
      }`);
      await waitFor("document.getElementById('test-phone').contentDocument.querySelector('.phone-wait')?.textContent.includes('Подтверждения пока нет')", 'unsaved answer stays unknown offline');
      await evaluate("document.getElementById('test-phone').contentWindow.CinemaQuizLocalTest.setOffline(false)");
      await waitFor("document.getElementById('test-phone').contentDocument.querySelector('.phone-answer')", 'retry allowed after authoritative answer lookup');
      await evaluate("document.getElementById('test-phone').contentDocument.querySelector('.phone-answer').click()");
      await waitFor("document.getElementById('test-phone').contentDocument.querySelector('.phone-wait')?.textContent.includes('Ответ принят')", 'retry is confirmed');
    }
    // Rerenders from player changes must retain the exact video element.
    await evaluate("window.retainedVideo=document.querySelector('.video-stage video');render()");
    assert.equal(await evaluate("window.retainedVideo===document.querySelector('.video-stage video')"), true);
    if (mode === 'A') {
      await evaluate("firebaseDb.ref('rooms/123456/public').update({deadline:Date.now()-1,votingStartedAt:{seconds:Math.floor(Date.now()/1000)-roomPublic.seconds-1,nanoseconds:0}})");
    } else {
      await evaluate("document.querySelector('[data-action=live-reveal]').click()");
    }
    await waitFor("roomPublic.status==='reveal'", mode + ' reveal');
    assert.equal(await evaluate("document.querySelectorAll('.cinema-options .is-correct').length===1 && !document.querySelector('.cinema-timer')"), true);
    assert.equal(await evaluate("roomPublic.idx === 0 && !!document.querySelector('[data-action=live-next]')"), true);
    await waitFor("document.getElementById('test-phone').contentDocument.querySelector('.phone-reveal-option.is-correct') && !document.getElementById('test-phone').contentDocument.querySelector('.live-leaderboard')", 'phone shows revealed option and personal score');
    if (mode === 'B') assert.equal(await evaluate("roomPublic.leaderboard[0].score === 1000 && roomPublic.leaderboard[0].correctTimeMs >= 0"), true);
    await evaluate("document.querySelector('[data-video-command=answer]').click()");
    await waitFor("document.querySelector('.video-stage video')?.readyState>=2", mode + ' answer loaded');
    await evaluate("document.querySelector('[data-video-command=play]').click()");
    await waitFor("!document.querySelector('.video-stage video').paused", mode + ' answer playing');
    await evaluate("document.querySelector('[data-video-command=pause]').click();document.querySelector('[data-video-command=layout]').click()");
    assert.equal(await evaluate("document.querySelector('.live-projector').dataset.videoLayout"), 'split');
    // Browser fullscreen survives room snapshots.
    await evaluate("document.querySelector('.cinema-video-tools').open=true");
    const point = await evaluate("(()=>{const button=document.querySelector('[data-video-command=fullscreen]');button.scrollIntoView();const r=button.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point });
    await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point });
    await waitFor("!!document.fullscreenElement", mode + ' fullscreen');
    await evaluate("render()");
    assert.equal(await evaluate("!!document.fullscreenElement"), true);
    await evaluate("document.exitFullscreen()");
    await evaluate("document.querySelector('[data-action=live-next]').click()");
    await waitFor("roomPublic.idx===1 && document.querySelector('.video-stage video')?.readyState>=2", 'preloaded next question');
    if (mode === 'D') await evaluate("document.getElementById('test-phone').contentWindow.CinemaQuizLocalTest.setOffline(true)");
    await evaluate("(async()=>{await startLiveQuestion(2)})()");
    await waitFor("roomPublic.idx===2 && roomPublic.status==='question'", 'legacy question after video');
    assert.equal(await evaluate("!!document.querySelector('.video-stage') || !!roomPublic.videoPhase || !!roomPublic.videoMode"), false);
    if (mode === 'D') {
      await evaluate("document.getElementById('test-phone').contentWindow.CinemaQuizLocalTest.setOffline(false)");
      await waitFor("document.getElementById('test-phone').contentDocument.querySelector('.phone-counter')?.textContent.includes('Вопрос 3 из 3')", 'phone resyncs to current question');
      await evaluate("document.getElementById('test-phone').contentDocument.querySelectorAll('.phone-answer')[liveRoom.quiz.questions[2].correct].click()");
      await waitFor("document.getElementById('test-phone').contentDocument.querySelector('.phone-wait')?.textContent.includes('Ответ принят')", 'answer on resumed question is confirmed');
      await waitFor("roomPublic.idx===2 && roomPublic.status==='reveal'", 'ordinary question auto-reveals at deadline');
      await evaluate("document.getElementById('test-phone').contentWindow.CinemaQuizLocalTest.setOffline(true)");
      await evaluate("document.querySelector('[data-action=live-next]').click()");
      await waitFor("roomPublic.status==='finished'", 'host finishes after reveal');
      await waitFor("document.getElementById('test-phone').contentDocument.querySelector('[data-room-status=room-unavailable]')", 'phone stays offline during finish');
      await evaluate("document.getElementById('test-phone').contentWindow.CinemaQuizLocalTest.setOffline(false)");
      await waitFor("document.getElementById('test-phone').contentDocument.querySelector('.phone-panel h2')?.textContent==='Итоги игры' && document.getElementById('test-phone').contentDocument.querySelector('.live-leaderboard')?.textContent===document.querySelector('.live-leaderboard').textContent", 'same final host and phone ranking');
      await evaluate(`{
        const frame = document.getElementById('test-phone');
        frame.hidden = false;
        frame.style.width = '320px';
        frame.contentDocument.documentElement.dataset.beforeReload = 'true';
        frame.contentWindow.location.reload();
      }`);
      await waitFor(`(() => {
        const doc = document.getElementById('test-phone').contentDocument;
        return doc.documentElement && !doc.documentElement.dataset.beforeReload &&
          doc.querySelector('.phone-panel h2')?.textContent === 'Итоги игры' &&
          doc.querySelector('.live-leaderboard')?.textContent === document.querySelector('.live-leaderboard').textContent;
      })()`, 'final ranking survives reconnect');
      assert.equal(await evaluate("document.getElementById('test-phone').contentDocument.querySelector('[data-final-score]')?.textContent"), '1000');
      assert.equal(await evaluate(`(() => {
        const doc = document.getElementById('test-phone').contentDocument;
        const table = doc.querySelector('.live-leaderboard');
        return doc.documentElement.scrollWidth <= doc.documentElement.clientWidth && table.scrollWidth <= table.clientWidth;
      })()`), true);
      await evaluate("document.getElementById('test-phone').hidden=true");
    }
    console.log('PASS mode ' + mode + ', phone isolation, answer playback, controls, fullscreen, preload, legacy transition');
  }
  // Legacy solo flow and a video solo flow use the existing author screen.
  await evaluate("detachRoom();playStart(window.legacyFixture.id,window.legacyFixture);answer(0)");
  assert.equal(await evaluate("answered && score===1"), true);
  await evaluate("playStart(window.videoFixture.id,window.videoFixture)");
  await waitFor("document.querySelector('.video-stage video')?.readyState>=2", 'solo video');
  await evaluate("answer(0)"); assert.equal(await evaluate('answered'), false);
  await evaluate("{const video=document.querySelector('.video-stage video');window.realPlay=video.play;video.play=()=>Promise.reject(new DOMException('Blocked','NotAllowedError'));document.querySelector('[data-video-command=play]').click()}");
  await waitFor("document.querySelector('.video-message').textContent.includes('Браузер заблокировал')", 'autoplay rejection feedback');
  assert.equal(await evaluate('answered'), false);
  await evaluate("{const video=document.querySelector('.video-stage video');video.play=()=>Promise.reject(new DOMException('Unsupported','NotSupportedError'));document.querySelector('[data-video-command=play]').click()}");
  await waitFor("document.querySelector('.video-message').textContent.includes('Проверьте кодек')", 'codec rejection feedback');
  await evaluate("document.querySelector('.video-stage video').play=window.realPlay");
  await evaluate("document.querySelector('[data-video-command=play]').click()");
  await waitFor("document.querySelector('.video-stage video').paused && document.querySelector('.video-stage video').currentTime>=0.79", 'solo voting');
  await evaluate("answer(0)"); assert.equal(await evaluate('answered && score===1'), true);
  console.log('PASS legacy solo questions and video solo voting gate');
  assert.equal(await evaluate("(()=>{try{CinemaQuizVideo.validate({type:'video',video:{...window.videoFixture.questions[0].video,start:2,end:1}});return false}catch{return true}})()"), true);
  assert.equal(await evaluate("CinemaQuizVideo.resolveSource({provider:'local',id:'missing'}).then(()=>false,()=>true)"), true);
  await evaluate(`(async()=>{
    const quiz=structuredClone(window.videoFixture);quiz.id='missing-asset';quiz.questions[0].video.source.id='missing';quizzes.push(quiz);
    CinemaQuizLocalTest.resetMetrics();await createLiveRoom(quiz.id);
  })()`);
  assert.equal(await evaluate('CinemaQuizLocalTest.metrics.writes'), 0, 'missing files fail preflight before a room is written');
  await evaluate(`(async()=>{
    const quiz=structuredClone(window.videoFixture);quiz.questions[0].video.source.id='missing';
    liveRoom={code:'654321',uid:'local-author',role:'host',quiz};
    await CinemaQuizLocalTest.db.collection('rooms').doc('654321').set({hostUid:'local-author',public:{status:'lobby',idx:-1}});
    watchHostRoom();await startLiveQuestion(0);setView('host');
  })()`);
  await waitFor("document.querySelector('.video-message')?.textContent.includes('Видео отсутствует')", 'missing media shown to host');
  await evaluate("document.querySelector('[data-video-command=skip]').click()");
  await waitFor("roomPublic.status==='question'", 'voting fallback after media failure');
  await evaluate("setView('home')");
  assert.equal(await evaluate("!!document.querySelector('.catalog-table tbody tr') && !document.querySelector('.stat-card')"), true);
  assert.equal(await evaluate("[...document.querySelectorAll('.catalog-count')].every(cell=>/^\\d+$/.test(cell.lastChild.textContent.trim())) && !document.querySelector('[data-action=open-settings]')"), true);
  assert.equal(await evaluate("document.getElementById('profile-admin').hidden"), true);
  await evaluate("setView('admin')"); assert.equal(await evaluate('view'), 'home');
  await evaluate("detachRoom();CinemaQuizLocalTest.signIn({uid:'test-root',email:'admin@kvizarium-b6b9d.firebaseapp.com',isAnonymous:false})");
  await waitFor("!document.getElementById('profile-admin').hidden", 'administrator profile action');
  assert.equal(await evaluate("document.querySelector('.manage-editors')===null"), true);
  await evaluate("document.querySelector('#site-profile summary').click(); document.getElementById('profile-admin').click()");
  await waitFor("document.querySelector('.admin-page') && document.querySelector('.author-permissions-form')", 'separate administrator page');
  await evaluate(`{const form=document.querySelector('.admin-page form');form.elements.username.value='testauthor';form.elements.password.value='local-test-only';form.requestSubmit()}`);
  await waitFor("document.querySelectorAll('.author-permissions-form').length===2", 'create author');
  const authorUid = await evaluate("CinemaQuizLocalTest.db.collection('quizEditors').get().then(s=>s.docs.find(d=>d.data().username==='testauthor').id)");
  assert.equal(await evaluate(`CinemaQuizLocalTest.read('quizEditors/${authorUid}').editScope`), 'own');
  await evaluate(`CinemaQuizLocalTest.signIn({uid:'${authorUid}',email:'testauthor@cinemaquiz.test',isAnonymous:false})`);
  await waitFor("view==='home' && document.getElementById('profile-admin').hidden", 'author home');
  assert.equal(await evaluate("(()=>{const id=window.videoFixture.id;return document.querySelector('[data-action=edit][data-id=\"'+id+'\"]').hidden})()"), true);
  await evaluate("startEdit(window.videoFixture.id)"); assert.equal(await evaluate('view'), 'home');
  assert.equal(await evaluate("save({...window.videoFixture,title:'Unauthorized'}).then(()=>false,()=>true)"), true);
  await evaluate("(async()=>{window.ownQuiz={...structuredClone(window.legacyFixture),id:'author-own',title:'My own quiz'};await save(window.ownQuiz);setView('home')})()");
  assert.equal(await evaluate("CinemaQuizLocalTest.read('adminQuizzes/author-own').createdBy"), authorUid);
  // A JSON import cannot forge ownership or partially replace a forbidden quiz.
  await evaluate("window.beforeImport=JSON.stringify(quizzes);window.beforeWrites=CinemaQuizLocalTest.metrics.writes");
  await evaluate("importFile(new File([JSON.stringify([{...window.ownQuiz,title:'Allowed change'},{...window.videoFixture,title:'Forbidden change'}])],'denied.json',{type:'application/json'}))");
  assert.equal(await evaluate("JSON.stringify(quizzes)===window.beforeImport && CinemaQuizLocalTest.metrics.writes===window.beforeWrites"), true);
  await evaluate(`CinemaQuizLocalTest.signIn({uid:'test-root',email:'admin@kvizarium-b6b9d.firebaseapp.com',isAnonymous:false})`);
  await waitFor("!document.getElementById('profile-admin').hidden", 'root returns');
  await evaluate("setView('admin')");
  await waitFor(`document.querySelector('form[data-uid="${authorUid}"]')`, 'author permissions form');
  await evaluate(`{const form=document.querySelector('form[data-uid="${authorUid}"]');form.elements.editScope.value='selected';form.elements.editScope.dispatchEvent(new Event('change',{bubbles:true}));form.querySelector('[name=quizIds][value="'+window.videoFixture.id+'"]').checked=true;form.requestSubmit()}`);
  await waitFor(`CinemaQuizLocalTest.read('quizEditors/${authorUid}').editScope==='selected'`, 'selected permissions saved');
  await evaluate(`CinemaQuizLocalTest.signIn({uid:'${authorUid}',email:'testauthor@cinemaquiz.test',isAnonymous:false})`);
  await waitFor("view==='home' && document.querySelector('[data-action=new]')?.hidden", 'selected author cannot create');
  assert.equal(await evaluate("(()=>{const id=window.videoFixture.id;return document.querySelector('[data-action=edit][data-id=\"'+id+'\"]').hidden})()"), false);
  assert.equal(await evaluate("document.querySelector('[data-action=edit][data-id=author-own]').hidden"), true);
  assert.equal(await evaluate("save({...window.ownQuiz,id:'new-forbidden'}).then(()=>false,()=>true)"), true);
  // A live permissions snapshot updates the UI without another login.
  await evaluate(`CinemaQuizLocalTest.db.collection('quizEditors').doc('${authorUid}').update({editScope:'all',quizIds:[]})`);
  await waitFor("!document.querySelector('[data-action=edit][data-id=author-own]').hidden && !document.querySelector('[data-action=new]').hidden", 'live permission update');
  console.log('PASS administrator page/profile menu, author creation, own/all/selected controls, ownership, guarded import and live permission changes');
  // The final reveal has one completion action, followed by the results screen.
  await evaluate(`(async()=>{liveRoom={code:'final-test',uid:'${authorUid}',role:'host',quiz:window.legacyFixture};roomPublic={status:'reveal',idx:2,total:3,options:[],leaderboard:[],title:'Final'};await CinemaQuizLocalTest.db.collection('rooms').doc('final-test').set({hostUid:'${authorUid}',public:roomPublic});watchHostRoom();setView('host')})()`);
  assert.equal(await evaluate("document.querySelectorAll('[data-action=live-next]').length===1 && !document.querySelector('[data-action=live-finish]') && document.querySelector('[data-action=live-next]').textContent==='Завершить игру'"), true);
  await evaluate("document.querySelector('[data-action=live-next]').click()");
  await waitFor("roomPublic.status==='finished' && document.querySelector('.cinema-final .final-title')?.textContent==='Итоги игры'", 'completion shows results');
  // Autoplay is saved in the editor and starts only the question, never the preview/answer/preload.
  await evaluate("detachRoom();setView('home');startEdit(window.videoFixture.id);document.querySelector('[data-video-setting=autoplay]').checked=true;window.autoplayQuiz=readEditor();window.autoplayQuiz.questions[0].video.volume=0;window.autoplayQuiz.questions[0].video.end=1.8;saveQuiz()");
  await waitFor("view==='editor' && quizzes.find(q=>q.id===window.videoFixture.id).questions[0].video.autoplay===true", 'autoplay saved');
  await evaluate("document.querySelector('[data-editor-command=close]').click()");
  await evaluate("playStart(window.autoplayQuiz.id,window.autoplayQuiz)");
  await waitFor("document.querySelector('.video-stage video')?.currentTime>0.3 && !document.querySelector('.video-stage video').paused", 'automatic video start');
  await evaluate("window.autoplayNode=document.querySelector('.video-stage video');document.querySelector('[data-video-command=pause]').click();render()");
  assert.equal(await evaluate("document.querySelector('.video-stage video')===window.autoplayNode && window.autoplayNode.paused"), true);
  await evaluate("setView('home')");
  console.log('PASS single finish/results action and saved autoplay without replay on rerender');
  assert.ok(network.every(url => url.startsWith('http://127.0.0.1:') || url.startsWith('blob:') || url.startsWith('data:')));
  assert.deepEqual(errors, []);
  const screenshot = await cdp('Page.captureScreenshot', { format: 'png' });
  await fs.writeFile(path.join(profile, 'video-engine.png'), Buffer.from(screenshot.data, 'base64'));
  console.log('PASS validation, missing file handling, no external network requests or uncaught browser errors');
  console.log('Browser evidence: ' + path.join(profile, 'video-engine.png'));
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => { socket?.close(); browser?.kill(); server?.kill(); });
