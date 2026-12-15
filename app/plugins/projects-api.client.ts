import { type ProjectsApi, createProjectsApi } from '~/utils/projectsApi'

declare global {
  interface Window {
    /** Development only: project operations for agents and the console. */
    tasklancer?: ProjectsApi
  }
}

/**
 * Provides `$projectsApi`, the project operations agents use. Changes go through the same storage
 * and state as the UI, and show a toast so the user sees what an agent did. The WebMCP tools are
 * registered by `useProjectAgentTools`. In development the API is also `window.tasklancer`.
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

  if (import.meta.dev) window.tasklancer = api

  return { provide: { projectsApi: api } }
})
