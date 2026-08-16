// Cycle math. Pure functions, no UI, no storage — easy to test and reuse.
//
// A "cycle" is measured from the first day of one period to the day before the
// next period starts. Day 1 = first day of bleeding.

export const DEFAULT_CYCLE_LENGTH = 28; // days, period start to next period start
export const DEFAULT_PERIOD_LENGTH = 5; // days of bleeding

// How long we keep asking "did your period start?" before assuming logging just
// stopped. Inside this window the expected date stays put so the missed log is
// visible; past it we roll forward so dates don't go months stale.
export const LATE_GRACE_DAYS = 21;

const MS_PER_DAY = 1000 * 60 * 60 * 24;

/** Whole days from `from` to `to` (ignores time-of-day). */
export function daysBetween(from, to) {
  const a = new Date(from).setHours(0, 0, 0, 0);
  const b = new Date(to).setHours(0, 0, 0, 0);
  return Math.round((b - a) / MS_PER_DAY);
}

/** Add `n` days to a date, returning a new Date. */
export function addDays(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

/**
 * Average gap between consecutive period start dates.
 * Falls back to the default when there isn't enough history.
 * @param {Date[]|string[]} periodStarts - ascending list of period start dates
 */
export function averageCycleLength(periodStarts, fallback = DEFAULT_CYCLE_LENGTH) {
  if (!periodStarts || periodStarts.length < 2) return fallback;
  const sorted = [...periodStarts].sort((a, b) => new Date(a) - new Date(b));
  let total = 0;
  for (let i = 1; i < sorted.length; i++) {
    total += daysBetween(sorted[i - 1], sorted[i]);
  }
  return Math.round(total / (sorted.length - 1));
}

/**
 * The 1-based cycle day ovulation lands on.
 *
 * Ovulation is ~14 days BEFORE the next period, so as a date it's
 * `start + (cycleLength - 14)`. Day 1 is the start itself, hence the +1.
 * Everything (grid, predictions, phase) derives ovulation from this one place —
 * previously the calendar grid and the prediction cards each had their own
 * version and disagreed by a day.
 */
export function ovulationCycleDay(cycleLength) {
  return cycleLength - 13;
}

/**
 * Where a cycle day falls in the cycle, as a calendar day-type.
 * @returns 'period' | 'fertile' | 'ovulation' | 'normal'
 */
export function classifyCycleDay(cycleDay, {
  cycleLength = DEFAULT_CYCLE_LENGTH,
  periodLength = DEFAULT_PERIOD_LENGTH,
} = {}) {
  const ov = ovulationCycleDay(cycleLength);
  if (cycleDay <= periodLength) return 'period';
  if (cycleDay === ov) return 'ovulation';
  if (cycleDay >= ov - 5 && cycleDay <= ov + 1) return 'fertile';
  return 'normal';
}

/**
 * The 1-based cycle day a date lands on, repeating every `cycleLength` days.
 * Works forward and backward from the anchor, so any month is correct.
 */
export function cycleDayOf(anchor, date, cycleLength = DEFAULT_CYCLE_LENGTH) {
  const diff = daysBetween(anchor, date);
  return (((diff % cycleLength) + cycleLength) % cycleLength) + 1;
}

/**
 * Figure out where `today` sits in the cycle.
 * @returns {{ cycleDay, phase, cycleLength, isLate, daysLate }}
 *   phase is one of: 'menstrual' | 'follicular' | 'ovulation' | 'luteal'
 */
export function getCycleStatus(lastPeriodStart, {
  today = new Date(),
  cycleLength = DEFAULT_CYCLE_LENGTH,
  periodLength = DEFAULT_PERIOD_LENGTH,
} = {}) {
  if (!lastPeriodStart) {
    return { cycleDay: null, phase: 'unknown', cycleLength, isLate: false, daysLate: 0 };
  }

  // Day 1 is the period start itself, so +1.
  const cycleDay = daysBetween(lastPeriodStart, today) + 1;
  const ov = ovulationCycleDay(cycleLength);
  const daysLate = Math.max(0, cycleDay - 1 - cycleLength);

  let phase;
  if (cycleDay <= periodLength) {
    phase = 'menstrual';
  } else if (cycleDay >= ov - 1 && cycleDay <= ov + 1) {
    phase = 'ovulation';
  } else if (cycleDay < ov - 1) {
    phase = 'follicular';
  } else {
    phase = 'luteal';
  }

  return { cycleDay, phase, cycleLength, isLate: daysLate > 0, daysLate };
}

/**
 * Next occurrence of a cycle event at or after `today`.
 * Events repeat every cycle, so we step forward until we land on/after today —
 * without this, "upcoming" dates silently stay in the past once a cycle elapses.
 */
function nextOccurrence(anchor, offsetDays, cycleLength, today) {
  let d = addDays(anchor, offsetDays);
  while (daysBetween(today, d) < 0) d = addDays(d, cycleLength);
  return d;
}

/**
 * Key upcoming predictions based on the last period start.
 *
 * Note on lateness: the app cannot tell "her period is genuinely late" apart
 * from "it came and she forgot to log it" — both look identical from the data.
 * So we never assert lateness as fact; we expose `isLate`/`daysLate` and let the
 * UI ask her to confirm. `expectedPeriod` deliberately does NOT roll forward
 * during the grace window, because rolling it would hide the missing log.
 *
 * @returns {{ nextPeriod, expectedPeriod, ovulation, fertileStart, fertileEnd,
 *             daysUntilNextPeriod, isLate, daysLate, cyclesMissed }}
 */
export function getPredictions(lastPeriodStart, {
  today = new Date(),
  cycleLength = DEFAULT_CYCLE_LENGTH,
} = {}) {
  if (!lastPeriodStart) return null;

  // The period the current cycle points at — may already be in the past.
  const expectedPeriod = addDays(lastPeriodStart, cycleLength);
  const daysUntilNextPeriod = daysBetween(today, expectedPeriod); // negative = overdue
  const daysLate = Math.max(0, -daysUntilNextPeriod);

  // Past the grace window, assume she simply stopped logging and re-anchor to
  // the most recent expected start so dates stay useful instead of stale.
  const cyclesMissed = daysLate > LATE_GRACE_DAYS ? Math.floor(daysLate / cycleLength) : 0;
  const anchor = addDays(lastPeriodStart, cyclesMissed * cycleLength);

  const nextPeriod = cyclesMissed > 0 ? addDays(anchor, cycleLength) : expectedPeriod;

  // Fertility events are genuinely forward-looking, so they always roll to the
  // next occurrence — that's the fix for July dates showing under "upcoming".
  const ovulation = nextOccurrence(anchor, cycleLength - 14, cycleLength, today);
  const fertileStart = addDays(ovulation, -5);
  const fertileEnd = addDays(ovulation, 1);

  return {
    nextPeriod,
    expectedPeriod,
    ovulation,
    fertileStart,
    fertileEnd,
    daysUntilNextPeriod,
    isLate: daysLate > 0,
    daysLate,
    cyclesMissed,
  };
}
