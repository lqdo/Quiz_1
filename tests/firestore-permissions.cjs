// Real rules regression tests against a loopback Firestore emulator only. No SDK needed.
const assert = require('node:assert/strict');
const base = 'http://127.0.0.1:8089/v1/projects/demo-cinemaquiz/databases/(default)/documents/';
function value(input) {
  if (input === null) return { nullValue: null };
  if (input instanceof Date) return { timestampValue: input.toISOString() };
  if (typeof input === 'string') return { stringValue: input };
  if (typeof input === 'boolean') return { booleanValue: input };
  if (typeof input === 'number') return Number.isInteger(input) ? { integerValue: String(input) } : { doubleValue: input };
  if (Array.isArray(input)) return { arrayValue: { values: input.map(value) } };
  return { mapValue: { fields: fields(input) } };
}
function fields(data) { return Object.fromEntries(Object.entries(data).map(([key, input]) => [key, value(input)])); }
function token(uid, email = uid + '@cinemaquiz.test') {
  const now = Math.floor(Date.now() / 1000);
  const encode = data => Buffer.from(JSON.stringify(data)).toString('base64url');
  return encode({ alg: 'none', typ: 'JWT' }) + '.' + encode({ sub: uid, user_id: uid, email, iss: 'https://securetoken.google.com/demo-cinemaquiz', aud: 'demo-cinemaquiz', iat: now, exp: now + 3600, auth_time: now, firebase: { sign_in_provider: 'password', identities: {} } }) + '.';
}
async function request(method, document, data, credential) {
  const response = await fetch(base + document, {
    method, headers: { 'Content-Type': 'application/json', ...(credential ? { Authorization: 'Bearer ' + credential } : {}) },
    ...(data ? { body: JSON.stringify({ fields: fields(data) }) } : {})
  });
  const body = await response.text();
  return { status: response.status, body };
}
async function allow(method, document, data, credential) {
  const result = await request(method, document, data, credential);
  assert.ok(result.status >= 200 && result.status < 300, method + ' ' + document + ': ' + result.body);
}
async function deny(method, document, data, credential) {
  const result = await request(method, document, data, credential);
  assert.equal(result.status, 403, method + ' ' + document + ': ' + result.body);
}
async function commit(document, data, timestampField, credential) {
  const url = base.slice(0, -1) + ':commit';
  const name = new URL(base + document).pathname.slice('/v1/'.length);
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + credential },
    body: JSON.stringify({ writes: [{
      update: { name, fields: fields(data) },
      updateTransforms: [{ fieldPath: timestampField, setToServerValue: 'REQUEST_TIME' }]
    }] })
  });
  return { status: response.status, body: await response.text() };
}
async function testVotingRules(host) {
  const room = 'rooms/vote-' + Date.now();
  const player = token('voter'), slow = token('slow');
  const vote = { status: 'question', idx: 0, questionKey: '0', options: ['A', 'B'], seconds: 30, deadline: Date.now() + 30000 };
  await allow('PATCH', room, { hostUid: 'root', public: { status: 'lobby', idx: -1 } }, host);
  await deny('PATCH', room, { hostUid: 'root', public: { ...vote, votingStartedAt: new Date(0) } }, host);
  const opened = await commit(room, { hostUid: 'root', public: vote }, 'public.votingStartedAt', host);
  assert.equal(opened.status, 200, opened.body);
  const start = new Date(JSON.parse(opened.body).writeResults[0].transformResults[0].timestampValue);
  const timedVote = { ...vote, votingStartedAt: start };
  await deny('PATCH', room, { hostUid: 'root', public: { ...timedVote, votingClosed: 'timer' } }, host);
  await deny('PATCH', room + '/answers/voter', { byQuestion: { 0: { option: 0, at: start } } }, player);
  const received = await commit(room + '/answers/voter', { byQuestion: { 0: { option: 0 } } }, 'byQuestion.`0`.at', player);
  assert.equal(received.status, 200, received.body);
  const duplicate = await commit(room + '/answers/voter', { byQuestion: { 0: { option: 1 } } }, 'byQuestion.`0`.at', player);
  assert.equal(duplicate.status, 403, duplicate.body);
  await allow('PATCH', room, { hostUid: 'root', public: { ...timedVote, votingClosed: 'manual' } }, host);
  const afterClose = await commit(room + '/answers/slow', { byQuestion: { 0: { option: 0 } } }, 'byQuestion.`0`.at', slow);
  assert.equal(afterClose.status, 403, afterClose.body);
  const next = { ...vote, idx: 1, questionKey: '1', seconds: 1.25 };
  const nextOpened = await commit(room, { hostUid: 'root', public: next }, 'public.votingStartedAt', host);
  assert.equal(nextOpened.status, 200, nextOpened.body);
  await new Promise(resolve => setTimeout(resolve, 1350));
  const late = await commit(room + '/answers/slow', { byQuestion: { 1: { option: 0 } } }, 'byQuestion.`1`.at', slow);
  assert.equal(late.status, 403, late.body);
  const nextStart = new Date(JSON.parse(nextOpened.body).writeResults[0].transformResults[0].timestampValue);
  await allow('PATCH', room, { hostUid: 'root', public: { ...next, votingStartedAt: nextStart, votingClosed: 'timer' } }, host);
}
async function main() {
  const root = token('root', 'admin@kvizarium-b6b9d.firebaseapp.com');
  const own = token('own'), all = token('all'), selected = token('selected'), legacy = token('legacy');
  await allow('PATCH', 'quizEditors/own', { editScope: 'own' }, 'owner');
  await allow('PATCH', 'quizEditors/all', { editScope: 'all' }, 'owner');
  await allow('PATCH', 'quizEditors/selected', { editScope: 'selected', quizIds: ['assigned', 'old-assigned'] }, 'owner');
  await allow('PATCH', 'quizEditors/legacy', { username: 'legacy' }, 'owner');
  const owned = { id: 'owned', title: 'Owned', createdBy: 'own' };
  const assigned = { id: 'assigned', title: 'Assigned', createdBy: 'someone-else' };
  await allow('PATCH', 'adminQuizzes/owned', owned, own);
  await allow('PATCH', 'adminQuizzes/assigned', assigned, 'owner');
  await allow('PATCH', 'adminQuizzes/other', { id: 'other', title: 'Other', createdBy: 'someone-else' }, 'owner');
  await allow('PATCH', 'adminQuizzes/old-assigned', { id: 'old-assigned', title: 'Legacy quiz' }, 'owner');
  await allow('PATCH', 'adminQuizzes/owned', { ...owned, title: 'Updated' }, own);
  await deny('PATCH', 'adminQuizzes/assigned', assigned, own);
  await deny('DELETE', 'adminQuizzes/assigned', null, own);
  await deny('PATCH', 'adminQuizzes/owned', { ...owned, createdBy: 'other' }, own);
  await deny('PATCH', 'adminQuizzes/owned', { id: 'owned', title: 'Removed owner' }, own);
  await deny('PATCH', 'adminQuizzes/forged-owner', { id: 'forged-owner', createdBy: 'other' }, own);
  await allow('PATCH', 'adminQuizzes/assigned', assigned, selected);
  await allow('PATCH', 'adminQuizzes/old-assigned', { id: 'old-assigned', title: 'Updated legacy quiz' }, selected);
  await deny('PATCH', 'adminQuizzes/other', { id: 'other', createdBy: 'someone-else' }, selected);
  await deny('PATCH', 'adminQuizzes/new-selected', { id: 'new-selected', createdBy: 'selected' }, selected);
  await allow('PATCH', 'adminQuizzes/assigned', assigned, all);
  await allow('PATCH', 'adminQuizzes/assigned', assigned, legacy);
  await deny('PATCH', 'adminQuizzes/assigned', { ...assigned, createdBy: 'all' }, all);
  await allow('GET', 'adminQuizzes', null, own);
  await deny('GET', 'adminQuizzes', null, token('guest'));
  await deny('GET', 'adminQuizzes/owned', null, null);
  await deny('PATCH', 'quizEditors/own', { editScope: 'all' }, own);
  await deny('PATCH', 'quizEditors/other', { editScope: 'all' }, own);
  await deny('GET', 'quizEditors', null, own);
  await allow('PATCH', 'quizEditors/selected', { editScope: 'own', quizIds: [] }, root);
  await deny('PATCH', 'adminQuizzes/assigned', assigned, selected);
  await allow('PATCH', 'quizEditors/selected', { editScope: 'selected', quizIds: ['assigned'] }, root);
  await allow('DELETE', 'adminQuizzes/assigned', null, selected);
  await allow('DELETE', 'quizEditors/own', null, root);
  await deny('PATCH', 'adminQuizzes/owned', owned, own);
  await allow('PATCH', 'adminQuizzes/owned', owned, root);
  await testVotingRules(root);
  console.log('PASS real Firestore rules: server timestamps, forged or duplicate answer rejection, manual close and server deadline');
  console.log('PASS real Firestore rules: own/all/selected, legacy accounts/quizzes, immutable ownership, no privilege escalation, permission changes and revocation, read access and deletion');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
