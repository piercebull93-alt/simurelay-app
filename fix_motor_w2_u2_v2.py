with open("simulator.js", "r", encoding="utf-8") as f:
    src = f.read()

old_bot_names = '    const botNames = ["U2", "V2", "W2"];'
new_bot_names = '    const botNames = ["W2", "U2", "V2"];'
assert old_bot_names in src, "botNames tidak ditemukan"
src = src.replace(old_bot_names, new_bot_names, 1)

# Beri sedikit ruang geser label agar tidak mepet titik pin/kabel
src = src.replace("lx - 5.5 * zoom, topY + 8 * zoom", "lx - 7 * zoom, topY + 9 * zoom")
src = src.replace("lx - 5.5 * zoom, botY - 8 * zoom", "lx - 7 * zoom, botY - 9 * zoom")

with open("simulator.js", "w", encoding="utf-8") as f:
    f.write(src)

print("Urutan kutub bawah diubah menjadi W2, U2, V2.")
