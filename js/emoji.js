/* Emoji game: guess the character from emojis, revealed one more per wrong guess. */
(function () {
  const { el } = KDH; // el() builds page elements (see js/common.js)
  const GAME = 'emoji'; // name used for this game's saved progress and daily pick

  // ---- Settings you can change ----
  const EMOJI_COUNT = 5; // emojis used per day (= number of guesses)
  // The two empty areas in emoji.html that this file fills in.
  const game = document.getElementById('game');
  const resultBox = document.getElementById('result');

  // Split pasted text into single emojis, keeping combined ones (🧙‍♀️, 🏳️‍🌈, 👍🏽) whole.
  // Duplicates, spaces and commas are dropped.
  function splitEmojis(text) {
    const parts = typeof Intl !== 'undefined' && Intl.Segmenter
      ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map((s) => s.segment)
      : Array.from(text); // older browsers: a simpler split
    return [...new Set(parts.filter((p) => p.trim() && p !== ','))];
  }

  // Every character's emojis from data/emojis.txt, from build.py.
  const all = KDH.DATA.emojis || {};
  // The characters that have emojis (only they can be today's answer).
  const candidates = Object.keys(all).filter((k) => splitEmojis(all[k]).length).sort();
  // No emojis yet: show a message instead of the game.
  if (!candidates.length) {
    return KDH.emptyState(game, 'No emojis yet. Add them to data/emojis.txt and run "python build.py".');
  }

  // Today's character, and a random 5 of their emojis in a random order.
  const targetName = KDH.dailyPick(GAME, candidates);
  const r = KDH.dailyRng('emoji-order'); // random numbers that are the same for everyone today
  const pool = splitEmojis(all[targetName]);
  // Shuffle their emojis...
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  // ...and keep the first EMOJI_COUNT. One guess per emoji.
  const emojis = pool.slice(0, EMOJI_COUNT);
  const maxGuesses = emojis.length;

  // The names you can guess: every character, plus any emojis.txt name not in characters.csv.
  const names = [...new Set([...KDH.characterNames(), ...candidates])];
  // Today's saved progress: the wrong guesses so far, and whether it's finished.
  let state = KDH.load(GAME);
  if (!state || !Array.isArray(state.wrong)) state = { wrong: [], done: false, won: false };

  // ---- UI ----
  // The row of emojis, "3 guesses left", the guess box, and the wrong guesses, top to bottom.
  const row = el('div', { class: 'emoji-row', 'aria-live': 'polite' });
  const counter = el('p', { class: 'counter' });
  const inputBox = el('div');
  const chips = el('div', { class: 'chips' });
  game.append(row, counter, inputBox, chips);

  let shownBefore = 0; // how many emojis were showing last time (new ones get a "pop" animation)
  // Redraws the emojis (one more per wrong guess, the rest as "?"), the counter and the chips.
  function render() {
    const shown = state.done ? emojis.length : Math.min(state.wrong.length + 1, emojis.length);
    row.replaceChildren(
      ...emojis.map((e, i) =>
        i < shown
          ? el('span', { class: `emoji ${i >= shownBefore ? 'pop' : ''}` }, e)
          : el('span', { class: 'emoji hidden', 'aria-label': 'hidden emoji' }, '?')
      )
    );
    shownBefore = shown;
    const left = maxGuesses - state.wrong.length;
    counter.textContent = state.done ? '' : `${left} guess${left === 1 ? '' : 'es'} left`;
    chips.replaceChildren(...state.wrong.map((w) => el('span', { class: 'chip' }, w)));
    if (state.won) chips.append(el('span', { class: 'chip ok' }, targetName));
  }

  // Shows the result panel.
  function finish() {
    input.disable();
    const n = state.wrong.length;
    // Squares for the shared result: 🟥 wrong, 🟩 right, ⬜ unused.
    const squares = '🟥'.repeat(n) + (state.won ? '🟩' : '') + '⬜'.repeat(maxGuesses - n - (state.won ? 1 : 0));
    KDH.showResult(resultBox, {
      won: state.won,
      stats: { game: GAME, tries: state.wrong.length + (state.won ? 1 : 0), answer: targetName }, // for 📊 Stats
      heading: state.won ? 'You got it!' : 'Not this time',
      body: [
        el('p', {}, 'It was'),
        el('p', { class: 'answer' }, targetName),
        state.won && el('p', {}, `Solved with ${n + 1} emoji${n ? 's' : ''}.`),
      ],
      // The text "Share result" copies: the emojis it took, then the squares.
      shareText: `KPop Demon Hunters Daily #${KDH.puzzleNumber()} — Emoji\n${emojis.slice(0, n + 1).join('')}\n${squares}`,
    });
  }

  // The guess box (built by js/common.js). Names already guessed wrong can't be picked again.
  const input = KDH.guessInput(inputBox, {
    placeholder: 'Who is this?',
    getOptions: () => names.filter((n) => !state.wrong.includes(n)),
    // Runs for every guess: right = won; wrong = show another emoji, or lost after the last one.
    onGuess(name) {
      if (name === targetName) {
        state.done = state.won = true;
      } else {
        state.wrong.push(name);
        if (state.wrong.length >= maxGuesses) state.done = true;
      }
      KDH.save(GAME, state);
      render();
      if (state.done) finish();
    },
  });

  // On page load: draw everything, and show the result straight away if today is already done.
  shownBefore = state.done ? emojis.length : state.wrong.length + 1; // no pop animation on page load
  render();
  if (state.done) finish();
  else input.focus();
})();
