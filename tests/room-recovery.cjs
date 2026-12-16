const assert = require('node:assert/strict');

module.exports = async function ({ evaluate, waitFor }) {
  await evaluate(`(async () => {
    const quiz = structuredClone(window.videoFixture);
    const code = '271828';
    const ref = CinemaQuizLocalTest.db.collection('rooms').doc(code);
    await ref.set({ hostUid: 'local-author', public: { status: 'lobby', idx: -1, title: quiz.title, total: quiz.questions.length } });
    await ref.collection('players').doc('recovery-phone').set({ nickname: 'Зритель', score: 0 });
    liveRoom = { code, uid: 'local-author', role: 'host', quiz };
    watchHostRoom(); setView('host');
    const frame = document.createElement('iframe');
    frame.id = 'recovery';
    frame.src = '/?player=recovery-phone#room=' + code;
    document.body.append(frame);
  })()`);
  const phone = "document.getElementById('recovery').contentWindow";
  const doc = phone + '.document';
  await waitFor(`${doc}.querySelector('.phone-panel')?.textContent.includes('Зритель') && !document.querySelector('[data-action=live-start]').disabled`, 'registered phone automatically returns to lobby');
  await evaluate(`CinemaQuizLocalTest.setOffline(true, false); ${phone}.CinemaQuizLocalTest.setOffline(true)`);
  await waitFor(`document.querySelector('[data-room-status=room-unavailable]') && ${doc}.querySelector('[data-room-status=room-unavailable]')`, 'host cache metadata and phone offline event show lobby status');
  assert.equal(await evaluate("document.querySelector('[data-action=live-start]').disabled"), true);
  await evaluate(`CinemaQuizLocalTest.setOffline(false, false); ${phone}.CinemaQuizLocalTest.setOffline(false)`);
  await waitFor(`!document.querySelector('[data-room-status]') && !${doc}.querySelector('[data-room-status]')`, 'both lobby views resync');
  await evaluate(`(async () => {
    const code = liveRoom.code, quiz = structuredClone(liveRoom.quiz);
    quiz.questions[0].video.autoplay = true;
    quiz.questions[0].video.volume = 0;
    localStorage.setItem('kviz_host_' + code, JSON.stringify(quiz));
    await startLiveQuestion(0);
    document.getElementById('recovery').src = '/?restore=video#host=' + code;
  })()`);
  await waitFor(`${doc}.querySelector('.video-stage video')?.readyState >= 2 && !${doc}.querySelector('[data-room-status]')`, 'host restores video question');
  assert.equal(await evaluate(`(async () => {
    await new Promise(resolve => setTimeout(resolve, 200));
    const video = ${doc}.querySelector('.video-stage video');
    return video.paused && Math.abs(video.currentTime - window.videoFixture.questions[0].video.start) < 0.08 &&
      roomPublic.idx === 0 && roomPublic.videoPhase === 'watching';
  })()`), true);
  const saved = await evaluate(`(async () => {
    await firebaseDb.ref('rooms/271828/public').update({
      status: 'reveal', scoredIndex: 0, correctIndex: 0,
      leaderboard: [{ nickname: 'Зритель', score: 1000, correctTimeMs: 1000, place: 1 }]
    });
    document.getElementById('recovery').contentWindow.location.reload();
    return CinemaQuizLocalTest.read('rooms/271828').public;
  })()`);
  await waitFor(`${doc}.querySelector('.live-leaderboard')?.textContent.includes('1000') && !${doc}.querySelector('[data-room-status]')`, 'host restores revealed ranking');
  assert.deepEqual(await evaluate("CinemaQuizLocalTest.read('rooms/271828').public"), saved);
  await evaluate("localStorage.removeItem('kviz_host_271828'); document.getElementById('recovery').src='/?restore=missing#host=271828'");
  await waitFor(`${doc}.querySelector('[data-room-status=room-snapshot]')`, 'missing snapshot actionable message');
  await evaluate(`(async () => {
    await CinemaQuizLocalTest.db.collection('rooms').doc('271829').set({ hostUid: 'other', public: { status: 'lobby', idx: -1 } });
    document.getElementById('recovery').src='/?restore=owner#host=271829';
  })()`);
  await waitFor(`${doc}.querySelector('[data-room-status=room-owner]')`, 'other host account message');
  await evaluate("document.getElementById('recovery').src='/?player=recovery-phone#host=271828'");
  await waitFor(`${doc}.querySelector('[data-room-status=room-access]')`, 'player cannot restore host controls');
  await evaluate("document.getElementById('recovery').src='/?player=recovery-phone#room=271830'");
  await waitFor(`${doc}.querySelector('[data-room-status=room-missing]')`, 'missing room message');
  await evaluate(`(async () => {
    await firebaseDb.ref('rooms/271828/public').update({ status: 'finished' });
    document.getElementById('recovery').src='/?player=new-visitor#room=271828';
  })()`);
  await waitFor(`${doc}.querySelector('[data-room-status=room-finished]')`, 'finished room rejects new participant with its own message');
  await evaluate("document.getElementById('recovery').remove(); detachRoom(); setView('home')");
  console.log('PASS lobby connection metadata and recovery, existing participant, host video restore, missing snapshot and room ownership');
};
