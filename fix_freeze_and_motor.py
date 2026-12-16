with open("simulator.js", "r", encoding="utf-8") as f:
    src = f.read()

# Bersihkan duplikat wireStartLane = null;
src = src.replace("        wireStartLane = null;\n        wireStartLane = null;", "        wireStartLane = null;")

start_marker = '        if (c.type === "MOTOR_3P_STD") {'
end_marker = '        } else {\n          const topHasL = phaseNodes.has(topP);'

i_start = src.find(start_marker)
i_end = src.find(end_marker, i_start)
assert i_start != -1 and i_end != -1, "Blok evaluasi motor tidak ditemukan"

clean_motor_block = """        if (c.type === "MOTOR_3P_STD") {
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
"""

src = src[:i_start] + clean_motor_block + src[i_end:]

with open("simulator.js", "w", encoding="utf-8") as f:
    f.write(src)

print("Perbaikan performa & logika motor selesai.")
