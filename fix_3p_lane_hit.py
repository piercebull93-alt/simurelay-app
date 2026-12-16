with open("simulator.js", "r", encoding="utf-8") as f:
    src = f.read()

old_detect = """function detectLaneFromClick(comp, wx) {
  if (!comp || typeof is3PComp !== "function" || !is3PComp(comp)) return null;
  const cx = comp.x + comp.w / 2;
  const dx = wx - cx;
  if (dx < -13) return 0; // R
  if (dx > 13) return 2;  // T
  return 1;              // S
}"""

new_detect = """function detectLaneFromClick(comp, wx) {
  if (!comp || typeof is3PComp !== "function" || !is3PComp(comp)) return null;
  const cx = comp.x + comp.w / 2;
  const dx = wx - cx;
  const lanes = typeof THREE_P_LANES !== "undefined" ? THREE_P_LANES : [-26, 0, 26];
  let bestIdx = 1;
  let bestDist = Infinity;
  for (let i = 0; i < lanes.length; i++) {
    const d = Math.abs(dx - lanes[i]);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}"""

assert old_detect in src, "detectLaneFromClick tidak ditemukan"
src = src.replace(old_detect, new_detect, 1)

old_halo = """      const [pwx, pwy] = getPortWorldPos(sComp, wireStartPort || 'bot');"""
new_halo = """      const [basePwx, pwy] = getPortWorldPos(sComp, wireStartPort || 'bot');
      const pwx = basePwx + (typeof is3PComp === "function" && is3PComp(sComp) && typeof wireStartLane === "number" ? getLaneOffsetWorld(sComp, wireStartLane) : 0);"""

assert old_halo in src, "Halo wireStart tidak ditemukan"
src = src.replace(old_halo, new_halo, 1)

old_hit = """    const padX = isPushButton(c.type) ? 20 : 12;"""
new_hit = """    const is3p = typeof is3PComp === "function" && is3PComp(c);
    const padX = is3p ? 38 : (isPushButton(c.type) ? 20 : 12);"""

assert old_hit in src, "padX di hitTest tidak ditemukan"
src = src.replace(old_hit, new_hit, 1)

with open("simulator.js", "w", encoding="utf-8") as f:
    f.write(src)

print("Perbaikan deteksi kutub kiri/tengah/kanan dan halo kabel berhasil.")
