/**
 * Interactive SVG Multi-Agent Topology Graph
 * Visualizes local origin network, cross-network peers, active delegations,
 * WebMCP tool boundaries, and node inspection on click.
 */

const NODE_LAYOUT = {
  "aid-coordinator::triage_frontman": {
    x: 248,
    y: 122,
    network: "aid-coordinator",
    agent: "triage_frontman",
    label: "triage_frontman",
    sub: "Front-Man Orchestrator",
    kind: "frontman"
  },
  "aid-coordinator::resource_matcher": {
    x: 112,
    y: 234,
    network: "aid-coordinator",
    agent: "resource_matcher",
    label: "resource_matcher",
    sub: "Shelters & Water [READ/WRITE]",
    kind: "local"
  },
  "aid-coordinator::route_planner": {
    x: 248,
    y: 318,
    network: "aid-coordinator",
    agent: "route_planner",
    label: "route_planner",
    sub: "Flood Corridors [READ]",
    kind: "local"
  },
  "aid-coordinator::safety_auditor": {
    x: 384,
    y: 234,
    network: "aid-coordinator",
    agent: "safety_auditor",
    label: "safety_auditor",
    sub: "Human Gate [IRREVERSIBLE]",
    kind: "safety"
  },
  "clinic-peer::clinic_steward": {
    x: 634,
    y: 118,
    network: "clinic-peer",
    agent: "clinic_steward",
    label: "clinic_steward",
    sub: "St. Jude Clinic Peer",
    kind: "peer"
  },
  "logistics-peer::fleet_dispatcher": {
    x: 634,
    y: 274,
    network: "logistics-peer",
    agent: "fleet_dispatcher",
    label: "fleet_dispatcher",
    sub: "Harbor Fleet Peer",
    kind: "peer"
  }
};

const EDGES = [
  { id: "e-front-res", from: "aid-coordinator::triage_frontman", to: "aid-coordinator::resource_matcher", crossOrigin: false },
  { id: "e-front-route", from: "aid-coordinator::triage_frontman", to: "aid-coordinator::route_planner", crossOrigin: false },
  { id: "e-front-safety", from: "aid-coordinator::triage_frontman", to: "aid-coordinator::safety_auditor", crossOrigin: false },
  { id: "e-front-clinic", from: "aid-coordinator::triage_frontman", to: "clinic-peer::clinic_steward", crossOrigin: true },
  { id: "e-front-fleet", from: "aid-coordinator::triage_frontman", to: "logistics-peer::fleet_dispatcher", crossOrigin: true }
];

export class TopologyGraph {
  constructor(containerEl, { onSelectNode } = {}) {
    this.containerEl = containerEl;
    this.onSelectNode = onSelectNode || (() => {});
    this.activeNodeKey = null;
    this.activeEdgeId = null;
    this.selectedNodeKey = "aid-coordinator::triage_frontman";
    this.nodeStatuses = new Map();
    this.externalNodes = [];
    this.render();
  }

  setExternalPeers(peers = []) {
    this.externalNodes = peers.slice(0, 2).map((p, idx) => ({
      key: `${p.id}::${p.frontAgent}`,
      x: 615,
      y: 342 + idx * 54,
      network: p.id,
      agent: p.frontAgent,
      label: p.frontAgent,
      sub: `External: ${p.host}`,
      kind: "external"
    }));
    this.render();
  }

  highlightEvent(evt) {
    if (evt.type === "agent_start" || evt.type === "webmcp_call" || evt.type === "llm_call") {
      const key = `${evt.network}::${evt.agent}`;
      this.activeNodeKey = key;
      this.nodeStatuses.set(key, evt.sideEffect === "irreversible" ? "gate" : "active");
    } else if (evt.type === "delegation") {
      const fromKey = `${evt.fromNetwork}::${evt.fromAgent}`;
      const toKey = `${evt.toNetwork}::${evt.toAgent}`;
      this.activeNodeKey = toKey;
      const edge = EDGES.find((e) => e.from === fromKey && e.to === toKey);
      this.activeEdgeId = edge ? edge.id : null;
      this.nodeStatuses.set(toKey, "active");
    } else if (evt.type === "peer_consent_required") {
      const fromKey = `${evt.fromNetwork}::${evt.fromAgent}`;
      const toKey = `${evt.toNetwork}::${evt.toAgent}`;
      const edge = EDGES.find((e) => e.from === fromKey && e.to === toKey);
      this.activeEdgeId = edge ? edge.id : null;
      this.activeNodeKey = toKey;
      this.nodeStatuses.set(toKey, "consent");
    } else if (evt.type === "peer_consent_result") {
      const peerKey =
        evt.toNetwork === "clinic-peer"
          ? "clinic-peer::clinic_steward"
          : "logistics-peer::fleet_dispatcher";
      this.nodeStatuses.set(peerKey, evt.approved ? "done" : "blocked");
    } else if (evt.type === "human_gate_required") {
      this.activeNodeKey = `${evt.network}::${evt.agent}`;
      this.nodeStatuses.set(this.activeNodeKey, "gate");
    } else if (evt.type === "human_gate_result") {
      const key = `${evt.network}::${evt.agent}`;
      this.nodeStatuses.set(key, evt.approved ? "done" : "blocked");
    } else if (evt.type === "agent_complete") {
      this.activeNodeKey = `${evt.network}::${evt.agent}`;
      this.activeEdgeId = null;
      this.nodeStatuses.set(this.activeNodeKey, "done");
    }
    this.render();
  }

