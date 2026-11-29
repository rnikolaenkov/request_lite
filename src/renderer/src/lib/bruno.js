// Импорт коллекции Bruno (.bru) — чистый модуль без зависимостей (smoke в Node).
// parseBrunoCollection({name, files}) → {name, requests[], environments[]} в форме
// записей хранилища: подпапки → префиксы «Folder / Req» (в каждой папке — запросы
// по meta.seq, затем подпапки по алфавиту), тела по body-блокам (json/text/xml/
// form/multipart; graphql → none), auth bearer/basic/apikey без наследования,
// env-файлы → окружения, vars:secret → disabled-строки без значений.
// Переменные {{var}} переносятся литерально.

let nextId = 1

function makeRow(key, value, disabled) {
  return { id: `br-row-${nextId++}`, key: String(key ?? ''), value: String(value ?? ''), enabled: !disabled }
}

const HTTP_METHODS = new Set(['get', 'post', 'put', 'delete', 'patch', 'options', 'head', 'trace', 'connect'])

// --- Сканер блоков: «имя { … }» / «имя [ … ]» с подсчётом глубины скобок ---
// Тела body:json/body:graphql содержат сырые фигурные скобки, а аннотации
// @description('''…''') — многострочные строковые литералы, поэтому скобки
// считаются вне строковых литералов (''',''' переживают конец строки, одиночные
// кавычки — нет: обрезанные значения не «съедают» остаток файла).

// Возвращает позицию закрывающей скобки блока в строке (-1 — блок ещё открыт).
// state.depth — уровень вложенности блока (1 сразу после открывающей строки),
// state.quote — активная строка (''' переживает конец строки, одиночные кавычки — нет).
function scanBlockLine(line, open, close, state) {
  let i = 0
  while (i < line.length) {
    const ch = line[i]
    if (state.quote === "'''") {
      if (line.startsWith("'''", i)) {
        state.quote = null
        i += 3
        continue
      }
      i += 1
      continue
    }
    if (state.quote) {
      if (ch === '\\') {
        i += 2
        continue
      }
      if (ch === state.quote) state.quote = null
      i += 1
      continue
    }
    if (line.startsWith("'''", i)) {
      state.quote = "'''"
      i += 3
      continue
    }
    if (ch === "'" || ch === '"') {
      state.quote = ch
      i += 1
      continue
    }
    if (ch === open) {
      state.depth += 1
      i += 1
      continue
    }
    if (ch === close) {
      state.depth -= 1
      if (state.depth === 0) return i
      i += 1
      continue
    }
    i += 1
  }
  if (state.quote && state.quote !== "'''") state.quote = null // не переживают конец строки
  return -1
}

