// Champions League knockout legs as matchdays: numbering, naming, leg
// detection from provider fixtures, and the season modules carrying on from
// the league phase into February without a second code path.
//
// Fixture dates follow the real 2026/27 shape (league phase Sep–Jan, play-offs
// mid/late Feb, R16 March, QF April, SF late April/May, final 29 May); the
// exact days are illustrative.

import { describe, expect, it } from "vitest";
import { isAwaitingDraw } from "@/lib/competitions";
import { buildMatchdayStandings, buildSeasonStandings } from "@/lib/league-standings";
import {
  assignKnockoutMatchdays,
  type KnockoutFixtureInput,
} from "@/lib/provider-football";
import { nextReminderMatchday } from "@/lib/reminders";
import {
  firstFullyOpenMatchday,
  isKnockoutMatchday,
  knockoutMatchday,
  knockoutRoundFor,
  matchdayLabel,
  pickDefaultMatchday,
  summariseMatchdays,
} from "@/lib/season";

const UCL = 8;

describe("knockoutMatchday", () => {
  it("numbers UCL knockout legs on from the 8 league-phase matchdays", () => {
    expect(knockoutMatchday("playoff", 1, UCL)).toBe(9);
    expect(knockoutMatchday("playoff", 2, UCL)).toBe(10);
    expect(knockoutMatchday("r16", 1, UCL)).toBe(11);
    expect(knockoutMatchday("r16", 2, UCL)).toBe(12);
    expect(knockoutMatchday("qf", 1, UCL)).toBe(13);
    expect(knockoutMatchday("qf", 2, UCL)).toBe(14);
    expect(knockoutMatchday("sf", 1, UCL)).toBe(15);
    expect(knockoutMatchday("sf", 2, UCL)).toBe(16);
    expect(knockoutMatchday("final", 1, UCL)).toBe(17);
  });

  it("returns null for stages and legs it does not number", () => {
    expect(knockoutMatchday("final", 2, UCL)).toBeNull();
    expect(knockoutMatchday("r32", 1, UCL)).toBeNull();
    expect(knockoutMatchday("third", 1, UCL)).toBeNull();
    expect(knockoutMatchday("league_phase", 1, UCL)).toBeNull();
    expect(knockoutMatchday("r16", 0, UCL)).toBeNull();
  });

  it("returns null for a season with no league phase to continue from", () => {
    expect(knockoutMatchday("r16", 1, null)).toBeNull();
    expect(knockoutMatchday("r16", 1, 0)).toBeNull();
  });
});

describe("knockoutRoundFor", () => {
  it("is the inverse of knockoutMatchday", () => {
    for (const [stage, legs] of [["playoff", 2], ["r16", 2], ["qf", 2], ["sf", 2]] as const) {
      for (let leg = 1; leg <= legs; leg++) {
        const md = knockoutMatchday(stage, leg, UCL)!;
        expect(knockoutRoundFor(md, UCL)).toEqual({ stage, leg });
      }
    }
    expect(knockoutRoundFor(17, UCL)).toEqual({ stage: "final", leg: null });
  });

  it("is null for league-phase matchdays, beyond the final, and without a league phase", () => {
    expect(knockoutRoundFor(1, UCL)).toBeNull();
    expect(knockoutRoundFor(8, UCL)).toBeNull();
    expect(knockoutRoundFor(18, UCL)).toBeNull();
    expect(knockoutRoundFor(11, null)).toBeNull();
  });
});

describe("matchdayLabel", () => {
  it("keeps the plain unit label for league matchdays", () => {
    expect(matchdayLabel(3, "Matchday", UCL)).toBe("Matchday 3");
    expect(matchdayLabel(8, "Matchday", UCL)).toBe("Matchday 8");
    expect(matchdayLabel(12, "Gameweek", 38)).toBe("Gameweek 12");
    expect(matchdayLabel(4, "Matchday", null)).toBe("Matchday 4");
  });

  it("names knockout legs", () => {
    expect(matchdayLabel(9, "Matchday", UCL)).toBe("Knockout play-offs · 1st leg");
    expect(matchdayLabel(12, "Matchday", UCL)).toBe("Round of 16 · 2nd leg");
    expect(matchdayLabel(13, "Matchday", UCL)).toBe("Quarter-finals · 1st leg");
    expect(matchdayLabel(16, "Matchday", UCL)).toBe("Semi-finals · 2nd leg");
    expect(matchdayLabel(17, "Matchday", UCL)).toBe("Final");
  });

  it("falls back to the number for a matchday past the final", () => {
    expect(matchdayLabel(18, "Matchday", UCL)).toBe("Matchday 18");
  });
});

describe("isKnockoutMatchday", () => {
  it("separates the league phase from the knockout", () => {
    expect(isKnockoutMatchday(8, UCL)).toBe(false);
    expect(isKnockoutMatchday(9, UCL)).toBe(true);
    expect(isKnockoutMatchday(38, 38)).toBe(false);
  });
});

