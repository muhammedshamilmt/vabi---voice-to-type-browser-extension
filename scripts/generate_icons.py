from pathlib import Path

from PIL import Image, ImageDraw


def scale(value, factor):
    return round(value * factor)


def rounded_rect(draw, box, radius, fill, factor):
    draw.rounded_rectangle(tuple(scale(v, factor) for v in box), radius=scale(radius, factor), fill=fill)


def line(draw, points, fill, width, factor):
    draw.line([(scale(x, factor), scale(y, factor)) for x, y in points], fill=fill, width=scale(width, factor))


def generate(size):
    factor = size / 128
    image = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)

    black = (0, 0, 0, 255)
    white = (255, 255, 255, 255)

    rounded_rect(draw, (0, 0, 128, 128), 28, black, factor)

    draw.pieslice(
        (scale(38, factor), scale(33, factor), scale(88, factor), scale(93, factor)),
        start=90,
        end=270,
        fill=white,
    )
    draw.rectangle((scale(60, factor), scale(33, factor), scale(67, factor), scale(93, factor)), fill=black)
    for y in (50, 61, 72):
        line(draw, [(38, y), (48, y)], black, 6, factor)

    doc = [
        (70, 34),
        (92, 34),
        (108, 50),
        (108, 90),
        (100, 98),
        (70, 98),
    ]
    draw.polygon([(scale(x, factor), scale(y, factor)) for x, y in doc], fill=white)
    line(draw, [(92, 34), (92, 48), (108, 52)], black, 5, factor)
    for y, x2 in ((64, 102), (75, 102), (86, 98)):
        line(draw, [(80, y), (x2, y)], black, 6, factor)

    draw.arc(
        (scale(29, factor), scale(47, factor), scale(89, factor), scale(107, factor)),
        start=90,
        end=180,
        fill=white,
        width=scale(8, factor),
    )
    line(draw, [(64, 98), (64, 115)], white, 8, factor)
    line(draw, [(51, 116), (78, 116)], white, 8, factor)

    return image


if __name__ == "__main__":
    assets = Path(__file__).resolve().parents[1] / "assets"
    for icon_size in (16, 32, 48, 128):
        generate(icon_size).save(assets / f"icon-{icon_size}.png")
    print("Generated vabi PNG icons.")
