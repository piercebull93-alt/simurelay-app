from pathlib import Path
import re

js_path = Path.home() / "simurelay-app" / "simulator.js"
src = js_path.read_text(encoding="utf-8")

# 1. Perbarui blok gambar state.connections di dalam draw()
old_conn_loop = """  // Gambar jalur koneksi (Netral N lurus presisi)
  state.connections.forEach((conn, idx) => {
    const a = state.components.find((x) => x.id === conn.from);
    const b = state.components.find((x) => x.id === conn.to);
    if (!a || !b) return;

    const isNeutral = conn.phase === "N" || a.type === "SINK_N" || b.type === "SINK_N";
    const isLive = liveConnections.has(idx);
    const [ax, ay] = toScreen(a.x + a.w / 2, a.y + a.h);
    const [bx, by] = toScreen(b.x + b.w / 2, b.y);

    ctx.save();
    if (isNeutral) {
      ctx.strokeStyle = isLive ? "#7cc0ff" : "#3b82f6";
      ctx.lineWidth = Math.max(1.6, 2.2 * zoom);
      ctx.beginPath();
      if (Math.abs(ax - bx) < 1.5) {
        ctx.moveTo(ax, ay);
        ctx.lineTo(ax, by);
      } else {
        const midY = (ay + by) / 2;
        ctx.moveTo(ax, ay);
        ctx.lineTo(ax, midY);
        ctx.lineTo(bx, midY);
        ctx.lineTo(bx, by);
      }
      ctx.stroke();
    } else {
      const midY = (ay + by) / 2;
      ctx.strokeStyle = isLive ? "#4be07a" : "#8fa098";
      ctx.lineWidth = Math.max(1.5, 2 * zoom);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax, midY);
      ctx.lineTo(bx, midY);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
    ctx.restore();
  });"""

new_conn_loop = """  // Gambar jalur koneksi (kedua ujung menempel ke komponen, jalur tengah dapat digeser)
  state.connections.forEach((conn, idx) => {
    const a = state.components.find((x) => x.id === conn.from);
    const b = state.components.find((x) => x.id === conn.to);
    if (!a || !b) return;

    const isNeutral = conn.phase === "N" || a.type === "SINK_N" || b.type === "SINK_N";
    const isLive = liveConnections.has(idx);
    const awx = a.x + a.w / 2;
    const awy = a.y + a.h;
    const bwx = b.x + b.w / 2;
    const bwy = b.y;
    const dx = Number(conn.bendDx || 0);
    const dy = Number(conn.bendDy || 0);

    const [ax, ay] = toScreen(awx, awy);
    const [bx, by] = toScreen(bwx, bwy);
    const [elbow1x, elbow1y] = toScreen(awx + dx, (awy + bwy) / 2 + dy);
    const [elbow2x, elbow2y] = toScreen(bwx + dx, (awy + bwy) / 2 + dy);
    const isSelectedWire = selectedConnId && conn.id && conn.id === selectedConnId;

    ctx.save();
    if (isNeutral) {
      ctx.strokeStyle = isLive ? "#7cc0ff" : "#3b82f6";
      ctx.lineWidth = Math.max(1.6, (isSelectedWire ? 3.2 : 2.2) * zoom);
    } else {
      ctx.strokeStyle = isLive ? "#4be07a" : "#8fa098";
      ctx.lineWidth = Math.max(1.5, (isSelectedWire ? 3.0 : 2.0) * zoom);
    }
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(elbow1x, elbow1y);
    ctx.lineTo(elbow2x, elbow2y);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.restore();
  });"""

if old_conn_loop not in src:
    raise RuntimeError("Blok gambar state.connections di draw() tidak ditemukan.")
src = src.replace(old_conn_loop, new_conn_loop, 1)

# 2. Pastikan hitTestConnection memakai titik siku elbow1 & elbow2 yang sama dengan gambar
old_hit_fn = """function hitTestConnection(wx, wy, threshold = 10) {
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
}"""

new_hit_fn = """function hitTestConnection(wx, wy, threshold = 10) {
  if (!state || !Array.isArray(state.connections)) return null;
  for (let i = state.connections.length - 1; i >= 0; i--) {
    const conn = state.connections[i];
    const aComp = state.components.find((c) => c.id === conn.from);
    const bComp = state.components.find((c) => c.id === conn.to);
    if (!aComp || !bComp) continue;
    const awx = (aComp.x || 0) + (aComp.w || 36) / 2;
    const awy = (aComp.y || 0) + (aComp.h || 40);
    const bwx = (bComp.x || 0) + (bComp.w || 36) / 2;
    const bwy = bComp.y || 0;
    const dx = Number(conn.bendDx || 0);
    const dy = Number(conn.bendDy || 0);
    const midY = (awy + bwy) / 2 + dy;
    const e1x = awx + dx;
    const e2x = bwx + dx;
    const d1 = distToSegment(wx, wy, awx, awy, e1x, midY);
    const d2 = distToSegment(wx, wy, e1x, midY, e2x, midY);
    const d3 = distToSegment(wx, wy, e2x, midY, bwx, bwy);
    if (Math.min(d1, d2, d3) <= threshold) {
      return conn;
    }
  }
  return null;
}"""

if old_hit_fn in src:
    src = src.replace(old_hit_fn, new_hit_fn, 1)

# 3. Reset dragConnId pada onPointerFinish
old_finish_tail = """    dragId = null;
    panActive = false;"""
new_finish_tail = """    dragId = null;
    dragConnId = null;
    panActive = false;"""
if old_finish_tail in src:
    src = src.replace(old_finish_tail, new_finish_tail, 1)

js_path.write_text(src, encoding="utf-8")

idx_path = Path.home() / "simurelay-app" / "index.html"
if idx_path.exists():
    html = idx_path.read_text(encoding="utf-8")
    html = re.sub(
        r'(src=["\']\.?/simulator\.js)(\?[^"\']*)?(["\'])',
        lambda m: f"{m.group(1)}?v=20261124-1052{m.group(3)}",
        html,
    )
    idx_path.write_text(html, encoding="utf-8")

print("Gambar kabel & hit-test siku berhasil disambungkan ke bendDx/bendDy.")
