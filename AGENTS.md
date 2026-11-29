# AGENTS.md — Request Lite

Локальный аналог Postman: Electron + Vue 3 + Vite (electron-vite) + Pinia. Чистый JavaScript (без TypeScript). Тёмная тема в стиле Postman. Проект создаётся с нуля, хранение — JSON-файлы.

## Язык работы
Весь код, комментарии, UI-тексты и ответы — на русском (идентификаторы/имена файлов — на английском по конвенции JS).

## Workflow: OpenSpec (spec-driven)
Проект ведётся через OpenSpec (`openspec/config.yaml`, schema `spec-driven`). Скиллы лежат в `.agents/skills/` (openspec-propose, openspec-apply-change, openspec-update-change, openspec-archive-change, openspec-sync-specs, openspec-explore).

- Планирование и реализация — **раздельные этапы**: сначала propose (артефакты, код не трогаем), затем явный запрос на apply.
- Артефакты изменения: `openspec/changes/<name>/` — `proposal.md` (что и зачем), `specs/<capability>/spec.md` (дельта требований), `design.md` (как), `tasks.md` (шаги).
- Основные спеки — в `openspec/specs/<capability>/spec.md`; после завершения изменения — sync-specs или archive (в `openspec/changes/archive/`).
- Корень `openspec/` не создавать вручную и не давать создавать CLI-командам как побочный эффект; `openspec list --json` показывает, инициализирован ли root.

## Команды
- `npm run dev` — electron-vite dev (hot reload)
- `npm run build` — сборка
- `npm run dist` — electron-builder mac (`CSC_IDENTITY_AUTO_DISCOVERY=false`, `identity: null` — подпись отключена)
- `node scripts/smoke.mjs` — смоук-тесты (чистый Node, без Electron, 171 проверка): парсер/генератор curl, сниппеты кода, генератор Hurl, CRUD/блокировка/закрепление/перемещение хранилища, переменные, импорт Postman-коллекции, импорт каталога Bruno (.bru), история ответов (лимиты, бинарь, повреждённый файл, параллельные записи), MCP-сервер (транспорт/токен/инструменты), мок-сервер (мок-проекты, жизненный цикл, маршруты, журнал)
- `node scripts/echo-server.mjs` — локальный echo-сервер на порту 4545 для ручного e2e
- `node scripts/mock-server.mjs` — внешний CLI-мок-сервер на порту 4546: JSON-ответы из `scripts/mock-server.config.json` (перечитывается на каждый запрос, правится на лету), `delayMs` для проверки таймаутов, лог принятых запросов `GET /__admin/requests` и правка ответов `PUT /__admin/config` без рестарта. Встроенный мок-сервер приложения — отдельная фича (вкладка «Мок-сервер»), этот скрипт в приложение не импортируется
- `npm run check-version` — guard: версия package.json строго больше последнего git-тега (перед сборкой релиза)
- `npm run release -- patch|minor|major` — релиз: guard → npm version (бамп package.json + коммит + аннотированный тег vX.Y.Z)
- Требование среды: Node ≥ 18

## Релизы (тег ↔ версия)
Единый источник версии — `package.json`: electron-builder берёт её для сборки, `serverInfo` MCP-сервера — из того же файла, git-тег создаётся из неё же командой `npm version`. Рассинхрон исключается тем, что бамп и тег делаются одной командой на чистом дереве. Flow: на `master` после мержа develop → `npm run release -- patch|minor|major` → `npm run dist` → `git push --follow-tags origin master && git push --follow-tags gitverse master` (два ремоута: `origin` = GitHub, `gitverse` = GitVerse; тег обязан быть в обоих). Бамп в `develop` без тега — `npm version patch --no-git-tag-version`. API-операции (PR/issues/релизы): GitHub — через `gh` CLI, GitVerse — через GitVerse MCP (скилл `dual-release`).

