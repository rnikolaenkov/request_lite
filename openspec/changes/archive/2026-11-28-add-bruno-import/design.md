# Design — импорт коллекций Bruno

## Context

Паттерн «чистый модуль + smoke» и bulk-импорт отработаны Postman-импортом: `lib/postman.js` — чистый парсер в форме записей хранилища, `storage.importCollection` — атомарный bulk (индекс + файл проекта + окружение), канал `postman:pickAndRead` — picker+readFile в main, `App.vue importPostman()` — обвязка с диалогом ошибок. Отличие Bruno: коллекция — **каталог** (`.bru`-файлы + `bruno.json` + `environments/`), а не один файл, поэтому main должен читать дерево файлов, а парсер — собирать модель из набора `{path, content}`.

## Goals / Non-Goals

**Goals:**
- Каталог Bruno → готовый проект (запросы + несколько окружений) одной операцией, парсер дымится в Node без Electron.

**Non-Goals:**
- Экспорт в Bruno; скрипты/тесты/`docs`/`assert`; path-параметры; collection/folder-level auth; graphql-тела (→ none, как в Postman-импорте); grpc/ws (не входит в `meta.type` по документации: http|graphql); переименованная в OpenCollection YAML форма — парсим только `.bru`.

## Decisions

### D1. Парсер — чистый `lib/bruno.js`, вход — набор файлов

`parseBrunoCollection({name, files})`, где `files: [{path, content}]` — относительные пути от выбранного каталога; выход `{name, requests[], environments: [{name, variables[]}]}` — форма записей хранилища. Имя проекта: `bruno.json.name`, без файла — `name` каталога из main. Дерево папок реконструируется из путей (префиксы « / »), env-файлы выбираются по пути `environments/*.bru`. Альтернатива (парсить в main) отклонена: lib-модули живут рядом и тестируются одним способом.

### D2. Сканер блоков с подсчётом скобок

Блоки `.bru` распознаются построчно: `^([a-z][a-z\w]*(?::[\w-]+)?)\s*{` (meta, get, params:query, headers, auth:bearer, body:json, …) до парной закрывающей скобки — счётчик глубины `{}`/`}`, потому что `body:json`/`body:graphql` содержат сырой JSON с вложенными скобками. Внутри блоков:
- строки `key: value` → пары; `~key` → disabled; значение после `:` обрезается пробелами, остальное — как есть (не JSON, не валидируем);
- `@description('''…''')` и прочие `@`-строки пропускаются (многострочные — до пары `'''`);
- неизвестные блоки (script:*, tests, docs, assert, body:test) игнорируются целиком; неизвестные строки внутри известных — пропускаются (tolerant-парсинг как в curl.js).

### D3. Чтение каталога — новый канал `bruno:pickAndRead`

`dialog.showOpenDialog({properties: ['openDirectory']})` + рекурсивный обход в main (sorted, deterministic): `.bru`-файлы и `bruno.json` читаются, в renderer отдаётся `{ok, name (basename каталога), files: [{path, content}]}`. `folder.bru` в main не отдаётся (не запрос). Отмена выбора → `{ok: false, cancelled: true}` — без диалога. Префикс `bruno:*` добавляется в список IPC-префиксов AGENTS.md. Альтернатива (обобщённый `data:pickAndReadDirectory`) отклонена: пока формат один, конкретный канал читается проще; обобщение — по мере появления второго древовидного формата.

### D4. Конвертация запроса

Метод — имя блока метода в верхний регистр (get/post/put/delete/patch/options/head/trace/connect). `url` — как есть; `params:query` → params, `headers` → headers, `~key` → enabled: false. Тела: имя body-блока нормализуется (camelCase ↔ hyphen: `body:form`≡`body:form-urlencoded`, `body:multipartForm`≡`body:multipart-form`); `body:json` → `{type: 'json'}` с сырым текстом блока; `body:text`/`body:xml` → `{type: 'text'}`; form-блоки → таблицы rows (`@путь` проходит литералом — совпадает с конвенцией `@src` Postman-импорта); `body:graphql` и `meta.type: graphql` → `{type: 'none'}`. Auth: строка `auth:` в блоке метода ИЛИ `mode:` в блоке `auth` (первое приоритетнее) → bearer/basic/apikey; прочие режимы → `{type: 'none'}`. Наследования auth от коллекции/папки нет — каждый запрос самодостаточен.

### D5. Окружения и расширение `importCollection`

`importCollection` получает опциональное `environments: [{name, variables}]`: непустое → маппится в окружения проекта (id/name/variables нормализуются как раньше), `activeEnvId` — первое; пустое или отсутствующее → прежнее поведение (одно окружение с именем проекта из `variables`, у Bruno-парсера `variables: []` → пустое окружение). Postman-флоу продолжает передавать `variables` — его путь не меняется. Альтернатива (слить env-файлы Bruno в одно окружение) отклонена: теряются Dev/Prod, коллизии `baseUrl` тихо затираются.

### D6. Секреты и порядок

`vars:secret` — поддерживаются обе формы (список `[имена]` и блочная `{имена}`): имя переносится, значение игнорируется → disabled-строка с пустым значением (Bruno не пишет значения секретов в файл). Окружения сортируются по имени файла (readdir-порядок не гарантирован); запросы — по возрастанию `meta.seq` внутри папки, stable-sort без `seq` по имени файла.

### D7. Меню и App.vue

Пункт «Импорт коллекции Bruno» без accelerator рядом с Postman (main/index.js) → push `menu:import-bruno` → preload `onMenu('import-bruno')` → `App.vue importBruno()`: picker → парсинг → при ошибке `dialog.alert` (существующий режим) → `projects.importCollection(...)` → `environments.load()`. `importPostman` не трогаем; общая часть (alert ошибки) — маленькая локальная функция, абстракцию не разводим.

## Risks / Trade-offs

- [Вложенные скобки в телах ломают наивный разбор] → сканер с глубиной `{}` и `'''`-строками; фикстура с JSON-телом внутри объекта покрывает.
- [Вариативность формата .bru между версиями Bruno] → оба варианта имён body-блоков, обе формы `vars:secret`, неизвестные блоки игнорируются; при ручном e2e сверяемся с реально экспортированной коллекцией.
- [Нет реальной Bruno-коллекции в smoke] → фикстура — массив `{path, content}` в тесте; ручной e2e по AGENTS.md — на экспорте из Bruno.
- [Битые .bru-файлы] → файл без блока метода — ошибка с именем файла (не молчаливый пропуск); `folder.bru` — единственное исключение (known non-request file).
- [Большие каталоги] → коллекции Bruno — десятки файлов, чтение в память одной операцией; ограничений не требуется.

## Migration Plan

Не требуется (новая фича, существующие данные не трогаются; Postman-импорт без изменений по дефолтной ветке D5).

## Open Questions

Нет.
