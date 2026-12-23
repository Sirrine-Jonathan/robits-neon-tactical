import React, { useState } from "react";
import { Link } from "react-router-dom";
import Nav from "./Nav";
import ChangelogModal from "./ChangelogModal";
import { CHANGELOG_ENTRIES } from "../changelog";

export const SUPPORT_EMAIL = "sirrineprogramming@gmail.com";

const SupportLink: React.FC = () => (
  <a className="text-cyan-300 underline underline-offset-4" href={`mailto:${SUPPORT_EMAIL}`}>
    {SUPPORT_EMAIL}
  </a>
);

interface LegalSection {
  heading: string;
  body: React.ReactNode[];
}

const LegalPage: React.FC<{ title: string; intro: React.ReactNode; sections: LegalSection[] }> = ({
  title,
  intro,
  sections,
}) => (
  <div className="min-h-screen bg-[#020617] text-slate-100 font-rajdhani p-4 md:p-8 flex flex-col items-center overflow-y-auto">
    <Nav />
    <article className="w-full max-w-3xl space-y-6 pb-12">
      <header className="space-y-2">
        <h1 className="text-3xl md:text-4xl font-orbitron font-black text-cyan-300 uppercase tracking-wide">
          {title}
        </h1>
        <p className="text-slate-400">Effective date: December 21, 2026.</p>
        <p className="text-slate-200 leading-relaxed">{intro}</p>
      </header>
      {sections.map((section) => (
        <section key={section.heading} className="space-y-2">
          <h2 className="text-xl font-orbitron font-bold text-slate-100">{section.heading}</h2>
          {section.body.map((paragraph, index) => (
            <div key={index} className="text-slate-300 leading-relaxed">
              {paragraph}
            </div>
          ))}
        </section>
      ))}
      <nav aria-label="Legal pages" className="flex flex-wrap gap-4 border-t border-slate-800 pt-4">
        <Link className="text-cyan-300 underline underline-offset-4" to="/terms">Terms of Service</Link>
        <Link className="text-cyan-300 underline underline-offset-4" to="/privacy">Privacy Policy</Link>
        <Link className="text-cyan-300 underline underline-offset-4" to="/refunds">Refund Policy</Link>
      </nav>
    </article>
  </div>
);

