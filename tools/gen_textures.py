"""Generate all textures for CS 2 JAVA (PIL)."""
import math, random
from PIL import Image, ImageDraw, ImageFilter

random.seed(42)
TEX = "assets/textures"

def noise_img(size, base, var, blotches=0, blotch_var=20):
    img = Image.new("RGB", (size, size), base)
    px = img.load()
    for y in range(size):
        for x in range(size):
            n = random.randint(-var, var)
            r, g, b = base
            px[x, y] = (max(0, min(255, r + n)), max(0, min(255, g + n)), max(0, min(255, b + n)))
    if blotches:
        d = ImageDraw.Draw(img, "RGBA")
        for _ in range(blotches):
            cx, cy = random.randint(0, size), random.randint(0, size)
            rad = random.randint(10, 60)
            v = random.randint(-blotch_var, blotch_var)
            col = (max(0, min(255, base[0] + v)), max(0, min(255, base[1] + v)), max(0, min(255, base[2] + v)), 60)
            d.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], fill=col)
    return img

# --- sand (dust map ground/walls) ---
img = noise_img(256, (194, 164, 110), 22, blotches=40, blotch_var=28)
d = ImageDraw.Draw(img)
for _ in range(300):
    x, y = random.randint(0, 255), random.randint(0, 255)
    d.point((x, y), fill=(150, 120, 75))
img.save(f"{TEX}/sand.png")

# --- concrete ---
img = noise_img(256, (150, 148, 142), 16, blotches=25, blotch_var=18)
d = ImageDraw.Draw(img, "RGBA")
for _ in range(8):  # cracks
    x, y = random.randint(0, 255), random.randint(0, 255)
    pts = [(x, y)]
    for _ in range(6):
        x += random.randint(-25, 25); y += random.randint(-25, 25)
        pts.append((x, y))
    d.line(pts, fill=(90, 88, 84, 160), width=1)
img.save(f"{TEX}/concrete.png")

# --- brick wall ---
img = noise_img(256, (146, 96, 70), 14)
d = ImageDraw.Draw(img)
bh, bw = 32, 64
for row in range(8):
    off = (bw // 2) if row % 2 else 0
    for col in range(-1, 5):
        x0 = col * bw + off
        d.rectangle([x0, row * bh, x0 + bw - 2, row * bh + bh - 2], outline=(110, 70, 50), width=2)
img.save(f"{TEX}/brick.png")

# --- wooden crate ---
img = Image.new("RGB", (256, 256), (140, 100, 55))
d = ImageDraw.Draw(img)
for i in range(4):
    y = i * 64
    shade = random.randint(-18, 18)
    d.rectangle([0, y, 256, y + 62], fill=(140 + shade, 100 + shade, 55 + shade))
    d.line([(0, y + 62), (256, y + 62)], fill=(90, 62, 32), width=3)
for x in range(0, 256, 32):  # grain
    d.line([(x, 0), (x + random.randint(-6, 6), 256)], fill=(120, 84, 45), width=1)
d.rectangle([4, 4, 251, 251], outline=(80, 55, 28), width=10)
d.line([(4, 4), (251, 251)], fill=(80, 55, 28), width=6)
d.line([(251, 4), (4, 251)], fill=(80, 55, 28), width=6)
img.save(f"{TEX}/crate.png")

# --- metal (doors, containers) ---
img = noise_img(256, (96, 104, 112), 10, blotches=12, blotch_var=12)
d = ImageDraw.Draw(img)
for i in range(0, 256, 64):
    d.line([(i, 0), (i, 256)], fill=(60, 66, 72), width=3)
for x in (16, 80, 144, 208):
    for y in (16, 80, 144, 208):
        d.ellipse([x - 4, y - 4, x + 4, y + 4], fill=(70, 76, 84), outline=(45, 50, 56))
img.save(f"{TEX}/metal.png")

# --- floor tiles ---
img = noise_img(256, (120, 118, 110), 12)
d = ImageDraw.Draw(img)
for i in range(0, 257, 64):
    d.line([(i, 0), (i, 256)], fill=(80, 78, 72), width=3)
    d.line([(0, i), (256, i)], fill=(80, 78, 72), width=3)
img.save(f"{TEX}/floor.png")

# --- menu background: dusty skyline at sunset ---
W, H = 1280, 720
img = Image.new("RGB", (W, H))
d = ImageDraw.Draw(img)
for y in range(H):  # gradient sky
    t = y / H
    r = int(255 - 120 * t); g = int(170 - 70 * t); b = int(90 - 30 * t)
    d.line([(0, y), (W, y)], fill=(r, g, b))
# sun
d.ellipse([W - 380, 90, W - 180, 290], fill=(255, 220, 150))
# distant buildings silhouette
random.seed(7)
x = 0
while x < W:
    bw = random.randint(60, 160); bh = random.randint(120, 380)
    d.rectangle([x, H - bh, x + bw, H], fill=(70, 55, 45))
    # windows
    for wy in range(H - bh + 20, H - 20, 34):
        for wx in range(x + 12, x + bw - 12, 26):
            if random.random() < 0.4:
                d.rectangle([wx, wy, wx + 12, wy + 16], fill=(255, 190, 90))
    x += bw + random.randint(4, 20)
# ground haze
for y in range(H - 60, H):
    d.line([(0, y), (W, y)], fill=(60, 45, 35))
img = img.filter(ImageFilter.GaussianBlur(0.6))
img.save(f"{TEX}/menu_bg.png")

# --- scope overlay (black with transparent circle + crosshair) ---
S = 512
img = Image.new("RGBA", (S, S), (0, 0, 0, 255))
d = ImageDraw.Draw(img)
cx = cy = S // 2; R = 200
d.ellipse([cx - R, cy - R, cx + R, cy + R], fill=(0, 0, 0, 0))
d.line([(cx - R, cy), (cx + R, cy)], fill=(0, 0, 0, 255), width=2)
d.line([(cx, cy - R), (cx, cy + R)], fill=(0, 0, 0, 255), width=2)
d.ellipse([cx - 3, cy - 3, cx + 3, cy + 3], fill=(0, 0, 0, 255))
img.save(f"{TEX}/scope.png")

# --- icon ---
img = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
d.rounded_rectangle([8, 8, 247, 247], radius=36, fill=(20, 24, 30, 255), outline=(240, 170, 40, 255), width=8)
# crosshair
cx = cy = 128
d.ellipse([cx - 52, cy - 52, cx + 52, cy + 52], outline=(240, 170, 40, 255), width=10)
d.line([(cx - 78, cy), (cx - 30, cy)], fill=(240, 170, 40, 255), width=10)
d.line([(cx + 30, cy), (cx + 78, cy)], fill=(240, 170, 40, 255), width=10)
d.line([(cx, cy - 78), (cx, cy - 30)], fill=(240, 170, 40, 255), width=10)
d.line([(cx, cy + 30), (cx, cy + 78)], fill=(240, 170, 40, 255), width=10)
d.ellipse([cx - 6, cy - 6, cx + 6, cy + 6], fill=(255, 80, 60, 255))
img.save(f"{TEX}/icon.png")

print("textures done")
