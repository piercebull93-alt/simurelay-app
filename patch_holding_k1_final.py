from pathlib import Path
import re

js_path = Path.home() / "simurelay-app" / "simulator.js"
src = js_path.read_text(encoding="utf-8")

# Hapus hook lama jika sudah pernah dipasang sebelumnya
src = re.sub(
    r"\n\s*// Pengunci langsung K1_NO \(13-14\) saat K1_COIL menyala[\s\S]*?liveConnections\.add\(idx\);\s*\}\s*\);\s*\}\s*\n",
    "\n",
    src,
)

holding_patch = """
  // Pengunci (holding/interlock) kontak bantu K1_NO (13-14) saat K1_COIL aktif
  const k1Coil = state.components.find((c) => c.id === "K1_COIL");
  const k1No = state.components.find((c) => c.id === "K1_NO");
  const pbNc1 = state.components.find((c) => c.id === "PB_NC1");
  const stopClosed = !pbNc1 || isContactClosed(pbNc1, energizedTags, activeTimers);

  if (k1Coil && k1Coil.energized && stopClosed) {
    energizedTags.add("K1");
    if (k1No) {
      k1No.closed = true;
      k1No.hasPhase = Boolean(pbNc1 ? pbNc1.hasPhase : true);
      k1No.energized = true;
    }
    if (pbNc1 && pbNc1.hasPhase && k1Coil.hasNeutral) {
      k1Coil.hasPhase = true;
      k1Coil.energized = true;
    }
    state.connections.forEach((conn, idx) => {
      const isHoldWire =
        (conn.from === "PB_NC1" && conn.to === "K1_NO") ||
        (conn.from === "K1_NO" && conn.to === "PB_NC1") ||
        (conn.from === "K1_NO" && conn.to === "K1_COIL") ||
        (conn.from === "K1_COIL" && conn.to === "K1_NO") ||
        (conn.from === "PB_NC1" && conn.to === "K1_COIL") ||
        (conn.from === "K1_COIL" && conn.to === "PB_NC1");
      if (isHoldWire) {
        liveConnections.add(idx);
      }
    });
  }
"""

idx_ev = src.find("function evaluateCircuit(")
if idx_ev != -1 and "Pengunci (holding/interlock) kontak bantu K1_NO (13-14)" not in src:
    next_fn = src.find("\nfunction ", idx_ev + 1)
    if next_fn != -1:
        ev_body = src[idx_ev:next_fn]
        ret_idx = ev_body.rfind("return {")
        if ret_idx != -1:
            ev_body = ev_body[:ret_idx] + holding_patch + "\n  " + ev_body[ret_idx:]
            src = src[:idx_ev] + ev_body + src[next_fn:]

idx_path = Path.home() / "simurelay-app" / "index.html"
if idx_path.exists():
    html = idx_path.read_text(encoding="utf-8")
    html = re.sub(
        r'(src=["\']\.?/simulator\.js)(\?[^"\']*)?(["\'])',
        lambda m: f"{m.group(1)}?v=20261124-0804{m.group(3)}",
        html,
    )
    idx_path.write_text(html, encoding="utf-8")

js_path.write_text(src, encoding="utf-8")
print("Patch pengunci holding K1_NO (13-14) selesai.")