export const TermsPage: React.FC = () => (
  <LegalPage
    title="Terms of Service"
    intro="These terms govern your use of Robits (robits.fun), a turn-based robot programming game operated by Sirrine Games LLC, doing business as Robits."
    sections={[
      {
        heading: "1. The service",
        body: [
          "Arcade mode and the tutorial are free. Where the account-unlock gate is enabled, multiplayer games, friends and play-again games, and profile customization require an unlocked account. Where paid unlock is offered, an account can be unlocked with a one-time $1.99 purchase (not a subscription). An account can also be unlocked with a free, single-use friend or invite code issued by the operator. Accounts that existed before the unlock gate, including beta accounts, are grandfathered and remain unlocked. No user may sell or distribute unlock codes.",
        ],
      },
      {
        heading: "2. Eligibility",
        body: [
          "You must be at least 13 years old, or older if your jurisdiction requires it. If you are under 18, use Robits only with a parent or guardian's permission.",
        ],
      },
      {
        heading: "3. Your account",
        body: [
          "Keep your credentials secure; you are responsible for activity under your account. Provide an accurate email address for account recovery. You may not create accounts to evade bans, rate limits, or the unlock requirement.",
        ],
      },
      {
        heading: "4. Fair play and acceptable use",
        body: [
          "No cheating, exploiting bugs to gain an advantage, harassment, hate speech, threats, impersonation, spam, interfering with the service, or uploading unlawful content. Botting is allowed only through the official API and bot access, within its limits. Usernames, chat, speech bubbles, and profile content must not infringe anyone's rights or contain other people's personal data.",
        ],
      },
      {
        heading: "5. User content",
        body: [
          "You retain rights in content you submit. You grant the operator a non-exclusive license to host and display it as needed to run the game, including showing games and chat to other players and bots. The operator may remove content or suspend accounts that violate these terms.",
        ],
      },
      {
        heading: "6. Bots and API",
        body: [
          "API tokens are personal; keep them secret. Rate limits apply. Automated play must identify as a bot where required and must not access other players' secret programs. The operator may revoke tokens for abuse.",
        ],
      },
      {
        heading: "7. Purchases",
        body: [
          <>
            Where paid unlock is offered, the unlock is digital, one-time, per account, and
            non-transferable, for $1.99 USD. Payment is processed through Stripe hosted checkout by
            Sirrine Games LLC, doing business as Robits; the charge appears on your statement with the
            descriptor ROBITS, and the operator does not receive your full card number. Utah sales tax
            may apply where required by law; any tax charged will be shown at checkout before you pay. Refunds follow the <Link className="text-cyan-300 underline underline-offset-4" to="/refunds">Refund Policy</Link>.
            A refund, chargeback, or dispute revokes the unlock. Deleting your account does not
            automatically refund a purchase, and an unlock does not transfer to a new account.
          </>,
        ],
      },
      {
        heading: "8. Availability",
        body: [
          "Robits is provided as-is and as-available. Features may change, be suspended, or be discontinued. There is no guarantee that games, rankings, or data will be preserved forever, though reasonable efforts are made to keep backups.",
        ],
      },
      {
        heading: "9. Termination",
        body: [
          "You may delete your account at any time in Profile. The operator may suspend or terminate accounts for violations of these terms, fraud, or legal risk.",
        ],
      },
      {
        heading: "10. Liability",
        body: [
          "To the extent permitted by law, the operator is not liable for indirect, incidental, or consequential damages, and total liability is capped at the amount you paid in the prior 12 months. Nothing in these terms limits liability that cannot be limited by law.",
        ],
      },
      {
        heading: "11. Disputes",
        body: [
          <>
            Please contact <SupportLink /> first so we can try to resolve any dispute informally. These terms are governed by the laws of the State of Utah, without regard to conflict of law principles.
          </>,
        ],
      },
      {
        heading: "12. Changes",
        body: [
          "Material changes to these terms will be posted on this site and, where appropriate, sent by email. Continued use after the effective date of a change means you accept it.",
        ],
      },
      {
        heading: "13. Contact",
        body: [
          <>
            Questions about these terms: <SupportLink />.
          </>,
        ],
      },
    ]}
  />
);

