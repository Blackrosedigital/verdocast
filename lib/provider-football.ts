// Translation layer for API-Football payloads.
//
// Shared by the season seeder (scripts/seed-season.ts) and the live ingestion
// job (jobs/ingest-results.ts) so the two can never disagree about what a
// round means. Pure functions only — no I/O, no database, trivially testable.

import { KNOCKOUT_MATCHDAY_OFFSETS, knockoutMatchday } from "@/lib/season";
import type { Enums } from "@/types/db";

/** `fixtures.stage` values. Text rather than an enum: one column has to carry
 *  league seasons, the UCL Swiss league phase and knockout rounds alike. */
export type FixtureStage =
  | "regular"
  | "league_phase"
  | "group"
  | "playoff"
  | "r32"
  | "r16"
  | "qf"
  | "sf"
  | "third"
  | "final";

export interface MappedRound {
  stage: FixtureStage;
  /** Gameweek (PL 1..38) or league-phase matchday (UCL 1..8); null for knockouts. */
  matchday: number | null;
}

/**
 * Rounds played BEFORE the competition proper, which this product never
 * predicts: the UCL's July/August qualifying ladder, contested by clubs that
 * mostly don't reach the league phase.
 *
 * The `^play-?offs$` anchor is load-bearing. The provider labels the August
 * qualifying play-off exactly "Play-offs", while February's knockout play-off
 * arrives as "Knockout Round Play-offs". Matching loosely on "play-off" pulls
 * 14 qualifying fixtures into the season; anchoring keeps them out while
 * letting the February round through to `playoff` below.
 */
const QUALIFYING = /qualifying round|^play-?offs$/i;

/**
 * Provider round label -> our stage + matchday, or null when the fixture is
 * not part of this product's season.
 *
 *   "Regular Season - 7"        -> { stage: "regular",      matchday: 7 }
 *   "League Stage - 2"          -> { stage: "league_phase", matchday: 2 }
 *   "Knockout Round Play-offs"  -> { stage: "playoff",      matchday: null }
 *   "1st Qualifying Round"      -> null
 */
export function mapRound(round: string): MappedRound | null {
  const trimmed = round.trim();
  if (QUALIFYING.test(trimmed)) return null;

  const league = trimmed.match(/^(Regular Season|League Stage)\s*-\s*(\d+)$/i);
  if (league) {
    const matchday = Number(league[2]);
    if (!Number.isInteger(matchday) || matchday < 1) return null;
    return {
      stage: /regular season/i.test(league[1]!) ? "regular" : "league_phase",
      matchday,
    };
  }

  // Order matters: "Quarter-finals", "Semi-finals" and "3rd Place Final" all
  // contain "final", so they must be tested before the bare Final.
  const r = trimmed.toLowerCase();
  if (r.includes("knockout") && r.includes("play")) return { stage: "playoff", matchday: null };
  if (r.includes("group")) return { stage: "group", matchday: null };
  if (r.includes("round of 32")) return { stage: "r32", matchday: null };
  if (r.includes("round of 16")) return { stage: "r16", matchday: null };
  if (r.includes("quarter")) return { stage: "qf", matchday: null };
  if (r.includes("semi")) return { stage: "sf", matchday: null };
  if (r.includes("3rd place") || r.includes("third place")) return { stage: "third", matchday: null };
  if (r.includes("final")) return { stage: "final", matchday: null };
  return null;
}

/** Provider status short code -> our `match_status`. Unknown codes are
 *  treated as scheduled, which is the safe default: it keeps the prediction
 *  window governed by kickoff time rather than by a code we don't recognise. */
export function mapProviderStatus(short: string): Enums<"match_status"> {
  if (["FT", "AET", "PEN"].includes(short)) return "finished";
  if (["1H", "2H", "HT", "ET", "BT", "P", "LIVE", "INT", "SUSP"].includes(short)) return "live";
  if (["PST", "CANC", "ABD", "AWD", "WO"].includes(short)) return "postponed";
  return "scheduled";
}

export interface ProviderScores {
  goals: { home: number | null; away: number | null };
  score?: { fulltime?: { home: number | null; away: number | null } | null } | null;
}

/**
 * The score predictions are settled on: the result after 90 minutes.
 *
 * Extra time and penalties never count — a knockout tie won on penalties is a
 * draw for prediction purposes. `goals` includes extra time, so a finished
 * fixture prefers `score.fulltime`; live fixtures have no fulltime yet and
 * fall back to `goals`.
 */
