const assert = require('node:assert/strict');
const path = require('node:path');

module.exports = async function ({ evaluate, waitFor, cdp, profile, fs }) {
  const ratios = [[320, 180], [344, 144], [240, 180], [144, 256]];
  await evaluate(`(async () => {
    const sizes = ${JSON.stringify(ratios)};
    const blobs = await Promise.all(sizes.map(async ([width, height]) => {
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const art = canvas.getContext('2d'), stream = canvas.captureStream(12);
      const mimeType = ['video/mp4;codecs=avc1.42001E','video/mp4'].find(type => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, { mimeType }), chunks = [];
      recorder.ondataavailable = event => chunks.push(event.data);
      const stopped = new Promise(resolve => { recorder.onstop = resolve; });
      function frame() {
        art.fillStyle = '#283455'; art.fillRect(0, 0, width, height);
        art.fillStyle = '#e2af6b'; art.beginPath();
        art.arc(width * .65, height * .35, Math.min(width, height) * .18, 0, 2 * Math.PI); art.fill();
      }
      recorder.start(); frame();
      const clock = setInterval(frame, 70);
      await new Promise(resolve => setTimeout(resolve, 850));
      recorder.stop(); await stopped;
      clearInterval(clock); stream.getTracks().forEach(track => track.stop());
      return new Blob(chunks, { type: 'video/mp4' });
    }));
    CinemaQuizVideo.registerProvider('projector-test', { resolve(source) {
      return { url: URL.createObjectURL(blobs[source.index]), release: url => URL.revokeObjectURL(url) };
    } });
    const quiz = sampleQuiz(), code = '320319';
    quiz.questions = sizes.map((_, index) => ({
      ...quiz.questions[0], type: 'video', video: {
        source: { provider: 'projector-test', index, duration: .8 },
        start: 0, end: .5, mode: 'A', volume: .4, layout: 'full'
      }
    }));
    await CinemaQuizLocalTest.db.collection('rooms').doc(code).set({ hostUid: 'local-author',
      public: { title: quiz.title, status: 'lobby', idx: -1, total: sizes.length } });
    liveRoom = { code, uid: 'local-author', role: 'host', quiz };
    watchHostRoom(); setView('host');
  })()`);
  const screenshot = async name => {
    const capture = await cdp('Page.captureScreenshot', { format: 'png' });
    await fs.writeFile(path.join(profile, name + '.png'), Buffer.from(capture.data, 'base64'));
  };
  for (const [index, [width, height]] of ratios.entries()) {
    const viewport = index === 0 || index === 3 ? [1920, 1080] : [1280, 720];
    await cdp('Emulation.setDeviceMetricsOverride', { width: viewport[0], height: viewport[1], deviceScaleFactor: 1, mobile: false });
    await evaluate(`startLiveQuestion(${index})`);
    await waitFor(`roomPublic.idx === ${index} && document.querySelector('.video-stage video')?.readyState >= 2`, 'video asset ready');
    await evaluate("document.querySelector('.cinema-video-round').requestFullscreen()");
    await waitFor("document.fullscreenElement?.dataset.videoLayout === 'full'", 'Cinema fullscreen');
    assert.deepEqual(await evaluate(`(() => {
      const video = document.querySelector('.video-stage video');
      return [video.videoWidth, video.videoHeight, getComputedStyle(video).objectFit, video.controls];
    })()`), [width, height, 'contain', false]);
    if (index === 0) await screenshot('video-cinema-1920');
    await evaluate(`{
      window.layoutVideo = document.querySelector('.video-stage video');
      const details = document.querySelector('.cinema-video-tools');
      details.open = true;
      const volume = details.querySelector('input[type=range]');
      volume.value = 25; volume.dispatchEvent(new Event('input'));
      document.querySelector('[data-video-command=layout]').click();
      document.querySelector('[data-video-command=skip]').click();
    }`);
    await waitFor("roomPublic.status === 'question' && document.fullscreenElement?.dataset.videoLayout === 'split'", 'Balance fullscreen with voting');
    assert.equal(await evaluate("window.layoutVideo === document.querySelector('.video-stage video') && window.layoutVideo.volume === .25"), true);
    await evaluate("document.querySelector('.cinema-video-tools').open = false");
    await evaluate("new Promise(resolve => setTimeout(resolve, 400))");
    const layout = await evaluate(`(() => {
      const stage = document.fullscreenElement;
      const frame = stage.querySelector('.video-surface').getBoundingClientRect();
      const answers = stage.querySelector('.cinema-options').getBoundingClientRect();
      const toolsHidden = [...stage.querySelectorAll('.cinema-controls, .cinema-video-tools')]
        .every(control => getComputedStyle(control).display === 'none');
      return { frameRight: frame.right, answersLeft: answers.left, answersBottom: answers.bottom,
        stageBottom: stage.getBoundingClientRect().bottom, toolsHidden,
        scrollHeight: stage.scrollHeight, height: stage.clientHeight, scrollWidth: stage.scrollWidth, width: stage.clientWidth };
    })()`);
    assert.ok(layout.frameRight <= layout.answersLeft && layout.answersBottom <= layout.stageBottom && layout.toolsHidden &&
      layout.scrollHeight <= layout.height + 1 && layout.scrollWidth <= layout.width, JSON.stringify(layout));
    if (index === 1) await screenshot('video-balance-1280');
    if (index === 3) {
      await evaluate("document.querySelector('[data-action=live-reveal]').click()");
      await waitFor("roomPublic.status === 'reveal' && document.querySelector('.cinema-options .is-correct')", 'video reveal in Balance');
      await screenshot('video-reveal-1920');
    }
    await evaluate("document.exitFullscreen()");
    await waitFor("!document.fullscreenElement && getComputedStyle(document.querySelector('.cinema-video-tools')).display !== 'none'", 'video controls return after fullscreen');
  }
  await evaluate("detachRoom(); setView('home')");
  console.log('PASS Cinema and Balance fullscreen, ratios 16:9 / 2.39:1 / 4:3 / 9:16, volume and retained video node');
};
