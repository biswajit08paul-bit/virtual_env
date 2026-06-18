const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Data file path for persistent state
const STATE_FILE = path.join(__dirname, 'data', 'environment-state.json');

// Initial Environment State
let environmentState = {
  environment: "Normal Operations",
  status: "Safe",
  hazard_level: "GREEN",
  hazard_level_code: 1,
  last_updated: new Date().toISOString(),
  
  // Safe Zones
  safe_zones: [
    { id: "SZ-01", name: "North Exit", location: "Ground Floor", capacity: 20, current_occupancy: 3, status: "Open" },
    { id: "SZ-02", name: "South Shelter", location: "Near Boiler Room", capacity: 15, current_occupancy: 2, status: "Open" },
    { id: "SZ-03", name: "East Wing Break Room", location: "East Wing", capacity: 25, current_occupancy: 5, status: "Open" },
    { id: "SZ-04", name: "West Emergency Bunker", location: "West Wing", capacity: 30, current_occupancy: 0, status: "Open" },
    { id: "SZ-05", name: "Control Room", location: "Central Building", capacity: 10, current_occupancy: 4, status: "Open" }
  ],
  
  // Active Workers
  workers: [
    { id: "W101", name: "John Miller", role: "Assembly Operator", current_zone: "Assembly Line A", safe_zone_assigned: "SZ-01", status: "Active", last_update: new Date().toISOString() },
    { id: "W102", name: "Sarah Chen", role: "Boiler Technician", current_zone: "Boiler Area", safe_zone_assigned: "SZ-02", status: "Active", last_update: new Date().toISOString() },
    { id: "W103", name: "Ahmed Riaz", role: "Packaging Lead", current_zone: "Packing Section", safe_zone_assigned: "SZ-03", status: "Active", last_update: new Date().toISOString() },
    { id: "W104", name: "Elena Petrova", role: "Control Room Operator", current_zone: "Control Room", safe_zone_assigned: "SZ-05", status: "Active", last_update: new Date().toISOString() },
    { id: "W105", name: "Carlos Mendez", role: "Warehouse Staff", current_zone: "Warehouse B", safe_zone_assigned: "SZ-04", status: "Active", last_update: new Date().toISOString() }
  ],
  
  // Event Log
  event_log: [],
  
  // Drill Mode
  drill_mode: false,
  drill_start_time: null
};
// --- HAZARD ENVIRONMENT STATE (Gas Leakage + High Temperature) ---
let hazardEnvironmentState = {
  environment: "Gas Leakage & High Temperature Zone",
  status: "CRITICAL",
  hazard_level: "RED",
  hazard_level_code: 4,
  last_updated: new Date().toISOString(),
  
  // Gas Sensors
  gas_sensors: [
    { id: "GAS-01", location: "Pipeline A", gas_level: 12, threshold: 50, status: "Normal", zone: "North Section" },
    { id: "GAS-02", location: "Storage Tank B", gas_level: 78, threshold: 50, status: "CRITICAL", zone: "East Section" },
    { id: "GAS-03", location: "Processing Unit C", gas_level: 45, threshold: 50, status: "Warning", zone: "West Section" },
    { id: "GAS-04", location: "Valve Station D", gas_level: 23, threshold: 50, status: "Normal", zone: "South Section" },
    { id: "GAS-05", location: "Compressor Room", gas_level: 92, threshold: 50, status: "CRITICAL", zone: "Central Area" }
  ],
  
  // Temperature Sensors
  temp_sensors: [
    { id: "TEMP-01", location: "Boiler 1", temperature: 95, threshold: 120, status: "Normal", zone: "Boiler Room" },
    { id: "TEMP-02", location: "Boiler 2", temperature: 145, threshold: 120, status: "CRITICAL", zone: "Boiler Room" },
    { id: "TEMP-03", location: "Reactor A", temperature: 78, threshold: 100, status: "Normal", zone: "Reactor Area" },
    { id: "TEMP-04", location: "Furnace B", temperature: 210, threshold: 200, status: "CRITICAL", zone: "Furnace Area" },
    { id: "TEMP-05", location: "Cooling Tower", temperature: 42, threshold: 60, status: "Normal", zone: "Cooling Section" }
  ],
  
  // Workers in hazard zone
  workers_hazard: [
    { id: "HW01", name: "Mike Johnson", role: "Gas Technician", location: "Pipeline A", status: "Active", alert_sent: false },
    { id: "HW02", name: "Lisa Park", role: "Boiler Operator", location: "Boiler Room", status: "Active", alert_sent: false },
    { id: "HW03", name: "Tom Wilson", role: "Safety Inspector", location: "Storage Tank B", status: "Active", alert_sent: false },
    { id: "HW04", name: "Anna Martinez", role: "Process Engineer", location: "Reactor Area", status: "Active", alert_sent: false },
    { id: "HW05", name: "David Kim", role: "Maintenance", location: "Furnace Area", status: "Active", alert_sent: false },
    { id: "HW06", name: "Rachel Green", role: "Gas Analyst", location: "Compressor Room", status: "Active", alert_sent: false }
  ],
  
  // Active alerts
  active_alerts: [],
  
  // Safe zones for evacuation
  evacuation_zones: [
    { id: "EVAC-01", name: "North Emergency Exit", location: "North Side", capacity: 30, current_occupancy: 0, status: "Open" },
    { id: "EVAC-02", name: "South Shelter", location: "South Side", capacity: 25, current_occupancy: 0, status: "Open" },
    { id: "EVAC-03", name: "West Safe Room", location: "West Wing", capacity: 20, current_occupancy: 0, status: "Open" }
  ],
  
  // System status
  system_status: "MONITORING",
  gas_leak_contained: false,
  temperature_controlled: false,
  emergency_mode: false,
  
  // Event log
  hazard_event_log: []
};

