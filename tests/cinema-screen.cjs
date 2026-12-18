const assert = require('node:assert/strict');
const path = require('node:path');

module.exports = async function ({ evaluate, waitFor, cdp, profile, fs }) {
  await evaluate(`(async () => {
    const quiz = sampleQuiz(), code = '516207';
    const canvas = document.createElement('canvas');
    canvas.width = 480; canvas.height = 270;
    const art = canvas.getContext('2d');
    art.fillStyle = '#283455'; art.fillRect(0, 0, 480, 270);
    art.fillStyle = '#efc184'; art.beginPath(); art.arc(350, 78, 42, 0, 2 * Math.PI); art.fill();
    art.fillStyle = '#674566'; art.beginPath(); art.moveTo(0, 240); art.lineTo(175, 102); art.lineTo(480, 250); art.fill();
    quiz.coverImage = canvas.toDataURL('image/webp');
    const room = CinemaQuizLocalTest.db.collection('rooms').doc(code);
    await room.set({ hostUid: 'local-author', public: { title: quiz.title, status: 'lobby', idx: -1, total: quiz.questions.length } });
    await room.collection('players').doc('viewer').set({ nickname: 'Лея', score: 0 });
    // The isolated server excludes the external QR encoder. Check its inputs without simulating an image.
    window.QRCode = function (_, options) { window.projectorQr = options; };
    QRCode.CorrectLevel = { M: 0 };
    liveRoom = { code, uid: 'local-author', role: 'host', quiz };
    watchHostRoom(); setView('host');
  })()`);
  const screenshot = async name => {
    const capture = await cdp('Page.captureScreenshot', { format: 'png' });
    await fs.writeFile(path.join(profile, name + '.png'), Buffer.from(capture.data, 'base64'));
  };
  await waitFor("window.projectorQr && !document.querySelector('[data-action=live-start]').disabled", 'cinema lobby and player count');
  assert.equal(await evaluate("new URL(window.projectorQr.text).hash"), '#room=516207');
  assert.equal(await evaluate("document.querySelector('.cinema-cover').src === liveRoom.quiz.coverImage"), true);
  const fits = async () => {
    const layout = await evaluate(`(() => {
    const stage = document.querySelector('.cinema-stage'), footer = stage.querySelector('.cinema-controls');
    const bounds = stage.getBoundingClientRect(), controls = footer.getBoundingClientRect();
    const controlsHidden = getComputedStyle(footer).display === 'none';
    const contentBottom = controlsHidden ? bounds.bottom : controls.top;
    const content = stage.querySelector('.cinema-lobby, .cinema-question');
    const items = [...content.querySelectorAll('h1,h2,img,li,#room-qr,.cinema-join-tip')];
    const outside = items.filter(item => {
        const rect = item.getBoundingClientRect();
        return rect.left < bounds.left - 1 || rect.right > bounds.right + 1 || rect.bottom > contentBottom + 1;
    }).map(item => [item.tagName, item.getBoundingClientRect().bottom, contentBottom]);
    return { outside, width: stage.clientWidth, height: stage.clientHeight, scrollWidth: stage.scrollWidth,
      scrollHeight: stage.scrollHeight, bottom: bounds.bottom, controls: controls.bottom,
      controlsHidden, waiting: stage.classList.contains('cinema-waiting') };
  })()`);
    assert.ok(!layout.outside.length && layout.scrollWidth <= layout.width && layout.scrollHeight <= layout.height + 1 &&
      layout.controlsHidden !== layout.waiting && layout.controls <= layout.bottom + 1, JSON.stringify(layout));
  };
  for (const [width, height] of [[1920, 1080], [1280, 720]]) {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await evaluate(`(async () => {
      await firebaseDb.ref('rooms/516207/public').update({ status:'lobby', idx:-1 });
      document.querySelector('[data-action=fullscreen]').click();
    })()`);
    await waitFor("!!document.fullscreenElement && !!document.querySelector('.cinema-lobby')", 'fullscreen cinema lobby');
    await fits();
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.cinema-controls button')]
      .filter(button => button.getClientRects().length).map(button => button.dataset.action)`), ['live-start']);
    assert.equal(await evaluate("getComputedStyle(document.querySelector('.cinema-seats')).backgroundSize"), '11% 100%');
    await screenshot('cinema-lobby-' + width);
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'PageDown', code: 'PageDown' });
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'PageDown', code: 'PageDown' });
    await waitFor("document.fullscreenElement?.querySelector('.cinema-start-countdown') && hasStartCountdown(roomPublic)", 'presenter starts countdown in fullscreen');
    assert.ok(await evaluate("countdownSecondsLeft(roomPublic) >= 6 && !document.querySelector('.cinema-options')"));
    await waitFor("roomPublic.status === 'question' && !!document.querySelector('.cinema-timer-ring')", 'question without photo');
    await fits();
    assert.ok(await evaluate(`(() => {
      const screen = document.querySelector('.cinema-stage').getBoundingClientRect();
      const timer = document.querySelector('.cinema-timer').getBoundingClientRect();
      return timer.width >= 90 && Math.abs(timer.x + timer.width / 2 - (screen.x + screen.width / 2)) < 3;
    })()`), 'large, centred question timer');
    await screenshot('cinema-question-' + width);
    await evaluate(`firebaseDb.ref('rooms/516207/public').update({ image:liveRoom.quiz.coverImage,
      question:'Кто отправился за картой облачных дорог, когда исчез свет в башне и город впервые остался без маяка?',
      options:['Пилот воздушного корабля Лея Ветрова', 'Хранитель архива за стеклянным мостом', 'Мастер часов из Нижнего города', 'Смотритель маяка на северной башне'] })`);
    await waitFor("!!document.querySelector('.cinema-question.has-photo')", 'question with photo');
    await screenshot('cinema-photo-' + width);
    await fits();
    await evaluate("firebaseDb.ref('rooms/516207/public').update({deadline:Date.now()+4200})");
    await waitFor("!!document.querySelector('.cinema-timer.is-low')", 'last seconds use the muted red ring');
    await evaluate("document.querySelector('[data-action=live-reveal]').click()");
    await waitFor("!!document.querySelector('.cinema-options .is-correct') && !document.querySelector('.cinema-timer')", 'correct answer revealed');
    await fits();
    await screenshot('cinema-reveal-' + width);
    assert.equal(await evaluate("document.querySelectorAll('.cinema-options .is-correct').length"), 1);
    await evaluate("document.exitFullscreen()");
    await waitFor("!document.fullscreenElement && getComputedStyle(document.querySelector('.cinema-controls')).display === 'flex'", 'host controls return after fullscreen');
    if (width === 1920) {
      assert.equal(await evaluate("roomPublic.status"), 'reveal');
      await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'PageDown', code: 'PageDown' });
      await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'PageDown', code: 'PageDown' });
      await waitFor("roomPublic.status==='question' && roomPublic.idx===1", 'presenter advances manually');
    } else {
      await evaluate("liveRoom.quiz.autoNext=true;render()");
      assert.ok(await evaluate("!!document.querySelector('[data-action=live-next]')"));
      await waitFor("roomPublic.status==='question' && roomPublic.idx===1", 'enabled auto advance');
    }
  }
  await evaluate("delete window.QRCode; detachRoom(); setView('home')");
  console.log('PASS cinema lobby, text and photo questions, reveal and fullscreen control visibility at 1920×1080 and 1280×720');
};
