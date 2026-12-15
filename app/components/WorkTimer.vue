<script lang="ts" setup>
import {
  ChevronDownIcon,
  LoaderPinwheelIcon,
  MinusIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-vue-next'

import { formatDuration, parseDuration } from '~/utils/projects'

const {
  projects,
  activeProject,
  isRunning,
  elapsedTime,
  ready,
  create,
  select,
  remove,
  toggle,
  reset,
  adjust,
} = useProjects()
useProjectAgentTools()

const totalSeconds = computed(() => Math.floor(elapsedTime.value / 1000))
const formattedHours = computed(() =>
  String(Math.floor(totalSeconds.value / 3600)).padStart(2, '0'),
)
const formattedMinutes = computed(() =>
  String(Math.floor((totalSeconds.value % 3600) / 60)).padStart(2, '0'),
)
const formattedSeconds = computed(() => String(totalSeconds.value % 60).padStart(2, '0'))

const buttonClass = computed(() =>
  isRunning.value
    ? 'bg-red-600 text-red-50 ring-red-800 hover:bg-red-500 active:bg-red-500'
    : 'bg-green-600 text-green-50 ring-green-800 hover:bg-green-500 active:bg-green-500',
)

const newProjectName = ref('')
function createProject() {
  const name = newProjectName.value.trim()
  if (create(name)) {
    newProjectName.value = ''
    toast.success(`Created project "${name}".`)
  }
}

function onSelect(event: Event) {
  select((event.target as HTMLSelectElement).value)
}

function deleteActiveProject() {
  const project = activeProject.value
  if (!project) return
  if (
    !confirm(
      `Delete "${project.name}" and its ${formatDuration(elapsedTime.value)} of tracked time?`,
    )
  )
    return
  if (remove(project.id)) toast.success(`Deleted project "${project.name}".`)
}

const customTimeInput = ref('')
function modifyTimer(sign: 1 | -1) {
  const time = parseDuration(customTimeInput.value)
  if (!time) {
    toast.error('Enter a duration like 4h, 1h 30m, 1.5h, 45m or 2:30.')
    return
  }
  if (adjust(sign * time) && activeProject.value) {
    customTimeInput.value = ''
    const description = formatDuration(time)
    toast.success(
      sign > 0
        ? `Added ${description} to ${activeProject.value.name}.`
        : `Removed ${description} from ${activeProject.value.name}.`,
    )
  }
}
</script>

<template>
  <div class="grid gap-4">
    <ClientOnly>
      <div class="flex flex-wrap items-center gap-2">
        <template v-if="projects.length > 0">
          <label for="active-project" class="sr-only">Project</label>
          <div class="relative">
            <select
              id="active-project"
              :value="activeProject?.id"
              class="block h-11 min-w-44 appearance-none rounded-sm bg-stone-300 pr-10 pl-3 text-lg font-medium text-stone-700 shadow-xs ring-stone-500 transition outline-none focus-visible:ring-2"
              @change="onSelect"
            >
              <option v-for="project in projects" :key="project.id" :value="project.id">
                {{ project.name }}{{ project.startDate != null ? ' (running)' : '' }}
              </option>
            </select>
            <ChevronDownIcon
              aria-hidden="true"
              class="pointer-events-none absolute top-1/2 right-3 size-5 -translate-y-1/2 text-stone-600"
            />
          </div>
          <button
            class="grid size-11 place-items-center rounded-sm bg-stone-300 text-stone-600 shadow-xs ring-stone-500 transition outline-none hover:bg-stone-200 hover:text-stone-500 focus-visible:ring-2 active:bg-stone-200 active:text-stone-500 disabled:pointer-events-none disabled:opacity-50"
            :title="`Delete ${activeProject?.name}`"
            :aria-label="`Delete ${activeProject?.name}`"
            @click="deleteActiveProject"
          >
            <Trash2Icon class="size-5" />
          </button>
        </template>
        <form class="flex gap-2" @submit.prevent="createProject">
          <label for="new-project" class="sr-only">New project name</label>
          <input
            id="new-project"
            v-model="newProjectName"
            type="text"
            placeholder="New project"
            class="h-11 w-44 rounded-sm bg-stone-300 px-3 text-lg font-medium text-stone-700 placeholder-stone-400 shadow-xs ring-stone-500 transition outline-none selection:bg-stone-500 selection:text-stone-100 placeholder:select-none focus-visible:ring-2"
          />
          <button
            type="submit"
            class="h-11 rounded-sm bg-stone-300 px-4 text-lg font-semibold text-stone-600 shadow-xs ring-stone-500 transition outline-none hover:bg-stone-200 hover:text-stone-500 focus-visible:ring-2 active:bg-stone-200 active:text-stone-500 disabled:pointer-events-none disabled:opacity-50"
            :disabled="!newProjectName.trim()"
          >
            Create
          </button>
        </form>
      </div>
      <template #fallback>
        <div class="h-11" />
      </template>
    </ClientOnly>

    <p v-if="ready && !activeProject" class="text-stone-600">
      Create a project to start tracking time.
    </p>

    <div
      v-show="!ready || activeProject"
      class="inline-grid w-fit grid-cols-[max-content_max-content] items-center gap-2"
    >
      <ClientOnly>
        <div class="flex items-baseline font-mono text-5xl font-bold text-stone-800">
          <Transition name="pulse" mode="out-in">
            <span :key="formattedHours" class="will-change-transform">{{ formattedHours }}</span>
          </Transition>
          <span>:</span>
          <Transition name="pulse" mode="out-in">
            <span :key="formattedMinutes" class="will-change-transform">{{
              formattedMinutes
            }}</span>
          </Transition>
          <Transition name="pulse-light" mode="out-in">
            <span
              :key="formattedSeconds"
              class="ml-1 text-xl text-stone-500 opacity-80 will-change-transform"
            >
              {{ formattedSeconds }}
            </span>
          </Transition>
        </div>

        <template #fallback>
          <span class="flex items-baseline font-mono text-5xl font-bold text-stone-800">
            <span class="will-change-transform">--</span>
            <span>:</span>
            <span class="will-change-transform">--</span>
            <span class="ml-1 text-xl text-stone-500 opacity-80 will-change-transform">--</span>
          </span>
        </template>
      </ClientOnly>
      <div class="flex gap-2">
        <ClientOnly>
          <button
            :class="buttonClass"
            class="grid items-center justify-center rounded-sm px-6 py-2 text-lg font-semibold shadow-xs transition outline-none focus-visible:ring-2"
            @click="toggle"
          >
            <span class="col-start-1 row-start-1" :class="{ invisible: isRunning }">Start</span>
            <span class="col-start-1 row-start-1" :class="{ invisible: !isRunning }">Stop</span>
          </button>

          <template #fallback>
            <button
              class="grid items-center justify-center rounded-sm bg-stone-300 px-6 py-2 text-lg font-semibold text-stone-600 shadow-xs transition outline-none focus-visible:ring-2"
              disabled
            >
              <span class="col-start-1 row-start-1 flex animate-spin items-center justify-center">
                <LoaderPinwheelIcon />
              </span>
              <span class="invisible col-start-1 row-start-1">Start</span>
            </button>
          </template>
        </ClientOnly>
        <button
          class="rounded-sm bg-stone-300 px-4 px-6 py-2 text-lg font-semibold text-stone-600 shadow-xs ring-stone-500 transition outline-none hover:bg-stone-200 hover:text-stone-500 focus-visible:ring-2 active:bg-stone-200 active:text-stone-500 disabled:pointer-events-none disabled:opacity-50"
          @click="reset"
        >
          Reset
        </button>
      </div>
      <form class="contents" @submit.prevent="modifyTimer(1)">
        <label for="modify-timer" class="sr-only">Time to add or remove</label>
        <input
          id="modify-timer"
          v-model="customTimeInput"
          type="text"
          placeholder="e.g. 4h or 1h 30m"
          class="w-full max-w-44 min-w-16 self-stretch rounded-sm bg-stone-300 px-3 py-2 text-lg font-medium text-stone-700 placeholder-stone-400 shadow-xs ring-stone-500 transition outline-none selection:bg-stone-500 selection:text-stone-100 placeholder:select-none focus-visible:ring-2"
        />
      </form>
      <div class="flex w-fit rounded shadow-xs">
        <button
          class="peer z-10 rounded-l-sm bg-stone-300 p-2.5 text-stone-600 ring-stone-500 transition outline-none hover:bg-stone-200 hover:text-stone-500 focus-visible:ring-2 active:bg-stone-200 active:text-stone-500 disabled:pointer-events-none disabled:opacity-50"
          title="Add time"
          aria-label="Add time"
          :disabled="customTimeInput.trim().length === 0"
          @click="modifyTimer(1)"
        >
          <PlusIcon />
        </button>
        <span class="w-0.5 bg-stone-400/80 transition peer-disabled:opacity-50" />
        <button
          class="peer z-10 rounded-r-sm bg-stone-300 p-2.5 text-stone-600 ring-stone-500 transition outline-none hover:bg-stone-200 hover:text-stone-500 focus-visible:ring-2 active:bg-stone-200 active:text-stone-500 disabled:pointer-events-none disabled:opacity-50"
          title="Remove time"
          aria-label="Remove time"
          :disabled="customTimeInput.trim().length === 0"
          @click="modifyTimer(-1)"
        >
          <MinusIcon />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
@keyframes pulse {
  0% {
    transform: scale(1.1);
  }
  100% {
    transform: scale(1);
  }
}

@keyframes pulse-light {
  0% {
    transform: scale(1.15);
    opacity: 1;
  }
  15% {
    opacity: 1;
  }
  100% {
    transform: scale(1);
    opacity: 0.8;
  }
}

.pulse-enter-active {
  animation: pulse 0.5s ease-out;
}
.pulse-light-enter-active {
  animation: pulse-light 0.5s ease-out;
}

.pulse-leave-active,
.pulse-light-leave-active {
  transition: none;
}
</style>
