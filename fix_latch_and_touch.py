from pathlib import Path

js_path = Path.home() / "simurelay-app" / "simulator.js"
src = js_path.read_text(encoding="utf-8")

# 1. Perlebar area sentuh hitTest agar tombol di layar HP mudah ditekan
old_hittest = """function hitTest(wx, wy) {
  for (let i = state.components.length - 1; i >= 0; i--) {
    const c = state.components[i];
    if (wx >= c.x - 8 && wx <= c.x + c.w + 8 && wy >= c.y - 8 && wy <= c.y + c.h + 8) return c;
  }
  return null;
}"""

new_hittest = """function hitTest(wx, wy) {
  for (let i = state.components.length - 1; i >= 0; i--) {
    const c = state.components[i];
    const padX = isPushButton(c.type) ? 20 : 12;
    const padY = isPushButton(c.type) ? 14 : 10;
    if (wx >= c.x - padX && wx <= c.x + c.w + padX && wy >= c.y - padY && wy <= c.y + c.h + padY) {
      return c;
    }
  }
  return null;
}"""

if old_hittest in src:
    src = src.replace(old_hittest, new_hittest, 1)

# 2. Pastikan evaluasi rangkaian dan pengunci (latch) 13-14 berjalan bersih & stabil
start_eval = src.find("function isLoadComponent(")
if start_eval == -1:
    start_eval = src.find("function evaluateCircuit()")
end_eval = src.find("let lastTime = performance.now();")

if start_eval == -1 or end_eval == -1:
    raise SystemExit("Marker evaluasi tidak ditemukan")

new_eval = """function isLoadComponent(comp) {
  return comp.type === "COIL" || isTimerCoil(comp.type) || comp.type === "LAMP";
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

  while (queue.length > 0) {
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
    return { liveConnections, neutralConnections, energizedTags: new Set(), activeTimers: new Set() };
  }

  let energizedTags = new Set();
  let activeTimers = new Set();

  for (let pass = 0; pass < 10; pass++) {
    const neutralSet = getNeutralReachableSet(energizedTags, activeTimers);
    const phaseSet = new Set();
    const queue = [];
    liveConnections.clear();
    neutralConnections.clear();

    state.components.forEach((c) => {
      c.hasNeutral = neutralSet.has(c.id);
      c.hasPhase = false;
      c.energized = false;
      if (c.type === "SOURCE_L1" || c.type === "SOURCE_3P") {
        phaseSet.add(c.id);
        c.hasPhase = true;
        c.energized = true;
        queue.push(c.id);
      }
    });

    state.connections.forEach((conn, idx) => {
      if (neutralSet.has(conn.from) && neutralSet.has(conn.to)) {
        neutralConnections.add(idx);
      }
    });

    while (queue.length > 0) {
      const currId = queue.shift();
      const curr = state.components.find((x) => x.id === currId);
      if (!curr) continue;

      const conducting = isConducting(curr, energizedTags, activeTimers);
      if (isLoadComponent(curr) || curr.type === "SINK_N" || !conducting) continue;

      state.connections.forEach((conn, idx) => {
        if (conn.from === curr.id || conn.to === curr.id) {
          const nxtId = conn.from === curr.id ? conn.to : conn.from;
          const nxt = state.components.find((x) => x.id === nxtId);
          if (!nxt || nxt.type === "SOURCE_L1" || nxt.type === "SOURCE_3P") return;

          liveConnections.add(idx);
          if (!phaseSet.has(nxt.id)) {
            phaseSet.add(nxt.id);
            nxt.hasPhase = true;
            queue.push(nxt.id);
          }
        }
      });
    }

    const nextEnergizedTags = new Set();
    const nextActiveTimers = new Set();

    state.components.forEach((c) => {
      if (isLoadComponent(c)) {
        const isPowered = Boolean(c.hasPhase && c.hasNeutral);
        c.energized = isPowered;
        if (isTimerCoil(c.type)) c.timerInput = isPowered;
        if (c.type === "COIL" && isPowered) {
          const tag = extractTag(c.label);
          if (tag) nextEnergizedTags.add(tag);
        }
        if (isTimerCoil(c.type) && c.timerDone) {
          const tag = extractTag(c.label);
          if (tag) nextActiveTimers.add(tag);
        }
      }
    });

    state.components.forEach((c) => {
      if (!isLoadComponent(c) && c.type !== "SINK_N" && c.type !== "SOURCE_L1" && c.type !== "SOURCE_3P") {
        c.energized = Boolean(c.hasPhase && isConducting(c, nextEnergizedTags, nextActiveTimers));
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

  return { liveConnections, neutralConnections, energizedTags, activeTimers };
}

"""

src = src[:start_eval] + new_eval + src[end_eval:]
js_path.write_text(src, encoding="utf-8")
print("Area sentuh tombol & logika pengunci 13-14 berhasil diperbarui.")