// Load/Save hazard state
const HAZARD_STATE_FILE = path.join(__dirname, 'data', 'hazard-state.json');

function loadHazardState() {
  if (fs.existsSync(HAZARD_STATE_FILE)) {
    const data = fs.readFileSync(HAZARD_STATE_FILE, 'utf8');
    const savedState = JSON.parse(data);
    hazardEnvironmentState = { ...hazardEnvironmentState, ...savedState };
    console.log("Hazard state loaded from file");
  }
}

function saveHazardState() {
  const stateToSave = {
    ...hazardEnvironmentState,
    last_updated: new Date().toISOString()
  };
  fs.writeFileSync(HAZARD_STATE_FILE, JSON.stringify(stateToSave, null, 2));
  console.log("Hazard state saved to file");
}

// Add hazard event log
function addHazardEvent(eventType, details) {
  const logEntry = {
    id: Date.now(),
    timestamp: new Date().toISOString(),
    event_type: eventType,
    details: details
  };
  hazardEnvironmentState.hazard_event_log.unshift(logEntry);
  if (hazardEnvironmentState.hazard_event_log.length > 100) {
    hazardEnvironmentState.hazard_event_log = hazardEnvironmentState.hazard_event_log.slice(0, 100);
  }
  saveHazardState();
  return logEntry;
}

// Load saved state if exists
function loadState() {
  if (fs.existsSync(STATE_FILE)) {
    const data = fs.readFileSync(STATE_FILE, 'utf8');
    const savedState = JSON.parse(data);
    environmentState = { ...environmentState, ...savedState };
    console.log("State loaded from file");
  }
}

// Save state to file
function saveState() {
  const stateToSave = {
    ...environmentState,
    last_updated: new Date().toISOString()
  };
  fs.writeFileSync(STATE_FILE, JSON.stringify(stateToSave, null, 2));
  console.log("State saved to file");
}
function loadHazardState() {
  if (fs.existsSync(HAZARD_STATE_FILE)) {
    const data = fs.readFileSync(HAZARD_STATE_FILE, 'utf8');
    const savedState = JSON.parse(data);
    hazardEnvironmentState = { ...hazardEnvironmentState, ...savedState };
    console.log("Hazard state loaded from file");
  }
}

function saveHazardState() {
  const stateToSave = {
    ...hazardEnvironmentState,
    last_updated: new Date().toISOString()
  };
  fs.writeFileSync(HAZARD_STATE_FILE, JSON.stringify(stateToSave, null, 2));
  console.log("Hazard state saved to file");
}

// ---------- ADD THIS EVENT LOG FUNCTION TOO ----------
function addHazardEvent(eventType, details) {
  const logEntry = {
    id: Date.now(),
    timestamp: new Date().toISOString(),
    event_type: eventType,
    details: details
  };
  hazardEnvironmentState.hazard_event_log.unshift(logEntry);
  if (hazardEnvironmentState.hazard_event_log.length > 100) {
    hazardEnvironmentState.hazard_event_log = hazardEnvironmentState.hazard_event_log.slice(0, 100);
  }
  saveHazardState();
  return logEntry;
}
// Add event to log
function addEventLog(eventType, details) {
  const logEntry = {
    id: Date.now(),
    timestamp: new Date().toISOString(),
    event_type: eventType,
    details: details
  };
  environmentState.event_log.unshift(logEntry); // Add to beginning
  // Keep only last 100 events
  if (environmentState.event_log.length > 100) {
    environmentState.event_log = environmentState.event_log.slice(0, 100);
  }
  saveState();
  return logEntry;
}