## Архитектура (границы слоёв — не нарушать)
```
src/main/    — main-процесс: index.js (окно/меню), http.js (выполнение запросов),
               storage.js (JSON-хранилище), ipc.js (обработчики каналов),
               mcp.js (MCP-сервер для ИИ-агентов, Streamable HTTP на 127.0.0.1),
               mock.js (встроенный мок-сервер вкладки «Мок-сервер», порт по умолчанию 4547)
src/preload/ — contextBridge → window.api.* (единственный мост renderer↔main)
src/renderer/src/
  stores/    — Pinia: projects.js, requests.js, tabs.js, environments.js, mocks.js, ui.js
  lib/       — curl.js (парсер+генератор), postman.js (импорт коллекций),
               bruno.js (импорт каталога Bruno .bru), hurl.js (экспорт в Hurl .hurl),
               variables.js ({{var}}), format.js, defaults.js, request-name.js,
               snippets.js (генераторы сниппетов кода)
  components/— Vue-компоненты (Sidebar, ProjectList, RequestList, MockProjectList,
               MockPanel, RequestTabs, RequestEditor, ResponseView, ContextMenu,
               SettingsPage, диалоги и т.д.)
```

Ключевые правила:
- **HTTP-запросы выполняются ТОЛЬКО в main-процессе** (`src/main/http.js` через Node `fetch`, AbortController для Cancel, таймаут 30с, лимит тела ответа 10МБ). Никаких fetch из renderer — так снимается CORS.
- Renderer не имеет доступа к Node (`nodeIntegration: false`); всё общение через preload `window.api.*`.
- IPC-каналы строго по префиксам: `projects:*`, `requests:*`, `environments:*`, `settings:*`, `http:request`/`http:cancel`, `history:list`, `data:openFolder`, `postman:*`, `bruno:*`, `export:*`, `shell:*`, `clipboard:*`, `app:*`, `mcp:getStatus`/`mcp:setConfig`, `mocks:*`; push-каналы — из меню `menu:*` и журнал мок-сервера `mocks:log` (main → renderer при каждой принятой запросом записи).
- **MCP-сервер (`src/main/mcp.js`)** — внешний вход для ИИ-агентов: инструменты (просмотр/мутации/отправка/curl) переиспользуют `storage.js`/`http.js` напрямую, минуя IPC. Транспорт — JSON-RPC 2.0 на `127.0.0.1` с токеном; включён только явной настройкой; мутации через последовательную очередь; тело ответа агенту урезается до 100 КБ. Заблокированное агент изменить не может — гарантия живёт в `storage.js`.
- **Мок-сервер (`src/main/mock.js`)** — встроенный HTTP-сервер вкладки «Мок-сервер»: один активный экземпляр (старт нового останавливает предыдущий), старт/стоп/журнал — только из UI через `mocks:*` (админ-API нет). Конфигурация — in-memory снимок мок-проекта; `applyMockConfig` подменяет её без рестарта слушателя (IPC `mocks:saveProject` вызывает его, если сервер запущен на этом мок-проекте). Матчинг — первый совпавший маршрут: точный путь (query игнорируется) + метод (null = любой); content-type по умолчанию `application/json`, заголовки маршрута перекрывают. Журнал — буфер 500 в памяти (не сохраняется между запусками), push `mocks:log` в открытое окно. Мок-проекты — без locked/pinned/drag (осознанное ограничение v1).
- Модель списков единообразна (вкладки, запросы, проекты): перетаскивание — pointer-события с порогом 4px (клик ≠ drag), слушатели move/up/cancel на `window` (setPointerCapture снимается неявно при DOM-перемещении узла — не использовать); закреплённые (pin) — префикс списка с жёсткой границей зон, drag внутри зоны разрешён. Инвариант «закреплённые первыми» для сайдбара живёт в `storage.js` (порядок — данные на диске), для вкладок — в `tabs.js` (runtime-состояние).
- Запись JSON — атомарная (tmp + rename) в `storage.js`; мутации одного файла сериализуются per-file очередью (read-modify-write целиком, `mutateJsonFile`), tmp уникален на запись — параллельные мутации одного файла не смешиваются и не теряют обновлений.
- Зависимости в renderer не тянуть без необходимости: JSON-подсветка — своя лёгкая реализация (`format.js`), без библиотек.

