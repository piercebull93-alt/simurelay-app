from pathlib import Path
import re

js_path = Path.home() / "simurelay-app" / "simulator.js"
src = js_path.read_text(encoding="utf-8")

tuned_block = """  // Titik bulat tanda ujung atas & bawah simbol
  const dotCenterX = sx + sw * 0.5;
  const dotTopY = sy + Math.max(3, 4 * zoom);
  const dotBotY = sy + sh - Math.max(3, 4 * zoom);
  const dotRadius = Math.max(4.5, 5.5 * zoom);

  ctx.save();
  ctx.lineWidth = Math.max(1.8, 2.2 * zoom);
  [[dotCenterX, dotTopY], [dotCenterX, dotBotY]].forEach(([dx, dy]) => {
    ctx.beginPath();
    ctx.arc(dx, dy, dotRadius, 0, Math.PI * 2);
    ctx.fillStyle = c.energized ? "#4be07a" : "#ffd166";
    ctx.fill();
    ctx.strokeStyle = "#0b110e";
    ctx.stroke();
  });
  ctx.restore();"""

new_src, count = re.subn(
    r"\s*// Titik bulat tanda ujung atas & bawah simbol[\s\S]*?ctx\.restore\(\);",
    "\n\n" + tuned_block,
    src,
    count=1,
)

if count == 0:
    raise RuntimeError("Blok titik bulat tidak ditemukan untuk diperbarui.")

js_path.write_text(new_src, encoding="utf-8")

idx_path = Path.home() / "simurelay-app" / "index.html"
if idx_path.exists():
    html = idx_path.read_text(encoding="utf-8")
    html = re.sub(
        r'(src=["\']\.?/simulator\.js)(\?[^"\']*)?(["\'])',
        lambda m: f"{m.group(1)}?v=20261124-1042{m.group(3)}",
        html,
    )
    idx_path.write_text(html, encoding="utf-8")

print("Titik bulat diperbarui (lebih jelas & memakai koordinat sx/sy/sw/sh).")
