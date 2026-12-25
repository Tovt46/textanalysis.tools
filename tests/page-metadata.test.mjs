import assert from "node:assert/strict";
import test from "node:test";

const BASE=process.env.TEST_BASE_URL?.trim();
const content=(html,attribute,name)=>html.match(new RegExp(`<meta ${attribute}="${name}" content="([^"]*)"`))?.[1]?.trim();

test("every sitemap page has a description and Open Graph text",{skip:!BASE},async()=>{
  const sitemap=await (await fetch(new URL("/sitemap.xml",BASE))).text();
  const paths=[...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match=>new URL(match[1]).pathname);
  assert.ok(paths.includes("/about")&&paths.includes("/contact")&&paths.length>=90,`only ${paths.length} sitemap pages`);
  for(const path of paths){
    const response=await fetch(new URL(path,BASE),{headers:{accept:"text/html"}});
    assert.equal(response.status,200,path);
    const html=await response.text();
    const description=content(html,"name","description");
    assert.ok(description,`${path} has no description`);
    assert.ok(content(html,"property","og:title"),`${path} has no og:title`);
    assert.ok(content(html,"property","og:description"),`${path} has no og:description`);
  }
});
