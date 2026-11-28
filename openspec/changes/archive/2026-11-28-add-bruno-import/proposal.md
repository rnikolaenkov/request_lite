# Proposal — импорт коллекций Bruno (.bru)

## Why

Часть API-проектов живёт в Bruno (коллекция — каталог плоских текстовых `.bru`-файлов), и перенос в Request Lite сейчас требует ручного пересоздания запросов и переменных. Импорт каталога Bruno в те же структуры хранилища, что уже даёт Postman-импорт, закрывает issue #4 (пункт 3 из #1) тем же паттерном «свой парсер без зависимостей», что `lib/curl.js` и `lib/postman.js` — новых npm-зависимостей не нужно.

## What Changes

- Новый чистый парсер `src/renderer/src/lib/bruno.js`: вход — `{name, files: [{path, content}]}` (относительные пути + содержимое `.bru`/`bruno.json`), выход — `{name, requests[], environments[]}` в формах записей хранилища. Симметрично `lib/postman.js`: никаких Electron-зависимостей, дымится в Node.
- Новый IPC-канал `bruno:pickAndRead` в main: выбор каталога (`openDirectory`), рекурсивное чтение `.bru` и `bruno.json`, возврат `{ok, name (basename каталога), files: [{path, content}]}`. Renderer FS не касается.
- Пункт меню «Импорт коллекции Bruno» рядом с Postman: push `menu:import-bruno` → preload → `App.vue importBruno()` → парсинг → bulk-импорт → активация проекта. Диалог ошибок — как у Postman-импорта.
- Расширение `storage.importCollection`: опциональное поле `environments[]` (env-файлы Bruno попадают как отдельные окружения, активным становится первое); без него — прежнее поведение «одно окружение из `variables`». Поведение Postman-импорта не меняется.
- Границы маппинга: `meta.type: http|graphql` → запрос (graphql — тело none, как в Postman-импорте); `body:json|text|xml|form|multipartForm` (+ hyphen-варианты имён) → соответствующие тела; файл-поля `@path` → литерал `@path` (совпадает с конвенцией `@src` Postman-импорта); disabled-поля (`~key`) → строки со снятой галочкой; `params:path`, скрипты/тесты/`docs`/`assert`, collection-level auth — не переносимы; `vars:secret` — имена без значений (Bruno не пишет секреты в файл) → disabled-строки с пустым значением.

## Capabilities

### New Capabilities
- `bruno-import`: импорт каталога коллекции Bruno (.bru) в новый проект — выбор каталога и чтение файлов в main, конвертация запросов (method/url/params/headers/auth/тела), подпапки → префиксы «Folder / Request», порядок по `meta.seq`, env-файлы → окружения (несколько), `vars:secret` → disabled-плейсхолдеры, понятные ошибки разбора без мусора в хранилище.

### Modified Capabilities

- нет: поведение импорта Postman не меняется (окружение с именем коллекции остаётся единственным активным по умолчанию); расширение сигнатуры `importCollection` — implementation detail внутри существующих требований.

## Impact

- **Код**: `src/renderer/src/lib/bruno.js` (новый), `src/main/ipc.js` (канал `bruno:pickAndRead`, pass-through `projects:importCollection` уже есть), `src/preload/index.js` (`api.bruno.pickAndRead`, `menu:import-bruno`), `src/main/index.js` (пункт меню), `src/renderer/src/App.vue` (`importBruno`, общая с `importPostman` обвязка), `src/main/storage.js` (`importCollection` + `environments[]`), `AGENTS.md` (префикс IPC `bruno:*`, описание смоука).
- **Спеки**: новая capability `bruno-import`; `postman-import` и `environment-variables` не меняются.
- **Smoke**: фикстура Bruno-коллекции (массив `{path, content}` в тесте) — проверки парсера (маппинг блоков, disabled, seq-порядок, env, секреты, ошибки) и bulk-импорта нескольких окружений на диске.
- **Зависимости**: новых нет; Node ≥ 18 достаточен.
