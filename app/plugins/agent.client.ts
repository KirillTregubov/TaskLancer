import {
  type WebMcpHost,
  createAgentTools,
  registerWebMcpTools,
  runAgentTool,
} from '~/utils/agentTools'
import { type ProjectsApi, createProjectsApi } from '~/utils/projectsApi'

type TaskLancerDevApi = ProjectsApi & {
  /** The same tools registered with WebMCP: name, description and input schema. */
  tools: { name: string; description: string; inputSchema: Record<string, unknown> }[]
  /** Calls a tool by name, returning its result or `{ error }`. */
  call(name: string, input?: Record<string, unknown>): unknown
}

declare global {
  interface Window {
    /** Development only: project operations for agents and the console. */
    tasklancer?: TaskLancerDevApi
  }
}

/**
 * Makes TaskLancer usable by agents in the browser: registers WebMCP tools when the browser
 * supports them and, in development, exposes the same operations as `window.tasklancer`.
 * Changes go through the same storage as the UI and show a toast, so the user sees what an agent did.
 */
export default defineNuxtPlugin(() => {
  const state = useProjectsState()
  const api = createProjectsApi({
    storage: localStorage,
    onChange(next, message) {
      state.value = next
      toast.info(`Agent ${message}.`)
    },
  })
  const tools = createAgentTools(api)

  registerWebMcpTools(tools, { window, document } as unknown as WebMcpHost).catch((error) =>
    console.warn('[tasklancer] Could not register WebMCP tools:', error),
  )

  if (import.meta.dev) {
    window.tasklancer = {
      ...api,
      tools: tools.map(({ name, description, inputSchema }) => ({
        name,
        description,
        inputSchema,
      })),
      call(name, input = {}) {
        const tool = tools.find((entry) => entry.name === name)
        if (!tool)
          return { error: `Unknown tool "${name}". Tools: ${tools.map((t) => t.name).join(', ')}.` }
        return runAgentTool(tool, input)
      },
    }
  }
})
