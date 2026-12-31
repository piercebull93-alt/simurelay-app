from pathlib import Path
import re

js_path = Path.home() / "simurelay-app" / "simulator.js"
src = js_path.read_text(encoding="utf-8")

helpers_block = """function isAuxContact(typeOrComp) {
  const t = typeof typeOrComp === "string" ? typeOrComp : (typeOrComp && typeOrComp.type);
  return t === "NO" || t === "NC" || t === "TIMER_NO" || t === "TIMER_NC" || t === "SENSOR_NO";
}

function isPushButton(typeOrComp) {
  const t = typeof typeOrComp === "string" ? typeOrComp : (typeOrComp && typeOrComp.type);
  return t === "PB_NO" || t === "PB_NC";
}

function isTimerCoil(typeOrComp) {
  const t = typeof typeOrComp === "string" ? typeOrComp : (typeOrComp && typeOrComp.type);
  return t === "TIMER_TON" || t === "TIMER_TOFF";
}

function extractTag(label) {
  if (!label) return "";
  const clean = String(label).trim().toUpperCase().replace(/^-+/, "");
  const m = clean.match(/[A-Z]+\\d+/);
  return m ? m[0] : clean.split(/\\s+/)[0];
}"""

h_start = src.find("function isAuxContact(")
h_end = src.find("function formatOriginCode(")
if h_start != -1 and h_end != -1:
    src = src[:h_start] + helpers_block + "\n\n" + src[h_end:]

if "function isContactClosed(" in src:
    c_start = src.find("function isContactClosed(")
    c_end = src.find("\nfunction ", c_start + 1)
    if c_start != -1 and c_end != -1:
        new_closed = """function isContactClosed(comp, energizedTags, activeTimers) {
  if (!comp) return false;
  const tag = extractTag(comp.label);
  const t = String(comp.type || "");
  const isNC = t.includes("NC") || (String(comp.pinTop) === "1" && String(comp.pinBot) === "2");

  if (isPushButton(t)) {
    return isNC ? !comp.active : Boolean(comp.active);
  }
  if (t === "TIMER_NO" || t === "TIMER_NC") {
    const tDone = Boolean(tag && activeTimers && activeTimers.has(tag));
    return t === "TIMER_NC" ? !tDone : tDone;
  }
  if (isAuxContact(t) || comp.id === "K1_NO") {
    const kOn = Boolean(tag && energizedTags && energizedTags.has(tag));
    return isNC ? !kOn : kOn;
  }
  return !isNC;
}"""
        src = src[:c_start] + new_closed + src[c_end:]

idx_path = Path.home() / "simurelay-app" / "index.html"
if idx_path.exists():
    html = idx_path.read_text(encoding="utf-8")
    html = re.sub(
        r'(src=["\']\.?/simulator\.js)(\?[^"\']*)?(["\'])',
        lambda m: f"{m.group(1)}?v=20261124-0802{m.group(3)}",
        html,
    )
    idx_path.write_text(html, encoding="utf-8")

js_path.write_text(src, encoding="utf-8")
print("Signature helper & isContactClosed berhasil dirapikan.")
