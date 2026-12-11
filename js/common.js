/* Shared helpers for every KPop Demon Hunters daily game.
   Every game page loads this file first (see the <script> tags at the bottom of each .html file).
   It picks each day's answer, saves progress, builds the guess box and the result panel, and
   adds the Daily | Infinite switch. The games use these helpers through KDH.something
   (e.g. KDH.dailyPick), listed at the very bottom of this file. */

// Everything is wrapped in a function that runs straight away, so the names used in here
// don't clash with names in the other script files.
(function () {
  // The game data (characters, quotes, songs...) written by build.py into data/generated.js.
  // If that file is missing, use empty lists so the pages still load and show "nothing yet".
  const DATA = window.GAME_DATA || {
    characters: { attributes: [], list: [] },
    quotes: [],
    hints: {},
    songs: [],
    pictures: {},
  };

  // ---------- Daily or Infinite ----------
  // ?mode=infinite: every page picks at random (no repeat rules), progress isn't saved, and
  // "New one" reloads the page for a fresh pick. Without it, the normal daily puzzles.
  // True when the page address ends in ?mode=infinite (or has &mode=infinite).
  const INFINITE = new URLSearchParams(location.search).get('mode') === 'infinite';
  // The same page with mode switched on or off (keeps any ?date=).
  function modeUrl(href, infinite) {
    const url = new URL(href, location.href); // turn e.g. "index.html" into a full address
    if (infinite) url.searchParams.set('mode', 'infinite'); // add ?mode=infinite
    else url.searchParams.delete('mode'); // or remove it
    return url.href;
  }
  // "New one" in Infinite mode: reloading the page makes a fresh random pick.
  const reroll = () => location.reload();

  // ---------- Dates ----------
  // The daily puzzle follows the player's local date. Add ?date=YYYY-MM-DD to the URL to preview another day.
  // The day that counts as puzzle #1. Months count from 0 here, so 11 = December.
  const EPOCH = Date.UTC(2026, 11, 8); // puzzle #1 = 8 Dec 2026 (launch day)
  // Adds a leading zero to one-digit numbers: 7 -> "07".
  const pad = (n) => String(n).padStart(2, '0');

  // Today's date as text, e.g. "2026-12-08". Used to label saved progress and to seed the daily picks.
  function todayKey() {
    // ?date=2027-01-15 in the address overrides today (for testing other days).
    const p = new URLSearchParams(location.search).get('date');
    if (p && /^\d{4}-\d{2}-\d{2}$/.test(p)) return p;
    // Otherwise the player's own local date.
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  // How many days a date is after EPOCH (EPOCH itself is day 0).
  function dayIndex(key = todayKey()) {
    const [y, m, d] = key.split('-').map(Number); // "2026-12-08" -> 2026, 12, 8
    return Math.round((Date.UTC(y, m - 1, d) - EPOCH) / 86400000); // 86400000 milliseconds = 1 day
  }
  // The puzzle number shown next to each page title (#1 on the EPOCH day).
  const puzzleNumber = () => dayIndex() + 1;

  // ---------- Seeded randomness ----------
  // "Seeded" random numbers: the same text always gives the same sequence of numbers, so every
  // player gets the same "random" answer on the same day. Nothing here needs changing.

  // Turns a piece of text into one big number (the seed).
  function seedFrom(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  // A small random number generator: each call returns the next number between 0 and 1.
  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // rng('some text') gives a random number generator that's the same for everyone using that text.
  const rng = (str) => {
    const r = mulberry32(seedFrom(str));
    r(); r(); // warm up
    return r;
  };
  // Shuffles a list in place, using the random number generator r (so the same r = the same shuffle).
  function shuffle(arr, r) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1)); // pick a random spot at or before i
      [arr[i], arr[j]] = [arr[j], arr[i]]; // swap the two items
    }
    return arr;
  }
  // ---------- Daily schedules ----------
  // No item repeats within any `window` consecutive days (default: the number of items n, so each item
  // is shown once before any comes back). Days count from EPOCH; dates before it aren't covered.
  //  - window >= n, or too few items to reshuffle safely (n < 2 × window − 2): one fixed shuffled order
  //    repeats. (For window = n this is the only order that works: day d and day d + n must match.)
  //  - Otherwise each cycle of n days is a fresh shuffle whose first window − 1 days skip the items
  //    shown in the previous cycle's last window − 1 days.
  // With fewer items than `window` (e.g. 6 songs), repeats can't be avoided; each still shows once per n days.
  // Remainder that's never negative: mod(-1, 5) = 4 (plain -1 % 5 would be -1).
  const mod = (a, n) => ((a % n) + n) % n;
  // A shuffled order of the numbers 0..n-1 that never changes for this game.
  const fixedOrder = (gameId, n) => shuffle([...Array(n).keys()], rng(`${gameId}|order`));

  // Returns dayAt(day) -> item index. `order` replaces the fixed order (see dailyQuotes).
  function schedule(gameId, n, window = n, order = null) {
    const w = Math.min(window, n); // the window can't be longer than the number of items
    // Case 1: one fixed order that repeats every n days.
    if (w >= n || n < 2 * w - 2) {
      const perm = order || fixedOrder(gameId, n);
      return (day) => perm[mod(day, n)];
    }
    // Case 2: a fresh shuffle every n days (a "deck"), whose start avoids the end of the deck before.
    const decks = []; // decks[c] = order for cycle c, each built from the one before
    const deck = (c) => {
      // Build decks one after another until deck number c exists.
      while (decks.length <= c) {
        const k = decks.length;
        const fresh = shuffle([...Array(n).keys()], rng(`${gameId}|deck|${k}`));
        if (k === 0) { decks.push(fresh); continue; } // the first deck has nothing before it
        // The items shown at the end of the previous deck...
        const recent = new Set(decks[k - 1].slice(n - (w - 1)));
        // ...can't be in the first w - 1 days of this deck: fill those days with other items first,
        const head = fresh.filter((i) => !recent.has(i)).slice(0, w - 1);
        const taken = new Set(head);
        // then the rest in shuffled order.
        decks.push([...head, ...fresh.filter((i) => !taken.has(i))]);
      }
      return decks[c];
    };
    // Day number -> which deck (day / n) -> which place in that deck (day mod n).
    return (day) => deck(Math.max(0, Math.floor(day / n)))[mod(day, n)];
  }

  // Today's item. If it's in `avoid`, the stand-in is the item whose nearest other showing is furthest away.
  function pickToday(items, dayAt, avoid = []) {
    const n = items.length;
    if (!n) return null; // nothing to pick from
    // Infinite mode: any item at random, except ones in `avoid`.
    if (INFINITE) {
      const open = items.filter((item) => !avoid.includes(item));
      return open.length ? open[Math.floor(Math.random() * open.length)] : null;
    }
    // Daily mode: today's item from the schedule.
    const day = dayIndex();
    const today = items[dayAt(day)];
    if (!avoid.includes(today)) return today;
    // Today's item isn't allowed: for each other item, find how many days away its nearest
    // showing is (before or after today), and pick the one with the biggest gap.
    let best = null;
    let bestGap = -1;
    items.forEach((item, i) => {
      if (avoid.includes(item)) return;
      let gap = n;
      for (let d = 1; d < gap; d++) {
        if (dayAt(day + d) === i || dayAt(day - d) === i) gap = d;
      }
      if (gap > bestGap) [best, bestGap] = [item, gap];
    });
    return best;
  }

  // Pick today's item for a game. Options: `window` (see above) and `avoid`.
  // Used as e.g. KDH.dailyPick('song', songs, { window: 10 }) in js/song.js.
  function dailyPick(gameId, items, { window, avoid = [] } = {}) {
    if (!items.length) return null;
    return pickToday(items, schedule(gameId, items.length, window), avoid);
  }
  // A random number generator that's the same for everyone today (e.g. where the song snippet
  // starts, which emojis show). In Infinite mode it's truly random instead.
  const dailyRng = (gameId) => (INFINITE ? Math.random : rng(`${gameId}|${todayKey()}`));

  // Today's "Who Said It?" quotes. Easy draws from "e" and "b" lines, Hard from "h" and "b" lines, and
  // each follows its own fixed order (no line twice within as many days as it has lines).
  // A "b" line is never both quotes on one day. Easy shows a line every nE days and Hard every nH days,
  // so they meet only if the line's two positions match modulo g = gcd(nE, nH); Hard's order is
  // rearranged so they don't. When that's impossible (g = 1, or too many "b" lines), Hard takes a
  // stand-in line on those days, which then also shows up a second time within Hard's window.
  // Returns { e: today's easy quote, h: today's hard quote }.
  let infiniteQuotes = null;
  function dailyQuotes() {
    // In Infinite mode, pick once per page load, so switching Easy/Hard doesn't change the quotes.
    if (INFINITE && infiniteQuotes) return infiniteQuotes;
    infiniteQuotes = INFINITE ? pickQuotes() : null;
    return infiniteQuotes || pickQuotes();
  }
  function pickQuotes() {
    // The lines each difficulty can use: its own letter plus "b" (both).
    const pool = (d) => DATA.quotes.filter((q) => q.difficulty === d || q.difficulty === 'b');
    const E = pool('e');
    const H = pool('h');
    // Each difficulty's fixed shuffled order.
    const eOrder = E.length ? fixedOrder('quote-easy', E.length) : [];
    const hOrder = H.length ? fixedOrder('quote-hard', H.length) : [];
    // Rearrange Hard's order so a "b" line never lands on the same day in both (see the note above).
    const g = gcd(E.length, H.length);
    if (g > 1) {
      // Where each line sits in Easy's order.
      const easySlot = new Map(eOrder.map((qi, slot) => [E[qi], slot]));
      // True if line q at place `slot` in Hard's order would land on the same day as in Easy.
      const clash = (q, slot) => easySlot.has(q) && mod(easySlot.get(q) - slot, g) === 0;
      for (let i = 0; i < hOrder.length; i++) {
        if (!clash(H[hOrder[i]], i)) continue;
        // Swap with a slot where both lines are then clash-free (so earlier slots stay fixed too).
        const j = hOrder.findIndex((qj, j) => !clash(H[hOrder[i]], j) && !clash(H[qj], i));
        if (j >= 0) [hOrder[i], hOrder[j]] = [hOrder[j], hOrder[i]];
      }
    }
    // Easy picks first; Hard is told to avoid whatever Easy picked.
    const e = E.length ? pickToday(E, schedule('quote-easy', E.length, E.length, eOrder)) : null;
    const h = H.length ? pickToday(H, schedule('quote-hard', H.length, H.length, hOrder), e ? [e] : []) : null;
    return { e, h };
  }
  // Greatest common divisor: the biggest number that divides both a and b (gcd(4, 6) = 2).
  function gcd(a, b) {
    return b ? gcd(b, a % b) : a;
  }

  // ---------- Saved progress ----------
  // Progress is saved in the browser (localStorage) under a name like "kdh:character:2026-12-08",
  // so each day starts fresh. The "kdh:" prefix keeps it apart from other sites' saved data.
  const storeKey = (gameId) => `kdh:${gameId}:${todayKey()}`;
  const memory = new Map(); // Infinite mode: this page load only
  // Read a game's saved progress (or null if there's none yet).
  function load(gameId) {
    if (INFINITE) return memory.has(gameId) ? JSON.parse(memory.get(gameId)) : null;
    try {
      return JSON.parse(localStorage.getItem(storeKey(gameId)));
    } catch {
      return null; // saved data unreadable or storage blocked: start fresh
    }
  }
  // Save a game's progress.
  function save(gameId, state) {
    if (INFINITE) return void memory.set(gameId, JSON.stringify(state));
    try {
      localStorage.setItem(storeKey(gameId), JSON.stringify(state));
    } catch {} // storage blocked (e.g. private browsing): the game still works, it just isn't saved
  }

  // ---------- Stats ----------
  // Every finished daily game is recorded in the browser under "kdh:stats:<game>", one entry per day:
  //   { "2026-12-08": { won: true, tries: 3, answer: "Rumi" }, ... }
  // (tries = guesses used, or song levels used). Infinite mode games aren't recorded.
  // The "📊 Stats" button on each game page shows them (showStats below).
  const statsKey = (gameId) => `kdh:stats:${gameId}`;
  // How many tries a day's saved progress used (each game saves its progress a bit differently).
  function triesOf(s) {
    if (Array.isArray(s.guesses)) return s.guesses.length; // character: every guess, the right one included
    if (Array.isArray(s.attempts)) return s.attempts.length; // song: skips and guesses
    return (s.wrong || []).length + (s.won ? 1 : 0); // quote, picture, emoji: wrong guesses (+ the right one)
  }
  // Records today's result for a game (called by showResult when a game ends).
  function record(gameId, result) {
    if (INFINITE) return;
    try {
      const all = JSON.parse(localStorage.getItem(statsKey(gameId))) || {};
      all[todayKey()] = result;
      localStorage.setItem(statsKey(gameId), JSON.stringify(all));
    } catch {} // storage blocked: no stats
  }
  // Every recorded day for a game: { date: { won, tries, answer } }.
  function readStats(gameId) {
    let days = {};
    try { days = JSON.parse(localStorage.getItem(statsKey(gameId))) || {}; } catch {}
    // Days finished before stats existed: worked out from that day's saved progress (answer unknown).
    try {
      const prefix = `kdh:${gameId}:`;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i) || '';
        const date = k.startsWith(prefix) ? k.slice(prefix.length) : '';
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || days[date]) continue;
        const s = JSON.parse(localStorage.getItem(k));
        if (s && s.done) days[date] = { won: !!s.won, tries: triesOf(s) };
      }
    } catch {}
    return days;
  }
  // The totals: games played, wins, current and best streak (wins on back-to-back days), and how
  // many wins took 1 try, 2 tries...
  function summarise(days) {
    const dates = Object.keys(days).sort();
    const wonOn = new Map(dates.map((d) => [dayIndex(d), days[d].won])); // day number -> won?
    let best = 0, run = 0, prev = null;
    for (const d of dates) {
      const i = dayIndex(d);
      run = days[d].won ? (run && i === prev + 1 ? run + 1 : 1) : 0;
      best = Math.max(best, run);
      prev = i;
    }
    // Current streak: count back from today (or from yesterday, if today isn't finished yet).
    let current = 0, i = dayIndex();
    if (!wonOn.has(i)) i--;
    while (wonOn.get(i) === true) { current++; i--; }
    const dist = {};
    for (const d of dates) if (days[d].won) dist[days[d].tries] = (dist[days[d].tries] || 0) + 1;
    const wins = dates.filter((d) => days[d].won).length;
    return { dates, played: dates.length, wins, current, best, dist };
  }
  // "Tue 8 Dec" from "2026-12-08".
  function niceDate(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d))
      .toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  }
  // One game's stats: four totals, a bar chart of tries, then every previous day (newest first).
  function statsSection(gameId, label) {
    const days = readStats(gameId);
    const s = summarise(days);
    const word = gameId === 'song' ? ['try', 'tries'] : ['guess', 'guesses'];
    const tries = (n) => `${n} ${n === 1 ? word[0] : word[1]}`;
    const total = (n, what) => el('div', { class: 'stat' }, el('b', {}, String(n)), el('span', {}, what));
    const losses = s.played - s.wins;
    const most = Math.max(1, losses, ...Object.values(s.dist)); // the longest bar
    // One bar of the chart: its width shows how many games ended that way.
    const bar = (name, n, cls) => el('div', { class: 'dist-row' },
      el('span', { class: 'dist-label' }, name),
      el('div', { class: `dist-bar ${cls}`, style: `width: ${Math.max(8, (n / most) * 100)}%` }, String(n)));
    const triesSeen = Object.keys(s.dist).map(Number);
    const maxTries = Math.max(0, ...triesSeen);
    return el('section', { class: 'stats-game' },
      label && el('h3', {}, label),
      el('div', { class: 'stat-totals' },
        total(s.played, 'Played'),
        total(s.played ? Math.round((s.wins / s.played) * 100) : 0, 'Win %'),
        total(s.current, 'Current streak'),
        total(s.best, 'Best streak')),
      s.played
        ? [
            el('h4', {}, `Wins by number of ${word[1]}`),
            el('div', { class: 'dist' },
              ...Array.from({ length: maxTries }, (_, k) => bar(String(k + 1), s.dist[k + 1] || 0, 'won')),
              losses > 0 && bar('✗', losses, 'lost')), // the losses bar, if there are any
            el('h4', {}, 'Previous days'),
            el('ol', { class: 'history' },
              ...s.dates.slice().reverse().map((d) => {
                const r = days[d];
                return el('li', { class: r.won ? 'won' : 'lost' },
                  el('span', { class: 'h-date' }, `${dayIndex(d) >= 0 ? `#${dayIndex(d) + 1} · ` : ''}${niceDate(d)}`), // puzzle # and date
                  el('span', { class: 'h-answer' }, r.answer || ''),
                  el('span', { class: 'h-result' }, r.won ? `✓ ${tries(r.tries)}` : '✗ missed'));
              })),
          ]
        : el('p', { class: 'stats-empty' }, 'No finished daily games yet.'));
  }
  // Opens the stats window for this page's game (both difficulties on the quote page).
  function showStats() {
    const page = pageId();
    const parts = page === 'quote' ? [['quote-easy', 'Easy'], ['quote-hard', 'Hard']] : [[page, '']];
    const close = () => dlg.close();
    const dlg = el('dialog', { class: 'stats' },
      el('div', { class: 'stats-inner' },
        el('div', { class: 'stats-top' },
          el('h2', {}, 'Your stats'),
          el('button', { class: 'link-btn', type: 'button', onclick: close }, 'Close ✕')),
        ...parts.map(([id, label]) => statsSection(id, label)),
        el('p', { class: 'stats-note' }, "Saved in this browser only. Infinite mode games aren't counted.")));
    dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); }); // click outside the box
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  }

  // ---------- DOM ----------
  // el() builds a piece of the page. el('p', { class: 'note' }, 'Hello') makes <p class="note">Hello</p>.
  //  - attrs: the element's attributes. 'class' and 'style' are set directly; names starting with
  //    'on' (onclick, oninput...) attach a function to run when that happens.
  //  - children: text and/or other elements to put inside it. Empty ones (null, false) are skipped.
  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue; // skip attributes that are switched off
      if (k === 'class') node.className = v;
      else if (k === 'style') node.style.cssText = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v); // onclick -> 'click'
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) {
      if (c == null || c === false) continue;
      node.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return node;
  }
  // Makes a file path safe to use in an address (e.g. spaces in "Baby Saja/pic 1.png" become %20).
  const encodePath = (p) => p.split('/').map(encodeURIComponent).join('/');

  // ---------- Guess box with autocomplete ----------
  // Shows every remaining option that starts with what has been typed (case-insensitive).
  // Used by every game: guessInput(where, { getOptions, onGuess, placeholder, buttonLabel }).
  //  - getOptions(): the names that can still be guessed.
  //  - onGuess(name): runs when the player submits a valid name.
  function guessInput(root, { getOptions, onGuess, placeholder = 'Type a name…', buttonLabel = 'Guess' }) {
    root.classList.add('guess');
    // The text box. The extra settings stop phones auto-correcting names, and tell screen
    // readers it has a suggestion list.
    const input = el('input', {
      type: 'text',
      placeholder,
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      role: 'combobox',
      'aria-autocomplete': 'list',
      'aria-expanded': 'false',
    });
    // The drop-down list of suggestions under the box (hidden until you type).
    const list = el('ul', { class: 'suggestions', role: 'listbox', hidden: true });
    const field = el('div', { class: 'guess-field' }, input, list);
    // The Guess button.
    const btn = el('button', { class: 'btn primary', type: 'button' }, buttonLabel);
    root.append(field, btn);

    let matches = []; // the suggestions currently shown
    let active = 0; // which suggestion is highlighted (moved with the arrow keys)

    // Hide the suggestion list.
    function close() {
      list.hidden = true;
      input.setAttribute('aria-expanded', 'false');
    }
    // Redraw the suggestion list for what's typed so far.
    function render() {
      const q = input.value.trim().toLowerCase();
      list.replaceChildren();
      if (!q) {
        matches = [];
        return close(); // nothing typed: no list
      }
      // Every option starting with what's typed, in alphabetical order.
      matches = getOptions()
        .filter((o) => o.toLowerCase().startsWith(q))
        .sort((a, b) => a.localeCompare(b));
      if (!matches.length) {
        list.append(el('li', { class: 'empty' }, 'No matches'));
      } else {
        active = Math.max(0, Math.min(active, matches.length - 1));
        matches.forEach((m, i) => {
          // One suggestion, with the typed part in bold.
          const li = el(
            'li',
            { role: 'option', class: i === active ? 'active' : '', 'aria-selected': String(i === active) },
            el('strong', {}, m.slice(0, q.length)),
            m.slice(q.length)
          );
          // Clicking a suggestion guesses it. (mousedown, so it happens before the box loses focus.)
          li.addEventListener('mousedown', (e) => {
            e.preventDefault();
            submit(m);
          });
          list.append(li);
        });
      }
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      list.querySelector('.active')?.scrollIntoView({ block: 'nearest' }); // keep the highlighted one in view
    }
    // Make a guess. `value` is a clicked suggestion, or null to use what's typed.
    function submit(value) {
      if (input.disabled) return;
      const q = input.value.trim().toLowerCase();
      const options = getOptions();
      // Use the clicked suggestion, else an exact match of what's typed, else the highlighted suggestion.
      value = value || options.find((o) => o.toLowerCase() === q) || (q && matches[active]);
      // Not a valid name: shake the box (the 'shake' animation is in style.css) and do nothing else.
      if (!value || !options.includes(value)) {
        root.classList.remove('shake');
        void root.offsetWidth; // restarts the animation if it's already playing
        root.classList.add('shake');
        return;
      }
      // Valid: clear the box and tell the game.
      input.value = '';
      matches = [];
      active = 0;
      close();
      onGuess(value);
      input.focus();
    }

    // Typing updates the suggestions.
    input.addEventListener('input', () => {
      active = 0;
      render();
    });
    input.addEventListener('focus', render);
    input.addEventListener('blur', () => setTimeout(close, 100)); // short delay so a click on a suggestion still counts
    // Keyboard: arrows move the highlight, Enter guesses, Tab fills in the highlighted name, Escape closes.
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' && matches.length) {
        e.preventDefault();
        active = (active + 1) % matches.length;
        render();
      } else if (e.key === 'ArrowUp' && matches.length) {
        e.preventDefault();
        active = (active - 1 + matches.length) % matches.length;
        render();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        submit(matches.length && !list.hidden ? matches[active] : null);
      } else if (e.key === 'Tab' && matches.length && !list.hidden) {
        e.preventDefault();
        input.value = matches[active];
        render();
      } else if (e.key === 'Escape') {
        close();
      }
    });
    btn.addEventListener('click', () => submit(null));

    // What the game gets back: the text box itself, disable() (hides the box once the game is
    // over), and focus() (puts the cursor in the box).
    return {
      input,
      disable() {
        input.disabled = true;
        btn.disabled = true;
        close();
        root.hidden = true;
      },
      focus: () => input.focus(),
    };
  }

  // ---------- Result panel, countdown, sharing ----------
  // Milliseconds until the player's local midnight (when the next puzzle starts).
  function msToMidnight() {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    return next - now;
  }
  // Shows a "hh:mm:ss" countdown to midnight in `node`, updated every second.
  function countdown(node) {
    const tick = () => {
      const s = Math.max(0, Math.floor(msToMidnight() / 1000));
      node.textContent = `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
    };
    tick();
    setInterval(tick, 1000);
  }

  // A small message that pops up at the bottom of the screen for 1.8 seconds (e.g. "Copied").
  function toast(msg) {
    let t = document.querySelector('.toast');
    if (!t) document.body.append((t = el('div', { class: 'toast', role: 'status' })));
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove('show'), 1800); // 1800 ms = how long it stays
  }

  // "Share result": copies the text to the clipboard, or shows it in a box to copy by hand
  // if the browser doesn't allow that.
  async function share(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast('Copied to clipboard');
    } catch {
      prompt('Copy your result:', text);
    }
  }

  // The panel shown when a game ends.
  //  - won: true = green "won" style, false = red "lost" style
  //  - heading: the big title, e.g. "You found them!"
  //  - body: extra lines under the heading (the answer, number of guesses...)
  //  - shareText: what "Share result" copies
  //  - stats: { game, tries, answer } to record for the 📊 Stats window
  function showResult(container, { won, heading, body = [], shareText, stats }) {
    if (stats) record(stats.game, { won: !!won, tries: stats.tries, answer: stats.answer });
    const timer = el('span', { class: 'mono' });
    const panel = el(
      'section',
      { class: `result ${won ? 'won' : 'lost'}` },
      el('h2', {}, heading),
      ...body,
      // The buttons: "New one" in Infinite mode, else "Share result"; then "Other games".
      el(
        'div',
        { class: 'result-actions' },
        INFINITE
          ? el('button', { class: 'btn primary', type: 'button', onclick: reroll }, 'New one ↻')
          : shareText && el('button', { class: 'btn primary', type: 'button', onclick: () => share(shareText) }, 'Share result'),
        el('a', { class: 'btn', href: modeUrl('index.html', INFINITE) }, 'Other games')
      ),
      // "Next puzzle in hh:mm:ss" (daily mode only).
      !INFINITE && el('p', { class: 'next' }, 'Next puzzle in ', timer)
    );
    if (!INFINITE) countdown(timer);
    container.replaceChildren(panel);
    container.hidden = false;
    panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); // scroll so the panel is visible
  }

  // The message shown when a game has nothing to play yet (e.g. "No songs yet...").
  function emptyState(container, message) {
    container.replaceChildren(el('div', { class: 'empty-state' }, el('p', {}, message)));
  }

  // Fills in the puzzle number next to each page's title (the element with data-puzzle-no in
  // the .html file): "#12" in daily mode, "∞" in Infinite mode. Then adds the mode switch.
  function setHeaderDate() {
    const n = document.querySelector('[data-puzzle-no]');
    if (n) n.textContent = INFINITE ? '∞' : `#${puzzleNumber()}`;
    addModeSwitch();
  }

  // Daily | Infinite switch under each page's subtitle, plus "New one" in Infinite mode.
  function addModeSwitch() {
    const sub = document.querySelector('.game-sub'); // the subtitle under the page title
    if (!sub) return;
    // One button of the switch. Clicking the one that isn't active reloads the page in that mode.
    const btn = (label, infinite) => el('button', {
      type: 'button',
      class: INFINITE === infinite ? 'active' : '',
      'aria-pressed': String(INFINITE === infinite),
      onclick: () => { if (INFINITE !== infinite) location.href = modeUrl(location.href, infinite); },
    }, label);
    // The switch, and (on game pages) the "New one" button in Infinite mode and the Stats button.
    const gamePage = !!document.getElementById('game');
    const bar = el('div', { class: 'play-mode' },
      el('div', { class: 'mode-toggle', role: 'group', 'aria-label': 'Play mode' }, btn('Daily', false), btn('Infinite ∞', true)),
      INFINITE && gamePage &&
        el('button', { class: 'btn', type: 'button', onclick: reroll, title: 'Skip to a new random one' }, 'New one ↻'),
      gamePage && el('button', { class: 'btn', type: 'button', onclick: showStats, title: 'Your results on previous days' }, '📊 Stats'));
    sub.after(bar);
    // Keep Infinite mode when moving between pages.
    if (INFINITE) {
      document.querySelectorAll('a[href$=".html"]').forEach((a) => { a.href = modeUrl(a.getAttribute('href'), true); });
    }
  }
  // Run setHeaderDate once the page has loaded.
  document.addEventListener('DOMContentLoaded', setHeaderDate);

  // ---------- Website images from assets/site/ ----------
  // build.py lists the images it found in assets/site/ (background, logo, cards...).
  const SITE = DATA.site || {};
  // The path of a website image by its name (e.g. 'logo'), or null if there isn't one.
  const siteImage = (key) => (SITE[key] ? encodePath(SITE[key]) : null);
  // Which page this is: 'home', 'character', 'quote', 'song', 'picture' or 'emoji'.
  function pageId() {
    const file = location.pathname.split('/').pop().replace(/\.html$/, '');
    return !file || file === 'index' ? 'home' : file;
  }
  // Puts the background picture, logo and tab icon on the page, if they exist.
  function applySiteImages() {
    // Background: a page-specific one (background-quote.png) wins over the general one (background.png).
    const bg = siteImage(`background-${pageId()}`) || siteImage('background');
    if (bg) {
      // Full URL, because a relative url() inside a CSS variable resolves against the css/ folder.
      document.body.style.setProperty('--bg-image', `url("${new URL(bg, location.href).href}")`);
      document.body.classList.add('has-bg'); // turns on the "body.has-bg" style in style.css
    }
    // Logo: added in front of the site name at the top left.
    const logo = siteImage('logo');
    const brand = document.querySelector('.brand');
    if (logo && brand) {
      brand.prepend(el('img', { class: 'brand-logo', src: logo, alt: '' }));
    }
    // Browser tab icon: favicon, or the logo if there's no favicon.
    const favicon = siteImage('favicon') || logo;
    if (favicon) document.head.append(el('link', { rel: 'icon', href: favicon }));
  }
  document.addEventListener('DOMContentLoaded', applySiteImages);

  // What the game files can use, as KDH.name (e.g. KDH.dailyPick, KDH.el, KDH.DATA).
  window.KDH = {
    DATA,
    todayKey,
    dayIndex,
    puzzleNumber,
    rng,
    dailyPick,
    dailyQuotes,
    infinite: INFINITE,
    showStats,
    dailyRng,
    load,
    save,
    el,
    encodePath,
    guessInput,
    showResult,
    emptyState,
    share,
    toast,
    characterNames: () => DATA.characters.list.map((c) => c.name), // every character's name
    siteImage,
  };
})();
