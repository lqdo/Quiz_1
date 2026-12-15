# Кинотеатр «Центральный» — сайт викторин

Брендированная площадка кинотеатра «Центральный» с редактором викторин и синхронной игрой для зрительного зала. Ведущий показывает общий экран на проекторе, зрители входят по QR-коду или шестизначному коду, выбирают никнеймы и отвечают со своих телефонов.

## Возможности

- создание викторин, вопросов, вариантов, правильных ответов и пояснений;
- фото к каждому вопросу;
- одиночная игра с таймером;
- режим ведущего, общий экран, список игроков и таблица лидеров;
- QR-код и шестизначный код для подключения;
- синхронные вопросы и ответы на телефонах;
- анонимная авторизация Firebase;
- хранение каталога авторских викторин в Firestore;
- отдельный вход администратора и дополнительные учётные записи авторов;
- импорт и экспорт JSON доступны только авторам викторин.

## Публикация сайта

Сайт размещается на GitHub Pages: https://lqdo.github.io/Quiz_1/

Файлы сайта находятся в корне репозитория `lqdo/Quiz_1`. Для GitHub Pages выберите Settings → Pages → Deploy from a branch → `main` → `/(root)`.

## Firebase

Онлайн-игра использует Cloud Firestore в бесплатном проекте Firebase `kvizarium-b6b9d` (регион `europe-west1`, Бельгия). Firebase Web App config задан в `index.html`. Ключ конфигурации публичен, поэтому защиту обеспечивают правила Firestore.

Для самостоятельного подключения в другом проекте:

1. Создайте Firebase Web App.
2. В Authentication → Sign-in method включите **Anonymous** и **Email/Password**.
3. В Authentication → Settings → Authorized domains добавьте домен сайта, например `username.github.io`.
4. Создайте базу **Cloud Firestore** в режиме Production.
5. Добавьте SDK `firebase-firestore-compat.js` в страницу и укажите Web App config в `index.html`.
6. В Firestore → Rules опубликуйте правила из файла `firestore.rules` (также приведены ниже).

## Правила Firestore

