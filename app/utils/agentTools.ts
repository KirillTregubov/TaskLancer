import type { ProjectsApi } from './projectsApi'

type JsonSchema = Record<string, unknown>

export type AgentTool = {
  name: string
  title: string
  description: string
  inputSchema: JsonSchema
  outputSchema: JsonSchema
  annotations: { readOnlyHint?: boolean }
  execute(input: Record<string, unknown>): unknown
}

const projectSummarySchema: JsonSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    trackedMs: { type: 'number', description: 'Total tracked time in milliseconds.' },
    tracked: { type: 'string', description: 'Total tracked time, e.g. "4 hours and 30 minutes".' },
    running: { type: 'boolean', description: 'Whether the timer is running now.' },
    selected: { type: 'boolean', description: 'Whether the project is selected in the UI.' },
  },
  required: ['id', 'name', 'trackedMs', 'tracked', 'running', 'selected'],
}

/** Tools return a project summary, or `{ error }` explaining why the call failed. */
const projectResultSchema: JsonSchema = {
  oneOf: [
    projectSummarySchema,
    { type: 'object', properties: { error: { type: 'string' } }, required: ['error'] },
  ],
}

const projectInput = {
  type: 'string',
  description: 'The project name (case-insensitive) or id, as returned by list_projects.',
}

const durationInput = {
  type: 'string',
  description: 'A duration such as "4h", "1.5h", "1h 30m", "90m", "45s" or "2:30" (hours:minutes).',
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')

export function createAgentTools(api: ProjectsApi): AgentTool[] {
  const forProject = (
    name: string,
    title: string,
    description: string,
    run: (project: string) => unknown,
  ): AgentTool => ({
    name,
    title,
    description,
    inputSchema: { type: 'object', properties: { project: projectInput }, required: ['project'] },
    outputSchema: projectResultSchema,
    annotations: {},
    execute: (input) => run(text(input.project)),
  })

  const withDuration = (
    name: string,
    title: string,
    description: string,
    run: (project: string, duration: string) => unknown,
  ): AgentTool => ({
    name,
    title,
    description,
    inputSchema: {
      type: 'object',
      properties: { project: projectInput, duration: durationInput },
      required: ['project', 'duration'],
    },
    outputSchema: projectResultSchema,
    annotations: {},
    execute: (input) => run(text(input.project), text(input.duration)),
  })

  return [
    {
      name: 'list_projects',
      title: 'List projects',
      description:
        'List every freelance project tracked in TaskLancer, with its total tracked time and whether its timer is running.',
      inputSchema: { type: 'object', properties: {} },
      outputSchema: {
        type: 'object',
        properties: { projects: { type: 'array', items: projectSummarySchema } },
        required: ['projects'],
      },
      annotations: { readOnlyHint: true },
      execute: () => ({ projects: api.list() }),
    },
    {
      name: 'create_project',
      title: 'Create project',
      description:
        'Create a project with no tracked time and select it. Names must be unique, ignoring case.',
      inputSchema: {
        type: 'object',
        properties: { name: { type: 'string', description: 'The project name.' } },
        required: ['name'],
      },
      outputSchema: projectResultSchema,
      annotations: {},
      execute: (input) => api.create(text(input.name)),
    },
    withDuration(
      'add_time',
      'Add time',
      "Add time to a project's tracked total, such as work done away from the timer. Does not start or stop the timer.",
      api.addTime,
    ),
    withDuration(
      'remove_time',
      'Remove time',
      "Remove time from a project's tracked total. The total never goes below zero.",
      api.removeTime,
    ),
    forProject(
      'start_timer',
      'Start timer',
      "Start a project's timer. Any other running timer is stopped first, so time is never counted twice.",
      api.start,
    ),
    forProject(
      'stop_timer',
      'Stop timer',
      "Stop a project's timer, keeping the time tracked so far.",
      api.stop,
    ),
  ]
}

/**
 * Runs a tool and returns its result, or `{ error }` instead of throwing, so the agent sees why a
 * call failed. WebMCP turns a thrown error into a generic OperationError.
 */
export function runAgentTool(tool: AgentTool, input: unknown): unknown {
  const args = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>
  try {
    return tool.execute(args)
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  }
}

type RegisterTool = (tool: Record<string, unknown>, options?: { signal?: AbortSignal }) => unknown

export type WebMcpHost = {
  window?: { toolManager?: { registerTool?: RegisterTool } }
  document?: { modelContext?: { registerTool?: RegisterTool } }
}

/**
 * Registers tools with WebMCP if the browser, or a polyfill, supports it. Two API shapes exist:
 * the current spec's `window.toolManager.registerTool` with `naturalLanguageProperties`, and the
 * earlier `document.modelContext.registerTool` with flat fields, which the explainer, the polyfill
 * and some browsers still use. Aborting `signal` unregisters the tools.
 */
export async function registerWebMcpTools(
  tools: AgentTool[],
  host: WebMcpHost,
  signal?: AbortSignal,
): Promise<'toolManager' | 'modelContext' | null> {
  const toolManager = host.window?.toolManager
  const modelContext = host.document?.modelContext

  if (toolManager?.registerTool) {
    for (const tool of tools) {
      const { name, title, description, inputSchema, outputSchema, annotations } = tool
      await toolManager.registerTool(
        {
          name,
          naturalLanguageProperties: { title, description, inputSchema, outputSchema, annotations },
          execute: async (input: unknown) => runAgentTool(tool, input),
        },
        { signal },
      )
    }
    return 'toolManager'
  }

  if (modelContext?.registerTool) {
    for (const tool of tools) {
      const { name, title, description, inputSchema, outputSchema, annotations } = tool
      const registration = await modelContext.registerTool(
        {
          name,
          title,
          description,
          inputSchema,
          outputSchema,
          annotations,
          execute: async (input: unknown) => runAgentTool(tool, input),
        },
        { signal },
      )
      // Older implementations return an unregister handle instead of honoring `signal`.
      signal?.addEventListener(
        'abort',
        () => {
          if (typeof registration === 'function') registration()
          else (registration as { unregister?: () => void } | undefined)?.unregister?.()
        },
        { once: true },
      )
    }
    return 'modelContext'
  }

  return null
}
