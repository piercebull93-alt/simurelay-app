with open("simulator.js", "r", encoding="utf-8") as f:
    src = f.read()

old_loop = "  state.components.forEach((c) => drawComponent(c, energizedTags, activeTimers));"
new_loop = """  state.components.forEach((c) => {
    try {
      drawComponent(c, energizedTags, activeTimers);
    } catch (err) {
      if (typeof setStatus === "function") {
        setStatus("Draw err [" + (c && c.type) + "]: " + (err && err.message ? err.message : err));
      }
    }
  });"""

assert old_loop in src, "Loop drawComponent tidak ditemukan"
src = src.replace(old_loop, new_loop, 1)

with open("simulator.js", "w", encoding="utf-8") as f:
    f.write(src)

print("Wrapper error drawComponent berhasil dipasang.")
