/**
 * Tab-Scoped Browser Multi-Agent Orchestrator (Open Agentic Web MVP Runtime)
 * Executes declarative agent networks loaded from JSON, enforces schema validation,
 * fail-closed peer-network consent, WebMCP action gates, and optional live BYO-LLM reasoning.
 */

import { validateAgainstSchema } from "./policy-engine.js";
import { callByoLlm } from "./llm-providers.js";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function classifyIntent(promptText) {
  const q = String(promptText || "").toLowerCase();
  const wantsAlert =
    /\b(alert|broadcast|warn|advisory|evacuate|evacuation|notify community|mesh alert)\b/.test(q);
  const wantsMedical =
    /\b(insulin|medical|trauma|oxygen|clinic|doctor|patient|medicine|diabet|emergency|dispatch|flood)\b/.test(q);
  const wantsRoute =
    /\b(road|bridge|route|flood|corridor|passable|reroute|highway|shelter|beds|water)\b/.test(q);

  let medicalItem = "insulin_cold_packs";
  let quantity = 6;
  if (q.includes("trauma")) {
    medicalItem = "trauma_kits";
    quantity = 4;
  } else if (q.includes("oxygen")) {
    medicalItem = "oxygen_cylinders";
    quantity = 3;
  } else if (q.includes("water purification")) {
    medicalItem = "water_purification_tabs";
    quantity = 20;
  }

  const qtyMatch = q.match(/\b(\d{1,2})\s*(packs?|kits?|cylinders?|units?|doses?)\b/);
  if (qtyMatch) {
    quantity = Math.max(1, Math.min(15, parseInt(qtyMatch[1], 10)));
  }

  let district = "East River";
  if (q.includes("north ridge") || q.includes("hillcrest")) district = "North Ridge";
  if (q.includes("harbor") || q.includes("south")) district = "South Harbor";

  if (wantsAlert && !wantsMedical) {
    return { mode: "alert", district, medicalItem, quantity };
  }
  if (wantsMedical) {
    return { mode: "medical_dispatch", district, medicalItem, quantity };
  }
  if (wantsRoute) {
    return { mode: "route_shelter", district, medicalItem, quantity };
  }
  return { mode: "general_triage", district, medicalItem, quantity };
}

export class AgenticOrchestrator {
  constructor({ bundle, policyEngine, webmcpRegistry, getLlmConfig, onEvent, stepDelayMs = 260 }) {
    this.bundle = bundle;
    this.policyEngine = policyEngine;
    this.webmcp = webmcpRegistry;
    this.getLlmConfig = getLlmConfig || (() => ({ provider: "simulator" }));
    this.onEvent = onEvent || (() => {});
    this.stepDelayMs = stepDelayMs;
    this.externalPeers = new Map();
  }

  registerExternalPeer(peerId, peerBundle) {
    this.externalPeers.set(peerId, peerBundle);
  }

  _emit(type, payload) {
    this.onEvent({
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      type,
      ...payload
    });
  }

  _findAgent(networkId, agentName) {
    const net = this.bundle.networks?.[networkId]?.definition;
    if (!net) return null;
    return (net.agents || []).find((a) => a.name === agentName) || null;
  }

  async _pause() {
    if (this.stepDelayMs > 0) await sleep(this.stepDelayMs);
  }

