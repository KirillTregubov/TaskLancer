import { createAgentTools } from '~/utils/agentTools'

/**
 * Offers the project tools to browser agents through Nuxt's WebMCP support while the calling
 * component is mounted. Per-project tools take a `target` the agent picks from `list_targets`.
 */
export function useProjectAgentTools() {
  if (import.meta.server) return

  const state = useProjectsState()
  const { app, project } = createAgentTools(useNuxtApp().$projectsApi)

  for (const tool of app) useAgentTool(defineAgentTool(tool))

  for (const { execute, ...tool } of project) {
    useAgentTool(defineAgentTool(tool), {
      targets: () => state.value.projects,
      label: (item) => item.name,
      execute: (input, { target }) => execute(input, target!.item.id),
    })
  }
}
