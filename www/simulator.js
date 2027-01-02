let k1Latched = false;
const canvas = document.getElementById("sim-canvas");
if (canvas) canvas.style.touchAction = "none";
const ctx = canvas ? canvas.getContext("2d") : null;
const statusBar = document.getElementById("status-bar");
const editBar = document.getElementById("edit-bar");

let isPlaying = false;
let wireMode = false;
let wireStartId = null;
let wireStartPort = null; // "top" | "bot"
let wireStartLane = null; // 0 | 1 | 2 | undefined

function getPortLabel(comp, port) {
  if (!comp) return "";
  const defs = typeof getDefaultPins === "function" ? getDefaultPins(comp.type) : { top: "", bot: "" };
  if (port === "top") {
    return comp.pinTop || defs.top || (comp.type === "SOURCE_L1" ? "L1" : comp.type === "SOURCE_3P" ? "R/S/T" : "ATAS");
  }
  return comp.pinBot || defs.bot || (comp.type === "SINK_N" ? "N" : "BAWAH");
}

function getPortWorldPos(comp, port) {
  const px = comp.x + comp.w / 2;
  const py = port === "top" ? comp.y : comp.y + comp.h;
  return [px, py];
}


function detectLaneFromClick(comp, wx) {
  if (!comp || typeof is3PComp !== "function" || !is3PComp(comp)) return null;
  const cx = comp.x + comp.w / 2;
  const dx = wx - cx;
  const lanes = typeof THREE_P_LANES !== "undefined" ? THREE_P_LANES : [-26, 0, 26];
  let bestIdx = 1;
  let bestDist = Infinity;
  for (let i = 0; i < lanes.length; i++) {
    const d = Math.abs(dx - lanes[i]);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function detectPortFromClick(comp, wy) {
  return wy <= comp.y + comp.h / 2 ? "top" : "bot";
}
let selectedId = null;
let dragId = null;
let dragConnObj = null;
let dragOffsetX = 0;
let dragOffsetY = 0;
let panActive = false;
let panStartX = 0;
let panStartY = 0;

let zoom = 1;
let panX = 0;
let panY = 0;
let idCounter = 100;

const historyStack = [];
const redoStack = [];

function setStatus(msg) {
  if (statusBar) statusBar.textContent = msg;
}

function nextId(prefix) {
  idCounter += 1;
  return `${prefix}_${idCounter}`;
}

function getDefaultPins(type) {
  if (type === "NO" || type === "SENSOR_NO") return { top: "13", bot: "14" };
  if (type === "NC") return { top: "21", bot: "22" };
  if (type === "PB_NO") return { top: "3", bot: "4" };
  if (type === "PB_NC") return { top: "1", bot: "2" };
  if (type === "TIMER_NO") return { top: "57", bot: "58" };
  if (type === "TIMER_NC") return { top: "55", bot: "56" };
  return { top: "", bot: "" };
}

function isAuxContact(typeOrComp) {
  const t = typeof typeOrComp === "string" ? typeOrComp : (typeOrComp && typeOrComp.type);
  return t === "NO" || t === "NC" || t === "TIMER_NO" || t === "TIMER_NC" || t === "SENSOR_NO";
}

function isPushButton(typeOrComp) {
  const t = typeof typeOrComp === "string" ? typeOrComp : (typeOrComp && typeOrComp.type);
  return t === "PB_NO" || t === "PB_NC";
}

function isTimerCoil(typeOrComp) {
  const t = typeof typeOrComp === "string" ? typeOrComp : (typeOrComp && typeOrComp.type);
  return t === "TIMER_TON" || t === "TIMER_TOFF";
}

function extractTag(label) {
  if (!label) return "";
  const clean = String(label).trim().toUpperCase().replace(/^-+/, "");
  const m = clean.match(/[A-Z]+\d+/);
  return m ? m[0] : clean.split(/\s+/)[0];
}

function formatOriginCode(label) {
  const raw = String(label || "").trim();
  if (/timer/i.test(raw) && !/-?t\d+/i.test(raw.replace(/timer/gi, ""))) return "T";
  const cleaned = raw
    .replace(/\b(KONTAK|TIMER|NO|NC|RELAY|AUX|BANTU|SENSOR|PUSH|BUTTON|PB)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const m = cleaned.match(/-?[A-Za-z]+\d*/);
  return m ? m[0].replace(/^-/, "").toUpperCase() : cleaned.replace(/^-/, "");
}

function createInitialState() {
  return {
    components: [
      { id: "SRC_L1", type: "SOURCE_L1", label: "L1", x: 180, y: 80, w: 36, h: 36, active: false, energized: false },
      { id: "PB_NC1", type: "PB_NC", label: "STOP -S0", pinTop: "1", pinBot: "2", x: 180, y: 165, w: 36, h: 52, active: false, energized: false },
      { id: "PB_NO1", type: "PB_NO", label: "START -S1", pinTop: "3", pinBot: "4", x: 180, y: 270, w: 36, h: 52, active: false, energized: false },
      { id: "K1_NO", type: "NO", label: "K1", pinTop: "13", pinBot: "14", x: 275, y: 270, w: 36, h: 52, active: false, energized: false },
      { id: "K1_COIL", type: "COIL", label: "-K1", x: 180, y: 390, w: 36, h: 54, active: false, energized: false },
      { id: "SINK_N1", type: "SINK_N", label: "N", x: 180, y: 505, w: 36, h: 36, active: false, energized: false }
    ],
    connections: [
      { from: "SRC_L1", to: "PB_NC1", phase: "L1" },
      { from: "PB_NC1", to: "PB_NO1", phase: "L1" },
      { from: "PB_NC1", to: "K1_NO", phase: "L1" },
      { from: "PB_NO1", to: "K1_COIL", phase: "L1" },
      { from: "K1_NO", to: "K1_COIL", phase: "L1" },
      { from: "K1_COIL", to: "SINK_N1", phase: "N" }
    ]
  };
}

let state = createInitialState();

function pushHistory() {
  historyStack.push(JSON.stringify(state));
  if (historyStack.length > 35) historyStack.shift();
  redoStack.length = 0;
}

function resizeCanvas() {
  if (!canvas || !ctx || !canvas.parentElement) return;
  const rect = canvas.parentElement.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.floor(rect.width * dpr));
  canvas.height = Math.max(1, Math.floor(rect.height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

window.addEventListener("resize", resizeCanvas);
resizeCanvas();

function toScreen(wx, wy) {
  return [wx * zoom + panX, wy * zoom + panY];
}

function toWorld(sx, sy) {
  return [(sx - panX) / zoom, (sy - panY) / zoom];
}

// Menentukan apakah kontak berada di posisi tertutup (menyambung) pada saat ini:
// - NO / PB_NO / TIMER_NO: before (aktif=false) -> terbuka; after (aktif=true) -> tertutup siku
// - NC / PB_NC / TIMER_NC: before (aktif=false) -> tertutup siku; after (aktif=true) -> terbuka
function isContactClosed(comp, energizedTags, activeTimers) {
  if (!comp) return false;
  if (comp.type === "AKI") return false;
  const tag = extractTag(comp.label);
  const t = String(comp.type || "");
  const isNC = t.includes("NC") || (String(comp.pinTop) === "1" && String(comp.pinBot) === "2");

  if (isPushButton(t)) {
    return isNC ? !comp.active : Boolean(comp.active);
  }
  if (t === "SELECTOR" || t === "MCB_1P" || t === "MCB_3P") {
    return Boolean(comp.active);
  }
  if (t === "TIMER_NO" || t === "TIMER_NC") {
    const tDone = Boolean(tag && activeTimers && activeTimers.has(tag));
    return t === "TIMER_NC" ? !tDone : tDone;
  }
  if (t === "TOR_1P" || t === "TOR_3P") {
    return !comp.tripped && !comp.active;
  }
  if (t === "CONTACTOR_3P") {
    const kOn = Boolean(tag && energizedTags && energizedTags.has(tag));
    return isNC ? !kOn : kOn;
  }
  if (isAuxContact(t) || comp.id === "K1_NO") {
    const kOn = Boolean(tag && energizedTags && energizedTags.has(tag));
    const torTripped = Boolean(
      tag &&
      typeof state !== "undefined" &&
      Array.isArray(state.components) &&
      state.components.some(
        (x) => (x.type === "TOR_1P" || x.type === "TOR_3P") && extractTag(x.label) === tag && x.tripped
      )
    );
    if (torTripped) return isNC ? false : true;
    return isNC ? !kOn : kOn;
  }
  return !isNC;
}
function isConducting(comp, energizedTags, activeTimers) {
  if (
    comp.type === "SOURCE_L1" ||
    comp.type === "SOURCE_3P" ||
    comp.type === "SINK_N" ||
    comp.type === "COIL" ||
    isTimerCoil(comp.type) ||
    comp.type === "LAMP"
  ) {
    return true;
  }
  return isContactClosed(comp, energizedTags, activeTimers);
}

function getLampColorFromLabel(label, fallbackColor, comp) {
  const txt = String(label || "").toUpperCase().trim();

  if (fallbackColor && /^#[0-9a-f]{6}$/i.test(String(fallbackColor).trim())) {
    return fallbackColor.trim();
  }

  if (/(?:^|[-_\s:])(MERAH|RED|R)(?:$|[-_\s:0-9])/.test(txt)) return "#ff6b6b";
  if (/(?:^|[-_\s:])(KUNING|YELLOW|Y)(?:$|[-_\s:0-9])/.test(txt)) return "#ffd166";
  if (/(?:^|[-_\s:])(HIJAU|GREEN|G)(?:$|[-_\s:0-9])/.test(txt)) return "#4be07a";
  if (/(?:^|[-_\s:])(BIRU|BLUE|B)(?:$|[-_\s:0-9])/.test(txt)) return "#4da6ff";

  return "#4be07a";
}
function isLoadComponent(comp) {
  return comp.type === "COIL" || isTimerCoil(comp.type) || comp.type === "LAMP" || comp.type === "MOTOR_3P" || comp.type === "MOTOR_3P_STD" || comp.type === "MOTOR_1P" || comp.type === "BELL_1P";
}

function getNeutralReachableSet(energizedTags, activeTimers) {
  const reachable = new Set();
  const queue = [];

  state.components.forEach((c) => {
    if (c.type === "SINK_N") {
      reachable.add(c.id);
      queue.push(c.id);
    }
  });

  let guard = 0;
  const maxIter = Math.max(64, (state.components.length + state.connections.length) * 6 + 32);
  while (queue.length > 0 && guard < maxIter) {
    guard += 1;
    const currId = queue.shift();
    const curr = state.components.find((x) => x.id === currId);
    if (!curr) continue;

    const canPass =
      curr.type === "SINK_N" ||
      (!isLoadComponent(curr) && isConducting(curr, energizedTags, activeTimers));
    if (!canPass) continue;

    state.connections.forEach((conn) => {
      if (conn.from === curr.id || conn.to === curr.id) {
        const nxtId = conn.from === curr.id ? conn.to : conn.from;
        const nxt = state.components.find((x) => x.id === nxtId);
        if (!nxt || nxt.type === "SOURCE_L1" || nxt.type === "SOURCE_3P") return;
        if (!reachable.has(nxt.id)) {
          reachable.add(nxt.id);
          queue.push(nxt.id);
        }
      }
    });
  }

  return reachable;
}

function evaluateCircuit() {
  const liveConnections = new Set();
  const neutralConnections = new Set();

  state.components.forEach((c) => {
    c.energized = false;
    c.hasPhase = false;
    c.hasNeutral = false;
    if (isTimerCoil(c.type)) c.timerInput = false;
  });

  if (!isPlaying) {
    if (typeof k1Latched !== "undefined") k1Latched = false;
    return { liveConnections, neutralConnections, energizedTags: new Set(), activeTimers: new Set() };
  }

  const compById = new Map(state.components.map((c) => [c.id, c]));
  const portKey = (compId, port, lane) => {
    const p = port || "bot";
    return typeof lane === "number" ? `${compId}:${lane}:${p}` : `${compId}:${p}`;
  };

  const stopComp = state.components.find(
    (c) => c.id === "PB_NC1" || (/NC/i.test(String(c.type || "")) && isPushButton(c.type))
  );
  const stopPressed = Boolean(stopComp && stopComp.active);
  if (stopPressed && typeof k1Latched !== "undefined") {
    k1Latched = false;
  }

  let energizedTags = new Set();
  let activeTimers = new Set();

  state.components.forEach((c) => {
    const tag = extractTag(c.label);
    if (isTimerCoil(c.type) && c.timerDone && tag) {
      activeTimers.add(tag);
    }
  });

  if (!stopPressed && typeof k1Latched !== "undefined" && k1Latched) {
    energizedTags.add("K1");
  }

  let phaseNodes = new Set();
  let neutralNodes = new Set();

  const maxOuter = 12;
  for (let pass = 0; pass < maxOuter; pass++) {
    phaseNodes = new Set();
    neutralNodes = new Set();
    const phaseQueue = [];
    const neutralQueue = [];

    liveConnections.clear();
    neutralConnections.clear();

    // Seed sumber Fasa & Netral per kutub
    state.components.forEach((c) => {
      if (c.type === "SOURCE_L1") {
        [portKey(c.id, "bot"), portKey(c.id, "top")].forEach((k) => {
          if (!phaseNodes.has(k)) {
            phaseNodes.add(k);
            phaseQueue.push(k);
          }
        });
      } else if (c.type === "SOURCE_3P") {
        [0, 1, 2].forEach((ln) => {
          const k = portKey(c.id, "bot", ln);
          if (!phaseNodes.has(k)) {
            phaseNodes.add(k);
            phaseQueue.push(k);
          }
        });
      } else if (c.type === "AKI") {
        phaseNodes.add(portKey(c.id, "top")); phaseQueue.push(portKey(c.id, "top"));
        neutralNodes.add(portKey(c.id, "bot")); neutralQueue.push(portKey(c.id, "bot"));
      } else if (c.type === "SINK_N") {
        [portKey(c.id, "top"), portKey(c.id, "bot")].forEach((k) => {
          if (!neutralNodes.has(k)) {
            neutralNodes.add(k);
            neutralQueue.push(k);
          }
        });
      }
    });

    const propagate = (nodeSet, queue, isPhaseMode) => {
      let steps = 0;
      const limit = Math.max(128, (state.components.length * 4 + state.connections.length * 4) * 4 + 64);
      while (queue.length > 0 && steps < limit) {
        steps += 1;
        const currKey = queue.shift();
        const parts = currKey.split(":");
        const compId = parts[0];
        const hasLane = parts.length === 3;
        const lane = hasLane ? Number(parts[1]) : undefined;
        const port = hasLane ? parts[2] : parts[1];
        const comp = compById.get(compId);
        if (!comp) continue;

        // 1) Propagasi lewat kabel yang terhubung ke kutub ini
        state.connections.forEach((conn, idx) => {
          const aKey = portKey(conn.from, conn.fromPort || "bot", conn.fromLane !== undefined ? conn.fromLane : conn.lane);
          const bKey = portKey(conn.to, conn.toPort || "top", conn.toLane !== undefined ? conn.toLane : conn.lane);


          if (aKey === currKey || bKey === currKey) {
            const nxtKey = aKey === currKey ? bKey : aKey;
            if (isPhaseMode) {
              liveConnections.add(idx);
              if (!nodeSet.has(nxtKey)) {
                nodeSet.add(nxtKey);
                queue.push(nxtKey);
              }
            } else {
              neutralConnections.add(idx);
              if (!nodeSet.has(nxtKey)) {
                nodeSet.add(nxtKey);
                queue.push(nxtKey);
              }
            }
          }
        });

        // 2) Propagasi internal saklar/kontak jika sedang menghantarkan
        if (!isLoadComponent(comp) && comp.type !== "SINK_N" && comp.type !== "SOURCE_L1" && comp.type !== "SOURCE_3P") {
          if (isConducting(comp, energizedTags, activeTimers)) {
            const otherPort = port === "top" ? "bot" : "top";
            const otherKey = portKey(comp.id, otherPort, lane);
            if (!nodeSet.has(otherKey)) {
              nodeSet.add(otherKey);
              queue.push(otherKey);
            }
          }
        }
      }
    };

    propagate(phaseNodes, phaseQueue, true);
    propagate(neutralNodes, neutralQueue, false);

    const nextEnergizedTags = new Set();
    const nextActiveTimers = new Set();

    state.components.forEach((c) => {
      const topP = portKey(c.id, "top");
      const botP = portKey(c.id, "bot");

      if (c.type === "SOURCE_L1" || c.type === "SOURCE_3P") {
        c.hasPhase = true;
        c.energized = true;
        return;
      }
      if (c.type === "SINK_N") {
        c.hasNeutral = neutralNodes.has(topP) || neutralNodes.has(botP);
        c.hasPhase = phaseNodes.has(topP) || phaseNodes.has(botP);
        c.energized = false;
        return;
      }

      if (isLoadComponent(c)) {
        if (c.type === "MOTOR_3P_STD") {
          const p0 = phaseNodes.has(portKey(c.id, "top", 0)) || phaseNodes.has(portKey(c.id, "bot", 0));
          const p1 = phaseNodes.has(portKey(c.id, "top", 1)) || phaseNodes.has(portKey(c.id, "bot", 1));
          const p2 = phaseNodes.has(portKey(c.id, "top", 2)) || phaseNodes.has(portKey(c.id, "bot", 2));
          c.hasPhase = p0 || p1 || p2;
          c.energized = p0 && p1 && p2;
          c.starDeltaMode = c.energized ? "STAR" : null;
        } else if (c.type === "MOTOR_3P") {
          const t0 = phaseNodes.has(portKey(c.id, "top", 0));
          const t1 = phaseNodes.has(portKey(c.id, "top", 1));
          const t2 = phaseNodes.has(portKey(c.id, "top", 2));

          const b0 = phaseNodes.has(portKey(c.id, "bot", 0));
          const b1 = phaseNodes.has(portKey(c.id, "bot", 1));
          const b2 = phaseNodes.has(portKey(c.id, "bot", 2));

          const p0 = t0 || b0;
          const p1 = t1 || b1;
          const p2 = t2 || b2;
          const hasAll3Phases = p0 && p1 && p2;
          c.hasPhase = p0 || p1 || p2;

          const bot0 = portKey(c.id, "bot", 0);
          const bot1 = portKey(c.id, "bot", 1);
          const bot2 = portKey(c.id, "bot", 2);

          const visited = new Set([bot0]);
          const q = [bot0];
          let steps = 0;
          const maxSteps = Math.max(64, state.connections.length * 4 + 32);
          while (q.length > 0 && steps < maxSteps) {
            steps += 1;
            const cur = q.shift();
            for (let i = 0; i < state.connections.length; i++) {
              const conn = state.connections[i];
              const aK = portKey(conn.from, conn.fromPort || "bot", conn.fromLane !== undefined ? conn.fromLane : conn.lane);
              const bK = portKey(conn.to, conn.toPort || "top", conn.toLane !== undefined ? conn.toLane : conn.lane);
              if (aK === cur && !visited.has(bK)) {
                visited.add(bK);
                q.push(bK);
              } else if (bK === cur && !visited.has(aK)) {
                visited.add(aK);
                q.push(aK);
              }
            }
            const parts = cur.split(":");
            const cId = parts[0];
            const cObj = compById.get(cId);
            if (cObj && cObj.id !== c.id && !isLoadComponent(cObj) && cObj.type !== "SINK_N" && cObj.type !== "SOURCE_L1" && cObj.type !== "SOURCE_3P") {
              if (isConducting(cObj, energizedTags, activeTimers)) {
                const hasL = parts.length === 3;
                const ln = hasL ? Number(parts[1]) : undefined;
                const pt = hasL ? parts[2] : parts[1];
                const otherK = portKey(cObj.id, pt === "top" ? "bot" : "top", ln);
                if (!visited.has(otherK)) {
                  visited.add(otherK);
                  q.push(otherK);
                }
              }
            }
          }

          const botStarJumper = visited.has(bot1) && visited.has(bot2);
          const botHasSupply = b0 || b1 || b2;

          let detectedMode = null;
          if (hasAll3Phases) {
            if (c.motorMode === "STAR" || c.motorMode === "DELTA") {
              detectedMode = c.motorMode;
            } else if (botStarJumper) {
              detectedMode = "STAR";
            } else if (botHasSupply) {
              detectedMode = "DELTA";
            }
          }

          c.energized = Boolean(hasAll3Phases && detectedMode);
          c.starDeltaMode = c.energized ? detectedMode : null;
        } else {
          const topHasL = phaseNodes.has(topP);
          const botHasL = phaseNodes.has(botP);
          const topHasN = neutralNodes.has(topP);
          const botHasN = neutralNodes.has(botP);

          const canReachAcrossLoads = (startPortKey, targetNodeSet) => {
            if (targetNodeSet.has(startPortKey)) return true;
            const visited = new Set([startPortKey]);
            const queue = [startPortKey];
            let guard = 0;
            const limit = Math.max(64, (state.components.length + state.connections.length) * 6 + 32);

            while (queue.length > 0 && guard < limit) {
              guard += 1;
              const currKey = queue.shift();
              if (targetNodeSet.has(currKey)) return true;

              const parts = currKey.split(":");
              const cId = parts[0];
              const cPort = parts[1] || "bot";
              const cObj = compById.get(cId);

              // Lewat kabel penghubung
              state.connections.forEach((conn) => {
                if (conn.phase === "N" && targetNodeSet === phaseNodes) return;
                if (conn.phase === "L1" && targetNodeSet === neutralNodes) return;
                const aK = portKey(conn.from, conn.fromPort || "bot", conn.fromLane !== undefined ? conn.fromLane : conn.lane);
                const bK = portKey(conn.to, conn.toPort || "top", conn.toLane !== undefined ? conn.toLane : conn.lane);
                if (aK === currKey && !visited.has(bK)) {
                  visited.add(bK);
                  queue.push(bK);
                } else if (bK === currKey && !visited.has(aK)) {
                  visited.add(aK);
                  queue.push(aK);
                }
              });

              // Lewat kutub lain pada komponen beban (terutama rantai lampu seri)
              if (cObj && isLoadComponent(cObj) && cObj.type !== "MOTOR_3P") {
                const otherP = cPort === "top" ? "bot" : "top";
                const otherK = portKey(cObj.id, otherP);
                if (!visited.has(otherK)) {
                  visited.add(otherK);
                  queue.push(otherK);
                }
              }
            }
            return false;
          };

          const findChainToTarget = (startPortKey, targetNodeSet) => {
            if (targetNodeSet.has(startPortKey)) return { ok: true, connIndices: [], lampIds: [] };
            const visited = new Set([startPortKey]);
            const queue = [{ key: startPortKey, conns: [], lamps: [] }];
            let guard = 0;
            const limit = Math.max(128, (state.components.length + state.connections.length) * 8 + 64);

            while (queue.length > 0 && guard < limit) {
              guard += 1;
              const curr = queue.shift();
              if (targetNodeSet.has(curr.key)) {
                return { ok: true, connIndices: curr.conns, lampIds: curr.lamps };
              }

              const parts = curr.key.split(":");
              const cId = parts[0];
              const cPort = parts[1] || "bot";
              const cObj = compById.get(cId);

              state.connections.forEach((conn, cIdx) => {
                const aK = portKey(conn.from, conn.fromPort || "bot", conn.fromLane !== undefined ? conn.fromLane : conn.lane);
                const bK = portKey(conn.to, conn.toPort || "top", conn.toLane !== undefined ? conn.toLane : conn.lane);
                if (aK === curr.key && !visited.has(bK)) {
                  visited.add(bK);
                  queue.push({ key: bK, conns: [...curr.conns, cIdx], lamps: curr.lamps });
                } else if (bK === curr.key && !visited.has(aK)) {
                  visited.add(aK);
                  queue.push({ key: aK, conns: [...curr.conns, cIdx], lamps: curr.lamps });
                }
              });

              // Telusuri lampu lain sebagai bagian dari jalur seri
              if (cObj && cObj.type === "LAMP" && cObj.id !== c.id) {
                const otherP = cPort === "top" ? "bot" : "top";
                const otherK = portKey(cObj.id, otherP);
                if (!visited.has(otherK)) {
                  visited.add(otherK);
                  const nextLamps = curr.lamps.includes(cObj.id)
                    ? curr.lamps
                    : [...curr.lamps, cObj.id];
                  queue.push({
                    key: otherK,
                    conns: curr.conns,
                    lamps: nextLamps
                  });
                }
              }
            }
            return { ok: false, connIndices: [], lampIds: [] };
          };

          let seriesChain = null;
          if (c.type === "LAMP") {
            if (topHasL) {
              const res = findChainToTarget(botP, neutralNodes);
              if (res.ok) seriesChain = { ...res, dir: "L_TO_N" };
            } else if (botHasL) {
              const res = findChainToTarget(topP, neutralNodes);
              if (res.ok) seriesChain = { ...res, dir: "L_TO_N" };
            } else if (topHasN) {
              const res = findChainToTarget(botP, phaseNodes);
              if (res.ok) seriesChain = { ...res, dir: "N_TO_L" };
            } else if (botHasN) {
              const res = findChainToTarget(topP, phaseNodes);
              if (res.ok) seriesChain = { ...res, dir: "N_TO_L" };
            }
          }

          if (seriesChain) {
            seriesChain.connIndices.forEach((cIdx) => {
              const wire = state.connections[cIdx];
              if (wire && wire.phase !== "N") liveConnections.add(cIdx);
            });
            seriesChain.lampIds.forEach((lId) => {
              const chainLamp = compById.get(lId);
              if (chainLamp) {
                chainLamp.energized = true;
                chainLamp.hasPhase = true;
                chainLamp.hasNeutral = true;
              }
            });
          }

          const seriesActive = Boolean(seriesChain);
          c.hasPhase = Boolean(topHasL || botHasL || seriesActive);
          c.hasNeutral = Boolean(topHasN || botHasN || seriesActive);
          c.energized = Boolean(
            (topHasL && botHasN) ||
            (botHasL && topHasN) ||
            seriesActive
          );
        }

        if (isTimerCoil(c.type)) c.timerInput = c.energized;
        if (c.type === "COIL" && c.energized) {
          const tag = extractTag(c.label);
          if (tag) nextEnergizedTags.add(tag);
        }
        if (isTimerCoil(c.type) && c.timerDone) {
          const tag = extractTag(c.label);
          if (tag) nextActiveTimers.add(tag);
        }
      } else {
        const topHasL = phaseNodes.has(topP);
        const botHasL = phaseNodes.has(botP);
        const topHasN = neutralNodes.has(topP);
        const botHasN = neutralNodes.has(botP);

        c.hasPhase = topHasL || botHasL;
        c.hasNeutral = topHasN || botHasN;
        const cond = isConducting(c, energizedTags, activeTimers);
        c.closed = cond;
        c.energized = Boolean((topHasL || botHasL) && cond);
      }
    });

    // Tandai semua kabel fasa yang menyentuh kutub berfasa aktif
    state.connections.forEach((conn, idx) => {
      if (conn.phase === "N") return;
      const aKey = portKey(conn.from, conn.fromPort || "bot", conn.fromLane !== undefined ? conn.fromLane : conn.lane);
      const bKey = portKey(conn.to, conn.toPort || "top", conn.toLane !== undefined ? conn.toLane : conn.lane);
      const aComp = compById.get(conn.from);
      const bComp = compById.get(conn.to);
      if (phaseNodes.has(aKey) && (!bComp || bComp.type !== "SINK_N")) {
        liveConnections.add(idx);
      }
      if (phaseNodes.has(bKey) && (!aComp || aComp.type !== "SINK_N")) {
        liveConnections.add(idx);
      }
    });

    const tagsChanged =
      nextEnergizedTags.size !== energizedTags.size ||
      [...nextEnergizedTags].some((t) => !energizedTags.has(t));
    const timersChanged =
      nextActiveTimers.size !== activeTimers.size ||
      [...nextActiveTimers].some((t) => !activeTimers.has(t));

    energizedTags = nextEnergizedTags;
    activeTimers = nextActiveTimers;

    if (!tagsChanged && !timersChanged && pass >= 2) break;
  }

  // Perbarui status pengunci K1 berdasarkan apakah koil/tag K1 benar-benar bertegangan
  const k1Coil = state.components.find((c) => c.id === "K1_COIL" || (c.type === "COIL" && extractTag(c.label) === "K1"));
  if (typeof k1Latched !== "undefined") {
    if (stopPressed) {
      k1Latched = false;
    } else if ((k1Coil && k1Coil.energized) || energizedTags.has("K1")) {
      k1Latched = true;
    } else {
      k1Latched = false;
    }
  }

  return { liveConnections, neutralConnections, energizedTags, activeTimers };
}

let lastTime = performance.now();
function stepTimers(dt) {
  if (!isPlaying) return;
  state.components.forEach((c) => {
    if (!isTimerCoil(c.type)) return;
    const delay = Math.max(0.5, Number(c.delay) || 3);
    c.elapsed = Number(c.elapsed) || 0;
    if (c.type === "TIMER_TON") {
      if (c.timerInput) {
        c.elapsed = Math.min(delay, c.elapsed + dt);
        c.timerDone = c.elapsed >= delay;
      } else {
        c.elapsed = 0;
        c.timerDone = false;
      }
    } else {
      if (c.timerInput) {
        c.elapsed = delay;
        c.timerDone = true;
      } else if (c.timerDone) {
        c.elapsed = Math.max(0, c.elapsed - dt);
        if (c.elapsed <= 0) c.timerDone = false;
      }
    }
  });
}

function drawGrid() {
  if (!canvas || !ctx || !canvas.parentElement) return;
  const rect = canvas.parentElement.getBoundingClientRect();
  ctx.fillStyle = "#0e1412";
  ctx.fillRect(0, 0, rect.width, rect.height);

  const step = 24 * zoom;
  if (step < 6) return;
  const sx = ((panX % step) + step) % step;
  const sy = ((panY % step) + step) % step;

  ctx.strokeStyle = "#17211d";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = sx; x < rect.width; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, rect.height);
  }
  for (let y = sy; y < rect.height; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(rect.width, y);
  }
  ctx.stroke();
}

function drawMcbSymbol(cx, pTopY, pBotY, closed, z, scale = 1) {
  const span = pBotY - pTopY;
  const topLineEndY = pTopY + span * 0.24;
  const bendY = pTopY + span * 0.72;
  const leverX = cx - 7 * z * scale;
  const leverTopY = pTopY + span * 0.34;

  ctx.save();
  // Batang vertikal atas & bawah
  ctx.beginPath();
  ctx.moveTo(cx, pTopY);
  ctx.lineTo(cx, topLineEndY);
  ctx.moveTo(cx, bendY);
  ctx.lineTo(cx, pBotY);
  ctx.stroke();

  // Bilah kontak: miring terbuka saat OFF, lurus menyambung saat ON
  ctx.beginPath();
  if (closed) {
    ctx.moveTo(cx, topLineEndY);
    ctx.lineTo(cx, bendY);
  } else {
    ctx.moveTo(leverX, leverTopY);
    ctx.lineTo(cx, bendY);
  }
  ctx.stroke();

  // Elemen termal (kotak persegi menjorok ke kiri) di bagian atas tuas
  const midX = closed ? cx : (leverX + cx) * 0.5;
  const termY = pTopY + span * 0.44;
  const bw = 5.5 * z * scale;
  const bh = 4.2 * z * scale;
  const bx = midX - 11 * z * scale;
  ctx.beginPath();
  ctx.moveTo(midX, termY);
  ctx.lineTo(bx + bw, termY);
  ctx.lineTo(bx + bw, termY - bh * 0.5);
  ctx.lineTo(bx, termY - bh * 0.5);
  ctx.lineTo(bx, termY + bh * 0.5);
  ctx.lineTo(bx + bw, termY + bh * 0.5);
  ctx.lineTo(bx + bw, termY);
  ctx.stroke();

  // Elemen magnetik (tanda panah menunjuk ke kiri) di bagian bawah tuas
  const magY = pTopY + span * 0.60;
  const magBaseX = closed ? cx : (leverX + cx) * 0.5 + (cx - leverX) * 0.22;
  const tipX = magBaseX - 12 * z * scale;
  const headLen = 5.2 * z * scale;
  const headHalf = 3.2 * z * scale;

  ctx.beginPath();
  ctx.moveTo(magBaseX, magY);
  ctx.lineTo(tipX + headLen, magY);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(tipX, magY);
  ctx.lineTo(tipX + headLen, magY - headHalf);
  ctx.lineTo(tipX + headLen, magY + headHalf);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBentuk1Open(cx, pTopY, pBotY, z) {
  const span = pBotY - pTopY;
  const topEndY = pTopY + span * 0.32;
  const gapStartY = topEndY + 6 * z;
  const bendY = pTopY + span * 0.72;
  const leftX = cx - 8 * z;

  ctx.beginPath();
  // Batang vertikal atas (terputus sebelum celah)
  ctx.moveTo(cx, pTopY);
  ctx.lineTo(cx, topEndY);

  // Garis miring dari kiri-atas menuju titik tekuk, lalu vertikal ke bawah
  ctx.moveTo(leftX, gapStartY);
  ctx.lineTo(cx, bendY);
  ctx.lineTo(cx, pBotY);
  ctx.stroke();
}

function drawBentuk2Closed(cx, pTopY, pBotY, z) {
  const span = pBotY - pTopY;
  const elbowY = pTopY + span * 0.44;
  const rightX = cx - 9 * z;
  const bendY = pTopY + span * 0.72;

  ctx.beginPath();
  // Turun ke siku, belok kanan, lalu garis miring ke kiri-bawah menuju titik tekuk & turun
  ctx.moveTo(cx, pTopY);
  ctx.lineTo(cx, elbowY);
  ctx.lineTo(rightX, elbowY);
  ctx.lineTo(cx, bendY);
  ctx.lineTo(cx, pBotY);
  ctx.stroke();
}

function drawComponent(c, energizedTags, activeTimers) {
  const [sx, sy] = toScreen(c.x, c.y);
  const sw = c.w * zoom;
  const sh = c.h * zoom;
  const cx = sx + sw * 0.5;
  const topY = sy;
  const botY = sy + sh;

  ctx.save();
  ctx.strokeStyle = c.energized ? "#ff3b30" : "#cfd8d3";
  ctx.fillStyle = c.energized ? "#ff3b30" : "#cfd8d3";
  ctx.lineWidth = Math.max(1.8, 2.3 * zoom);

  if (c.type === "SOURCE_L1") {
    ctx.beginPath();
    ctx.arc(cx, sy + sh * 0.5, 13 * zoom, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = `bold ${11 * zoom}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("L1", cx, sy + sh * 0.5);
  } else if (c.type === "SOURCE_3P") {
    const lanes = [-26, 0, 26];
    const names = ["R", "S", "T"];
    ctx.font = `bold ${8.5 * zoom}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    lanes.forEach((dx, i) => {
      const lx = cx + dx * zoom;
      const ly = sy + sh * 0.42;
      ctx.strokeStyle = ctx.fillStyle = ["#ff3b30", "#ffd166", "#4be07a"][i];
      ctx.beginPath();
      ctx.arc(lx, ly, 7 * zoom, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillText(names[i], lx, ly);
      ctx.beginPath();
      ctx.moveTo(lx, ly + 7 * zoom);
      ctx.lineTo(lx, botY);
      ctx.stroke();
    });
  } else if (c.type === "MCB_3P") {
    const closed = isContactClosed(c, energizedTags, activeTimers);
    const pTopY = sy + sh * 0.24;
    const pBotY = sy + sh * 0.78;
    const lanes = [-26, 0, 26];
    const topPins = ["1", "3", "5"];
    const botPins = ["2", "4", "6"];
    ctx.font = `${8 * zoom}px sans-serif`;
    ctx.textAlign = "center";

    lanes.forEach((dx, i) => {
      const lx = cx + dx * zoom;
      ctx.beginPath();
      ctx.moveTo(lx, topY);
      ctx.lineTo(lx, pTopY);
      ctx.moveTo(lx, pBotY);
      ctx.lineTo(lx, botY);
      ctx.stroke();

      // Kontak NO berjejer tiga: engsel atas bersih, bilah terbuka (OFF) / menyambung (ON)
      ctx.beginPath();
      ctx.arc(lx, pTopY, 2 * zoom, 0, Math.PI * 2);
      ctx.fillStyle = closed ? "#ff3b30" : "#dce6e1";
      ctx.fill();

      drawMcbSymbol(lx, pTopY, pBotY, closed, zoom, 0.55);

      ctx.fillStyle = "#dce6e1";
      ctx.fillText(topPins[i], lx - 6.5 * zoom, pTopY - 4 * zoom);
      ctx.fillText(botPins[i], lx - 6.5 * zoom, pBotY + 6 * zoom);
    });

    // Garis hubung mekanis antar 3 kontak NO
    ctx.save();
    ctx.setLineDash([3 * zoom, 2.5 * zoom]);
    const linkY = sy + sh * 0.52;
    ctx.beginPath();
    ctx.moveTo(cx - 29 * zoom, linkY);
    ctx.lineTo(cx + 29 * zoom, linkY);
    ctx.stroke();
    ctx.restore();
    } else if (c.type === "TOR_3P") {
    const closed = isContactClosed(c, energizedTags, activeTimers);
    const pTopY = sy + sh * 0.24;
    const pBotY = sy + sh * 0.78;
    const lanes = [-26, 0, 26];
    const topPins = ["L1", "L2", "L3"];
    const botPins = ["T1", "T2", "T3"];
    ctx.font = `${7.5 * zoom}px sans-serif`;
    ctx.textAlign = "center";

    lanes.forEach((dx, i) => {
      const lx = cx + dx * zoom;
      ctx.beginPath();
      ctx.moveTo(lx, topY);
      ctx.lineTo(lx, pTopY);
      ctx.moveTo(lx, pBotY);
      ctx.lineTo(lx, botY);
      ctx.stroke();

      // Elemen thermal / bimetal pada tiap fasa
      ctx.beginPath();
      ctx.moveTo(lx, pTopY);
      if (closed) {
        ctx.lineTo(lx, pBotY);
      } else {
        ctx.lineTo(lx + 4.5 * zoom, pBotY - 2 * zoom);
      }
      ctx.stroke();

      ctx.fillStyle = closed ? "#dce6e1" : "#ff8a80";
      ctx.fillText(topPins[i], lx, pTopY - 5 * zoom);
      ctx.fillText(botPins[i], lx, pBotY + 8 * zoom);
    });

    // Garis penghubung trip mekanis 3 fasa
    ctx.save();
    ctx.setLineDash([3 * zoom, 2.5 * zoom]);
    const linkY = sy + sh * 0.5;
    ctx.beginPath();
    ctx.moveTo(cx - 29 * zoom, linkY);
    ctx.lineTo(cx + 29 * zoom, linkY);
    ctx.stroke();
    ctx.restore();
  } else if (c.type === "TOR_1P") {
    const closed = isContactClosed(c, energizedTags, activeTimers);
    const pTopY = sy + sh * 0.25;
    const pBotY = sy + sh * 0.75;
    ctx.beginPath();
    ctx.moveTo(cx, topY);
    ctx.lineTo(cx, pTopY);
    ctx.moveTo(cx, pBotY);
    ctx.lineTo(cx, botY);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx, pTopY);
    if (closed) {
      ctx.lineTo(cx, pBotY);
    } else {
      ctx.lineTo(cx + 5 * zoom, pBotY - 2 * zoom);
    }
    ctx.stroke();

    ctx.font = `${7.5 * zoom}px sans-serif`;
    ctx.textAlign = "center";
    ctx.fillStyle = closed ? "#dce6e1" : "#ff8a80";
    ctx.fillText(c.pinTop || "L1", cx + 10 * zoom, pTopY + 3 * zoom);
    ctx.fillText(c.pinBot || "T1", cx + 10 * zoom, pBotY + 3 * zoom);
} else if (c.type === "CONTACTOR_3P") {
    const closed = isContactClosed(c, energizedTags, activeTimers);
    const pTopY = sy + sh * 0.24;
    const pBotY = sy + sh * 0.78;
    const lanes = [-26, 0, 26];
    const topPins = ["1", "3", "5"];
    const botPins = ["2", "4", "6"];
    ctx.font = `${8 * zoom}px sans-serif`;
    ctx.textAlign = "center";

    lanes.forEach((dx, i) => {
      const lx = cx + dx * zoom;
      ctx.beginPath();
      ctx.moveTo(lx, topY);
      ctx.lineTo(lx, pTopY);
      ctx.moveTo(lx, pBotY);
      ctx.lineTo(lx, botY);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(lx, pBotY);
      if (closed) {
        ctx.lineTo(lx, pTopY);
      } else {
        ctx.lineTo(lx - 4.5 * zoom, pTopY + 3 * zoom);
      }
      ctx.stroke();

      ctx.fillStyle = "#dce6e1";
      ctx.fillText(topPins[i], lx - 6 * zoom, pTopY - 4 * zoom);
      ctx.fillText(botPins[i], lx - 6 * zoom, pBotY + 6 * zoom);
      ctx.fillStyle = c.energized ? "#ff3b30" : "#cfd8d3";
    });

    // Garis penghubung mekanis antar 3 kontak utama NO
    ctx.save();
    ctx.setLineDash([3 * zoom, 2.5 * zoom]);
    const linkY = sy + sh * 0.52;
    ctx.beginPath();
    ctx.moveTo(cx - 29 * zoom, linkY);
    ctx.lineTo(cx + 29 * zoom, linkY);
    ctx.stroke();
    ctx.restore();
  } else if (c.type === "MOTOR_3P" || c.type === "MOTOR_3P_STD") {
    const r = Math.min(sw, sh) * 0.28;
    const mcy = sy + sh * 0.50;
    const lanes = [-26, 0, 26];
    const topNames = ["U1", "V1", "W1"];
    const botNames = ["W2", "U2", "V2"];

    const activeMode = c.energized ? (c.starDeltaMode || c.motorMode || "STAR") : null;
    const isStar = activeMode === "STAR";
    const isDelta = activeMode === "DELTA";

    ctx.save();
    ctx.font = `bold ${8.5 * zoom}px sans-serif`;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    lanes.forEach((dx, i) => {
      const lx = cx + dx * zoom;

      // Kaki atas ke lingkaran motor
      ctx.beginPath();
      ctx.moveTo(lx, topY);
      ctx.lineTo(lx, mcy - r);
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = Math.max(1.8, 2.2 * zoom);
      ctx.stroke();

      // Label U1, V1, W1 di sebelah kiri kutub atas
      ctx.fillStyle = "#f1f5f9";
      ctx.fillText(topNames[i], lx - 7 * zoom, topY + 9 * zoom);

      // Kaki bawah dari lingkaran motor ke kutub bawah
      ctx.beginPath();
      ctx.moveTo(lx, mcy + r);
      ctx.lineTo(lx, botY);
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = Math.max(1.8, 2.2 * zoom);
      ctx.stroke();

      // Label U2, V2, W2 di sebelah kiri kutub bawah
      ctx.fillStyle = "#f1f5f9";
      ctx.fillText(botNames[i], lx - 7 * zoom, botY - 9 * zoom);
    });

    let fillColor = "#1e293b";
    let strokeColor = "#e2e8f0";
    let labelColor = "#f8fafc";

    if (isDelta) {
      fillColor = "#ef4444";
      strokeColor = "#991b1b";
      labelColor = "#ffffff";
    } else if (isStar) {
      fillColor = "#facc15";
      strokeColor = "#ca8a04";
      labelColor = "#0f172a";
    }

    ctx.beginPath();
    ctx.arc(cx, mcy, r, 0, Math.PI * 2);
    ctx.fillStyle = fillColor;
    ctx.fill();
    ctx.lineWidth = Math.max(2.2, 2.6 * zoom);
    ctx.strokeStyle = strokeColor;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = labelColor;
    ctx.font = `bold ${9.5 * zoom}px sans-serif`;
    ctx.fillText("M 3~", cx, mcy - (isStar || isDelta ? 7 * zoom : 0));

    if (isDelta) {
      const s = 6.5 * zoom;
      const cySym = mcy + 5 * zoom;
      ctx.beginPath();
      ctx.moveTo(cx, cySym - s * 0.85);
      ctx.lineTo(cx - s, cySym + s * 0.75);
      ctx.lineTo(cx + s, cySym + s * 0.75);
      ctx.closePath();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(2, 2.4 * zoom);
      ctx.stroke();
    } else if (isStar) {
      const s = 6 * zoom;
      const cySym = mcy + 5 * zoom;
      ctx.beginPath();
      ctx.moveTo(cx, cySym);
      ctx.lineTo(cx, cySym - s);
      ctx.moveTo(cx, cySym);
      ctx.lineTo(cx - s * 0.86, cySym + s * 0.5);
      ctx.moveTo(cx, cySym);
      ctx.lineTo(cx + s * 0.86, cySym + s * 0.5);
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = Math.max(2, 2.4 * zoom);
      ctx.stroke();
    }

    ctx.restore();
  } else if (c.type === "MOTOR_1P") {
    const r = Math.min(sw, sh) * 0.36;
    const mcy = sy + sh * 0.62;
    const motorOn = Boolean(c.energized);

    ctx.save();
    if (motorOn) {
      ctx.strokeStyle = "#ffd54f";
      ctx.fillStyle = "rgba(255, 213, 79, 0.24)";
    }

    ctx.beginPath();
    ctx.arc(cx, mcy, r, 0, Math.PI * 2);
    if (motorOn) ctx.fill();
    ctx.stroke();

    ctx.fillStyle = motorOn ? "#ffeb3b" : "#dce6e1";
    ctx.font = `bold ${10 * zoom}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("M", cx, mcy - 3 * zoom);

    ctx.font = `${7.5 * zoom}px sans-serif`;
    ctx.fillText("1~", cx, mcy + 6 * zoom);
    ctx.restore();

  } else if (c.type === "BELL_1P") {
    const bellOn = Boolean(c.energized);

    ctx.save();
    ctx.strokeStyle = bellOn ? "#ffd54f" : "#dce6e1";
    ctx.fillStyle = bellOn
      ? "rgba(255, 213, 79, 0.35)"
      : "rgba(220, 230, 225, 0.12)";

    ctx.beginPath();
    ctx.moveTo(cx - 10 * zoom, sy + sh * 0.66);
    ctx.lineTo(cx + 10 * zoom, sy + sh * 0.66);
    ctx.quadraticCurveTo(
      cx + 7 * zoom, sy + sh * 0.55,
      cx + 7 * zoom, sy + sh * 0.43
    );
    ctx.quadraticCurveTo(
      cx + 7 * zoom, sy + sh * 0.27,
      cx, sy + sh * 0.27
    );
    ctx.quadraticCurveTo(
      cx - 7 * zoom, sy + sh * 0.27,
      cx - 7 * zoom, sy + sh * 0.43
    );
    ctx.quadraticCurveTo(
      cx - 7 * zoom, sy + sh * 0.55,
      cx - 10 * zoom, sy + sh * 0.66
    );

    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, sy + sh * 0.69, 2 * zoom, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
} else if (c.type === "AKI") {
    ctx.strokeRect(cx - 15 * zoom, sy + sh * 0.24, 30 * zoom, sh * 0.52);
    ctx.font = `bold ${10 * zoom}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ff3b30"; ctx.fillText("+", cx, sy + sh * 0.34);
    ctx.fillStyle = "#dce6e1"; ctx.fillText("12V", cx, sy + sh * 0.5);
    ctx.fillText("−", cx, sy + sh * 0.66);
  } else if (c.type === "SINK_N") {
    ctx.strokeStyle = isPlaying ? "#4da6ff" : "#ffffff";
    ctx.fillStyle = isPlaying ? "#7cc0ff" : "#ffffff";
    ctx.beginPath();
    ctx.arc(cx, sy + sh * 0.5, 13 * zoom, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = `bold ${11 * zoom}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("N", cx, sy + sh * 0.5);
  } else if (c.type === "LAMP") {
    const lampOn = Boolean(c.energized);
    const lampColor = getLampColorFromLabel(c.label, c.color, c);
    const cy = sy + sh * 0.5;
    const r = 13 * zoom;

    // Kabel penghubung atas & bawah ke lingkaran lampu
    ctx.beginPath();
    ctx.moveTo(cx, topY);
    ctx.lineTo(cx, cy - r);
    ctx.moveTo(cx, cy + r);
    ctx.lineTo(cx, botY);
    ctx.strokeStyle = lampOn ? lampColor : "#dce6e1";
    ctx.stroke();

    ctx.save();
    if (lampOn) {
      ctx.shadowColor = lampColor;
      ctx.shadowBlur = 12 * zoom;
      ctx.fillStyle = lampColor;
    } else {
      ctx.fillStyle = "#151d1a";
    }

    // Badan lingkaran lampu indikator
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(1.6, 2 * zoom);
    ctx.strokeStyle = lampOn ? "#ffffff" : "#9fb0a8";
    ctx.stroke();

    // Tanda silang (X) khas simbol lampu indikator
    const d = r * 0.52;
    ctx.strokeStyle = lampOn ? "#0b110e" : "#8b9d94";
    ctx.lineWidth = Math.max(1.4, 1.7 * zoom);
    ctx.beginPath();
    ctx.moveTo(cx - d, cy - d);
    ctx.lineTo(cx + d, cy + d);
    ctx.moveTo(cx + d, cy - d);
    ctx.lineTo(cx - d, cy + d);
    ctx.stroke();

    // Titik pusat lensa
    ctx.beginPath();
    ctx.arc(cx, cy, 2.2 * zoom, 0, Math.PI * 2);
    ctx.fillStyle = lampOn ? "#ffffff" : "#8b9d94";
    ctx.fill();
    ctx.restore();
  } else if (c.type === "COIL" || isTimerCoil(c.type)) {
    const bw = 20 * zoom;
    const bh = 28 * zoom;
    const bx = cx - bw / 2;
    const by = sy + (sh - bh) / 2;
    const coilOn = Boolean(c.energized);
    ctx.beginPath();
    ctx.moveTo(cx, topY);
    ctx.lineTo(cx, by);
    ctx.moveTo(cx, by + bh);
    ctx.lineTo(cx, botY);
    ctx.stroke();

    ctx.save();
    if (coilOn) {
      ctx.strokeStyle = "#ffd54f";
      ctx.fillStyle = "rgba(255, 213, 79, 0.24)";
      ctx.fillRect(bx, by, bw, bh);
    }
    ctx.strokeRect(bx, by, bw, bh);

    if (isTimerCoil(c.type)) {
      const mode = c.type === "TIMER_TON" ? "TON" : "TOFF";
      ctx.fillStyle = coilOn ? "#ffeb3b" : "#dce6e1";
      ctx.font = `bold ${8.5 * zoom}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(mode, cx, by + bh * 0.55);
      const d = Number(c.delay) || 3;
      const eTime = Number(c.elapsed) || 0;
      ctx.fillStyle = coilOn ? "#ffd54f" : "#dce6e1";
      ctx.font = `${10.5 * zoom}px sans-serif`;
      ctx.textAlign = "right";
      ctx.fillText(`${mode} ${eTime.toFixed(1)}/${d}s`, sx - 10 * zoom, sy + sh * 0.68);
    }
    ctx.restore();

    ctx.fillStyle = "#dce6e1";
    ctx.font = `${9.5 * zoom}px sans-serif`;
    ctx.textAlign = "left";
    ctx.fillText("A1", bx + bw + 3 * zoom, by + 6 * zoom);
    ctx.fillText("A2", bx + bw + 3 * zoom, by + bh);
  } else {
    const closed = isContactClosed(c, energizedTags, activeTimers);
    const pTopY = sy + sh * 0.18;
    const pBotY = sy + sh * 0.82;

    ctx.beginPath();
    ctx.moveTo(cx, topY);
    ctx.lineTo(cx, pTopY);
    ctx.moveTo(cx, pBotY);
    ctx.lineTo(cx, botY);
    ctx.stroke();

    if (c.type === "MCB_1P") {
        drawMcbSymbol(cx, pTopY, pBotY, closed, zoom, 1);
      } else if (closed) {
        drawBentuk2Closed(cx, pTopY, pBotY, zoom);
      } else {
        drawBentuk1Open(cx, pTopY, pBotY, zoom);
      }

    if (isPushButton(c.type)) {
      const actY = sy + sh * 0.52;
      ctx.beginPath();
      ctx.moveTo(cx - 14 * zoom, actY);
      ctx.lineTo(cx - (closed ? 6 : 8) * zoom, actY);
      ctx.moveTo(cx - 14 * zoom, actY - 4 * zoom);
      ctx.lineTo(cx - 14 * zoom, actY + 4 * zoom);
      ctx.stroke();
    }

    const defs = getDefaultPins(c.type);
    const pTop = c.pinTop || defs.top;
    const pBot = c.pinBot || defs.bot;
    ctx.fillStyle = "#dce6e1";
    ctx.font = `${9.5 * zoom}px sans-serif`;
    ctx.textAlign = "left";
    if (pTop) ctx.fillText(pTop, cx + 12 * zoom, pTopY + 3 * zoom);
    if (pBot) ctx.fillText(pBot, cx + 12 * zoom, pBotY + 3 * zoom);
  }

  if (!isPushButton(c.type)) {
    const labelText = c.type === "LAMP" ? "" : (isAuxContact(c.type) && !/^relay/i.test(c.label) ? formatOriginCode(c.label) : c.label);
    if (labelText) {
      ctx.fillStyle = "#dce6e1";
      ctx.font = `${11 * zoom}px sans-serif`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      const _ka = (c.type === "NO" || c.type === "NC" || c.type === "COIL") && /^(-?KA\d+|relay\b)/i.test(c.label); /* NAMA-RELAY */
      if (_ka) {
        ctx.fillText(c.label.replace(/^-?KA1\b.*$/, "Relay").replace(/^-?KA(\d+).*$/, "Relay $1"), sx + sw + 22 * zoom, sy + sh * 0.5 - 7 * zoom);
        ctx.fillText(c.type === "COIL" ? "Koil 12V" : c.type + " " + c.pinTop + "-" + c.pinBot, sx + sw + 22 * zoom, sy + sh * 0.5 + 7 * zoom);
      } else ctx.fillText(labelText, sx + sw + 22 * zoom, sy + sh * 0.5);
    }
  }

  if (selectedId === c.id) {
    ctx.strokeStyle = "#4be07a";
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(sx - 4, sy - 4, sw + 8, sh + 8);
    ctx.setLineDash([]);
  }

  
  // Titik bulat tanda ujung atas & bawah simbol
  const _dotX = sx + sw * 0.5;
  const _dotTopY = sy + Math.max(3, 4 * zoom);
  const _dotBotY = sy + sh - Math.max(3, 4 * zoom);
  const _dotR = Math.max(4.2, 5.2 * zoom);
  ctx.save();
  ctx.lineWidth = Math.max(1.6, 2 * zoom);
  let _portPts = [[_dotX, _dotTopY], [_dotX, _dotBotY]];
  if (typeof is3PComp === "function" && is3PComp(c)) {
    const _lanes = [-26, 0, 26];
    if (c.type === "SOURCE_3P") {
      _portPts = _lanes.map((lx) => [_dotX + lx * zoom, _dotBotY]);
    } else if (c.type === "MOTOR_3P") {
      _portPts = [
        ..._lanes.map((lx) => [_dotX + lx * zoom, _dotTopY]),
        ..._lanes.map((lx) => [_dotX + lx * zoom, _dotBotY]),
      ];
    } else {
      _portPts = [
        ..._lanes.map((lx) => [_dotX + lx * zoom, _dotTopY]),
        ..._lanes.map((lx) => [_dotX + lx * zoom, _dotBotY]),
      ];
    }
  } else if (c.type === "SOURCE_L1") {
    _portPts = [[_dotX, _dotBotY]];
  } else if (c.type === "SINK_N") {
    _portPts = [[_dotX, _dotTopY]];
  }
  _portPts.forEach(([dx, dy], i) => {
    ctx.beginPath();
    ctx.arc(dx, dy, _dotR, 0, Math.PI * 2);
    ctx.fillStyle = c.type === "SOURCE_3P" ? ["#ff3b30", "#ffd166", "#4be07a"][i] : (c.energized ? "#ff3b30" : "#ffffff"); /* WARNA-ARUS */
    ctx.fill();
    ctx.strokeStyle = "#0b110e";
    ctx.stroke();
  });
  ctx.restore();

  ctx.restore();
}

window.addEventListener("error", (ev) => {
  if (typeof setStatus === "function" && ev && ev.message) {
    setStatus("JS Err: " + ev.message + (ev.lineno ? " (L" + ev.lineno + ")" : ""));
  }
});

function draw() {
  if (!canvas || !ctx) return;
  try {
  const now = performance.now();
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  stepTimers(dt);

  const { liveConnections, neutralConnections, energizedTags, activeTimers } = evaluateCircuit();
  drawGrid();

  // Gambar jalur koneksi (kedua ujung menempel ke komponen, jalur tengah bisa digeser)
  getEffectiveConnections().forEach((conn, idx) => {
    const a = state.components.find((x) => x.id === conn.from);
    const b = state.components.find((x) => x.id === conn.to);
    if (!a || !b) return;

    const isNeutral = neutralConnections.has(typeof conn._rawIdx === "number" ? conn._rawIdx : idx) || conn.phase === "N" || a.type === "SINK_N" || b.type === "SINK_N";
    const isLive = liveConnections.has(typeof conn._rawIdx === 'number' ? conn._rawIdx : idx);
    const p = _getWirePtsWorld(conn, a, b);
    const [ax, ay] = toScreen(p.awx, p.awy);
    const [e1x, e1y] = toScreen(p.e1x, p.midY);
    const [e2x, e2y] = toScreen(p.e2x, p.midY);
    const [bx, by] = toScreen(p.bwx, p.bwy);

    ctx.save();
    const _lnDisp = conn.fromLane !== undefined ? conn.fromLane : conn.lane;
    const pName = conn.phaseName || (typeof _lnDisp === "number" ? THREE_P_NAMES[_lnDisp] : null);
    if (isNeutral) {
      ctx.strokeStyle = !isPlaying ? "#8fa098" : (isLive ? "#7cc0ff" : "#3b82f6");
      ctx.lineWidth = Math.max(1.6, 2.2 * zoom);
    } else if (conn.phase === "3P" || pName) {
      const _f = pName === "R" ? 0 : (pName === "S" ? 1 : 2);
      ctx.strokeStyle = (isPlaying && !isLive ? ["#7a3b3b", "#7a6633", "#2f6e46"] : ["#ff3b30", "#ffd166", "#4be07a"])[_f];
      ctx.lineWidth = Math.max(1.5, 2 * zoom);
    } else {
      ctx.strokeStyle = isLive ? "#ff3b30" : "#8fa098";
      ctx.lineWidth = Math.max(1.5, 2 * zoom);
    }
    if (window.__korslet && window.__korslet.has(typeof conn._rawIdx === "number" ? conn._rawIdx : idx)) {
      ctx.strokeStyle = Math.floor(performance.now() / 300) % 2 ? (window.__acdc ? "#ff9100" : "#b84dff") : (window.__acdc ? "#a65300" : "#6a1b9a");
      ctx.lineWidth = Math.max(2.6, 3.4 * zoom);
    }
    ctx.beginPath();
    p.pts.forEach(([x, y], k) => { const [qx, qy] = toScreen(x, y); if (k) ctx.lineTo(qx, qy); else ctx.moveTo(qx, qy); });
    ctx.stroke();

    const midX = (e1x + e2x) * 0.5;
    if (typeof selectedConnRef !== 'undefined' && selectedConnRef === conn) {
      ctx.save();
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = Math.max(2.6, 3.6 * zoom);
      ctx.beginPath();
      p.pts.forEach(([x, y], k) => { const [qx, qy] = toScreen(x, y); if (k) ctx.lineTo(qx, qy); else ctx.moveTo(qx, qy); });
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(midX, e1y, 0, 0, Math.PI * 2);
    ctx.fillStyle = !isPlaying ? "#ffffff" : (dragConnObj === conn ? "#ffd166" : (isNeutral ? "#7cc0ff" : "#4be07a"));
    ctx.fill();
    ctx.restore();
  });

  state.components.forEach((c) => {
    try {
      drawComponent(c, energizedTags, activeTimers);
    } catch (err) {
      if (typeof setStatus === "function") {
        setStatus("Draw err [" + (c && c.type) + "]: " + (err && err.message ? err.message : err));
      }
    }
  });
  if (wireMode && wireStartId && typeof state !== 'undefined' && state && Array.isArray(state.components)) {
    const sComp = state.components.find((x) => x.id === wireStartId);
    if (sComp) {
      const [basePwx, pwy] = getPortWorldPos(sComp, wireStartPort || 'bot');
      const pwx = basePwx + (typeof is3PComp === "function" && is3PComp(sComp) && typeof wireStartLane === "number" ? getLaneOffsetWorld(sComp, wireStartLane) : 0);
      const [psx, psy] = toScreen(pwx, pwy);
      ctx.save();
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(psx, psy, Math.max(7, 8.5 * zoom), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }
  if (isPlaying && state && Array.isArray(state.components)) {
    const c0 = state.components[0];
    const info = `PLAY comps=${state.components.length} conns=${(state.connections||[]).length} z=${Number(zoom).toFixed(2)} pan=${Math.round(panX)},${Math.round(panY)} c0=${c0 ? c0.type + "@" + Math.round(c0.x) + "," + Math.round(c0.y) : "none"}`;
    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fillRect(8, canvas.height - 28, Math.min(canvas.width - 16, 620), 20);
    ctx.fillStyle = "#4be07a";
    ctx.font = "11px monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(info, 14, canvas.height - 18);
    ctx.restore();
  }
  // DBG hidden
  requestAnimationFrame(draw);
  } catch (err) {
    if (typeof setStatus === "function") {
      setStatus("Draw loop err: " + (err && err.message ? err.message : err));
    }
  }
}

function hitTest(wx, wy) {
  for (let i = state.components.length - 1; i >= 0; i--) {
    const c = state.components[i];
    const is3p = typeof is3PComp === "function" && is3PComp(c);
    const padX = is3p ? 38 : (isPushButton(c.type) ? 20 : 12);
    const padY = isPushButton(c.type) ? 14 : 10;
    if (wx >= c.x - padX && wx <= c.x + c.w + padX && wy >= c.y - padY && wy <= c.y + c.h + padY) {
      return c;
    }
  }
  return null;
}

function selectComponent(comp) {
  if (comp && typeof selectedConnRef !== "undefined") {
    selectedConnRef = null;
    if (typeof syncWireDeleteBtn === "function") syncWireDeleteBtn();
  }
  if (!comp) {
    selectedId = null;
    if (editBar) editBar.classList.add("hidden");
    return;
  }
  selectedId = comp.id;
  if (editBar) editBar.classList.remove("hidden");
  const lInp = document.getElementById("edit-label-input");
  const tInp = document.getElementById("edit-pin-top");
  const bInp = document.getElementById("edit-pin-bot");
  const dInp = document.getElementById("edit-delay-input");if (dInp) {
  dInp.classList.toggle("hidden", !isTimerCoil(comp.type));
}
  const defs = getDefaultPins(comp.type);
  if (lInp) lInp.value = comp.label || "";
  if (tInp) tInp.value = comp.pinTop || defs.top;
  if (bInp) bInp.value = comp.pinBot || defs.bot;
  if (dInp && isTimerCoil(comp.type)) {
    dInp.value = comp.delay ?? 3;
  }
}

let activePushButtonId = null;
let activePointerId = null;

function releaseActivePushButton() {
  if (activePushButtonId) {
    const pb = state.components.find((x) => x.id === activePushButtonId);
    if (pb) pb.active = false;
    activePushButtonId = null;
  }
  activePointerId = null;
}

if (canvas) {
let selectedConnRef = null;

function syncWireDeleteBtn() {
  const wBtn = document.getElementById("btn-delete-wire");
  const cBtn = document.getElementById("btn-delete-comp");
  const activeWire = Boolean(
    selectedConnRef && state && Array.isArray(state.connections) && state.connections.includes(selectedConnRef)
  );
  if (!activeWire) selectedConnRef = null;
  if (wBtn) wBtn.classList.toggle("hidden", !selectedConnRef);
  if (cBtn) cBtn.classList.toggle("hidden", Boolean(selectedConnRef));
}

function deleteSelectedWireNow() {
  if (!selectedConnRef || !state || !Array.isArray(state.connections)) return;
  const i = state.connections.indexOf(selectedConnRef);
  if (i === -1) return;
  pushHistory();
  state.connections.splice(i, 1);
  selectedConnRef = null;
  syncWireDeleteBtn();
  if (editBar) editBar.classList.add("hidden");
  setStatus("Kabel dihapus");
}

const wireDelBtnEl = document.getElementById("btn-delete-wire");
if (wireDelBtnEl) {
  wireDelBtnEl.addEventListener("click", (ev) => {
    ev.preventDefault();
    deleteSelectedWireNow();
  });
}

window.addEventListener("keydown", (ev) => {
  if ((ev.key === "Delete" || ev.key === "Backspace") && selectedConnRef) {
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
      ev.preventDefault();
      deleteSelectedWireNow();
    }
  }
});
let dragConnStartWx = 0;
let dragConnStartWy = 0;
let dragConnOrigDx = 0;
let dragConnOrigDy = 0;

function _distSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

const THREE_P_TYPES = new Set(["SOURCE_3P", "MCB_3P", "CONTACTOR_3P", "MOTOR_3P", "MOTOR_3P_STD", "TOR_3P"]);
const THREE_P_LANES = [-26, 0, 26];
const THREE_P_NAMES = ["R", "S", "T"];

function is3PComp(comp) {
  return Boolean(comp && THREE_P_TYPES.has(comp.type));
}

function getLaneOffsetWorld(comp, laneIdx) {
  if (!is3PComp(comp)) return 0;
  const idx = Math.max(0, Math.min(2, Number(laneIdx || 0)));
  return THREE_P_LANES[idx];
}


function getEffectiveConnections() {
  const conns = Array.isArray(state.connections) ? state.connections : [];
  const out = [];
  conns.forEach((conn, rawIdx) => {
    const a = state.components.find((x) => x.id === conn.from);
    const b = state.components.find((x) => x.id === conn.to);
    if (a && b && typeof is3PComp === "function" && is3PComp(a) && is3PComp(b) && conn.phase !== "3P" && typeof conn.lane !== "number") {
      const names = typeof THREE_P_NAMES !== "undefined" ? THREE_P_NAMES : ["R", "S", "T"];
      [0, 1, 2].forEach((laneIdx) => {
        out.push({
          ...conn,
          phase: "3P",
          lane: laneIdx,
          phaseName: names[laneIdx],
          _parentConn: conn,
          _rawIdx: rawIdx,
        });
      });
    } else {
      out.push({ ...conn, _rawIdx: rawIdx });
    }
  });
  return out;
}

function _getWirePtsWorld(conn, a, b) {
  const aPort = conn.fromPort || "bot";
  const bPort = conn.toPort || "top";
  const [baseAx, awy] = getPortWorldPos(a, aPort);
  const [baseBx, bwy] = getPortWorldPos(b, bPort);
  const laneOffA = getLaneOffsetWorld(a, conn.fromLane !== undefined ? conn.fromLane : conn.lane);
  const laneOffB = getLaneOffsetWorld(b, conn.toLane !== undefined ? conn.toLane : conn.lane);
  const awx = baseAx + laneOffA;
  const bwx = baseBx + laneOffB;
  const dx = Number(conn.bendDx || 0);
  const dy = Number(conn.bendDy || 0);
  const midY = (awy + bwy) / 2 + dy;
  const e1x = awx + dx, e2x = bwx + dx;
  let pts;
  if (dx === 0) {
    pts = [[awx, awy], [awx, midY], [bwx, midY], [bwx, bwy]];
  } else {
    // digeser ke samping: buat siku, semua ruas tetap tegak / datar
    const ya = awy + (aPort === "top" ? -18 : 18);
    const yb = bwy + (bPort === "top" ? -18 : 18);
    pts = [[awx, awy], [awx, ya], [e1x, ya], [e1x, midY], [e2x, midY], [e2x, yb], [bwx, yb], [bwx, bwy]];
  }
  return { awx, awy, e1x, e2x, midY, bwx, bwy, pts };
}

function _hitWireWorld(wx, wy, tol) {
  if (!state || !Array.isArray(state.connections)) return null;
  for (let i = state.connections.length - 1; i >= 0; i--) {
    const conn = state.connections[i];
    const a = state.components.find((x) => x.id === conn.from);
    const b = state.components.find((x) => x.id === conn.to);
    if (!a || !b) continue;
    const p = _getWirePtsWorld(conn, a, b);
    for (let k = 1; k < p.pts.length; k++) {
      if (_distSeg(wx, wy, p.pts[k - 1][0], p.pts[k - 1][1], p.pts[k][0], p.pts[k][1]) <= tol) return conn;
    }
  }
  return null;
}

canvas.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const [wx, wy] = toWorld(e.clientX - rect.left, e.clientY - rect.top);
    const hit = hitTest(wx, wy);

    if (wireMode) {
      if (!hit) return;
      const pickedPort = detectPortFromClick(hit, wy);
      const pickedLane = is3PComp(hit) ? detectLaneFromClick(hit, wx) : undefined;
      const pickedPinLabel = getPortLabel(hit, pickedPort);
      const pickedLaneLabel = (typeof pickedLane === "number") ? ` (${THREE_P_NAMES[pickedLane] || pickedLane + 1})` : "";
      if (!wireStartId) {
        wireStartId = hit.id;
        wireStartPort = pickedPort;
        wireStartLane = pickedLane;
        selectComponent(hit);
        setStatus(`Asal kabel: ${hit.label} kutub ${pickedPinLabel}${pickedLaneLabel} (${pickedPort === "top" ? "Atas" : "Bawah"}) — ketuk kutub tujuan`);
      } else {
        const startComp = state.components.find((x) => x.id === wireStartId);
        const startPort = wireStartPort || "bot";
        const startLane = wireStartLane;
        const sameExactTerminal = startComp && startComp.id === hit.id && startPort === pickedPort && startLane === pickedLane;
        if (startComp && !sameExactTerminal) {
          pushHistory();
          const fLane = is3PComp(startComp) ? startLane : undefined;
          const tLane = is3PComp(hit) ? pickedLane : undefined;
          const laneForColor = fLane !== undefined ? fLane : tLane;
          const ph = (startComp.type === "SINK_N" || hit.type === "SINK_N")
            ? "N"
            : (typeof laneForColor === "number" ? "3P" : "L1");
          state.connections.push({
            from: startComp.id,
            fromPort: startPort,
            fromLane: fLane,
            to: hit.id,
            toPort: pickedPort,
            toLane: tLane,
            lane: laneForColor,
            phase: ph,
            phaseName: typeof laneForColor === "number" ? THREE_P_NAMES[laneForColor] : undefined,
          });
          const fromPin = getPortLabel(startComp, startPort);
          const fromLaneTxt = typeof fLane === "number" ? ` [${THREE_P_NAMES[fLane]}]` : "";
          const toLaneTxt = typeof tLane === "number" ? ` [${THREE_P_NAMES[tLane]}]` : "";
          setStatus(`Terhubung manual: ${startComp.label}[${fromPin}${fromLaneTxt}] → ${hit.label}[${pickedPinLabel}${toLaneTxt}]`);
        } else if (sameExactTerminal) {
          setStatus("Kutub asal dan tujuan sama — pilih kutub lain");
        }
        wireStartId = null;
        wireStartPort = null;
    wireStartLane = null;
        wireStartLane = null;
      }
      return;
    }

    if (hit) {
      selectComponent(hit);
      const isSwitchComp = hit.type === "MCB_1P" || hit.type === "MCB_3P" || hit.type === "SELECTOR";
      if (isSwitchComp) {
        pushHistory();
        hit.active = !Boolean(hit.active);
        setStatus(`${hit.label}: ${hit.active ? "ON (Tertutup)" : "OFF (Terbuka)"}`);
      } else if (hit.type === "TOR_1P" || hit.type === "TOR_3P") {
        pushHistory();
        hit.tripped = !Boolean(hit.tripped);
        setStatus(`${hit.label}: ${hit.tripped ? "TRIP! (Klik lagi untuk RESET)" : "NORMAL / RESET"}`);
      } else if (isPushButton(hit.type)) {
        hit.active = true;
        activePushButtonId = hit.id;
        activePointerId = e.pointerId;
        try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
        setStatus(`Menekan: ${hit.label} (${hit.pinTop || ""}-${hit.pinBot || ""})`);
      } else {
        setStatus(`Terpilih: ${hit.label}`);
      }

      const isInteractivePlayControl = isPushButton(hit.type) || isSwitchComp || hit.type === "TOR_1P" || hit.type === "TOR_3P";
      if (!(isPlaying && isInteractivePlayControl)) {
        pushHistory();
        dragId = hit.id;
        dragOffsetX = wx - hit.x;
        dragOffsetY = wy - hit.y;
        activePointerId = e.pointerId;
        try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      }
    } else {
      selectComponent(null);
      const hitW = _hitWireWorld(wx, wy, 18 / Math.max(0.35, zoom));
      if (hitW) {
        selectedConnRef = hitW;
        if (editBar) editBar.classList.remove("hidden");
        syncWireDeleteBtn();
        dragConnObj = hitW;
        dragConnStartWx = wx;
        dragConnStartWy = wy;
        dragConnOrigDx = Number(hitW.bendDx || 0);
        dragConnOrigDy = Number(hitW.bendDy || 0);
        activePointerId = e.pointerId;
        try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
        pushHistory();
        setStatus("Menggeser jalur kabel (kedua ujung tetap menempel)");
      } else {
        panActive = true;
        panStartX = e.clientX - panX;
        panStartY = e.clientY - panY;
      }
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    if (dragId) {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const [wx, wy] = toWorld(e.clientX - rect.left, e.clientY - rect.top);
      const comp = state.components.find((x) => x.id === dragId);
      if (comp) {
        comp.x = Math.round((wx - dragOffsetX) / 12) * 12;
        comp.y = Math.round((wy - dragOffsetY) / 12) * 12;
      }
    } else if (dragConnObj) {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const [wx, wy] = toWorld(e.clientX - rect.left, e.clientY - rect.top);
      dragConnObj.bendDx = Math.round((dragConnOrigDx + (wx - dragConnStartWx)) / 6) * 6;
      dragConnObj.bendDy = Math.round((dragConnOrigDy + (wy - dragConnStartWy)) / 6) * 6;
    } else if (panActive) {
      e.preventDefault();
      panX = e.clientX - panStartX;
      panY = e.clientY - panStartY;
    }
  });

  const onPointerFinish = (e) => {
    if (activePointerId === null || e.pointerId === activePointerId) {
      const wasPb = activePushButtonId;
      releaseActivePushButton();
      if (wasPb && isPlaying) {
        const k1Energized = state.components.some(
          (c) => c.type === "COIL" && c.energized && extractTag(c.label) === "K1"
        );
        if (k1Energized) {
          setStatus("K1 TERKUNCI (13-14 aktif)");
        }
      }
    }
    dragId = null;
    dragConnObj = null;
    panActive = false;
  };

  canvas.addEventListener("pointerup", onPointerFinish);
  canvas.addEventListener("pointercancel", onPointerFinish);
  canvas.addEventListener("lostpointercapture", onPointerFinish);
  window.addEventListener("pointerup", onPointerFinish);
}

const byId = (id) => document.getElementById(id);
const btnPlay = byId("btn-play");
const btnWire = byId("btn-wire");
const btnUndo = byId("btn-undo");
const btnRedo = byId("btn-redo");
const btnZoomIn = byId("btn-zoom-in");
const btnZoomOut = byId("btn-zoom-out");
const btnLibrary = byId("btn-library");
const btnMenu = byId("btn-menu");
const libPanel = byId("library-panel");
const menuPanel = byId("menu-panel");
const closeLib = byId("close-library");
const closeMenu = byId("close-menu");

if (btnPlay) {
  btnPlay.addEventListener("click", () => {
    isPlaying = !isPlaying;
    btnPlay.textContent = isPlaying ? "■ STOP" : "▶ PLAY";
    btnPlay.classList.toggle("active", isPlaying);
    setStatus(isPlaying ? "Simulasi berjalan — tekan tombol/kontak untuk menguji" : "Simulasi dihentikan");
  });
}
if (btnWire) {
  btnWire.addEventListener("click", () => {
    wireMode = !wireMode;
    wireStartId = null;
    wireStartPort = null;
    wireStartLane = null;
    btnWire.classList.toggle("active", wireMode);
    setStatus(wireMode ? "Mode KABEL aktif" : "Mode KABEL nonaktif");
  });
}
if (btnUndo) {
  btnUndo.addEventListener("click", () => {
    if (!historyStack.length) return;
    redoStack.push(JSON.stringify(state));
    state = JSON.parse(historyStack.pop());
    selectComponent(null);
    setStatus("Undo");
  });
}
if (btnRedo) {
  btnRedo.addEventListener("click", () => {
    if (!redoStack.length) return;
    historyStack.push(JSON.stringify(state));
    state = JSON.parse(redoStack.pop());
    selectComponent(null);
    setStatus("Redo");
  });
}
if (btnZoomIn) btnZoomIn.addEventListener("click", () => { zoom = Math.min(2.2, +(zoom + 0.15).toFixed(2)); });
if (btnZoomOut) btnZoomOut.addEventListener("click", () => { zoom = Math.max(0.5, +(zoom - 0.15).toFixed(2)); });

if (btnLibrary && libPanel) {
  btnLibrary.addEventListener("click", () => {
    libPanel.classList.toggle("hidden");
    if (menuPanel) menuPanel.classList.add("hidden");
  });
}
if (closeLib && libPanel) closeLib.addEventListener("click", () => libPanel.classList.add("hidden"));
if (btnMenu && menuPanel) {
  btnMenu.addEventListener("click", () => {
    menuPanel.classList.toggle("hidden");
    if (libPanel) libPanel.classList.add("hidden");
  });
}
if (closeMenu && menuPanel) closeMenu.addEventListener("click", () => menuPanel.classList.add("hidden"));

const btnSaveEdit = byId("btn-save-edit");
const btnDelComp = byId("btn-delete-comp");
if (btnSaveEdit) {
  btnSaveEdit.addEventListener("click", () => {
    const comp = state.components.find((x) => x.id === selectedId);
    if (!comp) return;
    pushHistory();
    const lInp = byId("edit-label-input");
    const tInp = byId("edit-pin-top");
    const bInp = byId("edit-pin-bot");
    const dInp = byId("edit-delay-input");
    if (lInp) comp.label = lInp.value;
    if (tInp) comp.pinTop = tInp.value;
    if (bInp) comp.pinBot = bInp.value;
    if (dInp && dInp.value !== "") comp.delay = Math.max(0.5, Number(dInp.value) || 3);
    if (editBar) editBar.classList.add("hidden");
    setStatus(`Tersimpan: ${comp.label}`);
  });
}
if (btnDelComp) {
  btnDelComp.addEventListener("click", () => {
    if (!selectedId) return;
    pushHistory();
    state.components = state.components.filter((x) => x.id !== selectedId);
    state.connections = state.connections.filter((x) => x.from !== selectedId && x.to !== selectedId);
    selectComponent(null);
    setStatus("Komponen dihapus");
  });
}

const btnSaveSlot = byId("menu-save-slot");
const btnSaveJson = byId("menu-save-json");
const btnLoadJson = byId("menu-load-json");
const btnLoadLocal = byId("menu-load-local");
const btnResetDef = byId("menu-reset-default");
const btnClearWires = byId("menu-clear-wires");
const btnClearAllMenu = byId("menu-clear-all");
const fileJsonInput = byId("file-json-input");

const LOCAL_SAVE_KEY = "simurelay_saved_json";
const SCHEMA_INDEX_KEY = "simurelay_schema_index_v1";
const SCHEMA_ITEM_PREFIX = "simurelay_schema_v1_";
const ACTIVE_SCHEMA_ID_KEY = "simurelay_active_schema_id_v1";

function readSchemaIndex() {
  try {
    const raw = localStorage.getItem(SCHEMA_INDEX_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function writeSchemaIndex(list) {
  try {
    localStorage.setItem(SCHEMA_INDEX_KEY, JSON.stringify(list));
  } catch (e) {}
}

function makeSchemaId() {
  return "skm_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
}

function buildPortableSchemaPayload(name, id = null) {
  const cleanName = String(name || "Skema Tanpa Nama").trim() || "Skema Tanpa Nama";
  const nowIso = new Date().toISOString();
  const serialState = JSON.parse(JSON.stringify(state || { components: [], connections: [] }));
  return {
    schemaFormat: "simurelay-apk-v1",
    id: id || makeSchemaId(),
    name: cleanName,
    updatedAt: nowIso,
    components: Array.isArray(serialState.components) ? serialState.components : [],
    connections: Array.isArray(serialState.connections) ? serialState.connections : []
  };
}

function upsertSchemaToLocalList(name, existingId = null) {
  const payload = buildPortableSchemaPayload(name, existingId);
  try {
    localStorage.setItem(SCHEMA_ITEM_PREFIX + payload.id, JSON.stringify(payload));
    localStorage.setItem(LOCAL_SAVE_KEY, JSON.stringify(payload));
    localStorage.setItem(ACTIVE_SCHEMA_ID_KEY, payload.id);
  } catch (e) {
    return null;
  }

  const index = readSchemaIndex();
  const meta = { id: payload.id, name: payload.name, updatedAt: payload.updatedAt };
  const idx = index.findIndex((x) => x.id === payload.id);
  if (idx >= 0) index[idx] = meta;
  else index.unshift(meta);
  writeSchemaIndex(index);
  renderSavedSchemaList();
  return payload;
}

function loadSchemaFromLocalById(id) {
  try {
    const raw = localStorage.getItem(SCHEMA_ITEM_PREFIX + id);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    try { localStorage.setItem(ACTIVE_SCHEMA_ID_KEY, id); } catch (e) {}
    return parsed;
  } catch (e) {
    return null;
  }
}

function renameSchemaInLocal(id, newName) {
  const clean = String(newName || "").trim();
  if (!clean) return false;
  try {
    const raw = localStorage.getItem(SCHEMA_ITEM_PREFIX + id);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    parsed.name = clean;
    parsed.updatedAt = new Date().toISOString();
    localStorage.setItem(SCHEMA_ITEM_PREFIX + id, JSON.stringify(parsed));

    const nextIdx = readSchemaIndex().map((item) =>
      item.id === id ? { ...item, name: clean, updatedAt: parsed.updatedAt } : item
    );
    writeSchemaIndex(nextIdx);
    renderSavedSchemaList();
    return true;
  } catch (e) {
    return false;
  }
}

function deleteSchemaFromLocal(id) {
  try {
    localStorage.removeItem(SCHEMA_ITEM_PREFIX + id);
  } catch (e) {}
  const nextIdx = readSchemaIndex().filter((item) => item.id !== id);
  writeSchemaIndex(nextIdx);
  try {
    if (localStorage.getItem(ACTIVE_SCHEMA_ID_KEY) === id) {
      localStorage.removeItem(ACTIVE_SCHEMA_ID_KEY);
    }
  } catch (e) {}
  renderSavedSchemaList();
}

function renderSavedSchemaList() {
  const container = byId("saved-schema-list");
  if (!container) return;
  const list = readSchemaIndex().sort(
    (a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0)
  );
  let activeId = "";
  try { activeId = localStorage.getItem(ACTIVE_SCHEMA_ID_KEY) || ""; } catch (e) {}

  container.innerHTML = "";
  if (!list.length) {
    const empty = document.createElement("div");
    empty.className = "schema-empty";
    empty.textContent = "Belum ada skema tersimpan di daftar.";
    container.appendChild(empty);
    return;
  }

  list.forEach((item) => {
    const card = document.createElement("div");
    card.className = "schema-item" + (item.id === activeId ? " is-active" : "");

    const titleEl = document.createElement("div");
    titleEl.className = "schema-item-name";
    titleEl.textContent = item.name || "Skema";

    const metaEl = document.createElement("div");
    metaEl.className = "schema-item-meta";
    const dt = item.updatedAt ? new Date(item.updatedAt) : null;
    metaEl.textContent = dt && !isNaN(dt.getTime())
      ? dt.toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" })
      : "Tersimpan lokal";

    const actions = document.createElement("div");
    actions.className = "schema-item-actions";

    const btnOpen = document.createElement("button");
    btnOpen.type = "button";
    btnOpen.textContent = "Buka";
    btnOpen.addEventListener("click", () => {
      const loaded = loadSchemaFromLocalById(item.id);
      if (loaded && applyLoadedSchema(loaded, `Dibuka: ${item.name}`)) {
        renderSavedSchemaList();
        if (menuPanel) menuPanel.classList.add("hidden");
      } else {
        setStatus("Gagal membuka skema tersimpan");
      }
    });

    const btnRename = document.createElement("button");
    btnRename.type = "button";
    btnRename.textContent = "Ganti";
    btnRename.addEventListener("click", () => {
      const nextName = window.prompt("Nama baru skema:", item.name || "");
      if (nextName !== null && renameSchemaInLocal(item.id, nextName)) {
        setStatus(`Nama skema diubah menjadi "${nextName.trim()}"`);
      }
    });

    const btnDel = document.createElement("button");
    btnDel.type = "button";
    btnDel.textContent = "Hapus";
    btnDel.addEventListener("click", () => {
      const ok = window.confirm(`Hapus skema "${item.name}" dari daftar lokal?`);
      if (ok) {
        deleteSchemaFromLocal(item.id);
        setStatus(`Skema "${item.name}" dihapus`);
      }
    });

    actions.appendChild(btnOpen);
    actions.appendChild(btnRename);
    actions.appendChild(btnDel);

    card.appendChild(titleEl);
    card.appendChild(metaEl);
    card.appendChild(actions);
    container.appendChild(card);
  });
}

function applyLoadedSchema(parsed, labelText) {
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.components) || !Array.isArray(parsed.connections)) {
    setStatus("Format JSON skema tidak valid");
    return false;
  }
  pushHistory();
  Object.keys(state).forEach((k) => {
    if (!(k in parsed)) delete state[k];
  });
  Object.assign(state, parsed);
  try { localStorage.setItem(LOCAL_SAVE_KEY, JSON.stringify(state)); } catch (e) {}
  selectComponent(null);
  if (typeof render === "function") {
    try { render(); } catch (e) {}
  }
  setStatus(labelText || "Skema berhasil dimuat");
  return true;
}

function sanitizeSchemaFileName(rawName) {
  const cleaned = String(rawName || "")
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "-");
  const base = cleaned || "simurelay-skema";
  return base.toLowerCase().endsWith(".json") ? base : `${base}.json`;
}

async function tryWriteToAndroidDownload(fileName, rawJson) {
  const errors = [];
  try {
    const cap = window.Capacitor;
    const fsPlugin = cap && cap.Plugins && cap.Plugins.Filesystem;
    if (!fsPlugin || typeof fsPlugin.writeFile !== "function") {
      return { ok: false, reason: "Plugin Filesystem tidak tersedia" };
    }

    if (typeof fsPlugin.checkPermissions === "function" && typeof fsPlugin.requestPermissions === "function") {
      try {
        const perm = await fsPlugin.checkPermissions();
        if (perm && perm.publicStorage !== "granted") {
          await fsPlugin.requestPermissions();
        }
      } catch (e) {
        errors.push(`perm:${(e && (e.code || e.message)) || "err"}`);
      }
    }

    const bytes = new TextEncoder().encode(rawJson);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    const base64Data = btoa(bin);

    const targets = [
      { dirPath: "SimuRelay", path: `SimuRelay/${fileName}`, directory: "DOCUMENTS", label: `Documents/SimuRelay/${fileName}` },
      { dirPath: "", path: fileName, directory: "DOCUMENTS", label: `Documents/${fileName}` },
      { dirPath: "Download", path: `Download/${fileName}`, directory: "EXTERNAL_STORAGE", label: `Download/${fileName}` },
      { dirPath: "SimuRelay", path: `SimuRelay/${fileName}`, directory: "DATA", label: `AppData/SimuRelay/${fileName}` },
      { dirPath: "SimuRelay", path: `SimuRelay/${fileName}`, directory: "CACHE", label: `Cache/SimuRelay/${fileName}` }
    ];

    for (const t of targets) {
      try {
        if (t.dirPath && typeof fsPlugin.mkdir === "function") {
          try {
            await fsPlugin.mkdir({
              path: t.dirPath,
              directory: t.directory,
              recursive: true
            });
          } catch (e) {}
        }
        await fsPlugin.writeFile({
          path: t.path,
          data: base64Data,
          directory: t.directory,
          recursive: true
        });
        return { ok: true, path: t.label };
      } catch (e) {
        const code = (e && (e.code || e.message || e.errorMessage || JSON.stringify(e))) || "gagal";
        errors.push(`${t.directory}=${String(code).slice(0, 32)}`);
      }
    }
  } catch (e) {
    errors.push(`outer=${String((e && (e.code || e.message)) || e).slice(0, 40)}`);
  }
  return { ok: false, reason: errors.join(" | ") || "gagal tulis" };
}

async function saveSchemaToStorageAndFile() {
  const defaultBase = "simurelay-skema";
  const inputName = window.prompt("Beri nama file skema (.json otomatis ditambahkan):", defaultBase);
  if (inputName === null) {
    setStatus("Penyimpanan dibatalkan");
    return;
  }

  const schemaTitle = String(inputName).trim() || "simurelay-skema";
  const fileName = sanitizeSchemaFileName(schemaTitle);
  const portablePayload = buildPortableSchemaPayload(schemaTitle);
  upsertSchemaToLocalList(schemaTitle, portablePayload.id);
  const rawJson = JSON.stringify(portablePayload, null, 2);
  let savedLocal = false;
  let downloaded = false;

  try {
    localStorage.setItem(LOCAL_SAVE_KEY, rawJson);
    savedLocal = true;
  } catch (e) {}

  const fsRes = await tryWriteToAndroidDownload(fileName, rawJson);
  const fsSavedPath = fsRes && fsRes.ok ? fsRes.path : "";

  try {
    const blob = new Blob([rawJson], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    downloaded = true;
  } catch (e) {}

  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    navigator.clipboard.writeText(rawJson).catch(() => {});
  }

  const fsReasonSuffix = !fsSavedPath && fsRes && fsRes.reason ? ` [FS: ${fsRes.reason.slice(0, 60)}]` : "";
  if (fsSavedPath) {
    setStatus(`Tersimpan: ${fsSavedPath} & lokal`);
  } else if (savedLocal && downloaded) {
    setStatus(`Tersimpan ke lokal & unduh ${fileName}${fsReasonSuffix}`);
  } else if (savedLocal) {
    setStatus(`Tersimpan ke lokal (${fileName} disalin ke clipboard)${fsReasonSuffix}`);
  } else {
    window.prompt("Salin teks JSON skema berikut:", rawJson);
    setStatus("JSON skema ditampilkan untuk disalin");
  }
}

if (btnSaveSlot) {
  btnSaveSlot.addEventListener("click", () => {
    let activeName = "Skema Baru";
    try {
      const activeId = localStorage.getItem(ACTIVE_SCHEMA_ID_KEY) || "";
      const found = readSchemaIndex().find((x) => x.id === activeId);
      if (found && found.name) activeName = found.name;
    } catch (e) {}
    const chosenName = window.prompt("Simpan skema ke daftar dengan nama:", activeName);
    if (chosenName === null) {
      setStatus("Simpan ke daftar dibatalkan");
      return;
    }
    const saved = upsertSchemaToLocalList(chosenName);
    if (saved) {
      setStatus(`Tersimpan ke daftar: ${saved.name}`);
      if (menuPanel) menuPanel.classList.add("hidden");
    } else {
      setStatus("Gagal menyimpan ke daftar lokal");
    }
  });
}

const btnMenuToggle = byId("btn-menu");
if (btnMenuToggle) {
  btnMenuToggle.addEventListener("click", () => {
    renderSavedSchemaList();
  });
}
renderSavedSchemaList();

if (btnSaveJson) {
  btnSaveJson.addEventListener("click", () => {
    saveSchemaToStorageAndFile();
    if (menuPanel) menuPanel.classList.add("hidden");
  });
}

if (btnLoadLocal) {
  btnLoadLocal.addEventListener("click", () => {
    try {
      const savedRaw = localStorage.getItem(LOCAL_SAVE_KEY);
      if (!savedRaw) {
        setStatus("Belum ada skema tersimpan di lokal");
        return;
      }
      const parsed = JSON.parse(savedRaw);
      applyLoadedSchema(parsed, "Skema lokal berhasil dibuka");
    } catch (e) {
      setStatus("Gagal membuka skema tersimpan lokal");
    }
    if (menuPanel) menuPanel.classList.add("hidden");
  });
}

if (btnLoadJson) {
  btnLoadJson.addEventListener("click", () => {
    if (fileJsonInput) {
      fileJsonInput.click();
    } else {
      const manualText = window.prompt("Tempelkan isi JSON skema di sini:");
      if (manualText) {
        try {
          applyLoadedSchema(JSON.parse(manualText), "Skema dari teks JSON dimuat");
        } catch (e) {
          setStatus("Teks JSON tidak valid");
        }
      }
    }
  });
}

if (fileJsonInput) {
  fileJsonInput.addEventListener("change", (ev) => {
    const f = ev.target.files && ev.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const parsed = JSON.parse(String(r.result || "{}"));
        if (applyLoadedSchema(parsed, `Dimuat: ${f.name}`)) {
          const baseTitle = (parsed && typeof parsed.name === "string" && parsed.name.trim())
            ? parsed.name.trim()
            : String(f.name || "Skema Impor").replace(/\.json$/i, "");
          upsertSchemaToLocalList(baseTitle);
        }
      } catch (e) {
        setStatus("File JSON tidak valid");
      }
      if (menuPanel) menuPanel.classList.add("hidden");
      fileJsonInput.value = "";
    };
    r.readAsText(f);
  });
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    try { localStorage.setItem(LOCAL_SAVE_KEY, JSON.stringify(state)); } catch (e) {}
  }
});

if (btnResetDef) {
  btnResetDef.addEventListener("click", () => {
    pushHistory();
    state = createInitialState();
    selectComponent(null);
    setStatus("Skema direset ke awal");
    if (menuPanel) menuPanel.classList.add("hidden");
  });
}
if (btnClearWires) {
  btnClearWires.addEventListener("click", () => {
    pushHistory();
    state.connections = [];
    setStatus("Semua kabel dihapus");
    if (menuPanel) menuPanel.classList.add("hidden");
  });
}
if (btnClearAllMenu) {
  btnClearAllMenu.addEventListener("click", () => {
    pushHistory();
    state.components = [];
    state.connections = [];
    selectComponent(null);
    setStatus("Kanvas dikosongkan");
    if (menuPanel) menuPanel.classList.add("hidden");
  });
}

document.querySelectorAll("#library-panel button[data-type]").forEach((btn) => {
  btn.addEventListener("click", () => {
    pushHistory();
    const type = btn.getAttribute("data-type");
    const label = btn.getAttribute("data-label") || type;
    const defs = getDefaultPins(type);
    const comp = {
      id: nextId(type),
      type,
      label,
      color: btn.getAttribute("data-color") || undefined,
      pinTop: btn.getAttribute("data-pin-top") || defs.top,
      pinBot: btn.getAttribute("data-pin-bot") || defs.bot,
      x: 220,
      y: 220,
      w: 36,
      h: type === "COIL" || isTimerCoil(type) ? 54 : 52,
      active: false,
      energized: false,
      delay: 3,
      elapsed: 0,
      timerDone: false
    };
    state.components.push(comp);
    selectComponent(comp);
    if (libPanel) libPanel.classList.add("hidden");
    setStatus(`Ditambahkan: ${label}`);
  });
});

requestAnimationFrame(draw);



// === SIMURELAY JSON SAVE / LOAD ===
function getSimurelayState() {
  if (typeof state !== 'undefined' && state) return state;
  if (window.__simurelayState) return window.__simurelayState;
  return null;
}

function sanitizeJsonFilename(rawName, fallback = 'simurelay-project') {
  const cleaned = (rawName || '')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-');
  const base = cleaned || fallback;
  return base.toLowerCase().endsWith('.json') ? base : `${base}.json`;
}

function collectSimurelayPayload() {
  const st = getSimurelayState();
  const extra = {};
  for (const k of ['zoom', 'panX', 'panY', 'wireMode', 'isPlaying']) {
    if (typeof window[k] !== 'undefined') extra[k] = window[k];
  }
  return {
    app: 'simurelay',
    version: 1,
    savedAt: new Date().toISOString(),
    state: st ? {
      components: Array.isArray(st.components) ? st.components : [],
      connections: Array.isArray(st.connections) ? st.connections : []
    } : null,
    meta: extra
  };
}

function applySimurelayPayload(parsed) {
  const st = getSimurelayState();
  const incoming = parsed?.state || parsed?.data?.state || parsed;
  if (!st || !incoming || (!Array.isArray(incoming.components) && !Array.isArray(incoming.connections))) {
    return false;
  }
  if (Array.isArray(incoming.components)) {
    st.components = JSON.parse(JSON.stringify(incoming.components));
  }
  if (Array.isArray(incoming.connections)) {
    st.connections = JSON.parse(JSON.stringify(incoming.connections));
  }
  if (typeof render === 'function') {
    try { render(); } catch (_) {}
  } else if (typeof draw === 'function') {
    try { draw(); } catch (_) {}
  }
  return true;
}

async function saveWorkAsJson(dataObj, rawFilename) {
  const filename = sanitizeJsonFilename(rawFilename);
  const jsonText = JSON.stringify(dataObj, null, 2);

  try {
    localStorage.setItem('simurelay_autosave_json', jsonText);
    localStorage.setItem('simurelay_last_filename', filename);
  } catch (_) {}

  if (window.showSaveFilePicker) {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: filename,
        types: [{ description: 'JSON File', accept: { 'application/json': ['.json'] } }]
      });
      const writable = await handle.createWritable();
      await writable.write(jsonText);
      await writable.close();
      return filename;
    } catch (err) {
      if (err && err.name === 'AbortError') return null;
    }
  }

  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return filename;
}

