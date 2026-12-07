/**
 * TriageWeb Main Browser Controller
 * Boots the Open Agentic Web runtime strictly inside the browser tab:
 * 1. Fetches live agent-manifest.json, links.json, .well-known/agent-card.json & *.network.json
 * 2. Runs automated 12-point MVP Compliance Audit
 * 3. Initializes Fail-Closed PolicyEngine, WebMCP Registry (navigator.modelContext), & Orchestrator
 * 4. Connects interactive Topology Graph, Live Operations Board, BYO-LLM Drawer, & External Peer Linker
 */

import { AidStateStore } from "./domain/aid-state.js";
import { loadAgenticSiteBundle } from "./runtime/manifest-loader.js";
import { PolicyEngine } from "./runtime/policy-engine.js";
import { WebMCPRegistry } from "./runtime/webmcp-registry.js";
import {
  PROVIDER_PRESETS,
  loadLlmConfig,
  saveLlmConfig,
  clearLlmConfig
} from "./runtime/llm-providers.js";
import { AgenticOrchestrator } from "./runtime/orchestrator.js";
import { auditOpenAgenticBundle } from "./runtime/spec-validator.js";
import { TopologyGraph } from "./ui/topology-graph.js";

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderSimpleMarkdown(md) {
  const lines = String(md || "").split("\n");
  let html = "";
  let inList = false;

  const formatInline = (text) =>
    escapeHtml(text)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      if (inList) {
        html += "</ul>";
        inList = false;
      }
      continue;
    }
    if (line.startsWith("### ")) {
      if (inList) {
        html += "</ul>";
        inList = false;
      }
      html += `<h3>${formatInline(line.slice(4))}</h3>`;
    } else if (line.startsWith("- ")) {
      if (!inList) {
        html += "<ul>";
        inList = true;
      }
      html += `<li>${formatInline(line.slice(2))}</li>`;
    } else {
      if (inList) {
        html += "</ul>";
        inList = false;
      }
      html += `<p>${formatInline(line)}</p>`;
    }
  }
  if (inList) html += "</ul>";
  return html;
}

class TriageWebApp {
  constructor() {
    this.stateStore = new AidStateStore();
    this.llmConfig = loadLlmConfig();
    this.bundle = null;
    this.auditReport = null;
    this.policyEngine = null;
    this.webmcp = null;
    this.orchestrator = null;
    this.topology = null;
    this.isRunning = false;
    this.connectedExternalPeers = [];
    this.activeJsonKey = "agent-manifest.json";
  }

  async init() {
    this._bindTabs();
    this._bindLlmModal();
    this._bindChatControls();
    this._bindExternalPeerForm();
    this._bindGlobalControls();

    const baseUrl = new URL("./", window.location.href).toString();
    this.bundle = await loadAgenticSiteBundle(baseUrl);
    this.auditReport = auditOpenAgenticBundle(this.bundle);

    this.policyEngine = new PolicyEngine(this.bundle.manifest, {
      onPeerConsentRequest: (req) => this._promptPeerConsent(req),
      onIrreversibleConfirm: (req) => this._promptHumanGate(req),
      onAudit: (entry) => this.stateStore.recordAudit(entry)
    });

    this.webmcp = new WebMCPRegistry(this.stateStore, this.policyEngine);

    this.orchestrator = new AgenticOrchestrator({
      bundle: this.bundle,
      policyEngine: this.policyEngine,
      webmcpRegistry: this.webmcp,
      getLlmConfig: () => this.llmConfig,
      onEvent: (evt) => this._handleRuntimeEvent(evt)
    });

    this.topology = new TopologyGraph(document.getElementById("topology-container"), {
      onSelectNode: ({ network, agent }) => this._renderNodeInspector(network, agent)
    });

    this.stateStore.subscribe((snap) => this._renderStateViews(snap));

    // Initial UI hydration
    this._updateLlmBadge();
    this._renderComplianceReport(this.auditReport);
    this._renderJsonViewer();
    this._renderWebMcpTools();
    this._renderNodeInspector("aid-coordinator", "triage_frontman");
    this._renderStateViews(this.stateStore.getSnapshot());
    this._appendWelcomeMessage();
  }

