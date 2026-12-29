import ApiKeysPanel from "@/components/settings/ApiKeysPanel";

/** API keys for AI agents and other apps; the same panel as Settings → API Keys. */
export default function ApiKeys() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold" style={{ fontFamily: "Raleway, sans-serif" }}>API Keys</h1>
        <p className="text-muted-foreground text-sm mt-1">Keys that let your AI agent and other apps work with the CRM</p>
      </div>
      <ApiKeysPanel />
    </div>
  );
}
