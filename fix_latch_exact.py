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

if "function isContactClosed(" in src:
    c_start = src.find("function isContactClosed(")
    c_end = src.find("\nfunction ", c_start + 1)
    if c_start != -1 and c_end != -1:
        replacement_closed = """function isContactClosed(comp, energizedTags, activeTimers) {
  const tag = extractTag(comp.label);
  const tStr = String(comp.type || "").toUpperCase();

  if (tStr.includes("PB") || tStr.includes("PUSH") || tStr.includes("BTN")) {
    const isNC = tStr.includes("NC") || (String(comp.pinTop) === "1" && String(comp.pinBot) === "2");
    return isNC ? !comp.active : Boolean(comp.active);
  }

  if (tStr.includes("TIMER") || tStr.includes("TMR") || tStr.includes("TD")) {
    const isNC = tStr.includes("NC");
    const activeT = Boolean(tag && activeTimers && activeTimers.has(tag));
    return isNC ? !activeT : activeT;
  }

  if (tag || (String(comp.pinTop) === "13" && String(comp.pinBot) === "14")) {
    const isNC = tStr.includes("NC");
    const activeK = Boolean(tag && energizedTags && energizedTags.has(tag));
    return isNC ? !activeK : activeK;
  }

  return !tStr.includes("NC");
}"""
        src = src[:c_start] + replacement_closed + src[c_end:]

idx_path = Path.home() / "simurelay-app" / "index.html"
if idx_path.exists():
    html = idx_path.read_text(encoding="utf-8")
    html = re.sub(
        r'(src=["\']\.?/simulator\.js)(\?[^"\']*)?(["\'])',
        lambda m: f"{m.group(1)}?v=20261124-0754{m.group(3)}",
        html,
    )
    idx_path.write_text(html, encoding="utf-8")

js_path.write_text(src, encoding="utf-8")
print(f"Selesai update. extractTag diganti: {n_ext}x.")
