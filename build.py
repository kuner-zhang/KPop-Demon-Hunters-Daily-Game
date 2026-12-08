"""
KPop Demon Hunters Daily — data builder.

Run this every time you change anything in data/ or assets/:

    python build.py

It reads:
    data/characters.csv      character attributes (character game + list of valid names)
    data/script.txt          the movie script (quote game)
    data/quote_hints.csv     hints for the quote game
    assets/songs/            audio files (song game)
    assets/pictures/<Name>/  pictures of each character (picture game)
    data/emojis.txt          emojis for each character (emoji game)
    assets/site/             website images: background, logo, home-page cards

and writes everything the website needs into data/generated.js.
"""

import csv
import json
import re
import sys
from pathlib import Path

# ---- Settings you might want to tweak -------------------------------------------------
MIN_QUOTE_WORDS = 4  # script lines shorter than this are never picked as the daily quote
MULTI_VALUE_SEPARATOR = "/"  # "Purple / Black" in characters.csv = two values
# ---------------------------------------------------------------------------------------

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
SONGS_DIR = ROOT / "assets" / "songs"
PICTURES_DIR = ROOT / "assets" / "pictures"
SITE_DIR = ROOT / "assets" / "site"
GAMES = ["character", "quote", "song", "picture", "emoji"]
EMOJIS_PER_DAY = 5  # keep in step with EMOJI_COUNT in js/emoji.js
# File names (without extension) recognised in assets/site/
SITE_IMAGE_NAMES = (
    ["background", "logo", "favicon"]
    + [f"card-{g}" for g in GAMES]
    + [f"background-{g}" for g in ["home"] + GAMES]
)
OUT = DATA / "generated.js"

AUDIO_EXT = {".mp3", ".wav", ".ogg", ".m4a", ".aac", ".flac", ".opus", ".webm"}
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".avif", ".bmp"}

warnings = []


def warn(msg):
    warnings.append(msg)


def read_text(path):
    raw = path.read_bytes()
    for enc in ("utf-8-sig", "cp1252"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="replace")


def read_csv(path):
    if not path.exists():
        warn(f"{path.relative_to(ROOT)} not found")
        return [], []
    rows = list(csv.reader(read_text(path).splitlines()))
    rows = [r for r in rows if any(c.strip() for c in r)]
    if not rows:
        return [], []
    header = [h.strip() for h in rows[0]]
    body = []
    for r in rows[1:]:
        r = [c.strip() for c in r] + [""] * (len(header) - len(r))
        body.append(r[: len(header)])
    return header, body


def split_values(value):
    return [v.strip() for v in value.split(MULTI_VALUE_SEPARATOR) if v.strip()]


# ---- Characters ------------------------------------------------------------------------
def build_characters():
    header, rows = read_csv(DATA / "characters.csv")
    if not header:
        return {"attributes": [], "list": []}, {}
    # First column is the name. Columns starting with "_" are hidden (not shown as boxes).
    attr_cols = [i for i, h in enumerate(header) if i > 0 and h and not h.startswith("_")]
    alias_col = next((i for i, h in enumerate(header) if h.lower() == "_script names"), None)

    chars, seen = [], set()
    lookup = {}  # lowercase name/alias -> canonical name
    for r in rows:
        name = r[0]
        if not name:
            continue
        if name.lower() in seen:
            warn(f"characters.csv: duplicate character '{name}' (keeping the first one)")
            continue
        seen.add(name.lower())
        chars.append({"name": name, "attrs": {header[i]: r[i] for i in attr_cols}})
        lookup[name.lower()] = name
        if alias_col is not None:
            for alias in split_values(r[alias_col]):
                lookup.setdefault(alias.lower(), name)
        for i in attr_cols:
            if not r[i]:
                warn(f"characters.csv: '{name}' has no value for '{header[i]}'")
    return {"attributes": [header[i] for i in attr_cols], "list": chars}, lookup


# ---- Script / quotes -------------------------------------------------------------------
LINE_RE = re.compile(r"^([^:#][^:]{0,59}):\s*(.+)$")
DIFFICULTY_RE = re.compile(r"^(.*?)\s*,\s*([ehb])$", re.IGNORECASE)


