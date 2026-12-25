import type {Metadata} from "next";
import Link from "next/link";
import {SiteFooter,SiteHeader} from "../../SiteChrome";
import {SITE_MANIFEST,SITE_SOCIAL_IMAGE,SITE_ICONS,SITE_NAME,SITE_URL} from "../../seo-metadata";

const path="/contact";
const title="Contact Text Analysis Tools";
const description="Email Text Analysis Tools with questions, feedback, or privacy requests, or report a reproducible bug in the public GitHub issue tracker.";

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
        <nav className="breadcrumbs" aria-label="Breadcrumb"><Link href="/">Home</Link><span>/</span><span>Contact</span></nav>
        <h1>Contact Text Analysis Tools</h1>
      </div>
      <div className="article-layout article-layout-single">
        <div className="article-body">
          <section>
            <p>For questions, feedback, and privacy requests, email <a href="mailto:alextovt2@gmail.com">alextovt2@gmail.com</a>.</p>
            <p>For reproducible bugs and feature requests, use the <a href="https://github.com/Tovt46/textanalysis.tools/issues">GitHub issue tracker</a>. Public issues are visible to everyone; remove private text and credentials before posting.</p>
            <p><a href="/privacy">Privacy and data handling</a></p>
          </section>
        </div>
      </div>
    </article>
    <SiteFooter locale="en"/>
  </main>;
}
