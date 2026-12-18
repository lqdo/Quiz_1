const assert = require('node:assert/strict');
const path = require('node:path');

module.exports = async function ({ evaluate, waitFor, cdp, profile, fs }) {
  const sizes = [[320, 568], [375, 667], [390, 844], [430, 932]];
  const frame = index => `document.getElementById('mobile-player-${index}')`;
  const doc = index => `${frame(index)}.contentDocument`;
  const phone = index => `${frame(index)}.contentWindow`;
  const state = (index, name) => `${doc(index)}?.querySelector('[data-phone-state=${name}]')`;
  const all = expression => sizes.map((_, index) => expression(index)).join(' && ');
  const screenshot = async (index, name) => {
    const clip = await evaluate(`(() => {
      const target = ${frame(index)};
      target.scrollIntoView();
      const box = target.getBoundingClientRect();
      return { x: box.left + scrollX, y: box.top + scrollY, width: box.width, height: box.height, scale: 1 };
    })()`);
    const { data } = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip });
    await fs.writeFile(path.join(profile, 'mobile-' + name + '.png'), Buffer.from(data, 'base64'));
  };

  await evaluate(`(async () => {
    const quiz = sampleQuiz(), code = '241317';
    const canvas = document.createElement('canvas');
    canvas.width = 480; canvas.height = 270;
    const art = canvas.getContext('2d');
    art.fillStyle = '#363358'; art.fillRect(0, 0, 480, 270);
    art.fillStyle = '#f0ce84'; art.beginPath(); art.arc(335, 83, 44, 0, 2 * Math.PI); art.fill();
    quiz.questions[0].image = canvas.toDataURL('image/webp');
    quiz.questions[0].seconds = 60;
    quiz.questions[0].options[1] = 'Фонари на мосту, который ведёт из Нижнего города к обсерватории';
    const videos = ['A', 'B', 'C', 'D'].map(mode => {
      const video = structuredClone(window.videoFixture.questions[0]);
      Object.assign(video.video, { mode, autoplay: false });
      video.seconds = 60;
      return video;
    });
    quiz.questions = [quiz.questions[0], ...videos];
    const lobby = { title: quiz.title, status: 'lobby', idx: -1, total: quiz.questions.length };
    await CinemaQuizLocalTest.db.collection('rooms').doc(code).set({ hostUid: 'local-author', public: lobby });
    liveRoom = { code, uid: 'local-author', role: 'host', quiz };
    roomPublic = lobby; watchHostRoom(); setView('host');
    const qrUrl = new URL(roomJoinUrl(code));
    ${JSON.stringify(sizes)}.forEach(([width, height], index) => {
      const target = document.createElement('iframe');
      const url = new URL(qrUrl);
      url.searchParams.set('player', 'mobile-test-' + index);
      if (index % 2) url.hash = '';
      target.id = 'mobile-player-' + index;
      target.style.cssText = 'display:block;border:0;width:' + width + 'px;height:' + height + 'px';
      target.src = url.href;
      document.body.append(target);
    });
  })()`);

  for (const index of [1, 3]) {
    await waitFor(`${doc(index)}?.querySelector('.public-gate')`, 'manual entry navigation');
    await evaluate(`${doc(index)}.querySelector('.topbar [data-action=join]').click()`);
  }
  await waitFor(all(index => state(index, 'join')), 'QR links and manual join screens');

  const fit = async () => {
    for (const [index, [width]] of sizes.entries()) {
      const result = await evaluate(`(() => {
        const doc = ${doc(index)};
        const root = doc.documentElement;
        const answers = [...doc.querySelectorAll('.phone-answer')];
        return { width: doc.defaultView.innerWidth, client: root.clientWidth, scroll: root.scrollWidth,
          state: doc.querySelector('.mobile-room').dataset.phoneState,
          buttons: answers.map(b => b.getBoundingClientRect().height) };
      })()`);
      assert.equal(result.width, width);
      assert.ok(result.scroll <= result.client && result.buttons.every(h => h >= 48 && h === result.buttons[0]), JSON.stringify(result));
    }
  };
  await fit();
  await screenshot(0, 'join-320');
  for (const index of sizes.keys()) {
    const code = `${doc(index)}.getElementById('room-code')`;
    assert.equal(await evaluate(`${code}.value`), index % 2 ? '' : '241317');
    await evaluate(`{
      if (${index} % 2) ${code}.value = '241317';
      ${doc(index)}.getElementById('player-name').value = 'Зритель ' + ${index};
      ${doc(index)}.querySelector('[data-action=join-live]').click();
    }`);
  }
  await waitFor(all(index => state(index, 'lobby')), 'registered phones wait in the lobby');
  await fit();
  await evaluate("document.querySelector('[data-action=live-start]').click()");
  await waitFor(all(index => `${doc(index)}.querySelector('#start-countdown') && !${doc(index)}.querySelector('.phone-answer')`), 'phones show the countdown before voting');
  await waitFor(all(index => `${state(index, 'question')} && ${doc(index)}.querySelector('.phone-question-image')`), 'ordinary questions and photos');
  await waitFor(`/^\\d+$/.test(document.getElementById('host-timer')?.textContent) &&
    !document.querySelector('.cinema-timer small') &&
    ${all(index => `/^\\d+$/.test(${doc(index)}.getElementById('player-timer')?.textContent)`)}`, 'countdown displays numbers alone');
  await fit();
  await screenshot(2, 'question-390');
  await evaluate(`{
    ${phone(0)}.CinemaQuizLocalTest.holdNextAnswer(true);
    ${doc(0)}.querySelector('.phone-answer').click();
  }`);
  await waitFor(`${doc(0)}.querySelector('.phone-wait')?.textContent.includes('Отправляем')`, 'sending before server confirmation');
  await evaluate(`${phone(0)}.CinemaQuizLocalTest.setOffline(true)`);
  await waitFor(`${doc(0)}.querySelector('.phone-wait')?.textContent.includes('Подтверждения пока нет')`, 'unknown result on connection loss');
  assert.equal(await evaluate(`!!${state(0, 'accepted')}`), false);
  await evaluate(`${phone(0)}.CinemaQuizLocalTest.setOffline(false)`);
  await waitFor(state(0, 'accepted'), 'retained answer confirmed after reconnect');
  await evaluate(`${doc(0)}.documentElement.dataset.beforeReload = 'true'; ${phone(0)}.location.reload()`);
  await waitFor(`${state(0, 'accepted')} && !${doc(0)}.documentElement.dataset.beforeReload`, 'registered answer reappears after reload');
  for (const [index, option] of [[1, 1], [3, 0]]) {
    await evaluate(`${doc(index)}.querySelectorAll('.phone-answer')[${option}].click()`);
    await waitFor(state(index, 'accepted'), 'answer accepted without revealing correctness');
    assert.equal(await evaluate(`!!${doc(index)}.querySelector('.is-correct, .phone-answer')`), false);
  }
  await fit();
  await evaluate("document.querySelector('[data-action=live-reveal]').click()");
  await waitFor([state(0, 'correct'), state(1, 'incorrect'), state(2, 'skipped'), state(3, 'correct')].join(' && '), 'correct, incorrect and skipped reveal');
  await fit();
  await screenshot(1, 'incorrect-375');
  assert.equal(await evaluate(`${doc(1)}.querySelectorAll('.phone-reveal-option.is-wrong').length`), 1);
  assert.equal(await evaluate(`${doc(2)}.querySelectorAll('.phone-reveal-option.is-wrong, .live-leaderboard').length`), 0);
  for (const [offset, mode] of ['A', 'B', 'C', 'D'].entries()) {
    await evaluate("document.querySelector('[data-action=live-next]').click()");
    await waitFor(`roomPublic.idx === ${offset + 1} && ${all(index => state(index, 'watching'))}`, mode + ' watching');
    await fit();
    assert.equal(await evaluate(all(index => `!${doc(index)}.querySelector('video, #player-timer, .phone-answer')`)), true);
    await waitFor("document.querySelector('.video-stage video')?.readyState >= 2", mode + ' host video ready');
    await evaluate("document.querySelector('[data-video-command=play]').click()");
    await waitFor(all(index => state(index, 'video-vote')), mode + ' voting opens');
    await fit();
    assert.equal(await evaluate(all(index => `!${doc(index)}.querySelector('video') && !!${doc(index)}.querySelector('#player-timer')`)), true);
    await evaluate(`${doc(0)}.querySelectorAll('.phone-answer')[liveRoom.quiz.questions[roomPublic.idx].correct].click()`);
    await waitFor(state(0, 'accepted'), mode + ' confirmed answer');
    await evaluate("document.querySelector('[data-action=live-reveal]').click()");
    await waitFor(`${state(0, 'correct')} && ${state(1, 'skipped')}`, mode + ' answer revealed');
    assert.equal(await evaluate(`!document.querySelector('.live-leaderboard') && ${all(index => `!${doc(index)}.querySelector('.live-leaderboard')`)}`), true);
  }
  await evaluate(`${phone(0)}.CinemaQuizLocalTest.setOffline(true)`);
  await waitFor(`${doc(0)}.querySelector('[data-room-status=room-unavailable]')`, 'phone loses connection before finish');
  await waitFor("document.querySelector('.cinema-final')", 'mixed quiz finishes automatically');
  await evaluate(`${phone(0)}.CinemaQuizLocalTest.setOffline(false)`);
  await waitFor(all(index => state(index, 'finished')), 'all phones reach the final after recovery');
  for (const index of sizes.keys()) {
    assert.equal(await evaluate(`${doc(index)}.querySelector('.results-table').textContent === document.querySelector('.results-table').textContent`), true);
  }
  assert.equal(await evaluate(`${doc(0)}.querySelector('[data-final-score]').textContent`), '5000');
  await fit();
  for (const index of sizes.keys()) await evaluate(`${frame(index)}.remove()`);
  await evaluate("detachRoom(); setView('home')");
  console.log('PASS full room flow: QR/manual join, ordinary question, video modes A–D, reconnect and shared final at 320–430px');
};
