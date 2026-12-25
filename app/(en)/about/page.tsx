import type {Metadata} from "next";
import Link from "next/link";
import {SiteFooter,SiteHeader} from "../../SiteChrome";
import {SITE_MANIFEST,SITE_SOCIAL_IMAGE,SITE_ICONS,SITE_NAME,SITE_URL} from "../../seo-metadata";

const path="/about";
const title="About Text Analysis Tools";
const description="Free word frequency, keyword density, n-gram, TF-IDF, and similarity analysis in your browser, through a public API, or with a local CLI and MCP server.";

export const metadata:Metadata={
  metadataBase:new URL(SITE_URL),
  title,
  description,
  alternates:{canonical:path},
  openGraph:{type:"website",url:path,siteName:SITE_NAME,title,description,locale:"en_US",images:[SITE_SOCIAL_IMAGE]},
  twitter:{card:"summary_large_image",title,description,images:[SITE_SOCIAL_IMAGE]},
  icons:SITE_ICONS,
  manifest:SITE_MANIFEST,
};
export const revalidate=300;

export default function Page(){
  return <main className="article-page">
    <SiteHeader locale="en"/>
    <article>
      <div className="article-hero">
        <nav className="breadcrumbs" aria-label="Breadcrumb"><Link href="/">Home</Link><span>/</span><span>About</span></nav>
        <h1>About Text Analysis Tools</h1>
      </div>
      <div className="article-layout article-layout-single">
        <div className="article-body">
          <section>
            <p>Text Analysis Tools provides free, transparent word frequency, keyword density, n-gram, Bag of Words, TF-IDF, and similarity analysis for people, developers, and AI agents.</p>
            <p>Use the browser tools, public API, or local CLI and MCP server. Deterministic text analysis measures vocabulary and frequency; it does not verify facts or predict search rankings.</p>
            <p><a href="https://github.com/Tovt46/textanalysis.tools">Source on GitHub</a> · <a href="https://www.npmjs.com/package/textanalysis-tools">npm package</a></p>
            <p><a href="/privacy">Privacy and data handling</a></p>
          </section>
        </div>
      </div>
    </article>
    <SiteFooter locale="en"/>
  </main>;
}
