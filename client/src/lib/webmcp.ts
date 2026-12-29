import { AGENT_TOOLS, toolResult } from "@shared/agentTools";

type ModelContext = { registerTool: (tool: Record<string, unknown>) => unknown };
type Host = { modelContext?: ModelContext };

/**
 * Offers our read-only tools to an AI agent in the browser (WebMCP). The API
 * moved from navigator to document, so register wherever it exists; most
 * browsers have neither and nothing happens.
 */
export async function registerAgentTools(
  env: { navigator: object; document: object } = { navigator, document },
): Promise<void> {
  const apis = new Set([(env.navigator as Host).modelContext, (env.document as Host).modelContext]);
  for (const api of Array.from(apis)) {
    if (!api) continue;
    for (const { run, ...tool } of AGENT_TOOLS) {
      try {
        await api.registerTool({ ...tool, execute: async () => toolResult(run()) });
      } catch (err) {
        console.warn(`[WebMCP] ${tool.name} not registered`, err);
      }
    }
  }
}
