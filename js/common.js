/* Shared helpers for every KPop Demon Hunters daily game. */
(function () {
  const DATA = window.GAME_DATA || {
    characters: { attributes: [], list: [] },
    quotes: [],
    hints: {},
    songs: [],
    pictures: {},
  };

  // ---------- Dates ----------
  // The daily puzzle follows the player's local date. Add ?date=YYYY-MM-DD to the URL to preview another day.
  const EPOCH = Date.UTC(2026, 11, 8); // puzzle #1 = 8 Dec 2026 (launch day)
  const pad = (n) => String(n).padStart(2, '0');

  function todayKey() {
    const p = new URLSearchParams(location.search).get('date');
    if (p && /^\d{4}-\d{2}-\d{2}$/.test(p)) return p;
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  function dayIndex(key = todayKey()) {
    const [y, m, d] = key.split('-').map(Number);
    return Math.round((Date.UTC(y, m - 1, d) - EPOCH) / 86400000);
  }
  const puzzleNumber = () => dayIndex() + 1;

  // ---------- Seeded randomness ----------
  function seedFrom(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rng = (str) => {
    const r = mulberry32(seedFrom(str));
    r(); r(); // warm up
    return r;
  };
  function shuffle(arr, r) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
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
  const mod = (a, n) => ((a % n) + n) % n;
  const fixedOrder = (gameId, n) => shuffle([...Array(n).keys()], rng(`${gameId}|order`));

  // Returns dayAt(day) -> item index. `order` replaces the fixed order (see dailyQuotes).
  function schedule(gameId, n, window = n, order = null) {
    const w = Math.min(window, n);
    if (w >= n || n < 2 * w - 2) {
      const perm = order || fixedOrder(gameId, n);
      return (day) => perm[mod(day, n)];
    }
    const decks = []; // decks[c] = order for cycle c, each built from the one before
    const deck = (c) => {
      while (decks.length <= c) {
        const k = decks.length;
        const fresh = shuffle([...Array(n).keys()], rng(`${gameId}|deck|${k}`));
        if (k === 0) { decks.push(fresh); continue; }
        const recent = new Set(decks[k - 1].slice(n - (w - 1)));
        const head = fresh.filter((i) => !recent.has(i)).slice(0, w - 1);
        const taken = new Set(head);
        decks.push([...head, ...fresh.filter((i) => !taken.has(i))]);
      }
      return decks[c];
    };
    return (day) => deck(Math.max(0, Math.floor(day / n)))[mod(day, n)];
  }

  // Today's item. If it's in `avoid`, the stand-in is the item whose nearest other showing is furthest away.
  function pickToday(items, dayAt, avoid = []) {
    const n = items.length;
    if (!n) return null;
    const day = dayIndex();
    const today = items[dayAt(day)];
    if (!avoid.includes(today)) return today;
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
  function dailyPick(gameId, items, { window, avoid = [] } = {}) {
    if (!items.length) return null;
    return pickToday(items, schedule(gameId, items.length, window), avoid);
  }
  const dailyRng = (gameId) => rng(`${gameId}|${todayKey()}`);

  // Today's "Who Said It?" quotes. Easy draws from "e" and "b" lines, Hard from "h" and "b" lines, and
  // each follows its own fixed order (no line twice within as many days as it has lines).
  // A "b" line is never both quotes on one day. Easy shows a line every nE days and Hard every nH days,
  // so they meet only if the line's two positions match modulo g = gcd(nE, nH); Hard's order is
  // rearranged so they don't. When that's impossible (g = 1, or too many "b" lines), Hard takes a
  // stand-in line on those days, which then also shows up a second time within Hard's window.
  function dailyQuotes() {
    const pool = (d) => DATA.quotes.filter((q) => q.difficulty === d || q.difficulty === 'b');
    const E = pool('e');
    const H = pool('h');
    const eOrder = E.length ? fixedOrder('quote-easy', E.length) : [];
    const hOrder = H.length ? fixedOrder('quote-hard', H.length) : [];
    const g = gcd(E.length, H.length);
    if (g > 1) {
      const easySlot = new Map(eOrder.map((qi, slot) => [E[qi], slot]));
      const clash = (q, slot) => easySlot.has(q) && mod(easySlot.get(q) - slot, g) === 0;
      for (let i = 0; i < hOrder.length; i++) {
        if (!clash(H[hOrder[i]], i)) continue;
        // Swap with a slot where both lines are then clash-free (so earlier slots stay fixed too).
        const j = hOrder.findIndex((qj, j) => !clash(H[hOrder[i]], j) && !clash(H[qj], i));
        if (j >= 0) [hOrder[i], hOrder[j]] = [hOrder[j], hOrder[i]];
      }
    }
    const e = E.length ? pickToday(E, schedule('quote-easy', E.length, E.length, eOrder)) : null;
    const h = H.length ? pickToday(H, schedule('quote-hard', H.length, H.length, hOrder), e ? [e] : []) : null;
    return { e, h };
  }
  function gcd(a, b) {
    return b ? gcd(b, a % b) : a;
  }

  // ---------- Saved progress ----------
  const storeKey = (gameId) => `kdh:${gameId}:${todayKey()}`;
  function load(gameId) {
    try {
      return JSON.parse(localStorage.getItem(storeKey(gameId)));
    } catch {
      return null;
    }
  }
  function save(gameId, state) {
    try {
      localStorage.setItem(storeKey(gameId), JSON.stringify(state));
    } catch {}
  }

  // ---------- DOM ----------
  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k === 'class') node.className = v;
      else if (k === 'style') node.style.cssText = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) {
      if (c == null || c === false) continue;
      node.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return node;
  }
  const encodePath = (p) => p.split('/').map(encodeURIComponent).join('/');

  // ---------- Guess box with autocomplete ----------
  // Shows every remaining option that starts with what has been typed (case-insensitive).
  function guessInput(root, { getOptions, onGuess, placeholder = 'Type a name…', buttonLabel = 'Guess' }) {
    root.classList.add('guess');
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
    const list = el('ul', { class: 'suggestions', role: 'listbox', hidden: true });
    const field = el('div', { class: 'guess-field' }, input, list);
    const btn = el('button', { class: 'btn primary', type: 'button' }, buttonLabel);
    root.append(field, btn);

    let matches = [];
    let active = 0;

    function close() {
      list.hidden = true;
      input.setAttribute('aria-expanded', 'false');
    }
    function render() {
      const q = input.value.trim().toLowerCase();
      list.replaceChildren();
      if (!q) {
        matches = [];
        return close();
      }
      matches = getOptions()
        .filter((o) => o.toLowerCase().startsWith(q))
        .sort((a, b) => a.localeCompare(b));
      if (!matches.length) {
        list.append(el('li', { class: 'empty' }, 'No matches'));
      } else {
        active = Math.max(0, Math.min(active, matches.length - 1));
        matches.forEach((m, i) => {
          const li = el(
            'li',
            { role: 'option', class: i === active ? 'active' : '', 'aria-selected': String(i === active) },
            el('strong', {}, m.slice(0, q.length)),
            m.slice(q.length)
          );
          li.addEventListener('mousedown', (e) => {
            e.preventDefault();
            submit(m);
          });
          list.append(li);
        });
      }
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      list.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
    }
    function submit(value) {
      if (input.disabled) return;
      const q = input.value.trim().toLowerCase();
      const options = getOptions();
      value = value || options.find((o) => o.toLowerCase() === q) || (q && matches[active]);
      if (!value || !options.includes(value)) {
        root.classList.remove('shake');
        void root.offsetWidth;
        root.classList.add('shake');
        return;
      }
      input.value = '';
      matches = [];
      active = 0;
      close();
      onGuess(value);
      input.focus();
    }

    input.addEventListener('input', () => {
      active = 0;
      render();
    });
    input.addEventListener('focus', render);
    input.addEventListener('blur', () => setTimeout(close, 100));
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
  function msToMidnight() {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    return next - now;
  }
  function countdown(node) {
    const tick = () => {
      const s = Math.max(0, Math.floor(msToMidnight() / 1000));
      node.textContent = `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
    };
    tick();
    setInterval(tick, 1000);
  }

  function toast(msg) {
    let t = document.querySelector('.toast');
    if (!t) document.body.append((t = el('div', { class: 'toast', role: 'status' })));
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove('show'), 1800);
  }

  async function share(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast('Copied to clipboard');
    } catch {
      prompt('Copy your result:', text);
    }
  }

  function showResult(container, { won, heading, body = [], shareText }) {
    const timer = el('span', { class: 'mono' });
    const panel = el(
      'section',
      { class: `result ${won ? 'won' : 'lost'}` },
      el('h2', {}, heading),
      ...body,
      el(
        'div',
        { class: 'result-actions' },
        shareText && el('button', { class: 'btn primary', type: 'button', onclick: () => share(shareText) }, 'Share result'),
        el('a', { class: 'btn', href: 'index.html' }, 'Other games')
      ),
      el('p', { class: 'next' }, 'Next puzzle in ', timer)
    );
    countdown(timer);
    container.replaceChildren(panel);
    container.hidden = false;
    panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function emptyState(container, message) {
    container.replaceChildren(el('div', { class: 'empty-state' }, el('p', {}, message)));
  }

  function setHeaderDate() {
    const n = document.querySelector('[data-puzzle-no]');
    if (n) n.textContent = `#${puzzleNumber()}`;
  }
  document.addEventListener('DOMContentLoaded', setHeaderDate);

  // ---------- Website images from assets/site/ ----------
  const SITE = DATA.site || {};
  const siteImage = (key) => (SITE[key] ? encodePath(SITE[key]) : null);
  function pageId() {
    const file = location.pathname.split('/').pop().replace(/\.html$/, '');
    return !file || file === 'index' ? 'home' : file;
  }
  function applySiteImages() {
    // Background: a page-specific one (background-quote.png) wins over the general one (background.png).
    const bg = siteImage(`background-${pageId()}`) || siteImage('background');
    if (bg) {
      // Full URL, because a relative url() inside a CSS variable resolves against the css/ folder.
      document.body.style.setProperty('--bg-image', `url("${new URL(bg, location.href).href}")`);
      document.body.classList.add('has-bg');
    }
    const logo = siteImage('logo');
    const brand = document.querySelector('.brand');
    if (logo && brand) {
      brand.prepend(el('img', { class: 'brand-logo', src: logo, alt: '' }));
    }
    const favicon = siteImage('favicon') || logo;
    if (favicon) document.head.append(el('link', { rel: 'icon', href: favicon }));
  }
  document.addEventListener('DOMContentLoaded', applySiteImages);

  window.KDH = {
    DATA,
    todayKey,
    dayIndex,
    puzzleNumber,
    rng,
    dailyPick,
    dailyQuotes,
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
    characterNames: () => DATA.characters.list.map((c) => c.name),
    siteImage,
  };
})();
