# TriageWeb — Open Agentic Web for Crisis & Mutual-Aid Coordination

> **Live Demo:** https://ncthanhcs.github.io/triageweb-open-agentic-web/  
> **Manifest:** https://ncthanhcs.github.io/triageweb-open-agentic-web/agent-manifest.json  
> **A2A Agent Card:** https://ncthanhcs.github.io/triageweb-open-agentic-web/.well-known/agent-card.json

> **100% browser-native, zero-backend Open Agentic Website** enabling local communities, mobile clinics, shelters, and volunteer fleets to coordinate disaster relief through declarative JSON agent networks, fail-closed cross-network peer linking, WebMCP browser tools, and BYO-LLM user sovereignty.

![TriageWeb Live Multi-Agent Topology and Execution Trace](./screenshots/01-triageweb-live-topology.png)

[![Spec Compliance](https://img.shields.io/badge/Open_Agentic_Web_MVP-12%2F12_Passing-10b981)](#open-agentic-web-mvp-compliance)
[![Runtime](https://img.shields.io/badge/Runtime-100%25_Browser_ESM-06b6d4)](#architecture)
[![WebMCP](https://img.shields.io/badge/WebMCP-read%20%7C%20write%20%7C%20irreversible-a78bfa)](#webmcp-browser-tools)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

---

## Why TriageWeb?

During floods, earthquakes, and local outages, community responders—shelters, mobile medical clinics, and volunteer drivers—cannot rely on centralized, proprietary SaaS platforms or walled-garden AI clouds.

**TriageWeb** demonstrates how the **Open Agentic Web** turns ordinary static HTTPS websites into a resilient, decentralized coordination mesh:
- **Any clinic, shelter, or NGO** can publish a plain static JSON blueprint (`agent-manifest.json` + `*.network.json`) on GitHub Pages, Vercel, or Netlify.
- **No central server or proprietary backend** is needed: the entire multi-agent orchestrator runs inside the visitor's browser tab using standard HTML, CSS, JavaScript, CORS, and HTTPS.
- **Visitor Sovereignty first:**
  - **BYO-LLM:** Visitors choose their own LLM provider (OpenAI, Mozilla Otari / OpenAI-compatible gateway, Google Gemini, Anthropic Claude, or 100% private local Ollama)—keys remain strictly in browser `sessionStorage` and never touch a third-party server.
  - **Zero-Key Judge Mode:** Includes a built-in deterministic runtime so anyone can test full multi-agent delegation, fail-closed peer consent, and WebMCP state mutations immediately without entering an API key.
  - **Fail-Closed Cross-Network Peer Consent:** Cross-origin agent calls are validated against `allowed_peers` and pause for explicit human approval before transmitting any data.
  - **Human-in-the-Loop Irreversible Gates:** Every WebMCP action is classified as `read`, `write`, or `irreversible`; irreversible actions (dispatching a rescue vehicle or broadcasting a public alert) strictly require human confirmation in the browser.

---

## Architecture

```
Ordinary Static Website (GitHub Pages / Vercel / Netlify + CORS)
 ├── agent-manifest.json              # Site-level manifest (front_man, allowed_peers, peer_policy)
 ├── links.json                       # Fail-closed symbolic peer-link map
 ├── .well-known/agent-card.json      # A2A-compatible discovery card
 └── networks/
      ├── aid-coordinator.network.json  # Local front-man (triage_frontman, resource_matcher, route_planner, safety_auditor)
      ├── clinic-peer.network.json      # Peer network: St. Jude Mobile Clinic (clinic_steward)
      └── logistics-peer.network.json   # Peer network: Harbor Volunteer Fleet (fleet_dispatcher)

Browser Tab Runtime (Zero-Build ES Modules)
 ├── manifest-loader.js   → Fetches & resolves self + external CORS Open Agentic Websites
 ├── policy-engine.js     → Fail-closed allowed_peers enforcement + JSON Schema validation
 ├── webmcp-registry.js   → Registers 7 typed tools on navigator.modelContext (read/write/irreversible)
 ├── llm-providers.js     → Session-only BYO-LLM (Simulator, OpenAI, Otari/Compatible, Gemini, Claude, Ollama)
 ├── orchestrator.js      → Tab-scoped multi-agent delegation & live trace emitter
 └── spec-validator.js    → Reusable 12-check Open Agentic Web MVP Compliance Auditor
```

---

## Open Agentic Web MVP Compliance

TriageWeb ships with a **live 12-point MVP Compliance Auditor** (`src/runtime/spec-validator.js`) that validates both TriageWeb itself and **any external Open Agentic Website URL** pasted by a user or judge:

1. `agent-manifest.json` reachable and valid JSON
2. Schema `version` and `spec_profile` declared
3. `front_man` entry network resolves cleanly
4. `peer_policy` and `allowed_peers` allowlist declared
5. `links.json` symbolic peer map valid and fail-closed
6. `.well-known/agent-card.json` A2A discovery card valid
7. Declarative data-only network profiles (`data_only_profile: true`)
8. Every network declares a valid `front_man` agent
9. Every agent declares unique `name`, `description`, `instructions`, and JSON `input_schema`
10. All `local_agent` and `peer_network` references resolve
11. All WebMCP tool bindings declare explicit `side_effect` (`read` | `write` | `irreversible`)
12. Human-sovereignty controls active (session-only BYO-LLM, fail-closed peer consent, irreversible human gate)

---

## WebMCP Browser Tools

All tools are exposed through `WebMCPRegistry` and bridged to `window.navigator.modelContext`:

| Tool Name | Network | Side Effect | Safety Behavior |
| :--- | :--- | :--- | :--- |
| `query_shelter_inventory` | `aid-coordinator` | `read` | Executes directly |
| `check_road_status` | `aid-coordinator` | `read` | Executes directly |
| `query_clinic_medical_stock` | `clinic-peer` | `read` | Requires fail-closed peer consent |
| `query_volunteer_fleet` | `logistics-peer` | `read` | Requires fail-closed peer consent |
| `reserve_supply_batch` | `clinic-peer` | `write` | Reversible state update + walk-in buffer guard |
| `commit_emergency_dispatch` | `logistics-peer` | `irreversible` | **Mandatory Human Confirmation Modal** |
| `publish_mesh_alert` | `aid-coordinator` | `irreversible` | **Mandatory Human Confirmation Modal** |

---

## Quick Start (Local)

Zero build step and zero npm install required—serve the root directory with any static server:

```bash
python3 -m http.server 8765
# Open http://localhost:8765
```

### Run Automated Test Suite (Deno)

```bash
deno test --allow-read=. tests/runtime.test.js
```

---

## Zero-Config Static Deployment (CORS Enabled)

TriageWeb includes `vercel.json` and `_headers` (Netlify/Cloudflare Pages) setting `Access-Control-Allow-Origin: *` on `/agent-manifest.json`, `/links.json`, `/.well-known/agent-card.json`, and `/networks/*.json` so any external Open Agentic Website can peer-link directly to your deployment.

- **GitHub Pages:** Push to a public GitHub repo → Settings → Pages → Deploy from branch `main` (`/ (root)`).
- **Vercel / Netlify:** Import repository with Build Command empty and Output Directory `.`.

---

## License

MIT License — see [LICENSE](./LICENSE).
