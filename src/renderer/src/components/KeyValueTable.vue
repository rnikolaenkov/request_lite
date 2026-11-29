<script setup>
// KV-таблица «галочка — ключ — значение — удалить» для Params/Headers/form-data/urlencoded.
// Автодобавляет пустую строку при вводе в последнюю — как в Postman.
// Режим secretToggle (диалог окружений): дополнительный 🔑-переключатель строки —
// флаг «секрет» маскирует значение в экспортах; в остальных таблицах поле не создаётся.
// Режим fileToggle (form-data вкладки запроса): 📎-переключатель типа строки —
// файловая строка хранит в value путь к файлу (выбор через диалог main), содержимое
// файла никогда не попадает в снимок; в остальных таблицах поле type не создаётся.
const props = defineProps({
  rows: { type: Array, required: true },
  keyPlaceholder: { type: String, default: 'Ключ' },
  valuePlaceholder: { type: String, default: 'Значение' },
  secretToggle: { type: Boolean, default: false },
  fileToggle: { type: Boolean, default: false }
})
const emit = defineEmits(['update:rows'])

let nextLocalId = 1
function makeRow() {
  return {
    id: `kv-${nextLocalId++}`,
    key: '',
    value: '',
    enabled: true,
    ...(props.secretToggle ? { secret: false } : {})
  }
}

function updateRow(id, patch) {
  let next = props.rows.map((row) => (row.id === id ? { ...row, ...patch } : row))
  const edited = next.find((row) => row.id === id)
  const last = next[next.length - 1]
  // Ввод в последнюю строку порождает новую пустую снизу.
  if ((patch.key !== undefined || patch.value !== undefined) && edited && edited === last) {
    if (edited.key !== '' || edited.value !== '') next = [...next, makeRow()]
  }
  emit('update:rows', next)
}

// 📎: файловая строка ↔ текстовая. Текстовые строки поля type не имеют
// (обратная совместимость со старым JSON); при возврате в текст путь сбрасывается.
function toggleType(id) {
  const row = props.rows.find((r) => r.id === id)
  if (!row) return
  updateRow(id, row.type === 'file' ? { type: undefined, value: '' } : { type: 'file' })
}

// Выбор файла для файловой строки: нативный диалог в main. Отмена диалога не меняет строку.
async function pickFileFor(id) {
  const result = await window.api.http.pickFile()
  if (result?.canceled || !result?.path) return
  updateRow(id, { value: result.path })
}

function removeRow(id) {
  emit('update:rows', props.rows.filter((row) => row.id !== id))
}
</script>

<template>
  <div class="kv-table">
    <div
      v-for="row in rows"
      :key="row.id"
      class="kv-row"
      :class="{ disabled: !row.enabled, 'with-secret': secretToggle, 'with-file': fileToggle }"
    >
      <input
        type="checkbox"
        class="kv-check"
        :checked="row.enabled"
        :aria-label="`Включить ${row.key || 'строку'}`"
        @change="updateRow(row.id, { enabled: $event.target.checked })"
      />
      <button
        v-if="secretToggle"
        type="button"
        class="btn-icon kv-secret"
        :class="{ active: row.secret }"
        :title="row.secret ? 'Секретная: значение маскируется в экспорте' : 'Пометить секретной'"
        :aria-label="`Секретная ${row.key || 'строка'}`"
        @click="updateRow(row.id, { secret: !row.secret })"
      >
        🔑
      </button>
      <button
        v-if="fileToggle"
        type="button"
        class="btn-icon kv-file-toggle"
        :class="{ active: row.type === 'file' }"
        :title="row.type === 'file' ? 'Файловая часть: путь в значении' : 'Сделать файловой частью'"
        :aria-label="`Файловая часть ${row.key || 'строка'}`"
        @click="toggleType(row.id)"
      >
        📎
      </button>
      <input
        class="kv-key"
        type="text"
        :placeholder="keyPlaceholder"
        :value="row.key"
        spellcheck="false"
        @input="updateRow(row.id, { key: $event.target.value })"
      />
      <button
        v-if="fileToggle && row.type === 'file'"
        type="button"
        class="kv-file-value"
        :title="row.value || 'Выбрать файл…'"
        :aria-label="`Выбрать файл для ${row.key || 'строки'}`"
        @click="pickFileFor(row.id)"
      >
        {{ row.value || 'Выбрать файл…' }}
      </button>
      <input
        v-else
        class="kv-value"
        type="text"
        :placeholder="valuePlaceholder"
        :value="row.value"
        spellcheck="false"
        @input="updateRow(row.id, { value: $event.target.value })"
      />
      <button
        class="btn-icon btn-icon-danger kv-remove"
        title="Удалить строку"
        aria-label="Удалить строку"
        @click="removeRow(row.id)"
      >
        ×
      </button>
    </div>
    <p v-if="!rows.length" class="kv-empty">Строк нет — введите ключ, чтобы добавить</p>
  </div>
</template>
