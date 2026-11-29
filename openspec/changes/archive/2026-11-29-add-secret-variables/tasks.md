# Tasks

## 1. Ядро маскирования

- [x] 1.1 `lib/variables.js`: `maskSecrets(snapshot, variables)` — пасс над снимком (url, params key+value, headers key+value, auth token/username/password/key/value, body json/text, urlencoded/form key+value), правила D3: `secret === true` независимо от `enabled`, пустое пропускается, порог `MIN_SECRET_MASK_LENGTH = 4`, longest-first; `{{ключ}}` вместо значения. Проверка: смоук-кейсы в `scripts/smoke.mjs` (замена в url/headers/body/auth; выключенный секрет маскируется; пустое/короткое не маскируются; не-secret не трогается; без окружения снимок как есть; longest-first) — `node scripts/smoke.mjs` зелёный.

## 2. Хранение

- [x] 2.1 `src/main/storage.js`: `saveEnvironment` нормализует переменные к `{key, value, enabled, secret: Boolean(...)}`. Проверка: смоук-кейсы — сохранение с `secret: true` читается обратно, старый JSON без поля читается (флаг выключен), на диске boolean без мусора — `node scripts/smoke.mjs` зелёный.

## 3. UI окружений

- [x] 3.1 `KeyValueTable.vue`: опциональный проп `secretToggle` (default false) — 🔑-переключатель в строке патчит `secret`; при выключенном пропе поле не создаётся (RequestEditor и прочие использования не меняются). Проверка: `npm run dev` — таблицы Params/Headers/form во вкладке запроса выглядят как раньше (без 🔑).
- [x] 3.2 `EnvironmentsDialog.vue`: включить `secretToggle`, дефолт `secret: false` при создании строк (создание окружения и «добавить строку»), флаг переживает сохранение/переоткрытие диалога. Проверка: `npm run dev` — отметить 🔑, сохранить, переоткрыть диалог — флаг на месте; перезапуск приложения — persist.

## 4. Маскирование на call-site

- [x] 4.1 `RequestTabs.vue`: при открытии пункта «Сгенерировать код» маскировать снимок значениями секретов активного окружения (environments store, как в `tabs.js`), панель показывает маскированный код для curl и всех сниппетов. Проверка: смоук `generateCurl`/`generateSnippet` поверх маскированного снимка (`{{ключ}}` литерально в кавычках) — `node scripts/smoke.mjs` зелёный.
- [x] 4.2 `App.vue exportHurl`: маскировать снимки `requests.items` активным окружением до `generateHurlFile`. Проверка: смоук `generateHurlFile` с маскированным снимком (секрет в `[Headers]` → `{{ключ}}`) — `node scripts/smoke.mjs` зелёный.
- [x] 4.3 `src/main/mcp.js`: handler `export_curl` — `storage.listEnvironments(projectId)` (как `resolveSnapshot`) → `maskSecrets(stored)` → `generateCurl`; `send_request`/`resolveSnapshot` не трогаются. Проверка: смоук MCP-инструмента `export_curl` (запрос с литеральным секретом → команда с `{{ключ}}`; без активного окружения — литерал) — `node scripts/smoke.mjs` зелёный.

## 5. Документация

- [x] 5.1 `AGENTS.md`: «Хранение» — модель Environment с `secret`; «Предметные правила» — переписать «секреты не маскируются» в правиле сниппетов, добавить правило маскирования для всех экспортов (curl/сниппеты/`export_curl`/Hurl, порог 4, longest-first), дополнить правило Hurl («`{{var}}` литерально, кроме маскированных секретов»); e2e-чеклист — шаг с секретом. Проверка: текст согласован со спекой `environment-variables` и design.md D3/D8.

## 6. Верификация перед сдачей

- [x] 6.1 `node scripts/smoke.mjs` — все проверки зелёные, новых npm-зависимостей нет.
- [x] 6.2 `npm run dev` — окно запускается.
- [ ] 6.3 Ручной e2e: echo-сервер → окружение с секретом `token=t-secret-123` (🔑) и обычной `page=2` → запрос с `Authorization: Bearer t-secret-123` → отправка подставляет значение (echo показывает заголовок) → «Сгенерировать код»: curl/сниппеты с `{{token}}`, `page` не тронута → экспорт в Hurl: `{{token}}` в `[Headers]` → выключить 🔑-галочку включения (секрет остаётся) → экспорт по-прежнему маскирует → MCP: `export_curl` от агента возвращает `{{token}}` → перезапуск приложения: флаг 🔑 persist.
