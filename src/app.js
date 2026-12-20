import {
  findNextPlayingDay,
  findNextUpSessionId,
  formatDayHeading,
  formatDayMeta,
  formatSessionMeta,
  formatSessionTime,
  getLocalDateKey,
  getMatchWinner,
  getPendingMatches,
  getPillMeta,
  getSessionBadge,
  getTodayTarget,
  resolveInitialDay,
} from './lib/schedule.js';

const els = {
  title: document.getElementById('tournament-title'),
  subtitle: document.getElementById('tournament-subtitle'),
  dateStrip: document.getElementById('date-strip'),
  prevBtn: document.getElementById('prev-day'),
  nextBtn: document.getElementById('next-day'),
  todayBar: document.getElementById('today-bar'),
  jumpTodayBtn: document.getElementById('jump-today'),
  dayHeading: document.getElementById('day-heading'),
  dayMeta: document.getElementById('day-meta'),
  sessionsList: document.getElementById('sessions-list'),
};

let scheduleData = null;
let selectedDate = null;
let todayKey = getLocalDateKey();
let nextUpSessionId = null;

function readRequestedDate() {
  const params = new URLSearchParams(window.location.search);
  const queryDay = params.get('day');
  if (queryDay) return queryDay;
  const hash = window.location.hash.replace(/^#/, '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(hash)) return hash;
  return null;
}

function updateUrlHash(dateStr) {
  const targetUrl = `${window.location.pathname}#${dateStr}`;
  if (`${window.location.pathname}${window.location.search}${window.location.hash}` !== targetUrl) {
    history.replaceState(null, '', targetUrl);
  }
}

function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined && text !== null) el.textContent = text;
  return el;
}

function renderDateStrip() {
  els.dateStrip.replaceChildren();
  let previousMonth = null;

  for (const day of scheduleData.days) {
    const meta = getPillMeta(day.date);

    if (previousMonth !== null && meta.monthIndex !== previousMonth) {
      const divider = createEl('div', 'month-divider');
      divider.setAttribute('aria-hidden', 'true');
      divider.appendChild(createEl('span', null, meta.monthShort));
      els.dateStrip.appendChild(divider);
    }
    previousMonth = meta.monthIndex;

    const btn = createEl('button', 'day-pill');
    btn.type = 'button';
    btn.dataset.date = day.date;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-label', `${formatDayHeading(day.date)}, ${day.roundCode}`);

    if (day.rest) btn.classList.add('is-rest');
    if (day.date === selectedDate) {
      btn.classList.add('is-selected');
      btn.setAttribute('aria-selected', 'true');
      btn.setAttribute('aria-current', 'date');
    } else {
      btn.setAttribute('aria-selected', 'false');
    }

    const weekdayEl = createEl('span', 'day-pill-weekday');
    weekdayEl.appendChild(document.createTextNode(meta.weekday));
    if (day.date === todayKey) {
      const dot = createEl('span', 'today-dot');
      dot.setAttribute('aria-label', 'Today');
      weekdayEl.appendChild(dot);
    }

    btn.appendChild(weekdayEl);
    btn.appendChild(createEl('span', 'day-pill-num', meta.dayOfMonth));
    btn.appendChild(createEl('span', 'day-pill-round', day.roundCode));

    btn.addEventListener('click', () => selectDay(day.date));
    els.dateStrip.appendChild(btn);
  }
}

function syncStripSelection(behavior = 'smooth') {
  const buttons = els.dateStrip.querySelectorAll('.day-pill');
  let activeEl = null;

  for (const btn of buttons) {
    const isSelected = btn.dataset.date === selectedDate;
    btn.classList.toggle('is-selected', isSelected);
    btn.setAttribute('aria-selected', String(isSelected));
    if (isSelected) {
      btn.setAttribute('aria-current', 'date');
      activeEl = btn;
    } else {
      btn.removeAttribute('aria-current');
    }
  }

  if (activeEl) {
    activeEl.scrollIntoView({ behavior, block: 'nearest', inline: 'center' });
  }

  const idx = scheduleData.days.findIndex((d) => d.date === selectedDate);
  els.prevBtn.disabled = idx <= 0;
  els.nextBtn.disabled = idx === -1 || idx >= scheduleData.days.length - 1;

  const todayTarget = getTodayTarget(scheduleData.days, todayKey);
  els.todayBar.hidden = !todayTarget || selectedDate === todayTarget;
}