export function ninetyMinuteScore(
  fx: ProviderScores,
  status: Enums<"match_status">,
): { home: number | null; away: number | null } {
  const ft = fx.score?.fulltime;
  if (status === "finished" && ft && ft.home != null && ft.away != null) {
    return { home: ft.home, away: ft.away };
  }
  return { home: fx.goals.home, away: fx.goals.away };
}

/** 'H' | 'D' | 'A' for a settled fixture, else null. */
export function resultChar(
  home: number | null,
  away: number | null,
): "H" | "D" | "A" | null {
  if (home == null || away == null) return null;
  if (home > away) return "H";
  if (home < away) return "A";
  return "D";
}

export interface KnockoutFixtureInput {
  providerFixtureId: string;
  stage: FixtureStage;
  kickoffUtc: string;
  /** Provider team ids; null/undefined while a tie's teams are not known. */
  homeTeamId: string | number | null | undefined;
  awayTeamId: string | number | null | undefined;
}

/** Legs of one tie are a week apart; fixtures within this of a stage's first
 *  kickoff are its first leg. Only used when a tie's other leg is missing. */
const FIRST_LEG_SPAN_MS = 4 * 24 * 60 * 60 * 1000;

/**
 * Give each knockout fixture its matchday number (see `knockoutMatchday` in
 * lib/season.ts): provider fixture id -> matchday. Fixtures that are not in a
 * numbered knockout stage are simply absent from the result.
 *
 * The provider labels both legs of a tie with the same round ("Round of 16"),
 * so the leg has to be worked out:
 *
 *  1. The tie's other leg is the fixture in the same stage between the same
 *     two clubs. The earlier kickoff is the first leg.
 *  2. If there is no other leg to compare with (teams not yet known, or the
 *     provider has only published one leg), fall back to the calendar: legs
 *     are a week apart, so anything within four days of the stage's earliest
 *     kickoff is a first leg.
 *
 * Pure: pass the whole season's fixtures from one provider response, so a tie
 * is always seen with its partner.
 */
export function assignKnockoutMatchdays(
  fixtures: KnockoutFixtureInput[],
  leaguePhaseMatchdays: number | null,
): Map<string, number> {
  const out = new Map<string, number>();
  if (leaguePhaseMatchdays == null) return out;

  const numbered = fixtures.filter((f) => KNOCKOUT_MATCHDAY_OFFSETS[f.stage] != null);

  const pairKey = (f: KnockoutFixtureInput): string | null => {
    if (f.homeTeamId == null || f.awayTeamId == null) return null;
    const a = String(f.homeTeamId);
    const b = String(f.awayTeamId);
    return `${f.stage}|${a < b ? `${a}|${b}` : `${b}|${a}`}`;
  };

  const byPair = new Map<string, KnockoutFixtureInput[]>();
  const earliestByStage = new Map<string, number>();
  for (const f of numbered) {
    const key = pairKey(f);
    if (key) byPair.set(key, [...(byPair.get(key) ?? []), f]);
    const t = new Date(f.kickoffUtc).getTime();
    const prev = earliestByStage.get(f.stage);
    if (prev == null || t < prev) earliestByStage.set(f.stage, t);
  }

  for (const f of numbered) {
    const legs = KNOCKOUT_MATCHDAY_OFFSETS[f.stage]!.length;
    let leg = 1;

    if (legs > 1) {
      const key = pairKey(f);
      const tie = key ? byPair.get(key) ?? [] : [];
      const partner = tie.find((o) => o.providerFixtureId !== f.providerFixtureId);
      if (partner && tie.length === 2) {
        // Compared as instants: the provider sends offsets, not always "Z".
        const mine = new Date(f.kickoffUtc).getTime();
        const theirs = new Date(partner.kickoffUtc).getTime();
        // Same kickoff can't happen for two legs; tie-break on id so the
        // answer is at least deterministic if the provider sends nonsense.
        const first =
          mine < theirs ||
          (mine === theirs && f.providerFixtureId < partner.providerFixtureId);
        leg = first ? 1 : 2;
      } else {
        const t = new Date(f.kickoffUtc).getTime();
        const earliest = earliestByStage.get(f.stage) ?? t;
        leg = t - earliest < FIRST_LEG_SPAN_MS ? 1 : 2;
      }
    }

    const md = knockoutMatchday(f.stage, leg, leaguePhaseMatchdays);
    if (md != null) out.set(f.providerFixtureId, md);
  }

  return out;
}
