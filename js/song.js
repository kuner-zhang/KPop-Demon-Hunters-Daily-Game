/* Song guessing game. Snippet grows with every skip or wrong guess. */
(function () {
  const { el } = KDH;
  const GAME = 'song';
  const LEVELS = [0.5, 2, 5, 10, 20]; // seconds of song heard at each level
  const MAX = LEVELS[LEVELS.length - 1];
  const game = document.getElementById('game');
  const resultBox = document.getElementById('result');

  const songs = KDH.DATA.songs;
  if (!songs.length) {
    return KDH.emptyState(game, 'No songs yet. Put audio files in assets/songs/ and run "python build.py".');
  }
  const target = KDH.dailyPick(GAME, songs, { window: 10 }); // no song twice within any 10 days
  const startFraction = KDH.dailyRng('song-start')(); // where in the song today's snippet begins

  let state = KDH.load(GAME);
  if (!state || !Array.isArray(state.attempts)) state = { attempts: [], done: false, won: false };
  const level = () => (state.done ? LEVELS.length - 1 : Math.min(state.attempts.length, LEVELS.length - 1));

  // ---- Audio ----
  const audio = new Audio();
  audio.preload = 'auto';
  // Load the whole file into memory so seeking always works, even on servers without range requests.
  // (fetch isn't allowed when the page is opened straight from disk, so fall back to the plain file path.)
  let songUrl = KDH.encodePath(target.file);
  fetch(songUrl)
    .then((res) => (res.ok ? res.blob() : Promise.reject()))
    .then((blob) => { songUrl = URL.createObjectURL(blob); })
    .catch(() => {})
    .finally(() => { audio.src = songUrl; });
  let start = 0;
  let ready = false;
  let raf = 0;
  let stopAt = 0;

  audio.addEventListener('loadedmetadata', () => {
    const d = audio.duration;
    // Start somewhere random, but never closer than 20 s to the end of the song.
    start = isFinite(d) && d > MAX ? startFraction * (d - MAX) : 0;
    ready = true;
    playBtn.disabled = false;
  });
  audio.addEventListener('error', () => {
    playBtn.disabled = true;
    KDH.toast(`Couldn't load ${target.file}`);
  });

  function seek(t) {
    return new Promise((resolve) => {
      if (Math.abs(audio.currentTime - t) < 0.01) return resolve();
      const done = () => { audio.removeEventListener('seeked', done); resolve(); };
      audio.addEventListener('seeked', done);
      audio.currentTime = t;
      setTimeout(done, 1500);
    });
  }
  let guard = 0;
  function stop() {
    cancelAnimationFrame(raf);
    clearInterval(guard);
    audio.pause();
    playBtn.textContent = '▶';
    playBtn.setAttribute('aria-label', 'Play');
    progress.style.width = '0%';
  }
  function tick() {
    const t = audio.currentTime - start;
    progress.style.width = `${Math.min(100, (t / MAX) * 100)}%`;
    if (audio.currentTime >= stopAt || audio.ended) return stop();
    raf = requestAnimationFrame(tick);
  }
  async function play() {
    if (!audio.paused) return stop();
    if (!ready) return;
    stopAt = start + LEVELS[level()];
    await seek(start);
    try {
      await audio.play();
    } catch {
      return;
    }
    playBtn.textContent = '■';
    playBtn.setAttribute('aria-label', 'Stop');
    raf = requestAnimationFrame(tick);
    // Backup check: animation frames can be throttled, timers keep the cut-off precise.
    guard = setInterval(() => {
      if (audio.currentTime >= stopAt || audio.ended) stop();
    }, 10);
  }

  // ---- UI ----
  const progress = el('div', { class: 'progress' });
  const unlocked = el('div', { class: 'unlocked' });
  const timeline = el('div', { class: 'timeline' }, unlocked, progress,
    ...LEVELS.slice(0, -1).map((s) => el('div', { class: 'tick', style: `left:${(s / MAX) * 100}%` })));
  const labels = el('div', { class: 'timeline-labels' },
    ...LEVELS.map((s) => el('span', { style: `left:${Math.min(97, Math.max(3, (s / MAX) * 100))}%` }, `${s}s`)));
  const playBtn = el('button', { class: 'btn primary play-btn', type: 'button', 'aria-label': 'Play', disabled: true, onclick: play }, '▶');
  const skipBtn = el('button', { class: 'btn ghost', type: 'button' });
  const controls = el('div', { class: 'player-controls' }, playBtn, skipBtn);
  const inputBox = el('div');
  const attemptsBox = el('div', { class: 'attempts' });
  game.append(el('div', { class: 'player' }, timeline, labels, controls), inputBox, attemptsBox);

  function render() {
    const lv = level();
    unlocked.style.width = `${(LEVELS[lv] / MAX) * 100}%`;
    if (lv < LEVELS.length - 1) {
      const extra = +(LEVELS[lv + 1] - LEVELS[lv]).toFixed(1);
      skipBtn.textContent = `Skip (+${extra}s)`;
    } else {
      skipBtn.textContent = 'Give up';
    }
    skipBtn.hidden = state.done;
    attemptsBox.replaceChildren(
      ...LEVELS.map((s, i) => {
        const a = state.attempts[i];
        if (a) {
          return el('div', { class: `attempt ${a.type}` },
            a.type === 'skip' ? 'Skipped' : (a.type === 'right' ? '✓ ' : '✗ ') + a.title, el('small', {}, `${s}s`));
        }
        return el('div', { class: `attempt ${!state.done && i === lv ? 'current' : ''}` }, el('small', {}, `${s}s`));
      })
    );
  }

  function finish() {
    stop();
    input.disable();
    const listen = el('audio', { controls: true, preload: 'metadata', src: songUrl });
    listen.addEventListener('loadedmetadata', () => { listen.currentTime = start; }, { once: true });
    const squares = state.attempts.map((a) => ({ skip: '⬛', wrong: '🟥', right: '🟩' })[a.type]).join('');
    KDH.showResult(resultBox, {
      won: state.won,
      heading: state.won ? 'Nice ears!' : 'Out of time',
      body: [
        el('p', {}, "Today's song was"),
        el('p', { class: 'answer' }, target.title),
        state.won && el('p', {}, `Got it with ${LEVELS[state.attempts.length - 1]}s of audio.`),
        listen,
      ],
      shareText: `KPop Demon Hunters Daily #${KDH.puzzleNumber()} — Song\n🔊${squares}${'⬜'.repeat(LEVELS.length - state.attempts.length)}`,
    });
  }

  function miss(entry) {
    stop();
    state.attempts.push(entry);
    if (state.attempts.length >= LEVELS.length) {
      state.done = true;
      state.won = false;
    }
    KDH.save(GAME, state);
    render();
    if (state.done) finish();
  }

  skipBtn.addEventListener('click', () => {
    if (state.done) return;
    if (level() === LEVELS.length - 1 && !confirm('Give up and reveal the song?')) return;
    miss({ type: 'skip' });
  });

  const guessed = () => state.attempts.filter((a) => a.title).map((a) => a.title);
  const input = KDH.guessInput(inputBox, {
    placeholder: 'Type a song title…',
    getOptions: () => songs.map((s) => s.title).filter((t) => !guessed().includes(t)),
    onGuess(title) {
      if (title === target.title) {
        stop();
        state.attempts.push({ type: 'right', title });
        state.done = state.won = true;
        KDH.save(GAME, state);
        render();
        finish();
      } else {
        miss({ type: 'wrong', title });
      }
    },
  });

  render();
  if (state.done) {
    // wait for metadata so the "listen" player starts at today's snippet
    if (ready) finish();
    else {
      audio.addEventListener('loadedmetadata', finish, { once: true });
      audio.addEventListener('error', finish, { once: true });
    }
    input.disable();
  }
})();
