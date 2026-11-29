# Tasks

## 1. Парсер Bruno — `lib/bruno.js` + smoke-фикстура

- [x] 1.1 Сканер блоков: разбор `.bru`-текста на блоки (`имя {` … парная `}` с подсчётом глубины — тела с вложенным JSON), пропуск `@description('''…''')`-аннотаций, `~`-ключи → disabled. Добавить в `scripts/smoke.mjs` Bruno-фикстуру (массив `{path, content}`: `bruno.json`, корневые и вложенные `.bru`, `folder.bru`, `environments/*.bru`) и проверки выделения блоков — verify: `node scripts/smoke.mjs` проходит новые проверки.
- [x] 1.2 Маппинг запроса: метод из блока (верхний регистр), `url`, `params:query`/`headers` (аннотации пропускаются, `params:path` не переносится), имена «Папка / Запрос» из путей, порядок по `meta.seq` (без `seq` — по имени файла). Проверки фикстуры: префиксы вложенности, disabled-галочка, порядок — verify: `node scripts/smoke.mjs`.
- [x] 1.3 Тела и auth: `body:json`/`text`/`xml`, `body:form`≡`body:form-urlencoded`, `body:multipartForm`≡`body:multipart-form` (`@путь` литералом), graphql/`meta.type: graphql`/none → тело none, неизвестные блоки игнорируются; auth bearer/basic/apikey (mode из блока `auth` или строки `auth:`), прочие → none. Проверки фикстуры на оба варианта имён body-блоков — verify: `node scripts/smoke.mjs`.
- [x] 1.4 Окружения: `vars` → переменные, обе формы `vars:secret` → disabled-строки без значений, окружения отсортированы по имени файла, без env-файлов → `environments: []`; имя проекта из `bruno.json` с fallback на имя каталога. Проверки фикстуры (Dev/Prod, секрет, отсутствие env) — verify: `node scripts/smoke.mjs`.
- [x] 1.5 Ошибки: `.bru` без блока метода → `Error` с именем файла (кроме `folder.bru` — пропускается), повреждённый `bruno.json` → `Error` с указанием файла, каталог без `.bru` и без `bruno.json` → понятная ошибка. Проверки исключений в smoke — verify: `node scripts/smoke.mjs`.

## 2. Bulk-импорт нескольких окружений (`storage.js`)

- [x] 2.1 `importCollection`: опциональный `environments: [{name, variables}]` — непустое → окружения проекта с нормализацией rows, `activeEnvId` — первое; пустое/отсутствующее → прежнее поведение (одно окружение из `variables`). Проверки на диске в smoke: проект с Dev/Prod (активное первое) и регрессия Postman-пути (`variables` → одно окружение) — verify: `node scripts/smoke.mjs`.

## 3. Чтение каталога в main и UI-подключение

- [ ] 3.1 Канал `bruno:pickAndRead` в `src/main/ipc.js`: `openDirectory`, рекурсивный отсортированный обход, чтение `.bru` + `bruno.json`, `folder.bru` не отдаётся, возврат `{ok, name, files: [{path, content}]}` / `{ok: false, cancelled}` / `{ok: false, error}` — verify: вызов из dev-режима на реальном каталоге возвращает файлы (полный e2e — группа 4).
- [ ] 3.2 Preload (`api.bruno.pickAndRead`, push `menu:import-bruno`), пункт меню «Импорт коллекции Bruno» в `src/main/index.js`, `App.vue importBruno()` (picker → парсинг → `dialog.alert` при ошибке → `projects.importCollection` → `environments.load()`), `importPostman` не тронут — verify: `npm run dev`, меню импортирует коллекцию, отмены и ошибки показываются диалогом, проект активен.

## 4. Документация и сквозная верификация

- [x] 4.1 `AGENTS.md`: префикс `bruno:*` в списке IPC-каналов, обновить счётчик проверок смоука, кратко добавить Bruno-импорт в предметные правила (границы маппинга) — verify: текст соответствует фактическому поведению и числу проверок.
- [ ] 4.2 Сквозная верификация: `node scripts/smoke.mjs` (все проверки, включая новые Bruno) и `npm run dev`; ручной e2e на реальной экспортированной Bruno-коллекции: импорт → проект/запросы/окружения в сайдбаре → перезапуск приложения (persist) → регрессия импорта Postman (фикстурная коллекция импортируется как раньше) — verify: команды проходят, e2e-сценарий выполнен.

## Workflow follow-up

- После ревью и мержа — sync-specs или archive change по OpenSpec-скиллам проекта.