def build_quotes(lookup):
    path = DATA / "script.txt"
    if not path.exists():
        warn("data/script.txt not found")
        return []
    quotes, unknown, seen = [], {}, set()
    no_difficulty = 0
    for line in read_text(path).splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        m = LINE_RE.match(line)
        if not m:
            continue
        speaker, text = m.group(1).strip(), m.group(2)
        # "NAME, e: line" = easy, "NAME, h: line" = hard, "NAME, b: line" = either (never both on one day).
        # No difficulty = only used for the character-game clue.
        d = DIFFICULTY_RE.match(speaker)
        difficulty = None
        if d:
            speaker, difficulty = d.group(1).strip(), d.group(2).lower()
        text = re.sub(r"\([^)]*\)|\[[^\]]*\]", "", text)
        text = re.sub(r"\s+", " ", text).strip().strip('"').strip()
        if len(text.split()) < MIN_QUOTE_WORDS:
            continue
        canonical = lookup.get(speaker.lower())
        if not canonical:
            unknown[speaker] = unknown.get(speaker, 0) + 1
            continue
        key = (canonical, text.lower())
        if key in seen:
            continue
        seen.add(key)
        if not difficulty:
            no_difficulty += 1
        quotes.append({"speaker": canonical, "text": text, "difficulty": difficulty})
    if no_difficulty:
        warn(
            f"script.txt: {no_difficulty} line(s) have no ', e', ', h' or ', b' after the name — they're only "
            f"used for the character-game clue, not the quote game"
        )
    for diff, label in (("e", "easy"), ("h", "hard")):
        if not any(q["difficulty"] in (diff, "b") for q in quotes):
            warn(f"script.txt: no {label} lines yet (', {diff}:' or ', b:') — the {label} quote game will be empty")
    easy_pool = [q for q in quotes if q["difficulty"] in ("e", "b")]
    hard_pool = [q for q in quotes if q["difficulty"] in ("h", "b")]
    if len(easy_pool) == 1 and hard_pool == easy_pool:
        warn("script.txt: the only quote-game line is a ', b' line — it can't be both today's easy and hard quote, "
             "so the hard game will be empty. Add an ', e', ', h' or another ', b' line")
    for speaker, n in sorted(unknown.items(), key=lambda kv: -kv[1]):
        warn(
            f"script.txt: speaker '{speaker}' ({n} line(s)) doesn't match any character — "
            f"add them to characters.csv or to someone's _Script Names column"
        )
    return quotes


def build_hints(lookup):
    header, rows = read_csv(DATA / "quote_hints.csv")
    hints = {}
    for r in rows:
        if not r or not r[0]:
            continue
        canonical = lookup.get(r[0].lower())
        if not canonical:
            warn(f"quote_hints.csv: '{r[0]}' doesn't match any character")
            continue
        hints[canonical] = [r[1] if len(r) > 1 else "", r[2] if len(r) > 2 else ""]
    return hints


# ---- Songs -----------------------------------------------------------------------------
def song_title(stem):
    # "01 - Song Name" / "01. Song Name" / "1_Song Name" -> "Song Name"
    return re.sub(r"^\s*\d+\s*[-._)]*\s*", "", stem).strip() or stem


def build_songs():
    songs = []
    if SONGS_DIR.exists():
        for f in sorted(SONGS_DIR.iterdir()):
            if f.is_file() and f.suffix.lower() in AUDIO_EXT:
                songs.append({"title": song_title(f.stem), "file": f.relative_to(ROOT).as_posix()})
    titles = [s["title"].lower() for s in songs]
    for t in set(titles):
        if titles.count(t) > 1:
            warn(f"songs: more than one file is titled '{t}'")
    return songs


