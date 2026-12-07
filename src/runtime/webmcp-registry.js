/**
 * WebMCP (Web Model Context Protocol) Browser Tool Registry
 * Exposes structured, schema-validated site actions directly to browser agents
 * and registers with window.navigator.modelContext when available (or provides a spec-aligned bridge).
 */

import { validateAgainstSchema } from "./policy-engine.js";

export class WebMCPRegistry {
  constructor(stateStore, policyEngine) {
    this.stateStore = stateStore;
    this.policyEngine = policyEngine;
    this.tools = new Map();
    this._registerTriageWebTools();
    this._attachNavigatorBridge();
  }

  register(toolDef) {
    this.tools.set(toolDef.name, toolDef);
  }

  listTools() {
    return Array.from(this.tools.values()).map(({ execute, ...meta }) => meta);
  }

  getTool(name) {
    return this.tools.get(name) || null;
  }

  async invoke(name, args = {}, { agentName = "unknown_agent" } = {}) {
    const tool = this.tools.get(name);
    if (!tool) {
      return { ok: false, error: `WebMCP tool "${name}" is not registered.` };
    }

    const validation = validateAgainstSchema(args, tool.inputSchema);
    if (!validation.valid) {
      return {
        ok: false,
        error: `Schema validation failed for "${name}": ${validation.errors.join(" ")}`
      };
    }

    const impactSummary = tool.describeImpact ? tool.describeImpact(args) : tool.description;
    const auth = await this.policyEngine.authorizeSideEffect({
      toolName: name,
      sideEffect: tool.sideEffect,
      agentName,
      payload: args,
      impactSummary
    });

    if (!auth.approved) {
      return {
        ok: false,
        blocked: true,
        sideEffect: tool.sideEffect,
        error: auth.reason || "Blocked by safety policy."
      };
    }

    const result = await tool.execute(args);
    return {
      ok: result?.ok !== false,
      tool: name,
      sideEffect: tool.sideEffect,
      result
    };
  }

