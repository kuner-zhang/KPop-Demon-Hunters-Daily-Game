/* Song guessing game. Snippet grows with every skip or wrong guess. */
// Press play to hear a short piece of today's song. Each wrong guess or skip unlocks a longer
// piece (see LEVELS). Guess the title before the last level runs out.
(function () {
  const { el } = KDH; // el() builds page elements (see js/common.js)
  const GAME = 'song'; // name used for this game's saved progress and daily pick

  // ---- Settings you can change ----
  const LEVELS = [0.5, 2, 5, 10, 20]; // seconds of song heard at each level
  // The longest snippet (the last number in LEVELS). The snippet's start is at least this far from the end.
  const MAX = LEVELS[LEVELS.length - 1];
  // The two empty areas in song.html that this file fills in.
  const game = document.getElementById('game');
  const resultBox = document.getElementById('result');

  // Every song from assets/songs/ (title + file), from build.py.
  const songs = KDH.DATA.songs;
  // No songs yet: show a message instead of the game.
  if (!songs.length) {
    return KDH.emptyState(game, 'No songs yet. Put audio files in assets/songs/ and run "python build.py".');
  }
  // Today's song. Change 10 to allow repeats sooner or later.
  const target = KDH.dailyPick(GAME, songs, { window: 10 }); // no song twice within any 10 days
  const startFraction = KDH.dailyRng('song-start')(); // where in the song today's snippet begins

  // Today's saved progress: one entry per attempt ({ type: 'skip' | 'wrong' | 'right', title }).
  let state = KDH.load(GAME);
  if (!state || !Array.isArray(state.attempts)) state = { attempts: [], done: false, won: false };
  // Which LEVELS entry is unlocked now (0 = first). Once the game is over, the full snippet.
  const level = () => (state.done ? LEVELS.length - 1 : Math.min(state.attempts.length, LEVELS.length - 1));

  // ---- Audio ----
  // The player that plays the snippet (it has no controls of its own; the ▶ button drives it).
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
  // Where today's clip starts in a song that's d seconds long: somewhere random (the same for
  // everyone today), but never closer than MAX seconds to the end.
  const clipStartFor = (d) => (isFinite(d) && d > MAX ? startFraction * (d - MAX) : 0);
  let start = 0; // where the snippet starts, in seconds
  let ready = false; // true once the song has loaded enough to play
  let raf = 0; // the running progress-bar animation
  let stopAt = 0; // the time (in seconds) the snippet stops at

  // Once the song's length is known: choose the start point and enable the ▶ button.
  audio.addEventListener('loadedmetadata', () => {
    const d = audio.duration;
    // Start somewhere random, but never closer than 20 s to the end of the song.
    start = clipStartFor(d);
    ready = true;
    playBtn.disabled = false;
  });
  // The file couldn't be played (missing or a format the browser doesn't support).
  audio.addEventListener('error', () => {
    playBtn.disabled = true;
    KDH.toast(`Couldn't load ${target.file}`);
  });

  // Jumps to time t (seconds) and waits until the player is there (at most 1.5 s).
  function seek(t) {
    return new Promise((resolve) => {
      if (Math.abs(audio.currentTime - t) < 0.01) return resolve();
      const done = () => { audio.removeEventListener('seeked', done); resolve(); };
      audio.addEventListener('seeked', done);
      audio.currentTime = t;
      setTimeout(done, 1500);
    });
  }
  let guard = 0; // the backup timer that stops playback (see play())
  // Stops playback and resets the ▶ button and progress bar.
  function stop() {
    cancelAnimationFrame(raf);
    clearInterval(guard);
    audio.pause();
    playBtn.textContent = '▶';
    playBtn.setAttribute('aria-label', 'Play');
    progress.style.width = '0%';
  }
  // Runs every screen refresh while playing: moves the progress bar, stops at the end of the snippet.
  function tick() {
    const t = audio.currentTime - start;
    progress.style.width = `${Math.min(100, (t / MAX) * 100)}%`;
    if (audio.currentTime >= stopAt || audio.ended) return stop();
    raf = requestAnimationFrame(tick);
  }
  // ▶ button: plays the unlocked snippet from the start point (or stops it if it's playing).
  async function play() {
    if (!audio.paused) return stop();
    if (!ready) return;
    stopAt = start + LEVELS[level()];
    await seek(start);
    try {
      await audio.play();
    } catch {
      return; // the browser blocked playback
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
  // The timeline bar: the unlocked part, the playing progress, and a tick mark at each level.
  const progress = el('div', { class: 'progress' });
  const unlocked = el('div', { class: 'unlocked' });
  const timeline = el('div', { class: 'timeline' }, unlocked, progress,
    ...LEVELS.slice(0, -1).map((s) => el('div', { class: 'tick', style: `left:${(s / MAX) * 100}%` })));
  // The "0.5s 2s 5s..." labels under the timeline.
  const labels = el('div', { class: 'timeline-labels' },
    ...LEVELS.map((s) => el('span', { style: `left:${Math.min(97, Math.max(3, (s / MAX) * 100))}%` }, `${s}s`)));
  // The ▶ button (disabled until the song has loaded) and the Skip / Give up button.
  const playBtn = el('button', { class: 'btn primary play-btn', type: 'button', 'aria-label': 'Play', disabled: true, onclick: play }, '▶');
  const skipBtn = el('button', { class: 'btn ghost', type: 'button' });
  const controls = el('div', { class: 'player-controls' }, playBtn, skipBtn);
  const inputBox = el('div'); // where the guess box goes
  const attemptsBox = el('div', { class: 'attempts' }); // the list of attempts under the guess box
  // Put everything on the page, top to bottom.
  game.append(el('div', { class: 'player' }, timeline, labels, controls), inputBox, attemptsBox);

  // Redraws the unlocked part of the timeline, the Skip button text and the attempts list.
  function render() {
    const lv = level();
    unlocked.style.width = `${(LEVELS[lv] / MAX) * 100}%`;
    // "Skip (+3s)" until the last level, then "Give up".
    if (lv < LEVELS.length - 1) {
      const extra = +(LEVELS[lv + 1] - LEVELS[lv]).toFixed(1);
      skipBtn.textContent = `Skip (+${extra}s)`;
    } else {
      skipBtn.textContent = 'Give up';
    }
    skipBtn.hidden = state.done;
    // One row per level: what was tried there (Skipped / ✗ wrong title / ✓ right title), or empty.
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

  // "1:05" from 65 seconds.
  const fmt = (t) => `${Math.floor(t / 60)}:${pad2(Math.floor(t % 60))}`;
  const pad2 = (n) => String(n).padStart(2, '0');

  // The player in the result panel: the whole song from the beginning. The highlighted part of
  // the bar is today's clip; "Jump to the clip" skips straight to it. Click the bar to move around.
  function fullPlayer() {
    const full = new Audio(songUrl);
    full.preload = 'metadata';
    let clipAt = 0; // where today's clip starts, once the song's length is known
    // The parts: ▶ button, the bar (played part + highlighted clip), the time, and the jump button.
    const btn = el('button', { class: 'btn primary full-play', type: 'button', 'aria-label': 'Play the whole song' }, '▶');
    const fill = el('div', { class: 'full-fill' });
    const clip = el('div', { class: 'full-clip', title: "Today's clip" });
    const bar = el('div', { class: 'full-bar', title: 'Click to jump to that point' }, fill, clip);
    const time = el('span', { class: 'full-time mono' }, '0:00');
    const jump = el('button', { class: 'btn', type: 'button', disabled: true }, 'Jump to the clip');
    const note = el('p', { class: 'full-note' }, el('span', { class: 'full-key' }), "Today's clip");

    // Once the song's length is known: place the highlight on the bar and enable the jump button.
    full.addEventListener('loadedmetadata', () => {
      const d = full.duration;
      clipAt = clipStartFor(d);
      clip.style.left = `${(clipAt / d) * 100}%`;
      clip.style.width = `${(Math.min(MAX, d - clipAt) / d) * 100}%`;
      time.textContent = `0:00 / ${fmt(d)}`;
      jump.textContent = `Jump to the clip (${fmt(clipAt)})`;
      jump.disabled = false;
    });
    // Fill the bar up to the current position and update the time.
    function update() {
      const d = full.duration || 1;
      fill.style.width = `${(full.currentTime / d) * 100}%`;
      time.textContent = `${fmt(full.currentTime)} / ${fmt(full.duration || 0)}`;
    }
    full.addEventListener('timeupdate', update); // while playing
    full.addEventListener('seeked', update); // after a jump
    // Keep the ▶ / ❚❚ button in step with the player.
    full.addEventListener('play', () => { btn.textContent = '❚❚'; btn.setAttribute('aria-label', 'Pause'); });
    full.addEventListener('pause', () => { btn.textContent = '▶'; btn.setAttribute('aria-label', 'Play the whole song'); });
    // ▶ plays (or pauses) from wherever it is: the very beginning at first.
    btn.addEventListener('click', () => (full.paused ? full.play().catch(() => {}) : full.pause()));
    // Clicking the bar jumps to that point of the song.
    bar.addEventListener('click', (e) => {
      if (!full.duration) return;
      const r = bar.getBoundingClientRect();
      full.currentTime = ((e.clientX - r.left) / r.width) * full.duration;
      update();
    });
    // "Jump to the clip": skip to the start of today's clip and play.
    jump.addEventListener('click', () => {
      full.currentTime = clipAt;
      update();
      full.play().catch(() => {});
    });

    return el('div', { class: 'full-player' },
      el('div', { class: 'full-row' }, btn, bar, time), el('div', { class: 'full-row' }, note, jump));
  }

  // Shows the result panel, with a player for the whole song (see fullPlayer above).
  function finish() {
    stop();
    input.disable();
    const listen = fullPlayer();
    // Squares for the shared result: ⬛ skip, 🟥 wrong, 🟩 right.
    const squares = state.attempts.map((a) => ({ skip: '⬛', wrong: '🟥', right: '🟩' })[a.type]).join('');
    KDH.showResult(resultBox, {
      won: state.won,
      stats: { game: GAME, tries: state.attempts.length, answer: target.title }, // for the 📊 Stats window
      heading: state.won ? 'Nice ears!' : 'Out of time',
      body: [
        el('p', {}, "Today's song was"),
        el('p', { class: 'answer' }, target.title),
        state.won && el('p', {}, `Got it with ${LEVELS[state.attempts.length - 1]}s of audio.`),
        listen,
      ],
      // The text "Share result" copies (⬜ for levels that weren't needed).
      shareText: `KPop Demon Hunters Daily #${KDH.puzzleNumber()} — Song\n🔊${squares}${'⬜'.repeat(LEVELS.length - state.attempts.length)}`,
    });
  }

  // A skip or wrong guess: record it, unlock the next level, or end the game after the last one.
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

  // Skip button (asks first when it's "Give up").
  skipBtn.addEventListener('click', () => {
    if (state.done) return;
    if (level() === LEVELS.length - 1 && !confirm('Give up and reveal the song?')) return;
    miss({ type: 'skip' });
  });

  // Titles already guessed (so they're left out of the suggestions).
  const guessed = () => state.attempts.filter((a) => a.title).map((a) => a.title);
  // The guess box (built by js/common.js).
  const input = KDH.guessInput(inputBox, {
    placeholder: 'Type a song title…',
    getOptions: () => songs.map((s) => s.title).filter((t) => !guessed().includes(t)),
    // Runs for every guess: right = game over (won), wrong = counts as a miss.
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

  // On page load: draw everything, and show the result straight away if today is already done.
  render();
  if (state.done) {
    // wait for the song to load first (so the clip's position is known)
    if (ready) finish();
    else {
      audio.addEventListener('loadedmetadata', finish, { once: true });
      audio.addEventListener('error', finish, { once: true });
    }
    input.disable();
  }
})();
