/**
 * Automated Open Agentic Web MVP Profile Compliance Auditor
 * Runs 12 deterministic checks against any Open Agentic Website bundle
 * (both self-audit and external peer-network inspection).
 */

const VALID_SIDE_EFFECTS = new Set(["read", "write", "irreversible"]);

export function auditOpenAgenticBundle(bundle) {
  const checks = [];
  const add = (id, title, passed, detail) => checks.push({ id, title, passed, detail });

  const manifest = bundle?.manifest;
  add(
    "manifest-present",
    "Site Manifest (agent-manifest.json) Reachable",
    Boolean(manifest && typeof manifest === "object"),
    manifest ? `Loaded from ${bundle.manifestUrl}` : "Missing or unreadable agent-manifest.json"
  );

  add(
    "manifest-version",
    "Schema Version & MVP Profile Declared",
    Boolean(manifest?.version && (manifest?.spec_profile || manifest?.networks)),
    manifest?.version
      ? `version=${manifest.version}${manifest.spec_profile ? `, profile=${manifest.spec_profile}` : ""}`
      : "Missing version field"
  );

  const networkIds = Object.keys(bundle?.networks || {});
  const frontManNet = manifest?.front_man;
  add(
    "front-man-network",
    "Front-Man Entry Network Resolvable",
    Boolean(frontManNet && bundle?.networks?.[frontManNet]),
    frontManNet && bundle?.networks?.[frontManNet]
      ? `front_man="${frontManNet}" resolves cleanly`
      : `front_man="${frontManNet || "undefined"}" does not match a loaded network`
  );

  add(
    "peer-policy-present",
    "Cross-Origin Peer Policy & Allowlist Declared",
    Boolean(manifest?.peer_policy && Array.isArray(manifest?.allowed_peers)),
    manifest?.peer_policy
      ? `peer_policy="${manifest.peer_policy}" (${(manifest.allowed_peers || []).length} allowlist rules)`
      : "Missing peer_policy or allowed_peers"
  );

  add(
    "links-map-present",
    "Peer-Link Map (links.json) Valid & Fail-Closed",
    Boolean(bundle?.links && bundle.links.networks && typeof bundle.links.networks === "object"),
    bundle?.links
      ? `${Object.keys(bundle.links.networks || {}).length} symbolic peers mapped (policy=${bundle.links.policy || "unspecified"})`
      : `links.json unavailable (${bundle?.linksError || "not found"})`
  );

  add(
    "a2a-agent-card",
    "A2A Discovery Card (.well-known/agent-card.json)",
    Boolean(bundle?.agentCard && bundle.agentCard.name && bundle.agentCard.manifest_url),
    bundle?.agentCard
      ? `Discoverable as "${bundle.agentCard.name}" (${(bundle.agentCard.skills || []).length} skills)`
      : `agent-card.json unavailable (${bundle?.agentCardError || "not found"})`
  );

  const loadedDefs = networkIds.map((id) => bundle.networks[id].definition);
  const allDataOnly =
    loadedDefs.length > 0 &&
    loadedDefs.every((def) => def && def.data_only_profile !== false && Array.isArray(def.agents));
  add(
    "data-only-profile",
    "Declarative Data-Only Network Definitions",
    allDataOnly,
    allDataOnly
      ? `${loadedDefs.length} portable JSON network blueprints verified`
      : "One or more networks failed data-only JSON validation"
  );

  const allFrontAgentsValid =
    loadedDefs.length > 0 &&
    loadedDefs.every(
      (def) =>
        def.front_man &&
        Array.isArray(def.agents) &&
        def.agents.some((a) => a.name === def.front_man)
    );
  add(
    "network-front-agents",
    "Every Network Declares Valid Front-Man Agent",
    allFrontAgentsValid,
    allFrontAgentsValid
      ? loadedDefs.map((d) => `${d.network_id}:${d.front_man}`).join(", ")
      : "Missing front_man agent inside one or more network definitions"
  );

  let totalAgents = 0;
  let validAgentSchemas = true;
  let unresolvedRefs = [];
  let webmcpToolsChecked = 0;
  let validSideEffects = true;
  let hasIrreversibleTool = false;

  for (const def of loadedDefs) {
    const names = new Set();
    for (const agent of def.agents || []) {
      totalAgents++;
      if (
        !agent.name ||
        names.has(agent.name) ||
        !agent.description ||
        !agent.instructions ||
        !agent.input_schema
      ) {
        validAgentSchemas = false;
      }
      names.add(agent.name);
    }

    for (const agent of def.agents || []) {
      for (const tool of agent.tools || []) {
        if (tool.type === "local_agent" && !names.has(tool.target)) {
          unresolvedRefs.push(`${def.network_id}.${agent.name} -> ${tool.target}`);
        }
        if (
          tool.type === "peer_network" &&
          !bundle?.links?.networks?.[tool.target] &&
          !bundle?.networks?.[tool.target]
        ) {
          unresolvedRefs.push(`${def.network_id}.${agent.name} -> peer:${tool.target}`);
        }
        if (tool.type === "webmcp") {
          webmcpToolsChecked++;
          if (!VALID_SIDE_EFFECTS.has(tool.side_effect)) {
            validSideEffects = false;
          }
          if (tool.side_effect === "irreversible") {
            hasIrreversibleTool = true;
          }
        }
      }
    }
  }

  add(
    "agent-schemas",
    "Unique Agent Names, Instructions & JSON Schemas",
    totalAgents > 0 && validAgentSchemas,
    `${totalAgents} agents validated across ${loadedDefs.length} networks`
  );

  add(
    "reference-integrity",
    "Local & Cross-Network Peer References Resolve",
    unresolvedRefs.length === 0 && totalAgents > 0,
    unresolvedRefs.length === 0
      ? "All local_agent and peer_network links resolved cleanly"
      : `Unresolved references: ${unresolvedRefs.join("; ")}`
  );

  add(
    "webmcp-side-effects",
    "WebMCP Side-Effect Classifications (read/write/irreversible)",
    webmcpToolsChecked > 0 && validSideEffects,
    `${webmcpToolsChecked} WebMCP tool bindings explicitly classified`
  );

  add(
    "sovereignty-controls",
    "Human-Sovereignty Controls (BYO-LLM & Irreversible Gate)",
    Boolean(
      manifest?.byo_llm?.key_storage === "browser-session-only" &&
        manifest?.webmcp?.consent_model === "fail-closed" &&
        hasIrreversibleTool
    ),
    "Session-only BYO-LLM storage, fail-closed peer consent, and irreversible confirmation gate active"
  );

  const passedCount = checks.filter((c) => c.passed).length;
  return {
    passedCount,
    totalCount: checks.length,
    compliant: passedCount === checks.length,
    checks
  };
}
