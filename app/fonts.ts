import localFont from "next/font/local";

// Fonturi găzduite local (licență SIL OFL 1.1, textele în app/fonts/OFL-*.txt), subset latin + latin-ext:
// ă â î ș ț (cu virgulă) sunt în același fișier cu restul literelor, deci textul în română nu clipește la încărcare.
// Titluri: Bricolage Grotesque, o singură greutate; „400 900” oprește îngroșarea falsă din browser.
export const headFont = localFont({
  src: "./fonts/bricolage-grotesque-display.woff2", weight: "400 900", variable: "--font-head", display: "swap", adjustFontFallback: "Arial",
});
// Text: Hanken Grotesk, variabil 400–700
export const textFont = localFont({
  src: "./fonts/hanken-grotesk-text.woff2", weight: "400 700", variable: "--font-text", display: "swap", adjustFontFallback: "Arial",
});
export const fontVars = `${headFont.variable} ${textFont.variable}`;
