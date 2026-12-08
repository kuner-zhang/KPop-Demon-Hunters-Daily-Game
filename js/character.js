/* Character guessing game (Wordle-style attribute comparison). */
(function () {
  const { el } = KDH;
  const GAME = 'character';
  const REVEAL_MS = 300; // delay between each box flipping over
  const CLUE_AFTER = 3; // wrong guesses before a quote from the character is shown
  const { attributes, list } = KDH.DATA.characters;
  const game = document.getElementById('game');
  const resultBox = document.getElementById('result');

  if (!list.length) {
    return KDH.emptyState(game, 'No characters yet. Add them to data/characters.csv and run "python build.py".');
  }

  const byName = new Map(list.map((c) => [c.name, c]));
  const target = KDH.dailyPick(GAME, list);
  let state = KDH.load(GAME);
  if (!state || !Array.isArray(state.guesses)) state = { guesses: [], done: false, won: false };
  state.guesses = state.guesses.filter((g) => byName.has(g)); // in case characters were renamed

  // Clue: a random line from the script said by today's character.
  // Avoids today's "Who Said It?" quotes (easy and hard) so the games don't give each other away.
  const clue = (() => {
    const quoteGameLines = Object.values(KDH.dailyQuotes());
    let lines = KDH.DATA.quotes.filter((q) => q.speaker === target.name);
    const fresh = lines.filter((q) => !quoteGameLines.includes(q));
    if (fresh.length) lines = fresh;
    return lines.length ? lines[Math.floor(KDH.dailyRng('character-clue')() * lines.length)].text : null;
  })();

  // "Purple / Black" counts as two values. Same set = green, any overlap = yellow, none = red.
  const values = (v) => String(v || '').split('/').map((s) => s.trim().toLowerCase()).filter(Boolean);
  function compare(guessVal, targetVal) {
    const a = values(guessVal);
    const b = values(targetVal);
    const same = a.length === b.length && a.every((x) => b.includes(x));
    if (same) return 'green';
    return a.some((x) => b.includes(x)) ? 'yellow' : 'red';
  }
  function rowColours(name) {
    const c = byName.get(name);
    return attributes.map((a) => compare(c.attrs[a], target.attrs[a]));
  }

  // ---- UI ----
  const cols = attributes.length + 1;
  const inputBox = el('div');
  const counter = el('p', { class: 'counter' });
  const legend = el('div', { class: 'legend' },
    el('span', { class: 'g' }, 'Match'), el('span', { class: 'y' }, 'Partial match'), el('span', { class: 'r' }, 'No match'));
  const head = el('div', { class: 'board-row board-head', style: `--cols:${cols}` },
    el('div', {}, 'Character'), ...attributes.map((a) => el('div', {}, a)));
  const rows = el('div', { class: 'board' }, head);
  const clueBox = el('div', { class: 'hint clue' });
  game.append(inputBox, counter, clueBox, legend, el('div', { class: 'board-scroll' }, rows));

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

  function renderRow(name, animate) {
    const c = byName.get(name);
    const correct = name === target.name;
    const colours = rowColours(name);
    const cells = [
      el('div', { class: `cell name ${correct ? 'green' : ''}` }, name),
      ...attributes.map((a, i) =>
        el('div', {
          class: `cell ${colours[i]} ${animate ? 'reveal' : ''}`,
          style: animate ? `animation-delay:${(i + 1) * REVEAL_MS}ms` : '',
          title: `${a}: ${c.attrs[a] || '—'}`,
        }, c.attrs[a] || '—')
      ),
    ];
    head.after(el('div', { class: 'board-row', style: `--cols:${cols}` }, cells));
  }

  function updateCounter() {
    const n = state.guesses.length;
    counter.textContent = n ? `${n} guess${n === 1 ? '' : 'es'}` : '';
  }

  function finish() {
    input.disable();
    const n = state.guesses.length;
    const grid = state.guesses
      .map((g) => rowColours(g).map((c) => ({ green: '🟩', yellow: '🟨', red: '🟥' })[c]).join(''))
      .join('\n');
    KDH.showResult(resultBox, {
      won: true,
      heading: 'You found them!',
      body: [
        el('p', { class: 'answer' }, target.name),
        el('p', {}, `Solved in ${n} guess${n === 1 ? '' : 'es'}.`),
      ],
      shareText: `KPop Demon Hunters Daily #${KDH.puzzleNumber()} — Character\n${n} guess${n === 1 ? '' : 'es'}\n${grid}`,
    });
  }

  const input = KDH.guessInput(inputBox, {
    placeholder: 'Type a character name…',
    getOptions: () => list.map((c) => c.name).filter((n) => !state.guesses.includes(n)),
    onGuess(name) {
      state.guesses.push(name);
      renderRow(name, true);
      updateCounter();
      // Let the row finish flipping before the clue appears.
      setTimeout(renderClue, (attributes.length + 1) * REVEAL_MS);
      if (name === target.name) {
        state.done = state.won = true;
        input.disable();
        setTimeout(finish, (attributes.length + 1) * REVEAL_MS + 400);
      }
      KDH.save(GAME, state);
    },
  });

  state.guesses.forEach((g) => renderRow(g, false));
  updateCounter();
  renderClue();
  if (state.done) finish();
  else input.focus();
})();
