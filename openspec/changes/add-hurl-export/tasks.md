# Tasks

## 1. Генератор Hurl — `lib/hurl.js` + smoke-фикстура

- [ ] 1.1 Скелет генератора: `generateHurlFile({name, requests})` → текст и `generateHurlEntry(snapshot)`; шапка-комментарий (имя проекта, пример `hurl --variable ...`, подсказка `--test`/`--fail-on-error`), entry по одному на запрос в порядке сайдбара, комментарий `# <имя запроса>` перед entry, пустые строки между entry; пустой проект — файл только с шапкой. Добавить в `scripts/smoke.mjs` Hurl-фикстуру (снимки записей хранилища) и проверки шапки/порядка/комментариев — verify: `node scripts/smoke.mjs` проходит новые проверки.
- [ ] 1.2 Метод, URL, заголовки: первая строка `МЕТОД URL` (верхний регистр; URL — `buildUrlForExport`: query из включённых params и apikey-query), `[Headers]` — `exportHeaders(snapshot, {carriesBody})` (авто Content-Type, bearer/apikey-header, пользовательские), дубли заголовков — повторяющимися строками, выключенные/безымянные строки пропущены, `{{var}}` литерально — verify: `node scripts/smoke.mjs`.
- [ ] 1.3 Тела: json/text — инлайн-блок сырой строкой; urlencoded → `[FormParams]`, form-data → `[MultipartFormData]` (`@путь` литералом, включённые строки с непустым именем); GET/HEAD тело не переносят; пустое тело — без секций — verify: `node scripts/smoke.mjs`.
- [ ] 1.4 Auth и sslVerify: basic → `[BasicAuth]` (`логин: пароль`), apikey-query → в URL (не в `[Headers]`), `sslVerify: false` → `[Options]` `insecure: true`, `sslVerify: true` — без секции; краевые тела (строки, начинающиеся с `#` и `[`) фиксируются фикстурой — verify: `node scripts/smoke.mjs`.

## 2. Канал сохранения в main и UI-подключение

- [ ] 2.1 Канал `export:saveHurl` в `src/main/ipc.js`: `showSaveDialog` (`defaultPath: '<имя>.hurl'`, фильтр `Hurl (*.hurl)`) → `writeFile(path, content, 'utf8')`, возврат `{ok: true}` / `{ok: false, cancelled: true}` / `{ok: false, error}` — verify: вызов из dev-режима записывает файл по выбранному пути (полный e2e — группа 4).
- [ ] 2.2 Preload (`api.export.saveHurl`, push `menu:export-hurl`), пункт меню «Экспорт коллекции в Hurl» рядом с импортами в `src/main/index.js`, `App.vue exportHurl()` (активный проект → `requests:list` → `generateHurlFile` → saveHurl; ошибка — `dialog.alert`, отмена — тишина), импорты не тронуты — verify: `npm run dev`, меню сохраняет `.hurl` активного проекта, отмены и ошибки отрабатывают.

## 3. Документация и сквозная верификация

- [ ] 3.1 `AGENTS.md`: префикс `export:*` в списке IPC-каналов, обновить счётчик проверок смоука, кратко добавить Hurl-экспорт в предметные правила (границы маппинга, `{{var}}` литерально) и пункт в e2e-чеклист (экспорт → `hurl --variable baseUrl=http://127.0.0.1:4545` на echo-сервере — исполнение без синтаксических ошибок; пустой проект → файл с шапкой) — verify: текст соответствует фактическому поведению и числу проверок.
- [ ] 3.2 Сквозная верификация: `node scripts/smoke.mjs` (все проверки, включая новые Hurl) и `npm run dev`; ручной e2e: проект с GET/POST (json/urlencoded/формы, basic/bearer, `{{baseUrl}}`, sslVerify false) → экспорт → `hurl file.hurl --variable baseUrl=http://127.0.0.1:4545` исполняется без синтаксических ошибок → регрессия curl-экспорта и сниппетов (вывод не изменился) → перезапуск приложения не требуется (экспорт без persist) — verify: команды проходят, e2e-сценарий выполнен.

## Workflow follow-up

- После ревью и мержа — sync-specs или archive change по OpenSpec-скиллам проекта.
