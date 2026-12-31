with open("simulator.js", "r", encoding="utf-8") as f:
    src = f.read()

marker = "  requestAnimationFrame(draw);"
diag = """  if (isPlaying && state && Array.isArray(state.components)) {
    const c0 = state.components[0];
    const info = `PLAY comps=${state.components.length} conns=${(state.connections||[]).length} z=${Number(zoom).toFixed(2)} pan=${Math.round(panX)},${Math.round(panY)} c0=${c0 ? c0.type + "@" + Math.round(c0.x) + "," + Math.round(c0.y) : "none"}`;
    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fillRect(8, canvas.height - 28, Math.min(canvas.width - 16, 620), 20);
    ctx.fillStyle = "#4be07a";
    ctx.font = "11px monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(info, 14, canvas.height - 18);
    ctx.restore();
  }
  requestAnimationFrame(draw);"""

if "PLAY comps=" not in src and marker in src:
    src = src.replace(marker, diag, 1)

with open("simulator.js", "w", encoding="utf-8") as f:
    f.write(src)

print("Diagnostik PLAY terpasang.")