// Текст файла → [{name, open, lines}]. Незакрытый блок (обрезанный файл) отдаётся как есть.
function extractBlocks(text) {
  const lines = String(text ?? '').split(/\r?\n/)
  const blocks = []
  let current = null
  const state = { quote: null, depth: 0 }
  for (const line of lines) {
    if (current === null) {
      const m = line.match(/^\s*([a-zA-Z][\w]*(?::[-\w]+)*)\s*([{[])\s*$/)
      if (m) {
        current = { name: m[1], open: m[2], lines: [] }
        state.quote = null
        state.depth = 1
      }
      continue
    }
    const close = current.open === '{' ? '}' : ']'
    const closedAt = scanBlockLine(line, current.open, close, state)
    if (closedAt >= 0) {
      if (closedAt > 0) current.lines.push(line.slice(0, closedAt).trimEnd())
      blocks.push(current)
      current = null
      continue
    }
    current.lines.push(line)
  }
  if (current) blocks.push(current)
  return blocks
}

// --- Строки блоков → пары key/value ---

function isNoiseLine(trimmed) {
  return !trimmed || trimmed.startsWith('@') || trimmed.startsWith('#') || trimmed.startsWith('//')
}

// Строка → {key, value, disabled}. `~key` — отключённое поле; строка без «:» —
// имя без значения (списки vars:secret, завершающая запятая допустима).
function parseRowLine(trimmed) {
  let disabled = false
  if (trimmed.startsWith('~')) {
    disabled = true
    trimmed = trimmed.slice(1).trim()
  }
  const idx = trimmed.indexOf(':')
  if (idx === -1) return { key: trimmed.replace(/,$/, '').trim(), value: '', disabled }
  return { key: trimmed.slice(0, idx).trim(), value: trimmed.slice(idx + 1).trim(), disabled }
}

function parseRows(lines) {
  const rows = []
  for (const raw of lines) {
    const trimmed = String(raw ?? '').trim()
    if (isNoiseLine(trimmed)) continue
    const { key, value, disabled } = parseRowLine(trimmed)
    if (key) rows.push({ key, value, disabled })
  }
  return rows
}

function rowsOfBlock(block) {
  return block ? parseRows(block.lines).map((r) => makeRow(r.key, r.value, r.disabled)) : []
}

// Сырой текст блока тела — как есть (JSON/текст не валидируются и не фильтруются).
function rawText(block) {
  return block ? block.lines.join('\n').trim() : ''
}

function rowValue(rows, key) {
  const row = rows.find((r) => r.key === key)
  return row ? row.value : ''
}

// --- meta ---

function parseMeta(blocks) {
  const metaBlock = blocks.find((b) => b.name === 'meta')
  if (!metaBlock) return { name: '', type: 'http', seq: undefined }
  const rows = parseRows(metaBlock.lines)
  const seqRaw = rowValue(rows, 'seq')
  return {
    name: rowValue(rows, 'name'),
    type: rowValue(rows, 'type') || 'http',
    seq: /^\d+$/.test(seqRaw) ? Number(seqRaw) : undefined
  }
}

// --- Тела: режим из строки body: блока метода, иначе — вывод по первому body-блоку ---
// Имена блоков нормализуются: body:form ≡ body:form-urlencoded, body:multipartForm ≡
// body:multipart-form; body:graphql:vars — переменные graphql-запроса (тело none).

function bodySuffix(name) {
  return name.slice('body:'.length).toLowerCase().replace(/[-_\s]/g, '')
}

function buildBody(blocks, methodBodyMode) {
  const bodyBlocks = blocks.filter((b) => b.name.startsWith('body:'))
  let mode = String(methodBodyMode ?? '').toLowerCase().replace(/[-_\s]/g, '')
  if (!mode && bodyBlocks.length) mode = bodySuffix(bodyBlocks[0].name)

  const empty = { type: 'none', json: '', form: [], urlencoded: [], text: '' }
  switch (mode) {
    case 'json': {
      const block = bodyBlocks.find((b) => bodySuffix(b.name) === 'json')
      return { ...empty, type: 'json', json: rawText(block) }
    }
    case 'text':
    case 'xml': {
      const block = bodyBlocks.find((b) => bodySuffix(b.name) === mode)
      return { ...empty, type: 'text', text: rawText(block) }
    }
    case 'form':
    case 'formurlencoded': {
      const block =
        bodyBlocks.find((b) => bodySuffix(b.name) === 'formurlencoded') ??
        bodyBlocks.find((b) => bodySuffix(b.name) === 'form')
      return { ...empty, type: 'urlencoded', urlencoded: rowsOfBlock(block) }
    }
    case 'multipartform':
    case 'formdata': {
      const block =
        bodyBlocks.find((b) => bodySuffix(b.name) === 'multipartform') ??
        bodyBlocks.find((b) => bodySuffix(b.name) === 'formdata')
      return { ...empty, type: 'form-data', form: rowsOfBlock(block) }
    }
    default:
      return { ...empty } // none, graphql и неизвестное — тело none
  }
}

// --- Авторизация: bearer/basic/apikey; digest/oauth2 и прочие — none ---
// Режим: строка auth: в блоке метода приоритетнее mode: в блоке auth. Наследования
// от коллекции/папки нет — каждый запрос импортируется со своей auth или none.

function buildAuth(blocks, methodAuthMode) {
  const authBlock = blocks.find((b) => b.name === 'auth')
  const mode = (methodAuthMode || (authBlock ? rowValue(parseRows(authBlock.lines), 'mode') : '')).toLowerCase()
  if (!mode || mode === 'none') return { type: 'none' }
  if (mode === 'bearer') {
    const block = blocks.find((b) => b.name === 'auth:bearer')
    return { type: 'bearer', token: block ? rowValue(parseRows(block.lines), 'token') : '' }
  }
  if (mode === 'basic') {
    const rows = parseRows(blocks.find((b) => b.name === 'auth:basic')?.lines ?? [])
    return { type: 'basic', username: rowValue(rows, 'username'), password: rowValue(rows, 'password') }
  }
  if (mode === 'apikey') {
    const rows = parseRows(blocks.find((b) => b.name === 'auth:apikey')?.lines ?? [])
    return {
      type: 'apikey',
      key: rowValue(rows, 'key'),
      value: rowValue(rows, 'value'),
      placement: rowValue(rows, 'placement').toLowerCase() === 'queryparams' ? 'query' : 'header'
    }
  }
  return { type: 'none' }
}

// --- Запрос из .bru-файла ---

function parseRequestFile(content, path) {
  const blocks = extractBlocks(content)
  const methodBlock = blocks.find((b) => HTTP_METHODS.has(b.name))
  if (!methodBlock) {
    throw new Error(`Файл не является запросом Bruno (нет блока метода): ${path}`)
  }
  return { meta: parseMeta(blocks), methodBlock, blocks }
}

function buildRequest(meta, methodBlock, blocks, fallbackName) {
  const rows = parseRows(methodBlock.lines)
  const rawName = meta.name.trim() || fallbackName
  return {
    id: `br-req-${nextId++}`,
    name: rawName,
    method: methodBlock.name.toUpperCase(),
    url: rowValue(rows, 'url'),
    params: rowsOfBlock(blocks.find((b) => b.name === 'params:query')),
    headers: rowsOfBlock(blocks.find((b) => b.name === 'headers')),
    body: meta.type.toLowerCase() === 'graphql' ? { type: 'none', json: '', form: [], urlencoded: [], text: '' } : buildBody(blocks, rowValue(rows, 'body')),
    auth: buildAuth(blocks, rowValue(rows, 'auth')),
    sslVerify: true,
    locked: false
  }
}

// --- Порядок обхода: в каждой папке запросы по meta.seq (без seq — по имени файла),
// затем подпапки по алфавиту. readdir-порядок не гарантирован — фиксируем детерминизм. ---

function orderRequests(parsed) {
  const byDir = new Map()
  for (const item of parsed) {
    const dir = item.path.includes('/') ? item.path.slice(0, item.path.lastIndexOf('/')) : ''
    if (!byDir.has(dir)) byDir.set(dir, [])
    byDir.get(dir).push(item)
  }
  const out = []
  const visit = (dir) => {
    out.push(
      ...[...(byDir.get(dir) ?? [])].sort((a, b) => {
        const sa = a.file.meta.seq ?? Number.POSITIVE_INFINITY
        const sb = b.file.meta.seq ?? Number.POSITIVE_INFINITY
        return sa !== sb ? sa - sb : a.base < b.base ? -1 : a.base > b.base ? 1 : 0
      })
    )
    const children = [...byDir.keys()]
      .filter((d) => {
        const prefix = dir ? `${dir}/` : ''
        return d !== dir && d.startsWith(prefix) && !d.slice(prefix.length).includes('/')
      })
      .sort()
    for (const child of children) visit(child)
  }
  visit('')
  return out
}

// Разбор коллекции Bruno: {name (имя каталога), files: [{path, content}]} (пути —
// относительные, «/»-разделитель) → {name, requests, environments}. Бросает Error
// с понятным сообщением (имя файла при ошибке разбора — по спеке).
export function parseBrunoCollection({ name, files }) {
  if (!Array.isArray(files)) throw new Error('Ожидается массив файлов коллекции Bruno')
  const dirName = String(name ?? '').trim()

  // bruno.json: имя коллекции; повреждённый файл — ошибка с указанием файла.
  const manifestFile = files.find((f) => f?.path === 'bruno.json')
  let manifestName = ''
  if (manifestFile) {
    let manifest
    try {
      manifest = JSON.parse(String(manifestFile.content ?? ''))
    } catch (err) {
      throw new Error(`bruno.json повреждён (не корректный JSON): ${err.message}`)
    }
    if (manifest && typeof manifest.name === 'string') manifestName = manifest.name.trim()
  }
  const projectName = manifestName || dirName
  if (!projectName) throw new Error('Не удалось определить имя коллекции Bruno')

  // Разделение: env-файлы → окружения; folder.bru — не запрос, пропускается.
  const envFiles = []
  const requestSources = []
  for (const f of files) {
    const path = String(f?.path ?? '')
    if (!path.endsWith('.bru') || !f) continue
    const base = path.split('/').pop().slice(0, -'.bru'.length)
    if (path.startsWith('environments/')) {
      envFiles.push({ path, base, content: String(f.content ?? '') })
      continue
    }
    if (base === 'folder') continue // folder.bru — метаданные папки
    requestSources.push({ path, base, content: String(f.content ?? '') })
  }

  const parsed = requestSources.map((f) => ({ ...f, file: parseRequestFile(f.content, f.path) }))
  if (!parsed.length) {
    throw new Error('Не похоже на коллекцию Bruno: в каталоге нет .bru-файлов с запросами')
  }

  const requests = orderRequests(parsed).map((item) => {
    const dir = item.path.includes('/') ? item.path.slice(0, item.path.lastIndexOf('/')) : ''
    const folder = dir.split('/').join(' / ')
    const record = buildRequest(item.file.meta, item.file.methodBlock, item.file.blocks, item.base)
    record.name = folder ? `${folder} / ${record.name}` : record.name
    return record
  })

  // Окружения: упорядочены по имени файла; vars — переменные, vars:secret — только
  // имена (Bruno не хранит значения секретов в файле) → disabled-строки без значений.
  envFiles.sort((a, b) => (a.base < b.base ? -1 : a.base > b.base ? 1 : 0))
  const environments = envFiles.map((f) => {
    const blocks = extractBlocks(f.content)
    const variables = []
    for (const block of blocks) {
      if (block.name === 'vars') {
        variables.push(...parseRows(block.lines).map((r) => makeRow(r.key, r.value, r.disabled)))
      } else if (block.name === 'vars:secret') {
        variables.push(...parseRows(block.lines).map((r) => makeRow(r.key, '', true)))
      }
    }
    return { name: f.base, variables }
  })

  return { name: projectName, requests, environments }
}
