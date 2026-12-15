import {
  PROJECTS_KEY,
  type ProjectsState,
  adjustProject,
  createProject,
  deleteProject,
  elapsedOf,
  readProjects,
  resetProject,
  selectProject,
  startProject,
  stopProject,
  writeProjects,
} from '~/utils/projects'

/** Project state shared by the UI, the agent tools and `window.tasklancer`. */
export const useProjectsState = () =>
  useState<ProjectsState>('projects', () => ({ activeProjectId: null, projects: [] }))

export function useProjects() {
  const state = useProjectsState()
  const ready = ref(false)
  const now = ref(Date.now())

  const activeProject = computed(
    () =>
      state.value.projects.find((project) => project.id === state.value.activeProjectId) ?? null,
  )
  const isRunning = computed(() => activeProject.value?.startDate != null)
  const elapsedTime = computed(() =>
    activeProject.value ? elapsedOf(activeProject.value, now.value) : 0,
  )

  function load() {
    try {
      state.value = readProjects(localStorage)
      // Move a pre-projects timer into storage once, so it is not migrated again.
      if (localStorage.getItem(PROJECTS_KEY) === null && state.value.projects.length > 0) {
        writeProjects(localStorage, state.value)
      }
    } catch {
      toast.error('Projects could not be loaded. Browser storage may be unavailable.')
    }
  }

  /** Applies a change to the latest stored state and saves it. Returns false if it failed. */
  function commit(change: (current: ProjectsState, at: number) => ProjectsState): boolean {
    try {
      const at = Date.now()
      now.value = at
      state.value = writeProjects(localStorage, change(readProjects(localStorage), at))
      return true
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the project.')
      return false
    }
  }

  const requireActive = () => {
    if (!activeProject.value) throw new Error('Create a project first.')
    return activeProject.value.id
  }

  const create = (name: string) =>
    commit((current) => createProject(current, name, crypto.randomUUID()))
  const select = (id: string) => commit((current) => selectProject(current, id))
  const remove = (id: string) => commit((current) => deleteProject(current, id))
  const toggle = () =>
    commit((current, at) =>
      isRunning.value
        ? stopProject(current, requireActive(), at)
        : startProject(current, requireActive(), at),
    )
  const reset = () => commit((current) => resetProject(current, requireActive()))
  const adjust = (delta: number) =>
    commit((current, at) => adjustProject(current, requireActive(), delta, at))

  // Wake exactly when the shown second rolls over. A free-running 1s interval lags the real
  // time by up to a second, so stopping would jump the clock forward to the saved value.
  let tickTimer: ReturnType<typeof setTimeout> | undefined
  function tick() {
    clearTimeout(tickTimer)
    now.value = Date.now()
    const project = activeProject.value
    if (project?.startDate == null) return
    tickTimer = setTimeout(tick, 1000 - (elapsedOf(project, now.value) % 1000))
  }
  watch(activeProject, tick)
  onScopeDispose(() => {
    clearTimeout(tickTimer)
  })

  onMounted(() => {
    load()
    ready.value = true
    tick()
  })

  // Keep other tabs in sync. Without a target, this is a no-op during SSR.
  useEventListener('storage', (event: StorageEvent) => {
    if (event.key === PROJECTS_KEY || event.key === null) load()
  })

  return {
    projects: computed(() => state.value.projects),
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
  }
}
