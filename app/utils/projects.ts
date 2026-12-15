export const PROJECTS_KEY = 'tasklancer.projects.v1'
export const LEGACY_TIMER_KEY = 'timer'

export type Project = {
  id: string
  name: string
  /** Milliseconds tracked before the current run (if any) started. */
  elapsedTime: number
  /** Epoch milliseconds when the current run started, or null when stopped. */
  startDate: number | null
}

export type ProjectsState = {
  activeProjectId: string | null
  projects: Project[]
}

type ReadableStorage = Pick<Storage, 'getItem'>
type WritableStorage = Pick<Storage, 'getItem' | 'setItem'>

const emptyState = (): ProjectsState => ({ activeProjectId: null, projects: [] })

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function parseProject(value: unknown): Project | null {
  if (typeof value !== 'object' || value === null) return null
  const { id, name, elapsedTime, startDate } = value as Record<string, unknown>
  if (typeof id !== 'string' || !id) return null
  if (typeof name !== 'string' || !name.trim()) return null
  return {
    id,
    name: name.trim(),
    elapsedTime: isFiniteNumber(elapsedTime) ? Math.max(0, elapsedTime) : 0,
    startDate: isFiniteNumber(startDate) ? startDate : null,
  }
}

/** The single-timer format stored before projects existed. */
function readLegacyTimer(storage: ReadableStorage): Project | null {
  const raw = storage.getItem(LEGACY_TIMER_KEY)
  if (!raw) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  const project = parseProject({ ...(parsed as object), id: 'general', name: 'General' })
  if (!project || (project.elapsedTime === 0 && project.startDate === null)) return null
  return project
}

export function readProjects(storage: ReadableStorage): ProjectsState {
  const raw = storage.getItem(PROJECTS_KEY)
  if (raw === null) {
    const legacy = readLegacyTimer(storage)
    return legacy ? { activeProjectId: legacy.id, projects: [legacy] } : emptyState()
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return emptyState()
  }
  if (typeof parsed !== 'object' || parsed === null) return emptyState()
  const { activeProjectId, projects } = parsed as Record<string, unknown>
  const seen = new Set<string>()
  const valid = (Array.isArray(projects) ? projects : [])
    .map(parseProject)
    .filter((project): project is Project => {
      if (!project || seen.has(project.id)) return false
      seen.add(project.id)
      return true
    })
  const active =
    typeof activeProjectId === 'string' && seen.has(activeProjectId)
      ? activeProjectId
      : (valid[0]?.id ?? null)
  return { activeProjectId: active, projects: valid }
}

export function writeProjects(storage: WritableStorage, state: ProjectsState): ProjectsState {
  storage.setItem(PROJECTS_KEY, JSON.stringify(state))
  return state
}

export function elapsedOf(project: Project, now: number): number {
  return (
    project.elapsedTime + (project.startDate === null ? 0 : Math.max(0, now - project.startDate))
  )
}

function mapProject(
  state: ProjectsState,
  id: string,
  update: (project: Project) => Project,
): ProjectsState {
  if (!state.projects.some((project) => project.id === id)) {
    throw new Error('Project not found.')
  }
  return {
    ...state,
    projects: state.projects.map((project) => (project.id === id ? update(project) : project)),
  }
}

export function createProject(state: ProjectsState, name: string, id: string): ProjectsState {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Enter a project name.')
  if (state.projects.some((project) => project.name.toLowerCase() === trimmed.toLowerCase())) {
    throw new Error(`A project named "${trimmed}" already exists.`)
  }
  return {
    activeProjectId: id,
    projects: [...state.projects, { id, name: trimmed, elapsedTime: 0, startDate: null }],
  }
}

export function deleteProject(state: ProjectsState, id: string): ProjectsState {
  const projects = state.projects.filter((project) => project.id !== id)
  const activeProjectId =
    state.activeProjectId === id ? (projects[0]?.id ?? null) : state.activeProjectId
  return { activeProjectId, projects }
}

export function selectProject(state: ProjectsState, id: string): ProjectsState {
  if (!state.projects.some((project) => project.id === id)) throw new Error('Project not found.')
  return { ...state, activeProjectId: id }
}

function stop(project: Project, now: number): Project {
  if (project.startDate === null) return project
  return { ...project, elapsedTime: elapsedOf(project, now), startDate: null }
}

/** Starts a project's timer, stopping any other running timer so time is never double-counted. */
export function startProject(state: ProjectsState, id: string, now: number): ProjectsState {
  const started = mapProject(state, id, (project) =>
    project.startDate === null ? { ...project, startDate: now } : project,
  )
  return {
    ...started,
    projects: started.projects.map((project) => (project.id === id ? project : stop(project, now))),
  }
}

export function stopProject(state: ProjectsState, id: string, now: number): ProjectsState {
  return mapProject(state, id, (project) => stop(project, now))
}

export function resetProject(state: ProjectsState, id: string): ProjectsState {
  return mapProject(state, id, (project) => ({ ...project, elapsedTime: 0, startDate: null }))
}

/** Adds (or, with a negative delta, removes) time. Tracked time never drops below zero. */
export function adjustProject(
  state: ProjectsState,
  id: string,
  delta: number,
  now: number,
): ProjectsState {
  return mapProject(state, id, (project) => ({
    ...project,
    elapsedTime: Math.max(0, elapsedOf(project, now) + delta),
    startDate: project.startDate === null ? null : now,
  }))
}

const UNIT_MS = { h: 3_600_000, m: 60_000, s: 1000 } as const

/**
 * Parses durations such as "4h", "1.5h", "1h 30m", "90m", "45s" or "2:30" (hours:minutes).
 * Returns milliseconds, or null when the input is not a duration.
 */
export function parseDuration(input: string): number | null {
  const text = input.trim().toLowerCase()
  if (!text) return null

  const clock = text.match(/^(\d+):([0-5]\d)(?::([0-5]\d))?$/)
  if (clock) {
    const [, hours = '0', minutes = '0', seconds = '0'] = clock
    return Number(hours) * UNIT_MS.h + Number(minutes) * UNIT_MS.m + Number(seconds) * UNIT_MS.s
  }

  const part =
    /(\d+(?:\.\d+)?|\.\d+)\s*(h(?:ours?|rs?)?|m(?:in(?:ute)?s?)?|s(?:ec(?:ond)?s?)?)(?![a-z])/g
  let total = 0
  let consumed = ''
  for (const match of text.matchAll(part)) {
    const [whole, amount = '0', unit = 's'] = match
    total += Number(amount) * UNIT_MS[unit[0] as keyof typeof UNIT_MS]
    consumed += whole
  }
  // Reject input with anything other than duration parts and whitespace.
  if (!consumed || text.replace(part, '').replace(/[\s,]|and/g, '') !== '') return null
  return Math.round(total)
}

export function formatDuration(ms: number): string {
  const totalSeconds = Math.round(Math.abs(ms) / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const parts = [
    hours && `${hours} hour${hours === 1 ? '' : 's'}`,
    minutes && `${minutes} minute${minutes === 1 ? '' : 's'}`,
    seconds && `${seconds} second${seconds === 1 ? '' : 's'}`,
  ].filter((part): part is string => Boolean(part))
  if (parts.length === 0) return '0 seconds'
  return parts.length < 3
    ? parts.join(' and ')
    : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)!}`
}
