(() => {
  const PROJECT_ID = 'kvizarium-b6b9d';
  const ROOT_EMAIL = 'admin@' + PROJECT_ID + '.firebaseapp.com';
  const LOGIN_DOMAIN = PROJECT_ID + '.firebaseapp.com';
  const originalRender = window.render;
  const originalSetView = window.setView;
  const originalStartEdit = window.startEdit;
  const originalSaveQuiz = window.saveQuiz;
  const originalSave = window.save;
  const originalDeleteQuiz = window.deleteQuiz;
  const originalImportFile = window.importFile;
  const originalCreateLiveRoom = window.createLiveRoom;
  const originalExportAll = window.exportAll;
  const originalExportQuiz = window.exportQuiz;
  let booted = false;
  let role = 'guest';
  let roleName = '';
  let auth = null;
  let db = null;
  let app = null;
  let catalogBusy = false;
  let syncBusy = false;

  function usernameEmail(name) {
    return String(name || '').trim().toLowerCase() + '@' + LOGIN_DOMAIN;
  }
  function isEditor() { return role === 'admin' || role === 'editor'; }
  function isRoot() { return role === 'admin'; }
  function safeText(value) { return window.esc(String(value || '')); }
  function showError(error, fallback) {
    console.error(error);
    const code = error && error.code;
    const message = ({
      'auth/invalid-email': 'Проверьте логин.',
      'auth/user-not-found': 'Пользователь не найден.',
      'auth/wrong-password': 'Неверный логин или пароль.',
      'auth/invalid-credential': 'Неверный логин или пароль.',
      'auth/email-already-in-use': 'Такой логин уже занят.',
      'auth/weak-password': 'Пароль должен содержать не менее 6 символов.',
      'auth/too-many-requests': 'Слишком много попыток. Попробуйте позже.',
      'permission-denied': 'Firebase пока не разрешил это действие. Проверьте опубликованные правила Firestore.',
      'failed-precondition': 'Проверьте настройки базы Firestore.'
    })[code] || fallback;
    if (typeof window.toast === 'function') window.toast(message);
    else alert(message);
  }
  function publicHtml() {
    return '<div class="public-gate"><div class="eyebrow">КИНОТЕАТР «ЦЕНТРАЛЬНЫЙ»</div>' +
      '<h1 class="page-title">Играем всем залом 🎬</h1>' +
      '<p class="subhead">Отсканируйте QR-код на большом экране или откройте ссылку от ведущего. Для подключения к игре понадобится её код.</p>' +
      '<div class="public-actions"><button class="button primary" onclick="setView(\'join\')">Подключиться к игре</button>' +
      '<button class="button ghost" onclick="showAdminLogin()">Вход для автора викторин</button></div>' +
      '<p class="tip">Создавать и редактировать викторины могут только учётные записи, выданные администратором.</p></div>';
  }
  function loginHtml(errorText) {
    return '<div class="public-gate"><div class="eyebrow">УПРАВЛЕНИЕ ВИКТОРИНАМИ</div><h1 class="page-title">Вход для автора</h1>' +
      (errorText ? '<p class="auth-error">' + safeText(errorText) + '</p>' : '') +
      '<form class="auth-form" onsubmit="adminLogin(event)"><label>Логин<input name="username" autocomplete="username" required minlength="2" maxlength="24" pattern="[A-Za-z0-9._-]+" placeholder="admin"></label>' +
      '<label>Пароль<input name="password" type="password" autocomplete="current-password" required></label>' +
      '<div class="public-actions"><button class="button primary" type="submit">Войти</button><button class="button ghost" type="button" onclick="setView(\'home\')">Назад</button></div></form>' +
      '<p class="tip">Учетные записи авторов создаёт администратор. Игрокам такой вход не нужен.</p></div>';
  }
  function setBodyRole() {
    document.body.classList.toggle('quiz-guest', !isEditor());
    document.body.classList.toggle('quiz-root-admin', isRoot());
    const profile = document.querySelector('.profile');
    if (profile) {
      profile.innerHTML = isEditor()
        ? '<div class="avatar">' + (isRoot() ? 'А' : 'Р') + '</div><div><b>' + (isRoot() ? 'Администратор' : safeText(roleName)) + '</b><small>Доступ к викторинам</small></div><button class="text-button profile-exit" onclick="adminLogout()">Выйти</button>'
        : '<div class="avatar">Ц</div><div><b>Гость кинотеатра</b><small>Подключение к игре</small></div><button class="text-button" onclick="showAdminLogin()">Вход</button>';
    }
    const nav = document.querySelector('.nav');
    if (nav) {
      nav.querySelectorAll('.admin-data-nav').forEach(el => el.remove());
      if (isEditor()) {
        const tool = document.createElement('button');
        tool.className = 'nav-item admin-data-nav';
        tool.innerHTML = '<span class="nav-icon">⇩</span>Импорт / экспорт';
        tool.onclick = () => window.openAdminDataTools();
        nav.appendChild(tool);
      }
    }
  }
  function accountTools() {
    window.openModal('<h2>Учётные записи авторов</h2><p>Создавайте отдельный логин для каждого сотрудника, которому можно доверить создание и изменение викторин.</p>' +
      '<form class="auth-form" onsubmit="createQuizEditor(event)"><label>Новый логин<input name="username" required minlength="2" maxlength="24" pattern="[A-Za-z0-9._-]+" autocomplete="off"></label>' +
      '<label>Временный пароль<input name="password" type="password" required minlength="6" autocomplete="new-password"></label><div class="modal-actions"><button class="button primary" type="submit">Создать доступ</button></div></form>' +
      '<div id="editor-account-list" class="editor-account-list"><p>Загружаю список…</p></div><div class="modal-actions"><button class="button ghost" data-action="close-modal">Закрыть</button></div>');
    loadEditorAccounts();
  }
  async function loadEditorAccounts() {
    const target = document.getElementById('editor-account-list');
    if (!target || !isRoot()) return;
    try {
      const snap = await db.collection('quizEditors').get();
      if (!target.isConnected) return;
      if (snap.empty) { target.innerHTML = '<p>Дополнительных авторов пока нет.</p>'; return; }
      target.innerHTML = '<h3>Дополнительные авторы</h3>' + snap.docs.map(doc => {
        const data = doc.data();
        return '<div class="editor-account"><span><b>' + safeText(data.username || 'Автор') + '</b><small>' + safeText(data.email || '') + '</small></span>' +
          '<button class="button danger small" onclick="revokeQuizEditor(\'' + safeText(doc.id) + '\')">Отозвать права</button></div>';
      }).join('');
    } catch (error) {
      target.innerHTML = '<p class="auth-error">Не удалось загрузить список. Проверьте правила Firestore.</p>';
      console.error(error);
    }
  }
  async function syncCatalog() {
    if (!isEditor() || !db || syncBusy) return;
    syncBusy = true;
    try {
      const col = db.collection('adminQuizzes');
      const snap = await col.get();
      if (snap.empty && Array.isArray(quizzes) && quizzes.length) {
        const batch = db.batch();
        quizzes.forEach(quiz => {
          if (!quiz || !quiz.title) return;
          const id = String(quiz.id || crypto.randomUUID()).replaceAll('/', '_');
          quiz.id = id;
          batch.set(col.doc(id), quiz);
        });
        await batch.commit();
      } else {
        quizzes = snap.docs.map(doc => Object.assign({ id: doc.id }, doc.data()));
        cacheCloudQuiz();
      }
      window.render();
    } catch (error) {
      showError(error, 'Не удалось загрузить каталог викторин.');
    } finally { syncBusy = false; }
  }
  async function persistCatalog() {
    if (!isEditor() || !db) return;
    try {
      const batch = db.batch();
      quizzes.forEach(quiz => {
        if (!quiz || !quiz.id) return;
        batch.set(db.collection('adminQuizzes').doc(String(quiz.id).replaceAll('/', '_')), quiz);
      });
      await batch.commit();
    } catch (error) {
      showError(error, 'Не удалось сохранить викторины в облако.');
    }
  }

  window.setView = function(v) {
    const privileged = ['editor', 'settings', 'library', 'play', 'host'];
    if (privileged.includes(v) && !isEditor()) {
      window.toast('Для этого действия нужен доступ автора викторин.');
      v = 'home';
    }
    originalSetView(v);
    if (!isEditor() && v !== 'join' && v !== 'player') document.getElementById('app').innerHTML = publicHtml();
    if (v === 'home' && isRoot()) addAccountButton();
  };
  window.render = function() {
    if (!booted) return;
    if (!isEditor()) {
      if (['join', 'player'].includes(view)) originalRender();
      else {
        view = 'home';
        originalRender();
        document.getElementById('app').innerHTML = publicHtml();
      }
    } else {
      originalRender();
      if (view === 'home' && isRoot()) addAccountButton();
    }
  };
  function addAccountButton() {
    const appRoot = document.getElementById('app');
    if (!appRoot || appRoot.querySelector('.manage-editors')) return;
    const row = appRoot.querySelector('.welcome-row');
    if (!row) return;
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'button ghost manage-editors';
    button.textContent = 'Учётные записи авторов';
    button.onclick = accountTools;
    row.appendChild(button);
  }
  window.startEdit = function(id) {
    if (!isEditor()) { window.toast('Только автор викторин может их создавать и изменять.'); return; }
    return originalStartEdit(id);
  };
  function cacheCloudQuiz(quiz) {
    try { originalSave(quiz); }
    catch (error) { if (error.name !== 'QuotaExceededError') throw error; }
  }
  window.save = function(quiz) {
    if (quiz && isEditor()) {
      const id = String(quiz.id).replaceAll('/', '_');
      return db.collection('adminQuizzes').doc(id).set(quiz).then(() => cacheCloudQuiz(quiz));
    }
    originalSave(quiz);
    if (isEditor()) return persistCatalog();
  };
  window.saveQuiz = function() {
    if (!isEditor()) { window.toast('Только автор викторин может сохранять изменения.'); return; }
    return originalSaveQuiz();
  };
  window.deleteQuiz = async function(id) {
    if (!isEditor() || !db) { window.toast('Удаление доступно только автору викторин.'); return; }
    const quizId = String(id).replaceAll('/', '_');
    try {
      await db.collection('adminQuizzes').doc(quizId).delete();
      originalDeleteQuiz(id);
    } catch (error) {
      showError(error, 'Не удалось удалить викторину.');
      const button = document.querySelector('[data-action="confirm-delete-quiz"]');
      if (button) button.disabled = false;
    }
  };
  window.importFile = function(file) {
    if (!isEditor()) { window.toast('Импорт доступен только автору викторин.'); return; }
    return originalImportFile(file);
  };
  window.createLiveRoom = function(id) {
    if (!isEditor()) { window.toast('Запустить викторину может администратор или созданный им автор.'); return; }
    return originalCreateLiveRoom(id);
  };
  window.exportAll = function() {
    if (!isEditor()) { window.toast('Экспорт доступен только автору викторин.'); return; }
    return originalExportAll();
  };
  window.exportQuiz = function(id) {
    if (!isEditor()) { window.toast('Экспорт доступен только автору викторин.'); return; }
    return originalExportQuiz(id);
  };
  window.adminLogin = async function(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const username = form.username.value.trim();
    const password = form.password.value;
    if (!/^[a-z0-9._-]{2,24}$/i.test(username)) { window.toast('Логин: от 2 до 24 символов — латиница, цифры, точка, дефис или подчёркивание.'); return; }
    try {
      await auth.signInWithEmailAndPassword(usernameEmail(username), password);
      form.reset();
    } catch (error) { showError(error, 'Не удалось войти.'); }
  };
  window.showAdminLogin = function() { view = 'login'; document.getElementById('app').innerHTML = loginHtml(); };
  window.adminLogout = async function() {
    try { await auth.signOut(); }
    catch (error) { showError(error, 'Не удалось выйти.'); }
  };
  window.createQuizEditor = async function(event) {
    event.preventDefault();
    if (!isRoot()) { window.toast('Создавать учётные записи может только администратор.'); return; }
    const form = event.currentTarget;
    const username = form.username.value.trim().toLowerCase();
    const password = form.password.value;
    if (!/^[a-z0-9._-]{2,24}$/.test(username)) { window.toast('Используйте 2–24 символа: латиницу, цифры, точку, дефис или подчёркивание.'); return; }
    let secondary;
    try {
      secondary = firebase.initializeApp(app.options, 'quiz-editor-' + Date.now());
      const credential = await secondary.auth().createUserWithEmailAndPassword(usernameEmail(username), password);
      await db.collection('quizEditors').doc(credential.user.uid).set({
        username, email: usernameEmail(username), createdAt: Date.now(), createdBy: auth.currentUser.uid
      });
      form.reset();
      window.toast('Доступ автора создан.');
      loadEditorAccounts();
    } catch (error) { showError(error, 'Не удалось создать доступ автора.'); }
    finally { if (secondary) await secondary.delete().catch(() => {}); }
  };
  window.revokeQuizEditor = async function(uid) {
    if (!isRoot() || !confirm('Отозвать у этого пользователя право создавать и изменять викторины?')) return;
    try {
      await db.collection('quizEditors').doc(uid).delete();
      window.toast('Права отозваны. Вход в игру для этого пользователя по-прежнему доступен.');
      loadEditorAccounts();
    } catch (error) { showError(error, 'Не удалось отозвать права.'); }
  };
  window.openAdminDataTools = function() {
    if (!isEditor()) { window.toast('Импорт и экспорт доступны только авторам викторин.'); return; }
    window.openModal('<h2>Перенос викторин</h2><p>Скачайте резервную копию каталога или загрузите JSON-файл.</p><input id="import-file" type="file" accept=".json,application/json" hidden><div class="modal-actions"><button class="button ghost" data-action="close-modal">Закрыть</button><button class="button secondary" onclick="document.getElementById(\'import-file\').click()">Выбрать JSON</button><button class="button primary" onclick="exportAll()">Скачать копию</button></div>');
    const input = document.getElementById('import-file');
    if (input) input.addEventListener('change', () => window.importFile(input.files[0]));
  };

  function initFirebase() {
    const cfg = window.KVIZ_FIREBASE_CONFIG;
    if (!cfg || !cfg.projectId || !window.firebase) throw new Error('Не удалось подключиться к Firebase.');
    app = firebase.apps.length ? firebase.app() : firebase.initializeApp(cfg);
    auth = app.auth();
    db = app.firestore();
    window.firebaseApp = app; window.firebaseAuth = auth; window.firebaseStore = db;
    window.firebaseDb = { ref: window.firestoreRoomRef, collection: db.collection.bind(db), batch: db.batch.bind(db), runTransaction: db.runTransaction.bind(db) };
    auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(console.error);
    auth.onAuthStateChanged(async user => {
      window.currentUser = user;
      if (!user) {
        try { await auth.signInAnonymously(); }
        catch (error) { document.getElementById('app').innerHTML = '<div class="public-gate"><h1>Не удалось подключиться</h1><p>Проверьте настройки Firebase Authentication и разрешённые домены.</p></div>'; console.error(error); }
        return;
      }
      role = 'guest'; roleName = '';
      if (!user.isAnonymous && user.email === ROOT_EMAIL) role = 'admin';
      else if (!user.isAnonymous) {
        try {
          const editor = await db.collection('quizEditors').doc(user.uid).get();
          if (editor.exists) { role = 'editor'; roleName = editor.data().username || user.email.split('@')[0]; }
        } catch (error) { console.error('Роль автора недоступна:', error); }
      }
      booted = true;
      setBodyRole();
      if (isEditor()) await syncCatalog();
      const params = new URLSearchParams(location.hash.slice(1));
      if (params.get('room')) view = 'join';
      else if (params.get('host') && isEditor()) window.openRoomFromHash();
      else view = 'home';
      window.openSharedQuiz();
      window.render();
    });
  }
  try { initFirebase(); }
  catch (error) {
    booted = true;
    document.getElementById('app').innerHTML = '<div class="public-gate"><h1>Сайт временно недоступен</h1><p>Не удалось подключиться к сервису игры. Обратитесь к администратору.</p></div>';
    console.error(error);
  }
})();