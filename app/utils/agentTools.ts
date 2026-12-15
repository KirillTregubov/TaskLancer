import type { ProjectsApi } from './projectsApi'

type JsonSchema = Record<string, unknown>

/** The subset of Nuxt's `AgentToolDefinition` these tools use. */
export type AgentToolSpec = {
  name: string
  description: string
  inputSchema: JsonSchema
  annotations?: { readOnlyHint?: boolean }
}

/** A tool that acts on the whole app, such as listing or creating projects. */
export type AppTool = AgentToolSpec & { execute(input: Record<string, unknown>): unknown }

/**
 * A tool that acts on one project. Nuxt adds a `target` argument, and the agent picks a project
 * from the shared `list_targets` tool, so it can only name projects that exist.
 */
export type ProjectTool = AgentToolSpec & {
  execute: (input: Record<string, unknown>, projectId: string) => unknown
}

const durationInput = {
  type: 'string',
  description: 'A duration such as "4h", "1.5h", "1h 30m", "90m", "45s" or "2:30" (hours:minutes).',
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')

export function createAgentTools(api: ProjectsApi): { app: AppTool[]; project: ProjectTool[] } {
  const withDuration = (
    name: string,
    description: string,
    run: (projectId: string, duration: string) => unknown,
  ): ProjectTool => ({
    name,
    description,
    inputSchema: {
      type: 'object',
      properties: { duration: durationInput },
      required: ['duration'],
    },
    execute: (input, projectId) => run(projectId, text(input.duration)),
  })

  const noInput = (
    name: string,
    description: string,
    run: (projectId: string) => unknown,
  ): ProjectTool => ({
    name,
    description,
    inputSchema: { type: 'object', properties: {} },
    execute: (_input, projectId) => run(projectId),
  })

  return {
    app: [
      {
        name: 'list_projects',
        description:
          'List every freelance project with its total tracked time and whether its timer is running. Use to report hours or before changing a project.',
        inputSchema: { type: 'object', properties: {} },
        annotations: { readOnlyHint: true },
        execute: () => ({ projects: api.list() }),
      },
      {
        name: 'create_project',
        description:
          'Create a freelance project with no tracked time, and select it. Use when the user starts work for a new client or job. Names must be unique, ignoring case.',
        inputSchema: {
          type: 'object',
          properties: { name: { type: 'string', description: 'The project name.' } },
          required: ['name'],
        },
        execute: (input) => api.create(text(input.name)),
      },
    ],
    project: [
      withDuration(
        'add_time',
        "Add time to a project's tracked total. Use for work the user did away from the timer. Does not start or stop the timer.",
        api.addTime,
      ),
      withDuration(
        'remove_time',
        "Remove time from a project's tracked total, such as time tracked by mistake. The total never goes below zero.",
        api.removeTime,
      ),
      noInput(
        'start_timer',
        "Start a project's timer when the user begins working on it. Any other running timer stops first, so time is never counted twice.",
        api.start,
      ),
      noInput(
        'stop_timer',
        "Stop a project's timer when the user stops working on it, keeping the time tracked so far.",
        api.stop,
      ),
    ],
  }
}
