/* Character-from-picture game. Starts zoomed in, zooms out with every wrong guess. */
(function () {
  const { el } = KDH; // el() builds page elements (see js/common.js)
  const GAME = 'picture'; // name used for this game's saved progress and daily pick

  // ---- Settings you can change ----
  // Side length of the visible square, as a fraction of the picture's short side.
  // One number per guess: 0.05 = 5% of the picture. Add or remove numbers to change the number of guesses.
  const LEVELS = [0.05, 0.1, 0.15, 0.2, 0.3];
  const CENTRAL = 0.8; // the starting square always sits inside the central 80% of the picture
  const CANVAS_PX = 840; // how sharp the zoomed picture is drawn (its size on screen is set in style.css)
  // The two empty areas in picture.html that this file fills in.
  const game = document.getElementById('game');
  const resultBox = document.getElementById('result');

  // Every character's pictures from assets/pictures/<Name>/, from build.py.
  const pictures = KDH.DATA.pictures;
  // The characters that have at least one picture (only they can be today's answer).
  const candidates = Object.keys(pictures).filter((k) => pictures[k].length).sort();
  // No pictures yet: show a message instead of the game.
  if (!candidates.length) {
    return KDH.emptyState(game, 'No pictures yet. Put images in assets/pictures/<Character Name>/ and run "python build.py".');
  }
  // Today's character...
  const targetName = KDH.dailyPick(GAME, candidates);
  const r = KDH.dailyRng('picture-crop'); // random numbers that are the same for everyone today
  // ...one of their pictures at random...
  const files = pictures[targetName];
  const file = files[Math.floor(r() * files.length)];
  // ...and where in it the zoomed square sits (0 to 1 across and down).
  const rx = r();
  const ry = r();

  // The names you can guess: every character, plus any picture folder not in characters.csv.
  const names = [...new Set([...KDH.characterNames(), ...candidates])];
  // Today's saved progress: the wrong guesses so far, and whether it's finished.
  let state = KDH.load(GAME);
  if (!state || !Array.isArray(state.wrong)) state = { wrong: [], done: false, won: false };

  // ---- UI ----
  // The canvas the zoomed-in picture is drawn on, and the "5% 10% 15%..." zoom steps under it.
  const canvas = el('canvas', { width: CANVAS_PX, height: CANVAS_PX, role: 'img', 'aria-label': 'Zoomed-in picture of a character' });
  const ctx = canvas.getContext('2d');
  const steps = el('div', { class: 'zoom-steps' });
  const inputBox = el('div'); // where the guess box goes
  const chips = el('div', { class: 'chips' }); // the wrong guesses so far
  // Put everything on the page, top to bottom.
  game.append(el('div', { class: 'picture-wrap' }, canvas, steps), inputBox, chips);

  const img = new Image(); // today's picture, loaded at the bottom of this file
  // W, H = picture width and height; S = its shorter side; cx, cy = the centre of the zoom square.
  let W = 0, H = 0, S = 0, cx = 0, cy = 0;

  // The square of the picture to show at a zoom level (kept inside the picture's edges).
  function cropFor(levelIdx) {
    const side = LEVELS[levelIdx] * S;
    const x = Math.min(Math.max(cx - side / 2, 0), W - side);
    const y = Math.min(Math.max(cy - side / 2, 0), H - side);
    return { x, y, side };
  }

  // Draws the picture on the canvas: zoomed in while playing, the whole picture once it's over.
  function draw() {
    if (!W) return; // the picture hasn't loaded yet
    ctx.imageSmoothingQuality = 'high';
    if (state.done) {
      // Show the whole picture, with today's starting square outlined.
      const scale = CANVAS_PX / Math.max(W, H);
      canvas.width = Math.round(W * scale);
      canvas.height = Math.round(H * scale);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const c = cropFor(0);
      ctx.lineWidth = 4; // thickness of the outline
      ctx.strokeStyle = '#e3b85c'; // colour of the outline
      ctx.strokeRect(c.x * scale, c.y * scale, c.side * scale, c.side * scale);
      canvas.setAttribute('aria-label', `Picture of ${targetName}`);
      return;
    }
    // Still playing: the square for the current level (one level per wrong guess), stretched to fill the canvas.
    const c = cropFor(state.wrong.length);
    canvas.width = canvas.height = CANVAS_PX;
    ctx.drawImage(img, c.x, c.y, c.side, c.side, 0, 0, CANVAS_PX, CANVAS_PX);
  }

  // Redraws the zoom steps (used / current) and the wrong-guess chips.
  function renderSteps() {
    const lv = state.wrong.length;
    steps.replaceChildren(
      ...LEVELS.map((p, i) => el('span', { class: i < lv ? 'used' : !state.done && i === lv ? 'now' : '' }, `${Math.round(p * 100)}%`))
    );
    chips.replaceChildren(...state.wrong.map((w) => el('span', { class: 'chip' }, w)));
    if (state.won) chips.append(el('span', { class: 'chip ok' }, targetName));
  }

  // Shows the whole picture and the result panel.
  function finish() {
    input.disable();
    draw();
    // Squares for the shared result: 🟥 wrong, 🟩 right, ⬜ unused.
    const used = state.wrong.length + (state.won ? 1 : 0);
    const squares = '🟥'.repeat(state.wrong.length) + (state.won ? '🟩' : '') + '⬜'.repeat(LEVELS.length - used);
    KDH.showResult(resultBox, {
      won: state.won,
      stats: { game: GAME, tries: state.wrong.length + (state.won ? 1 : 0), answer: targetName }, // for 📊 Stats
      heading: state.won ? 'Sharp eyes!' : 'Not this time',
      body: [
        el('p', {}, 'It was'),
        el('p', { class: 'answer' }, targetName),
        state.won && el('p', {}, `Got it at ${Math.round(LEVELS[state.wrong.length] * 100)}% zoom.`),
      ],
      // The text "Share result" copies.
      shareText: `KPop Demon Hunters Daily #${KDH.puzzleNumber()} — Picture\n🔍${squares}`,
    });
  }

  // The guess box (built by js/common.js). Names already guessed wrong can't be picked again.
  const input = KDH.guessInput(inputBox, {
    placeholder: 'Who is this?',
    getOptions: () => names.filter((n) => !state.wrong.includes(n)),
    // Runs for every guess: right = won; wrong = zoom out, or lost after the last level.
    onGuess(name) {
      if (name === targetName) {
        state.done = state.won = true;
      } else {
        state.wrong.push(name);
        if (state.wrong.length >= LEVELS.length) state.done = true;
      }
      KDH.save(GAME, state);
      renderSteps();
      if (state.done) finish();
      else draw();
    },
  });

  // Once the picture has loaded: work out its size and where the zoom square is centred.
  img.onload = () => {
    W = img.naturalWidth || img.width;
    H = img.naturalHeight || img.height;
    S = Math.min(W, H);
    const s0 = LEVELS[0] * S; // size of the first (smallest) square
    const margin = (1 - CENTRAL) / 2; // the edge strip the starting square stays out of
    cx = W * margin + s0 / 2 + rx * (W * CENTRAL - s0);
    cy = H * margin + s0 / 2 + ry * (H * CENTRAL - s0);
    draw();
  };
  img.onerror = () => KDH.toast(`Couldn't load ${file}`);
  img.src = KDH.encodePath(file); // start loading the picture

  // On page load: draw the steps, and show the result straight away if today is already done.
  renderSteps();
  if (state.done) finish();
  else input.focus();
})();