// Broadcast to all dashboards
function broadcastUpdate() {
  const broadcastData = {
    type: "state_update",
    data: environmentState,
    timestamp: new Date().toISOString()
  };
  io.emit('environment_update', broadcastData);
  console.log("Broadcasted update to all connected dashboards");
}
// Broadcast hazard updates
function broadcastHazardUpdate() {
  const broadcastData = {
    type: "hazard_update",
    data: hazardEnvironmentState,
    timestamp: new Date().toISOString()
  };
  io.emit('hazard_update', broadcastData);
  console.log("Broadcasted hazard update");
}

// Hazard API Routes
app.get('/api/hazard/state', (req, res) => {
  res.json(hazardEnvironmentState);
});

app.get('/api/hazard/gas-sensors', (req, res) => {
  res.json(hazardEnvironmentState.gas_sensors);
});

app.get('/api/hazard/temp-sensors', (req, res) => {
  res.json(hazardEnvironmentState.temp_sensors);
});

app.get('/api/hazard/workers', (req, res) => {
  res.json(hazardEnvironmentState.workers_hazard);
});

app.get('/api/hazard/alerts', (req, res) => {
  res.json(hazardEnvironmentState.active_alerts);
});

app.post('/api/hazard/command', (req, res) => {
  const { command, params = {} } = req.body;
  
  const hazardCommands = [
    'trigger_gas_leak', 
    'increase_temperature', 
    'evacuate_workers', 
    'contain_gas_leak', 
    'cool_down_temperature',
    'get_hazard_status'
  ];
  
  if (!hazardCommands.includes(command)) {
    return res.status(400).json({ error: `Unknown hazard command: ${command}` });
  }
  
  const result = commandHandlers[command](params);
  io.emit('hazard_command_response', {
    command: command,
    result: result,
    timestamp: new Date().toISOString()
  });
  
  res.json(result);
});