  _bindTabs() {
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.tab;
        this._switchTab(target);
      });
    });

    document.getElementById("compliance-pill").addEventListener("click", () => {
      this._switchTab("spec");
    });
  }

  _switchTab(tabName) {
    document.querySelectorAll(".tab-btn").forEach((b) => {
      const active = b.dataset.tab === tabName;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll(".tab-pane").forEach((pane) => {
      pane.classList.toggle("is-active", pane.id === `tab-${tabName}`);
    });
  }

  _bindGlobalControls() {
    document.getElementById("btn-reset-all").addEventListener("click", () => {
      this.stateStore.reset();
      this.policyEngine?.clearSessionConsents();
      this.topology?.resetHighlights();
      document.getElementById("trace-feed").innerHTML =
        '<div class="empty-state">Demo state &amp; session consents reset. Run any scenario to begin.</div>';
    });

    document.getElementById("btn-clear-trace").addEventListener("click", () => {
      document.getElementById("trace-feed").innerHTML =
        '<div class="empty-state">Trace cleared.</div>';
      this.topology?.resetHighlights();
    });

    document.getElementById("btn-clear-consents").addEventListener("click", () => {
      this.policyEngine?.clearSessionConsents();
      this.stateStore.recordAudit({
        category: "peer_consent",
        decision: "SESSION_REVOKED",
        source: "human_operator",
        target: "all_peer_networks",
        detail: "Visitor revoked all cached tab-session peer consents."
      });
    });

    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.getElementById(btn.dataset.closeModal).classList.add("hidden");
      });
    });
  }

  _bindLlmModal() {
    const modal = document.getElementById("modal-llm");
    const select = document.getElementById("llm-provider-select");
    const baseUrlInput = document.getElementById("llm-baseurl-input");
    const modelInput = document.getElementById("llm-model-input");
    const apiKeyInput = document.getElementById("llm-apikey-input");
    const noteEl = document.getElementById("llm-provider-note");

    const syncProviderFields = (providerKey, keepValues = false) => {
      const preset = PROVIDER_PRESETS[providerKey] || PROVIDER_PRESETS.simulator;
      noteEl.textContent = preset.note;
      const isSim = providerKey === "simulator";
      document.getElementById("field-llm-baseurl").classList.toggle("hidden", isSim);
      document.getElementById("field-llm-model").classList.toggle("hidden", isSim);
      document.getElementById("field-llm-apikey").classList.toggle("hidden", !preset.needsKey);
      if (!keepValues) {
        baseUrlInput.value = preset.defaultBaseUrl;
        modelInput.value = preset.defaultModel;
      }
    };

    document.getElementById("btn-open-llm").addEventListener("click", () => {
      select.value = this.llmConfig.provider || "simulator";
      baseUrlInput.value = this.llmConfig.baseUrl || "";
      modelInput.value = this.llmConfig.model || "";
      apiKeyInput.value = this.llmConfig.apiKey || "";
      syncProviderFields(select.value, true);
      modal.classList.remove("hidden");
    });

    select.addEventListener("change", () => syncProviderFields(select.value, false));

    document.getElementById("llm-config-form").addEventListener("submit", (e) => {
      e.preventDefault();
      this.llmConfig = {
        provider: select.value,
        baseUrl: baseUrlInput.value.trim(),
        model: modelInput.value.trim(),
        apiKey: apiKeyInput.value.trim()
      };
      saveLlmConfig(this.llmConfig);
      this._updateLlmBadge();
      modal.classList.add("hidden");
    });

    document.getElementById("btn-clear-llm").addEventListener("click", () => {
      clearLlmConfig();
      this.llmConfig = loadLlmConfig();
      this._updateLlmBadge();
      modal.classList.add("hidden");
    });
  }

  _updateLlmBadge() {
    const label = document.getElementById("active-llm-label");
    if (this.llmConfig.provider === "simulator") {
      label.textContent = "Zero-Key Simulator";
    } else {
      label.textContent = `${this.llmConfig.provider} (${this.llmConfig.model || "custom"})`;
    }
  }

  _bindChatControls() {
    const form = document.getElementById("chat-form");
    const input = document.getElementById("chat-input");

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text || this.isRunning) return;
      input.value = "";
      await this._runMission(text);
    });

    document.querySelectorAll(".chip-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (this.isRunning) return;
        const prompt = btn.dataset.prompt;
        await this._runMission(prompt);
      });
    });
  }

  async _runMission(promptText) {
    this.isRunning = true;
    const sendBtn = document.getElementById("btn-send");
    sendBtn.disabled = true;
    sendBtn.textContent = "Orchestrating…";

    this._appendMessage({ role: "user", author: "Visitor (Browser Tab)", body: promptText });
    this.topology.resetHighlights();

    const traceFeed = document.getElementById("trace-feed");
    if (traceFeed.querySelector(".empty-state")) {
      traceFeed.innerHTML = "";
    }

    try {
      const outcome = await this.orchestrator.run(promptText);
      this._appendMessage({
        role: "agent",
        author: `${outcome.network} :: ${outcome.frontAgent}`,
        meta: `${outcome.llmUsed} • ${outcome.durationMs}ms`,
        body: outcome.response,
        markdown: true
      });
    } catch (err) {
      this._appendMessage({
        role: "agent",
        author: "Runtime Error",
        body: `Execution error: ${err.message}`
      });
    } finally {
      this.isRunning = false;
      sendBtn.disabled = false;
      sendBtn.textContent = "Run Agent Network";
    }
  }

  _appendWelcomeMessage() {
    this._appendMessage({
      role: "agent",
      author: "aid-coordinator :: triage_frontman",
      meta: "Loaded from ./agent-manifest.json",
      markdown: true,
      body: [
        "### Welcome to TriageWeb (Open Agentic Web MVP)",
        "- **100% Browser-Native:** All 3 declarative JSON agent networks (`aid-coordinator`, `clinic-peer`, `logistics-peer`) were fetched live from static files and run inside this tab.",
        "- **Zero-Key Ready + BYO-LLM:** Click any **1-Click Judge Scenario** above to test cross-network peer consent and irreversible WebMCP confirmation immediately, or plug in your own OpenAI / Gemini / Mozilla Otari / Ollama key via **BYO-LLM**."
      ].join("\n")
    });
  }

  _appendMessage({ role, author, meta = "", body, markdown = false }) {
    const feed = document.getElementById("chat-feed");
    const div = document.createElement("div");
    div.className = `msg ${role === "user" ? "msg-user" : "msg-agent"}`;
    div.innerHTML = `
      <div class="msg-meta">
        <strong>${escapeHtml(author)}</strong>
        <span>${escapeHtml(meta || new Date().toLocaleTimeString())}</span>
      </div>
      <div class="msg-body">${markdown ? renderSimpleMarkdown(body) : `<p>${escapeHtml(body)}</p>`}</div>
    `;
    feed.appendChild(div);
    feed.scrollTop = feed.scrollHeight;
  }

  _handleRuntimeEvent(evt) {
    this.topology?.highlightEvent(evt);

    const feed = document.getElementById("trace-feed");
    const item = document.createElement("div");
    item.className = "trace-item";

    const badgeMap = {
      agent_start: ["AGENT START", "badge-cyan"],
      delegation: ["DELEGATE", "badge-cyan"],
      peer_consent_required: ["PEER CONSENT", "badge-violet"],
      peer_consent_result: [evt.approved ? "PEER ALLOWED" : "PEER BLOCKED", evt.approved ? "badge-emerald" : "badge-rose"],
      webmcp_call: [`WEBMCP ${(evt.sideEffect || "read").toUpperCase()}`, evt.sideEffect === "write" ? "badge-amber" : "badge-emerald"],
      human_gate_required: ["HUMAN GATE", "badge-rose"],
      human_gate_result: [evt.approved ? "CONFIRMED" : "CANCELLED", evt.approved ? "badge-emerald" : "badge-rose"],
      llm_call: ["BYO-LLM", "badge-violet"],
      llm_fallback: ["LLM FALLBACK", "badge-amber"],
      agent_complete: ["COMPLETE", "badge-emerald"]
    };

    const [label, cls] = badgeMap[evt.type] || [evt.type.toUpperCase(), "badge-muted"];
    const timeStr = new Date(evt.timestamp).toLocaleTimeString([], {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });

    item.innerHTML = `
      <span class="trace-time">${timeStr}</span>
      <span class="badge ${cls}">${label}</span>
      <span>${escapeHtml(evt.detail || "")}</span>
    `;
    feed.appendChild(item);
    feed.scrollTop = feed.scrollHeight;
  }

  _promptPeerConsent(req) {
    return new Promise((resolve) => {
      const modal = document.getElementById("modal-peer-consent");
      const box = document.getElementById("peer-consent-details");
      box.innerHTML = `
        <div><strong>Source Network:</strong> <code>${escapeHtml(req.sourceNetwork)}</code></div>
        <div><strong>Target Peer Network:</strong> <code>${escapeHtml(req.targetPeerId)}</code> (<code>${escapeHtml(req.targetOrigin)}</code>)</div>
        <div><strong>Target Agent:</strong> <code>${escapeHtml(req.targetAgent)}</code></div>
        <div><strong>Manifest Policy Check:</strong> <span class="badge badge-emerald">IN ALLOWED_PEERS</span></div>
        <div><strong>Data Payload to Transmit:</strong></div>
        <pre class="code-block">${escapeHtml(JSON.stringify(req.payload, null, 2))}</pre>
      `;

      const cleanup = () => {
        modal.classList.add("hidden");
        denyBtn.onclick = null;
        onceBtn.onclick = null;
        sessionBtn.onclick = null;
      };

      const denyBtn = document.getElementById("btn-peer-deny");
      const onceBtn = document.getElementById("btn-peer-once");
      const sessionBtn = document.getElementById("btn-peer-session");

      denyBtn.onclick = () => {
        cleanup();
        resolve(false);
      };
      onceBtn.onclick = () => {
        cleanup();
        resolve("approve_once");
      };
      sessionBtn.onclick = () => {
        cleanup();
        resolve("approve_session");
      };

      modal.classList.remove("hidden");
    });
  }

  _promptHumanGate(req) {
    return new Promise((resolve) => {
      const modal = document.getElementById("modal-human-gate");
      const box = document.getElementById("human-gate-details");
      box.innerHTML = `
        <div><strong>Requesting Agent:</strong> <code>${escapeHtml(req.agentName)}</code></div>
        <div><strong>WebMCP Tool:</strong> <code>${escapeHtml(req.toolName)}</code> <span class="badge badge-rose">IRREVERSIBLE</span></div>
        <div><strong>Real-World Impact:</strong> ${escapeHtml(req.impactSummary)}</div>
        <div><strong>Validated JSON Payload:</strong></div>
        <pre class="code-block">${escapeHtml(JSON.stringify(req.payload, null, 2))}</pre>
      `;

      const cancelBtn = document.getElementById("btn-gate-cancel");
      const confirmBtn = document.getElementById("btn-gate-confirm");
      const cleanup = () => {
        modal.classList.add("hidden");
        cancelBtn.onclick = null;
        confirmBtn.onclick = null;
      };

      cancelBtn.onclick = () => {
        cleanup();
        resolve(false);
      };
      confirmBtn.onclick = () => {
        cleanup();
        resolve(true);
      };

      modal.classList.remove("hidden");
    });
  }

  _renderNodeInspector(networkId, agentName) {
    const container = document.getElementById("node-inspector");
    const net = this.bundle?.networks?.[networkId]?.definition;
    const agent = (net?.agents || []).find((a) => a.name === agentName);
    if (!agent) {
      container.innerHTML = `<div class="empty-state">Select a node in the topology graph to inspect its declarative JSON schema &amp; instructions.</div>`;
      return;
    }

    const toolsHtml = (agent.tools || [])
      .map((t) => {
        if (t.type === "webmcp") {
          const cls =
            t.side_effect === "irreversible"
              ? "badge-rose"
              : t.side_effect === "write"
              ? "badge-amber"
              : "badge-emerald";
          return `<span class="badge ${cls}">${escapeHtml(t.name)} [${t.side_effect}]</span>`;
        }
        if (t.type === "peer_network") {
          return `<span class="badge badge-violet">peer:${escapeHtml(t.target)}</span>`;
        }
        return `<span class="badge badge-cyan">local:${escapeHtml(t.target)}</span>`;
      })
      .join(" ");

    container.innerHTML = `
      <h4>${escapeHtml(agent.name)}</h4>
      <div class="muted-text">${escapeHtml(agent.role)} • <code>${escapeHtml(networkId)}</code></div>
      <div class="inspector-kv">
        <label>Declarative Instructions</label>
        <p class="muted-text">${escapeHtml(agent.instructions)}</p>
      </div>
      <div class="inspector-kv">
        <label>Bound Tools &amp; Peers</label>
        <div style="display:flex;flex-wrap:wrap;gap:5px;">${toolsHtml}</div>
      </div>
      <div class="inspector-kv">
        <label>Input JSON Schema</label>
        <pre class="code-block" style="max-height:115px;">${escapeHtml(JSON.stringify(agent.input_schema, null, 2))}</pre>
      </div>
    `;
  }

  _renderStateViews(snap) {
    // 1. Live Alert Banner
    const banner = document.getElementById("live-alert-banner");
    if (snap.alerts.length > 0) {
      const latest = snap.alerts[0];
      banner.classList.remove("hidden");
      banner.innerHTML = `
        <div>
          <span class="badge badge-rose">${escapeHtml(latest.severity.toUpperCase())} MESH ALERT</span>
          <strong style="margin-left:6px;">${escapeHtml(latest.district)}:</strong>
          <span>${escapeHtml(latest.message)}</span>
        </div>
        <span class="muted-text" style="font-size:11px;">${escapeHtml(latest.alert_id)}</span>
      `;
    } else {
      banner.classList.add("hidden");
    }

    // 2. Ops Badge Counter (active dispatches + alerts)
    document.getElementById("ops-badge-count").textContent = String(
      snap.dispatches.length + snap.alerts.length
    );

    // 3. Operations Board
    const opsBoard = document.getElementById("ops-board");
    opsBoard.innerHTML = `
      <div class="card">
        <div class="section-subheader">
          <h3>Active Emergency Dispatches (Mutated by Irreversible WebMCP)</h3>
          <span class="badge ${snap.dispatches.length ? "badge-emerald" : "badge-muted"}">${snap.dispatches.length} Active</span>
        </div>
        ${
          snap.dispatches.length === 0
            ? '<div class="empty-state">No emergency dispatches committed yet. Run Scenario 1 and confirm the Human Gate to watch live state update.</div>'
            : snap.dispatches
                .map(
                  (d) => `
              <div class="ops-row">
                <div class="ops-row-top">
                  <strong>${escapeHtml(d.dispatch_id)} • ${escapeHtml(d.callsign)} (${escapeHtml(d.driver)})</strong>
                  <span class="badge badge-emerald">${escapeHtml(d.status)} • ETA ${d.eta_minutes}m</span>
                </div>
                <div class="ops-row-meta">Cargo: <strong>${escapeHtml(d.cargo)}</strong> → ${escapeHtml(d.destination)} via ${escapeHtml(d.corridor)}</div>
              </div>`
                )
                .join("")
        }
      </div>

      <div class="ops-columns">
        <div class="card">
          <div class="section-subheader">
            <h3>St. Jude Clinic Peer Stock</h3>
            <span class="badge badge-violet">clinic-peer</span>
          </div>
          ${snap.clinicStock
            .map(
              (s) => `
            <div class="ops-row">
              <div class="ops-row-top">
                <strong>${escapeHtml(s.name)}</strong>
                <span class="badge badge-cyan">${s.available} avail</span>
              </div>
              <div class="ops-row-meta">Reserved holds: <strong>${s.reserved}</strong> • Walk-in buffer: ${s.min_walkin_buffer} ${escapeHtml(s.unit)}</div>
            </div>`
            )
            .join("")}
        </div>

        <div class="card">
          <div class="section-subheader">
            <h3>Harbor Volunteer Fleet</h3>
            <span class="badge badge-violet">logistics-peer</span>
          </div>
          ${snap.fleet
            .map(
              (v) => `
            <div class="ops-row">
              <div class="ops-row-top">
                <strong>${escapeHtml(v.callsign)} (${escapeHtml(v.vehicle_type)})</strong>
                <span class="badge ${v.status === "available" ? "badge-emerald" : "badge-amber"}">${escapeHtml(v.status.toUpperCase())}</span>
              </div>
              <div class="ops-row-meta">${escapeHtml(v.driver)} • ${escapeHtml(v.location)} • ETA East River: ${v.eta_east_river_min}m</div>
            </div>`
            )
            .join("")}
        </div>

        <div class="card">
          <div class="section-subheader">
            <h3>Community Shelters</h3>
            <span class="badge badge-cyan">aid-coordinator</span>
          </div>
          ${snap.shelters
            .map(
              (s) => `
            <div class="ops-row">
              <div class="ops-row-top">
                <strong>${escapeHtml(s.name)}</strong>
                <span class="badge ${s.status === "open" ? "badge-emerald" : "badge-amber"}">${s.beds_available}/${s.beds_total} beds</span>
              </div>
              <div class="ops-row-meta">${escapeHtml(s.district)} • Water: ${s.water_liters}L • Generator: ${s.generator_fuel_hours}h</div>
            </div>`
            )
            .join("")}
        </div>

        <div class="card">
          <div class="section-subheader">
            <h3>Flood Corridors &amp; Bridges</h3>
            <span class="badge badge-cyan">route_planner</span>
          </div>
          ${snap.roads
            .map(
              (r) => `
            <div class="ops-row">
              <div class="ops-row-top">
                <strong>${escapeHtml(r.name)}</strong>
                <span class="badge ${r.status === "flooded" ? "badge-rose" : r.status === "clear" ? "badge-emerald" : "badge-amber"}">${escapeHtml(r.status)} (${r.water_depth_cm}cm)</span>
              </div>
              <div class="ops-row-meta">${escapeHtml(r.note)}</div>
            </div>`
            )
            .join("")}
        </div>
      </div>
    `;

    // 4. Security & Consent Audit Ledger
    const ledger = document.getElementById("audit-ledger-list");
    if (snap.auditLog.length === 0) {
      ledger.innerHTML =
        '<div class="empty-state">No consent or irreversible action events recorded yet.</div>';
    } else {
      ledger.innerHTML = snap.auditLog
        .map((a) => {
          const isBad = /DENIED|BLOCKED|CANCELLED/.test(a.decision);
          const isWarn = /REVOKED|WRITE/.test(a.decision);
          const cls = isBad ? "badge-rose" : isWarn ? "badge-amber" : "badge-emerald";
          return `
            <div class="ops-row">
              <div class="ops-row-top">
                <strong>${escapeHtml(a.source)} → ${escapeHtml(a.target)}</strong>
                <span class="badge ${cls}">${escapeHtml(a.decision)}</span>
              </div>
              <div class="ops-row-meta">${escapeHtml(a.detail)} • ${new Date(a.timestamp).toLocaleTimeString()}</div>
            </div>
          `;
        })
        .join("");
    }
  }

  _renderComplianceReport(report) {
    const pillText = document.getElementById("compliance-pill-text");
    const scoreBadge = document.getElementById("audit-score-badge");
    pillText.textContent = `${report.passedCount}/${report.totalCount} MVP Spec Checks Passing`;
    scoreBadge.textContent = `${report.passedCount} / ${report.totalCount} ${report.compliant ? "PASS" : "ISSUES"}`;
    scoreBadge.className = `badge ${report.compliant ? "badge-emerald" : "badge-amber"}`;

    const list = document.getElementById("compliance-list");
    list.innerHTML = report.checks
      .map(
        (c) => `
      <div class="compliance-item">
        <span class="compliance-icon ${c.passed ? "compliance-pass" : "compliance-fail"}">${c.passed ? "✓" : "✕"}</span>
        <div>
          <strong>${escapeHtml(c.title)}</strong>
          <div class="ops-row-meta">${escapeHtml(c.detail)}</div>
        </div>
      </div>`
      )
      .join("");
  }

  _renderJsonViewer() {
    const files = {
      "agent-manifest.json": this.bundle.manifest,
      "links.json": this.bundle.links,
      ".well-known/agent-card.json": this.bundle.agentCard,
      "aid-coordinator.network.json": this.bundle.networks["aid-coordinator"]?.definition,
      "clinic-peer.network.json": this.bundle.networks["clinic-peer"]?.definition,
      "logistics-peer.network.json": this.bundle.networks["logistics-peer"]?.definition
    };

    const tabsEl = document.getElementById("json-viewer-tabs");
    const codeEl = document.getElementById("json-viewer-code");

    const draw = () => {
      tabsEl.innerHTML = Object.keys(files)
        .map(
          (k) =>
            `<button type="button" class="json-tab ${k === this.activeJsonKey ? "is-active" : ""}" data-json-key="${escapeHtml(k)}">${escapeHtml(k)}</button>`
        )
        .join("");
      codeEl.textContent = JSON.stringify(files[this.activeJsonKey], null, 2);
      tabsEl.querySelectorAll(".json-tab").forEach((b) => {
        b.addEventListener("click", () => {
          this.activeJsonKey = b.dataset.jsonKey;
          draw();
        });
      });
    };
    draw();
  }

  _renderWebMcpTools() {
    const container = document.getElementById("webmcp-tools-list");
    const tools = this.webmcp.listTools();
    const samplePayloads = {
      query_shelter_inventory: { district: "East River" },
      check_road_status: { zone: "East River" },
      query_clinic_medical_stock: { item: "trauma_kits" },
      query_volunteer_fleet: {},
      reserve_supply_batch: { item: "trauma_kits", quantity: 2, destination: "Riverside Shelter" },
      commit_emergency_dispatch: {
        vehicle_id: "unit-boat-bravo",
        cargo: "2x trauma_kits",
        destination: "East River Clinic",
        corridor: "Oak Street Flood Channel (Rescue Boat)"
      },
      publish_mesh_alert: {
        severity: "warning",
        district: "South Harbor",
        message: "Harbor Civic Hall near capacity (9 beds left); redirect new arrivals to Hillcrest Center."
      }
    };

    container.innerHTML = tools
      .map((t) => {
        const cls =
          t.sideEffect === "irreversible"
            ? "badge-rose"
            : t.sideEffect === "write"
            ? "badge-amber"
            : "badge-emerald";
        return `
          <div class="tool-card">
            <div class="tool-card-top">
              <code>${escapeHtml(t.name)}</code>
              <span class="badge ${cls}">${t.sideEffect.toUpperCase()}</span>
            </div>
            <div class="muted-text">${escapeHtml(t.description)}</div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;">
              <span class="ops-row-meta">Network: <code>${escapeHtml(t.network)}</code></span>
              <button type="button" class="btn btn-secondary btn-test-tool" data-tool-name="${escapeHtml(t.name)}" style="padding:5px 9px;font-size:11.5px;">
                Test Tool
              </button>
            </div>
          </div>
        `;
      })
      .join("");

    container.querySelectorAll(".btn-test-tool").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const name = btn.dataset.toolName;
        const payload = samplePayloads[name] || {};
        const res = await this.webmcp.invoke(name, payload, {
          agentName: "manual_webmcp_inspector"
        });
        this._appendMessage({
          role: "agent",
          author: `WebMCP :: ${name}`,
          meta: `side_effect=${res.sideEffect || "read"}`,
          markdown: true,
          body: `### Direct WebMCP Result (\`${name}\`)\n- **Status:** ${res.ok ? "SUCCESS" : "BLOCKED / ERROR"}\n- **Output:** \`${JSON.stringify(res.result || res.error).slice(0, 260)}\``
        });
      });
    });
  }

  _bindExternalPeerForm() {
    const form = document.getElementById("external-peer-form");
    const input = document.getElementById("external-peer-url");
    const resultBox = document.getElementById("external-peer-result");

    document.getElementById("btn-audit-self").addEventListener("click", async () => {
      const baseUrl = new URL("./", window.location.href).toString();
      this.bundle = await loadAgenticSiteBundle(baseUrl);
      this.auditReport = auditOpenAgenticBundle(this.bundle);
      this._renderComplianceReport(this.auditReport);
      resultBox.classList.remove("hidden");
      resultBox.innerHTML = `<span class="badge badge-emerald">SELF-AUDIT COMPLETE</span> Verified ${this.auditReport.passedCount}/${this.auditReport.totalCount} MVP checks on <code>${escapeHtml(baseUrl)}</code>.`;
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const rawUrl = input.value.trim();
      if (!rawUrl) return;
      resultBox.classList.remove("hidden");
      resultBox.textContent = `Fetching ${rawUrl} agent-manifest.json over CORS…`;

      try {
        const peerBundle = await loadAgenticSiteBundle(rawUrl);
        const peerAudit = auditOpenAgenticBundle(peerBundle);
        const host = new URL(rawUrl).host;
        const peerId = `ext-${host.replace(/[^a-z0-9]/gi, "-").slice(0, 22)}`;
        const firstNet = Object.values(peerBundle.networks)[0]?.definition;
        const frontAgent = firstNet?.front_man || "remote_frontman";

        this.orchestrator.registerExternalPeer(peerId, peerBundle);
        this.connectedExternalPeers.push({ id: peerId, host, frontAgent });
        this.topology.setExternalPeers(this.connectedExternalPeers);

        this.stateStore.recordAudit({
          category: "external_peer_link",
          decision: peerAudit.compliant ? "LINKED_COMPLIANT" : "LINKED_PARTIAL",
          source: "visitor_browser",
          target: rawUrl,
          detail: `Audited external Open Agentic Website (${peerAudit.passedCount}/${peerAudit.totalCount} MVP checks).`
        });

        resultBox.innerHTML = `
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
            <span class="badge ${peerAudit.compliant ? "badge-emerald" : "badge-amber"}">${peerAudit.passedCount}/${peerAudit.totalCount} MVP CHECKS</span>
            <strong>${escapeHtml(peerBundle.manifest?.site_name || host)}</strong>
          </div>
          <div class="ops-row-meta">Linked into browser topology as <code>${escapeHtml(peerId)} :: ${escapeHtml(frontAgent)}</code>.</div>
        `;
      } catch (err) {
        resultBox.innerHTML = `
          <span class="badge badge-rose">FETCH / CORS FAILED</span>
          <span style="margin-left:6px;">${escapeHtml(err.message)} — Verify the target site publishes <code>agent-manifest.json</code> with <code>Access-Control-Allow-Origin: *</code>.</span>
        `;
      }
    });
  }
}

const app = new TriageWebApp();
app.init().catch((err) => {
  console.error("TriageWeb boot failed:", err);
  document.body.innerHTML = `<div style="padding:32px;color:#fb7185;font-family:monospace;">TriageWeb failed to boot: ${err.message}</div>`;
});
