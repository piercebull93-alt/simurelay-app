from pathlib import Path

js_path = Path.home() / "simurelay-app" / "simulator.js"
src = js_path.read_text(encoding="utf-8")

# 1. Pastikan kanvas tidak memicu scroll/gesture browser saat disentuh
if "canvas.style.touchAction" not in src:
    src = src.replace(
        'const canvas = document.getElementById("sim-canvas");',
        'const canvas = document.getElementById("sim-canvas");\nif (canvas) canvas.style.touchAction = "none";',
        1,
    )

# 2. Perbarui blok event pointer agar push button tertahan saat disentuh di HP
ptr_start = src.find("let activePushButtonId = null;")
if ptr_start == -1:
    ptr_start = src.find("if (canvas) {")
ptr_end = src.find("const byId = (id) => document.getElementById(id);")

if ptr_start == -1 or ptr_end == -1:
    raise SystemExit("Blok event pointer tidak ditemukan di simulator.js")

new_ptr_block = """let activePushButtonId = null;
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
  canvas.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const [wx, wy] = toWorld(e.clientX - rect.left, e.clientY - rect.top);
    const hit = hitTest(wx, wy);

    if (wireMode) {
      if (!hit) return;
      if (!wireStartId) {
        wireStartId = hit.id;
        selectComponent(hit);
        setStatus(`Asal kabel: ${hit.label} — ketuk tujuan`);
      } else {
        const startComp = state.components.find((x) => x.id === wireStartId);
        if (startComp && startComp.id !== hit.id) {
          pushHistory();
          const ph = (startComp.type === "SINK_N" || hit.type === "SINK_N") ? "N" : "L1";
          state.connections.push({ from: startComp.id, to: hit.id, phase: ph });
          setStatus(`Terhubung: ${startComp.label} → ${hit.label}`);
        }
        wireStartId = null;
      }
      return;
    }

    if (hit) {
      selectComponent(hit);
      if (isPushButton(hit.type)) {
        hit.active = true;
        activePushButtonId = hit.id;
        activePointerId = e.pointerId;
        try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
        setStatus(`Menekan: ${hit.label} (${hit.pinTop || ""}-${hit.pinBot || ""})`);
      } else {
        setStatus(`Terpilih: ${hit.label}`);
      }

      if (!(isPlaying && isPushButton(hit.type))) {
        dragId = hit.id;
        dragOffsetX = wx - hit.x;
        dragOffsetY = wy - hit.y;
      }
    } else {
      selectComponent(null);
      panActive = true;
      panStartX = e.clientX - panX;
      panStartY = e.clientY - panY;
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
    panActive = false;
  };

  canvas.addEventListener("pointerup", onPointerFinish);
  canvas.addEventListener("pointercancel", onPointerFinish);
  canvas.addEventListener("lostpointercapture", onPointerFinish);
  window.addEventListener("pointerup", onPointerFinish);
}

"""

src = src[:ptr_start] + new_ptr_block + src[ptr_end:]
js_path.write_text(src, encoding="utf-8")
print("Perbaikan touch-action, pointer capture, & pengunci 13-14 selesai.")