window.addEventListener('DOMContentLoaded', () => {
  const st = getSimurelayState();
  if (st) window.__simurelayState = st;

  const btnSave = document.getElementById('btnSaveJson');
  const btnLoad = document.getElementById('btnLoadJson');
  const inputFile = document.getElementById('loadJsonInput');
  const inputName = document.getElementById('saveFilenameInput');

  if (inputName) {
    try {
      const last = localStorage.getItem('simurelay_last_filename');
      if (last) inputName.value = last.replace(/\.json$/i, '');
    } catch (_) {}
  }

  btnSave?.addEventListener('click', async () => {
    const payload = collectSimurelayPayload();
    const saved = await saveWorkAsJson(payload, inputName?.value);
    if (saved) alert(`Tersimpan sebagai ${saved} (cek folder Download).`);
  });

  btnLoad?.addEventListener('click', () => inputFile?.click());
  inputFile?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      localStorage.setItem('simurelay_loaded_json', text);
      const applied = applySimurelayPayload(parsed);
      window.dispatchEvent(new CustomEvent('simurelay:json-loaded', { detail: parsed }));
      alert(applied
        ? `File ${file.name} berhasil dimuat ke rangkaian.`
        : `File ${file.name} terbaca, tapi struktur state tidak cocok untuk auto-load.`
      );
    } catch (err) {
      alert('Gagal membaca JSON: ' + err.message);
    } finally {
      e.target.value = '';
    }
  });
});


