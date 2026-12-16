with open("simulator.js", "r", encoding="utf-8") as f:
    src = f.read()

start_marker = '  } else if (c.type === "MOTOR_3P") {'
end_marker = '  } else if (c.type === "MOTOR_1P") {'

i_start = src.index(start_marker)
i_end = src.index(end_marker)

clean_motor_draw = """  } else if (c.type === "MOTOR_3P") {
    const r = Math.min(sw, sh) * 0.25;
    const mcy = sy + sh * 0.50;
    const lanes = [-14, 0, 14];
    const topNames = ["U1", "V1", "W1"];
    const botNames = ["U2", "V2", "W2"];

    const mode = c.motorMode || "AUTO";
    const isStar = c.energized && (mode === "STAR" || mode === "AUTO");
    const isDelta = c.energized && mode === "DELTA";

    ctx.save();
    ctx.font = `bold ${7.2 * zoom}px sans-serif`;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    lanes.forEach((dx, i) => {
      const lx = cx + dx * zoom;
      // Garis kaki terminal atas
      ctx.beginPath();
      ctx.moveTo(lx, topY);
      ctx.lineTo(lx, mcy - r);
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = Math.max(1.5, 1.8 * zoom);
      ctx.stroke();

      // Label U1, V1, W1 di sebelah kiri garis (tidak tertimpa kabel)
      ctx.fillStyle = "#e2e8f0";
      ctx.fillText(topNames[i], lx - 2.5 * zoom, topY + 7 * zoom);

      // Garis kaki terminal bawah
      ctx.beginPath();
      ctx.moveTo(lx, mcy + r);
      ctx.lineTo(lx, botY);
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = Math.max(1.5, 1.8 * zoom);
      ctx.stroke();

      // Label U2, V2, W2 di sebelah kiri garis (tidak tertimpa kabel)
      ctx.fillStyle = "#e2e8f0";
      ctx.fillText(botNames[i], lx - 2.5 * zoom, botY - 7 * zoom);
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
    ctx.lineWidth = Math.max(2, 2.4 * zoom);
    ctx.strokeStyle = strokeColor;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = labelColor;
    ctx.font = `bold ${8.5 * zoom}px sans-serif`;
    ctx.fillText("M 3~", cx, mcy - (isStar || isDelta ? 6.5 * zoom : 0));

    if (isDelta) {
      const s = 6 * zoom;
      const cySym = mcy + 4.5 * zoom;
      ctx.beginPath();
      ctx.moveTo(cx, cySym - s * 0.85);
      ctx.lineTo(cx - s, cySym + s * 0.75);
      ctx.lineTo(cx + s, cySym + s * 0.75);
      ctx.closePath();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(1.8, 2.2 * zoom);
      ctx.stroke();
    } else if (isStar) {
      const s = 5.5 * zoom;
      const cySym = mcy + 4.5 * zoom;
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

src = src[:i_start] + clean_motor_draw + src[i_end:]

with open("simulator.js", "w", encoding="utf-8") as f:
    f.write(src)

print("Label U1..W2 berhasil dirapikan.")