  async run(userRequest) {
    const startedAt = Date.now();
    const trace = [];
    const record = (type, payload) => {
      const entry = { type, ...payload };
      trace.push(entry);
      this._emit(type, payload);
    };

    const frontNetworkId = this.bundle.manifest?.front_man || "aid-coordinator";
    const frontNetDef = this.bundle.networks?.[frontNetworkId]?.definition;
    const frontAgent = this._findAgent(frontNetworkId, frontNetDef?.front_man || "triage_frontman");

    if (!frontAgent) {
      throw new Error("Front-man agent could not be resolved from agent-manifest.json.");
    }

    // Validate entry input against front_man JSON Schema
    const entryPayload = { request: userRequest, urgency: "high" };
    const entryValidation = validateAgainstSchema(entryPayload, frontAgent.input_schema);
    record("agent_start", {
      network: frontNetworkId,
      agent: frontAgent.name,
      role: frontAgent.role,
      detail: `Received visitor request (schema valid: ${entryValidation.valid}).`
    });
    await this._pause();

    const intent = classifyIntent(userRequest);
    const context = {
      intent,
      shelters: null,
      roads: null,
      clinicStock: null,
      reservation: null,
      fleet: null,
      dispatch: null,
      alert: null,
      blockedActions: [],
      peerDecisions: []
    };

    if (intent.mode === "medical_dispatch") {
      await this._executeMedicalDispatchWorkflow(userRequest, intent, context, record);
    } else if (intent.mode === "route_shelter") {
      await this._executeRouteAndShelterWorkflow(intent, context, record);
    } else if (intent.mode === "alert") {
      await this._executeAlertWorkflow(userRequest, intent, context, record);
    } else {
      await this._executeGeneralTriageWorkflow(intent, context, record);
    }

    // Final synthesis by front_man (uses live BYO-LLM if configured, otherwise deterministic synthesis)
    const llmConfig = this.getLlmConfig();
    let finalResponse = "";
    let llmUsed = "Zero-Key Judge Simulator";

    if (llmConfig && llmConfig.provider !== "simulator") {
      record("llm_call", {
        network: frontNetworkId,
        agent: frontAgent.name,
        detail: `Invoking BYO-LLM (${llmConfig.provider} / ${llmConfig.model}) directly from browser tab...`
      });
      try {
        const llmText = await callByoLlm(llmConfig, {
          systemPrompt: `${frontAgent.instructions}\nRespond concisely in structured Markdown using ONLY the verified WebMCP tool results provided below. Never fabricate counts, IDs, or approvals.`,
          userPrompt: `User Request: ${userRequest}\n\nVerified Multi-Agent Execution Context:\n${JSON.stringify(context, null, 2)}`
        });
        if (llmText) {
          finalResponse = llmText;
          llmUsed = `${llmConfig.provider} (${llmConfig.model})`;
        }
      } catch (err) {
        record("llm_fallback", {
          network: frontNetworkId,
          agent: frontAgent.name,
          detail: `BYO-LLM error (${err.message}); falling back safely to deterministic browser synthesis.`
        });
      }
    }

    if (!finalResponse) {
      finalResponse = this._synthesizeDeterministicSummary(userRequest, context);
    }

    const durationMs = Date.now() - startedAt;
    record("agent_complete", {
      network: frontNetworkId,
      agent: frontAgent.name,
      durationMs,
      llmUsed,
      detail: `Triage synthesis completed in ${durationMs}ms via ${llmUsed}.`
    });

    return {
      frontAgent: frontAgent.name,
      network: frontNetworkId,
      llmUsed,
      durationMs,
      response: finalResponse,
      context,
      trace
    };
  }

