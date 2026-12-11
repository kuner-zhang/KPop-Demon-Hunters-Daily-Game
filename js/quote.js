/* Who-said-this-quote game. Easy and Hard each have their own daily quote.
   Unlimited guesses, hints after 4 and 6 wrong guesses. */
(function () {
  const { el } = KDH; // el() builds page elements (see js/common.js)

  // ---- Settings you can change ----
  const HINT_AFTER = [4, 6]; // wrong guesses needed to unlock hint 1 and hint 2
  // The difficulty buttons, in the order they appear. Each needs:
  //  - id: the letter used in data/script.txt ("RUMI, e: ...")
  //  - label: the button text
  //  - game: the name its saved progress is stored under
  // A new difficulty also needs its letter in build.py (DIFFICULTY_RE) and a pick in
  // dailyQuotes() in js/common.js.
  const MODES = [
    { id: 'e', label: 'Easy', game: 'quote-easy' },
    { id: 'h', label: 'Hard', game: 'quote-hard' },
  ];
  const MODE_KEY = 'kdh:quote-mode'; // remembers which difficulty was picked last time
  // The two empty areas in quote.html that this file fills in.
  const page = document.getElementById('game');
  const resultBox = document.getElementById('result');
  const names = KDH.characterNames(); // every character: the possible answers

  // ---- Difficulty toggle ----
  // The difficulty to start on: the one picked last time, or Easy.
  let current = (() => {
    try {
      return localStorage.getItem(MODE_KEY) === 'h' ? 'h' : 'e';
    } catch {
      return 'e';
    }
  })();
  const toggle = el('div', { class: 'mode-toggle', role: 'tablist', 'aria-label': 'Difficulty' });
  const game = el('div'); // holds the current round (emptied and refilled when switching difficulty)
  resultBox.before(toggle);
  page.append(game);

  // Draws the Easy / Hard buttons, with ✓ or ✗ on ones already finished today.
  function renderToggle() {
    toggle.replaceChildren(
      ...MODES.map((m) => {
        const s = KDH.load(m.game);
        const mark = s && s.done ? (s.won ? ' ✓' : ' ✗') : '';
        return el('button', {
          type: 'button',
          role: 'tab',
          class: m.id === current ? 'active' : '',
          'aria-selected': String(m.id === current),
          // Clicking another difficulty: remember it and start that round.
          onclick: () => {
            if (m.id === current) return;
            current = m.id;
            try { localStorage.setItem(MODE_KEY, current); } catch {}
            start();
          },
        }, m.label + mark);
      })
    );
  }

  // ---- One round (for the selected difficulty) ----
  function start() {
    const mode = MODES.find((m) => m.id === current);
    const GAME = mode.game;
    // Clear the previous round off the page.
    renderToggle();
    game.replaceChildren();
    resultBox.replaceChildren();
    resultBox.hidden = true;

    // Today's quote for this difficulty (picked in js/common.js).
    const target = KDH.dailyQuotes()[mode.id];
    // No lines for this difficulty yet: show how to add some.
    if (!target) {
      return KDH.emptyState(game,
        `No ${mode.label.toLowerCase()} quotes yet. In data/script.txt write lines as "NAME, ${mode.id}: quote" ` +
        `(or "NAME, b: quote" for either difficulty) and run "python build.py".`);
    }
    // The speaker's hints from data/quote_hints.csv.
    const hints = KDH.DATA.hints[target.speaker] || [];

    // Today's saved progress: the wrong guesses so far, and whether it's finished.
    let state = KDH.load(GAME);
    if (!state || !Array.isArray(state.wrong)) state = { wrong: [], done: false, won: false };

    // The parts of the round, top to bottom: quote, guess box, counter, wrong-guess chips, hints, Give up.
    const inputBox = el('div');
    const counter = el('p', { class: 'counter' });
    const chips = el('div', { class: 'chips' });
    const hintBox = el('div', { class: 'hints' });
    const giveUpBtn = el('button', { class: 'link-btn', type: 'button' }, 'Give up');
    const giveUp = el('p', { class: 'give-up' }, giveUpBtn);
    game.append(el('blockquote', { class: 'quote-card' }, target.text), inputBox, counter, chips, hintBox, giveUp);

    // Redraws the counter, the wrong-guess chips and the hint boxes.
    function render() {
      const n = state.wrong.length;
      counter.textContent = n ? `${n} wrong guess${n === 1 ? '' : 'es'}` : '';
      chips.replaceChildren(...state.wrong.map((w) => el('span', { class: 'chip' }, w)));
      if (state.won) chips.append(el('span', { class: 'chip ok' }, target.speaker));
      // One box per hint: locked until enough wrong guesses (see HINT_AFTER), or once the round is over.
      hintBox.replaceChildren(
        ...HINT_AFTER.map((need, i) => {
          const open = n >= need || state.done;
          const text = (hints[i] || '').trim() || 'No hint written yet.';
          const left = need - n;
          return el('div', { class: `hint ${open ? 'open' : ''}` },
            el('b', {}, `Hint ${i + 1}`),
            open ? text : `Unlocks after ${left} more wrong guess${left === 1 ? '' : 'es'}`);
        })
      );
    }

    // Shows the result panel (after a right guess, or after giving up).
    function finish() {
      input.disable();
      giveUp.hidden = true;
      renderToggle(); // adds the ✓ / ✗ to the difficulty button
      const n = state.wrong.length;
      KDH.showResult(resultBox, {
        won: state.won,
        stats: { game: GAME, tries: state.wrong.length + (state.won ? 1 : 0), answer: target.speaker }, // for 📊 Stats
        heading: state.won ? 'Correct!' : 'Better luck tomorrow',
        body: [
          el('p', {}, 'This line was said by'),
          el('p', { class: 'answer' }, target.speaker),
          state.won && el('p', {}, n ? `Got it after ${n} wrong guess${n === 1 ? '' : 'es'}.` : 'First try!'),
        ],
        // The text "Share result" copies: a red square per wrong guess, green for the right one.
        shareText: `KPop Demon Hunters Daily #${KDH.puzzleNumber()} — Who Said It? (${mode.label})\n` +
          (state.won ? `${'🟥'.repeat(n)}🟩 (${n + 1} guess${n ? 'es' : ''})` : `${'🟥'.repeat(n)} gave up`),
      });
    }

    // The guess box (built by js/common.js). Names already guessed wrong can't be picked again.
    const input = KDH.guessInput(inputBox, {
      placeholder: 'Who said it?',
      getOptions: () => names.filter((x) => !state.wrong.includes(x)),
      // Runs for every guess: right = round over, wrong = add to the list.
      onGuess(name) {
        if (name === target.speaker) {
          state.done = state.won = true;
          finish();
        } else {
          state.wrong.push(name);
        }
        KDH.save(GAME, state);
        render();
      },
    });

    // "Give up": asks first, then ends the round as lost.
    giveUpBtn.addEventListener('click', () => {
      if (!confirm('Give up and see who said it?')) return;
      state.done = true;
      state.won = false;
      KDH.save(GAME, state);
      render();
      finish();
    });

    // Draw the round (including any guesses already made today).
    render();
    if (state.done) finish();
    else input.focus();
  }

  start(); // start the first round when the page loads
})();
