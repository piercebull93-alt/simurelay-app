# 1. Update index.html Library
with open("index.html", "r", encoding="utf-8") as f:
    html = f.read()

old_lib_btn = '<button data-type="MOTOR_3P" data-label="MOTOR -M">Motor 3 Phase (M 3~)</button>'
new_lib_btns = (
    '<button data-type="MOTOR_3P" data-label="MOTOR -M">Motor Star Delta</button>\n'
    '            <button data-type="MOTOR_3P_STD" data-label="MOTOR -M">Motor 3 Phase / Motor Biasa</button>'
)

assert old_lib_btn in html, "Tombol MOTOR_3P di index.html tidak ditemukan"
html = html.replace(old_lib_btn, new_lib_btns, 1)

with open("index.html", "w", encoding="utf-8") as f:
    f.write(html)

# 2. Update simulator.js
with open("simulator.js", "r", encoding="utf-8") as f:
    src = f.read()

# Tambah MOTOR_3P_STD ke isLoadComponent dan THREE_P_TYPES
old_load = 'return comp.type === "COIL" || isTimerCoil(comp.type) || comp.type === "LAMP" || comp.type === "MOTOR_3P" || comp.type === "MOTOR_1P" || comp.type === "BELL_1P";'
new_load = 'return comp.type === "COIL" || isTimerCoil(comp.type) || comp.type === "LAMP" || comp.type === "MOTOR_3P" || comp.type === "MOTOR_3P_STD" || comp.type === "MOTOR_1P" || comp.type === "BELL_1P";'
assert old_load in src, "isLoadComponent tidak ditemukan"
src = src.replace(old_load, new_load, 1)

old_3p_set = 'const THREE_P_TYPES = new Set(["SOURCE_3P", "MCB_3P", "CONTACTOR_3P", "MOTOR_3P", "TOR_3P"]);'
new_3p_set = 'const THREE_P_TYPES = new Set(["SOURCE_3P", "MCB_3P", "CONTACTOR_3P", "MOTOR_3P", "MOTOR_3P_STD", "TOR_3P"]);'
assert old_3p_set in src, "THREE_P_TYPES tidak ditemukan"
src = src.replace(old_3p_set, new_3p_set, 1)

# Perketat evaluasi MOTOR_3P: wajib tersambung STAR atau DELTA agar mau nyala, dan tambah MOTOR_3P_STD
old_motor_eval = """        if (c.type === "MOTOR_3P") {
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

new_motor_eval = """        if (c.type === "MOTOR_3P_STD") {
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

          // Motor Star-Delta hanya mau nyala jika sudah tersambung STAR atau DELTA
          c.energized = Boolean(hasAll3Phases && detectedMode);
          c.starDeltaMode = c.energized ? detectedMode : null;
        } else {"""

assert old_motor_eval in src, "Blok evaluasi MOTOR_3P tidak ditemukan"
src = src.replace(old_motor_eval, new_motor_eval, 1)

# Gunakan blok gambar yang sama untuk MOTOR_3P dan MOTOR_3P_STD
old_draw_if = '  } else if (c.type === "MOTOR_3P") {'
new_draw_if = '  } else if (c.type === "MOTOR_3P" || c.type === "MOTOR_3P_STD") {'
assert old_draw_if in src, "Blok drawComponent MOTOR_3P tidak ditemukan"
src = src.replace(old_draw_if, new_draw_if, 1)

# Port dots untuk MOTOR_3P_STD juga mendukung top & bot seperti MOTOR_3P
old_port_if = '} else if (c.type === "MOTOR_3P") {'
new_port_if = '} else if (c.type === "MOTOR_3P" || c.type === "MOTOR_3P_STD") {'
assert old_port_if in src, "Blok _portPts MOTOR_3P tidak ditemukan"
src = src.replace(old_port_if, new_port_if, 1)

with open("simulator.js", "w", encoding="utf-8") as f:
    f.write(src)

print("Berhasil memperbarui Library & logika Motor Star Delta + Motor 3 Phase / Motor Biasa.")
