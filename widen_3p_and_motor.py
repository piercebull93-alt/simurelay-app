with open("simulator.js", "r", encoding="utf-8") as f:
    src = f.read()

# 1. Perlebar THREE_P_LANES
old_lanes_const = "const THREE_P_LANES = [-14, 0, 14];"
new_lanes_const = "const THREE_P_LANES = [-26, 0, 26];"
assert old_lanes_const in src, "THREE_P_LANES tidak ditemukan"
src = src.replace(old_lanes_const, new_lanes_const, 1)

# 2. Perlebar array lanes di gambar komponen 3-fasa & port dots
src = src.replace("const lanes = [-14, 0, 14];", "const lanes = [-26, 0, 26];")
src = src.replace("const _lanes = [-14, 0, 14];", "const _lanes = [-26, 0, 14];".replace("0, 14", "0, 26"))

# 3. Perlebar garis hubung mekanis kontak MCB_3P, TOR_3P, CONTACTOR_3P
src = src.replace("ctx.moveTo(cx - 16 * zoom, linkY);\n    ctx.lineTo(cx + 16 * zoom, linkY);",
                  "ctx.moveTo(cx - 29 * zoom, linkY);\n    ctx.lineTo(cx + 29 * zoom, linkY);")

# 4. Sesuaikan detectLaneFromClick agar klik pada kutub kiri/tengah/kanan akurat
old_detect = """  if (dx < -7) return 0; // R
  if (dx > 7) return 2;  // T"""
new_detect = """  if (dx < -13) return 0; // R
  if (dx > 13) return 2;  // T"""
assert old_detect in src, "detectLaneFromClick tidak ditemukan"
src = src.replace(old_detect, new_detect, 1)

# 5. Perbesar & rapikan gambar MOTOR_3P (lingkaran lebih jelas + label U1..W2 & U2..W2 lega)
start_marker = '  } else if (c.type === "MOTOR_3P") {'
end_marker = '  } else if (c.type === "MOTOR_1P") {'
i_start = src.index(start_marker)
i_end = src.index(end_marker)

new_motor_block = """  } else if (c.type === "MOTOR_3P") {
    const r = Math.min(sw, sh) * 0.28;
    const mcy = sy + sh * 0.50;
    const lanes = [-26, 0, 26];
    const topNames = ["U1", "V1", "W1"];
    const botNames = ["U2", "V2", "W2"];

    const mode = c.motorMode || "AUTO";
    const isStar = c.energized && (mode === "STAR" || mode === "AUTO");
    const isDelta = c.energized && mode === "DELTA";

    ctx.save();
    ctx.font = `bold ${8.5 * zoom}px sans-serif`;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    lanes.forEach((dx, i) => {
      const lx = cx + dx * zoom;

      // Kaki atas ke lingkaran motor
      ctx.beginPath();
      ctx.moveTo(lx, topY);
      ctx.lineTo(lx, mcy - r);
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = Math.max(1.8, 2.2 * zoom);
      ctx.stroke();

      // Label U1, V1, W1 di sebelah kiri kutub atas
      ctx.fillStyle = "#f1f5f9";
      ctx.fillText(topNames[i], lx - 5.5 * zoom, topY + 8 * zoom);

      // Kaki bawah dari lingkaran motor ke kutub bawah
      ctx.beginPath();
      ctx.moveTo(lx, mcy + r);
      ctx.lineTo(lx, botY);
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = Math.max(1.8, 2.2 * zoom);
      ctx.stroke();

      // Label U2, V2, W2 di sebelah kiri kutub bawah
      ctx.fillStyle = "#f1f5f9";
      ctx.fillText(botNames[i], lx - 5.5 * zoom, botY - 8 * zoom);
    });

    let fillColor = "#1e293b";
    let strokeColor = "#e2e8f0";
    let labelColor = "#f8fafc";

    if (isDelta) {
      fillColor = "#ef4444";
      strokeColor = "#991b1b";
      labelColor = "#ffffff";
    } else if (isStar) {
      fillColor = "#facc15";
      strokeColor = "#ca8a04";
      labelColor = "#0f172a";
    }

    ctx.beginPath();
    ctx.arc(cx, mcy, r, 0, Math.PI * 2);
    ctx.fillStyle = fillColor;
    ctx.fill();
    ctx.lineWidth = Math.max(2.2, 2.6 * zoom);
    ctx.strokeStyle = strokeColor;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = labelColor;
    ctx.font = `bold ${9.5 * zoom}px sans-serif`;
    ctx.fillText("M 3~", cx, mcy - (isStar || isDelta ? 7 * zoom : 0));

    if (isDelta) {
      const s = 6.5 * zoom;
      const cySym = mcy + 5 * zoom;
      ctx.beginPath();
      ctx.moveTo(cx, cySym - s * 0.85);
      ctx.lineTo(cx - s, cySym + s * 0.75);
      ctx.lineTo(cx + s, cySym + s * 0.75);
      ctx.closePath();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(2, 2.4 * zoom);
      ctx.stroke();
    } else if (isStar) {
      const s = 6 * zoom;
      const cySym = mcy + 5 * zoom;
      ctx.beginPath();
      ctx.moveTo(cx, cySym);
      ctx.lineTo(cx, cySym - s);
      ctx.moveTo(cx, cySym);
      ctx.lineTo(cx - s * 0.86, cySym + s * 0.5);
      ctx.moveTo(cx, cySym);
      ctx.lineTo(cx + s * 0.86, cySym + s * 0.5);
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = Math.max(2, 2.4 * zoom);
      ctx.stroke();
    }

    ctx.restore();
"""

src = src[:i_start] + new_motor_block + src[i_end:]

with open("simulator.js", "w", encoding="utf-8") as f:
    f.write(src)

print("Lebar 3P & ukuran motor 6-pole berhasil diperbesar.")