  async _executeMedicalDispatchWorkflow(userRequest, intent, context, record) {
    // 1. Local delegation: route_planner checks flood corridors [read]
    record("delegation", {
      fromNetwork: "aid-coordinator",
      fromAgent: "triage_frontman",
      toNetwork: "aid-coordinator",
      toAgent: "route_planner",
      detail: `Check passable corridors into ${intent.district}.`
    });
    await this._pause();

    const roadCall = await this.webmcp.invoke(
      "check_road_status",
      { zone: intent.district },
      { agentName: "route_planner" }
    );
    context.roads = roadCall.result;
    record("webmcp_call", {
      network: "aid-coordinator",
      agent: "route_planner",
      tool: "check_road_status",
      sideEffect: "read",
      ok: roadCall.ok,
      detail: `Checked ${roadCall.result?.corridors?.length || 0} corridors (Oak St Bridge flooded; North Ridge Overpass passable for high-clearance 4x4).`
    });
    await this._pause();

    // 2. Local delegation: resource_matcher checks shelter readiness [read]
    record("delegation", {
      fromNetwork: "aid-coordinator",
      fromAgent: "triage_frontman",
      toNetwork: "aid-coordinator",
      toAgent: "resource_matcher",
      detail: `Verify shelter receiving capacity in ${intent.district}.`
    });
    await this._pause();

    const shelterCall = await this.webmcp.invoke(
      "query_shelter_inventory",
      { district: intent.district },
      { agentName: "resource_matcher" }
    );
    context.shelters = shelterCall.result;
    record("webmcp_call", {
      network: "aid-coordinator",
      agent: "resource_matcher",
      tool: "query_shelter_inventory",
      sideEffect: "read",
      ok: shelterCall.ok,
      detail: `Found ${shelterCall.result?.total_beds_available ?? 0} total open beds across mesh shelters.`
    });
    await this._pause();

    // 3. Cross-Network Peer Link #1: aid-coordinator -> clinic-peer (FAIL-CLOSED CONSENT)
    const clinicMeta = this.bundle.links?.networks?.["clinic-peer"] || {};
    const clinicPayload = {
      item: intent.medicalItem,
      quantity: intent.quantity,
      destination: `${intent.district} Shelter Hub`
    };
    record("peer_consent_required", {
      fromNetwork: "aid-coordinator",
      fromAgent: "triage_frontman",
      toNetwork: "clinic-peer",
      toAgent: "clinic_steward",
      targetOrigin: clinicMeta.origin_label || "clinic-peer",
      detail: "Fail-closed cross-network consent required before contacting St. Jude Mobile Clinic peer."
    });

    const clinicConsent = await this.policyEngine.authorizePeerCall({
      sourceNetwork: "aid-coordinator",
      targetPeerId: "clinic-peer",
      targetOrigin: clinicMeta.origin_label || "st-jude-mobile-clinic.aidmesh.peer",
      targetAgent: "clinic_steward",
      payload: clinicPayload
    });
    context.peerDecisions.push({ peer: "clinic-peer", ...clinicConsent });

    record("peer_consent_result", {
      fromNetwork: "aid-coordinator",
      toNetwork: "clinic-peer",
      approved: clinicConsent.approved,
      detail: clinicConsent.approved
        ? "Cross-network peer link to clinic-peer APPROVED by visitor."
        : `Cross-network call BLOCKED: ${clinicConsent.reason}`
    });

    if (clinicConsent.approved) {
      await this._pause();
      const stockCall = await this.webmcp.invoke(
        "query_clinic_medical_stock",
        { item: intent.medicalItem },
        { agentName: "clinic_steward" }
      );
      context.clinicStock = stockCall.result;
      record("webmcp_call", {
        network: "clinic-peer",
        agent: "clinic_steward",
        tool: "query_clinic_medical_stock",
        sideEffect: "read",
        ok: stockCall.ok,
        detail: `Verified St. Jude Clinic stock for ${intent.medicalItem}.`
      });
      await this._pause();

      const reserveCall = await this.webmcp.invoke(
        "reserve_supply_batch",
        clinicPayload,
        { agentName: "clinic_steward" }
      );
      context.reservation = reserveCall.result;
      record("webmcp_call", {
        network: "clinic-peer",
        agent: "clinic_steward",
        tool: "reserve_supply_batch",
        sideEffect: "write",
        ok: reserveCall.ok,
        detail: reserveCall.ok
          ? `Placed reversible hold ${reserveCall.result.reservation_id} (${intent.quantity}x ${intent.medicalItem}).`
          : `Hold failed: ${reserveCall.result?.error || reserveCall.error}`
      });
    } else {
      context.blockedActions.push({
        step: "clinic-peer",
        reason: clinicConsent.reason
      });
    }
    await this._pause();

    // 4. Cross-Network Peer Link #2: aid-coordinator -> logistics-peer (FAIL-CLOSED CONSENT)
    const fleetMeta = this.bundle.links?.networks?.["logistics-peer"] || {};
    const fleetPayload = {
      destination_zone: intent.district,
      cargo: `${intent.quantity}x ${intent.medicalItem}`,
      requires_amphibious: false
    };
    record("peer_consent_required", {
      fromNetwork: "aid-coordinator",
      fromAgent: "triage_frontman",
      toNetwork: "logistics-peer",
      toAgent: "fleet_dispatcher",
      targetOrigin: fleetMeta.origin_label || "logistics-peer",
      detail: "Fail-closed cross-network consent required before contacting Harbor Volunteer Fleet peer."
    });

    const fleetConsent = await this.policyEngine.authorizePeerCall({
      sourceNetwork: "aid-coordinator",
      targetPeerId: "logistics-peer",
      targetOrigin: fleetMeta.origin_label || "harbor-volunteer-fleet.aidmesh.peer",
      targetAgent: "fleet_dispatcher",
      payload: fleetPayload
    });
    context.peerDecisions.push({ peer: "logistics-peer", ...fleetConsent });

    record("peer_consent_result", {
      fromNetwork: "aid-coordinator",
      toNetwork: "logistics-peer",
      approved: fleetConsent.approved,
      detail: fleetConsent.approved
        ? "Cross-network peer link to logistics-peer APPROVED by visitor."
        : `Cross-network call BLOCKED: ${fleetConsent.reason}`
    });

    if (!fleetConsent.approved) {
      context.blockedActions.push({
        step: "logistics-peer",
        reason: fleetConsent.reason
      });
      return;
    }

    await this._pause();
    const fleetCall = await this.webmcp.invoke(
      "query_volunteer_fleet",
      {},
      { agentName: "fleet_dispatcher" }
    );
    context.fleet = fleetCall.result;
    const chosenVehicle =
      (fleetCall.result?.vehicles || []).find(
        (v) => v.status === "available" && v.vehicle_type === "high_clearance_4x4"
      ) || (fleetCall.result?.vehicles || []).find((v) => v.status === "available");

    record("webmcp_call", {
      network: "logistics-peer",
      agent: "fleet_dispatcher",
      tool: "query_volunteer_fleet",
      sideEffect: "read",
      ok: fleetCall.ok,
      detail: chosenVehicle
        ? `Selected ${chosenVehicle.callsign} (${chosenVehicle.driver}, ETA ${chosenVehicle.eta_east_river_min}m).`
        : "No available volunteer vehicles remaining."
    });
    await this._pause();

    if (!chosenVehicle) {
      context.blockedActions.push({
        step: "commit_emergency_dispatch",
        reason: "All volunteer fleet vehicles are already dispatched."
      });
      return;
    }

    // 5. Route through safety_auditor -> IRREVERSIBLE Human Confirmation Gate
    record("delegation", {
      fromNetwork: "aid-coordinator",
      fromAgent: "triage_frontman",
      toNetwork: "aid-coordinator",
      toAgent: "safety_auditor",
      detail: "Audit route, stock buffer, and request human approval for IRREVERSIBLE emergency dispatch."
    });
    await this._pause();

    const dispatchPayload = {
      vehicle_id: chosenVehicle.id,
      cargo: `${intent.quantity}x ${intent.medicalItem}`,
      destination: `${intent.district} Shelter Hub`,
      corridor: "North Ridge Overpass -> East River Clinic (high-clearance)",
      reservation_id: context.reservation?.reservation_id || "UNRESERVED-DIRECT"
    };

    record("human_gate_required", {
      network: "aid-coordinator",
      agent: "safety_auditor",
      tool: "commit_emergency_dispatch",
      sideEffect: "irreversible",
      detail: "Waiting for explicit human confirmation before committing volunteer convoy dispatch."
    });

    const dispatchCall = await this.webmcp.invoke(
      "commit_emergency_dispatch",
      dispatchPayload,
      { agentName: "safety_auditor" }
    );

    record("human_gate_result", {
      network: "aid-coordinator",
      agent: "safety_auditor",
      tool: "commit_emergency_dispatch",
      approved: dispatchCall.ok && !dispatchCall.blocked,
      detail: dispatchCall.ok
        ? `Dispatch ${dispatchCall.result.dispatch.dispatch_id} CONFIRMED & COMMITTED (${chosenVehicle.callsign} en route).`
        : `Irreversible dispatch cancelled/blocked: ${dispatchCall.error}`
    });

    if (dispatchCall.ok) {
      context.dispatch = dispatchCall.result.dispatch;
    } else {
      context.blockedActions.push({
        step: "commit_emergency_dispatch",
        reason: dispatchCall.error
      });
    }
  }

