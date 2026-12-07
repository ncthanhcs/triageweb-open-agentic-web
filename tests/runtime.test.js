function assert(cond, msg = "Assertion failed") {
  if (!cond) throw new Error(msg);
}

function assertEquals(actual, expected, msg = "") {
  if (actual !== expected) {
    throw new Error(`${msg ? msg + ": " : ""}Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}
import { AidStateStore } from "../src/domain/aid-state.js";
import { loadAgenticSiteBundle } from "../src/runtime/manifest-loader.js";
import { PolicyEngine, validateAgainstSchema } from "../src/runtime/policy-engine.js";
import { WebMCPRegistry } from "../src/runtime/webmcp-registry.js";
import { AgenticOrchestrator } from "../src/runtime/orchestrator.js";
import { auditOpenAgenticBundle } from "../src/runtime/spec-validator.js";

const ROOT_DIR = new URL("../", import.meta.url);

// Local file-backed fetch mock simulating static HTTPS hosting
async function localFetch(url) {
  const parsed = new URL(url);
  const relPath = parsed.pathname.replace(/^\//, "");
  const fileUrl = new URL(relPath, ROOT_DIR);
  try {
    const text = await Deno.readTextFile(fileUrl);
    return new Response(text, {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  } catch {
    return new Response("Not Found", { status: 404 });
  }
}

Deno.test("1. Open Agentic Web MVP Spec Compliance (12/12 checks pass)", async () => {
  const bundle = await loadAgenticSiteBundle("https://aidmesh.example/", localFetch);
  const report = auditOpenAgenticBundle(bundle);
  assertEquals(report.totalCount, 12);
  assertEquals(report.passedCount, 12, `Failed checks: ${JSON.stringify(report.checks.filter((c) => !c.passed))}`);
  assertEquals(report.compliant, true);
});

Deno.test("2. Fail-Closed Peer Policy Enforcement", async () => {
  const bundle = await loadAgenticSiteBundle("https://aidmesh.example/", localFetch);

  // Case A: Unlisted peer blocked fail-closed
  const policyBlock = new PolicyEngine(bundle.manifest, {
    onPeerConsentRequest: async () => "approve_once"
  });
  const blocked = await policyBlock.authorizePeerCall({
    sourceNetwork: "aid-coordinator",
    targetPeerId: "rogue-peer.evil",
    targetOrigin: "https://rogue.evil",
    targetAgent: "steal",
    payload: {}
  });
  assertEquals(blocked.approved, false);

  // Case B: Listed peer fails closed when no consent handler exists
  const policyNoHandler = new PolicyEngine(bundle.manifest, {});
  const noHandlerRes = await policyNoHandler.authorizePeerCall({
    sourceNetwork: "aid-coordinator",
    targetPeerId: "clinic-peer",
    targetOrigin: "st-jude-mobile-clinic.aidmesh.peer",
    targetAgent: "clinic_steward",
    payload: {}
  });
  assertEquals(noHandlerRes.approved, false);

  // Case C: Session consent caches subsequent calls
  let promptCalls = 0;
  const policySession = new PolicyEngine(bundle.manifest, {
    onPeerConsentRequest: async () => {
      promptCalls++;
      return "approve_session";
    }
  });
  const first = await policySession.authorizePeerCall({
    sourceNetwork: "aid-coordinator",
    targetPeerId: "clinic-peer",
    targetOrigin: "st-jude-mobile-clinic.aidmesh.peer",
    targetAgent: "clinic_steward",
    payload: {}
  });
  const second = await policySession.authorizePeerCall({
    sourceNetwork: "aid-coordinator",
    targetPeerId: "clinic-peer",
    targetOrigin: "st-jude-mobile-clinic.aidmesh.peer",
    targetAgent: "clinic_steward",
    payload: {}
  });
  assertEquals(first.approved, true);
  assertEquals(second.approved, true);
  assertEquals(promptCalls, 1);
});

Deno.test("3. WebMCP Registry: Schema Validation, Write Buffer & Irreversible Gate", async () => {
  const bundle = await loadAgenticSiteBundle("https://aidmesh.example/", localFetch);
  const store = new AidStateStore();

  let humanDecision = false;
  const policy = new PolicyEngine(bundle.manifest, {
    onIrreversibleConfirm: async () => humanDecision
  });
  const webmcp = new WebMCPRegistry(store, policy);

  // Schema validation rejects missing required fields
  const badReserve = await webmcp.invoke("reserve_supply_batch", { item: "insulin_cold_packs" });
  assertEquals(badReserve.ok, false);

  // Walk-in buffer safety enforced (available=24, buffer=6 => max 18)
  const overReserve = await webmcp.invoke("reserve_supply_batch", {
    item: "insulin_cold_packs",
    quantity: 20,
    destination: "East River"
  });
  assertEquals(overReserve.ok, false);

  // Valid write updates state
  const goodReserve = await webmcp.invoke("reserve_supply_batch", {
    item: "insulin_cold_packs",
    quantity: 6,
    destination: "Riverside Shelter"
  });
  assertEquals(goodReserve.ok, true);
  assertEquals(store.getSnapshot().clinicStock[0].available, 18);
  assertEquals(store.getSnapshot().clinicStock[0].reserved, 6);

  // Irreversible dispatch blocked when human cancels
  humanDecision = false;
  const cancelled = await webmcp.invoke("commit_emergency_dispatch", {
    vehicle_id: "unit-4x4-alpha",
    cargo: "6x insulin_cold_packs",
    destination: "Riverside Shelter"
  });
  assertEquals(cancelled.ok, false);
  assertEquals(cancelled.blocked, true);
  assertEquals(store.getSnapshot().dispatches.length, 0);

  // Irreversible dispatch succeeds when human confirms
  humanDecision = true;
  const confirmed = await webmcp.invoke("commit_emergency_dispatch", {
    vehicle_id: "unit-4x4-alpha",
    cargo: "6x insulin_cold_packs",
    destination: "Riverside Shelter"
  });
  assertEquals(confirmed.ok, true);
  assertEquals(store.getSnapshot().dispatches.length, 1);
});

Deno.test("4. End-to-End Orchestrator: Full Medical Dispatch & Public Mesh Alert", async () => {
  const bundle = await loadAgenticSiteBundle("https://aidmesh.example/", localFetch);
  const store = new AidStateStore();
  const policy = new PolicyEngine(bundle.manifest, {
    onPeerConsentRequest: async () => "approve_once",
    onIrreversibleConfirm: async () => true,
    onAudit: (e) => store.recordAudit(e)
  });
  const webmcp = new WebMCPRegistry(store, policy);
  const orchestrator = new AgenticOrchestrator({
    bundle,
    policyEngine: policy,
    webmcpRegistry: webmcp,
    stepDelayMs: 0
  });

  // Scenario 1: Medical Dispatch
  const res1 = await orchestrator.run(
    "Emergency in East River flood zone: we urgently need 6 packs of insulin cold-chain supplies dispatched."
  );
  assert(res1.context.dispatch, "Expected dispatch to be committed");
  assert(res1.context.reservation?.reservation_id, "Expected clinic reservation ID");
  assertEquals(store.getSnapshot().dispatches.length, 1);

  // Scenario 3: Broadcast Public Mesh Alert
  const res3 = await orchestrator.run(
    "Broadcast a critical community mesh alert warning East River residents about Oak Street Bridge."
  );
  assert(res3.context.alert?.alert_id, "Expected alert to be broadcasted");
  assertEquals(store.getSnapshot().alerts.length, 1);
});

Deno.test("5. JSON Schema Validator handles enums & minimums", () => {
  const schema = {
    type: "object",
    required: ["severity", "count"],
    properties: {
      severity: { type: "string", enum: ["info", "warning", "critical"] },
      count: { type: "integer", minimum: 1 }
    }
  };
  assertEquals(validateAgainstSchema({ severity: "critical", count: 3 }, schema).valid, true);
  assertEquals(validateAgainstSchema({ severity: "invalid", count: 0 }, schema).valid, false);
});
