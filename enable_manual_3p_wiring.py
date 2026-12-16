with open("simulator.js", "r", encoding="utf-8") as f:
    src = f.read()

# 1. Simpan lane asal saat klik pertama di wireMode
old_wire_start = """let wireStartId = null;
let wireStartPort = null; // "top" | "bot" """.strip()

new_wire_start = """let wireStartId = null;
let wireStartPort = null; // "top" | "bot"
let wireStartLane = null; // 0 | 1 | 2 | undefined"""

assert old_wire_start in src, "wireStartPort tidak ditemukan"
src = src.replace(old_wire_start, new_wire_start, 1)

# 2. Gunakan lane asal & tujuan terpisah di evaluasi sirkuit, gambar kabel, dan hit-test
replacements = [
    (
        "const aKey = portKey(conn.from, conn.fromPort || \"bot\", conn.lane);\n          const bKey = portKey(conn.to, conn.toPort || \"top\", conn.lane);",
        "const aKey = portKey(conn.from, conn.fromPort || \"bot\", conn.fromLane !== undefined ? conn.fromLane : conn.lane);\n          const bKey = portKey(conn.to, conn.toPort || \"top\", conn.toLane !== undefined ? conn.toLane : conn.lane);"
    ),
    (
        "const aK = portKey(conn.from, conn.fromPort || \"bot\", conn.lane);\n                const bK = portKey(conn.to, conn.toPort || \"top\", conn.lane);",
        "const aK = portKey(conn.from, conn.fromPort || \"bot\", conn.fromLane !== undefined ? conn.fromLane : conn.lane);\n                const bK = portKey(conn.to, conn.toPort || \"top\", conn.toLane !== undefined ? conn.toLane : conn.lane);"
    ),
    (
        "const aKey = portKey(conn.from, conn.fromPort || \"bot\", conn.lane);\n      const bKey = portKey(conn.to, conn.toPort || \"top\", conn.lane);",
        "const aKey = portKey(conn.from, conn.fromPort || \"bot\", conn.fromLane !== undefined ? conn.fromLane : conn.lane);\n      const bKey = portKey(conn.to, conn.toPort || \"top\", conn.toLane !== undefined ? conn.toLane : conn.lane);"
    ),
    (
        "const pName = conn.phaseName || (typeof conn.lane === \"number\" ? THREE_P_NAMES[conn.lane] : null);",
        "const _lnDisp = conn.fromLane !== undefined ? conn.fromLane : conn.lane;\n    const pName = conn.phaseName || (typeof _lnDisp === \"number\" ? THREE_P_NAMES[_lnDisp] : null);"
    ),
    (
        "const laneOffA = getLaneOffsetWorld(a, conn.lane);\n  const laneOffB = getLaneOffsetWorld(b, conn.lane);",
        "const laneOffA = getLaneOffsetWorld(a, conn.fromLane !== undefined ? conn.fromLane : conn.lane);\n  const laneOffB = getLaneOffsetWorld(b, conn.toLane !== undefined ? conn.toLane : conn.lane);"
    ),
]

for old_s, new_s in replacements:
    assert old_s in src, f"Potongan tidak ditemukan:\n{old_s}"
    src = src.replace(old_s, new_s)

# 3. Ubah handler klik wireMode agar menyambung 1 kutub manual per klik
old_click_wire = """    if (wireMode) {
      if (!hit) return;
      const pickedPort = detectPortFromClick(hit, wy);
      const pickedPinLabel = getPortLabel(hit, pickedPort);
      if (!wireStartId) {
        wireStartId = hit.id;
        wireStartPort = pickedPort;
        selectComponent(hit);
        setStatus(`Asal kabel: ${hit.label} kutub ${pickedPinLabel} (${pickedPort === "top" ? "Atas" : "Bawah"}) — ketuk kutub tujuan`);
      } else {
        const startComp = state.components.find((x) => x.id === wireStartId);
        const startPort = wireStartPort || "bot";
        if (startComp && !(startComp.id === hit.id && startPort === pickedPort)) {
          pushHistory();
          if (typeof is3PComp === "function" && is3PComp(startComp) && is3PComp(hit)) {
            const names = typeof THREE_P_NAMES !== "undefined" ? THREE_P_NAMES : ["R", "S", "T"];
            [0, 1, 2].forEach((laneIdx) => {
              state.connections.push({
                from: startComp.id,
                fromPort: startPort,
                to: hit.id,
                toPort: pickedPort,
                phase: "3P",
                lane: laneIdx,
                phaseName: names[laneIdx],
              });
            });
            setStatus(`Terhubung 3 Kabel (R, S, T): ${startComp.label} → ${hit.label}`);
          } else {
            const ph = (startComp.type === "SINK_N" || hit.type === "SINK_N") ? "N" : "L1";
            state.connections.push({
              from: startComp.id,
              fromPort: startPort,
              to: hit.id,
              toPort: pickedPort,
              phase: ph,
            });
            const fromPin = getPortLabel(startComp, startPort);
            setStatus(`Terhubung: ${startComp.label}[${fromPin}] → ${hit.label}[${pickedPinLabel}]`);
          }
                } else if (startComp && startComp.id === hit.id && startPort === pickedPort) {
          setStatus("Kutub asal dan tujuan sama — pilih kutub lain");
        }
        wireStartId = null;
        wireStartPort = null;
      }
      return;
    }"""

new_click_wire = """    if (wireMode) {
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
      }
      return;
    }"""

assert old_click_wire in src, "Blok wireMode klik tidak ditemukan"
src = src.replace(old_click_wire, new_click_wire, 1)

src = src.replace("wireStartPort = null;", "wireStartPort = null;\n    wireStartLane = null;")

with open("simulator.js", "w", encoding="utf-8") as f:
    f.write(src)

print("Pengkabelan manual per-kutub (fromLane & toLane) berhasil diaktifkan.")
