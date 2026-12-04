import type { Metadata } from "next";
import { ContactLink, LegalPage, LegalSection } from "@/components/marketing/legal";

export const metadata: Metadata = {
  title: "Data Processing Agreement - Verdocast",
  description:
    "Verdocast's data processing terms for organisations running company prediction leagues.",
  alternates: { canonical: "/dpa" },
};

const SUBPROCESSORS = [
  { name: "Supabase", purpose: "Database and authentication" },
  { name: "Vercel", purpose: "Hosting" },
  { name: "Resend", purpose: "Transactional email (sign-in links, invitations, reminders)" },
  { name: "Stripe", purpose: "Payment processing for licences" },
  { name: "PostHog", purpose: "Product analytics, only with a member's consent" },
];

export default function DpaPage() {
  return (
    <LegalPage
      title="Data Processing Agreement"
      updated="4 December 2026"
      intro={
        <p>
          When an organisation runs a Verdocast league for its staff, it invites
          people and decides how the league is used. These terms explain our
          roles under UK GDPR and form part of the{" "}
          <a href="/terms" className="text-primary underline">
            Terms of Service
          </a>{" "}
          for organisations with a licence. A countersigned copy is available on
          request.
        </p>
      }
    >
      <LegalSection title="Roles">
        <p>
          For a company league, the organisation is the controller of its
          members&rsquo; personal data and Verdocast is its processor. For leagues
          people set up themselves, Verdocast is the controller, as described in
          our{" "}
          <a href="/privacy" className="text-primary underline">
            Privacy Policy
          </a>
          .
        </p>
      </LegalSection>

      <LegalSection title="What we process">
        <ul className="list-disc space-y-2 pl-5">
          <li>Data subjects: the organisation&rsquo;s invited members and admins.</li>
          <li>Data: email address, display name, league membership and predictions.</li>
          <li>Purpose: running the league, scoring, leaderboards and related email.</li>
          <li>Duration: for the licence term, then as set out under &ldquo;End of service&rdquo;.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Our commitments">
        <ul className="list-disc space-y-2 pl-5">
          <li>Process data only on the organisation&rsquo;s documented instructions.</li>
          <li>Keep it confidential and limit access to people who need it.</li>
          <li>
            Apply appropriate security measures, described on our{" "}
            <a href="/security" className="text-primary underline">
              Security
            </a>{" "}
            page.
          </li>
          <li>Help the organisation respond to data subject requests.</li>
          <li>Notify the organisation without undue delay after becoming aware of a personal data breach.</li>
          <li>Make available the information needed to show compliance with these terms.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Sub-processors">
        <p>The organisation authorises these sub-processors:</p>
        <ul className="list-disc space-y-1 pl-5">
          {SUBPROCESSORS.map((s) => (
            <li key={s.name}>
              <span className="text-foreground">{s.name}</span> &mdash; {s.purpose}
            </li>
          ))}
        </ul>
        <p>
          We&rsquo;ll give notice on this page before adding or replacing a
          sub-processor, so the organisation can object.
        </p>
      </LegalSection>

      <LegalSection title="International transfers">
        <p>
          Where a sub-processor handles data outside the UK, the transfer relies
          on UK adequacy regulations or the UK International Data Transfer
          Addendum to the EU Standard Contractual Clauses.
        </p>
      </LegalSection>

      <LegalSection title="End of service">
        <p>
          When a licence ends, the organisation can ask us to delete or return
          its members&rsquo; data. Otherwise we delete or anonymise it within 90
          days of the end of the league&rsquo;s season, unless the law requires
          us to keep it.
        </p>
      </LegalSection>

      <LegalSection title="Signed copy">
        <p>
          To request a countersigned copy for your records, email <ContactLink />{" "}
          with your organisation&rsquo;s legal name and address.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