Авторские викторины и запуск комнат разрешены только администратору и учётным записям авторов, которые он создал. Зрители сохраняют доступ к подключению к комнате, собственному никнейму и отправке одного ответа на текущий вопрос. Они не могут просматривать каталог, создавать комнаты или менять викторины.

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function signedIn() {
      return request.auth != null;
    }
    function isRootAdmin() {
      return signedIn() && request.auth.token.email == 'admin@kvizarium-b6b9d.firebaseapp.com';
    }
    function isQuizEditor() {
      return isRootAdmin() ||
        (signedIn() && exists(/databases/$(database)/documents/quizEditors/$(request.auth.uid)));
    }
    function isHost(roomId) {
      return signedIn() &&
        get(/databases/$(database)/documents/rooms/$(roomId)).data.hostUid == request.auth.uid;
    }

    match /quizEditors/{uid} {
      allow get: if signedIn() && (request.auth.uid == uid || isRootAdmin());
      allow list: if isRootAdmin();
      allow create, update, delete: if isRootAdmin();
    }

    match /adminQuizzes/{quizId} {
      allow get, list: if isQuizEditor();
      allow create, update, delete: if isQuizEditor();
    }

    match /rooms/{roomId} {
      allow get: if signedIn();
      allow list: if false;
      allow create: if isQuizEditor()
        && request.resource.data.keys().hasOnly(['hostUid', 'public'])
        && request.resource.data.hostUid == request.auth.uid
        && request.resource.data.public.status == 'lobby';
      allow update: if isHost(roomId)
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['public'])
        && request.resource.data.public.status in ['lobby', 'question', 'reveal', 'finished'];
      allow delete: if false;

      match /players/{uid} {
        allow get: if signedIn() && (request.auth.uid == uid || isHost(roomId));
        allow list: if isHost(roomId);
        allow create: if signedIn()
          && request.auth.uid == uid
          && request.resource.data.keys().hasOnly(['nickname', 'nicknameKey', 'score'])
          && request.resource.data.nickname is string
          && request.resource.data.nickname.size() >= 2
          && request.resource.data.nickname.size() <= 20
          && request.resource.data.nicknameKey is string
          && request.resource.data.score == 0
          && getAfter(/databases/$(database)/documents/rooms/$(roomId)/nicknames/$(request.resource.data.nicknameKey)).data.uid == request.auth.uid;
        allow update: if isHost(roomId)
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['score'])
          && request.resource.data.score == resource.data.score + 1000;
        allow delete: if false;
      }

      match /nicknames/{nicknameKey} {
        allow get: if signedIn();
        allow list: if false;
        allow create: if signedIn()
          && request.resource.data.uid == request.auth.uid
          && request.resource.data.nickname is string
          && request.resource.data.nickname.size() >= 2
          && request.resource.data.nickname.size() <= 20
          && getAfter(/databases/$(database)/documents/rooms/$(roomId)/players/$(request.auth.uid)).data.nicknameKey == nicknameKey;
        allow update, delete: if false;
      }

      match /answers/{uid} {
        function currentRoom() {
          return get(/databases/$(database)/documents/rooms/$(roomId)).data.public;
        }
        function validCurrentAnswer(data) {
          return data.keys().hasOnly(['byQuestion'])
            && currentRoom().status == 'question'
            && currentRoom().questionKey is string
            && data.byQuestion.keys().hasAny([currentRoom().questionKey])
            && data.byQuestion[currentRoom().questionKey].option is int
            && data.byQuestion[currentRoom().questionKey].option >= 0
            && data.byQuestion[currentRoom().questionKey].option < currentRoom().options.size()
            && data.byQuestion[currentRoom().questionKey].at is int;
        }
        allow get: if signedIn() && (request.auth.uid == uid || isHost(roomId));
        allow list: if isHost(roomId);
        allow create: if signedIn()
          && request.auth.uid == uid
          && validCurrentAnswer(request.resource.data)
          && request.resource.data.byQuestion.keys().hasOnly([currentRoom().questionKey]);
        allow update: if signedIn()
          && request.auth.uid == uid
          && validCurrentAnswer(request.resource.data)
          && !resource.data.byQuestion.keys().hasAny([currentRoom().questionKey])
          && request.resource.data.byQuestion.keys().hasAll(resource.data.byQuestion.keys())
          && request.resource.data.byQuestion.diff(resource.data.byQuestion).affectedKeys().hasOnly([currentRoom().questionKey]);
        allow delete: if false;
      }
    }
  }
}
```

Не используйте режим тестового доступа. В настройках Authentication включите Anonymous. Существующая Realtime Database не удаляется и не используется новой версией приложения.

## Проведение игры

1. Откройте сайт в браузере компьютера, где сохранена викторина.
2. Нажмите **«Запустить зал»** и выведите экран ведущего на проектор.
3. Зрители сканируют QR-код, придумывают никнеймы и подключаются со смартфонов.
4. Нажмите **«Начать викторину»**. Вопрос и варианты появятся на телефонах, ответ принимается только один раз.
5. После таймера ведущий показывает правильный ответ и рейтинг, затем запускает следующий вопрос.

Вкладку ведущего оставьте открытой до конца игры. Каталог авторских викторин хранится в Firestore и доступен только администраторам/авторам. Комнаты Firestore можно удалить после мероприятия через Firebase Console.

## Вход администратора и авторов

Главный логин — `admin`; его Firebase Auth email формируется сайтом как `admin@kvizarium-b6b9d.firebaseapp.com`. Пароль задаётся только в Firebase Authentication и не хранится в коде. Чтобы выдать сотруднику права, войдите как `admin`, нажмите **«Учётные записи авторов»** и создайте отдельный логин с временным паролем. Автор сможет редактировать общий каталог и запускать игры. В этом же списке администратор может отозвать права; пользователь останется обычным игроком. Не выдавайте сотрудникам пароль главного администратора.

Самостоятельный шаблон с собственным оформлением; он не копирует бренд или исходный код MyQuiz.

## CinemaQuiz Video Engine

В редакторе выберите тип «Видеовопрос», загрузите MP4, задайте начало и конец фрагмента в секундах, громкость 0–100% и отображение. Кнопка предпросмотра подготавливает плеер, «Воспроизвести» запускает выбранный фрагмент. MP4 — контейнер, поддержка кодека зависит от браузера. Проверяйте каждый файл на компьютере ведущего заранее.

Режимы воспроизведения:

- **A** — просмотр, затем вопрос с вариантами и таймером голосования.
- **B** — таймер голосования начинается при запуске видео. Пауза видео не останавливает голосование.
- **C** — просмотр, остановка на последнем кадре фрагмента, затем голосование. После раскрытия доступен видеоответ, если он добавлен.
- **D** — просмотр без текста вопроса, затем вопрос и голосование.

Видеоответ можно добавить для любого режима. После раскрытия правильного ответа ведущий нажимает «Показать видеоответ», затем «Воспроизвести». Видеоответ показывается целиком с заданной громкостью. Обычные вопросы продолжают работать без новых настроек. В одиночном режиме видео воспроизводится на авторском экране, в игре зала — только на экране ведущего.

Ведущий может поставить видео на паузу, повторить фрагмент, переключить отображение между всей шириной и двумя колонками, включить полноэкранный режим или перейти к голосованию при ошибке видео. В режиме просмотра игроки видят «Смотрите на большой экран». В режиме B это сообщение сопровождается вариантами ответа. Телефоны не загружают и не воспроизводят видео.

Следующее видео предзагружается только на компьютере ведущего. Перед созданием комнаты проверяется наличие всех видео и видеоответов. Если файл пропал после запуска комнаты, сообщение об ошибке и переход к голосованию позволяют продолжить игру. Повторный запуск после ошибки декодирования выполняется через повторное открытие вопроса/предпросмотра и выбор исправленного MP4.

### Локальные видео

Файлы сохраняются в IndexedDB текущего браузера и привязаны к адресу сайта. Не очищайте данные сайта перед мероприятием. Сохраняйте исходные MP4 отдельно — данные браузера не заменяют резервную копию. Викторина и экспорт JSON содержат ссылки на файлы, режимы и настройки, без самих MP4. На другом компьютере, в другом браузере или на другом адресе сайта выберите файлы заново. Снятые с вопроса файлы автоматически не удаляются из хранилища, поскольку ими могут пользоваться копии викторины.

### Изолированный локальный запуск

Для разработки без обращений к production Firebase выполните в папке проекта:

```powershell
node tools/dev-server.cjs --test --port 8010
```

Откройте `http://127.0.0.1:8010/`. Жёлтая полоса обозначает тестовый режим. В нём используются локальный автор, локальный каталог и тестовая замена Firebase. Для второго участника в том же браузере откройте адрес `http://127.0.0.1:8010/?player=test-player`, затем подключитесь по коду комнаты. Разным участникам задавайте разные значения `player`. Остановить сервер можно через Ctrl+C. Стенд доступен только на этом компьютере.

Этот режим не загружает Firebase SDK, удаляет production-конфигурацию из отдаваемой страницы и блокирует внешние соединения политикой CSP. Опубликованный сайт продолжает использовать существующий Firebase и прежнюю авторизацию.

### Проверки

```powershell
node tests/video-browser.cjs
node tests/video-load.cjs
```

Первый тест запускает собственный изолированный сервер и headless Chrome, создаёт небольшой MP4 и проверяет редактор, режимы A–D, телефонный интерфейс, видеоответ, fullscreen, предзагрузку, ошибки и обычные вопросы. Второй моделирует 166 одновременных участников, повторные/запоздавшие ответы и подсчёт результатов. Зависимости npm не требуются. Тесты не подтверждают пропускную способность настоящего Firebase или готовность сети зала — это проверяется отдельно на тестовом проекте.