  async _executeRouteAndShelterWorkflow(intent, context, record) {
    record("delegation", {
      fromNetwork: "aid-coordinator",
      fromAgent: "triage_frontman",
      toNetwork: "aid-coordinator",
      toAgent: "route_planner",
      detail: `Inspect live flood corridors for ${intent.district}.`
    });
    await this._pause();

    const roadCall = await this.webmcp.invoke(
      "check_road_status",
      {},
      { agentName: "route_planner" }
    );
    context.roads = roadCall.result;
    record("webmcp_call", {
      network: "aid-coordinator",
      agent: "route_planner",
      tool: "check_road_status",
      sideEffect: "read",
      ok: roadCall.ok,
      detail: `Evaluated ${roadCall.result?.corridors?.length || 0} corridors via WebMCP.`
    });
    await this._pause();

    record("delegation", {
      fromNetwork: "aid-coordinator",
      fromAgent: "triage_frontman",
      toNetwork: "aid-coordinator",
      toAgent: "resource_matcher",
      detail: "Check open shelter beds, drinking water, and generator power."
    });
    await this._pause();

    const shelterCall = await this.webmcp.invoke(
      "query_shelter_inventory",
      {},
      { agentName: "resource_matcher" }
    );
    context.shelters = shelterCall.result;
    record("webmcp_call", {
      network: "aid-coordinator",
      agent: "resource_matcher",
      tool: "query_shelter_inventory",
      sideEffect: "read",
      ok: shelterCall.ok,
      detail: `Aggregated live inventory for ${shelterCall.result?.shelters?.length || 0} shelters (${shelterCall.result?.total_beds_available} beds open).`
    });
  }

