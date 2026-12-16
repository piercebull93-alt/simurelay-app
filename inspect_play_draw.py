with open("simulator.js", "r", encoding="utf-8") as f:
    src = f.read()

target = "  requestAnimationFrame(draw);"
probe = """  if (isPlaying && state && Array.isArray(state.components)) {
    const sample = state.components.find((x) => /MOTOR|3P|CONTACTOR/i.test(String(x.type || ""))) || state.components[0];
    const [tsx, tsy] = sample ? toScreen(sample.x, sample.y) : [0, 0];
    const dbg = `DBG comps=${state.components.length} z=${Number(zoom).toFixed(2)} pan=${Math.round(panX)},${Math.round(panY)} | ${sample ? sample.type + " w=" + Math.round(sample.x) + "," + Math.round(sample.y) + " s=" + Math.round(tsx) + "," + Math.round(tsy) + " wh=" + Math.round(sample.w) + "x" + Math.round(sample.h) : "empty"}`;
    ctx.save();
    ctx.fillStyle = "rgba(10, 15, 25, 0.88)";
    ctx.fillRect(8, 8, Math.min(canvas.width - 16, 760), 22);
    ctx.fillStyle = "#4be07a";
    ctx.font = "11px monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(dbg, 14, 19);
    ctx.restore();
  }
  requestAnimationFrame(draw);"""

if "DBG comps=" not in src and target in src:
    src = src.replace(target, probe, 1)

with open("simulator.js", "w", encoding="utf-8") as f:
    f.write(src)

print("Probe DBG terpasang.")
