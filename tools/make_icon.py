"""Generate the extension icon (no external assets)."""
from PIL import Image, ImageDraw

S = 1024


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def rounded_mask(size, radius):
    mask = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=255)
    return mask


def sparkle(draw, cx, cy, r, color):
    # four-point star
    pts = [
        (cx, cy - r),
        (cx + r * 0.22, cy - r * 0.22),
        (cx + r, cy),
        (cx + r * 0.22, cy + r * 0.22),
        (cx, cy + r),
        (cx - r * 0.22, cy + r * 0.22),
        (cx - r, cy),
        (cx - r * 0.22, cy - r * 0.22),
    ]
    draw.polygon(pts, fill=color)


img = Image.new("RGBA", (S, S), (0, 0, 0, 0))

# vertical gradient: deep blue -> violet
grad = Image.new("RGB", (1, S))
top = (37, 99, 235)
bot = (109, 40, 217)
for y in range(S):
    grad.putpixel((0, y), lerp(top, bot, y / (S - 1)))
grad = grad.resize((S, S))

mask = rounded_mask(S, int(S * 0.23))
img.paste(grad, (0, 0), mask)

d = ImageDraw.Draw(img)

# three text bars, middle one highlighted
bar_x = int(S * 0.20)
bar_h = int(S * 0.075)
r = bar_h // 2
bars = [
    (int(S * 0.38), int(S * 0.58), (255, 255, 255, 235)),
    (int(S * 0.52), int(S * 0.42), (251, 191, 36, 255)),
    (int(S * 0.66), int(S * 0.50), (255, 255, 255, 175)),
]
for cy, width, color in bars:
    d.rounded_rectangle(
        [bar_x, cy - bar_h // 2, bar_x + width, cy + bar_h // 2],
        radius=r,
        fill=color,
    )

# sparkle at top-right
sparkle(d, int(S * 0.75), int(S * 0.24), int(S * 0.10), (255, 255, 255, 255))

for size in (16, 32, 48, 128):
    img.resize((size, size), Image.LANCZOS).save(f"images/icon{size}.png")
    print("wrote", f"images/icon{size}.png")