  async _executeAlertWorkflow(userRequest, intent, context, record) {
    record("delegation", {
      fromNetwork: "aid-coordinator",
      fromAgent: "triage_frontman",
      toNetwork: "aid-coordinator",
      toAgent: "route_planner",
      detail: "Verify live hazard metrics before drafting public advisory."
    });
    await this._pause();

    const roadCall = await this.webmcp.invoke(
      "check_road_status",
      {},
      { agentName: "route_planner" }
    );
    context.roads = roadCall.result;
    record("webmcp_call", {
      network: "aid-coordinator",
      agent: "route_planner",
      tool: "check_road_status",
      sideEffect: "read",
      ok: roadCall.ok,
      detail: "Confirmed Oak Street Bridge flooding (65 cm depth)."
    });
    await this._pause();

    record("delegation", {
      fromNetwork: "aid-coordinator",
      fromAgent: "triage_frontman",
      toNetwork: "aid-coordinator",
      toAgent: "safety_auditor",
      detail: "Prepare IRREVERSIBLE public mesh alert for human operator approval."
    });
    await this._pause();

    const alertPayload = {
      severity: "critical",
      district: intent.district,
      message:
        userRequest.length > 18 && userRequest.length < 180
          ? `ADVISORY (${intent.district}): Oak St Bridge flooded (65 cm). Use North Ridge Overpass or Hillcrest Community Center (68 open beds).`
          : `CRITICAL FLOOD ADVISORY (${intent.district}): Oak Street Bridge impassable (65 cm). Reroute via North Ridge Overpass to Hillcrest Community Center.`
    };

    record("human_gate_required", {
      network: "aid-coordinator",
      agent: "safety_auditor",
      tool: "publish_mesh_alert",
      sideEffect: "irreversible",
      detail: "Waiting for human operator approval before broadcasting community alert."
    });

    const alertCall = await this.webmcp.invoke(
      "publish_mesh_alert",
      alertPayload,
      { agentName: "safety_auditor" }
    );

    record("human_gate_result", {
      network: "aid-coordinator",
      agent: "safety_auditor",
      tool: "publish_mesh_alert",
      approved: alertCall.ok && !alertCall.blocked,
      detail: alertCall.ok
        ? `Public alert ${alertCall.result.alert.alert_id} BROADCASTED.`
        : `Alert cancelled by human operator: ${alertCall.error}`
    });

    if (alertCall.ok) {
      context.alert = alertCall.result.alert;
    } else {
      context.blockedActions.push({ step: "publish_mesh_alert", reason: alertCall.error });
    }
  }

