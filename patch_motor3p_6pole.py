with open("simulator.js", "r", encoding="utf-8") as f:
    src = f.read()

old_port = """    } else if (c.type === "MOTOR_3P") {
      _portPts = _lanes.map((lx) => [_dotX + lx * zoom, _dotTopY]);"""

new_port = """    } else if (c.type === "MOTOR_3P") {
      _portPts = [
        ..._lanes.map((lx) => [_dotX + lx * zoom, _dotTopY]),
        ..._lanes.map((lx) => [_dotX + lx * zoom, _dotBotY]),
      ];"""

assert old_port in src, "Blok _portPts MOTOR_3P tidak ditemukan"
src = src.replace(old_port, new_port, 1)

start_marker = '  } else if (c.type === "MOTOR_3P") {'
end_marker = '  } else if (c.type === "MOTOR_1P") {'

i_start = src.index(start_marker)
i_end = src.index(end_marker)

new_motor_draw = """  } else if (c.type === "MOTOR_3P") {
    const r = Math.min(sw, sh) * 0.30;
    const mcy = sy + sh * 0.50;
    const lanes = [-14, 0, 14];
    const topNames = ["U1", "V1", "W1"];
    const botNames = ["U2", "V2", "W2"];

    const mode = c.motorMode || "AUTO";
    const isStar = c.energized && (mode === "STAR" || mode === "AUTO");
    const isDelta = c.energized && mode === "DELTA";

    ctx.save();
    ctx.font = `${7.5 * zoom}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    lanes.forEach((dx, i) => {
      const lx = cx + dx * zoom;
      // Terminal atas U1, V1, W1
      ctx.beginPath();
      ctx.moveTo(lx, topY);
      ctx.lineTo(lx, mcy - r);
      ctx.stroke();
      ctx.fillStyle = "#dce6e1";
      ctx.fillText(topNames[i], lx, topY + 6 * zoom);

      // Terminal bawah U2, V2, W2
      ctx.beginPath();
      ctx.moveTo(lx, mcy + r);
      ctx.lineTo(lx, botY);
      ctx.stroke();
      ctx.fillStyle = "#dce6e1";
      ctx.fillText(botNames[i], lx, botY - 6 * zoom);
    });

    let fillColor = "#1e293b";
    let strokeColor = "#cbd5e1";
    let labelColor = "#e2e8f0";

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
    ctx.lineWidth = Math.max(2, 2.5 * zoom);
    ctx.strokeStyle = strokeColor;
    ctx.stroke();

    ctx.fillStyle = labelColor;
    ctx.font = `bold ${9 * zoom}px sans-serif`;
    ctx.fillText("M 3~", cx, mcy - 8 * zoom);

    if (isDelta) {
      // Simbol Segitiga (Delta) warna merah/putih
      const s = 7 * zoom;
      const cySym = mcy + 5 * zoom;
      ctx.beginPath();
      ctx.moveTo(cx, cySym - s * 0.85);
      ctx.lineTo(cx - s, cySym + s * 0.75);
      ctx.lineTo(cx + s, cySym + s * 0.75);
      ctx.closePath();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(1.8, 2.2 * zoom);
      ctx.stroke();
    } else if (isStar) {
      // Simbol Star (Y) warna kuning/gelap
      const s = 6.5 * zoom;
      const cySym = mcy + 5 * zoom;
      ctx.beginPath();
      ctx.moveTo(cx, cySym);
      ctx.lineTo(cx, cySym - s);
      ctx.moveTo(cx, cySym);
      ctx.lineTo(cx - s * 0.86, cySym + s * 0.5);
      ctx.moveTo(cx, cySym);
      ctx.lineTo(cx + s * 0.86, cySym + s * 0.5);
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = Math.max(1.8, 2.2 * zoom);
      ctx.stroke();
    }

    ctx.restore();
"""

src = src[:i_start] + new_motor_draw + src[i_end:]

with open("simulator.js", "w", encoding="utf-8") as f:
    f.write(src)

print("Patch MOTOR_3P 6-pole berhasil diterapkan.")
