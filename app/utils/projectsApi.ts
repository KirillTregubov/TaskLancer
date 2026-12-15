import {
  type Project,
  type ProjectsState,
  adjustProject,
  createProject,
  elapsedOf,
  formatDuration,
  parseDuration,
  readProjects,
  selectProject,
  startProject,
  stopProject,
  writeProjects,
} from './projects'

/** A project as reported to agents and scripts: plain values, no internal timestamps. */
export type ProjectSummary = {
  id: string
  name: string
  trackedMs: number
  tracked: string
  running: boolean
  selected: boolean
}

export type ProjectsApi = {
  list: () => ProjectSummary[]
  get: (project: string) => ProjectSummary
  create: (name: string) => ProjectSummary
  select: (project: string) => ProjectSummary
  addTime: (project: string, duration: string | number) => ProjectSummary
  removeTime: (project: string, duration: string | number) => ProjectSummary
  start: (project: string) => ProjectSummary
  stop: (project: string) => ProjectSummary
}

export type ProjectsApiOptions = {
  storage: Pick<Storage, 'getItem' | 'setItem'>
  now?: () => number
  newId?: () => string
  /**
   * Called after every change with the saved state, so the UI can re-render, and a short
   * past-tense description such as 'added 4 hours to Pollution Reporter'.
   */
  onChange?: (state: ProjectsState, message: string) => void
}

function summarize(state: ProjectsState, project: Project, now: number): ProjectSummary {
  const trackedMs = elapsedOf(project, now)
  return {
    id: project.id,
    name: project.name,
    trackedMs,
    tracked: formatDuration(trackedMs),
    running: project.startDate !== null,
    selected: state.activeProjectId === project.id,
  }
}

/** Finds a project by id, or by name ignoring case and surrounding whitespace. */
export function findProject(state: ProjectsState, reference: string): Project {
  const wanted = reference.trim()
  const project =
    state.projects.find((entry) => entry.id === wanted) ??
    state.projects.find((entry) => entry.name.toLowerCase() === wanted.toLowerCase())
  if (project) return project
  const names = state.projects.map((entry) => `"${entry.name}"`).join(', ')
  throw new Error(
    names
      ? `No project named "${wanted}". Projects: ${names}.`
      : `No project named "${wanted}". There are no projects yet.`,
  )
}

function toMilliseconds(duration: string | number): number {
  if (typeof duration === 'number') {
    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error('Duration in milliseconds must be a positive number.')
    }
    return Math.round(duration)
  }
  const ms = parseDuration(duration)
  if (!ms)
    throw new Error(`Could not read "${duration}" as a duration. Try "4h", "1h 30m" or "2:30".`)
  return ms
}

/**
 * High-level project operations addressed by project name or id. Each call reads the latest
 * stored state, so it stays correct alongside the UI and other tabs.
 */
export function createProjectsApi({
  storage,
  now = Date.now,
  newId = () => crypto.randomUUID(),
  onChange,
}: ProjectsApiOptions): ProjectsApi {
  const read = () => readProjects(storage)

  function change(
    update: (state: ProjectsState, at: number) => { state: ProjectsState; id: string },
    describe: (project: ProjectSummary) => string,
  ): ProjectSummary {
    const at = now()
    const { state, id } = update(read(), at)
    writeProjects(storage, state)
    const project = summarize(state, findProject(state, id), at)
    onChange?.(state, describe(project))
    return project
  }

  const byReference =
    (
      apply: (state: ProjectsState, id: string, at: number) => ProjectsState,
      describe: (project: ProjectSummary) => string,
    ) =>
    (reference: string) =>
      change((state, at) => {
        const { id } = findProject(state, reference)
        return { state: apply(state, id, at), id }
      }, describe)

  const adjustBy = (sign: 1 | -1) => (reference: string, duration: string | number) => {
    const ms = toMilliseconds(duration)
    const amount = formatDuration(ms)
    return byReference(
      (state, id, at) => adjustProject(state, id, sign * ms, at),
      ({ name }) => (sign > 0 ? `added ${amount} to ${name}` : `removed ${amount} from ${name}`),
    )(reference)
  }

  return {
    list() {
      const state = read()
      const at = now()
      return state.projects.map((project) => summarize(state, project, at))
    },
    get(reference) {
      const state = read()
      return summarize(state, findProject(state, reference), now())
    },
    create(name) {
      return change(
        (state) => {
          const id = newId()
          return { state: createProject(state, name, id), id }
        },
        ({ name }) => `created project "${name}"`,
      )
    },
    select: byReference(
      (state, id) => selectProject(state, id),
      ({ name }) => `selected ${name}`,
    ),
    addTime: adjustBy(1),
    removeTime: adjustBy(-1),
    start: byReference(startProject, ({ name }) => `started the timer for ${name}`),
    stop: byReference(
      stopProject,
      ({ name, tracked }) => `stopped the timer for ${name} at ${tracked}`,
    ),
  }
}