# ---- Pictures --------------------------------------------------------------------------
def build_pictures(lookup):
    pictures = {}
    if not PICTURES_DIR.exists():
        return pictures
    for folder in sorted(p for p in PICTURES_DIR.iterdir() if p.is_dir()):
        files = sorted(
            f.relative_to(ROOT).as_posix()
            for f in folder.iterdir()
            if f.is_file() and f.suffix.lower() in IMAGE_EXT
        )
        if not files:
            continue
        canonical = lookup.get(folder.name.lower())
        if not canonical:
            warn(f"pictures: folder '{folder.name}' doesn't match any character in characters.csv")
            canonical = folder.name
        pictures.setdefault(canonical, []).extend(files)
    return pictures


# ---- Emojis ----------------------------------------------------------------------------
def build_emojis(lookup):
    # The raw emoji text is passed through; the browser splits it into single emojis
    # (Python can't reliably split combined emojis like 🧙‍♀️ or 🏳️‍🌈 on its own).
    path = DATA / "emojis.txt"
    if not path.exists():
        warn("data/emojis.txt not found")
        return {}
    emojis = {}
    for line in read_text(path).splitlines():
        line = line.strip()
        if not line or line.startswith("#") or ":" not in line:
            continue
        name, text = (s.strip() for s in line.split(":", 1))
        canonical = lookup.get(name.lower())
        if not canonical:
            warn(f"emojis.txt: '{name}' doesn't match any character")
            continue
        text = re.sub(r"[\s,]+", " ", text).strip()
        if not text:
            continue
        emojis[canonical] = (emojis.get(canonical, "") + " " + text).strip()
    for name, text in emojis.items():
        # Rough count (spaces separate emojis); the browser does the exact split.
        n = len(text.split())
        if " " in text and n < EMOJIS_PER_DAY:
            warn(f"emojis.txt: '{name}' has only {n} emoji(s) — they'll get fewer than {EMOJIS_PER_DAY} clues")
    return emojis


# ---- Website images (background, logo, home-page cards) ----------------------------------
def build_site_images():
    images = {}
    if not SITE_DIR.exists():
        return images
    for f in sorted(SITE_DIR.iterdir()):
        if not (f.is_file() and f.suffix.lower() in IMAGE_EXT):
            continue
        key = f.stem.lower()
        if key not in SITE_IMAGE_NAMES:
            warn(
                f"site images: '{f.name}' isn't a recognised name, so it isn't used. "
                f"Use one of: {', '.join(SITE_IMAGE_NAMES)}"
            )
            continue
        if key in images:
            warn(f"site images: more than one '{key}' file — using {Path(images[key]).name}")
            continue
        images[key] = f.relative_to(ROOT).as_posix()
    return images


def main():
    characters, lookup = build_characters()
    quotes = build_quotes(lookup)
    data = {
        "characters": characters,
        "quotes": quotes,
        "hints": build_hints(lookup),
        "songs": build_songs(),
        "pictures": build_pictures(lookup),
        "emojis": build_emojis(lookup),
        "site": build_site_images(),
    }
    OUT.write_text(
        "// AUTO-GENERATED by build.py — do not edit by hand.\n"
        "// Edit the files in data/ and assets/, then run:  python build.py\n"
        "window.GAME_DATA = " + json.dumps(data, ensure_ascii=False, indent=1) + ";\n",
        encoding="utf-8",
    )
    print(f"Characters: {len(characters['list'])}  (boxes: {', '.join(characters['attributes']) or 'none'})")
    easy = sum(q["difficulty"] == "e" for q in quotes)
    hard = sum(q["difficulty"] == "h" for q in quotes)
    both = sum(q["difficulty"] == "b" for q in quotes)
    print(f"Quotes:     {len(quotes)}  (easy: {easy}, hard: {hard}, both: {both}, "
          f"clue-only: {len(quotes) - easy - hard - both})")
    print(f"Hints:      {len(data['hints'])} character(s)")
    print(f"Songs:      {len(data['songs'])}")
    print(f"Pictures:   {sum(len(v) for v in data['pictures'].values())} across {len(data['pictures'])} character(s)")
    print(f"Emojis:     {len(data['emojis'])} character(s)")
    print(f"Site images: {', '.join(data['site']) or 'none'}")
    if warnings:
        print(f"\n{len(warnings)} warning(s):")
        for w in warnings:
            print("  - " + w)
    print(f"\nWrote {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    sys.exit(main())
