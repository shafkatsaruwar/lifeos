import type { Metadata } from "next";
import Link from "next/link";
import { getMarketingEmailIdentity } from "@/lib/email/marketingCompliance";
import { MINIMUM_SIGNUP_AGE } from "@/lib/legal/ageGate";

export const metadata: Metadata = {
  title: "Privacy — LifeOS",
  description: "What LifeOS saves, who else touches it, and how to delete it.",
};

export default function PrivacyPage() {
  const { supportEmail } = getMarketingEmailIdentity();
  const contact = supportEmail.endsWith("example.com") ? null : supportEmail;
  return (
    <main className="legal-page">
      <p className="eyebrow">Legal</p>
      <h1>Privacy</h1>
      <p>The short version: LifeOS saves what you put in it so it can show it back to you. There are no ads, and your data isn&apos;t sold.</p>
      <p>Last changed December 31, 2026.</p>

      <section className="legal-card">
        <h2>What gets saved</h2>
        <p>Your name, email and profile picture from the account you sign in with. And whatever you add: tasks, events, notes, classes, jobs, money you type in, files you upload, and your settings.</p>
        <p>LifeOS never asks for a bank login or a card number, so please don&apos;t type them in.</p>
      </section>

      <section className="legal-card">
        <h2>Where it lives</h2>
        <p>In Google Firebase, under your account. The rules there only let your own sign-in open it. The website runs on Vercel. The person who runs LifeOS manages that database, so they could technically reach what&apos;s in it. Some of it is also kept on your device so the app opens fast.</p>
      </section>

      <section className="legal-card">
        <h2>Only if you use these</h2>
        <ul>
          <li><strong>Gmail, Google, Outlook or iCloud calendars.</strong> If you connect one, LifeOS reads from it to show it to you. Disconnect any time in Settings.</li>
          <li><strong>Calendar import from a photo or PDF.</strong> The file goes to Anthropic&apos;s AI to find the dates. LifeOS doesn&apos;t keep the file.</li>
          <li><strong>Assistant access.</strong> If you link an AI assistant, it can read the parts of LifeOS you let it. Finance stays out.</li>
        </ul>
      </section>

      <section className="legal-card">
        <h2>Your choices</h2>
        <p>Download everything in Settings, under Privacy &amp; data. Delete your account and everything in it in Settings, under Account. Deleting can&apos;t be undone.</p>
      </section>

      <section className="legal-card">
        <h2>Age</h2>
        <p>You have to be {MINIMUM_SIGNUP_AGE} or older to use LifeOS.</p>
      </section>

      {contact ? (
        <section className="legal-card">
          <h2>Questions</h2>
          <p>Email <a href={`mailto:${contact}`}>{contact}</a>.</p>
        </section>
      ) : null}

      <p><Link href="/">Back to LifeOS</Link></p>
    </main>
  );
}