  _registerTriageWebTools() {
    this.register({
      name: "query_shelter_inventory",
      title: "Query Community Shelter Inventory",
      description: "Read live bed availability, clean water reserves, and generator fuel hours across community shelters.",
      sideEffect: "read",
      network: "aid-coordinator",
      inputSchema: {
        type: "object",
        properties: {
          district: { type: "string", description: "Optional district filter (e.g., East River, North Ridge)" }
        }
      },
      execute: async ({ district } = {}) => {
        const snap = this.stateStore.getSnapshot();
        const filtered = district
          ? snap.shelters.filter((s) =>
              s.district.toLowerCase().includes(district.toLowerCase()) ||
              s.name.toLowerCase().includes(district.toLowerCase())
            )
          : snap.shelters;
        return {
          ok: true,
          shelters: filtered.length > 0 ? filtered : snap.shelters,
          total_beds_available: snap.shelters.reduce((acc, s) => acc + s.beds_available, 0)
        };
      }
    });

    this.register({
      name: "check_road_status",
      title: "Check Flood & Corridor Road Status",
      description: "Read live floodwater depth, bridge closures, and vehicle passability along local aid corridors.",
      sideEffect: "read",
      network: "aid-coordinator",
      inputSchema: {
        type: "object",
        properties: {
          zone: { type: "string", description: "Optional district or corridor zone" }
        }
      },
      execute: async ({ zone } = {}) => {
        const snap = this.stateStore.getSnapshot();
        const roads = zone
          ? snap.roads.filter((r) => r.zone.toLowerCase().includes(zone.toLowerCase()))
          : snap.roads;
        return {
          ok: true,
          corridors: roads.length > 0 ? roads : snap.roads
        };
      }
    });

    this.register({
      name: "query_clinic_medical_stock",
      title: "Query Peer Clinic Medical Stock",
      description: "Read live insulin cold packs, trauma kits, and oxygen cylinder stock from the St. Jude Mobile Clinic peer network.",
      sideEffect: "read",
      network: "clinic-peer",
      inputSchema: {
        type: "object",
        properties: {
          item: { type: "string", description: "Optional medical supply ID or keyword" }
        }
      },
      execute: async ({ item } = {}) => {
        const snap = this.stateStore.getSnapshot();
        const stock = item
          ? snap.clinicStock.filter(
              (s) =>
                s.id.includes(item.toLowerCase()) ||
                s.name.toLowerCase().includes(item.toLowerCase())
            )
          : snap.clinicStock;
        return {
          ok: true,
          clinic: "St. Jude Mobile Clinic",
          items: stock.length > 0 ? stock : snap.clinicStock
        };
      }
    });

    this.register({
      name: "query_volunteer_fleet",
      title: "Query Peer Volunteer Fleet Availability",
      description: "Read available high-clearance 4x4 vehicles and rescue boats from the Harbor Volunteer Fleet peer network.",
      sideEffect: "read",
      network: "logistics-peer",
      inputSchema: {
        type: "object",
        properties: {
          vehicle_type: { type: "string", description: "Optional vehicle filter" }
        }
      },
      execute: async ({ vehicle_type } = {}) => {
        const snap = this.stateStore.getSnapshot();
        const vehicles = vehicle_type
          ? snap.fleet.filter((v) => v.vehicle_type === vehicle_type)
          : snap.fleet;
        return {
          ok: true,
          fleet_network: "Harbor Volunteer Fleet",
          vehicles: vehicles.length > 0 ? vehicles : snap.fleet
        };
      }
    });

    this.register({
      name: "reserve_supply_batch",
      title: "Reserve Medical/Aid Supply Batch",
      description: "Place a reversible supply hold at St. Jude Mobile Clinic while preserving walk-in patient safety buffers.",
      sideEffect: "write",
      network: "clinic-peer",
      inputSchema: {
        type: "object",
        required: ["item", "quantity", "destination"],
        properties: {
          item: { type: "string" },
          quantity: { type: "integer", minimum: 1 },
          destination: { type: "string" }
        }
      },
      describeImpact: ({ item, quantity, destination }) =>
        `Place reversible hold on ${quantity}x ${item} for ${destination}.`,
      execute: async (args) => this.stateStore.reserveSupply(args)
    });

    this.register({
      name: "commit_emergency_dispatch",
      title: "Commit Emergency Volunteer Convoy Dispatch",
      description: "IRREVERSIBLE: Assign and dispatch a real volunteer rescue vehicle with reserved medical/relief cargo.",
      sideEffect: "irreversible",
      network: "logistics-peer",
      inputSchema: {
        type: "object",
        required: ["vehicle_id", "cargo", "destination"],
        properties: {
          vehicle_id: { type: "string" },
          cargo: { type: "string" },
          destination: { type: "string" },
          corridor: { type: "string" },
          reservation_id: { type: "string" }
        }
      },
      describeImpact: ({ vehicle_id, cargo, destination, corridor }) =>
        `Dispatch volunteer vehicle "${vehicle_id}" carrying "${cargo}" to "${destination}" via ${corridor || "verified safe corridor"}.`,
      execute: async (args) => this.stateStore.commitDispatch(args)
    });

    this.register({
      name: "publish_mesh_alert",
      title: "Broadcast Public Community Mesh Alert",
      description: "IRREVERSIBLE: Broadcast a public hazard or shelter advisory to all connected TriageWeb community subscribers.",
      sideEffect: "irreversible",
      network: "aid-coordinator",
      inputSchema: {
        type: "object",
        required: ["severity", "district", "message"],
        properties: {
          severity: { type: "string", enum: ["info", "warning", "critical"] },
          district: { type: "string" },
          message: { type: "string" }
        }
      },
      describeImpact: ({ severity, district, message }) =>
        `Broadcast [${String(severity).toUpperCase()}] alert to ${district}: "${message}"`,
      execute: async (args) => this.stateStore.publishAlert(args)
    });
  }

  _attachNavigatorBridge() {
    if (typeof globalThis === "undefined" || !globalThis.navigator) return;
    try {
      // Standard WebMCP browser bridge (supports native navigator.modelContext or attaches a clean shim)
      if (!globalThis.navigator.modelContext) {
        Object.defineProperty(globalThis.navigator, "modelContext", {
          configurable: true,
          value: {
            protocol: "webmcp-2026-01",
            provideContext: () => ({ tools: this.listTools() }),
            listTools: () => this.listTools(),
            callTool: (name, args) => this.invoke(name, args, { agentName: "external_browser_agent" })
          }
        });
      }
    } catch {
      // Non-configurable navigator in restricted environments; registry still works directly.
    }
  }
}
