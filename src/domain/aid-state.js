/**
 * Reactive operational state for TriageWeb.
 * Mutated exclusively through declared WebMCP tools (never brittle DOM scraping).
 */

function createInitialData() {
  return {
    shelters: [
      {
        id: "shelter-riverside",
        name: "Riverside High School Shelter",
        district: "East River",
        beds_available: 42,
        beds_total: 120,
        water_liters: 850,
        generator_fuel_hours: 18,
        status: "open",
        accessibility: "wheelchair-accessible"
      },
      {
        id: "shelter-hillcrest",
        name: "Hillcrest Community Center",
        district: "North Ridge",
        beds_available: 68,
        beds_total: 90,
        water_liters: 1400,
        generator_fuel_hours: 36,
        status: "open",
        accessibility: "medical-power-ready"
      },
      {
        id: "shelter-harbor",
        name: "Harbor Civic Hall",
        district: "South Harbor",
        beds_available: 9,
        beds_total: 80,
        water_liters: 220,
        generator_fuel_hours: 6,
        status: "near-capacity",
        accessibility: "standard"
      }
    ],
    clinicStock: [
      {
        id: "insulin_cold_packs",
        name: "Insulin Cold-Chain Packs (72h)",
        clinic: "St. Jude Mobile Clinic",
        available: 24,
        reserved: 0,
        min_walkin_buffer: 6,
        unit: "packs"
      },
      {
        id: "trauma_kits",
        name: "Field Trauma & Triage Kits",
        clinic: "St. Jude Mobile Clinic",
        available: 18,
        reserved: 0,
        min_walkin_buffer: 4,
        unit: "kits"
      },
      {
        id: "oxygen_cylinders",
        name: "Portable Medical Oxygen Cylinders",
        clinic: "St. Jude Mobile Clinic",
        available: 12,
        reserved: 0,
        min_walkin_buffer: 3,
        unit: "cylinders"
      },
      {
        id: "water_purification_tabs",
        name: "Emergency Water Purification Packs",
        clinic: "St. Jude Mobile Clinic",
        available: 150,
        reserved: 0,
        min_walkin_buffer: 20,
        unit: "packs"
      }
    ],
    fleet: [
      {
        id: "unit-4x4-alpha",
        callsign: "Alpha-4x4",
        vehicle_type: "high_clearance_4x4",
        driver: "Maya Tran (Volunteer)",
        location: "North Ridge Depot",
        status: "available",
        eta_east_river_min: 14,
        cold_chain_capable: true
      },
      {
        id: "unit-boat-bravo",
        callsign: "Bravo-Skiff",
        vehicle_type: "rescue_boat",
        driver: "Devon Park (Harbor Guard)",
        location: "South Pier 4",
        status: "available",
        eta_east_river_min: 19,
        cold_chain_capable: true
      },
      {
        id: "unit-van-charlie",
        callsign: "Charlie-Cargo",
        vehicle_type: "sedan",
        driver: "Samira Patel (Volunteer)",
        location: "Central Hub",
        status: "available",
        eta_east_river_min: 22,
        cold_chain_capable: false
      }
    ],
    roads: [
      {
        id: "corridor-oak-bridge",
        name: "Oak Street Bridge (East River)",
        zone: "East River",
        status: "flooded",
        water_depth_cm: 65,
        passable_by: ["rescue_boat"],
        note: "Submerged; impassable for sedans and standard 4x4."
      },
      {
        id: "corridor-ridge-bypass",
        name: "North Ridge Overpass -> East River Clinic",
        zone: "East River",
        status: "passable_high_clearance",
        water_depth_cm: 18,
        passable_by: ["high_clearance_4x4", "rescue_boat"],
        note: "Clear of debris; minor standing water at south ramp."
      },
      {
        id: "corridor-hillcrest-hwy",
        name: "Hillcrest Elevated Highway",
        zone: "North Ridge",
        status: "clear",
        water_depth_cm: 0,
        passable_by: ["sedan", "high_clearance_4x4"],
        note: "Fully open and dry."
      }
    ],
    dispatches: [],
    alerts: [],
    auditLog: []
  };
}

export class AidStateStore {
  constructor() {
    this.data = createInitialData();
    this.listeners = new Set();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    const snap = this.getSnapshot();
    for (const fn of this.listeners) {
      fn(snap);
    }
  }

  getSnapshot() {
    return structuredClone(this.data);
  }

  reset() {
    this.data = createInitialData();
    this.emit();
  }

  recordAudit(entry) {
    this.data.auditLog.unshift({
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      ...entry
    });
    this.emit();
  }

  reserveSupply({ item, quantity, destination }) {
    const stock = this.data.clinicStock.find(
      (s) => s.id === item || s.name.toLowerCase().includes(String(item).toLowerCase())
    );
    if (!stock) {
      return { ok: false, error: `Unknown medical supply item: ${item}` };
    }
    const maxAllocatable = stock.available - stock.min_walkin_buffer;
    if (quantity <= 0 || quantity > maxAllocatable) {
      return {
        ok: false,
        error: `Requested ${quantity} exceeds safe allocatable stock (${maxAllocatable}, preserving ${stock.min_walkin_buffer} walk-in buffer).`
      };
    }
    stock.available -= quantity;
    stock.reserved += quantity;
    const reservationId = `RES-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    this.emit();
    return {
      ok: true,
      reservation_id: reservationId,
      item: stock.id,
      item_name: stock.name,
      quantity,
      remaining_available: stock.available,
      destination
    };
  }

  commitDispatch({ vehicle_id, cargo, destination, corridor, reservation_id }) {
    const vehicle =
      this.data.fleet.find((v) => v.id === vehicle_id) ||
      this.data.fleet.find((v) => v.status === "available");
    if (!vehicle) {
      return { ok: false, error: "No available volunteer vehicle to dispatch." };
    }
    vehicle.status = "dispatched";
    const dispatchRecord = {
      dispatch_id: `DSP-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
      vehicle_id: vehicle.id,
      callsign: vehicle.callsign,
      driver: vehicle.driver,
      cargo,
      destination,
      corridor: corridor || "North Ridge Overpass",
      reservation_id: reservation_id || null,
      eta_minutes: vehicle.eta_east_river_min,
      committed_at: new Date().toISOString(),
      status: "EN ROUTE"
    };
    this.data.dispatches.unshift(dispatchRecord);
    this.emit();
    return { ok: true, dispatch: dispatchRecord };
  }

  publishAlert({ severity, district, message }) {
    const alertRecord = {
      alert_id: `ALT-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
      severity: severity || "warning",
      district: district || "All Districts",
      message,
      published_at: new Date().toISOString()
    };
    this.data.alerts.unshift(alertRecord);
    this.emit();
    return { ok: true, alert: alertRecord };
  }
}
