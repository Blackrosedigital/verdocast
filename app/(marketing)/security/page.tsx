import type { Metadata } from "next";
import { ContactLink, LegalPage, LegalSection } from "@/components/marketing/legal";

export const metadata: Metadata = {
  title: "Security - Verdocast",
  description: "How Verdocast protects league and member data.",
  alternates: { canonical: "/security" },
};

export default function SecurityPage() {
  return (
    <LegalPage
      title="Security"
      updated="4 December 2026"
      intro={
        <p>
          Verdocast holds very little personal data: an email address, a display
          name and match predictions. This page explains how we protect it, for
          the IT and procurement teams reviewing us.
        </p>
      }
    >
      <LegalSection title="Data we hold">
        <ul className="list-disc space-y-2 pl-5">
          <li>Member email address and chosen display name.</li>
          <li>Organisation and league names, and members&rsquo; predictions.</li>
          <li>
            For paid licences, billing confirmation from Stripe. We never see or
            store card details.
          </li>
        </ul>
        <p>We don&rsquo;t collect passwords, phone numbers, addresses or HR data.</p>
      </LegalSection>

      <LegalSection title="Sign-in">
        <p>
          Sign-in is passwordless, using one-time magic links sent to the
          member&rsquo;s email. There are no passwords to leak or reuse.
        </p>
      </LegalSection>

      <LegalSection title="Infrastructure">
        <ul className="list-disc space-y-2 pl-5">
          <li>Hosting on Vercel; database and authentication on Supabase (Postgres).</li>
          <li>All traffic is encrypted in transit with HTTPS (TLS).</li>
          <li>Data is encrypted at rest by our database provider.</li>
          <li>
            Postgres row-level security limits each member to their own
            league&rsquo;s data, and league admin actions are checked on the
            server.
          </li>
          <li>Payments run on Stripe&rsquo;s hosted checkout, which is PCI DSS compliant.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Access and secrets">
        <p>
          Production access is limited to the people who run the service.
          Credentials are kept in the hosting provider&rsquo;s encrypted
          environment settings, never in source code.
        </p>
      </LegalSection>

      <LegalSection title="Analytics and cookies">
        <p>
          Only essential cookies are set by default. Product analytics (PostHog)
          load only after a member accepts them in the cookie banner.
        </p>
      </LegalSection>

      <LegalSection title="Sub-processors">
        <p>
          Supabase, Vercel, Resend (email), Stripe (payments) and PostHog
          (analytics, with consent). See our{" "}
          <a href="/dpa" className="text-primary underline">
            Data Processing Agreement
          </a>{" "}
          for details.
        </p>
      </LegalSection>

      <LegalSection title="Reporting an issue">
        <p>
          If you think you&rsquo;ve found a security problem, email{" "}
          <ContactLink /> with &ldquo;Security&rdquo; in the subject. We&rsquo;ll
          reply promptly and won&rsquo;t take action against good-faith research.
        </p>
      </LegalSection>

      <LegalSection title="Security questionnaires">
        <p>
          Need a completed questionnaire for procurement? Email <ContactLink />.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
