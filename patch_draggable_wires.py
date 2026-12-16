from pathlib import Path
import re

js_path = Path.home() / "simurelay-app" / "simulator.js"
src = js_path.read_text(encoding="utf-8")

wire_drag_helpers = """let dragConnId = null;
let dragConnStartWx = 0;
let dragConnStartWy = 0;
let dragConnOrigDx = 0;
let dragConnOrigDy = 0;
let selectedConnId = null;

function getCompAnchorPoint(comp, preferTop = false) {
  if (!comp) return [0, 0];
  const cx = (comp.x || 0) + (comp.w || 36) * 0.5;
  const cy = preferTop
    ? (comp.y || 0) + 4
    : (comp.y || 0) + (comp.h || 40) - 4;
  return [cx, cy];
}

function getWireEndpoints(conn, aComp, bComp) {
  const [ax, ay] = getCompAnchorPoint(aComp, false);
  const [bx, by] = getCompAnchorPoint(bComp, true);
  const dx = Number(conn.bendDx || 0);
  const dy = Number(conn.bendDy || 0);
  const midX = (ax + bx) * 0.5 + dx;
  const midY = (ay + by) * 0.5 + dy;
  return { ax, ay, midX, midY, bx, by };
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const l2 = (x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1);
  if (l2 === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * (x2 - x1)), py - (y1 + t * (y2 - y1)));
}

function hitTestConnection(wx, wy, threshold = 10) {
  if (!state || !Array.isArray(state.connections)) return null;
  for (let i = state.connections.length - 1; i >= 0; i--) {
    const conn = state.connections[i];
    const aComp = state.components.find((c) => c.id === conn.from);
    const bComp = state.components.find((c) => c.id === conn.to);
    if (!aComp || !bComp) continue;
    const { ax, ay, midX, midY, bx, by } = getWireEndpoints(conn, aComp, bComp);
    const d1 = distToSegment(wx, wy, ax, ay, midX, midY);
    const d2 = distToSegment(wx, wy, midX, midY, bx, by);
    if (Math.min(d1, d2) <= threshold) {
      return conn;
    }
  }
  return null;
}
"""

if "function hitTestConnection(" not in src:
    target_anchor = src.find('canvas.addEventListener("pointerdown"')
    if target_anchor != -1:
        src = src[:target_anchor] + wire_drag_helpers + "\n" + src[target_anchor:]

# Tambah deteksi hitTestConnection saat hit komponen kosong & bukan wireMode
old_else_pan = """    } else {
      selectComponent(null);
      panActive = true;
      panStartX = e.clientX - panX;
      panStartY = e.clientY - panY;
    }"""

new_else_pan = """    } else {
      const hitConn = hitTestConnection(wx, wy, 12 / Math.max(0.4, zoom));
      if (hitConn) {
        selectComponent(null);
        selectedConnId = hitConn.id || null;
        dragConnId = hitConn;
        dragConnStartWx = wx;
        dragConnStartWy = wy;
        dragConnOrigDx = Number(hitConn.bendDx || 0);
        dragConnOrigDy = Number(hitConn.bendDy || 0);
        activePointerId = e.pointerId;
        try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
        pushHistory();
        setStatus("Menggeser jalur kabel (kedua ujung tetap menempel)");
      } else {
        selectComponent(null);
        selectedConnId = null;
        panActive = true;
        panStartX = e.clientX - panX;
        panStartY = e.clientY - panY;
      }
    }"""

if old_else_pan in src:
    src = src.replace(old_else_pan, new_else_pan, 1)

# Perbarui pointermove agar menggeser jalur kabel saat dragConnId aktif
old_pmove = """    if (dragId) {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const [wx, wy] = toWorld(e.clientX - rect.left, e.clientY - rect.top);
      const comp = state.components.find((x) => x.id === dragId);
      if (comp) {
        comp.x = Math.round((wx - dragOffsetX) / 12) * 12;
        comp.y = Math.round((wy - dragOffsetY) / 12) * 12;
      }
    } else if (panActive) {"""

new_pmove = """    if (dragId) {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const [wx, wy] = toWorld(e.clientX - rect.left, e.clientY - rect.top);
      const comp = state.components.find((x) => x.id === dragId);
      if (comp) {
        comp.x = Math.round((wx - dragOffsetX) / 12) * 12;
        comp.y = Math.round((wy - dragOffsetY) / 12) * 12;
      }
    } else if (dragConnId) {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const [wx, wy] = toWorld(e.clientX - rect.left, e.clientY - rect.top);
      dragConnId.bendDx = Math.round((dragConnOrigDx + (wx - dragConnStartWx)) / 6) * 6;
      dragConnId.bendDy = Math.round((dragConnOrigDy + (wy - dragConnStartWy)) / 6) * 6;
    } else if (panActive) {"""

if old_pmove in src:
    src = src.replace(old_pmove, new_pmove, 1)

# Reset dragConnId pada onPointerFinish bila ada
if "function onPointerFinish(" in src and "dragConnId = null;" not in src:
    src = src.replace(
        "function onPointerFinish(",
        "function onPointerFinish(",
        1,
    )
    pf_idx = src.find("function onPointerFinish(")
    pf_brace = src.find("{", pf_idx)
    if pf_brace != -1:
        src = src[: pf_brace + 1] + "\n  dragConnId = null;" + src[pf_brace + 1 :]

js_path.write_text(src, encoding="utf-8")

idx_path = Path.home() / "simurelay-app" / "index.html"
if idx_path.exists():
    html = idx_path.read_text(encoding="utf-8")
    html = re.sub(
        r'(src=["\']\.?/simulator\.js)(\?[^"\']*)?(["\'])',
        lambda m: f"{m.group(1)}?v=20261124-1045{m.group(3)}",
        html,
    )
    idx_path.write_text(html, encoding="utf-8")

print("Patch geser kabel (kedua ujung tetap menempel) terpasang.")
