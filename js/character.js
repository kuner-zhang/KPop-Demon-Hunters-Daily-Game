/* Character guessing game (Wordle-style attribute comparison). */
// Guess a character; each guess adds a row of boxes comparing their details (species, group...)
// with today's character: green = same, yellow = partly the same, red = different.
(function () {
  const { el } = KDH; // el() builds page elements (see js/common.js)
  const GAME = 'character'; // name used for this game's saved progress and daily pick

  // ---- Settings you can change ----
  const REVEAL_MS = 300; // delay between each box flipping over
  const CLUE_AFTER = 3; // wrong guesses before a quote from the character is shown

  // The box names (the columns of data/characters.csv) and every character, from build.py.
  const { attributes, list } = KDH.DATA.characters;
  // The two empty areas in character.html that this file fills in.
  const game = document.getElementById('game');
  const resultBox = document.getElementById('result');

  // No characters yet: show a message instead of the game.
  if (!list.length) {
    return KDH.emptyState(game, 'No characters yet. Add them to data/characters.csv and run "python build.py".');
  }

  // Look up a character's details by name: byName.get('Rumi').
  const byName = new Map(list.map((c) => [c.name, c]));
  // Today's character (the answer).
  const target = KDH.dailyPick(GAME, list);
  // Today's saved progress: the names guessed so far, and whether it's finished.
  let state = KDH.load(GAME);
  if (!state || !Array.isArray(state.guesses)) state = { guesses: [], done: false, won: false };
  state.guesses = state.guesses.filter((g) => byName.has(g)); // in case characters were renamed

  // Clue: a random line from the script said by today's character.
  // Avoids today's "Who Said It?" quotes (easy and hard) so the games don't give each other away.
  const clue = (() => {
    const quoteGameLines = Object.values(KDH.dailyQuotes());
    let lines = KDH.DATA.quotes.filter((q) => q.speaker === target.name); // all their lines
    const fresh = lines.filter((q) => !quoteGameLines.includes(q)); // minus today's quote-game lines
    if (fresh.length) lines = fresh;
    return lines.length ? lines[Math.floor(KDH.dailyRng('character-clue')() * lines.length)].text : null;
  })();

  // "Purple / Black" counts as two values. Same set = green, any overlap = yellow, none = red.
  // Splits a box's text into separate lower-case values: "Hunter / Idol" -> ['hunter', 'idol'].
  const values = (v) => String(v || '').split('/').map((s) => s.trim().toLowerCase()).filter(Boolean);
  // Compares one box of the guess with the same box of today's character.
  function compare(guessVal, targetVal) {
    const a = values(guessVal);
    const b = values(targetVal);
    const same = a.length === b.length && a.every((x) => b.includes(x));
    if (same) return 'green';
    return a.some((x) => b.includes(x)) ? 'yellow' : 'red';
  }
  // The colours for every box of one guessed character, e.g. ['green', 'red', 'yellow', ...].
  function rowColours(name) {
    const c = byName.get(name);
    return attributes.map((a) => compare(c.attrs[a], target.attrs[a]));
  }

  // ---- UI ----
  // Number of columns on the board: the name box plus one per detail.
  const cols = attributes.length + 1;
  const inputBox = el('div'); // where the guess box goes
  const counter = el('p', { class: 'counter' }); // "3 guesses"
  // The colour key above the board.
  const legend = el('div', { class: 'legend' },
    el('span', { class: 'g' }, 'Match'), el('span', { class: 'y' }, 'Partial match'), el('span', { class: 'r' }, 'No match'));
  // The board's header row: "Character", then each column name from characters.csv.
  const head = el('div', { class: 'board-row board-head', style: `--cols:${cols}` },
    el('div', {}, 'Character'), ...attributes.map((a) => el('div', {}, a)));
  const rows = el('div', { class: 'board' }, head);
  const clueBox = el('div', { class: 'hint clue' });
  // Put everything on the page, top to bottom.
  game.append(inputBox, counter, clueBox, legend, el('div', { class: 'board-scroll' }, rows));

  // Draws the clue box: locked ("Unlocks after 2 more wrong guesses") or showing the line.
  function renderClue() {
    const wrong = state.guesses.filter((g) => g !== target.name).length;
    const open = wrong >= CLUE_AFTER || state.done;
    const left = CLUE_AFTER - wrong;
    clueBox.classList.toggle('open', open);
    clueBox.replaceChildren(
      el('b', {}, 'Clue: something they say'),
      !open
        ? `Unlocks after ${left} more wrong guess${left === 1 ? '' : 'es'}`
        : clue
          ? el('q', {}, clue)
          : 'This character has no lines in the script.'
    );
  }

  // The name box: the character's picture from assets/portraits/ (or their initials), name underneath.
  const portraits = KDH.DATA.portraits || {};
  function portrait(name) {
    if (portraits[name]) return el('img', { class: 'portrait', src: KDH.encodePath(portraits[name]), alt: '' });
    // No picture: first letters of their first two words ("Baby Saja" -> "BS").
    const initials = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
    return el('span', { class: 'portrait initials', 'aria-hidden': 'true' }, initials);
  }

  // Adds one guessed character's row to the board (newest at the top).
  // animate = true for a new guess (boxes flip over one by one), false when reloading saved guesses.
  function renderRow(name, animate) {
    const c = byName.get(name);
    const colours = rowColours(name);
    const cells = [
      // First box: picture + name (no colour).
      el('div', { class: 'cell name', title: name }, portrait(name), el('span', {}, name)),
      // Then one coloured box per detail. "—" if the detail is blank in characters.csv.
      ...attributes.map((a, i) =>
        el('div', {
          class: `cell ${colours[i]} ${animate ? 'reveal' : ''}`,
          style: animate ? `animation-delay:${(i + 1) * REVEAL_MS}ms` : '',
          title: `${a}: ${c.attrs[a] || '—'}`, // shown when you hover over the box
        }, c.attrs[a] || '—')
      ),
    ];
    head.after(el('div', { class: 'board-row', style: `--cols:${cols}` }, cells));
  }

  // "3 guesses" under the guess box.
  function updateCounter() {
    const n = state.guesses.length;
    counter.textContent = n ? `${n} guess${n === 1 ? '' : 'es'}` : '';
  }

  // Shows the result panel once the character is found.
  function finish() {
    input.disable();
    const n = state.guesses.length;
    // The coloured squares for the shared result, one line per guess.
    const grid = state.guesses
      .map((g) => rowColours(g).map((c) => ({ green: '🟩', yellow: '🟨', red: '🟥' })[c]).join(''))
      .join('\n');
    KDH.showResult(resultBox, {
      won: true,
      stats: { game: GAME, tries: n, answer: target.name }, // for the 📊 Stats window
      heading: 'You found them!',
      body: [
        el('p', { class: 'answer' }, target.name),
        el('p', {}, `Solved in ${n} guess${n === 1 ? '' : 'es'}.`),
      ],
      // The text "Share result" copies.
      shareText: `KPop Demon Hunters Daily #${KDH.puzzleNumber()} — Character\n${n} guess${n === 1 ? '' : 'es'}\n${grid}`,
    });
  }

  // The guess box (built by js/common.js). Only names not guessed yet can be picked.
  const input = KDH.guessInput(inputBox, {
    placeholder: 'Type a character name…',
    getOptions: () => list.map((c) => c.name).filter((n) => !state.guesses.includes(n)),
    // Runs for every guess.
    onGuess(name) {
      state.guesses.push(name);
      renderRow(name, true);
      updateCounter();
      // Let the row finish flipping before the clue appears.
      setTimeout(renderClue, (attributes.length + 1) * REVEAL_MS);
      // Right answer: the game is over once the row has flipped.
      if (name === target.name) {
        state.done = state.won = true;
        input.disable();
        setTimeout(finish, (attributes.length + 1) * REVEAL_MS + 400);
      }
      KDH.save(GAME, state);
    },
  });

  // On page load: redraw any guesses already made today.
  state.guesses.forEach((g) => renderRow(g, false));
  updateCounter();
  renderClue();
  if (state.done) finish();
  else input.focus();
})();
