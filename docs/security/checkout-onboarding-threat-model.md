# Threat model: Checkout onboarding and buyer sign-in

- **Date:** 2026-12-11
- **Design note:** none (security fix). Finding from the Week 1 agent trial: "Stripe Checkout email is unverified, so onboarding auto sign-in is account takeover" (Critical).
- **Data and assets:** admin sessions. An org admin is whoever is signed in with the org's `owner_email`, so a session for that email controls every org, league, member list and invite the email owns.

## Data flow

1. Buyer picks a plan; `startCheckout` creates a hosted Stripe Checkout Session.
2. Buyer types an email into Stripe Checkout and pays. **Stripe does not verify that email.** Trust boundary: everything Stripe returns about the buyer's identity is buyer-supplied.
3. Stripe redirects to `/onboarding/{CHECKOUT_SESSION_ID}`. `resolveOnboarding` re-reads the session from Stripe and provisions the org (owner = checkout email) and license.
4. `completeOnboarding` renames the org and creates the first league.
5. Sign-in: the caller gets a session only by proving the inbox: a Supabase OTP code (entered in the wizard via `verifyOnboardingCode`) or the magic link in the same email. A caller already signed in as the checkout email skips this.

## STRIDE

| Threat | Where | Risk | Control | Status |
|---|---|---|---|---|
| Spoofing | Step 2 to 5: buyer types an admin's email at Checkout and is signed in as them | Critical | Removed `signInWithEmail` (service-role session minting). Onboarding never creates a session; it emails a code to the checkout address. | Fixed in this PR |
| Spoofing | Leaked success URL (history, referrer, analytics) replayed | High | After first completion the session id only redirects to normal sign-in; the code is checked against the email stored on the Stripe session, never one from the client. | Fixed (PR #6 + this PR) |
| Tampering | Client picks the email or league to verify | Medium | `verifyOnboardingCode` takes only the session id and code; email and league come from Stripe + DB server-side. | Fixed |
| Repudiation | Who completed onboarding | Low | Stripe session, `created_by_email` on the league, Supabase auth logs. | Accepted |
| Information disclosure | Checkout email shown to a holder of the session id | Low | The wizard never receives the email; the page says "the email you used at checkout". | Fixed |
| Denial of service | Code resend spam to a victim inbox | Low | Supabase Auth OTP rate limits (per email and per IP). | Accepted |
| Elevation of privilege | Buyer with someone else's email creates an org owned by that email | Low | The org is new and empty, and the attacker cannot sign in to it. The real owner sees an extra org they did not buy. | Accepted; revisit when orgs gain shared data |

## Open findings

None High or Critical.
