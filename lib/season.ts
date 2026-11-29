// Matchday logic for season-shaped competitions (Premier League gameweeks,
// Champions League league-phase matchdays).
//
// Pure functions, no I/O — the World Cup taught us that the scoring and
// tournament helpers are the code worth testing exhaustively, and this is the
// same kind of logic: a handful of rules that decide what every returning user
// sees first.

/** One matchday of a season, summarised from its fixtures. */
export interface MatchdaySummary {
  matchday: number;
  fixtureCount: number;
  /** ISO kickoff of the earliest fixture — the matchday's deadline anchor. */
  firstKickoff: string;
  /** ISO kickoff of the latest fixture. */
  lastKickoff: string;
  finishedCount: number;
}

export interface MatchdayFixtureLike {
  matchday: number | null;
  kickoff_utc: string;
  status: string;
}

/**
 * Collapse a season's fixtures into per-matchday summaries, ascending.
 * Fixtures with no matchday (knockout ties, and every World Cup fixture) are
 * ignored — they are not part of the matchday rhythm.
 */
export function summariseMatchdays(
  fixtures: MatchdayFixtureLike[],
): MatchdaySummary[] {
  const byMatchday = new Map<number, MatchdaySummary>();

  for (const f of fixtures) {
    if (f.matchday == null) continue;
    const existing = byMatchday.get(f.matchday);
    if (!existing) {
      byMatchday.set(f.matchday, {
        matchday: f.matchday,
        fixtureCount: 1,
        firstKickoff: f.kickoff_utc,
        lastKickoff: f.kickoff_utc,
        finishedCount: f.status === "finished" ? 1 : 0,
      });
      continue;
    }
    existing.fixtureCount += 1;
    if (f.kickoff_utc < existing.firstKickoff) existing.firstKickoff = f.kickoff_utc;
    if (f.kickoff_utc > existing.lastKickoff) existing.lastKickoff = f.kickoff_utc;
    if (f.status === "finished") existing.finishedCount += 1;
  }

  return [...byMatchday.values()].sort((a, b) => a.matchday - b.matchday);
}

/**
 * The matchday a returning member should land on.
 *
 * The rule the whole weekly ritual rests on: the earliest matchday that is
 * still open to predict, never earlier than the league's own start. "Open"
 * means at least one fixture has not kicked off — deliberately more generous
 * than a single weekly cut-off, because per-match locking means a member who
 * missed Saturday can still predict Sunday.
 *
 * Falls back to the last matchday in the league's window once a season is
 * over, so a finished league opens on its final standings rather than on an
 * empty view. Returns null when the league's window contains no matchdays.
 */
export function pickDefaultMatchday(opts: {
  matchdays: MatchdaySummary[];
  startMatchday: number | null;
  now?: Date;
}): number | null {
  const now = (opts.now ?? new Date()).toISOString();
  const start = opts.startMatchday ?? 1;
  const inWindow = opts.matchdays.filter((m) => m.matchday >= start);
  if (inWindow.length === 0) return null;

  const open = inWindow.find((m) => m.lastKickoff > now);
  return (open ?? inWindow[inWindow.length - 1]!).matchday;
}

/**
 * Clamp a requested matchday (a `?md=` in the URL, which anyone can edit) to
 * one that actually exists in the season. Out-of-range or non-numeric input
 * falls back to the default rather than erroring.
 *
 * Matchdays BEFORE the league's start are intentionally still reachable: they
 * are real fixtures with real results, shown read-only and worth nothing, and
 * a member deserves to see what happened before they joined rather than a
 * wall.
 */
export function resolveMatchday(opts: {
  requested: string | number | null | undefined;
  matchdays: MatchdaySummary[];
  startMatchday: number | null;
  now?: Date;
}): number | null {
  const fallback = pickDefaultMatchday(opts);
  if (opts.requested == null || opts.requested === "") return fallback;

  const n = Number(opts.requested);
  if (!Number.isInteger(n)) return fallback;
  return opts.matchdays.some((m) => m.matchday === n) ? n : fallback;
}

/**
 * The matchday a NEW league should start scoring from: the first one nothing
 * has kicked off in yet.
 *
 * Stricter than "has a fixture left to predict" on purpose. A league starting
 * halfway through a gameweek is internally fair — every member misses the same
 * games — but it opens on "you can predict 5 of 10", which is a poor first
 * impression for a product someone is trying for the first time.
 *
 * Distinct from pickDefaultMatchday, which answers a different question: where
 * a RETURNING member lands. Mid-gameweek is exactly right there, because
 * per-match locking leaves the rest of the week open to them.
 *
 * Returns null when every matchday has started — a season with nothing left to
 * join.
 */
export function firstFullyOpenMatchday(
  matchdays: MatchdaySummary[],
  now: Date = new Date(),
): number | null {
  const iso = now.toISOString();
  const open = matchdays
    .filter((m) => m.firstKickoff > iso)
    .sort((a, b) => a.matchday - b.matchday);
  return open[0]?.matchday ?? null;
}

export interface MatchdayState {
  /** Nothing in this matchday has kicked off yet. */
  upcoming: boolean;
  /** Started but not all finished. */
  inProgress: boolean;
  /** Every fixture finished. */
  complete: boolean;
  /** At least one fixture still predictable. */
  anyOpen: boolean;
  /** Before the league's scoring window opened — visible, but worth nothing. */
  beforeLeagueStart: boolean;
}

