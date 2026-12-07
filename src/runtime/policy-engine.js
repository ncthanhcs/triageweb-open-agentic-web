/**
 * Fail-Closed Security Policy Engine & JSON Schema Validator
 * Enforces allowed_peers, cross-network consent, and read/write/irreversible gates.
 */

export function matchesPeerRule(target, rule) {
  if (!target || !rule) return false;
  if (rule === target) return true;
  if (rule === "*") return true;

  // Wildcard host pattern like https://*.github.io
  if (rule.includes("*")) {
    const escaped = rule
      .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
      .replace(/\\\*/g, "[^/]+");
    const regex = new RegExp(`^${escaped}$`, "i");
    return regex.test(target);
  }

  // Origin prefix match if rule is an https:// URL
  if (rule.startsWith("http://") || rule.startsWith("https://")) {
    try {
      const ruleOrigin = new URL(rule).origin;
      const targetOrigin = new URL(target).origin;
      return ruleOrigin === targetOrigin;
    } catch {
      return false;
    }
  }
  return false;
}

export function validateAgainstSchema(payload, schema) {
  if (!schema || typeof schema !== "object") {
    return { valid: true, errors: [] };
  }
  const errors = [];
  if (schema.type === "object") {
    if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
      return { valid: false, errors: ["Payload must be a JSON object."] };
    }
    const required = Array.isArray(schema.required) ? schema.required : [];
    for (const key of required) {
      if (payload[key] === undefined || payload[key] === null || payload[key] === "") {
        errors.push(`Missing required field "${key}".`);
      }
    }
    const props = schema.properties || {};
    for (const [key, propSchema] of Object.entries(props)) {
      const val = payload[key];
      if (val === undefined || val === null) continue;
      if (propSchema.type === "string" && typeof val !== "string") {
        errors.push(`Field "${key}" must be a string.`);
      } else if (propSchema.type === "integer" && (!Number.isInteger(val))) {
        errors.push(`Field "${key}" must be an integer.`);
      } else if (propSchema.type === "number" && typeof val !== "number") {
        errors.push(`Field "${key}" must be a number.`);
      } else if (propSchema.type === "boolean" && typeof val !== "boolean") {
        errors.push(`Field "${key}" must be a boolean.`);
      }
      if (Array.isArray(propSchema.enum) && !propSchema.enum.includes(val)) {
        errors.push(`Field "${key}" must be one of: ${propSchema.enum.join(", ")}.`);
      }
      if (typeof propSchema.minimum === "number" && typeof val === "number" && val < propSchema.minimum) {
        errors.push(`Field "${key}" must be >= ${propSchema.minimum}.`);
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

export class PolicyEngine {
  constructor(manifest, { onPeerConsentRequest, onIrreversibleConfirm, onAudit } = {}) {
    this.manifest = manifest || {};
    this.sessionApprovedPeers = new Set();
    this.onPeerConsentRequest = onPeerConsentRequest || null;
    this.onIrreversibleConfirm = onIrreversibleConfirm || null;
    this.onAudit = onAudit || (() => {});
  }

  isPeerAllowedByManifest(peerIdOrUrl) {
    const policy = this.manifest.peer_policy || "fail-closed";
    const allowed = Array.isArray(this.manifest.allowed_peers)
      ? this.manifest.allowed_peers
      : [];

    if (policy === "deny-all") return false;
    if (policy === "open") return true;

    return allowed.some((rule) => matchesPeerRule(peerIdOrUrl, rule));
  }

  async authorizePeerCall({ sourceNetwork, targetPeerId, targetOrigin, targetAgent, payload }) {
    const allowedByPolicy =
      this.isPeerAllowedByManifest(targetPeerId) ||
      (targetOrigin ? this.isPeerAllowedByManifest(targetOrigin) : false);

    if (!allowedByPolicy) {
      this.onAudit({
        category: "peer_policy",
        decision: "BLOCKED_FAIL_CLOSED",
        source: sourceNetwork,
        target: `${targetPeerId} (${targetOrigin || "unknown"})`,
        detail: "Target peer is not in agent-manifest.json allowed_peers."
      });
      return {
        approved: false,
        reason: `Fail-closed block: "${targetPeerId}" is not authorized in allowed_peers.`
      };
    }

    if (this.sessionApprovedPeers.has(targetPeerId)) {
      this.onAudit({
        category: "peer_consent",
        decision: "ALLOWED_SESSION_CACHE",
        source: sourceNetwork,
        target: `${targetPeerId}::${targetAgent}`,
        detail: "Previously approved by visitor for this browser tab session."
      });
      return { approved: true, cached: true };
    }

    // Fail-closed: if no consent handler is registered, refuse execution.
    if (typeof this.onPeerConsentRequest !== "function") {
      this.onAudit({
        category: "peer_consent",
        decision: "DENIED_NO_HANDLER",
        source: sourceNetwork,
        target: `${targetPeerId}::${targetAgent}`,
        detail: "Fail-closed: no interactive visitor consent handler available."
      });
      return {
        approved: false,
        reason: "Fail-closed: explicit visitor consent handler is required."
      };
    }

    const decision = await this.onPeerConsentRequest({
      sourceNetwork,
      targetPeerId,
      targetOrigin,
      targetAgent,
      payload
    });

    if (decision === "approve_session") {
      this.sessionApprovedPeers.add(targetPeerId);
      this.onAudit({
        category: "peer_consent",
        decision: "APPROVED_SESSION",
        source: sourceNetwork,
        target: `${targetPeerId}::${targetAgent}`,
        detail: "Visitor granted cross-network peer consent for this session."
      });
      return { approved: true, scope: "session" };
    }

    if (decision === "approve_once" || decision === true) {
      this.onAudit({
        category: "peer_consent",
        decision: "APPROVED_ONCE",
        source: sourceNetwork,
        target: `${targetPeerId}::${targetAgent}`,
        detail: "Visitor granted single-use cross-network peer consent."
      });
      return { approved: true, scope: "once" };
    }

    this.onAudit({
      category: "peer_consent",
      decision: "DENIED_BY_USER",
      source: sourceNetwork,
      target: `${targetPeerId}::${targetAgent}`,
      detail: "Visitor denied cross-network data transfer (fail-closed)."
    });
    return { approved: false, reason: "Visitor denied cross-network peer consent." };
  }

  async authorizeSideEffect({ toolName, sideEffect, agentName, payload, impactSummary }) {
    if (sideEffect === "read") {
      return { approved: true };
    }
    if (sideEffect === "write") {
      this.onAudit({
        category: "webmcp_write",
        decision: "EXECUTED_REVERSIBLE",
        source: agentName,
        target: toolName,
        detail: impactSummary || "Reversible browser state update executed."
      });
      return { approved: true };
    }

    // Irreversible action MUST wait for explicit human confirmation in the browser.
    if (typeof this.onIrreversibleConfirm !== "function") {
      this.onAudit({
        category: "irreversible_gate",
        decision: "BLOCKED_NO_CONFIRM_GATE",
        source: agentName,
        target: toolName,
        detail: "Fail-closed: irreversible action blocked without human confirmation handler."
      });
      return {
        approved: false,
        reason: "Fail-closed: irreversible action requires human confirmation."
      };
    }

    const confirmed = await this.onIrreversibleConfirm({
      toolName,
      sideEffect,
      agentName,
      payload,
      impactSummary
    });

    this.onAudit({
      category: "irreversible_gate",
      decision: confirmed ? "HUMAN_CONFIRMED" : "HUMAN_CANCELLED",
      source: agentName,
      target: toolName,
      detail: impactSummary || `Human ${confirmed ? "confirmed" : "cancelled"} irreversible action.`
    });

    return confirmed
      ? { approved: true }
      : { approved: false, reason: "Action cancelled by human operator." };
  }

  clearSessionConsents() {
    this.sessionApprovedPeers.clear();
  }
}
