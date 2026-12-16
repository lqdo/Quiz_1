/* Browser-only test double. Loaded exclusively by dev-server --test.
   This is not a Firestore rules emulator. Never load it on the published site. */
(() => {
  const prefix = 'cinemaquiz-test-document/';
  const listeners = new Set(), channel = new BroadcastChannel('cinemaquiz-isolated-test');
  const metrics = { reads: 0, writes: 0 };
  let offline = false, holdAnswer = null, heldAnswer = null;
  const unavailable = () => Object.assign(new Error('Test connection lost'), { code: 'unavailable' });
  const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  const serverTimestamp = Object.freeze({ serverTimestamp: true });
  const isMap = value => value != null && typeof value === 'object' && !Array.isArray(value);
  function resolveWrite(data, existing, now) {
    const result = { ...existing };
    for (const [key, value] of Object.entries(data)) {
      if (value === serverTimestamp) result[key] = { seconds: Math.floor(now / 1000), nanoseconds: (now % 1000) * 1000000 };
      else if (isMap(value)) result[key] = resolveWrite(value, isMap(existing?.[key]) ? existing[key] : null, now);
      else result[key] = clone(value);
    }
    return result;
  }
  const read = key => JSON.parse(localStorage.getItem(prefix + key) || 'null');
  const snapshot = key => ({ id: key.split('/').pop(), exists: read(key) !== null, data: () => clone(read(key)),
    metadata: { fromCache: offline, hasPendingWrites: heldAnswer?.key === key } });
  function collectionSnapshot(key) {
    const docs = [];
    for (let i = 0; i < localStorage.length; i++) {
      const name = localStorage.key(i);
      if (name.startsWith(prefix + key + '/') && name.slice((prefix + key + '/').length).indexOf('/') === -1) docs.push(snapshot(name.slice(prefix.length)));
    }
    return { docs, empty: !docs.length, forEach: fn => docs.forEach(fn), metadata: { fromCache: offline, hasPendingWrites: false } };
  }
  function notifyListener(listener) {
    queueMicrotask(() => { if (listeners.has(listener)) listener.fn(listener.collection ? collectionSnapshot(listener.key) : snapshot(listener.key)); });
  }
  function listen(key, collection, options, fn) {
    const listener = { key, collection, fn: typeof options === 'function' ? options : fn };
    listeners.add(listener); notifyListener(listener);
    return () => listeners.delete(listener);
  }
  function notify(key) {
    for (const listener of listeners) {
      if (listener.key === key || (listener.collection && key.slice(0, key.lastIndexOf('/')) === listener.key)) notifyListener(listener);
    }
  }
  channel.onmessage = event => notify(event.data);
  function write(key, data, merge) {
    localStorage.setItem(prefix + key, JSON.stringify(merge ? { ...read(key), ...clone(data) } : data));
    metrics.writes++; notify(key); channel.postMessage(key);
  }
  function documentRef(key) {
    return {
      key, id: key.split('/').pop(), collection: name => collectionRef(key + '/' + name),
      async get(options) { if (offline && options?.source === 'server') throw unavailable(); metrics.reads++; return snapshot(key); },
      async set(value, options) {
        const commit = () => write(key, resolveWrite(value, options?.merge ? read(key) : null, Date.now()));
        if (key.includes('/answers/') && holdAnswer !== null) {
          const saved = holdAnswer; holdAnswer = null;
          return new Promise((resolve, reject) => {
            heldAnswer = { key, finish: saved ? resolve : () => reject(unavailable()) };
            if (saved) commit();
          });
        }
        if (offline) throw unavailable();
        commit();
      },
      async update(value) { if (!read(key)) throw new Error('Test document not found'); write(key, value, true); },
      async delete() { localStorage.removeItem(prefix + key); metrics.writes++; notify(key); channel.postMessage(key); },
      onSnapshot(options, fn) { return listen(key, false, options, fn); }
    };
  }
  function collectionRef(key) {
    return {
      doc: id => documentRef(key + '/' + id),
      async get(options) { if (offline && options?.source === 'server') throw unavailable(); metrics.reads++; return collectionSnapshot(key); },
      onSnapshot(options, fn) { return listen(key, true, options, fn); }
    };
  }
  let transactions = Promise.resolve();
  const db = {
    collection: collectionRef,
    batch() {
      const writes = [];
      return { set(ref, value) { writes.push(() => ref.set(value)); }, update(ref, value) { writes.push(() => ref.update(value)); }, async commit() { for (const write of writes) await write(); } };
    },
    runTransaction(fn) {
      const run = transactions.then(async () => {
        if (offline) throw unavailable();
        const writes = [];
        const result = await fn({ get: ref => ref.get(), set(ref, value, options) { writes.push(() => ref.set(value, options)); } });
        for (const write of writes) await write();
        return result;
      });
      transactions = run.catch(() => {}); return run;
    }
  };
  const uid = new URLSearchParams(location.search).get('player');
  let user = uid ? { uid, isAnonymous: true } : { uid: 'local-author', email: 'local@cinemaquiz.test', isAnonymous: false };
  if (!read('quizEditors/local-author')) write('quizEditors/local-author', { username: 'Локальный автор' });
  const authListeners = new Set();
  const auth = { currentUser: user, async setPersistence() {}, onAuthStateChanged(fn) { authListeners.add(fn); queueMicrotask(() => fn(user)); return () => authListeners.delete(fn); }, async signInAnonymously() { return { user }; } };
  const app = { options: window.KVIZ_FIREBASE_CONFIG, auth: () => auth, firestore: () => db };
  const firebase = { apps: [app], app: () => app, initializeApp: (options, name) => name ? {
    auth: () => ({ async createUserWithEmailAndPassword(email) { return { user: { uid: crypto.randomUUID(), email, async delete() {} } }; } }), async delete() {}
  } : app, auth: () => auth, firestore: () => db };
  firebase.auth.Auth = { Persistence: { LOCAL: 'LOCAL' } };
  firebase.firestore.FieldValue = { serverTimestamp: () => serverTimestamp };
  window.firebase = firebase;
  window.CinemaQuizLocalTest = { db, metrics, read, write,
    holdNextAnswer(saved) { holdAnswer = saved; },
    setOffline(value, dispatch = true) {
      offline = value;
      if (!offline && heldAnswer) { const answer = heldAnswer; heldAnswer = null; answer.finish(); }
      if (dispatch) window.dispatchEvent(new Event(offline ? 'offline' : 'online'));
      listeners.forEach(notifyListener);
    },
    signIn(next) { user = next; auth.currentUser = next; authListeners.forEach(fn => queueMicrotask(() => fn(next))); },
    resetMetrics() { metrics.reads = metrics.writes = 0; } };
})();