function renderPlayer(player, side, match, winner) {
  const wrap = createEl('div', `player player-${side}`);
  const isTbd = !player?.name;
  const displayName = isTbd ? 'To be decided' : player.name;

  const nameEl = createEl('span', 'player-name', displayName);
  if (isTbd) {
    nameEl.classList.add('is-tbd');
  } else if (match.status === 'final' && winner) {
    nameEl.classList.add(winner === side ? 'is-winner' : 'is-loser');
  }

  const seedEl =
    typeof player?.seed === 'number'
      ? createEl('span', 'seed-badge', String(player.seed))
      : null;
  if (seedEl) {
    seedEl.setAttribute('aria-label', `Seed ${player.seed}`);
  }

  if (side === 'home') {
    wrap.appendChild(nameEl);
    if (seedEl) wrap.appendChild(seedEl);
  } else {
    if (seedEl) wrap.appendChild(seedEl);
    wrap.appendChild(nameEl);
  }

  return wrap;
}

function renderMatchRow(match, order = match.order) {
  const li = createEl('li', 'match-row');
  li.appendChild(createEl('span', 'match-order', String(order)));

  const winner = getMatchWinner(match);
  li.appendChild(renderPlayer(match.home, 'home', match, winner));

  const center = createEl('div', 'match-center');
  const hasScore =
    (match.status === 'final' || match.status === 'live') &&
    typeof match.home?.sets === 'number' &&
    typeof match.away?.sets === 'number';

  if (hasScore) {
    const scorePill = createEl('span', 'score-pill', `${match.home.sets}–${match.away.sets}`);
    if (match.status === 'live') scorePill.classList.add('is-live');
    scorePill.setAttribute('aria-label', `${match.home.sets} to ${match.away.sets}`);
    center.appendChild(scorePill);
  } else {
    const vs = createEl('span', 'match-vs', 'v');
    vs.setAttribute('aria-label', 'versus');
    center.appendChild(vs);
  }

  li.appendChild(center);
  li.appendChild(renderPlayer(match.away, 'away', match, winner));

  return li;
}

function renderSessionCard(session) {
  const card = createEl('article', 'session-card');

  const header = createEl('header', 'session-header');
  const timeEl = createEl('time', 'session-time', formatSessionTime(session.startsAt));
  timeEl.dateTime = session.startsAt;
  header.appendChild(timeEl);

  const info = createEl('div', 'session-header-info');
  const badges = createEl('div', 'session-badges');

  const periodClass = session.period === 'afternoon' ? 'badge-afternoon' : 'badge-evening';
  const periodLabel = session.period === 'afternoon' ? 'AFTERNOON' : 'EVENING';
  badges.appendChild(createEl('span', `badge ${periodClass}`, periodLabel));

  const statusBadge = getSessionBadge(session, nextUpSessionId);
  if (statusBadge) {
    badges.appendChild(createEl('span', `badge badge-${statusBadge.variant}`, statusBadge.label));
  }

  info.appendChild(badges);
  info.appendChild(createEl('p', 'session-meta', formatSessionMeta(session)));
  header.appendChild(info);
  card.appendChild(header);

  const list = createEl('ol', 'match-list');
  for (const match of session.matches ?? []) {
    if (match.sessionPending) continue;
    list.appendChild(renderMatchRow(match));
  }
  card.appendChild(list);

  if (session.note) {
    card.appendChild(createEl('p', 'session-note', session.note));
  }

  return card;
}

