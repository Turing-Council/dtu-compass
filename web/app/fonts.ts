import { Inter, JetBrains_Mono, Outfit } from "next/font/google";
import localFont from "next/font/local";

// Text and numbers.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "latin-ext"],
});

// Titles: one weight.
const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin", "latin-ext"],
  weight: ["600"],
});

// The thin "DTU" in the logo: Outfit Light with these three letters only (fonts.googleapis.com/css2?family=Outfit:wght@300&text=DTU),
// 0.9 KB where the whole weight is 14.
const outfitLight = localFont({
  variable: "--font-outfit-light",
  src: "../assets/fonts/outfit-light-dtu.woff2",
  weight: "300",
  adjustFontFallback: false,
});

// Code text only: addresses, commands, formulas, tokens. Few pages have any, so it is not preloaded.
const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400"],
  preload: false,
});

/** For the class of `<html>`: the layout, and global-error.tsx, which draws its own. */
export const FONTS = `${inter.variable} ${outfit.variable} ${outfitLight.variable} ${jetbrainsMono.variable}`;
