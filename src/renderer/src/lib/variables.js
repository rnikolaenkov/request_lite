// Подстановка переменных окружения в момент отправки — чистый модуль без зависимостей
// (smoke-тесты импортируют его в Node, паттерн format.js).
// Неразрешённые плейсхолдеры остаются литерально; рекурсии нет — значения вставляются как есть.

const PLACEHOLDER = /\{\{\s*([A-Za-z0-9._-]+)\s*\}\}/g

// Словарь включённых переменных: {ключ → значение}. Пустой ключ игнорируется.
export function buildVars(variables) {
  const map = {}
  for (const variable of variables ?? []) {
    if (variable?.enabled === false) continue
    const key = String(variable?.key ?? '')
    if (key === '') continue
    map[key] = String(variable?.value ?? '')
  }
  return map
}

function resolveText(text, vars) {
  return String(text ?? '').replace(PLACEHOLDER, (match, name) => vars[name] ?? match)
}

function resolveRows(rows, vars) {
  return (rows ?? []).map((row) => ({ ...row, key: resolveText(row.key, vars), value: resolveText(row.value, vars) }))
}

// Данные авторизации — тоже строковые поля запроса: их содержимое резолвится,
// конвертация в заголовок/query происходит позже в buildRequest (main).
function resolveAuth(auth, vars) {
  const source = auth ?? { type: 'none' }
  return {
    ...source,
    token: resolveText(source.token, vars),
    username: resolveText(source.username, vars),
    password: resolveText(source.password, vars),
    key: resolveText(source.key, vars),
    value: resolveText(source.value, vars)
  }
}

// Подставляет переменные во все строковые поля снимка запроса (мутирует копию полей).
// url, params (ключ+значение), headers (ключ+значение), auth (token/логин/пароль/ключ/значение),
// body (json/text, значения urlencoded/form-data).
export function applyEnvironment(snapshot, vars) {
  const body = snapshot.body ?? { type: 'none' }
  return {
    ...snapshot,
    url: resolveText(snapshot.url, vars),
    params: resolveRows(snapshot.params, vars),
    headers: resolveRows(snapshot.headers, vars),
    auth: resolveAuth(snapshot.auth, vars),
    body: {
      ...body,
      json: body.type === 'json' ? resolveText(body.json, vars) : body.json,
      text: body.type === 'text' ? resolveText(body.text, vars) : body.text,
      form: body.type === 'form-data' ? resolveRows(body.form, vars) : body.form,
      urlencoded: body.type === 'urlencoded' ? resolveRows(body.urlencoded, vars) : body.urlencoded
    }
  }
}

// Порог длины значения секрета для маскирования: короткие значения чаще дают
// ложные совпадения по снимку, чем являются реальными секретами (design.md D3).
export const MIN_SECRET_MASK_LENGTH = 4

// Пары «значение → {{ключ}}» для маскирования: secret-переменные (включённость
// не важна — флаг про чувствительность значения), непустые, не короче порога.
// Длинные первыми, чтобы секрет-подстрока не заменился более коротким (design.md D3).
function secretReplacements(variables) {
  const out = []
  for (const variable of variables ?? []) {
    const key = String(variable?.key ?? '')
    const value = String(variable?.value ?? '')
    if (variable?.secret !== true || key === '' || value.length < MIN_SECRET_MASK_LENGTH) continue
    out.push([value, `{{${key}}}`])
  }
  return out.sort((a, b) => b[0].length - a[0].length)
}

function maskText(text, replacements) {
  let result = String(text ?? '')
  for (const [value, placeholder] of replacements) {
    if (result.includes(value)) result = result.split(value).join(placeholder)
  }
  return result
}

function maskRows(rows, replacements) {
  return (rows ?? []).map((row) => ({
    ...row,
    key: maskText(row.key, replacements),
    value: maskText(row.value, replacements)
  }))
}

function maskAuth(auth, replacements) {
  const source = auth ?? { type: 'none' }
  return {
    ...source,
    token: maskText(source.token, replacements),
    username: maskText(source.username, replacements),
    password: maskText(source.password, replacements),
    key: maskText(source.key, replacements),
    value: maskText(source.value, replacements)
  }
}

// Маскирование снимка перед экспортом (curl/сниппеты/Hurl/MCP export_curl):
// вхождения значений secret-переменных заменяются на {{ключ}} — обратная операция
// к applyEnvironment, зеркальная по покрытию полей. Без кандидатов снимок
// возвращается как есть; генераторы остаются чистыми по снимку — маскирование
// выполняет call-site до генерации (design.md D1/D4).
export function maskSecrets(snapshot, variables) {
  const replacements = secretReplacements(variables)
  if (!replacements.length) return snapshot
  const body = snapshot.body ?? { type: 'none' }
  return {
    ...snapshot,
    url: maskText(snapshot.url, replacements),
    params: maskRows(snapshot.params, replacements),
    headers: maskRows(snapshot.headers, replacements),
    auth: maskAuth(snapshot.auth, replacements),
    body: {
      ...body,
      json: body.type === 'json' ? maskText(body.json, replacements) : body.json,
      text: body.type === 'text' ? maskText(body.text, replacements) : body.text,
      form: body.type === 'form-data' ? maskRows(body.form, replacements) : body.form,
      urlencoded: body.type === 'urlencoded' ? maskRows(body.urlencoded, replacements) : body.urlencoded
    }
  }
}