function renderRestDay(day) {
  const card = createEl('article', 'rest-card');
  card.appendChild(createEl('h3', 'rest-card-title', 'Rest day'));
  card.appendChild(
    createEl(
      'p',
      'rest-card-note',
      day.restNote || 'No sessions scheduled today at Alexandra Palace.'
    )
  );

  const nextPlaying = findNextPlayingDay(scheduleData.days, day.date);
  if (nextPlaying) {
    const btn = createEl(
      'button',
      'rest-next-btn',
      `Next play: ${formatDayHeading(nextPlaying.date)} →`
    );
    btn.type = 'button';
    btn.addEventListener('click', () => selectDay(nextPlaying.date));
    card.appendChild(btn);
  }

  return card;
}

function renderDayPanel() {
  const day = scheduleData.days.find((d) => d.date === selectedDate);
  if (!day) return;

  els.dayHeading.textContent = formatDayHeading(day.date);
  els.dayMeta.textContent = formatDayMeta(day, scheduleData.tournament.totalDays, todayKey);
  els.sessionsList.replaceChildren();

  if (day.rest) {
    els.sessionsList.appendChild(renderRestDay(day));
    return;
  }

  for (const session of day.sessions ?? []) {
    els.sessionsList.appendChild(renderSessionCard(session));
  }

  if (day.sessions.some((session) => session.matches.some((match) => match.sessionPending))) {
    const pending = getPendingMatches(scheduleData.days, day.roundCode);
    const card = createEl('article', 'session-card');
    card.appendChild(createEl('h3', 'session-header', 'Round 2 draw'));
    card.appendChild(createEl('p', 'session-note', '22–23 December · Order of play to be confirmed'));
    const list = createEl('ol', 'match-list');
    pending.forEach((match, index) => list.appendChild(renderMatchRow(match, index + 1)));
    card.appendChild(list);
    els.sessionsList.appendChild(card);
  }
}

function selectDay(dateStr, { scrollBehavior = 'smooth' } = {}) {
  if (!scheduleData || !scheduleData.days.some((d) => d.date === dateStr)) return;
  selectedDate = dateStr;
  updateUrlHash(dateStr);
  syncStripSelection(scrollBehavior);
  renderDayPanel();
}

function stepDay(delta) {
  if (!scheduleData) return;
  const idx = scheduleData.days.findIndex((d) => d.date === selectedDate);
  const target = scheduleData.days[idx + delta];
  if (target) {
    selectDay(target.date);
  }
}

function bindEvents() {
  els.prevBtn.addEventListener('click', () => stepDay(-1));
  els.nextBtn.addEventListener('click', () => stepDay(1));
  els.jumpTodayBtn.addEventListener('click', () => {
    const target = getTodayTarget(scheduleData.days, todayKey);
    if (target) selectDay(target);
  });

  window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'ArrowLeft') {
      stepDay(-1);
    } else if (event.key === 'ArrowRight') {
      stepDay(1);
    }
  });

  window.addEventListener('hashchange', () => {
    const requested = readRequestedDate();
    if (requested && requested !== selectedDate) {
      selectDay(requested);
    }
  });
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('./sw.js', { scope: './' });
  } catch (err) {
    console.warn('Service worker registration failed:', err);
  }
}

async function init() {
  bindEvents();
  registerServiceWorker();

  try {
    const response = await fetch('./data/schedule.json', { cache: 'no-cache' });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    scheduleData = await response.json();

    els.title.textContent = scheduleData.tournament.name;
    els.subtitle.textContent = `${scheduleData.tournament.venue} · ${scheduleData.tournament.dateRangeLabel}`;

    const now = new Date();
    todayKey = getLocalDateKey(now);
    nextUpSessionId = findNextUpSessionId(scheduleData.days, now);
    selectedDate = resolveInitialDay(scheduleData.days, todayKey, readRequestedDate());

    renderDateStrip();
    syncStripSelection('instant');
    renderDayPanel();
  } catch (err) {
    console.error('Failed to load schedule:', err);
    els.dayHeading.textContent = 'Schedule unavailable';
    els.dayMeta.textContent = '';
    els.sessionsList.replaceChildren(
      createEl('div', 'error-card', 'Could not load the tournament schedule. Check your connection and refresh.')
    );
  }
}

init();