export function matchdayState(
  md: MatchdaySummary,
  startMatchday: number | null,
  now: Date = new Date(),
): MatchdayState {
  const iso = now.toISOString();
  const started = md.firstKickoff <= iso;
  const complete = md.finishedCount >= md.fixtureCount;
  return {
    upcoming: !started,
    inProgress: started && !complete,
    complete,
    anyOpen: md.lastKickoff > iso,
    beforeLeagueStart: startMatchday != null && md.matchday < startMatchday,
  };
}

/**
 * Human date range for a matchday header: "Sat 13 Sep" for a single day,
 * "Sat 13 – Sun 14 Sep" within a month, "Sat 30 Aug – Mon 1 Sep" across one.
 */
export function formatMatchdayRange(
  md: MatchdaySummary,
  locale?: string,
): string {
  const first = new Date(md.firstKickoff);
  const last = new Date(md.lastKickoff);
  const dayMonth = (d: Date) =>
    d.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" });
  const dayOnly = (d: Date) =>
    d.toLocaleDateString(locale, { weekday: "short", day: "numeric" });

  const sameDay = first.toDateString() === last.toDateString();
  if (sameDay) return dayMonth(first);

  const sameMonth = first.getMonth() === last.getMonth();
  return sameMonth
    ? `${dayOnly(first)} – ${dayMonth(last)}`
    : `${dayMonth(first)} – ${dayMonth(last)}`;
}

// ---------------------------------------------------------------------------
// Knockout rounds as matchdays
//
// The Champions League does not stop being weekly after the league phase: the
// knockout play-offs, round of 16, quarter- and semi-finals are two legs a
// week apart, then a one-off final. Each leg is given a matchday number that
// continues on from the league phase (UCL: 9..17), so the predict view, both
// leaderboards, the reminder email and a league's `start_matchday` all treat a
// knockout leg exactly like any other round. A company signing up in February
// gets a league that starts at the round of 16, which is the same promise the
// rest of the product makes.
//
// The numbering is FIXED by stage and leg rather than counted from whatever
// fixtures exist. Predictions, reminders and points are all keyed on the
// matchday number, so it must never shift once assigned — counting would
// renumber everything if one round arrived late or out of order.
//
// ASSUMPTION: the current UCL format (play-off, R16, QF, SF two-legged; single
// final; no third-place match, no round of 32). Stages outside this table keep
// a null matchday and fall outside the matchday rhythm, as before.
// ---------------------------------------------------------------------------

/** Offsets from the last league-phase matchday, per leg, for each knockout stage. */
export const KNOCKOUT_MATCHDAY_OFFSETS: Readonly<Record<string, readonly number[]>> = {
  playoff: [1, 2],
  r16: [3, 4],
  qf: [5, 6],
  sf: [7, 8],
  final: [9],
};

const KNOCKOUT_STAGE_NAMES: Record<string, string> = {
  playoff: "Knockout play-offs",
  r16: "Round of 16",
  qf: "Quarter-finals",
  sf: "Semi-finals",
  final: "Final",
};

/**
 * The matchday number for one leg of a knockout stage, or null for a stage or
 * leg this product does not number. `leaguePhaseMatchdays` is the season's
 * `total_matchdays` (8 for the UCL); a season without one has no league phase
 * to continue from.
 */
export function knockoutMatchday(
  stage: string,
  leg: number,
  leaguePhaseMatchdays: number | null,
): number | null {
  if (leaguePhaseMatchdays == null || leaguePhaseMatchdays < 1) return null;
  const offsets = KNOCKOUT_MATCHDAY_OFFSETS[stage];
  const offset = offsets?.[leg - 1];
  return offset == null ? null : leaguePhaseMatchdays + offset;
}

export interface KnockoutRound {
  stage: string;
  /** 1 or 2 for a two-legged stage, null for a single match (the final). */
  leg: number | null;
}

/** The inverse of {@link knockoutMatchday}: which stage and leg a matchday is. */
export function knockoutRoundFor(
  matchday: number,
  leaguePhaseMatchdays: number | null,
): KnockoutRound | null {
  if (leaguePhaseMatchdays == null || matchday <= leaguePhaseMatchdays) return null;
  const offset = matchday - leaguePhaseMatchdays;
  for (const [stage, offsets] of Object.entries(KNOCKOUT_MATCHDAY_OFFSETS)) {
    const i = offsets.indexOf(offset);
    if (i >= 0) return { stage, leg: offsets.length > 1 ? i + 1 : null };
  }
  return null;
}

/**
 * What to call a matchday: "Matchday 3", "Gameweek 12", "Round of 16 · 1st
 * leg", "Final". The one place this is decided, so the predict view, the
 * leaderboard and the reminder email cannot disagree.
 *
 * `leaguePhaseMatchdays` null means a season with no knockout numbering (the
 * Premier League passes 38 and simply never exceeds it).
 */
export function matchdayLabel(
  matchday: number,
  unitLabel: string,
  leaguePhaseMatchdays: number | null,
): string {
  const ko = knockoutRoundFor(matchday, leaguePhaseMatchdays);
  if (!ko) return `${unitLabel} ${matchday}`;
  const name = KNOCKOUT_STAGE_NAMES[ko.stage]!;
  if (ko.leg == null) return name;
  return `${name} · ${ko.leg === 1 ? "1st" : "2nd"} leg`;
}

/** Is this matchday a knockout round rather than part of the league phase? */
export function isKnockoutMatchday(
  matchday: number,
  leaguePhaseMatchdays: number | null,
): boolean {
  return knockoutRoundFor(matchday, leaguePhaseMatchdays) != null;
}