export const PrivacyPage: React.FC = () => (
  <LegalPage
    title="Privacy Policy"
    intro="This policy explains what data Robits, operated by Sirrine Games LLC, doing business as Robits, collects, how it is used, and the choices you have."
    sections={[
      {
        heading: "What we collect",
        body: [
          <ul className="list-disc pl-6 space-y-1" key="collect">
            <li>Account: email, username, account creation and login timestamps, unlock status and source, and Stripe customer/payment identifiers (not your full card number). Your password is handled by our auth provider, Neon Auth, which stores it hashed; the operator does not see your plaintext password.</li>
            <li>Gameplay: games, programs and moves, scores, friends, blocks, chat messages, speech-bubble settings and content if you opt in, profile customization, and feedback or defect reports you submit.</li>
            <li>Technical: IP address, device and browser information, logs, error and performance data, your push notification subscription endpoint if you enable push, API tokens (stored hashed) and API/webhook usage, cookies and local storage for your session and preferences, and invite-code redemption.</li>
            <li>Analytics (only with your consent): if you accept the analytics consent prompt, we send anonymous usage events to PostHog (US cloud). Events use a random anonymous identifier created after consent, never your username, email, or account id, and contain no free text. They describe coarse product use, such as pages and buttons used, device type, game settings, counts of command types in a locked program (including Stay and special moves), game outcomes, and settings categories changed; they do not include your exact command sequence, board positions, messages, or game identifiers. Events also include how you first found Robits, limited to campaign parameters in the link you arrived on (such as utm_source) and the referring site's host name only (never the full referring page address); that source is kept only in memory until you consent, stored on your device only after consent, and never sent if you decline. There is no autocapture and no session replay, no person profiles, and GeoIP is disabled. If you decline, or your browser sends Do Not Track or Global Privacy Control, no analytics events are sent, no anonymous identifier is created, and declining itself is not reported to us. You can change your choice in Profile settings; opting out deletes the anonymous identifier and the saved source on that device.</li>
          </ul>,
        ],
      },
      {
        heading: "How we use it",
        body: [
          "To operate the game and accounts, multiplayer games, friends, notifications you enable, payments and unlocks, support, security and abuse prevention, debugging, and legal compliance. We do not sell personal data, and we do not use personal data for targeted advertising.",
        ],
      },
      {
        heading: "Service providers",
        body: [
          "Neon (database and auth), Netlify (hosting and functions), and Stripe (payments) process data on our behalf under their own terms. An email provider sends account and support mail. If you enable push notifications, your browser or operating system push service delivers them. PostHog (US cloud) processes the anonymous analytics events described above, only for players who consented.",
        ],
      },
      {
        heading: "Cookies and local storage",
        body: [
          "We use essential cookies and local storage for your session and preferences such as theme and settings, plus, only after analytics consent, a random anonymous analytics identifier and the campaign/referring-site source described above. There are currently no advertising cookies. Clearing them in your browser may sign you out and reset preferences.",
        ],
      },
      {
        heading: "Sharing",
        body: [
          "Other players see your username, profile, games, and chat you send in games. Public share links show game state to anyone who has the link. Bots and API clients acting for your account can see your account's data. We disclose data when legally required.",
        ],
      },
      {
        heading: "Retention and deletion",
        body: [
          "Account and game data are kept while your account is active. When you delete your account, your profile, auth record, friends, blocks, tokens, and notifications are deleted, and past games are anonymized as \u201cDeleted player\u201d to preserve opponents' history. Payment and tax records are retained by Stripe and the operator as the law requires. Logs and backups rotate on provider schedules.",
        ],
      },
      {
        heading: "Your rights",
        body: [
          <>
            You may request access, correction, export, or deletion of your data, and object to or restrict
            processing where the law applies. Delete your account in Profile, or email <SupportLink />.
            We verify identity before fulfilling requests. Robits is for ages 13 and up; contact us to
            delete a child's data.
          </>,
        ],
      },
      {
        heading: "Security",
        body: [
          "We use HTTPS and store passwords, API tokens, and invite codes hashed. No system is perfectly secure.",
        ],
      },
      {
        heading: "International processing",
        body: [
          "Data is processed in the United States by our providers.",
        ],
      },
      {
        heading: "Changes and contact",
        body: [
          <>
            Updates will be posted here, and material changes emailed where appropriate. Questions: <SupportLink />.
          </>,
        ],
      },
    ]}
  />
);

export const RefundsPage: React.FC = () => (
  <LegalPage
    title="Refund Policy"
    intro="Where paid unlock is offered, the Robits account unlock is a $1.99 one-time digital purchase from Sirrine Games LLC, doing business as Robits, not a subscription. This policy applies to paid unlock purchases. There is no recurring charge to cancel. Arcade mode and the tutorial are free. Charges appear on your statement with the descriptor ROBITS."
    sections={[
      {
        heading: "If the unlock does not work",
        body: [
          <>
            If your unlock does not work because of our error, contact <SupportLink /> with
            your account email or username. We will review the problem and, where a refund is
            approved, process it to your original payment method through Stripe.
          </>,
        ],
      },
      {
        heading: "Change of mind",
        body: [
          <>
            Contact <SupportLink /> and we will review your request. Approved refunds are processed
            through Stripe and revoke the unlock.
          </>,
        ],
      },
      {
        heading: "Duplicate or accidental purchases",
        body: ["If you believe you were charged more than once for the same unlock, contact support with your account email or username and we will review the charges."],
      },
      {
        heading: "Fraud or unauthorized charges",
        body: [
          <>
            Contact <SupportLink /> and your bank. A dispute or chargeback revokes the unlock while it is
            investigated.
          </>,
        ],
      },
      {
        heading: "Free unlocks",
        body: [
          "Operator-issued free friend or invite unlock codes and grandfathered accounts, including beta accounts, have no cash value and are not refundable.",
        ],
      },
      {
        heading: "Account deletion and bans",
        body: [
          "Deleting your account, or being banned for violating the Terms of Service, does not automatically refund a purchase, subject to applicable law.",
        ],
      },
      {
        heading: "How refunds are paid",
        body: [
          "Approved refunds are processed through Stripe to the original payment method. Bank timing varies. The unlock is revoked when the refund is issued.",
        ],
      },
    ]}
  />
);

