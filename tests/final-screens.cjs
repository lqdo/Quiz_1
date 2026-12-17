const assert = require('node:assert/strict');

module.exports = async function ({ evaluate, waitFor, cdp }) {
  const code = '241318';
  const phone = "document.getElementById('final-phone')";
  const doc = phone + '.contentDocument';
  await evaluate(`(async () => {
    const quiz = sampleQuiz();
    const room = CinemaQuizLocalTest.db.collection('rooms').doc('${code}');
    const pub = { title: quiz.title, status: 'reveal', idx: 0, total: 1, options: ['Ответ'], correct: 0 };
    const players = Array.from({ length: 166 }, (_, index) => ({
      nickname: 'Участник ' + String(index + 1).padStart(3, '0'),
      score: index < 3 ? 1000 : 0,
      correctTimeMs: index < 2 ? 1500 : index === 2 ? 2000 : 0
    }));
    players[165].nickname = 'ПоследнийУчастник'.repeat(4);
    players[165].correctTimeMs = null;
    window.finalFixture = rankLivePlayers(players);
    await room.set({ hostUid: 'local-author', public: { ...pub, leaderboard: finalFixture } });
    await room.collection('players').doc('final-phone').set({ nickname: players[165].nickname, score: 0 });
    liveRoom = { code: '${code}', uid: 'local-author', role: 'host', quiz };
    roomPublic = pub; watchHostRoom(); setView('host');
  })()`);
  await waitFor("roomPublic?.leaderboard?.length === 166 && document.querySelector('.cinema-stage')", 'last reveal with stored rating');
  assert.equal(await evaluate("Boolean(document.querySelector('.live-leaderboard'))"), false);
  await evaluate(`(async () => {
    await firebaseDb.ref('rooms/${code}/public').update({ status: 'finished' });
    const frame = document.createElement('iframe');
    const url = new URL(roomJoinUrl('${code}'));
    url.searchParams.set('player', 'final-phone');
    frame.id = 'final-phone';
    frame.src = url.href;
    frame.style.cssText = 'position:fixed;left:-500px;top:0;width:320px;height:568px;border:0';
    document.body.append(frame);
  })()`);
  await waitFor(`${doc}?.querySelector('[data-phone-state=finished]') && document.querySelector('.cinema-final.with-ceremony')`, 'finished screens and ceremony');
  assert.deepEqual(await evaluate(`(() => {
    const ranks = doc => [...doc.querySelectorAll('.results-table tbody td:first-child')].map(td => Number(td.textContent));
    const phoneRanks = ranks(${doc});
    return [ranks(document), phoneRanks.length, phoneRanks.every((rank, index) => rank === finalFixture[index].place),
      [...document.querySelectorAll('.final-tier')].map(tier => [Number(tier.dataset.place), tier.querySelectorAll('li').length]),
      ${doc}.querySelector('.phone-final-personal dd').textContent,
      ${doc}.querySelector('tr.is-self td:last-child').textContent,
      ${doc}.querySelector('tbody tr:nth-child(4) td:last-child').textContent];
  })()`), [[1, 1, 3, 4, 4, 4, 4, 4, 4, 4], 166, true, [[1, 2], [3, 1]], '166 из 166', '—', '0,000\u00a0с']);

  for (const [width, height] of [[1920, 1080], [1280, 720]]) {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    assert.equal(await evaluate(`(() => {
      const { bottom, right } = document.querySelector('.final-list').getBoundingClientRect();
      const footer = document.querySelector('.final-footer').getBoundingClientRect();
      return bottom <= footer.top && footer.bottom <= innerHeight && right <= innerWidth;
    })()`), true, `cinema final fits ${width} × ${height}`);
  }
  for (const width of [320, 430]) {
    await evaluate(`${phone}.style.width = '${width}px'`);
    assert.equal(await evaluate(`(() => {
      const doc = ${doc}, root = doc.documentElement, table = doc.querySelector('.final-table-wrap');
      table.scrollTop = table.scrollHeight;
      return doc.defaultView.innerWidth === ${width} && root.scrollWidth <= root.clientWidth &&
        table.scrollWidth <= table.clientWidth && table.scrollTop > 0;
    })()`), true, `full table scrolls on ${width}px phone`);
  }

  await evaluate(`{ detachRoom(); setView('home'); ${phone}.remove();
    liveRoom = { code: '${code}', uid: 'local-author', role: 'host', quiz: sampleQuiz() };
    roomPublic = { status: 'finished', leaderboard: finalFixture };
    watchHostRoom(); setView('host'); }`);
  assert.equal(await evaluate("Boolean(document.querySelector('.cinema-final.with-ceremony'))"), false);
  for (const count of [1, 2, 3, 10]) {
    assert.deepEqual(await evaluate(`(() => {
      const players = Array.from({ length: ${count} }, (_, index) =>
        ({ nickname: 'Зритель ' + index, score: 1000, correctTimeMs: index }));
      const container = document.createElement('div');
      container.innerHTML = podiumHtml(rankLivePlayers(players));
      return [...container.querySelectorAll('.final-tier')].map(tier => Number(tier.dataset.place));
    })()`), count === 1 ? [1] : count === 2 ? [2, 1] : [2, 1, 3]);
  }
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await evaluate("detachRoom(); setView('home')");
  console.log('PASS final screens, shared places, 166 entries, scrolling, ceremony and no reveal rating');
};