// ---------------------------------------------------------------------------

function ko(
  id: string,
  stage: KnockoutFixtureInput["stage"],
  kickoffUtc: string,
  home: number | null,
  away: number | null,
): KnockoutFixtureInput {
  return { providerFixtureId: id, stage, kickoffUtc, homeTeamId: home, awayTeamId: away };
}

describe("assignKnockoutMatchdays", () => {
  it("tells the legs of a tie apart by kickoff, whichever order the provider lists them", () => {
    const out = assignKnockoutMatchdays(
      [
        // Second leg listed first, venues swapped — as the provider does.
        ko("2", "r16", "2027-03-17T20:00:00+00:00", 50, 40),
        ko("1", "r16", "2027-03-10T20:00:00+00:00", 40, 50),
      ],
      UCL,
    );
    expect(out.get("1")).toBe(11);
    expect(out.get("2")).toBe(12);
  });

  it("pairs ties by club, not by date, so a rescheduled first leg stays a first leg", () => {
    // Tie A's first leg was moved late into the week; tie B's second leg is
    // earlier than tie A's. Pairing, not the calendar, decides.
    const out = assignKnockoutMatchdays(
      [
        ko("a1", "qf", "2027-04-09T19:00:00Z", 1, 2),
        ko("a2", "qf", "2027-04-16T19:00:00Z", 2, 1),
        ko("b1", "qf", "2027-04-06T19:00:00Z", 3, 4),
        ko("b2", "qf", "2027-04-13T19:00:00Z", 4, 3),
      ],
      UCL,
    );
    expect(out.get("a1")).toBe(13);
    expect(out.get("a2")).toBe(14);
    expect(out.get("b1")).toBe(13);
    expect(out.get("b2")).toBe(14);
  });

  it("compares kickoffs as instants, not as strings", () => {
    // 21:00+01:00 is 20:00Z — earlier than 20:30Z, though it sorts later as text.
    const out = assignKnockoutMatchdays(
      [
        ko("x", "sf", "2027-04-28T21:00:00+01:00", 7, 8),
        ko("y", "sf", "2027-04-28T20:30:00Z", 8, 7),
      ],
      UCL,
    );
    expect(out.get("x")).toBe(15);
    expect(out.get("y")).toBe(16);
  });

  it("breaks an identical-kickoff tie on fixture id, deterministically", () => {
    const out = assignKnockoutMatchdays(
      [
        ko("20", "playoff", "2027-02-16T20:00:00Z", 5, 6),
        ko("10", "playoff", "2027-02-16T20:00:00Z", 6, 5),
      ],
      UCL,
    );
    expect(out.get("10")).toBe(9);
    expect(out.get("20")).toBe(10);
  });

  it("falls back to the calendar when the teams are not known yet", () => {
    const out = assignKnockoutMatchdays(
      [
        ko("p1", "r16", "2027-03-09T20:00:00Z", null, null),
        ko("p2", "r16", "2027-03-11T20:00:00Z", null, null),
        ko("p3", "r16", "2027-03-16T20:00:00Z", null, null),
        ko("p4", "r16", "2027-03-18T20:00:00Z", null, 9),
      ],
      UCL,
    );
    expect(out.get("p1")).toBe(11);
    expect(out.get("p2")).toBe(11);
    expect(out.get("p3")).toBe(12);
    expect(out.get("p4")).toBe(12);
  });

  it("falls back to the calendar when only one leg of a tie is published", () => {
    const out = assignKnockoutMatchdays(
      [
        ko("a1", "r16", "2027-03-10T20:00:00Z", 1, 2),
        ko("a2", "r16", "2027-03-17T20:00:00Z", 2, 1),
        ko("lonely", "r16", "2027-03-18T20:00:00Z", 3, 4),
      ],
      UCL,
    );
    expect(out.get("lonely")).toBe(12);
  });

  it("gives the final its own single matchday", () => {
    const out = assignKnockoutMatchdays(
      [ko("f", "final", "2027-05-29T19:00:00Z", 1, 3)],
      UCL,
    );
    expect(out.get("f")).toBe(17);
  });

  it("leaves out stages it does not number, and does nothing without a league phase", () => {
    const fixtures = [
      ko("lp", "league_phase", "2027-01-27T20:00:00Z", 1, 2),
      ko("r32", "r32", "2027-03-01T20:00:00Z", 1, 2),
      ko("r16", "r16", "2027-03-10T20:00:00Z", 1, 2),
    ];
    const out = assignKnockoutMatchdays(fixtures, UCL);
    expect([...out.keys()]).toEqual(["r16"]);
    expect(assignKnockoutMatchdays(fixtures, null).size).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// The season modules, unchanged, carrying on into the knockout.

function fx(matchday: number | null, kickoff: string, status = "scheduled") {
  return { matchday, kickoff_utc: kickoff, status };
}

// MD8 finished in late January; the play-off draw has been made and both
// play-off legs are in; R16 is not drawn yet.
const AFTER_PLAYOFF_DRAW = [
  fx(7, "2027-01-20T20:00:00Z", "finished"),
  fx(8, "2027-01-27T20:00:00Z", "finished"),
  fx(9, "2027-02-16T17:45:00Z"),
  fx(9, "2027-02-17T20:00:00Z"),
  fx(10, "2027-02-23T20:00:00Z"),
  fx(10, "2027-02-24T20:00:00Z"),
];

describe("season modules across the league-phase / knockout boundary", () => {
  it("lands a returning member on the first knockout leg once MD8 is done", () => {
    const matchdays = summariseMatchdays(AFTER_PLAYOFF_DRAW);
    expect(
      pickDefaultMatchday({
        matchdays,
        startMatchday: 2,
        now: new Date("2027-02-01T12:00:00Z"),
      }),
    ).toBe(9);
  });

  it("lets a league created in February start at the knockout", () => {
    const matchdays = summariseMatchdays(AFTER_PLAYOFF_DRAW);
    expect(firstFullyOpenMatchday(matchdays, new Date("2027-02-01T12:00:00Z"))).toBe(9);
    // Between the first leg kicking off and the second: the second leg.
    expect(firstFullyOpenMatchday(matchdays, new Date("2027-02-18T12:00:00Z"))).toBe(10);
    // Both legs started and the R16 isn't drawn yet: nothing to join.
    expect(firstFullyOpenMatchday(matchdays, new Date("2027-02-24T12:00:00Z"))).toBeNull();
  });

  it("sends the play-off reminder in the 24h before the first leg locks", () => {
    const candidates = summariseMatchdays(AFTER_PLAYOFF_DRAW).map((m) => ({
      matchday: m.matchday,
      firstKickoff: m.firstKickoff,
    }));
    expect(nextReminderMatchday(candidates, new Date("2027-02-16T08:00:00Z"))?.matchday).toBe(9);
    expect(nextReminderMatchday(candidates, new Date("2027-02-22T21:00:00Z"))?.matchday).toBe(10);
  });

  it("adds knockout points to the season table and ranks a knockout leg on its own", () => {
    const roster = [
      { id: "a", display_name: "Ana" },
      { id: "b", display_name: "Ben" },
    ];
    const row = (member: string, matchday: number, points: number) => ({
      member_id: member,
      display_name: member === "a" ? "Ana" : "Ben",
      matchday,
      points,
      scored: 1,
      exact_scores: 0,
      predictions: 1,
    });
    const rows = [row("a", 8, 6), row("b", 8, 2), row("a", 9, 0), row("b", 9, 7)];

    const season = buildSeasonStandings({ rows, roster, throughMatchday: 9, startMatchday: 2 });
    expect(season.map((r) => [r.displayName, r.totalPoints, r.movement])).toEqual([
      ["Ben", 9, 1],
      ["Ana", 6, -1],
    ]);

    const leg = buildMatchdayStandings({ rows, roster, matchday: 9 });
    expect(leg[0]).toMatchObject({ displayName: "Ben", isMatchdayWinner: true });
  });

  it("scores a February league from the knockout only", () => {
    const roster = [{ id: "a", display_name: "Ana" }];
    const rows = [
      { member_id: "a", display_name: "Ana", matchday: 8, points: 5, scored: 1, exact_scores: 1, predictions: 1 },
      { member_id: "a", display_name: "Ana", matchday: 9, points: 3, scored: 1, exact_scores: 0, predictions: 1 },
    ];
    const season = buildSeasonStandings({ rows, roster, throughMatchday: 9, startMatchday: 9 });
    expect(season[0]).toMatchObject({ totalPoints: 3, movement: null });
  });
});

describe("isAwaitingDraw", () => {
  const base = {
    startMatchday: null,
    competitionKind: "cup",
    matchdays: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    leaguePhaseMatchdays: UCL,
  };

  it("is true for a cup between rounds, before the final is scheduled", () => {
    expect(isAwaitingDraw(base)).toBe(true);
  });

  it("is false once the final is on the schedule", () => {
    expect(isAwaitingDraw({ ...base, matchdays: [...base.matchdays, 17] })).toBe(false);
  });

  it("is false when something is open, for a domestic league, or without a league phase", () => {
    expect(isAwaitingDraw({ ...base, startMatchday: 9 })).toBe(false);
    expect(isAwaitingDraw({ ...base, competitionKind: "league" })).toBe(false);
    expect(isAwaitingDraw({ ...base, leaguePhaseMatchdays: null })).toBe(false);
  });
});
