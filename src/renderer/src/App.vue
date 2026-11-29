<script setup>
import { onMounted, provide, ref } from 'vue'
import { parseCollection } from './lib/postman.js'
import { parseBrunoCollection } from './lib/bruno.js'
import { generateHurlFile } from './lib/hurl.js'
import { maskSecrets } from './lib/variables.js'
import { useEnvironmentsStore } from './stores/environments.js'
import { useMocksStore } from './stores/mocks.js'
import { useProjectsStore } from './stores/projects.js'
import { useRequestsStore } from './stores/requests.js'
import { useTabsStore } from './stores/tabs.js'
import { useUiStore } from './stores/ui.js'
import Toolbar from './components/Toolbar.vue'
import Sidebar from './components/Sidebar.vue'
import RequestTabs from './components/RequestTabs.vue'
import RequestEditor from './components/RequestEditor.vue'
import ResponseView from './components/ResponseView.vue'
import MockPanel from './components/MockPanel.vue'
import AppDialog from './components/AppDialog.vue'
import CurlImportDialog from './components/CurlImportDialog.vue'
import AboutDialog from './components/AboutDialog.vue'
import SettingsPage from './components/SettingsPage.vue'

const projects = useProjectsStore()
const requests = useRequestsStore()
const tabs = useTabsStore()
const environments = useEnvironmentsStore()
const mocks = useMocksStore()
const ui = useUiStore()
const dialog = ref(null)
const curlImportVisible = ref(false)
const aboutVisible = ref(false)
const settingsVisible = ref(false)

// Импорт коллекции Postman: file picker → парсинг → bulk-импорт в новый проект.
async function importPostman() {
  const picked = await window.api.postman.pickAndRead()
  if (!picked.ok) {
    if (picked.error) {
      await alertImport(picked.error)
    }
    return // отмена выбора файла — ничего не делаем
  }
  let parsed
  try {
    parsed = parseCollection(picked.content)
  } catch (err) {
    await alertImport(err?.message ?? 'Не удалось разобрать файл')
    return
  }
  await projects.importCollection({ name: parsed.name, requests: parsed.requests, variables: parsed.variables })
  await environments.load(projects.activeProjectId)
}

// Подача ошибки импорта (чтение/разбор) — общая для Postman и Bruno.
async function alertImport(message) {
  await dialog.value.alert({ title: 'Импорт коллекции', message })
}

// Импорт коллекции Bruno: выбор каталога (чтение в main) → парсинг → bulk-импорт.
async function importBruno() {
  const picked = await window.api.bruno.pickAndRead()
  if (!picked.ok) {
    if (picked.error) {
      await alertImport(picked.error)
    }
    return // отмена выбора каталога — ничего не делаем
  }
  let parsed
  try {
    parsed = parseBrunoCollection({ name: picked.name, files: picked.files })
  } catch (err) {
    await alertImport(err?.message ?? 'Не удалось разобрать коллекцию')
    return
  }
  await projects.importCollection({ name: parsed.name, requests: parsed.requests, environments: parsed.environments })
  await environments.load(projects.activeProjectId)
}

// Экспорт коллекции активного проекта в .hurl: снимки запросов → генерация → save-диалог.
// Снимки маскируются секретами активного окружения (design.md D4) — .hurl часто
// уезжает в CI-репозиторий. Пустой проект валиден (файл только с шапкой); отмена диалога — тишина.
async function exportHurl() {
  const project = projects.activeProject
  if (!project) return
  let content
  try {
    await requests.load(project.id)
    const activeVars = environments.items.find((e) => e.id === environments.activeId)?.variables
    content = generateHurlFile({
      name: project.name,
      requests: requests.items.map((request) => maskSecrets(request, activeVars))
    })
  } catch (err) {
    await dialog.value.alert({ title: 'Экспорт коллекции в Hurl', message: err?.message ?? 'Не удалось прочитать запросы проекта' })
    return
  }
  const saved = await window.api.export.saveHurl({ name: project.name, content })
  if (!saved.ok && saved.error) {
    await dialog.value.alert({ title: 'Экспорт коллекции в Hurl', message: saved.error })
  }
}

// Диалог доступен вложенным компонентам (переименование/удаление проектов в сайдбаре).
provide('dialog', dialog)

onMounted(async () => {
  tabs.openStartTab()
  await projects.load()
  // Мок-проекты и статус слушателя — лёгкие чтения: грузим при старте,
  // чтобы вкладка «Мок-сервер» была готова к первому переключению.
  mocks.load()
  mocks.refreshStatus()
  window.api?.onMenu((action) => {
    if (action === 'new-project') newProject()
    if (action === 'save-request') tabs.saveActiveViaDialog(dialog.value)
    if (action === 'import-curl') curlImportVisible.value = true
    if (action === 'import-postman') importPostman()
    if (action === 'import-bruno') importBruno()
    if (action === 'export-hurl') exportHurl()
    if (action === 'settings') settingsVisible.value = true
    if (action === 'about') aboutVisible.value = true
  })
})

async function newProject() {
  const name = await dialog.value.prompt({
    title: 'Новый проект',
    label: 'Имя проекта',
    value: '',
    confirmText: 'Создать'
  })
  if (name === null) return
  await projects.create(name)
}

async function newMockProject() {
  const name = await dialog.value.prompt({
    title: 'Новый мок-проект',
    label: 'Имя мок-проекта',
    value: '',
    confirmText: 'Создать'
  })
  if (name === null) return
  try {
    await mocks.create(name)
  } catch (error) {
    await dialog.value.alert({ title: 'Новый мок-проект', message: error?.message ?? 'Не удалось создать мок-проект' })
  }
}
</script>

<template>
  <div class="app">
    <Toolbar />
    <div class="app-main">
      <Sidebar @new-project="newProject" @new-mock-project="newMockProject" />
      <main class="editor-area">
        <template v-if="ui.view === 'requests'">
          <RequestTabs />
          <RequestEditor />
          <ResponseView />
        </template>
        <MockPanel v-else />
      </main>
    </div>
    <AppDialog ref="dialog" />
    <CurlImportDialog :visible="curlImportVisible" @close="curlImportVisible = false" />
    <AboutDialog :visible="aboutVisible" @close="aboutVisible = false" />
    <SettingsPage :visible="settingsVisible" @close="settingsVisible = false" />
  </div>
</template>
