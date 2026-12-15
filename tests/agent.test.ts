import { describe, expect, test } from 'bun:test'

import { createAgentTools, registerWebMcpTools, runAgentTool } from '../app/utils/agentTools'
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
    tool: (name: string) => createAgentTools(api).find((entry) => entry.name === name)!,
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
  test('run through the api and return errors instead of throwing', () => {
    const { tool } = setup()
    runAgentTool(tool('create_project'), { name: 'Pollution Reporter' })
    expect(
      runAgentTool(tool('add_time'), { project: 'Pollution Reporter', duration: '4h' }),
    ).toMatchObject({ name: 'Pollution Reporter', trackedMs: 4 * HOUR })
    expect(runAgentTool(tool('list_projects'), {})).toMatchObject({
      projects: [{ name: 'Pollution Reporter', tracked: '4 hours' }],
    })
    expect(runAgentTool(tool('add_time'), { project: 'Pollution Reporter' })).toEqual({
      error: 'Could not read "" as a duration. Try "4h", "1h 30m" or "2:30".',
    })
    expect(runAgentTool(tool('start_timer'), null)).toMatchObject({ error: expect.any(String) })
  })

  test('declare JSON schemas whose required fields exist', () => {
    const { api } = setup()
    const tools = createAgentTools(api)
    expect(tools.map((entry) => entry.name)).toEqual([
      'list_projects',
      'create_project',
      'add_time',
      'remove_time',
      'start_timer',
      'stop_timer',
    ])
    for (const entry of tools) {
      expect(entry.name).toMatch(/^[A-Za-z0-9_.-]{1,128}$/)
      const { properties = {}, required = [] } = entry.inputSchema as {
        properties?: object
        required?: string[]
      }
      for (const field of required) expect(Object.keys(properties)).toContain(field)
    }
  })
})

describe('WebMCP registration', () => {
  test('uses the spec shape on window.toolManager and unregisters through the signal', async () => {
    const { api } = setup()
    const registered: { tool: Record<string, unknown>; signal?: AbortSignal }[] = []
    const controller = new AbortController()
    const kind = await registerWebMcpTools(
      createAgentTools(api),
      {
        window: {
          toolManager: { registerTool: (tool, options) => registered.push({ tool, ...options }) },
        },
        document: { modelContext: { registerTool: () => expect.unreachable() } },
      },
      controller.signal,
    )
    expect(kind).toBe('toolManager')
    expect(registered).toHaveLength(6)
    const [first] = registered
    expect(first?.signal).toBe(controller.signal)
    expect(first?.tool).toMatchObject({
      name: 'list_projects',
      naturalLanguageProperties: {
        description: expect.any(String),
        inputSchema: { type: 'object' },
        outputSchema: { type: 'object' },
        annotations: { readOnlyHint: true },
      },
    })
    api.create('Pollution Reporter')
    const execute = first?.tool.execute as (input: object) => Promise<unknown>
    expect(await execute({})).toMatchObject({ projects: [{ name: 'Pollution Reporter' }] })
  })

  test('falls back to the flat document.modelContext shape and its unregister handles', async () => {
    const { api } = setup()
    const names: string[] = []
    let unregistered = 0
    const controller = new AbortController()
    const kind = await registerWebMcpTools(
      createAgentTools(api),
      {
        document: {
          modelContext: {
            registerTool: (tool) => {
              names.push(String(tool.name))
              expect(tool).toMatchObject({ description: expect.any(String), inputSchema: {} })
              return names.length % 2 ? () => unregistered++ : { unregister: () => unregistered++ }
            },
          },
        },
      },
      controller.signal,
    )
    expect(kind).toBe('modelContext')
    expect(names).toHaveLength(6)
    controller.abort()
    expect(unregistered).toBe(6)
  })

  test('does nothing without WebMCP', async () => {
    const { api } = setup()
    expect(await registerWebMcpTools(createAgentTools(api), {})).toBeNull()
  })
})
