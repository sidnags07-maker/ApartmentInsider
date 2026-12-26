"use client";
// Write an email to the listing agent here, then send it from YOUR email app.
// We never see or store the message: it goes from your account to the agent.
import { useState } from "react";
import { gmailHref, mailtoHref, MAX_EMAIL_BODY } from "@/lib/contact";
import SafetyTips from "./SafetyTips";

type Props = {
  to: string; // already checked by safeEmail() on the server
  agentName: string | null;
  address: string;
  price: number;
  senderName: string | null;
};

export default function EmailComposer({ to, agentName, address, price, senderName }: Props) {
  const firstName = senderName?.split(" ")[0] ?? "";
  const [subject, setSubject] = useState(`Inquiry about ${address}`);
  const [body, setBody] = useState(
    `Hi ${agentName?.split(" ")[0] ?? "there"},\n\n` +
      `I found your listing for ${address} ($${price.toLocaleString()}/mo) on ApartmentInsider. ` +
      `I'm starting an internship nearby and I'm looking for a place from [start date] to [end date].\n\n` +
      `Is it still available, and would a short-term lease work?\n\n` +
      `Thanks,\n${firstName}`
  );
  const [ack, setAck] = useState(false);
  const [copied, setCopied] = useState(false);

  const tooLong = body.length > MAX_EMAIL_BODY;
  const ready = ack && !tooLong && subject.trim() && body.trim();

  async function copyAll() {
    await navigator.clipboard.writeText(`To: ${to}\nSubject: ${subject}\n\n${body}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const input = "w-full rounded-md border border-gray-300 bg-transparent px-3 py-2 text-sm dark:border-gray-700";
  const disabledLink = "pointer-events-none opacity-40";

  return (
    <div className="space-y-3">
      <p className="text-sm">
        To: <strong>{agentName ?? "Listing agent"}</strong> <span className="text-gray-500">&lt;{to}&gt;</span>
      </p>
      <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={150} className={input} aria-label="Subject" />
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={9} className={input} aria-label="Message" />
      <p className={`text-xs ${tooLong ? "text-red-500" : "text-gray-500"}`}>
        {body.length}/{MAX_EMAIL_BODY}{tooLong ? ": too long for some email apps, please shorten it" : ""}
        {body.includes("[start date]") ? " · Fill in your dates" : ""}
      </p>

      <SafetyTips compact />
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-1" />
        <span>I&apos;ve read the safety tips.</span>
      </label>

      <p className="text-xs text-gray-500">
        ✉️ This opens your own email app. <strong>The agent will see your email address</strong> and reply to it directly.
        ApartmentInsider doesn&apos;t see or store this message.
      </p>

      <div className="flex flex-wrap gap-2">
        <a href={ready ? mailtoHref(to, subject, body) : undefined} aria-disabled={!ready}
          className={`rounded-md bg-black px-4 py-2 text-sm font-medium text-white dark:bg-white dark:text-black ${ready ? "" : disabledLink}`}>
          Open in email app
        </a>
        <a href={ready ? gmailHref(to, subject, body) : undefined} target="_blank" rel="noopener noreferrer" aria-disabled={!ready}
          className={`rounded-md border border-gray-300 px-4 py-2 text-sm dark:border-gray-700 ${ready ? "" : disabledLink}`}>
          Open in Gmail ↗
        </a>
        <button type="button" onClick={copyAll} disabled={!ready}
          className="rounded-md border border-gray-300 px-4 py-2 text-sm disabled:opacity-40 dark:border-gray-700">
          {copied ? "Copied ✓" : "Copy"}
        </button>
      </div>
    </div>
  );
}
