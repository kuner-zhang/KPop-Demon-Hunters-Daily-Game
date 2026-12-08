/* Who-said-this-quote game. Easy and Hard each have their own daily quote.
   Unlimited guesses, hints after 4 and 6 wrong guesses. */
(function () {
  const { el } = KDH;
  const HINT_AFTER = [4, 6]; // wrong guesses needed to unlock hint 1 and hint 2
  const MODES = [
    { id: 'e', label: 'Easy', game: 'quote-easy' },
    { id: 'h', label: 'Hard', game: 'quote-hard' },
  ];
  const MODE_KEY = 'kdh:quote-mode';
  const page = document.getElementById('game');
  const resultBox = document.getElementById('result');
  const names = KDH.characterNames();

  // ---- Difficulty toggle ----
  let current = (() => {
    try {
      return localStorage.getItem(MODE_KEY) === 'h' ? 'h' : 'e';
    } catch {
      return 'e';
    }
  })();
  const toggle = el('div', { class: 'mode-toggle', role: 'tablist', 'aria-label': 'Difficulty' });
  const game = el('div');
  resultBox.before(toggle);
  page.append(game);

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
    renderToggle();
    game.replaceChildren();
    resultBox.replaceChildren();
    resultBox.hidden = true;

    const target = KDH.dailyQuotes()[mode.id];
    if (!target) {
      return KDH.emptyState(game,
        `No ${mode.label.toLowerCase()} quotes yet. In data/script.txt write lines as "NAME, ${mode.id}: quote" ` +
        `(or "NAME, b: quote" for either difficulty) and run "python build.py".`);
    }
    const hints = KDH.DATA.hints[target.speaker] || [];

    let state = KDH.load(GAME);
    if (!state || !Array.isArray(state.wrong)) state = { wrong: [], done: false, won: false };

    const inputBox = el('div');
    const counter = el('p', { class: 'counter' });
    const chips = el('div', { class: 'chips' });
    const hintBox = el('div', { class: 'hints' });
    const giveUpBtn = el('button', { class: 'link-btn', type: 'button' }, 'Give up');
    const giveUp = el('p', { class: 'give-up' }, giveUpBtn);
    game.append(el('blockquote', { class: 'quote-card' }, target.text), inputBox, counter, chips, hintBox, giveUp);

    function render() {
      const n = state.wrong.length;
      counter.textContent = n ? `${n} wrong guess${n === 1 ? '' : 'es'}` : '';
      chips.replaceChildren(...state.wrong.map((w) => el('span', { class: 'chip' }, w)));
      if (state.won) chips.append(el('span', { class: 'chip ok' }, target.speaker));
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

    function finish() {
      input.disable();
      giveUp.hidden = true;
      renderToggle();
      const n = state.wrong.length;
      KDH.showResult(resultBox, {
        won: state.won,
        heading: state.won ? 'Correct!' : 'Better luck tomorrow',
        body: [
          el('p', {}, 'This line was said by'),
          el('p', { class: 'answer' }, target.speaker),
          state.won && el('p', {}, n ? `Got it after ${n} wrong guess${n === 1 ? '' : 'es'}.` : 'First try!'),
        ],
        shareText: `KPop Demon Hunters Daily #${KDH.puzzleNumber()} — Who Said It? (${mode.label})\n` +
          (state.won ? `${'🟥'.repeat(n)}🟩 (${n + 1} guess${n ? 'es' : ''})` : `${'🟥'.repeat(n)} gave up`),
      });
    }

    const input = KDH.guessInput(inputBox, {
      placeholder: 'Who said it?',
      getOptions: () => names.filter((x) => !state.wrong.includes(x)),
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

    giveUpBtn.addEventListener('click', () => {
      if (!confirm('Give up and see who said it?')) return;
      state.done = true;
      state.won = false;
      KDH.save(GAME, state);
      render();
      finish();
    });

    render();
    if (state.done) finish();
    else input.focus();
  }

  start();
})();
