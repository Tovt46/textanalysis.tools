import type {Metadata} from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "./redesign-system.css";
import NotFoundPage from "./NotFoundPage";
import {SITE_ICONS,SITE_MANIFEST} from "./seo-metadata";
import ThemeInit from "./ThemeInit";

// There are four root layouts, so an address outside them needs a complete document of its own.
export const metadata:Metadata={title:"Page not found | Text Analysis Tools",icons:SITE_ICONS,manifest:SITE_MANIFEST};

const geistSans=Geist({variable:"--font-geist-sans",subsets:["latin","cyrillic"]});
const geistMono=Geist_Mono({variable:"--font-geist-mono",subsets:["latin","cyrillic"]});

export default function GlobalNotFound(){
  return <html lang="en" suppressHydrationWarning><head><ThemeInit/></head><body className={`${geistSans.variable} ${geistMono.variable}`}><NotFoundPage locale="en"/></body></html>;
}