/* FIX-SIMPAN-APK: di APK, unduhan .json ditulis lewat Capacitor Filesystem */
(function () {
  var C = window.Capacitor;
  if (!C || !C.isNativePlatform || !C.isNativePlatform()) return; // browser: tetap seperti biasa
  var blobs = new Map();
  var buat = URL.createObjectURL.bind(URL);
  URL.createObjectURL = function (obj) {
    var url = buat(obj);
    if (obj instanceof Blob) blobs.set(url, obj);
    return url;
  };
  async function simpan(blob, nama) {
    try {
      var FS = C.Plugins.Filesystem;
      var izin = await FS.requestPermissions();
      if (izin.publicStorage === "denied") throw new Error("izin penyimpanan ditolak");
      await FS.writeFile({
        path: "SimuRelay/" + nama.replace(/[\\/:*?"<>|]/g, "_"),
        data: await blob.text(),
        directory: "DOCUMENTS",
        encoding: "utf8",
        recursive: true
      });
      alert("Tersimpan di Documents/SimuRelay/" + nama);
    } catch (e) {
      alert("GAGAL menyimpan file: " + (e && e.message ? e.message : e));
    }
  }
  var klik = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    var blob = blobs.get(this.href);
    if (blob && /\.json$/i.test(this.download)) { simpan(blob, this.download); return; }
    return klik.call(this);
  };
})();


/* FIX-BAHASA: pilihan bahasa saat pertama kali dibuka */
(function () {
  var KUNCI = "simulogic_lang";
  var D = `Siap — ketuk LIBRARY untuk menambah komponen=Ready — tap LIBRARY to add components
KABEL=WIRE
MENU SKEMA=SCHEMATIC MENU
Simpan Skema ke Daftar=Save to List
Simpan Skema (JSON)=Save Schematic (JSON)
Muat File Skema (JSON)=Load Schematic File (JSON)
Muat Skema Terakhir (Lokal)=Load Last Schematic (Local)
Muat Contoh Rangkaian Awal=Load Example Circuit
Hapus Semua Kabel=Delete All Wires
Bersihkan Kanvas=Clear Canvas
DAFTAR SKEMA TERSIMPAN=SAVED SCHEMATICS
LIBRARY KOMPONEN=COMPONENT LIBRARY
⚡ Sumber & Proteksi=⚡ Sources & Protection
Sumber 1 Phase (L1)=1-Phase Source (L1)
Sumber 3 Phase (R, S, T)=3-Phase Source (R, S, T)
Netral (N)=Neutral (N)
🧲 Coil & Timer=🧲 Coils & Timers
Koil Kontaktor (A1-A2)=Contactor Coil (A1-A2)
🔘 Kontak NO/NC & Tombol=🔘 NO/NC Contacts & Buttons
Kontak Bantu Timer NO (57-58)=Timer Aux Contact NO (57-58)
Kontak Bantu Timer NC (55-56)=Timer Aux Contact NC (55-56)
Kontak Utama Kontaktor 3P (1-2, 3-4, 5-6)=3P Contactor Main Contacts (1-2, 3-4, 5-6)
Kontak Bantu Kontaktor NO (13-14)=Contactor Aux NO (13-14)
Kontak Bantu Kontaktor NO (23-24)=Contactor Aux NO (23-24)
Kontak Bantu Kontaktor NO (33-34)=Contactor Aux NO (33-34)
Kontak Bantu Kontaktor NO (43-44)=Contactor Aux NO (43-44)
Kontak Bantu Kontaktor NC (21-22)=Contactor Aux NC (21-22)
Kontak Bantu Kontaktor NC (31-32)=Contactor Aux NC (31-32)
Kontak Bantu Kontaktor NC (41-42)=Contactor Aux NC (41-42)
Motor 3 Phase / Motor Biasa=Standard 3-Phase Motor
Bel Listrik 1 Phase=1-Phase Electric Bell
💡 Lampu Indikator=💡 Indicator Lamps
Lampu Indikator (Hijau)=Indicator Lamp (Green)
Lampu Indikator (Merah)=Indicator Lamp (Red)
Lampu Indikator (Kuning)=Indicator Lamp (Yellow)
Lampu Indikator=Indicator Lamp
Hijau=Green
Merah=Red
Kuning=Yellow
Biru=Blue
Simpan=Save
Hapus=Delete
Hapus Kabel=Delete Wire
Simpan JSON=Save JSON
Buka JSON=Open JSON
Perkecil=Zoom out
Perbesar=Zoom in
Label / Tag (mis. -K1)=Label / Tag (e.g. -K1)
Atas (13)=Top (13)
Bawah (14)=Bottom (14)
Nomor terminal atas=Top terminal number
Nomor terminal bawah=Bottom terminal number
Waktu (detik)=Time (seconds)
waktu timer (detik)=timer time (seconds)
Nama file JSON (mis. rangkaian-dol)=JSON file name (e.g. dol-circuit)`;
  var AWAL = `Kabel dihapus=Wire deleted
Asal kabel: =Wire from: 
Terhubung manual: =Connected: 
Kutub asal dan tujuan sama=Same terminal selected
Menekan: =Pressing: 
Terpilih: =Selected: 
Menggeser jalur kabel (kedua ujung tetap menempel)=Moving wire path (both ends stay connected)
Tersimpan ke daftar: =Saved to list: 
Tersimpan ke lokal=Saved locally
Tersimpan di =Saved to 
Tersimpan: =Saved: 
Komponen dihapus=Component deleted
Ditambahkan: =Added: 
Semua kabel dihapus=All wires deleted
Kanvas dikosongkan=Canvas cleared
Skema direset ke awal=Schematic reset
Penyimpanan dibatalkan=Save cancelled
Beri nama file skema=Name the schematic file
Simpan skema ke daftar dengan nama:=Save to list as:
Hapus skema =Delete schematic 
Nama baru skema:=New schematic name:
File JSON tidak valid=Invalid JSON file
GAGAL menyimpan file: =FAILED to save file: `;
  function pisah(t) { return t.split("\n").map(function (b) { var i = b.indexOf("="); return [b.slice(0, i), b.slice(i + 1)]; }); }
  var peta = new Map(pisah(D)), awal = pisah(AWAL);
  function tr(s) {
    var k = String(s).trim();
    if (peta.has(k)) return String(s).replace(k, peta.get(k));
    for (var i = 0; i < awal.length; i++) if (k.indexOf(awal[i][0]) === 0) return String(s).replace(awal[i][0], awal[i][1]);
    return s;
  }
  function telusuri(n) {
    if (n.nodeType === 3) { var b = tr(n.nodeValue); if (b !== n.nodeValue) n.nodeValue = b; return; }
    if (n.nodeType !== 1 || /^(SCRIPT|STYLE|TEXTAREA)$/.test(n.tagName)) return;
    ["placeholder", "title", "aria-label"].forEach(function (a) {
      var v = n.getAttribute(a);
      if (v && tr(v) !== v) n.setAttribute(a, tr(v));
    });
    n.childNodes.forEach(telusuri);
  }
  function inggris() {
    document.documentElement.lang = "en";
    telusuri(document.body);
    new MutationObserver(function (ms) {
      ms.forEach(function (m) {
        if (m.type === "characterData") telusuri(m.target);
        else m.addedNodes.forEach(telusuri);
      });
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
    ["alert", "confirm", "prompt"].forEach(function (f) {
      var asli = window[f].bind(window);
      window[f] = function (p, d) { return f === "prompt" ? asli(tr(p), d) : asli(tr(p)); };
    });
  }
  function tanya() {
    var lama = null;
    try { lama = localStorage.getItem(KUNCI); } catch (x) {}
    var pilih = lama || "id";
    var l = document.createElement("div");
    l.style.cssText = "position:fixed;inset:0;z-index:99999;background:#0f1512;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;font:16px sans-serif;color:#fff";
    l.innerHTML = '<b>Pilih Bahasa / Choose Language</b><button data-l="en">English</button><button data-l="id">Indonesia</button><button data-ok>OK</button>';
    var tombol = l.querySelectorAll("button");
    function cat() {
      tombol.forEach(function (b) {
        var aktif = b.dataset.l === pilih || b.hasAttribute("data-ok");
        b.style.cssText = "width:220px;padding:14px;border-radius:10px;font-size:16px;color:#fff;border:2px solid " + (aktif ? "#4be07a" : "#44524b") + ";background:" + (aktif ? "#1f4d33" : "#1c2521");
      });
    }
    l.onclick = function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.l) { pilih = b.dataset.l; cat(); return; }
      if (lama === pilih) { l.remove(); return; }
      if (lama && !confirm("Aplikasi akan dimuat ulang, gambar yang belum disimpan bisa hilang. Lanjut? / The app will reload and unsaved work may be lost. Continue?")) return;
      try { localStorage.setItem(KUNCI, pilih); } catch (x) {}
      l.remove();
      if (lama) { location.reload(); return; }
      if (pilih === "en") inggris();
    };
    cat();
    document.body.appendChild(l);
  }
  function mulai() {
    var b = null;
    try { b = localStorage.getItem(KUNCI); } catch (x) {}
    var acuan = Array.from(document.querySelectorAll("button")).find(function (t) { return t.textContent.trim() === "Bersihkan Kanvas"; });
    if (acuan) {
      var tb = acuan.cloneNode(false);
      tb.removeAttribute("id");
      tb.type = "button";
      tb.textContent = "🌐 Bahasa / Language";
      tb.onclick = tanya;
      acuan.after(tb);
    }
    if (b === "en") inggris(); else if (b !== "id") tanya();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mulai); else mulai();
})();


/* FIX-KORSLETING: L1/R/S/T/N bertemu tanpa beban -> kabel ungu, simulasi trip sampai STOP */
(function () {
  var asli = evaluateCircuit, trip = null;
  function cari(h) {
    var induk = new Map();
    function akar(k) { while (induk.has(k)) k = induk.get(k); return k; }
    function gabung(a, b) { a = akar(a); b = akar(b); if (a !== b) induk.set(a, b); }
    function kunci(id, port, ln) { return typeof ln === "number" ? id + ":" + ln + ":" + port : id + ":" + port; }
    function ujung(c) {
      return [kunci(c.from, c.fromPort || "bot", c.fromLane !== undefined ? c.fromLane : c.lane),
              kunci(c.to, c.toPort || "top", c.toLane !== undefined ? c.toLane : c.lane)];
    }
    state.connections.forEach(function (c) { var u = ujung(c); gabung(u[0], u[1]); });
    state.components.forEach(function (c) {
      if (c.type === "SOURCE_L1" || c.type === "SINK_N") return gabung(kunci(c.id, "top"), kunci(c.id, "bot"));
      if (c.type === "SOURCE_3P" || isLoadComponent(c) || !isContactClosed(c, h.energizedTags, h.activeTimers)) return;
      [undefined, 0, 1, 2].forEach(function (ln) { gabung(kunci(c.id, "top", ln), kunci(c.id, "bot", ln)); });
    });
    var jaring = new Map();
    function sumber(k, nama) {
      var r = akar(k);
      if (!jaring.has(r)) jaring.set(r, new Set());
      jaring.get(r).add(nama);
    }
    state.components.forEach(function (c) {
      if (c.type === "SOURCE_L1") sumber(kunci(c.id, "bot"), "L1");
      if (c.type === "SINK_N") sumber(kunci(c.id, "top"), "N");
      if (c.type === "SOURCE_3P") ["R", "S", "T"].forEach(function (n, i) { sumber(kunci(c.id, "bot", i), n); });
      if (c.type === "AKI") { sumber(kunci(c.id, "top"), "DC+"); sumber(kunci(c.id, "bot"), "DC−"); }
    });
    function dc(n) { return n.indexOf("DC") === 0; }
    function campur(l) { return l.some(dc) && l.some(function (n) { return !dc(n); }); }
    var rusak = new Set(), kena = new Set(), nama = [], acdc = false;
    jaring.forEach(function (isi, r) {
      if (isi.size < 2) return;
      kena.add(r);
      nama.push(Array.from(isi).join(" – "));
      if (campur(Array.from(isi))) acdc = true;
    });
    state.components.forEach(function (c) {
      if (!isLoadComponent(c)) return;
      var akarnya = [], isi = [];
      ["top", "bot"].forEach(function (p) {
        [undefined, 0, 1, 2].forEach(function (ln) {
          var r = akar(kunci(c.id, p, ln));
          if (jaring.has(r)) { akarnya.push(r); isi = isi.concat(Array.from(jaring.get(r))); }
        });
      });
      var ac = new Set(isi.filter(function (n) { return !dc(n); }));
      if (!campur(isi) && !(/12V|relay/i.test(c.label) && ac.size > 1)) return;
      acdc = true;
      rusak.add(c.id);
      akarnya.forEach(function (r) { kena.add(r); });
      nama.push(c.label);
    });
    if (!kena.size) return null;
    if (acdc) state.components.forEach(function (c) {
      if (!isLoadComponent(c)) return;
      ["top", "bot"].forEach(function (p) {
        [undefined, 0, 1, 2].forEach(function (ln) { if (kena.has(akar(kunci(c.id, p, ln)))) rusak.add(c.id); });
      });
    });
    var kabel = new Set();
    state.connections.forEach(function (c, i) { if (kena.has(akar(ujung(c)[0]))) kabel.add(i); });
    return { kabel: kabel, nama: nama.join(", "), acdc: acdc, rusak: acdc ? rusak : new Set() };
  }
  var gambar = drawComponent;
  drawComponent = function (c) {
    gambar.apply(this, arguments);
    if (!window.__rusak || !window.__rusak.has(c.id)) return;
    var p = toScreen(c.x + (c.w || 36) / 2, c.y + (c.h || 52) / 2), d = 14 * zoom;
    ctx.save();
    ctx.strokeStyle = "#ff1f1f";
    ctx.lineWidth = Math.max(3, 4 * zoom);
    ctx.beginPath();
    ctx.moveTo(p[0] - d, p[1] - d); ctx.lineTo(p[0] + d, p[1] + d);
    ctx.moveTo(p[0] + d, p[1] - d); ctx.lineTo(p[0] - d, p[1] + d);
    ctx.stroke();
    ctx.restore();
  };
  evaluateCircuit = function () {
    var h = asli();
    if (!isPlaying) { trip = null; window.__korslet = window.__rusak = null; return h; }
    if (!trip) trip = cari(h);
    window.__korslet = trip && trip.kabel;
    window.__rusak = trip && trip.rusak;
    window.__acdc = trip && trip.acdc;
    if (trip) {
      state.components.forEach(function (c) {
        c.energized = false; c.hasPhase = false; c.timerInput = false; c.starDeltaMode = null;
      });
      h.liveConnections.clear();
      h.neutralConnections.clear();
      h.energizedTags = new Set();
      h.activeTimers = new Set();
      if (typeof k1Latched !== "undefined") k1Latched = false;
      var en = false;
      try { en = localStorage.getItem("simulogic_lang") === "en"; } catch (e) {}
      setStatus((trip.acdc ? (en ? "⚠ DANGER, DC connected to AC: " : "⚠ BAHAYA, DC tersambung ke AC: ") : (en ? "⚡ SHORT CIRCUIT: " : "⚡ KORSLETING: ")) + trip.nama + (en ? " (press STOP)" : " (tekan STOP)"));
    }
    return h;
  };
})();


/* FIX-12V: koil relay dan kontak bantunya ditambahkan terpisah */
document.addEventListener("click", function (e) {
  var tb = e.target.closest && e.target.closest("[data-relay]");
  if (!tb) return;
  var type = tb.getAttribute("data-relay");
  var terakhir = 0;
  state.components.forEach(function (c) {
    var m = c.type === "COIL" && /^KA(\d+)$/.exec(extractTag(c.label));
    if (m) terakhir = Math.max(terakhir, Number(m[1]));
  });
  var koil = type === "COIL";
  var n = koil ? terakhir + 1 : Math.max(terakhir, 1);
  var pin = { COIL: ["A1", "A2"], NO: ["1", "3"], NC: ["1", "4"] }[type];
  pushHistory();
  var c = { id: nextId(type), type: type, label: "Relay", pinTop: pin[0], pinBot: pin[1],
    x: 200, y: 220, w: 36, h: koil ? 54 : 52, active: false, energized: false, delay: 3, elapsed: 0, timerDone: false };
  state.components.push(c);
  selectComponent(c);
  var panel = document.getElementById("library-panel");
  if (panel) panel.classList.add("hidden");
  setStatus("Ditambahkan: " + c.label);
});

/* TAG-RELAY: "Relay 1" di koil dan kontak = relay yang sama */
(function () {
  var asli = extractTag;
  extractTag = function (label) {
    var m = /^\s*relay\s*(\d*)/i.exec(label || "");
    return m ? "RELAY" + m[1] : asli.apply(this, arguments);
  };
})();
