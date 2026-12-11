# KPop Demon Hunters Daily

Five daily guessing games for *KPop Demon Hunters*. Everyone gets the same puzzles on the same day (based on the player's local date), and progress is saved in the browser.

| Game | Page | What you need to add |
|---|---|---|
| Character | `character.html` | `data/characters.csv` |
| Who Said It? | `quote.html` | `data/script.txt` (+ hints in `data/quote_hints.csv`) |
| Song | `song.html` | audio files in `assets/songs/` |
| Picture | `picture.html` | images in `assets/pictures/<Character Name>/` |
| Emoji | `emoji.html` | `data/emojis.txt` |

## After every change: run the build

```powershell
python build.py
```

This reads everything below and writes `data/generated.js`, which the site loads. It also prints warnings (e.g. a script speaker that doesn't match any character). Then open `index.html` in a browser, or push to GitHub Pages.

### No repeats

Each game avoids showing the same answer again too soon: within any run of *x* days in a row you never get the same one twice, where *x* is how many options that game has (characters, characters with pictures, characters with emojis, easy lines, hard lines). Each of those games goes through its options in one fixed, shuffled order and starts over. The song game uses *x* = 10 instead, so with more than 10 songs its order still reshuffles each time round. With fewer than 10 songs a repeat within 10 days can't be avoided, so every song plays once before any comes back.

Adding or removing options (a character, a script line, a song…) makes a new order from that day on, so a repeat can happen right around the change.

Add `?date=YYYY-MM-DD` to a page's URL to preview another day.

### Infinite mode

Every page has a **Daily | Infinite** switch under its title (it adds `?mode=infinite` to the URL). In Infinite mode each game picks at random, with no repeat rules. **New one ↻** gives a fresh one, whether you've finished or want to skip. Progress isn't saved and there's no share button, and links keep you in Infinite mode until you switch back. Daily progress is never touched.

### Stats

Each game page has a **📊 Stats** button: games played, win %, current and best streak, a chart of how many guesses the wins took, and a list of every previous day (date, answer, result). Only daily games count. Stats are saved in the player's own browser (like progress), so they don't carry over to another device or browser. The code is in the Stats section of `js/common.js`.

---

## `data/characters.csv` — characters and their boxes

Open it in Excel, Google Sheets, or a text editor.

```csv
Name,Species,Group,Role,Gender,_Script Names
Rumi,Half-demon,HUNTR/X,Hunter / Idol,Female,RUMI
Jinu,Demon,Saja Boys,Demon / Idol,Male,JINU
```

The file starts with 14 characters and four boxes (Species, Group, Role, Gender). These are starter values: check them and add more columns (hair colour, weapon, first scene…) to make the game harder.

- **First column** is the character's name. This list is the set of valid guesses for every game.
- **Every other column is one box** in the character game, shown in this order. Add, remove, or rename columns freely.
- **Multiple values**: separate them with `/`, e.g. `Hunter / Idol`.
  - Green = exactly the same values. Yellow = at least one value shared (Idol vs Hunter / Idol). Red = nothing shared.
- **Hidden columns** start with `_` and aren't shown as boxes.
  - `_Script Names`: other names this character goes by in the script, separated by `/` (e.g. `ABBY / ABBY SAJA`). Case doesn't matter.
- If you save from Excel, use **CSV UTF-8**.
- **Clue**: after 3 wrong guesses, the character game shows a random line from `script.txt` said by today's character (never the same line as today's "Who Said It?" quote, if they have others). Change `CLUE_AFTER` in `js/character.js` to adjust.

## `data/script.txt` — the movie script

It currently holds placeholder lines; replace them with lines from the movie.

One spoken line per line, as `NAME, difficulty: quote`, where difficulty is `e` (easy), `h` (hard) or `b` (both):

```
RUMI, e: an easy, well-known line
CELINE, h: a harder, more obscure line
JINU, b: a line that can be used for either difficulty
```

- The quote game has an **Easy / Hard toggle**. Each difficulty gets its own quote every day, and each is tracked separately. Easy picks from `e` and `b` lines; Hard picks from `h` and `b` lines.
- A `b` line can turn up in either difficulty, but never as both the easy and the hard quote on the same day.
- Tip: keep the number of easy lines (`e` + `b`) and hard lines (`h` + `b`) **both even** (or sharing any other factor). The game can then always keep `b` lines from landing on the same day and still keep the no-repeat rule. If the two counts share no factor (say 31 and 40), it sometimes can't. On those days Hard shows a stand-in line, and that line can repeat within Hard's window (about 2% of days with counts like those).
- A line with no difficulty (`RUMI: ...`) isn't used in the quote game, but can still be the character-game clue.
- The name (before the `, e` / `, h` / `, b`) is the speaker. It must match a name in `characters.csv`, or one of that character's `_Script Names`.
- Lines without `SPEAKER:` (scene headings, stage directions) are ignored.
- `(parentheticals)` and `[brackets]` inside a line are removed.
- Lines with fewer than 4 words are never chosen as the quote (change `MIN_QUOTE_WORDS` in `build.py`).
- If a line runs over several lines in your script, join it onto one line.

## `data/quote_hints.csv` — quote game hints

```csv
Character,Hint 1,Hint 2
Rumi,Shown after 4 wrong guesses,Shown after 6 wrong guesses
```

Hints are per character (the person who said today's quote). Characters with no row show "No hint written yet."

## `assets/songs/` — the soundtrack

Drop in `.mp3` / `.m4a` / `.ogg` / `.wav` files (the folder starts empty). The song title is the file name with any leading track number removed, so `03 - Song Name.mp3` becomes **Song Name**.

Each day picks a song and a random start point at least 20 s before the end. The snippet plays 0.5 s → 2 s → 5 s → 10 s → 20 s, always from that same start point. Missing at 20 s means you fail.

## `data/emojis.txt` — emoji game

One character per line, then their emojis:

```
Rumi: 💜 🗡️ 🎤 👑 🌙 🎶 🤫
Gwi-Ma: 👹🔥🌑👑⛓️👄
```

- Paste as many emojis as you like; spaces between them are optional.
- Each day picks a character, takes a random 5 of their emojis, and shuffles their order. One shows at first, and each wrong guess reveals the next. 5 wrong guesses = fail.
- Give every character at least 5 emojis (the build warns if one has fewer).

## `assets/site/` — website images

Images for the site itself, using these file names (any image type, all optional):

| File name | Where it shows |
|---|---|
| `background` | Background of every page |
| `background-home`, `background-character`, `background-quote`, `background-song`, `background-picture`, `background-emoji` | Background of just that page (overrides `background`) |
| `logo` | Next to the title at the top of every page |
| `favicon` | Browser-tab icon (falls back to `logo`) |
| `card-character`, `card-quote`, `card-song`, `card-picture`, `card-emoji` | Picture on that game's card on the home page (replaces the emoji) |

So e.g. `assets/site/background.jpg` or `assets/site/card-song.png`. See `assets/site/README.txt` for tips.

## `assets/portraits/` — character game pictures

One picture per character, named exactly like the character in `characters.csv` (or one of their `_Script Names`), e.g. `assets/portraits/Rumi.png`. Any image type works. It's shown in the character game's first box, with the name underneath. Characters without one show their initials. Square pictures look best (they're cropped to a square). Use different pictures from `assets/pictures/`, or the character game gives the picture game away.

## `assets/pictures/<Character Name>/` — pictures

One folder per character, named exactly like the character in `characters.csv`. Put as many pictures in each folder as you like. Each day picks a character and one of their pictures at random. The folders currently hold placeholder images (`placeholder-1.svg`, `placeholder-2.svg`), so delete those once you add real ones.

The game starts on a square 5% of the picture's short side wide, placed somewhere inside the central 80% of the picture. Each wrong guess zooms out around the same spot: 5% → 10% → 15% → 20% → 30% → fail.

---

## Testing tips

- Add `?date=2027-01-15` to any page's URL to play that day's puzzle.
- To reset today's progress, clear the site's data in your browser (it's stored in localStorage).
- The song game works best when served over http (GitHub Pages, or `python -m http.server` in this folder, then open http://localhost:8000).
