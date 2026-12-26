import type { Metadata } from "next";
import { Bricolage_Grotesque, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

// Body text: friendly, very readable. Display (logo, headlines, prices): quirky, with character.
const body = Plus_Jakarta_Sans({ variable: "--font-body", subsets: ["latin"] });
const display = Bricolage_Grotesque({ variable: "--font-display-face", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "ApartmentInsider: housing near your internship", template: "%s · ApartmentInsider" },
  description:
    "Find short-term housing near your internship or new job. Real commute times, sublets from other interns, and reviews from past renters.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${body.variable} ${display.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
