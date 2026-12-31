with open("simulator.js", "r", encoding="utf-8") as f:
    src = f.read()

old_motor_eval = """        if (c.type === "MOTOR_3P") {
          const p0 = phaseNodes.has(portKey(c.id, "top", 0)) || phaseNodes.has(portKey(c.id, "bot", 0));
          const p1 = phaseNodes.has(portKey(c.id, "top", 1)) || phaseNodes.has(portKey(c.id, "bot", 1));
          const p2 = phaseNodes.has(portKey(c.id, "top", 2)) || phaseNodes.has(portKey(c.id, "bot", 2));
          c.hasPhase = p0 || p1 || p2;
          c.energized = p0 && p1 && p2;
        } else {"""

new_motor_eval = """        if (c.type === "MOTOR_3P") {
          const t0 = phaseNodes.has(portKey(c.id, "top", 0));
          const t1 = phaseNodes.has(portKey(c.id, "top", 1));
          const t2 = phaseNodes.has(portKey(c.id, "top", 2));

          const b0 = phaseNodes.has(portKey(c.id, "bot", 0));
          const b1 = phaseNodes.has(portKey(c.id, "bot", 1));
          const b2 = phaseNodes.has(portKey(c.id, "bot", 2));

          const p0 = t0 || b0;
          const p1 = t1 || b1;
          const p2 = t2 || b2;
          c.hasPhase = p0 || p1 || p2;
          c.energized = p0 && p1 && p2;

          // Cek apakah terminal bawah (W2, U2, V2) saling terhubung (jumper bintang)
          const botKeys = [
            portKey(c.id, "bot", 0),
            portKey(c.id, "bot", 1),
            portKey(c.id, "bot", 2),
          ];
          const isBotConnected = (startK, goalK) => {
            if (startK === goalK) return true;
            const visited = new Set([startK]);
            const q = [startK];
            while (q.length > 0) {
              const cur = q.shift();
              if (cur === goalK) return true;
              for (let i = 0; i < state.connections.length; i++) {
                const conn = state.connections[i];
                const aK = portKey(conn.from, conn.fromPort || "bot", conn.lane);
                const bK = portKey(conn.to, conn.toPort || "top", conn.lane);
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
            return false;
          };

          const botStarJumper = isBotConnected(botKeys[0], botKeys[1]) && isBotConnected(botKeys[1], botKeys[2]);
          const botHasSupply = b0 || b1 || b2;

          if (!c.energized) {
            c.starDeltaMode = null;
          } else if (c.motorMode === "STAR" || c.motorMode === "DELTA") {
            c.starDeltaMode = c.motorMode;
          } else if (botStarJumper) {
            c.starDeltaMode = "STAR";
          } else if (botHasSupply) {
            c.starDeltaMode = "DELTA";
          } else {
            c.starDeltaMode = "STAR";
          }
        } else {"""

assert old_motor_eval in src, "Blok evaluasi MOTOR_3P tidak ditemukan"
src = src.replace(old_motor_eval, new_motor_eval, 1)

old_mode_draw = """    const mode = c.motorMode || "AUTO";
    const isStar = c.energized && (mode === "STAR" || mode === "AUTO");
    const isDelta = c.energized && mode === "DELTA";"""

new_mode_draw = """    const activeMode = c.energized ? (c.starDeltaMode || c.motorMode || "STAR") : null;
    const isStar = activeMode === "STAR";
    const isDelta = activeMode === "DELTA";"""

assert old_mode_draw in src, "Blok activeMode di drawComponent tidak ditemukan"
src = src.replace(old_mode_draw, new_mode_draw, 1)

with open("simulator.js", "w", encoding="utf-8") as f:
    f.write(src)

print("Logika evaluasi Star/Delta berhasil ditambahkan.")
