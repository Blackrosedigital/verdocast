import type { Metadata } from "next";
import { ContactLink, LegalPage, LegalSection } from "@/components/marketing/legal";

export const metadata: Metadata = {
  title: "Competition Rules - Verdocast",
  description:
    "How Verdocast prediction leagues are scored, how winners are decided, and how prizes work.",
  alternates: { canonical: "/competition-rules" },
};

export default function CompetitionRulesPage() {
  return (
    <LegalPage
      title="Competition Rules"
      updated="4 December 2026"
      intro={
        <p>
          These rules apply to every Verdocast prediction league, alongside our{" "}
          <a href="/terms" className="text-primary underline">
            Terms of Service
          </a>
          . A league organiser can add their own prize terms, but they can&rsquo;t
          override the points below about free entry and skill.
        </p>
      }
    >
      <LegalSection title="Free to play, no purchase necessary">
        <p>
          Playing in a Verdocast league is always free for members. No payment,
          stake or purchase is needed to join a league, make predictions or win a
          prize. Where an organisation pays for a league licence, that pays for
          the service, not for any member&rsquo;s entry.
        </p>
        <p>
          Verdocast is not a betting or gambling service. There are no odds,
          stakes or wagers, and members never pay to take part in a prize draw.
        </p>
      </LegalSection>

      <LegalSection title="A game of skill">
        <p>
          Winners are decided only by the accuracy of their predictions. Nothing
          is decided by chance or random draw.
        </p>
      </LegalSection>

      <LegalSection title="Who can take part">
        <ul className="list-disc space-y-2 pl-5">
          <li>Anyone invited to a league by its organiser.</li>
          <li>
            Members must be 18 or over to receive a prize, unless the organiser
            states otherwise and the prize is suitable for under-18s.
          </li>
          <li>One account per person. Duplicate or fake accounts can be removed.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Predictions and scoring">
        <ul className="list-disc space-y-2 pl-5">
          <li>Each prediction locks at the match&rsquo;s kickoff and cannot be changed afterwards.</li>
          <li>
            Default scoring: exact score 5 points; correct goal difference 3
            points; correct result (win, draw or loss) 2 points; otherwise 0.
          </li>
          <li>
            A league only scores from its own start matchday. Matches before
            that are visible but score nothing, so a league starting mid-season
            is fair to everyone in it.
          </li>
          <li>
            Results come from a third-party data provider. Points are awarded
            once, when a result is confirmed as final.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Deciding the winner">
        <p>
          The winner is the member with the most points at the end of the
          league&rsquo;s period. If members are level on points, the one with
          more exact scores ranks higher. If they are still level, they share the
          position, and the organiser decides how a shared prize is split.
        </p>
      </LegalSection>

      <LegalSection title="Prizes">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            Prizes are set, funded and delivered by the league organiser (for
            example your employer), not by Verdocast, unless Verdocast states
            otherwise in writing.
          </li>
          <li>
            The organiser must describe the prize and how many top places qualify
            on the league page before the league starts, and must not charge
            members to qualify.
          </li>
          <li>
            Prizes are non-transferable unless the organiser says otherwise. No
            cash alternative is required.
          </li>
          <li>
            Organisers should check their own tax and HR rules for gifts to
            staff.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Fair play">
        <p>
          Attempts to edit predictions after kickoff, use multiple accounts or
          interfere with the service lead to disqualification. Verdocast and the
          organiser may correct a leaderboard if a data error is found.
        </p>
      </LegalSection>

      <LegalSection title="Not affiliated">
        <p>
          Verdocast is independent and is not affiliated with, endorsed by or
          sponsored by FIFA, UEFA, the Premier League or any club or governing
          body. Competition and team names are used only to identify fixtures.
        </p>
      </LegalSection>

      <LegalSection title="Questions">
        <p>
          Email <ContactLink />.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
