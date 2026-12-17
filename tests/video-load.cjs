// Simulate 166 clients and controlled server arrival times. Rules are tested separately.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
const extract = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
const submit = extract('async function submitLiveAnswer(', 'function firestoreRoomRef(');
const reveal = extract('function firestoreMillis(', 'async function hostNext(');
const ranking = extract('function rankLivePlayers(', 'function leaderboardHtml(');
const timestamp = ms => ({ seconds: Math.floor(ms / 1000), nanoseconds: ms % 1000 * 1000000 });
const baseTime = 1700000000000;
const roomPath = 'rooms/166166';
const docs = new Map(), writes = [];
const serverTimestamp = Symbol('server timestamp');
const arrivals = new Map();
function snapshot(key) {
  return { id: key.split('/').pop(), data: () => structuredClone(docs.get(key)) };
}
function ref(key) {
  return {
    key, collection: name => collection(key + '/' + name),
    async set(data, options) {
      assert.equal(options.merge, true);
      const uid = key.split('/').pop();
      const [question] = Object.keys(data.byQuestion);
      const answer = data.byQuestion[question];
      assert.equal(answer.at, serverTimestamp);
      const current = docs.get(roomPath).public;
      const prior = docs.get(key)?.byQuestion || {};
      const received = arrivals.get(uid);
      if (current.status !== 'question' || current.votingClosed || question !== current.questionKey ||
          prior[question] || received >= current.votingStartedAt.seconds * 1000 + current.seconds * 1000) {
        throw Object.assign(new Error('Denied'), { code: 'permission-denied' });
      }
      docs.set(key, { byQuestion: { ...prior, [question]: { option: answer.option, at: timestamp(received) } } });
      writes.push(key);
    }
  };
}
function collection(key) {
  return { doc: id => ref(key + '/' + id), async get() {
    const snapshots = [...docs.keys()].filter(name => name.startsWith(key + '/') && !name.slice(key.length + 1).includes('/')).map(snapshot);
    return { forEach: fn => snapshots.forEach(fn) };
  } };
}
let queue = Promise.resolve();
const db = { collection, runTransaction(fn) {
  const transaction = queue.then(async () => {
    const changes = [];
    const result = await fn({ get: async doc => snapshot(doc.key), set(doc, data) { changes.push(() => {
      docs.set(doc.key, { ...docs.get(doc.key), ...structuredClone(data) });
      writes.push(doc.key);
    }); } });
    changes.forEach(write => write());
    return result;
  });
  queue = transaction.catch(() => {});
  return transaction;
} };
const client = (script, context) => {
  Object.assign(context, { roomIsReady: () => true, watchPlayerRoom() {}, setTimeout, clearTimeout });
  vm.createContext(context);
  vm.runInContext(script, context);
  return context;
};
async function main() {
  const code = '166166';
  function question(idx, start) {
    return { status: 'question', idx, questionKey: String(idx), options: ['A', 'B'], seconds: 20,
      votingStartedAt: timestamp(start), votingClosed: null, leaderboard: docs.get(roomPath)?.public.leaderboard || [] };
  }
  const pub = question(0, baseTime);
  docs.set(roomPath, { hostUid: 'host', public: pub });
  const clients = Array.from({ length: 166 }, (_, i) => {
    const uid = 'player-' + i;
    docs.set(roomPath + '/players/' + uid, { nickname: uid, score: 0 });
    arrivals.set(uid, baseTime + (i <= 2 ? 200 : 1000 + i));
    return client(submit, { firebaseDb: db, firebase: { firestore: { FieldValue: { serverTimestamp: () => serverTimestamp } } },
      liveRoom: { code, uid, role: 'player' }, roomPublic: pub, roomAnswers: {}, pendingLiveAnswer: null, render() {} });
  });
  await Promise.all(clients.slice(0, 165).map((player, i) => player.submitLiveAnswer(i % 2)));
  assert.equal(writes.length, 165);
  const resumed = clients[0];
  resumed.roomAnswers = {};
  await assert.rejects(resumed.submitLiveAnswer(1), /Сервер отклонил/);
  arrivals.set('player-165', baseTime + 20000);
  await assert.rejects(clients[165].submitLiveAnswer(0), /Сервер отклонил/);
  assert.equal(writes.length, 165);
  const host = client(reveal + ranking, { firebaseDb: db, liveRoom: { code, role: 'host', quiz: { questions: [{ correct: 0 }, { correct: 0 }] } },
    roomPublic: pub, revealingIdx: null, liveError(error) { throw error; } });
  await Promise.all([host.revealLiveQuestion(), host.revealLiveQuestion()]);
  assert.equal(writes.filter(key => key === roomPath).length, 2, 'one close and one ranking write');
  let result = docs.get(roomPath).public;
  assert.equal(result.status, 'reveal');
  assert.equal(result.leaderboard.length, 166);
  assert.equal(result.leaderboard.filter(row => row.score === 1000).length, 83);
  assert.deepEqual(result.leaderboard.slice(0, 3).map(row => [row.nickname, row.place, row.correctTimeMs]),
    [['player-0', 1, 200], ['player-2', 1, 200], ['player-4', 3, 1004]]);
  assert.ok(result.leaderboard.filter(row => row.score === 0).every(row => row.correctTimeMs === 0 && row.place === 84));
  assert.ok(Buffer.byteLength(JSON.stringify(result)) < 100000);
  const next = question(1, baseTime + 30000);
  docs.get(roomPath).public = next;
  host.roomPublic = next;
  for (const [i, elapsed, option] of [[0, 1800, 0], [2, 1, 1], [4, 300, 0]]) {
    clients[i].roomPublic = next;
    arrivals.set('player-' + i, baseTime + 30000 + elapsed);
    await clients[i].submitLiveAnswer(option);
  }
  await host.revealLiveQuestion();
  result = docs.get(roomPath).public;
  assert.deepEqual(result.leaderboard.slice(0, 3).map(row => [row.nickname, row.score, row.correctTimeMs]),
    [['player-4', 2000, 1304], ['player-0', 2000, 2000], ['player-2', 1000, 200]]);
  assert.equal(writes.filter(key => key.includes('/players/')).length, 0);
  console.log('PASS 166 clients, duplicate/late rejection, cumulative ranking, ties, wrong and missed answers, and two room writes per reveal');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
