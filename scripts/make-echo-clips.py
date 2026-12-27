"""Cuts Echo out of the videos in public/ and writes transparent, looping WebP clips.

Needs: pip install opencv-python pillow numpy
Run from the project root if the videos change: python scripts/make-echo-clips.py
"""
from concurrent.futures import ProcessPoolExecutor

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter


def ramp(value, low, high):
    return np.clip((value - low) / (high - low), 0, 1)


def cut_out(frame):
    """BGR frame to RGBA. The backdrop and dust are neutral or warm, and the fur is blue, so blue decides."""
    pixels = frame.astype(np.float32)
    blue, red = pixels[..., 0], pixels[..., 2]
    alpha = ramp(cv2.GaussianBlur(blue - red, (0, 0), 0.8), 14, 48)
    # The largest blue shape is Echo. Everything else is dust, floor or watermark.
    _, labels, stats, _ = cv2.connectedComponentsWithStats((alpha > 0.35).astype(np.uint8))
    body = (labels == 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])).astype(np.uint8)
    # Pale, lit fur has little blue in it, so beside the body brightness counts too.
    alpha = np.maximum(alpha, ramp(pixels.max(axis=2), 40, 105)) * cv2.dilate(body, np.ones((3, 3), np.uint8))
    # Eyes, brows and mouth are holes in the blue. A hole that only shows dark backdrop is a gap beside an arm.
    count, holes, stats, _ = cv2.connectedComponentsWithStats(1 - body, connectivity=4)
    brightness = pixels.max(axis=2)
    edge = set(np.unique(np.concatenate([holes[0], holes[-1], holes[:, 0], holes[:, -1]])))
    for index in range(1, count):
        if index in edge:
            continue
        hole = holes == index
        if stats[index, cv2.CC_STAT_AREA] < 30 or np.percentile(brightness[hole], 80) > 48:
            alpha[cv2.dilate(hole.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0] = 1
    # Undo the blend with the backdrop, so fur edges stay blue on a light page.
    safe = np.maximum(alpha, 0.05)[..., None]
    colour = np.clip((pixels - (1 - alpha[..., None]) * 22) / safe, 0, 255)
    return np.dstack([colour[..., ::-1], alpha * 255]).astype(np.uint8)


def read(path, picks):
    video = cv2.VideoCapture(path)
    wanted, frames, index = set(picks), {}, 0
    while index <= max(wanted):
        ok, frame = video.read()
        if not ok:
            break
        if index in wanted:
            frames[index] = cut_out(frame)
        index += 1
    return [frames[pick] for pick in picks]


SCALE = 3  # Draw the book large, then shrink it for smooth edges.
COVER, COVER_DARK, PAGE, PAGE_LINE = (221, 91, 0), (176, 70, 0), (250, 246, 238), (205, 196, 182)


def draw_book(size):
    """An open book seen from behind: two cover boards, a spine, and page tops above them."""
    width, height = size[0] * SCALE, size[1] * SCALE
    book = Image.new("RGBA", (width, height))
    draw = ImageDraw.Draw(book)
    middle, lift = width / 2, height * 0.07
    for side in (-1, 1):
        def at(x, y):
            # x runs from the spine (0) to the outer edge (1), which sits higher and nearer.
            return (middle + side * x * middle * 0.985, y * height + (1 - x) * lift)
        draw.polygon([at(0.02, 0.02), at(0.5, 0.0), at(0.95, 0.03), at(0.95, 0.5), at(0.02, 0.5)], fill=PAGE)
        for line in range(1, 5):
            y = 0.012 + line * 0.014
            draw.line([at(0.03, y + 0.012), at(0.5, y), at(0.95, y + 0.02)], fill=PAGE_LINE, width=2)
        draw.polygon([at(0, 0.1), at(1, 0.1), at(1, 0.93), at(0, 0.93)], fill=COVER)
        draw.line([at(0.09, 0.1), at(0.09, 0.93)], fill=COVER_DARK, width=4)
        frame = [at(0.17, 0.18), at(0.91, 0.18), at(0.91, 0.85), at(0.17, 0.85)]
        draw.line(frame + frame[:1], fill=(240, 150, 84), width=5)
    draw.rectangle([middle - width * 0.018, height * 0.1 + lift, middle + width * 0.018, height * 0.93 + lift], fill=COVER_DARK)
    # Light falls from above, as it does on Echo.
    shade = np.array(book).astype(np.float32)
    shade[..., :3] *= np.linspace(1.06, 0.78, height)[:, None, None]
    return Image.fromarray(np.clip(shade, 0, 255).astype(np.uint8)).resize(size, Image.LANCZOS)


def hold_book(rgba, book):
    """Puts the book between Echo's lowered hands, with the hands in front."""
    band = np.where(rgba[500:575, :, 3].max(axis=0) > 128)[0]
    left, right = int(band.min()), int(band.max())
    x, y = (left + right) // 2 - book.width // 2, 432
    echo = Image.fromarray(rgba)
    shadow = Image.new("RGBA", echo.size)
    shadow.paste((10, 40, 55, 120), (x + 6, y + 12), book.getchannel("A"))
    shadow = np.array(shadow.filter(ImageFilter.GaussianBlur(12)))
    shadow[..., 3] = np.minimum(shadow[..., 3], rgba[..., 3])
    result = echo.copy()
    result.alpha_composite(Image.fromarray(shadow))
    result.alpha_composite(book, (x, y))
    grip = Image.new("L", echo.size)
    draw = ImageDraw.Draw(grip)
    draw.rectangle([left - 10, 470, left + 58, 600], fill=255)
    draw.rectangle([right - 58, 470, right + 10, 600], fill=255)
    hands = rgba.copy()
    hands[..., 3] = (hands[..., 3].astype(np.float32) * np.array(grip.filter(ImageFilter.GaussianBlur(1.5))) / 255).astype(np.uint8)
    result.alpha_composite(Image.fromarray(hands))
    return np.array(result)


def save(name, frames, width, fps):
    """Crops to what moves, then writes public/<name>.webp and a still for people who prefer no motion."""
    seen = np.max([frame[..., 3] for frame in frames], axis=0) > 20
    rows, columns = np.where(seen.any(axis=1))[0], np.where(seen.any(axis=0))[0]
    box = (columns[0], rows[0], columns[-1] + 1, rows[-1] + 1)
    height = round(width * (box[3] - box[1]) / (box[2] - box[0]))
    images = [Image.fromarray(frame).crop(box).resize((width, height), Image.LANCZOS) for frame in frames]
    images[0].save(f"public/{name}-still.webp", quality=85, method=6)
    images[0].save(f"public/{name}.webp", save_all=True, append_images=images[1:], duration=round(1000 / fps), loop=0, quality=60, method=4)
    print(name, f"{width}x{height}", len(images), "frames")


def there_and_back(first, last, step=2):
    """The videos do not end where they begin. Playing back to the start hides the seam."""
    forward = list(range(first, last + 1, step))
    return forward + forward[-2:0:-1]


HELLO = "public/Echo_saying_hello.mp4"


def make_hello():
    # Starts at rest, raises the hand, waves, and settles again.
    path = there_and_back(0, 120)
    save("echo-hello", read(HELLO, path[60:] + path[:60]), 320, 12)


def make_thinking():
    save("echo-thinking", read("public/Echo_Thinking.mp4", there_and_back(0, 96)), 200, 12)


def make_book():
    book = draw_book((450, 200))
    save("echo-book", [hold_book(frame, book) for frame in read(HELLO, there_and_back(96, 156))], 320, 12)


if __name__ == "__main__":
    with ProcessPoolExecutor(3) as pool:
        for job in [pool.submit(make) for make in (make_hello, make_thinking, make_book)]:
            job.result()
