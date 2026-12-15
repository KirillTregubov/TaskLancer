import { describe, expect, test } from 'bun:test'

import {
  LEGACY_TIMER_KEY,
  PROJECTS_KEY,
  adjustProject,
  createProject,
  deleteProject,
  elapsedOf,
  formatDuration,
  parseDuration,
  readProjects,
  resetProject,
  startProject,
  stopProject,
  writeProjects,
} from '../app/utils/projects'

const HOUR = 3_600_000
const MINUTE = 60_000

function storage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value)
    },
  }
}

const project = (state: ReturnType<typeof readProjects>, id: string) =>
  state.projects.find((entry) => entry.id === id)!

describe('projects', () => {
  test('creates projects, selects the new one, and rejects blank or duplicate names', () => {
    let state = createProject(readProjects(storage()), ' Pollution Reporter ', 'a')
    state = createProject(state, 'Website', 'b')
    expect(state.activeProjectId).toBe('b')
    expect(state.projects.map((entry) => entry.name)).toEqual(['Pollution Reporter', 'Website'])
    expect(() => createProject(state, '  ', 'c')).toThrow()
    expect(() => createProject(state, 'pollution reporter', 'c')).toThrow('already exists')
  })

  test('tracks running time, and starting one project stops the others', () => {
    let state = createProject(createProject(readProjects(storage()), 'A', 'a'), 'B', 'b')
    state = startProject(state, 'a', 0)
    expect(elapsedOf(project(state, 'a'), 10 * MINUTE)).toBe(10 * MINUTE)
    state = startProject(state, 'b', 10 * MINUTE)
    expect(project(state, 'a')).toMatchObject({ elapsedTime: 10 * MINUTE, startDate: null })
    state = stopProject(state, 'b', 15 * MINUTE)
    expect(project(state, 'b')).toMatchObject({ elapsedTime: 5 * MINUTE, startDate: null })
    expect(resetProject(state, 'b').projects[1]).toMatchObject({ elapsedTime: 0, startDate: null })
  })

  test('adds and removes arbitrary time, stopped or running, never below zero', () => {
    let state = createProject(readProjects(storage()), 'Pollution Reporter', 'p')
    state = adjustProject(state, 'p', 4 * HOUR, 0)
    expect(project(state, 'p')).toMatchObject({ elapsedTime: 4 * HOUR, startDate: null })

    state = startProject(state, 'p', 0)
    state = adjustProject(state, 'p', 30 * MINUTE, 10 * MINUTE)
    expect(project(state, 'p').startDate).toBe(10 * MINUTE)
    expect(elapsedOf(project(state, 'p'), 20 * MINUTE)).toBe(4 * HOUR + 50 * MINUTE)

    state = adjustProject(state, 'p', -10 * HOUR, 20 * MINUTE)
    expect(project(state, 'p')).toMatchObject({ elapsedTime: 0, startDate: 20 * MINUTE })
  })

  test('round-trips through storage and deleting moves selection', () => {
    const store = storage()
    let state = createProject(createProject(readProjects(store), 'A', 'a'), 'B', 'b')
    writeProjects(store, state)
    expect(readProjects(store)).toEqual(state)
    state = deleteProject(state, 'b')
    expect(state.activeProjectId).toBe('a')
    expect(deleteProject(state, 'a')).toEqual({ activeProjectId: null, projects: [] })
  })

  test('migrates the legacy single timer into a General project', () => {
    const store = storage({
      [LEGACY_TIMER_KEY]: JSON.stringify({ elapsedTime: 5 * MINUTE, startDate: null }),
    })
    expect(readProjects(store)).toEqual({
      activeProjectId: 'general',
      projects: [{ id: 'general', name: 'General', elapsedTime: 5 * MINUTE, startDate: null }],
    })
    const empty = storage({
      [LEGACY_TIMER_KEY]: JSON.stringify({ elapsedTime: 0, startDate: null }),
    })
    expect(readProjects(empty).projects).toEqual([])
  })

  test('ignores malformed stored data', () => {
    for (const raw of ['{', 'null', '[]', '{"projects":3}']) {
      expect(readProjects(storage({ [PROJECTS_KEY]: raw }))).toEqual({
        activeProjectId: null,
        projects: [],
      })
    }
    const raw = JSON.stringify({
      activeProjectId: 'missing',
      projects: [
        { id: 'a', name: 'A', elapsedTime: -5, startDate: 'x' },
        { id: 'a', name: 'Duplicate', elapsedTime: 1, startDate: null },
        { id: 'b', name: ' ', elapsedTime: 1, startDate: null },
        null,
      ],
    })
    expect(readProjects(storage({ [PROJECTS_KEY]: raw }))).toEqual({
      activeProjectId: 'a',
      projects: [{ id: 'a', name: 'A', elapsedTime: 0, startDate: null }],
    })
  })
})

describe('durations', () => {
  test('parses common duration formats', () => {
    expect(parseDuration('4h')).toBe(4 * HOUR)
    expect(parseDuration('4 hours')).toBe(4 * HOUR)
    expect(parseDuration('1.5h')).toBe(90 * MINUTE)
    expect(parseDuration('1h 30m')).toBe(90 * MINUTE)
    expect(parseDuration('1h30m15s')).toBe(90 * MINUTE + 15_000)
    expect(parseDuration('2 hrs and 5 mins')).toBe(125 * MINUTE)
    expect(parseDuration('45m')).toBe(45 * MINUTE)
    expect(parseDuration('2:30')).toBe(150 * MINUTE)
    expect(parseDuration('0:05:30')).toBe(5 * MINUTE + 30_000)
  })

  test('rejects input that is not a duration', () => {
    for (const input of ['', '4', 'four hours', '4x', '4h banana', '30ms', '2:75']) {
      expect(parseDuration(input)).toBeNull()
    }
  })

  test('formats durations for messages', () => {
    expect(formatDuration(4 * HOUR)).toBe('4 hours')
    expect(formatDuration(HOUR + MINUTE)).toBe('1 hour and 1 minute')
    expect(formatDuration(2 * HOUR + 3 * MINUTE + 4000)).toBe('2 hours, 3 minutes and 4 seconds')
    expect(formatDuration(0)).toBe('0 seconds')
  })
})
