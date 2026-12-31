with open("simulator.js", "r", encoding="utf-8") as f:
    src = f.read()

old_draw_start = """function draw() {
  if (!canvas || !ctx) return;"""

new_draw_start = """window.addEventListener("error", (ev) => {
  if (typeof setStatus === "function" && ev && ev.message) {
    setStatus("JS Err: " + ev.message + (ev.lineno ? " (L" + ev.lineno + ")" : ""));
  }
});

function draw() {
  if (!canvas || !ctx) return;
  try {"""

assert old_draw_start in src, "Awal fungsi draw tidak ditemukan"
src = src.replace(old_draw_start, new_draw_start, 1)

target_marker = "  requestAnimationFrame(draw);"
idx = src.find(target_marker)
assert idx != -1, "requestAnimationFrame(draw) tidak ditemukan"

end_idx = src.find("\n}", idx)
assert end_idx != -1, "Penutup fungsi draw tidak ditemukan"

catch_block = """  } catch (err) {
    if (typeof setStatus === "function") {
      setStatus("Draw loop err: " + (err && err.message ? err.message : err));
    }
  }"""

src = src[:end_idx] + "\n" + catch_block + src[end_idx:]

with open("simulator.js", "w", encoding="utf-8") as f:
    f.write(src)

print("Debug draw loop dan window.onerror berhasil dipasang.")