// Command Handlers
const commandHandlers = {
  status: () => {
    return {
      command: "status",
      response: {
        environment: environmentState.environment,
        status: environmentState.status,
        hazard_level: environmentState.hazard_level,
        total_workers: environmentState.workers.length,
        workers_in_safe_zones: environmentState.workers.filter(w => 
          environmentState.safe_zones.find(sz => sz.id === w.safe_zone_assigned)?.current_occupancy > 0
        ).length,
        safe_zones_available: environmentState.safe_zones.filter(sz => sz.status === "Open").length,
        active_alerts: "None",
        drill_mode: environmentState.drill_mode
      }
    };
  },
  gather_all_to_safe_zone: (params) => {
    const { safe_zone_id } = params;
  
    const safeZone = environmentState.safe_zones.find(sz => sz.id === safe_zone_id);
    if (!safeZone) {
      return { error: `Safe zone ${safe_zone_id} not found` };
    }
  
    if (safeZone.current_occupancy >= safeZone.capacity) {
      return { error: `Safe zone ${safe_zone_id} is already at full capacity (${safeZone.capacity})` };
    }
  
    const availableCapacity = safeZone.capacity - safeZone.current_occupancy;
    const workersToMove = environmentState.workers.filter(w => w.safe_zone_assigned !== safe_zone_id);
  
    if (workersToMove.length === 0) {
      return { message: "All workers already in this safe zone" };
    }
  
  // Calculate how many workers can fit
    const canMoveCount = Math.min(workersToMove.length, availableCapacity);
    const movedWorkers = workersToMove.slice(0, canMoveCount);
  
  // Move each worker to the safe zone
    movedWorkers.forEach(worker => {
    // Remove from old safe zone occupancy
      if (worker.safe_zone_assigned) {
        const oldZone = environmentState.safe_zones.find(sz => sz.id === worker.safe_zone_assigned);
        if (oldZone) {
          oldZone.current_occupancy = Math.max(0, oldZone.current_occupancy - 1);
        }
      }
    
    // Assign to new safe zone
      worker.safe_zone_assigned = safe_zone_id;
      worker.current_zone = safeZone.name;
      worker.last_update = new Date().toISOString();
    });
  
  // Update new safe zone occupancy
    safeZone.current_occupancy += movedWorkers.length;
  
    const logEvent = addEventLog("GATHER_ALL_TO_SAFE_ZONE", {
      safe_zone_id: safe_zone_id,
      safe_zone_name: safeZone.name,
      workers_gathered: movedWorkers.length,
      workers_list: movedWorkers.map(w => ({ id: w.id, name: w.name })),
      remaining_capacity: safeZone.capacity - safeZone.current_occupancy
    });
  
    broadcastUpdate();
  
    return {
      command: "gather_all_to_safe_zone",
      response: {
        success: true,
        safe_zone: safe_zone_id,
        safe_zone_name: safeZone.name,
        workers_gathered: movedWorkers.length,
        total_workers: environmentState.workers.length,
        now_in_safe_zone: safeZone.current_occupancy,
        remaining_capacity: safeZone.capacity - safeZone.current_occupancy,
        message: `${movedWorkers.length} workers gathered to ${safeZone.name}. ${safeZone.current_occupancy}/${safeZone.capacity} now in safe zone.`,
        gathered_workers: movedWorkers.map(w => w.name),
        timestamp: new Date().toISOString()
     }
    };
  },

  move_worker: (params) => {
    const { worker_id, new_zone } = params;
    const worker = environmentState.workers.find(w => w.id === worker_id);
    if (!worker) return { error: "Worker not found" };
    
    const old_zone = worker.current_zone;
    worker.current_zone = new_zone;
    worker.last_update = new Date().toISOString();
    
    const logEvent = addEventLog("WORKER_MOVED", {
      worker_id: worker_id,
      worker_name: worker.name,
      from_zone: old_zone,
      to_zone: new_zone
    });
    
    broadcastUpdate();
    
    return {
      command: "move_worker",
      response: {
        worker_id: worker_id,
        worker_name: worker.name,
        previous_zone: old_zone,
        current_zone: new_zone,
        message: `Worker ${worker.name} moved from ${old_zone} to ${new_zone}`,
        timestamp: new Date().toISOString()
      }
    };
  },

  enter_safe_zone: (params) => {
    const { worker_id, safe_zone_id } = params;
    const worker = environmentState.workers.find(w => w.id === worker_id);
    const safeZone = environmentState.safe_zones.find(sz => sz.id === safe_zone_id);
    
    if (!worker) return { error: "Worker not found" };
    if (!safeZone) return { error: "Safe zone not found" };
    if (safeZone.current_occupancy >= safeZone.capacity) return { error: "Safe zone at full capacity" };
    
    worker.safe_zone_assigned = safe_zone_id;
    safeZone.current_occupancy++;
    worker.last_update = new Date().toISOString();
    
    const logEvent = addEventLog("ENTERED_SAFE_ZONE", {
      worker_id: worker_id,
      worker_name: worker.name,
      safe_zone: safe_zone_id,
      safe_zone_name: safeZone.name,
      occupancy: safeZone.current_occupancy
    });
    
    broadcastUpdate();
    
    return {
      command: "enter_safe_zone",
      response: {
        worker_id: worker_id,
        worker_name: worker.name,
        safe_zone: safe_zone_id,
        safe_zone_name: safeZone.name,
        occupancy: `${safeZone.current_occupancy}/${safeZone.capacity}`,
        message: `${worker.name} entered ${safeZone.name} safe zone`,
        timestamp: new Date().toISOString()
      }
    };
  },

  exit_safe_zone: (params) => {
    const { worker_id } = params;
    const worker = environmentState.workers.find(w => w.id === worker_id);
    
    if (!worker) return { error: "Worker not found" };
    if (!worker.safe_zone_assigned) return { error: "Worker not in any safe zone" };
    
    const safeZone = environmentState.safe_zones.find(sz => sz.id === worker.safe_zone_assigned);
    if (safeZone) {
      safeZone.current_occupancy = Math.max(0, safeZone.current_occupancy - 1);
    }
    
    const old_zone = worker.safe_zone_assigned;
    worker.safe_zone_assigned = null;
    worker.last_update = new Date().toISOString();
    
    const logEvent = addEventLog("EXITED_SAFE_ZONE", {
      worker_id: worker_id,
      worker_name: worker.name,
      safe_zone: old_zone
    });
    
    broadcastUpdate();
    
    return {
      command: "exit_safe_zone",
      response: {
        worker_id: worker_id,
        worker_name: worker.name,
        previous_safe_zone: old_zone,
        message: `${worker.name} exited safe zone`,
        timestamp: new Date().toISOString()
      }
    };
  },

  update_occupancy: (params) => {
    const { safe_zone_id } = params;
    const safeZone = environmentState.safe_zones.find(sz => sz.id === safe_zone_id);
    if (!safeZone) return { error: "Safe zone not found" };
    
    const workersInZone = environmentState.workers.filter(w => w.safe_zone_assigned === safe_zone_id);
    safeZone.current_occupancy = workersInZone.length;
    
    broadcastUpdate();
    
    return {
      command: "update_occupancy",
      response: {
        safe_zone: safe_zone_id,
        safe_zone_name: safeZone.name,
        occupancy: safeZone.current_occupancy,
        capacity: safeZone.capacity,
        available: safeZone.capacity - safeZone.current_occupancy
      }
    };
  },
  // --- HAZARD COMMAND HANDLERS ---
  trigger_gas_leak: (params) => {
    const { sensor_id, gas_level } = params;
    const sensor = hazardEnvironmentState.gas_sensors.find(s => s.id === sensor_id);
    if (!sensor) return { error: "Gas sensor not found" };
  
    const newLevel = gas_level ? parseInt(gas_level) : 85 + Math.floor(Math.random() * 40);
    sensor.gas_level = newLevel;
    sensor.status = newLevel > 50 ? "CRITICAL" : newLevel > 30 ? "Warning" : "Normal";
    sensor.last_update = new Date().toISOString();
  
    hazardEnvironmentState.gas_leak_contained = false;
    hazardEnvironmentState.emergency_mode = true;
    hazardEnvironmentState.status = "CRITICAL";
    hazardEnvironmentState.hazard_level = "RED";
  
  // Find workers in danger zone
    const dangerZone = sensor.zone;
    const workersInDanger = hazardEnvironmentState.workers_hazard.filter(w => 
      w.location.includes(dangerZone) || dangerZone.includes(w.location)
    );
  
    workersInDanger.forEach(w => {
      w.status = "DANGER";
      w.alert_sent = true;
    });
  
    const alert = {
      id: Date.now(),
      type: "GAS_LEAK",
      sensor: sensor_id,
      location: sensor.location,
      zone: dangerZone,
      gas_level: newLevel,
      severity: "CRITICAL",
      workers_affected: workersInDanger.length,
      timestamp: new Date().toISOString()
    };
  
    hazardEnvironmentState.active_alerts.push(alert);
  
    addHazardEvent("GAS_LEAK_TRIGGERED", {
      sensor_id: sensor_id,
      location: sensor.location,
      gas_level: newLevel,
      workers_affected: workersInDanger.map(w => w.name)
    });
  
    broadcastHazardUpdate();
  
    return {
      command: "trigger_gas_leak",
      response: {
        success: true,
        sensor: sensor_id,
        location: sensor.location,
        gas_level: newLevel,
        status: sensor.status,
        workers_in_danger: workersInDanger.length,
        workers_list: workersInDanger.map(w => ({ id: w.id, name: w.name })),
        alert: alert,
        message: `🚨 GAS LEAK detected at ${sensor.location}! Gas level: ${newLevel}%. ${workersInDanger.length} workers in danger zone.`
      }
    };
  },

  increase_temperature: (params) => {
    const { sensor_id, temperature } = params;
    const sensor = hazardEnvironmentState.temp_sensors.find(s => s.id === sensor_id);
    if (!sensor) return { error: "Temperature sensor not found" };
  
    const newTemp = temperature ? parseInt(temperature) : sensor.temperature + 30 + Math.floor(Math.random() * 50);
    sensor.temperature = newTemp;
    sensor.status = newTemp > sensor.threshold ? "CRITICAL" : newTemp > sensor.threshold * 0.8 ? "Warning" : "Normal";
    sensor.last_update = new Date().toISOString();
  
    hazardEnvironmentState.temperature_controlled = false;
    hazardEnvironmentState.emergency_mode = true;
    hazardEnvironmentState.status = "CRITICAL";
    hazardEnvironmentState.hazard_level = "RED";
  
    const alert = {
      id: Date.now(),
      type: "HIGH_TEMPERATURE",
      sensor: sensor_id,
      location: sensor.location,
      temperature: newTemp,
      threshold: sensor.threshold,
      severity: "CRITICAL",
      timestamp: new Date().toISOString()
    };
  
    hazardEnvironmentState.active_alerts.push(alert);
  
    addHazardEvent("TEMPERATURE_SPIKE", {
      sensor_id: sensor_id,
      location: sensor.location,
      temperature: newTemp,
      threshold: sensor.threshold
    });
  
    broadcastHazardUpdate();
  
    return {
      command: "increase_temperature",
      response: {
        success: true,
        sensor: sensor_id,
        location: sensor.location,
        temperature: newTemp,
        threshold: sensor.threshold,
        status: sensor.status,
        alert: alert,
        message: `🔥 HIGH TEMPERATURE at ${sensor.location}! Temperature: ${newTemp}°C (Threshold: ${sensor.threshold}°C)`
      }
    };
  },

  evacuate_workers: (params) => {
    const { evac_zone_id } = params;
    const evacZone = hazardEnvironmentState.evacuation_zones.find(z => z.id === evac_zone_id);
    if (!evacZone) return { error: "Evacuation zone not found" };
  
    const workersInDanger = hazardEnvironmentState.workers_hazard.filter(w => w.status === "DANGER");
    const availableSpace = evacZone.capacity - evacZone.current_occupancy;
    const toEvacuate = Math.min(workersInDanger.length, availableSpace);
  
    if (toEvacuate === 0) {
      return { message: "No workers to evacuate or zone is full" };
    }
  
    const evacuated = workersInDanger.slice(0, toEvacuate);
    evacuated.forEach(w => {
      w.status = "EVACUATED";
      w.location = evacZone.name;
      w.alert_sent = true;
    });
  
    evacZone.current_occupancy += toEvacuate;
  
    addHazardEvent("EVACUATION_COMPLETED", {
      evac_zone: evac_zone_id,
      evac_zone_name: evacZone.name,
      workers_evacuated: toEvacuate,
      workers_list: evacuated.map(w => w.name)
    });
  
    broadcastHazardUpdate();
  
    return {
      command: "evacuate_workers",
      response: {
        success: true,
        evac_zone: evac_zone_id,
        evac_zone_name: evacZone.name,
        workers_evacuated: toEvacuate,
        now_in_safe_zone: evacZone.current_occupancy,
        remaining_capacity: evacZone.capacity - evacZone.current_occupancy,
        message: `✅ ${toEvacuate} workers evacuated to ${evacZone.name}`,
        evacuated_workers: evacuated.map(w => w.name)
      }
    };
  },

  contain_gas_leak: (params) => {
    hazardEnvironmentState.gas_leak_contained = true;
    hazardEnvironmentState.emergency_mode = false;
    hazardEnvironmentState.status = "HIGH RISK";
    hazardEnvironmentState.hazard_level = "ORANGE";
  
  // Update gas sensors
    hazardEnvironmentState.gas_sensors.forEach(s => {
      if (s.status === "CRITICAL") {
        s.gas_level = Math.max(10, s.gas_level - 30);
        s.status = s.gas_level > 30 ? "Warning" : "Normal";
      }
    });
  
  // Update workers
    hazardEnvironmentState.workers_hazard.forEach(w => {
      if (w.status === "DANGER") {
        w.status = "Caution";
      }
    });
  
    addHazardEvent("GAS_LEAK_CONTAINED", {
      message: "Gas leak has been contained. Danger reduced."
    });
  
    broadcastHazardUpdate();
  
    return {
      command: "contain_gas_leak",
      response: {
        success: true,
        message: "✅ Gas leak contained! Workers are now at lower risk.",
        status: hazardEnvironmentState.status,
        hazard_level: hazardEnvironmentState.hazard_level
      }
    };
  },

  cool_down_temperature: (params) => {
    hazardEnvironmentState.temperature_controlled = true;
    hazardEnvironmentState.emergency_mode = false;
    hazardEnvironmentState.status = "HIGH RISK";
    hazardEnvironmentState.hazard_level = "ORANGE";
  
  // Update temperature sensors
    hazardEnvironmentState.temp_sensors.forEach(s => {
      if (s.status === "CRITICAL") {
        s.temperature = Math.max(60, s.temperature - 50);
        s.status = s.temperature > s.threshold * 0.8 ? "Warning" : "Normal";
      }
    });
  
    addHazardEvent("TEMPERATURE_COOLED", {
      message: "Temperature controlled. Risk reduced."
    });
  
    broadcastHazardUpdate();
  
    return {
      command: "cool_down_temperature",
      response: {
        success: true,
        message: "✅ Temperature controlled! Risk reduced.",
        status: hazardEnvironmentState.status,
        hazard_level: hazardEnvironmentState.hazard_level
      }
    };
  },

  get_hazard_status: () => {
    const criticalSensors = hazardEnvironmentState.gas_sensors.filter(s => s.status === "CRITICAL");
    const warningSensors = hazardEnvironmentState.gas_sensors.filter(s => s.status === "Warning");
    const criticalTemp = hazardEnvironmentState.temp_sensors.filter(s => s.status === "CRITICAL");
    const warningTemp = hazardEnvironmentState.temp_sensors.filter(s => s.status === "Warning");
    const workersInDanger = hazardEnvironmentState.workers_hazard.filter(w => w.status === "DANGER");
  
    return {
      command: "get_hazard_status",
      response: {
        environment: hazardEnvironmentState.environment,
        status: hazardEnvironmentState.status,
        hazard_level: hazardEnvironmentState.hazard_level,
        gas_sensors: {
          total: hazardEnvironmentState.gas_sensors.length,
          critical: criticalSensors.length,
          warning: warningSensors.length,
          normal: hazardEnvironmentState.gas_sensors.length - criticalSensors.length - warningSensors.length
        },
        temperature_sensors: {
          total: hazardEnvironmentState.temp_sensors.length,
          critical: criticalTemp.length,
          warning: warningTemp.length,
          normal: hazardEnvironmentState.temp_sensors.length - criticalTemp.length - warningTemp.length
        },
        workers: {
          total: hazardEnvironmentState.workers_hazard.length,
          in_danger: workersInDanger.length,
          evacuated: hazardEnvironmentState.workers_hazard.filter(w => w.status === "EVACUATED").length
        },
        emergency_mode: hazardEnvironmentState.emergency_mode,
        gas_leak_contained: hazardEnvironmentState.gas_leak_contained,
        temperature_controlled: hazardEnvironmentState.temperature_controlled
      }
    };
  },
  

  add_worker: (params) => {
    const { name, current_zone, safe_zone_id } = params;
    const newId = `W${Math.floor(Math.random() * 900) + 106}`;
    
    const newWorker = {
      id: newId,
      name: name,
      role: "New Employee",
      current_zone: current_zone,
      safe_zone_assigned: safe_zone_id || null,
      status: "Active",
      last_update: new Date().toISOString()
    };
    
    environmentState.workers.push(newWorker);
    
    if (safe_zone_id) {
      const safeZone = environmentState.safe_zones.find(sz => sz.id === safe_zone_id);
      if (safeZone) safeZone.current_occupancy++;
    }
    
    const logEvent = addEventLog("WORKER_ADDED", {
      worker_id: newId,
      worker_name: name,
      zone: current_zone
    });
    
    broadcastUpdate();
    
    return {
      command: "add_worker",
      response: {
        worker_id: newId,
        worker_name: name,
        current_zone: current_zone,
        safe_zone: safe_zone_id,
        total_workers: environmentState.workers.length,
        message: `${name} (${newId}) added to environment`
      }
    };
  },
  

  remove_worker: (params) => {
    const { worker_id } = params;
    const workerIndex = environmentState.workers.findIndex(w => w.id === worker_id);
    if (workerIndex === -1) return { error: "Worker not found" };
    
    const worker = environmentState.workers[workerIndex];
    
    // Remove from safe zone occupancy if needed
    if (worker.safe_zone_assigned) {
      const safeZone = environmentState.safe_zones.find(sz => sz.id === worker.safe_zone_assigned);
      if (safeZone) safeZone.current_occupancy = Math.max(0, safeZone.current_occupancy - 1);
    }
    
    environmentState.workers.splice(workerIndex, 1);
    
    const logEvent = addEventLog("WORKER_REMOVED", {
      worker_id: worker_id,
      worker_name: worker.name
    });
    
    broadcastUpdate();
    
    return {
      command: "remove_worker",
      response: {
        worker_id: worker_id,
        worker_name: worker.name,
        total_workers: environmentState.workers.length,
        message: `${worker.name} removed from environment`
      }
    };
  },

  emergency_status: () => {
    return {
      command: "emergency_status",
      response: {
        status: environmentState.status,
        hazard_level: environmentState.hazard_level,
        message: environmentState.status === "Safe" ? "✅ No active hazards. All systems normal." : "⚠️ Emergency mode active",
        drill_mode: environmentState.drill_mode,
        timestamp: new Date().toISOString()
      }
    };
  },

  drill_mode: (params) => {
    const { mode } = params; // mode should be "ON" or "OFF"
    const newMode = mode.toUpperCase() === "ON";
    
    environmentState.drill_mode = newMode;
    environmentState.drill_start_time = newMode ? new Date().toISOString() : null;
    environmentState.status = newMode ? "Drill in Progress" : "Safe";
    environmentState.hazard_level = newMode ? "YELLOW" : "GREEN";
    environmentState.hazard_level_code = newMode ? 2 : 1;
    
    const logEvent = addEventLog("DRILL_MODE_CHANGED", {
      drill_mode: newMode,
      status: environmentState.status
    });
    
    // If drill mode ON, move all workers to safe zones (simulation)
    if (newMode) {
      environmentState.workers.forEach(worker => {
        if (worker.safe_zone_assigned) {
          const safeZone = environmentState.safe_zones.find(sz => sz.id === worker.safe_zone_assigned);
          if (safeZone && safeZone.current_occupancy < safeZone.capacity) {
            safeZone.current_occupancy++;
          }
        }
      });
    } else {
      // Reset occupancy when drill ends
      environmentState.safe_zones.forEach(sz => sz.current_occupancy = 0);
    }
    
    broadcastUpdate();
    
    return {
      command: "drill_mode",
      response: {
        drill_mode: newMode,
        status: environmentState.status,
        hazard_level: environmentState.hazard_level,
        message: newMode ? "Safety drill activated. Workers should move to safe zones." : "Drill ended. Returning to normal operations.",
        drill_start_time: environmentState.drill_start_time
      }
    };
  },

  get_worker_location: (params) => {
    const { worker_id } = params;
    const worker = environmentState.workers.find(w => w.id === worker_id);
    if (!worker) return { error: "Worker not found" };
    
    return {
      command: "get_worker_location",
      response: {
        worker_id: worker.id,
        worker_name: worker.name,
        current_zone: worker.current_zone,
        safe_zone_assigned: worker.safe_zone_assigned,
        safe_zone_details: environmentState.safe_zones.find(sz => sz.id === worker.safe_zone_assigned),
        last_update: worker.last_update
      }
    };
  },

  get_safe_zone_status: (params) => {
    const { safe_zone_id } = params;
    if (safe_zone_id) {
      const safeZone = environmentState.safe_zones.find(sz => sz.id === safe_zone_id);
      if (!safeZone) return { error: "Safe zone not found" };
      return {
        command: "get_safe_zone_status",
        response: safeZone
      };
    }
    
    return {
      command: "get_safe_zone_status",
      response: environmentState.safe_zones
    };
  },

  list_all_workers: () => {
    return {
      command: "list_all_workers",
      response: {
        total: environmentState.workers.length,
        workers: environmentState.workers.map(w => ({
          id: w.id,
          name: w.name,
          current_zone: w.current_zone,
          safe_zone: w.safe_zone_assigned,
          status: w.status
        }))
      }
    };
  },

  get_event_log: (params) => {
    const { limit = 20 } = params;
    return {
      command: "get_event_log",
      response: {
        total_events: environmentState.event_log.length,
        events: environmentState.event_log.slice(0, limit)
      }
    };
  }
};

