from PIL import Image, ImageChops, ImageDraw
import json
import math
import os
import sys


def ink_bounds(image, box):
    crop = image.crop(box)
    mask = Image.new("L", crop.size)
    mask.putdata([
        255 if red > 70 and blue > 70 and green < min(red, blue) * 0.5 else 0
        for red, green, blue in crop.getdata()
    ])
    return mask.getbbox()


def compare_labels(native, texture, labels, scale_x, scale_y, fixture):
    comparisons = []
    for label in labels:
        rect = label["rect"]
        box = (
            max(0, int((rect["x"] - 4) * scale_x)),
            max(0, int((rect["y"] - 4) * scale_y)),
            min(texture.width, math.ceil((rect["right"] + 4) * scale_x)),
            min(texture.height, math.ceil((rect["bottom"] + 4) * scale_y)),
        )
        if box[2] <= box[0] or box[3] <= box[1]:
            continue
        native_ink = ink_bounds(native, box)
        texture_ink = ink_bounds(texture, box)
        if native_ink is None and texture_ink is None:
            continue
        assert native_ink is not None and texture_ink is not None, (
            fixture, label["text"], "Missing text"
        )
        error = max(
            abs(native_ink[i] - texture_ink[i]) / (scale_x if i % 2 == 0 else scale_y)
            for i in range(4)
        )
        assert error <= 1.5, (fixture, label["text"], native_ink, texture_ink, error)
        comparisons.append({
            "text": label["text"],
            "maxInkBoundsDifferenceCSSPixels": error,
        })
    return comparisons


def contact_sheet(native, texture):
    difference = ImageChops.difference(native, texture).point(lambda v: min(255, v * 4))
    sheet = Image.new("RGB", (texture.width * 3, texture.height + 32), "#101012")
    for i, (title, image) in enumerate([
        ("Native graph", native),
        ("Shader source", texture),
        ("Difference x4", difference),
    ]):
        sheet.paste(image, (i * texture.width, 32))
        ImageDraw.Draw(sheet).text((i * texture.width + 8, 8), title, fill="white")
    return sheet


folder = sys.argv[1]
results = []
for prefix in sys.argv[2:]:
    with open(os.path.join(folder, prefix + ".json"), encoding="utf8") as source:
        report = json.load(source)
    for variant, key in [("", "before"), ("-wrapped", "wrapped")]:
        fixture = prefix + variant
        native = Image.open(os.path.join(folder, fixture + "-native.png")).convert("RGB")
        texture = Image.open(os.path.join(folder, fixture + "-texture.png")).convert("RGB")
        width, height = report[key]["size"]
        scale_x, scale_y = texture.width / width, texture.height / height
        native = native.resize(texture.size, Image.Resampling.LANCZOS)
        comparisons = compare_labels(
            native, texture, report[key]["labels"], scale_x, scale_y, fixture
        )
        contact_sheet(native, texture).save(os.path.join(folder, fixture + "-comparison.png"))
        results.append({"fixture": fixture, "labels": comparisons})

with open(os.path.join(folder, "label-comparison.json"), "w", encoding="utf8") as destination:
    json.dump(results, destination, indent=2)
print("PASS Native and shader-source text bounds agree within 1.5 CSS pixels for all visible labels")
