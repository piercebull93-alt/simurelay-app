from pathlib import Path
import re

js_path = Path.home() / "simurelay-app" / "simulator.js"
src = js_path.read_text(encoding="utf-8")

# Bersihkan blok pengunci lama jika ada
src = re.sub(
    r"\n\s*// Pengunci \(holding/interlock\) kontak bantu K1_NO \(13-14\) saat K1_COIL aktif[\s\S]*?return \{ liveConnections, neutralConnections, energizedTags, activeTimers \};",
    "\n  return { liveConnections, neutralConnections, energizedTags, activeTimers };",
    src,
)

if "let k1Latched = false;" not in src:
    src = "let k1Latched = false;\n" + src

latch_logic = """
  // Logika holding/interlock K1_NO (13-14) berbasis status k1Latched
  const k1Coil = state.components.find((c) => c.id === "K1_COIL");
  const k1No = state.components.find((c) => c.id === "K1_NO");
  const pbNc1 = state.components.find((c) => c.id === "PB_NC1");
  const stopPressed = Boolean(pbNc1 && pbNc1.active);
  const stopClosed = !stopPressed;

  if (stopPressed) {
    k1Latched = false;
  } else if (k1Coil && k1Coil.energized) {
    k1Latched = true;
  }

  if (k1Latched && stopClosed && k1Coil) {
    energizedTags.add("K1");
    const hasFeed = Boolean(!pbNc1 || pbNc1.hasPhase || (k1No && k1No.hasPhase));
    if (hasFeed) {
      if (k1No) {
        k1No.closed = true;
        k1No.hasPhase = true;
        k1No.energized = true;
      }
      k1Coil.hasPhase = true;
      if (!k1Coil.hasNeutral) {
        const sinkN = state.components.find((c) => c.type === "SINK_N");
        if (sinkN) {
          k1Coil.hasNeutral = true;
          sinkN.hasNeutral = true;
        }
      }
      k1Coil.energized = true;
      energizedTags.add("K1");

      state.connections.forEach((conn, idx) => {
        const pairs = [
          ["SRC_L1", "PB_NC1"],
          ["PB_NC1", "K1_NO"],
          ["K1_NO", "K1_COIL"],
          ["PB_NC1", "K1_COIL"],
          ["K1_COIL", "SINK_N1"],
        ];
        const matched = pairs.some(
          ([a, b]) => (conn.from === a && conn.to === b) || (conn.from === b && conn.to === a)
        );
        if (matched) {
          liveConnections.add(idx);
        }
      });
    }
  } else if (!k1Latched && k1No) {
    k1No.closed = false;
    k1No.energized = false;
  }
"""

idx_ev = src.find("function evaluateCircuit(")
if idx_ev != -1 and "Logika holding/interlock K1_NO (13-14) berbasis status k1Latched" not in src:
    next_fn = src.find("\nfunction ", idx_ev + 1)
    if next_fn != -1:
        ev_body = src[idx_ev:next_fn]
        ret_idx = ev_body.rfind("return {")
        if ret_idx != -1:
            ev_body = ev_body[:ret_idx] + latch_logic + "\n  " + ev_body[ret_idx:]
            src = src[:idx_ev] + ev_body + src[next_fn:]

idx_path = Path.home() / "simurelay-app" / "index.html"
if idx_path.exists():
    html = idx_path.read_text(encoding="utf-8")
    html = re.sub(
        r'(src=["\']\.?/simulator\.js)(\?[^"\']*)?(["\'])',
        lambda m: f"{m.group(1)}?v=20261124-0807{m.group(3)}",
        html,
    )
    idx_path.write_text(html, encoding="utf-8")

js_path.write_text(src, encoding="utf-8")
print("Patch k1Latched selesai diterapkan.")
