import type { ReactNode } from "react";

export const LEGAL_CONTACT = "support@verdocast.com";

/** Shell for the legal and trust pages: title, last-updated line, intro. */
export function LegalPage({
  title,
  updated,
  intro,
  children,
}: {
  title: string;
  updated: string;
  intro: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="font-display text-5xl tracking-wide text-foreground sm:text-6xl">
        {title}
      </h1>
      <p className="mt-3 font-mono text-xs uppercase tracking-widest text-muted-foreground">
        Last updated: {updated}
      </p>
      <div className="mt-6 text-sm leading-relaxed text-muted-foreground">{intro}</div>
      {children}
    </div>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="font-display text-2xl tracking-wide text-foreground">{title}</h2>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-muted-foreground">
        {children}
      </div>
    </section>
  );
}

export function ContactLink() {
  return (
    <a href={`mailto:${LEGAL_CONTACT}`} className="text-primary underline">
      {LEGAL_CONTACT}
    </a>
  );
}