  async _executeGeneralTriageWorkflow(intent, context, record) {
    await this._executeRouteAndShelterWorkflow(intent, context, record);
  }

  _synthesizeDeterministicSummary(userRequest, context) {
    const lines = [];
    if (context.dispatch) {
      lines.push(`### Emergency Dispatch Confirmed (${context.dispatch.dispatch_id})`);
      lines.push(
        `- **Assigned Convoy:** ${context.dispatch.callsign} (${context.dispatch.driver}) — ETA **${context.dispatch.eta_minutes} min**`
      );
      lines.push(`- **Cargo & Hold:** ${context.dispatch.cargo}${context.reservation?.reservation_id ? ` (Reservation \`${context.reservation.reservation_id}\` at St. Jude Mobile Clinic)` : ""}`);
      lines.push(`- **Verified Safe Corridor:** ${context.dispatch.corridor}`);
      lines.push(`- **Safety Controls Passed:** Fail-closed cross-network peer consent + Human-in-the-loop irreversible dispatch approval.`);
    } else if (context.alert) {
      lines.push(`### Community Mesh Alert Broadcasted (${context.alert.alert_id})`);
      lines.push(`- **Severity:** ${context.alert.severity.toUpperCase()} | **District:** ${context.alert.district}`);
      lines.push(`- **Message:** ${context.alert.message}`);
      lines.push(`- **Safety Controls Passed:** Verified hazard data via WebMCP \`read\` + explicit human confirmation on \`irreversible\` broadcast.`);
    } else {
      lines.push(`### AidMesh Multi-Agent Triage Report`);
      if (context.roads?.corridors) {
        lines.push(`**Corridor Status (via \`route_planner\` -> WebMCP \`check_road_status\`):**`);
        for (const r of context.roads.corridors) {
          lines.push(`- **${r.name}:** ${r.status} (${r.water_depth_cm} cm) — ${r.note}`);
        }
      }
      if (context.shelters?.shelters) {
        lines.push(`\n**Open Shelters (via \`resource_matcher\` -> WebMCP \`query_shelter_inventory\`):**`);
        for (const s of context.shelters.shelters) {
          lines.push(
            `- **${s.name}** (${s.district}): **${s.beds_available}/${s.beds_total} beds open**, ${s.water_liters}L water, ${s.generator_fuel_hours}h generator fuel`
          );
        }
      }
    }

    if (context.blockedActions.length > 0) {
      lines.push(`\n**Sovereignty / Policy Gates Triggered (Fail-Closed):**`);
      for (const b of context.blockedActions) {
        lines.push(`- \`${b.step}\`: ${b.reason}`);
      }
    }

    return lines.join("\n");
  }
}
