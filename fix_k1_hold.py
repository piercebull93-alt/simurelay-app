from pathlib import Path
import re

js_path = Path.home() / "simurelay-app" / "simulator.js"
src = js_path.read_text(encoding="utf-8")

norm_extract = """function extractTag(label) {
  if (!label) return "";
  const clean = String(label).trim().toUpperCase().replace(/^-+/, "");
  const m = clean.match(/[A-Z]+\\d+/);
  return m ? m[0] : clean.split(/\\s+/)[0];
}"""

src, n_ext = re.subn(
    r"function extractTag\s*\([^)]*\)\s*\{[\s\S]*?\n\}",
    lambda _: norm_extract,
    src,
    count=1,
)

# Pastikan isContactClosed membaca energizedTags secara konsisten
if "function isContactClosed(" in src:
    c_start = src.find("function isContactClosed(")
    c_end = src.find("\nfunction ", c_start + 1)
    if c_start != -1 and c_end != -1:
        new_is_closed = """function isContactClosed(comp, energizedTags, activeTimers) {
  const tag = extractTag(comp.label);
  const typeUpper = String(comp.type || "").toUpperCase();
  const isNC = typeUpper.includes("NC") || (String(comp.pinTop) === "1" && String(comp.pinBot) === "2");

  if (typeUpper.startsWith("PB") || typeUpper.includes("PUSH")) {
    return isNC ? !comp.active : Boolean(comp.active);
  }

  if (typeUpper.includes("TIMER") || typeUpper.includes("TMR")) {
    const tActive = Boolean(tag && activeTimers && activeTimers.has(tag));
    return isNC ? !tActive : tActive;
  }

  const kActive = Boolean(tag && energizedTags && energizedTags.has(tag));
  return isNC ? !kActive : kActive;
}"""
        src = src[:c_start] + new_is_closed + src[c_end:]

# Update versi query string di index.html
idx_path = Path.home() / "simurelay-app" / "index.html"
if idx_path.exists():
    html = idx_path.read_text(encoding="utf-8")
    html = re.sub(
        r'(src=["\']\.?/simulator\.js)(\?[^"\']*)?(["\'])',
        lambda m: f"{m.group(1)}?v=20261124-0757{m.group(3)}",
        html,
    )
    idx_path.write_text(html, encoding="utf-8")

js_path.write_text(src, encoding="utf-8")
print(f"Selesai update fix_k1_hold.py (extractTag diganti: {n_ext}x).")
