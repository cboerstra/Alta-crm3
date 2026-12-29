/**
 * The read-only tools offered to AI agents, both by the MCP server at /mcp and
 * in the browser (WebMCP). They only repeat what the public pages say.
 */
import { CONTACT_MARKDOWN, PAGE_LINKS_MARKDOWN } from "./publicPages";

const NO_INPUT = { type: "object", properties: {}, additionalProperties: false } as const;

export const AGENT_TOOLS = [
  {
    name: "get_contact_details",
    description: "Get Alta Mortgage Group's phone number, email, address, office hours, website and NMLS license numbers.",
    inputSchema: NO_INPUT,
    annotations: { readOnlyHint: true },
    run: () => CONTACT_MARKDOWN,
  },
  {
    name: "list_pages",
    description: "List the public pages of altamortgagecrm.net with their addresses and what each one covers.",
    inputSchema: NO_INPUT,
    annotations: { readOnlyHint: true },
    run: () => PAGE_LINKS_MARKDOWN,
  },
];

export const toolResult = (text: string) => ({ content: [{ type: "text" as const, text }] });