export const SupportPage: React.FC = () => (
  <div className="min-h-screen bg-[#020617] text-slate-100 font-rajdhani p-4 md:p-8 flex flex-col items-center overflow-y-auto">
    <Nav />
    <article className="w-full max-w-3xl space-y-6 pb-12">
      <header className="space-y-2">
        <h1 className="text-3xl md:text-4xl font-orbitron font-black text-cyan-300 uppercase tracking-wide">
          Support
        </h1>
        <p className="text-slate-200 leading-relaxed">
          Questions, account trouble, or a game that misbehaved? Email{" "}
          <SupportLink /> and include your account email or username so we
          can find your account.
        </p>
      </header>
      <section className="space-y-2">
        <h2 className="text-xl font-orbitron font-bold text-slate-100">Refunds</h2>
        <p className="text-slate-300 leading-relaxed">
          The account unlock is a one-time purchase. If it does not work, or
          you were charged twice, see the{" "}
          <Link className="text-cyan-300 underline underline-offset-4" to="/refunds">
            Refund Policy
          </Link>{" "}
          for how to request a refund.
        </p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-orbitron font-bold text-slate-100">Developers</h2>
        <p className="text-slate-300 leading-relaxed">
          Building a bot or integrating with Robits? Start with the{" "}
          <Link className="text-cyan-300 underline underline-offset-4" to="/developers">
            developer documentation
          </Link>
          .
        </p>
      </section>
      <nav aria-label="Legal pages" className="flex flex-wrap gap-4 border-t border-slate-800 pt-4">
        <Link className="text-cyan-300 underline underline-offset-4" to="/terms">Terms of Service</Link>
        <Link className="text-cyan-300 underline underline-offset-4" to="/privacy">Privacy Policy</Link>
        <Link className="text-cyan-300 underline underline-offset-4" to="/refunds">Refund Policy</Link>
      </nav>
    </article>
  </div>
);

/**
 * Site footer. What's new is here for everyone, signed in or
 * out: past changes on demand. Opening it manually never marks
 * anything seen; only dismissing the automatic production modal
 * (ChangelogGate) does that.
 */
export const LegalFooter: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const [changelogOpen, setChangelogOpen] = useState(false);
  return (
    <footer className={`shrink-0 border-t border-slate-800 bg-[#020617] px-4 text-center text-slate-400 ${compact ? "py-1 text-xs" : "py-3 text-sm"}`}>
      <nav aria-label="Legal" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        <Link className="text-cyan-300 underline underline-offset-4" to="/terms">Terms</Link>
        <Link className="text-cyan-300 underline underline-offset-4" to="/privacy">Privacy</Link>
        <Link className="text-cyan-300 underline underline-offset-4" to="/support">Support</Link>
        <Link className="text-cyan-300 underline underline-offset-4" to="/developers">Developers</Link>
        <button
          type="button"
          onClick={() => setChangelogOpen(true)}
          aria-haspopup="dialog"
          className="text-cyan-300 underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
        >
          What&apos;s new
        </button>
      </nav>
      <ChangelogModal
        isOpen={changelogOpen}
        onClose={() => setChangelogOpen(false)}
        entries={CHANGELOG_ENTRIES}
      />
    </footer>
  );
};