  resetHighlights() {
    this.activeNodeKey = null;
    this.activeEdgeId = null;
    this.nodeStatuses.clear();
    this.render();
  }

  render() {
    const viewHeight = this.externalNodes.length > 0 ? 450 : 378;
    const allNodes = [...Object.entries(NODE_LAYOUT).map(([key, v]) => ({ key, ...v })), ...this.externalNodes];

    const edgesSvg = EDGES.map((edge) => {
      const a = NODE_LAYOUT[edge.from];
      const b = NODE_LAYOUT[edge.to];
      const isActive = this.activeEdgeId === edge.id;
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      const cls = [
        "topo-edge",
        edge.crossOrigin ? "topo-edge-peer" : "topo-edge-local",
        isActive ? "topo-edge-active" : ""
      ].join(" ");
      return `
        <g class="topo-edge-group">
          <line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="${cls}" />
          ${
            edge.crossOrigin
              ? `<rect x="${midX - 42}" y="${midY - 9}" width="84" height="18" rx="9" class="topo-pill-bg" />
                 <text x="${midX}" y="${midY + 3.5}" text-anchor="middle" class="topo-pill-text">FAIL-CLOSED</text>`
              : ""
          }
        </g>
      `;
    }).join("");

    const externalEdgesSvg = this.externalNodes
      .map((ext) => {
        const a = NODE_LAYOUT["aid-coordinator::triage_frontman"];
        return `<line x1="${a.x}" y1="${a.y}" x2="${ext.x}" y2="${ext.y}" class="topo-edge topo-edge-peer" />`;
      })
      .join("");

    const nodesSvg = allNodes
      .map((n) => {
        const isActive = this.activeNodeKey === n.key;
        const isSelected = this.selectedNodeKey === n.key;
        const status = this.nodeStatuses.get(n.key) || "idle";
        const w = n.kind === "frontman" ? 170 : 156;
        const h = 48;
        return `
          <g class="topo-node topo-kind-${n.kind} topo-status-${status} ${isActive ? "is-active" : ""} ${isSelected ? "is-selected" : ""}"
             data-node-key="${n.key}" data-network="${n.network}" data-agent="${n.agent}"
             transform="translate(${n.x - w / 2}, ${n.y - h / 2})"
             role="button" tabindex="0">
            <rect width="${w}" height="${h}" rx="10" class="topo-node-rect" />
            <circle cx="14" cy="18" r="4.5" class="topo-node-dot" />
            <text x="26" y="21" class="topo-node-title">${n.label}</text>
            <text x="14" y="37" class="topo-node-sub">${n.sub}</text>
          </g>
        `;
      })
      .join("");

    this.containerEl.innerHTML = `
      <svg viewBox="0 0 784 ${viewHeight}" class="topology-svg" aria-label="Open Agentic Web Multi-Agent Topology">
        <!-- Local Origin Boundary -->
        <rect x="16" y="20" width="464" height="340" rx="16" class="topo-zone topo-zone-local" />
        <text x="32" y="44" class="topo-zone-label">LOCAL ORIGIN • aid-coordinator.network.json (Browser Runtime)</text>

        <!-- Peer Origin Boundary 1 -->
        <rect x="504" y="20" width="264" height="156" rx="16" class="topo-zone topo-zone-peer" />
        <text x="520" y="44" class="topo-zone-label">PEER • clinic-peer.network.json</text>
        <text x="520" y="61" class="topo-zone-sub">st-jude-mobile-clinic.aidmesh.peer</text>

        <!-- Peer Origin Boundary 2 -->
        <rect x="504" y="196" width="264" height="164" rx="16" class="topo-zone topo-zone-peer" />
        <text x="520" y="220" class="topo-zone-label">PEER • logistics-peer.network.json</text>
        <text x="520" y="237" class="topo-zone-sub">harbor-volunteer-fleet.aidmesh.peer</text>

        ${edgesSvg}
        ${externalEdgesSvg}
        ${nodesSvg}
      </svg>
    `;

    this.containerEl.querySelectorAll(".topo-node").forEach((el) => {
      const handleSelect = () => {
        this.selectedNodeKey = el.dataset.nodeKey;
        this.render();
        this.onSelectNode({
          network: el.dataset.network,
          agent: el.dataset.agent
        });
      };
      el.addEventListener("click", handleSelect);
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleSelect();
        }
      });
    });
  }
}
