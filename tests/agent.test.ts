import { describe, expect, test } from 'bun:test'

import { createAgentTools } from '../app/utils/agentTools'
import { PROJECTS_KEY } from '../app/utils/projects'
import { createProjectsApi } from '../app/utils/projectsApi'

const HOUR = 3_600_000

function setup() {
  const values = new Map<string, string>()
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value)
    },
  }
  let clock = 0
  let ids = 0
  const changes: string[] = []
  const api = createProjectsApi({
    storage,
    now: () => clock,
    newId: () => `id-${++ids}`,
    onChange: (_state, message) => changes.push(message),
  })
  return {
    api,
    storage,
    changes,
    advance: (ms: number) => (clock += ms),
    tools: createAgentTools(api),
  }
}

describe('projects api', () => {
  test('addresses projects by name or id and reports each change', () => {
    const { api, storage, changes, advance } = setup()
    api.create('Pollution Reporter')
    expect(api.addTime('pollution reporter', '4h')).toMatchObject({
      id: 'id-1',
      name: 'Pollution Reporter',
      trackedMs: 4 * HOUR,
      tracked: '4 hours',
      running: false,
      selected: true,
    })
    api.start('id-1')
    advance(HOUR / 2)
    expect(api.stop(' Pollution Reporter ').tracked).toBe('4 hours and 30 minutes')
    api.removeTime('Pollution Reporter', 30 * 60_000)
    expect(api.get('Pollution Reporter').trackedMs).toBe(4 * HOUR)
    expect(JSON.parse(storage.getItem(PROJECTS_KEY)!).projects).toHaveLength(1)
    expect(changes).toEqual([
      'created project "Pollution Reporter"',
      'added 4 hours to Pollution Reporter',
      'started the timer for Pollution Reporter',
      'stopped the timer for Pollution Reporter at 4 hours and 30 minutes',
      'removed 30 minutes from Pollution Reporter',
    ])
  })

  test('explains unknown projects and unreadable durations without saving', () => {
    const { api, changes } = setup()
    expect(() => api.addTime('Nope', '1h')).toThrow('There are no projects yet.')
    api.create('Website')
    expect(() => api.addTime('Nope', '1h')).toThrow('Projects: "Website".')
    expect(() => api.addTime('Website', 'soon')).toThrow('Could not read "soon"')
    expect(() => api.addTime('Website', -5)).toThrow('positive')
    expect(api.get('Website').trackedMs).toBe(0)
    expect(changes).toEqual(['created project "Website"'])
  })
})

describe('agent tools', () => {
  test('app tools list and create projects', () => {
    const { tools } = setup()
    const app = (name: string) => tools.app.find((entry) => entry.name === name)!
    expect(app('create_project').execute({ name: 'Pollution Reporter' })).toMatchObject({
      id: 'id-1',
      name: 'Pollution Reporter',
    })
    expect(app('list_projects').execute({})).toMatchObject({
      projects: [{ name: 'Pollution Reporter', tracked: '0 seconds' }],
    })
    expect(() => app('create_project').execute({ name: 'pollution reporter' })).toThrow(
      'already exists',
    )
  })

  test('project tools act on the target project and explain bad input', () => {
    const { api, tools, advance } = setup()
    const project = (name: string) => tools.project.find((entry) => entry.name === name)!
    const { id } = api.create('Pollution Reporter')
    expect(project('add_time').execute({ duration: '4h' }, id)).toMatchObject({
      trackedMs: 4 * HOUR,
    })
    project('start_timer').execute({}, id)
    advance(HOUR)
    expect(project('stop_timer').execute({}, id)).toMatchObject({ tracked: '5 hours' })
    expect(project('remove_time').execute({ duration: '1h' }, id)).toMatchObject({
      tracked: '4 hours',
    })
    // Nuxt turns a thrown error into an `isError` result carrying this message.
    expect(() => project('add_time').execute({}, id)).toThrow('Could not read "" as a duration')
  })

  test('fit the WebMCP metadata budgets Nuxt lints against', () => {
    const { tools } = setup()
    const all = [...tools.app, ...tools.project]
    expect(all.map((entry) => entry.name)).toEqual([
      'list_projects',
      'create_project',
      'add_time',
      'remove_time',
      'start_timer',
      'stop_timer',
    ])
    for (const entry of all) {
      expect(entry.name).toMatch(/^[a-z_]{1,30}$/)
      expect(entry.description.length).toBeLessThanOrEqual(500)
      const { properties = {}, required = [] } = entry.inputSchema as {
        properties?: Record<string, { description?: string }>
        required?: string[]
      }
      for (const field of required) expect(Object.keys(properties)).toContain(field)
      for (const property of Object.values(properties)) {
        expect(property.description?.length ?? 0).toBeLessThanOrEqual(150)
      }
    }
    // Nuxt adds `target` to project tools; they must not declare their own.
    for (const entry of tools.project) {
      expect(Object.keys((entry.inputSchema as { properties: object }).properties)).not.toContain(
        'target',
      )
    }
  })
})
