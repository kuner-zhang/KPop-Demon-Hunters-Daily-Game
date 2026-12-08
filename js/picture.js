/* Character-from-picture game. Starts zoomed in, zooms out with every wrong guess. */
(function () {
  const { el } = KDH;
  const GAME = 'picture';
  // Side length of the visible square, as a fraction of the picture's short side.
  const LEVELS = [0.05, 0.1, 0.15, 0.2, 0.3];
  const CENTRAL = 0.8; // the starting square always sits inside the central 80% of the picture
  const CANVAS_PX = 840;
  const game = document.getElementById('game');
  const resultBox = document.getElementById('result');

  const pictures = KDH.DATA.pictures;
  const candidates = Object.keys(pictures).filter((k) => pictures[k].length).sort();
  if (!candidates.length) {
    return KDH.emptyState(game, 'No pictures yet. Put images in assets/pictures/<Character Name>/ and run "python build.py".');
  }
  const targetName = KDH.dailyPick(GAME, candidates);
  const r = KDH.dailyRng('picture-crop');
  const files = pictures[targetName];
  const file = files[Math.floor(r() * files.length)];
  const rx = r();
  const ry = r();

  const names = [...new Set([...KDH.characterNames(), ...candidates])];
  let state = KDH.load(GAME);
  if (!state || !Array.isArray(state.wrong)) state = { wrong: [], done: false, won: false };

  // ---- UI ----
  const canvas = el('canvas', { width: CANVAS_PX, height: CANVAS_PX, role: 'img', 'aria-label': 'Zoomed-in picture of a character' });
  const ctx = canvas.getContext('2d');
  const steps = el('div', { class: 'zoom-steps' });
  const inputBox = el('div');
  const chips = el('div', { class: 'chips' });
  game.append(el('div', { class: 'picture-wrap' }, canvas, steps), inputBox, chips);

  const img = new Image();
  let W = 0, H = 0, S = 0, cx = 0, cy = 0;

  function cropFor(levelIdx) {
    const side = LEVELS[levelIdx] * S;
    const x = Math.min(Math.max(cx - side / 2, 0), W - side);
    const y = Math.min(Math.max(cy - side / 2, 0), H - side);
    return { x, y, side };
  }

  function draw() {
    if (!W) return;
    ctx.imageSmoothingQuality = 'high';
    if (state.done) {
      // Show the whole picture, with today's starting square outlined.
      const scale = CANVAS_PX / Math.max(W, H);
      canvas.width = Math.round(W * scale);
      canvas.height = Math.round(H * scale);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const c = cropFor(0);
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#e3b85c';
      ctx.strokeRect(c.x * scale, c.y * scale, c.side * scale, c.side * scale);
      canvas.setAttribute('aria-label', `Picture of ${targetName}`);
      return;
    }
    const c = cropFor(state.wrong.length);
    canvas.width = canvas.height = CANVAS_PX;
    ctx.drawImage(img, c.x, c.y, c.side, c.side, 0, 0, CANVAS_PX, CANVAS_PX);
  }

  function renderSteps() {
    const lv = state.wrong.length;
    steps.replaceChildren(
      ...LEVELS.map((p, i) => el('span', { class: i < lv ? 'used' : !state.done && i === lv ? 'now' : '' }, `${Math.round(p * 100)}%`))
    );
    chips.replaceChildren(...state.wrong.map((w) => el('span', { class: 'chip' }, w)));
    if (state.won) chips.append(el('span', { class: 'chip ok' }, targetName));
  }

  function finish() {
    input.disable();
    draw();
    const used = state.wrong.length + (state.won ? 1 : 0);
    const squares = '🟥'.repeat(state.wrong.length) + (state.won ? '🟩' : '') + '⬜'.repeat(LEVELS.length - used);
    KDH.showResult(resultBox, {
      won: state.won,
      heading: state.won ? 'Sharp eyes!' : 'Not this time',
      body: [
        el('p', {}, 'It was'),
        el('p', { class: 'answer' }, targetName),
        state.won && el('p', {}, `Got it at ${Math.round(LEVELS[state.wrong.length] * 100)}% zoom.`),
      ],
      shareText: `KPop Demon Hunters Daily #${KDH.puzzleNumber()} — Picture\n🔍${squares}`,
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
        if (state.wrong.length >= LEVELS.length) state.done = true;
      }
      KDH.save(GAME, state);
      renderSteps();
      if (state.done) finish();
      else draw();
    },
  });

  img.onload = () => {
    W = img.naturalWidth || img.width;
    H = img.naturalHeight || img.height;
    S = Math.min(W, H);
    const s0 = LEVELS[0] * S;
    const margin = (1 - CENTRAL) / 2;
    cx = W * margin + s0 / 2 + rx * (W * CENTRAL - s0);
    cy = H * margin + s0 / 2 + ry * (H * CENTRAL - s0);
    draw();
  };
  img.onerror = () => KDH.toast(`Couldn't load ${file}`);
  img.src = KDH.encodePath(file);

  renderSteps();
  if (state.done) finish();
  else input.focus();
})();