// API Endpoints
app.get('/api/state', (req, res) => {
  res.json(environmentState);
});

app.get('/api/safe-zones', (req, res) => {
  res.json(environmentState.safe_zones);
});

app.get('/api/workers', (req, res) => {
  res.json(environmentState.workers);
});

app.get('/api/event-log', (req, res) => {
  const limit = parseInt(req.query.limit) || 50;
  res.json(environmentState.event_log.slice(0, limit));
});

app.post('/api/command', (req, res) => {
  const { command, params = {} } = req.body;
  
  if (!commandHandlers[command]) {
    return res.status(400).json({ error: `Unknown command: ${command}` });
  }
  
  const result = commandHandlers[command](params);
  
  // Also emit via WebSocket for real-time updates
  io.emit('command_response', {
    command: command,
    result: result,
    timestamp: new Date().toISOString()
  });
  
  res.json(result);
});

// WebSocket Connection Handling
io.on('connection', (socket) => {
  console.log('New client connected:', socket.id);
  
  // Send current state to newly connected client
  socket.emit('environment_update', {
    type: "initial_state",
    data: environmentState,
    timestamp: new Date().toISOString()
  });
  
  // Handle direct command from client
  socket.on('send_command', (data) => {
    const { command, params = {} } = data;
    console.log(`Command received from ${socket.id}: ${command}`);
    
    if (commandHandlers[command]) {
      const result = commandHandlers[command](params);
      socket.emit('command_result', {
        command: command,
        result: result,
        timestamp: new Date().toISOString()
      });
    } else {
      socket.emit('command_result', {
        error: `Unknown command: ${command}`,
        timestamp: new Date().toISOString()
      });
    }
  });
  
  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

// Auto-save state every 30 seconds
setInterval(() => {
  saveState();
}, 30000);

// Load initial state and start server
loadState();
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`WebSocket server ready for real-time updates`);
  console.log(`\nAvailable commands:`);
  console.log(Object.keys(commandHandlers).join(', '));
});

// Graceful shutdown
process.on('SIGINT', () => {
  saveState();
  console.log('\nState saved. Shutting down...');
  process.exit();
});