## Хранение (`app.getPath('userData')/storage/`)
- `projects.json` — индекс проектов `{id, name, createdAt, updatedAt, locked, pinned}`; порядок массива = порядок в сайдбаре (закреплённые — префикс)
- `projects/<id>.json` — один файл на проект: `requests[]` (порядок массива = порядок в сайдбаре), `environments[]`, `activeEnvId`
- `settings.json` — настройки приложения `{theme: 'dark' | 'light', mcp: {enabled, port, token}}` (читается синхронно в preload при старте ради темы без вспышки; `mcp.token` генерируется при первом включении MCP-сервера)
- `mock-projects.json` — индекс мок-проектов `{id, name, createdAt, updatedAt}`; порядок массива = порядок в списке вкладки «Мок-сервер»
- `mock-projects/<id>.json` — один файл на мок-проект: `{routes[], defaultResponse}`; маршрут `{id, method (null = «любой»), path, status, headers[{key, value, enabled}], body (raw string|null), delayMs}`; `defaultResponse` `{status, body} | null`
- `history/<projectId>/<requestId>.json` — история ответов запроса (последние 10, константы `HISTORY_LIMIT`/`HISTORY_BODY_LIMIT = 100 КБ` в storage.js): `{entries: [{createdAt, response}]}` от новых к старых; тело урезано до 100 КБ (`bodyCut`), бинарные тела не сохраняются (`binary: true`, `body: null`); пишется автоматически в main после успешной отправки (IPC `http:request` с `history`-целью и MCP `send_request`), ошибки отправки не пишутся; удаляется с запросом/проектом; повреждённый файл не перезаписывается (append пропускается, list отдаёт `CORRUPT_STORAGE`)
- Request (запись на диске): `{id, name, method, url, params[], headers[], body{type, json|form|text}, auth{type: none|bearer|basic|apikey}, sslVerify, locked, pinned}` — `locked`/`pinned` — метаданные записи (в снимке вкладки их нет): upsert не сбрасывает, новые/импорт создаются с `false`
- Environment: `{id, name, variables:[{key, value, enabled}]}`

## Предметные правила
- Переменные окружения `{{baseUrl}}` подставляются в URL/params/headers/body только в момент отправки; неразрешённые остаются как есть.
- Auth (Bearer/Basic/API-key) конвертируется в заголовки/query на момент отправки, а не хранится как headers.
- curl-парсер — собственный (`lib/curl.js`): shell-токенизация + флаги `-X, -H, -d/--data-raw/--data-binary/--form, -u, -b, --json, -G, --url`; при `-d` метод по умолчанию POST. Генератор curl — с корректным экранированием кавычек.
- Сниппеты кода (`lib/snippets.js`: Fetch, Axios, Python requests; пункт меню вкладки «Сгенерировать код») строятся на общих с curl помощниках экспорта — `buildUrlForExport` и `exportHeaders` в `lib/curl.js`: правила переноса URL и заголовков меняются в одном месте, вывод cURL при этом не меняется. Переменные `{{var}}` — литерально, секреты не маскируются; тело json/text — сырой строкой без ре-сериализации; дубли имён заголовков схлопываются (побеждает последний).
- Импорт Postman (v2.x JSON): коллекция → новый проект; папки → префикс `Folder / Request`; raw/urlencoded/formdata (без файлов); `collection.variable` → окружение с именем коллекции.
- Импорт Bruno (каталог `.bru`): свой парсер `lib/bruno.js` (сканер блоков с подсчётом скобок и `'''`-строками); каталог читает main (`bruno:pickAndRead`: openDirectory + рекурсивный отсортированный обход, `folder.bru` не отдаётся), bulk — `importCollection` с `environments[]` (env-файлы → отдельные окружения, активное первое; без env — прежний путь `variables`). Подпапки → «Папка / Запрос», порядок по `meta.seq` (без seq — по имени файла); тела json/text/xml/form/multipart (`@путь` литералом), graphql → none; auth bearer/basic/apikey без наследования; `vars:secret` → disabled-строки без значений (Bruno не хранит секреты в файле); скрипты/path-параметры/collection-auth не переносятся.
- Экспорт в Hurl (`lib/hurl.js`, меню «Экспорт коллекции в Hurl» → `export:saveHurl` — save-диалог и запись файла в main): entry на каждый запрос в порядке сайдбара (`# имя`, `МЕТОД URL`, тело, секции `[Headers]`/`[FormParams]`/`[MultipartFormData]`/`[BasicAuth]`/`[Options]`); URL/заголовки — общие помощники `buildUrlForExport`/`exportHeaders` (вывод cURL при этом не меняется), basic → `[BasicAuth]`, `sslVerify: false` → `[Options] insecure: true`; `{{var}}` литерально (Hurl разрешает через `--variable`); GET/HEAD тело не несут; дубли заголовков повторяются строками; шапка-комментарий — подсказка запуска (`--test`/`--fail-on-error`: Hurl не считает HTTP-ошибки провалом по умолчанию); пустой проект — файл только с шапкой.
- Блокировка (🔒) защищает содержимое и удаление, не позицию: заблокированный не перетаскивается, но сдвигается при drag других. Закрепление (📌) фиксирует позицию: закреплённый не выносится из верхней зоны. Флаги независимы. Замок не касается истории ответов — заблокированный запрос пишет и хранит историю.
- История ответов — автоматическая, пишется в main-процессе. Ключ — пара `(projectId, requestId)`: вкладка запоминает проект запроса при открытии/сохранении (не «активный на момент отправки» — вкладки переживают переключение проекта); несохранённая вкладка историю не пишет. В истории лежит ответ, а не снимок запроса — подставленные `{{var}}` и токены авторизации на диск не попадают (сам ответ открытый текстом, как всё хранилище; маскирование — задача secret-переменных). ResponseView переключает «Последний / История»; переоткрытый сохранённый запрос показывает последний ответ с пометкой «из истории».
- Мок-сервер отвечает ровно тем, что настроено: тело — raw-строка (JSON не валидируется на запись), первый совпавший маршрут побеждает; правки маршрутов активного мок-проекта применяются к запущенному серверу без Stop/Start; журнал не persist-ится.

