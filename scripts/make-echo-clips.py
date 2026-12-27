"""Cuts Echo out of the videos in public/ and writes transparent, looping WebP clips.

Needs: pip install opencv-python pillow numpy
Run from the project root if the videos change: python scripts/make-echo-clips.py
To remake only some of them, name them: python scripts/make-echo-clips.py reading
"""
import sys
from concurrent.futures import ProcessPoolExecutor

import cv2
import numpy as np
from PIL import Image


def ramp(value, low, high):
    return np.clip((value - low) / (high - low), 0, 1)


def inside(body):
    """The solid part of a seated Echo. Nothing shows through him there, so dark spots are pupils or shade, not gaps."""
    edge = 60  # Room around the frame, or closing would smear Echo's feet down to its bottom row.
    closed = cv2.copyMakeBorder(body, edge, edge, edge, edge, cv2.BORDER_CONSTANT)
    closed = cv2.morphologyEx(closed, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (61, 61)))
    closed = closed[edge:-edge, edge:-edge]
    solid = body.copy()
    solid[450:] = closed[450:]  # Below the book's top edge, shade joins up with the backdrop.
    outline, _ = cv2.findContours(solid, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    filled = cv2.drawContours(np.zeros_like(body), outline, -1, 1, cv2.FILLED)
    return cv2.GaussianBlur(cv2.erode(filled, np.ones((5, 5), np.uint8)).astype(np.float32), (0, 0), 1)


def cut_out(frame, book):
    """BGR frame to RGBA. The backdrop and dust are neutral or warm, and the fur is blue, so blue decides."""
    pixels = frame.astype(np.float32)
    blue, red = pixels[..., 0], pixels[..., 2]
    alpha = ramp(cv2.GaussianBlur(blue - red, (0, 0), 0.8), 14, 48)
    if book:
        # The book is red, so there red counts as well.
        alpha = np.maximum(alpha, ramp(cv2.GaussianBlur(red - blue, (0, 0), 0.8), 20, 55))
    # The largest shape is Echo. Everything else is dust, floor or watermark.
    _, labels, stats, _ = cv2.connectedComponentsWithStats((alpha > 0.35).astype(np.uint8))
    body = (labels == 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])).astype(np.uint8)
    if book:
        # Shade can part the feet and the book from the rest.
        body = np.isin(labels, 1 + np.where(stats[1:, cv2.CC_STAT_AREA] > 1500)[0]).astype(np.uint8)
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
    if book:
        alpha = np.maximum(alpha, inside(body))
    # Undo the blend with the backdrop, so fur edges stay blue on a light page.
    safe = np.maximum(alpha, 0.05)[..., None]
    colour = np.clip((pixels - (1 - alpha[..., None]) * 22) / safe, 0, 255)
    return np.dstack([colour[..., ::-1], alpha * 255]).astype(np.uint8)


def read(path, picks, book=False):
    video = cv2.VideoCapture(path)
    wanted, frames, index = set(picks), {}, 0
    while index <= max(wanted):
        ok, frame = video.read()
        if not ok:
            break
        if index in wanted:
            frames[index] = cut_out(frame, book)
        index += 1
    return [frames[pick] for pick in picks]


def save(name, frames, width, fps, quality=60):
    """Crops to what moves, then writes public/<name>.webp and a still for people who prefer no motion."""
    seen = np.max([frame[..., 3] for frame in frames], axis=0) > 20
    rows, columns = np.where(seen.any(axis=1))[0], np.where(seen.any(axis=0))[0]
    box = (columns[0], rows[0], columns[-1] + 1, rows[-1] + 1)
    height = round(width * (box[3] - box[1]) / (box[2] - box[0]))
    images = [Image.fromarray(frame).crop(box).resize((width, height), Image.LANCZOS) for frame in frames]
    images[0].save(f"public/{name}-still.webp", quality=85, method=6)
    images[0].save(f"public/{name}.webp", save_all=True, append_images=images[1:], duration=round(1000 / fps), loop=0, quality=quality, method=4)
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


def make_reading():
    # Frame 210 matches frame 30, so this one loops forwards and the pages never turn back.
    save("echo-reading", read("public/Echo_Reading.mp4", range(30, 210, 2), book=True), 320, 12, quality=45)


if __name__ == "__main__":
    makers = {"hello": make_hello, "thinking": make_thinking, "reading": make_reading}
    with ProcessPoolExecutor(3) as pool:
        for job in [pool.submit(make) for make in [makers[name] for name in sys.argv[1:] or makers]]:
            job.result()
