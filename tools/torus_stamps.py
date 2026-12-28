"""Rebuild the gallery's PNGs (Python 3, NumPy and Pillow).

    python3 tools/torus_stamps.py
    python3 tools/torus_stamps.py --check
    python3 tools/torus_stamps.py --survey /tmp/stamp-survey

The survey reconstructs the original 4,096-stamp study and makes color
contact sheets for the current gallery. The manifest records the offsets
needed to reproduce each board exactly.
"""

import argparse
import itertools
import json
import random
from math import isqrt
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

WEB = Path(__file__).resolve().parents[1] / 'web'
MANIFEST = WEB / 'src/data/torus-stamps.json'
SIZES = (127, 255, 511, 1023)
# Order used to seed the survey. These nine 127 boards reproduce the figures
# in https://mathoverflow.net/a/518453, down to the centered origin.
ORIGINALS = [
    'long-tailed-cross', 'four-square-t', 'five-square-zigzag', 'six-square-ring',
    'knight-moves-plus-center', 'triangular-windows', 'diamond-windows',
    'diamond-lattice', 'seven-square-staircase',
]


def stamp_power(cells, size, exponent):
    # In characteristic two, F^(2^j) dilates each stamp offset by 2^j.
    board = np.zeros((size, size), dtype=bool)
    board[size // 2, size // 2] = True
    for bit in range(exponent.bit_length()):
        if not (exponent & (1 << bit)):
            continue
        product = np.zeros_like(board)
        for x, y in cells:
            product ^= np.roll(board, (y << bit, x << bit), axis=(0, 1))
        board = product
    return board


def identity(cells, size):
    return stamp_power(cells, size, size)


def prime_divisors(n):
    for p in range(2, isqrt(n) + 1):
        if n % p == 0:
            yield p
            while n % p == 0:
                n //= p
    if n > 1:
        yield n


def verify_order(stamp, size):
    cells = stamp['cells']
    first = stamp_power(cells, size, 1)
    if not np.array_equal(first, stamp_power(cells, size, size + 1)):
        raise ValueError(f'{stamp["id"]} does not repeat after {size} rounds')
    # Every proper divisor of size divides size/p for at least one prime p.
    for p in prime_divisors(size):
        period = size // p
        if np.array_equal(first, stamp_power(cells, size, period + 1)):
            raise ValueError(f'{stamp["id"]} has order dividing {period} on the {size}-square board')


def independent_identity(cells, size):
    # A second calculation uses P[k+1] = F * P[k]^2, starting at 1. Squaring
    # doubles both coordinates. Index by the inverse of 2 to gather the result.
    board = np.zeros((size, size), dtype=bool)
    board[0, 0] = True
    half = (size + 1) // 2
    source = (np.arange(size) * half) % size
    for _ in range(size.bit_length()):
        squared = np.tile(board[np.ix_(source, source)], (2, 2))
        board.fill(False)
        for x, y in cells:
            top, left = (-y) % size, (-x) % size
            board ^= squared[top:top + size, left:left + size]
    centered = (np.arange(size) - size // 2) % size
    return board[np.ix_(centered, centered)]


def render(records, check):
    for stamp in records:
        directory = WEB / 'public/torus-stamps' / stamp['id']
        if not check:
            directory.mkdir(parents=True, exist_ok=True)
        for size in SIZES:
            path = directory / f'{size}.png'
            board = identity(stamp['cells'], size)
            count = int(board.sum())
            if check:
                with Image.open(path) as image:
                    if image.mode != '1' or not np.array_equal(~np.asarray(image), board):
                        raise ValueError(f'PNG differs from F^{size}: {path}')
                if stamp['counts'][str(size)] != count:
                    raise ValueError(f'Marked-square count differs: {path}')
                if not np.array_equal(board, independent_identity(stamp['cells'], size)):
                    raise ValueError(f'Independent identity calculation differs: {path}')
                verify_order(stamp, size)
            else:
                Image.fromarray(~board).save(path, optimize=True)
                stamp['counts'][str(size)] = count
    if not check:
        lines = [json.dumps(r, ensure_ascii=False) for r in records]
        MANIFEST.write_text('[\n  ' + ',\n  '.join(lines) + '\n]\n')
    total = len(records) * len(SIZES)
    if check:
        print(f'Verified {total} identity boards and their exact group orders.')
    else:
        print(f'Rendered {total} identity boards.')


def fingerprint(cells):
    # Remove translations, quarter turns and reflections before admitting a
    # candidate. The display keeps the stamp in its original orientation.
    forms = []
    for sx, sy, swap in itertools.product((-1, 1), (-1, 1), (False, True)):
        points = [(sx * (y if swap else x), sy * (x if swap else y)) for x, y in cells]
        left = min(x for x, y in points)
        top = min(y for x, y in points)
        forms.append(tuple(sorted((x - left, y - top) for x, y in points)))
    return min(forms)


def candidates(records):
    rng = random.Random(518453)
    named = {r['id']: tuple(map(tuple, r['cells'])) for r in records}
    stamps = [named[key] for key in ORIGINALS]
    seen = {fingerprint(stamp) for stamp in stamps}
    unit_grid = list(itertools.product(range(-1, 2), repeat=2))
    cardinal = ((1, 0), (-1, 0), (0, 1), (0, -1))
    while len(stamps) < 4096:
        family = rng.randrange(8)
        radius = rng.choice((2, 3, 4))
        points = set()
        if family == 0:
            grid = list(itertools.product(range(-radius, radius + 1), repeat=2))
            points.update(rng.sample(grid, rng.randint(4, 11)))
        elif family in (1, 2, 3):
            for _ in range(rng.randint(2, 5)):
                x, y = rng.randint(-radius, radius), rng.randint(-radius, radius)
                if family == 1:
                    points.update(((x, y), (-x, y)))
                elif family == 2:
                    points.update(((x, y), (-y, x), (-x, -y), (y, -x)))
                else:
                    for sx, sy in itertools.product((-1, 1), repeat=2):
                        points.update(((sx * x, sy * y), (sx * y, sy * x)))
        elif family == 4:  # Grow a connected polyomino.
            points.add((0, 0))
            for _ in range(rng.randint(4, 18)):
                x, y = rng.choice(sorted(points))
                dx, dy = rng.choice(cardinal)
                points.add((x + dx, y + dy))
        elif family == 5:  # Mark cells along the arms of a cross.
            for dx, dy in cardinal:
                for k in rng.sample(range(1, radius + 2), rng.choice((1, 1, 2))):
                    points.add((dx * k, dy * k))
        elif family == 6:  # Sample an oblique lattice.
            a, b = rng.choice(((1, 1), (1, 2), (2, 1), (2, 3), (3, 1)))
            c, d = rng.choice(((-1, 1), (-2, 1), (0, 1), (-1, 2), (1, 0)))
            for u, v in rng.sample(unit_grid, rng.randint(3, 7)):
                points.add((u * a + v * c, u * b + v * d))
        else:  # Overprint translated copies of a smaller motif.
            motif = rng.sample(unit_grid, rng.randint(2, 5))
            grid = list(itertools.product(range(-2, 3), repeat=2))
            for ox, oy in rng.sample(grid, rng.randint(2, 4)):
                points.symmetric_difference_update((x + ox, y + oy) for x, y in motif)
        if rng.random() < .42 and family != 7:
            points.add((0, 0))
        if 3 <= len(points) <= 21:
            key = fingerprint(points)
            if key not in seen:
                seen.add(key)
                stamps.append(tuple(sorted(points)))
    return stamps


def orientations(board):
    for matrix in (board, board.T):
        for rows in (matrix, matrix[::-1]):
            yield rows
            yield rows[:, ::-1]


def features(board):
    # Coarse ink coverage distinguishes open shapes. Shift distances distinguish
    # stripes and edges. Reflection distances capture symmetry.
    offsets = ((1, 0), (0, 1), (1, 1), (1, -1), (4, 0), (0, 4), (4, 4), (4, -4))
    result = []
    for view in orientations(board):
        image = Image.fromarray(view.astype('uint8') * 255)
        coarse = np.array(image.resize((8, 8), Image.Resampling.BOX), float) / 255
        edges = [np.mean(view != np.roll(view, (dy, dx), axis=(0, 1))) for dx, dy in offsets]
        reflections = [np.mean(view != v) for v in (view[::-1], view[:, ::-1], view.T, view[::-1, ::-1])]
        result.append(np.r_[coarse.ravel(), 2 * board.mean(), np.array(edges) * 2, np.array(reflections) * 1.4])
    return np.array(result, dtype=np.float32)


def shortlist(ids, descriptors, limit):
    # Each step adds the board farthest from the sample in its closest orientation.
    chosen = list(range(len(ORIGINALS)))
    nearest = np.full(len(ids), np.inf)
    for _ in range(len(chosen), limit):
        compare = chosen if len(chosen) == len(ORIGINALS) else chosen[-1:]
        for i in compare:
            diff = descriptors - descriptors[i, 0]
            nearest = np.minimum(nearest, (diff * diff).sum(axis=2).min(axis=1))
            nearest[i] = -1
        chosen.append(int(nearest.argmax()))
    return [ids[i] for i in chosen]


def contact_sheets(path, label, stamps, indices):
    for start in range(0, len(indices), 48):
        sheet = Image.new('RGB', (8 * 147, 6 * 158), '#f3f3ee')
        draw = ImageDraw.Draw(sheet)
        for slot, index in enumerate(indices[start:start + 48]):
            x, y = (slot % 8) * 147 + 9, (slot // 8) * 158 + 5
            board = identity(stamps[index], 127)
            sheet.paste(Image.fromarray(~board).convert('RGB'), (x, y + 18))
            draw.text((x, y), str(index), fill='black')
        sheet.save(path / f'{label}-{start // 48 + 1}.png')


def color_gallery(records, directory):
    # Match stamp-colors.ts. Color records how many hits the last press made.
    inks = np.array([[21, 22, 73], [43, 75, 218], [0, 158, 137],
                     [240, 74, 36], [173, 16, 86]], dtype=np.uint8)
    gallery = [r for r in records if r["id"] != "diamond-lattice"]
    for start in range(0, len(gallery), 40):
        sheet = Image.new("RGB", (8 * 144, 5 * 160), "white")
        draw = ImageDraw.Draw(sheet)
        for i, stamp in enumerate(gallery[start:start + 40]):
            previous = stamp_power(stamp["cells"], 127, 126)
            hits = np.zeros_like(previous, dtype=np.uint8)
            for x, y in stamp["cells"]:
                hits += np.roll(previous, (y, x), axis=(0, 1))
            pixels = inks[np.minimum(hits // 2, len(inks) - 1)]
            pixels[hits % 2 == 0] = 255
            x, y = (i % 8) * 144 + 8, (i // 8) * 160 + 6
            sheet.paste(Image.fromarray(pixels), (x, y))
            draw.text((x, y + 130), stamp["name"], fill="black")
        sheet.save(directory / f"color-{start // 40 + 1}.png")


def survey(records, directory):
    stamps = candidates(records)
    signatures = set()
    ids, descriptors, sym_ids, sym_features = [], [], [], []
    for i, cells in enumerate(stamps):
        board = identity(cells, 127)
        coverage = board.mean()
        signature = min(np.packbits(v).tobytes() for v in orientations(board))
        descriptor = None
        if (i < len(ORIGINALS) or .025 < coverage < .83) and signature not in signatures:
            signatures.add(signature)
            descriptor = features(board)
            descriptors.append(descriptor)
            ids.append(i)
        if i >= len(ORIGINALS) and .1 < coverage < .90:
            symmetric = (np.array_equal(board, board.T) or np.array_equal(board, board[::-1, ::-1])
                         or (np.array_equal(board, board[::-1]) and np.array_equal(board, board[:, ::-1])))
            if symmetric and np.max(np.abs(board.mean(axis=0) - .5)) >= .11:
                sym_ids.append(i)
                sym_features.append(descriptor if descriptor is not None else features(board))
    directory.mkdir(parents=True, exist_ok=True)
    broad = shortlist(ids, np.array(descriptors), 240)
    symmetric = shortlist(sym_ids, np.array(sym_features), 120)
    contact_sheets(directory, 'survey', stamps, broad)
    contact_sheets(directory, 'symmetry', stamps, symmetric)
    chosen = [stamps.index(tuple(map(tuple, r['cells']))) for r in records]
    if not set(chosen) <= set(broad + symmetric):
        raise ValueError('Gallery includes a stamp outside the survey shortlists')
    contact_sheets(directory, 'gallery', stamps, chosen)
    print(f'Screened {len(stamps)} distinct stamps. {len(ids)} boards passed the density and duplicate filters.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--check', action='store_true', help='Verify all PNGs, counts and group orders without writing.')
    group.add_argument('--survey', type=Path, metavar='DIR', help='Reconstruct the selection sheets.')
    args = parser.parse_args()
    records = json.loads(MANIFEST.read_text())
    if args.survey:
        survey(json.loads(MANIFEST.with_name("torus-stamps-2026-12-07.json").read_text()), args.survey)
        color_gallery(records, args.survey)
    else:
        render(records, args.check)
