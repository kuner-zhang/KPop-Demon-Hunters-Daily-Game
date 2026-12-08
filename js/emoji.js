/* Emoji game: guess the character from emojis, revealed one more per wrong guess. */
(function () {
  const { el } = KDH;
  const GAME = 'emoji';
  const EMOJI_COUNT = 5; // emojis used per day (= number of guesses)
  const game = document.getElementById('game');
  const resultBox = document.getElementById('result');

  // Split pasted text into single emojis, keeping combined ones (🧙‍♀️, 🏳️‍🌈, 👍🏽) whole.
  function splitEmojis(text) {
    const parts = typeof Intl !== 'undefined' && Intl.Segmenter
      ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map((s) => s.segment)
      : Array.from(text);
    return [...new Set(parts.filter((p) => p.trim() && p !== ','))];
  }

  const all = KDH.DATA.emojis || {};
  const candidates = Object.keys(all).filter((k) => splitEmojis(all[k]).length).sort();
  if (!candidates.length) {
    return KDH.emptyState(game, 'No emojis yet. Add them to data/emojis.txt and run "python build.py".');
  }

  // Today's character, and a random 5 of their emojis in a random order.
  const targetName = KDH.dailyPick(GAME, candidates);
  const r = KDH.dailyRng('emoji-order');
  const pool = splitEmojis(all[targetName]);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const emojis = pool.slice(0, EMOJI_COUNT);
  const maxGuesses = emojis.length;

  const names = [...new Set([...KDH.characterNames(), ...candidates])];
  let state = KDH.load(GAME);
  if (!state || !Array.isArray(state.wrong)) state = { wrong: [], done: false, won: false };

  // ---- UI ----
  const row = el('div', { class: 'emoji-row', 'aria-live': 'polite' });
  const counter = el('p', { class: 'counter' });
  const inputBox = el('div');
  const chips = el('div', { class: 'chips' });
  game.append(row, counter, inputBox, chips);

  let shownBefore = 0;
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

  function finish() {
    input.disable();
    const n = state.wrong.length;
    const squares = '🟥'.repeat(n) + (state.won ? '🟩' : '') + '⬜'.repeat(maxGuesses - n - (state.won ? 1 : 0));
    KDH.showResult(resultBox, {
      won: state.won,
      heading: state.won ? 'You got it!' : 'Not this time',
      body: [
        el('p', {}, 'It was'),
        el('p', { class: 'answer' }, targetName),
        state.won && el('p', {}, `Solved with ${n + 1} emoji${n ? 's' : ''}.`),
      ],
      shareText: `KPop Demon Hunters Daily #${KDH.puzzleNumber()} — Emoji\n${emojis.slice(0, n + 1).join('')}\n${squares}`,
    });
  }

  const input = KDH.guessInput(inputBox, {
    placeholder: 'Who is this?',
    getOptions: () => names.filter((n) => !state.wrong.includes(n)),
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

  shownBefore = state.done ? emojis.length : state.wrong.length + 1; // no pop animation on page load
  render();
  if (state.done) finish();
  else input.focus();
})();