## Верификация перед сдачей
1. `node scripts/smoke.mjs` должен проходить.
2. `npm run dev` — окно запускается.
3. Ручной e2e при изменениях UI/IPC: echo-сервер → создать проект/окружение → GET/POST → save → переоткрыть (persist) → drag/закрепление затронутых списков → перезапуск (persist порядка и флагов) → curl-импорт/экспорт → импорт Postman-коллекции → импорт каталога Bruno (проект, запросы с префиксами папок, окружения из env-файлов; после перезапуска persist) → экспорт в Hurl (меню «Файл» → «Экспорт коллекции в Hurl»: диалог с `<имя проекта>.hurl` → `hurl file.hurl --variable baseUrl=http://127.0.0.1:4545` исполняется без синтаксических ошибок; пустой проект → файл только с шапкой; отмена диалога — ничего не делает). При изменениях истории ответов дополнительно: отправить запрос → перезапустить приложение → открыть сохранённый запрос (последний ответ с пометкой «из истории» и временем) → режим «История» (список от новых к старым, выбор записи меняет тело/заголовки без отправки) → несохранённая вкладка историю не пишет → клон вкладки без истории → удалить запрос (файл исчез из `history/`) и проект (каталог исчез) → повредить файл истории руками → новая отправка отвечает, файл не перезаписан, режим «История» показывает сообщение о недоступности. При изменениях сниппетов кода дополнительно: ПКМ по вкладке → «Сгенерировать код» → переключить Fetch/Axios/Python → «Копировать» → выполнить сниппет против echo-сервера и сверить метод, URL, заголовки и тело с отправкой из приложения. При изменениях MCP дополнительно: включить сервер на странице настроек (меню «Файл» → «Настройки») → подключить ИИ-клиент по фрагменту из UI → tools/list → send_request с `{{baseUrl}}` → заблокированный запрос агентом не меняется → в `history/` появилась запись отправленного запроса. При изменениях мок-сервера дополнительно: вкладка «Мок-сервер» → создать мок-проект → маршруты (method/path/status/body/заголовки/delayMs) → запустить сервер → GET/POST из приложения и curl → журнал (тело/заголовки, живое пополнение) → правка маршрута при работающем сервере меняет ответ без рестарта → сохранить → перезапуск приложения (persist мок-проектов, сервер после перезапуска остановлен) → занятый порт (echo на 4545) показывает ошибку.
