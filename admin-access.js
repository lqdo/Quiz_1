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
  const originalCreateLiveRoom = window.createLiveRoom;
  const originalExportAll = window.exportAll;
  const originalExportQuiz = window.exportQuiz;
  let booted = false;
  let role = 'guest';
  let roleName = '';
  let auth = null;
  let db = null;
  let app = null;
  let permissions = null;
  let accountListener = null;
  let syncBusy = false;
  let roleUnavailable = false;
  const policy = window.CinemaQuizPermissions;
  const actor = () => ({ uid: auth?.currentUser?.uid, admin: isRoot(), editor: isEditor(), permissions });
  const canEdit = quiz => policy.canEdit(actor(), quiz);
  const canCreate = () => policy.canCreate(actor());
  const canSaveEditing = () => {
    const existing = quizzes.find(quiz => quiz.id === editing?.id);
    return existing ? canEdit(existing) : canCreate();
  };

  function usernameEmail(name) {
    return String(name || '').trim().toLowerCase() + '@' + LOGIN_DOMAIN;
  }
  function isEditor() { return role === 'admin' || role === 'editor'; }
  function isRoot() { return role === 'admin'; }
  window.addEventListener('hashchange', () => {
    if (booted && currentUser) window.openRoomFromHash(isEditor(), roleUnavailable);
  });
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
  const profile = document.getElementById('site-profile');
  const profileMenu = profile.querySelector('.profile-menu');
  const profileToggle = profile.querySelector('summary');
  const profileAdmin = document.getElementById('profile-admin');
  const themeControl = document.querySelector('.site-theme-control');
  const profileLogin = document.querySelector('.profile-login');

  function closeProfile(restoreFocus = false) {
    if (!profile.open) return;
    profile.open = false;
    if (restoreFocus) profileToggle.focus();
  }
  document.addEventListener('click', event => {
    if (!profile.contains(event.target)) closeProfile();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && profile.open) {
      event.preventDefault();
      closeProfile(true);
    }
  });
  profileAdmin.onclick = () => { if (leaveEditorAllowed()) { closeProfile(true); window.setView('admin'); } };
  document.getElementById('profile-data').onclick = () => { closeProfile(true); window.openAdminDataTools(); };
  document.getElementById('profile-logout').onclick = () => { if (leaveEditorAllowed()) { closeProfile(true); window.adminLogout(); } };

  function setBodyRole() {
    const signedIn = isEditor();
    document.body.classList.toggle('quiz-guest', !signedIn);
    profile.hidden = !signedIn;
    profileLogin.hidden = signedIn;
    profileAdmin.hidden = !isRoot();
    profile.querySelector('.avatar').textContent = isRoot() ? 'А' : 'Р';
    profileMenu.querySelector('b').textContent = isRoot() ? 'Администратор' : roleName;
    profileMenu.querySelector('small').textContent = isRoot() ? 'Главный администратор' : 'Автор викторин';
    if (signedIn) {
      if (themeControl.parentElement !== profileMenu) profileMenu.insertBefore(themeControl, profileAdmin);
    } else {
      closeProfile();
      if (themeControl.parentElement === profileMenu) profileLogin.before(themeControl);
    }
  }
  function permissionFields(data = {}) {
    const access = policy.scope(data);
    return '<label>Какие викторины может изменять автор<select name="editScope" onchange="this.closest(\'form\').querySelector(\'.quiz-permission-list\').hidden=this.value!==\'selected\'">' +
      [['own', 'Только созданные им'], ['all', 'Все викторины'], ['selected', 'Только выбранные администратором']].map(([value, label]) => '<option value="' + value + '" ' + (access === value ? 'selected' : '') + '>' + label + '</option>').join('') + '</select></label>' +
      '<div class="quiz-permission-list" ' + (access === 'selected' ? '' : 'hidden') + '><p class="tip">В этом режиме создание новых викторин недоступно.</p>' +
      (quizzes.map(quiz => '<label class="quiz-permission-choice"><input type="checkbox" name="quizIds" value="' + safeText(quiz.id) + '" ' + (Array.isArray(data.quizIds) && data.quizIds.includes(quiz.id) ? 'checked' : '') + '> ' + safeText(quiz.title) + '</label>').join('') || '<p class="tip">Викторин пока нет.</p>') + '</div>';
  }
  function formPermissions(form) {
    const editScope = form.elements.editScope.value;
    if (!['own', 'all', 'selected'].includes(editScope)) throw new Error('Выберите уровень доступа.');
    const quizIds = editScope === 'selected' ? [...form.querySelectorAll('[name="quizIds"]:checked')].map(input => input.value) : [];
    return { editScope, quizIds };
  }
  function adminHtml() {
    return '<button class="back-link" onclick="setView(\'home\')">← Мои викторины</button><div class="eyebrow">УПРАВЛЕНИЕ ДОСТУПОМ</div><h1 class="page-title">Администратор</h1>' +
      '<p class="subhead">Создавайте учётные записи авторов и выбирайте доступные им викторины.</p><div class="admin-page"><section class="panel"><h2 class="panel-title">Новый автор</h2>' +
      '<form class="auth-form" onsubmit="createQuizEditor(event)"><label>Новый логин<input name="username" required minlength="2" maxlength="24" pattern="[A-Za-z0-9._-]+" autocomplete="off"></label>' +
      '<label>Временный пароль<input name="password" type="password" required minlength="6" autocomplete="new-password"></label>' + permissionFields({ editScope: 'own' }) + '<div class="modal-actions"><button class="button primary" type="submit">Создать доступ</button></div></form></section>' +
      '<section class="panel"><h2 class="panel-title">Учётные записи авторов</h2><div id="editor-account-list" class="editor-account-list"><p>Загружаю список…</p></div></section></div>';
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
          '<form class="auth-form author-permissions-form" onsubmit="saveEditorPermissions(event)" data-uid="' + safeText(doc.id) + '">' + permissionFields(data) +
          '<div class="editor-tools"><button class="button secondary" type="submit">Сохранить права</button><button class="button danger small" type="button" data-revoke-editor="' + safeText(doc.id) + '">Отозвать права</button></div></form></div>';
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
      if (snap.empty && isRoot() && Array.isArray(quizzes) && quizzes.length) {
        const batch = db.batch();
        quizzes.forEach(quiz => {
          if (!quiz || !quiz.title) return;
          const id = String(quiz.id || crypto.randomUUID()).replaceAll('/', '_');
          quiz.id = id;
          quiz.createdBy = auth.currentUser.uid;
          batch.set(col.doc(id), quiz);
        });
        await batch.commit();
      } else {
        quizzes = snap.docs.map(doc => ({ ...doc.data(), id: doc.id }));
        cacheCloudQuiz();
      }
      window.render();
    } catch (error) {
      showError(error, 'Не удалось загрузить каталог викторин.');
    } finally { syncBusy = false; }
  }
  window.setView = function(v) {
    if (v === 'settings') v = 'home';
    if (v === 'admin') {
      if (!isRoot()) { window.toast('Страница доступна только администратору.'); return; }
      clearInterval(clockId); clearInterval(liveClock);
      view = 'admin'; window.render(); return;
    }
    const privileged = ['editor', 'settings', 'library', 'play', 'host'];
    if (privileged.includes(v) && !isEditor()) {
      window.toast('Для этого действия нужен доступ автора викторин.');
      v = 'home';
    }
    originalSetView(v);
    if (!isEditor() && v !== 'join' && v !== 'player') document.getElementById('app').innerHTML = publicHtml();
  };
  window.render = function() {
    if (!booted) return;
    if (view === 'admin' && isRoot()) {
      originalRender();
      document.getElementById('app').innerHTML = adminHtml();
      loadEditorAccounts(); return;
    }
    if (!isEditor()) {
      if (['join', 'player'].includes(view)) originalRender();
      else {
        view = 'home';
        originalRender();
        document.getElementById('app').innerHTML = publicHtml();
      }
    } else {
      originalRender();
      updateQuizControls();
    }
  };
  function updateQuizControls() {
    document.querySelectorAll('[data-action="new"]').forEach(button => { button.hidden = !canCreate(); });
    document.querySelectorAll('[data-action="edit"], [data-action="delete-quiz"]').forEach(button => {
      button.hidden = !canEdit(quizzes.find(quiz => quiz.id === button.dataset.id));
    });
  }
  window.startEdit = function(id) {
    if (id ? !canEdit(quizzes.find(quiz => quiz.id === id)) : !canCreate()) { window.toast('Нет права изменять эту викторину.'); return; }
    return originalStartEdit(id);
  };
  function cacheCloudQuiz(quiz) {
    try { originalSave(quiz); }
    catch (error) { if (error.name !== 'QuotaExceededError') throw error; }
  }
  window.save = async function(quiz) {
    if (!quiz) { cacheCloudQuiz(); return; }
    if (!isEditor() || !db) throw new Error('Нет доступа к сохранению викторин.');
    const id = String(quiz.id).replaceAll('/', '_'), ref = db.collection('adminQuizzes').doc(id);
    const stored = await db.runTransaction(async transaction => {
      const snapshot = await transaction.get(ref);
      const existing = snapshot.exists ? { ...snapshot.data(), id } : null;
      const next = policy.prepare({ ...quiz, id }, existing, actor());
      transaction.set(ref, next); return next;
    });
    cacheCloudQuiz(stored);
  };
  window.saveQuiz = function() {
    if (!isEditor() || !canSaveEditing()) { window.toast('Нет права изменять эту викторину.'); return; }
    return originalSaveQuiz();
  };
  window.deleteQuiz = async function(id) {
    if (!db || !canEdit(quizzes.find(quiz => quiz.id === id))) { window.toast('Нет права удалять эту викторину.'); return; }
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
  window.importFile = async function(file) {
    if (!isEditor()) { window.toast('Импорт доступен только автору викторин.'); return; }
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()), items = Array.isArray(parsed) ? parsed : [parsed];
      if (!items.length || items.some(quiz => !quiz || typeof quiz.title !== 'string' || !Array.isArray(quiz.questions))) throw new Error('Не удалось прочитать файл викторины.');
      const prepared = items.map(quiz => ({ ...quiz, id: String(quiz.id || crypto.randomUUID()).replaceAll('/', '_') }));
      if (new Set(prepared.map(quiz => quiz.id)).size !== prepared.length) throw new Error('В файле повторяются идентификаторы викторин.');
      // Read first and commit together, so a denied item cannot partially import the file.
      const saved = await db.runTransaction(async transaction => {
        const snapshots = await Promise.all(prepared.map(quiz => transaction.get(db.collection('adminQuizzes').doc(quiz.id))));
        const results = prepared.map((quiz, i) => {
          quiz.questions.forEach(window.CinemaQuizVideo.validate);
          return policy.prepare(quiz, snapshots[i].exists ? { ...snapshots[i].data(), id: quiz.id } : null, actor());
        });
        results.forEach(quiz => transaction.set(db.collection('adminQuizzes').doc(quiz.id), quiz));
        return results;
      });
      saved.forEach(cacheCloudQuiz); window.closeModal(); window.setView('home'); window.toast('Импортировано викторин: ' + saved.length);
    } catch (error) { showError(error, error.message || 'Не удалось импортировать викторины.'); }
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
  window.showAdminLogin = function() { view = 'login'; updateSiteNavigation(); document.getElementById('app').innerHTML = loginHtml(); };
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
    let access;
    try { access = formPermissions(form); } catch (error) { window.toast(error.message); return; }
    const submit = form.querySelector('[type="submit"]');
    if (submit.disabled) return;
    submit.disabled = true;
    let secondary;
    let createdUser;
    try {
      secondary = firebase.initializeApp(app.options, 'quiz-editor-' + Date.now());
      const credential = await secondary.auth().createUserWithEmailAndPassword(usernameEmail(username), password);
      createdUser = credential.user;
      await db.collection('quizEditors').doc(credential.user.uid).set({
        username, email: usernameEmail(username), createdAt: Date.now(), createdBy: auth.currentUser.uid, ...access
      });
      form.reset();
      form.querySelector('.quiz-permission-list').hidden = true;
      window.toast('Доступ автора создан.');
      loadEditorAccounts();
    } catch (error) {
      if (createdUser) await createdUser.delete().catch(cleanupError => console.error('Не удалось удалить незавершённую учётную запись:', cleanupError));
      showError(error, 'Не удалось создать доступ автора.');
    }
    finally { submit.disabled = false; if (secondary) await secondary.delete().catch(() => {}); }
  };
  window.saveEditorPermissions = async function(event) {
    event.preventDefault();
    if (!isRoot()) return;
    const form = event.currentTarget, button = form.querySelector('[type="submit"]');
    if (button.disabled) return;
    try {
      const access = formPermissions(form); button.disabled = true;
      await db.collection('quizEditors').doc(form.dataset.uid).update(access);
      window.toast('Права автора сохранены.');
    } catch (error) { showError(error, 'Не удалось сохранить права.'); }
    finally { button.disabled = false; }
  };
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-revoke-editor]');
    if (button) window.revokeQuizEditor(button.dataset.revokeEditor);
  });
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
      accountListener?.(); accountListener = null; permissions = null;
      if (liveRoom && liveRoom.uid !== user?.uid) detachRoom();
      window.currentUser = user;
      if (!user) {
        try { await auth.signInAnonymously(); }
        catch (error) { document.getElementById('app').innerHTML = '<div class="public-gate"><h1>Не удалось подключиться</h1><p>Проверьте настройки Firebase Authentication и разрешённые домены.</p></div>'; console.error(error); }
        return;
      }
      role = 'guest'; roleName = '';
      roleUnavailable = false;
      if (!user.isAnonymous && user.email === ROOT_EMAIL) role = 'admin';
      else if (!user.isAnonymous) {
        try {
          const editor = await db.collection('quizEditors').doc(user.uid).get();
          if (auth.currentUser?.uid !== user.uid) return;
          if (editor.exists) { role = 'editor'; permissions = editor.data(); roleName = permissions.username || user.email.split('@')[0]; }
          else roleUnavailable = editor.metadata?.fromCache === true;
        } catch (error) {
          if (auth.currentUser?.uid !== user.uid) return;
          roleUnavailable = true;
          console.error('Роль автора недоступна:', error);
        }
      }
      booted = true;
      setBodyRole();
      const params = new URLSearchParams(location.hash.slice(1));
      if (params.get('room') || params.get('host')) {
        window.openRoomFromHash(isEditor(), roleUnavailable);
        if (isEditor()) syncCatalog().catch(console.error);
      } else {
        view = 'home';
        if (isEditor()) await syncCatalog();
      }
      window.openSharedQuiz();
      window.render();
      if (role === 'editor') {
        accountListener = db.collection('quizEditors').doc(user.uid).onSnapshot(snapshot => {
          if (auth.currentUser?.uid !== user.uid) return;
          const next = snapshot.exists ? snapshot.data() : null;
          if (JSON.stringify(next) === JSON.stringify(permissions)) return;
          permissions = next; role = next ? 'editor' : 'guest';
          roleName = next?.username || ''; setBodyRole();
          if (!next || (view === 'editor' && !canSaveEditing())) window.setView('home');
          else window.render();
        }, error => {
          permissions = null; role = 'guest'; setBodyRole(); window.setView('home');
          showError(error, 'Не удалось проверить права автора.');
        });
      }
    });
  }
  try { initFirebase(); }
  catch (error) {
    booted = true;
    document.getElementById('app').innerHTML = '<div class="public-gate"><h1>Сайт временно недоступен</h1><p>Не удалось подключиться к сервису игры. Обратитесь к администратору.</p></div>';
    console.error(error);
  }
})();
