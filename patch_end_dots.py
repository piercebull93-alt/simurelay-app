from pathlib import Path
import re

js_path = Path.home() / "simurelay-app" / "simulator.js"
src = js_path.read_text(encoding="utf-8")

fn_sig = "function drawComponent("
start = src.find(fn_sig)
if start == -1:
    raise RuntimeError("Fungsi drawComponent tidak ditemukan.")

brace_open = src.find("{", start)
if brace_open == -1:
    raise RuntimeError("Kurung buka { drawComponent tidak ditemukan.")

depth = 0
in_str = None
escape = False
end_idx = -1

for i in range(brace_open, len(src)):
    ch = src[i]
    if in_str:
        if escape:
            escape = False
        elif ch == "\\":
            escape = True
        elif ch == in_str:
            in_str = None
        continue

    if ch in ('"', "'", "`"):
        in_str = ch
        continue

    if ch == "{":
        depth += 1
    elif ch == "}":
        depth -= 1
        if depth == 0:
            end_idx = i
            break

if end_idx == -1:
    raise RuntimeError("Akhir blok drawComponent tidak ditemukan.")

fn_body = src[brace_open + 1 : end_idx]
fn_body = re.sub(
    r"\n\s*// Titik bulat tanda ujung atas & bawah simbol[\s\S]*?(?=\n\s*ctx\.restore\(\);\s*$)",
    "",
    fn_body,
)

end_dots_code = """
  // Titik bulat tanda ujung atas & bawah simbol
  const endTopX = cx;
  const endTopY = topY + 2 * zoom;
  const endBotX = cx;
  const endBotY = botY - 2 * zoom;
  const dotRadius = Math.max(3.2, 4.2 * zoom);

  ctx.save();
  ctx.lineWidth = Math.max(1.5, 1.8 * zoom);
  [[endTopX, endTopY], [endBotX, endBotY]].forEach(([dx, dy]) => {
    ctx.beginPath();
    ctx.arc(dx, dy, dotRadius, 0, Math.PI * 2);
    ctx.fillStyle = c.energized ? "#4be07a" : "#141c19";
    ctx.fill();
    ctx.strokeStyle = c.energized ? "#98f5b5" : "#cfd8d3";
    ctx.stroke();
  });
  ctx.restore();
"""

restore_pos = fn_body.rfind("ctx.restore();")
if restore_pos != -1:
    fn_body = fn_body[:restore_pos] + end_dots_code + "\n  " + fn_body[restore_pos:]
else:
    fn_body = fn_body + end_dots_code

new_fn = src[: brace_open + 1] + fn_body + src[end_idx:]
js_path.write_text(new_fn, encoding="utf-8")

idx_path = Path.home() / "simurelay-app" / "index.html"
if idx_path.exists():
    html = idx_path.read_text(encoding="utf-8")
    html = re.sub(
        r'(src=["\']\.?/simulator\.js)(\?[^"\']*)?(["\'])',
        lambda m: f"{m.group(1)}?v=20261124-1039{m.group(3)}",
        html,
    )
    idx_path.write_text(html, encoding="utf-8")

print("Titik bulat ujung simbol berhasil dipasang.")
