// Concurrent application-level regression test. This does not emulate Firebase rules or quotas.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
const submit = source.slice(source.lastIndexOf('async function submitLiveAnswer('), source.indexOf('\nfunction firestoreRoomRef('));
const revealIndex = source.lastIndexOf('async function revealLiveQuestion(');
const reveal = source.slice(revealIndex, source.indexOf('\nasync function hostNext(', revealIndex));
const docs = new Map(), counts = { reads: 0, writes: 0, batchWrites: 0 };
const copy = value => value == null ? value : structuredClone(value);
function ref(key) {
  return { key, collection: name => collection(key + '/' + name), async get() { counts.reads++; return snapshot(key); } };
}
function snapshot(key) { return { id: key.split('/').pop(), exists: docs.has(key), data: () => copy(docs.get(key)) }; }
function collection(key) {
  return { doc: id => ref(key + '/' + id), async get() {
    const snapshots = [...docs.keys()].filter(name => name.startsWith(key + '/') && !name.slice(key.length + 1).includes('/')).map(snapshot);
    return { forEach: fn => snapshots.forEach(fn) };
  } };
}
let queue = Promise.resolve();
const db = { collection, runTransaction(fn) {
  const transaction = queue.then(async () => {
    const writes = [];
    const value = await fn({ get: doc => doc.get(), set(doc, data) { writes.push(() => { docs.set(doc.key, copy(data)); counts.writes++; }); } });
    writes.forEach(write => write()); return value;
  });
  queue = transaction.catch(() => {}); return transaction;
}, batch() {
  const writes = [];
  return { update(doc, data) { writes.push(() => docs.set(doc.key, { ...docs.get(doc.key), ...copy(data) })); }, async commit() { counts.batchWrites += writes.length; writes.forEach(write => write()); } };
} };
async function main() {
  const code = '166166', roomPath = 'rooms/' + code;
  const pub = { status: 'question', idx: 0, questionKey: '0', options: ['A', 'B'], deadline: Date.now() + 20000, videoPhase: 'voting', videoMode: 'B' };
  docs.set(roomPath, { hostUid: 'host', public: pub });
  const players = {}, clients = [];
  for (let i = 0; i < 166; i++) {
    const uid = 'player-' + i;
    players[uid] = { nickname: 'Игрок ' + i, score: 0 };
    docs.set(roomPath + '/players/' + uid, players[uid]);
    const context = { firebaseDb: db, liveRoom: { code, uid, role: 'player' }, roomPublic: copy(pub), roomAnswers: {}, pendingLiveAnswer: null, render() {} };
    vm.createContext(context); vm.runInContext(submit, context); clients.push(context);
  }
  await Promise.all(clients.map((client, i) => client.submitLiveAnswer(i % 2)));
  assert.equal(counts.writes, 166);
  for (let i = 0; i < 166; i++) assert.equal(docs.get(roomPath + '/answers/player-' + i).byQuestion['0'].option, i % 2);
  await Promise.all(clients.map(client => client.submitLiveAnswer(1)));
  assert.equal(counts.writes, 166, 'duplicate answers do not produce writes');
  const host = { firebaseDb: db, liveRoom: { code, role: 'host', quiz: { questions: [{ correct: 0 }] } }, roomPublic: copy(pub), roomPlayers: players, roomAnswers: {}, revealingIdx: null, liveError(error) { throw error; } };
  vm.createContext(host); vm.runInContext(reveal, host);
  await Promise.all([host.revealLiveQuestion(), host.revealLiveQuestion()]);
  assert.equal(counts.batchWrites, 84, '83 score updates and one room update, only once');
  const result = docs.get(roomPath).public;
  assert.equal(result.status, 'reveal'); assert.equal(result.leaderboard.length, 166);
  assert.equal(result.leaderboard.filter(player => player.score === 1000).length, 83);
  assert.ok(Buffer.byteLength(JSON.stringify(result)) < 100000, 'compact state for 166 players');
  const late = clients[1]; late.roomAnswers = {}; late.liveRoom.uid = 'late-player';
  await assert.rejects(late.submitLiveAnswer(0), /Вопрос уже сменился/);
  assert.equal(late.pendingLiveAnswer, null);
  assert.equal(counts.writes, 166);
  console.log('PASS 166 concurrent answer clients, duplicate prevention, score calculation, one reveal batch, late-answer rejection and compact leaderboard');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
