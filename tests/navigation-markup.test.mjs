import assert from "node:assert/strict";
import test from "node:test";

const BASE=process.env.TEST_BASE_URL?.trim();
const cache=new Map();
async function page(path){
  if(!cache.has(path))cache.set(path,(async()=>{const response=await fetch(new URL(path,BASE),{headers:{accept:"text/html"}});assert.equal(response.status,200,path);return response.text();})());
  return cache.get(path);
}
const LOCALES=["","/ru","/uk","/es"];
const GUIDES=["how-to-calculate-word-frequency","keyword-density-formula","bag-of-words-model","bag-of-words-vs-word2vec","tf-idf-formula","cosine-similarity-for-text","what-are-n-grams","compare-texts-by-word-frequency"];
const main=html=>html.match(/<main[\s\S]*<\/main>/)?.[0].replace(/<footer[\s\S]*?<\/footer>/g,"")||"";
const structuredData=html=>[...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(match=>JSON.parse(match[1]));

test("every guide leads back to the guide list of its language",{skip:!BASE},async()=>{
  for(const locale of LOCALES)for(const guide of GUIDES){
    const html=await page(`${locale}/${guide}`);
    const links=[...html.match(/<nav class="breadcrumbs"[\s\S]*?<\/nav>/)[0].matchAll(/href="([^"]+)"/g)].map(match=>match[1]);
    assert.deepEqual(links,[locale||"/",`${locale}/guides`],`${locale}/${guide}`);
  }
});

test("the Word2Vec comparison is linked from the home page, tools, guides and the model guide",{skip:!BASE},async()=>{
  for(const locale of LOCALES)for(const source of [locale||"/",`${locale}/tools`,`${locale}/guides`,`${locale}/bag-of-words-model`]){
    assert.ok(main(await page(source)).includes(`href="${locale}/bag-of-words-vs-word2vec"`),source);
  }
});

test("home page guide cards keep their titles and addresses in step",{skip:!BASE},async()=>{
  for(const locale of LOCALES){
    const grid=(await page(locale||"/")).match(/<div class="rh-guide-grid">[\s\S]*?<\/section>/)[0];
    const cards=[...grid.matchAll(/<a [^>]*href="([^"]+)"[^>]*>[\s\S]*?<h3>([\s\S]*?)<\/h3>/g)].map(match=>[match[1],match[2].replace(/<[^>]+>/g,"")]);
    assert.equal(cards.length,GUIDES.length,locale);
    assert.match(cards.find(card=>card[1].includes("Word2Vec"))[0],/bag-of-words-vs-word2vec$/);
    assert.match(cards.find(card=>card[1].includes("TF-IDF"))[0],/tf-idf-formula$/);
  }
});

test("tool menu names every tool and offers Rewrite Review",{skip:!BASE},async()=>{
  for(const [locale,generator,review] of [["","Bag of words generator","Rewrite review"],["/ru","Генератор Bag of Words","Проверка рерайта"],["/uk","Генератор Bag of Words","Перевірка рерайту"],["/es","Generador Bag of Words","Revisar una reescritura"]]){
    const menu=(await page(`${locale}/tools/word-frequency-counter`)).match(/<aside class="workspace-sidebar">[\s\S]*?<\/aside>/)[0];
    assert.match(menu,new RegExp(`href="${locale}/tools/bag-of-words-generator"[^>]*>[\\s\\S]*?${generator}`));
    assert.match(menu,new RegExp(`href="/tools/rewrite-review"[^>]*>[\\s\\S]*?${review}`));
  }
});

test("footer links Agents once and marks English-only pages in translations",{skip:!BASE},async()=>{
  for(const locale of LOCALES){
    const footer=(await page(locale||"/")).match(/<footer class="site-footer">[\s\S]*?<\/footer>/)[0];
    assert.equal(footer.split(`href="${locale}/agents"`).length-1,1,locale);
    for(const [path,label] of [["/about","About"],["/contact","Contact"],["/privacy","Privacy"]]){
      const text=footer.match(new RegExp(`<a href="${path}"[^>]*>([\\s\\S]*?)</a>`))[1].replace(/<!--.*?-->/g,"");
      assert.equal(text,locale?`${label} (EN)`:label,`${locale} ${path}`);
    }
  }
});

test("English tool directory and API documentation carry structured data",{skip:!BASE},async()=>{
  const tools=structuredData(await page("/tools")).find(item=>item["@type"]==="CollectionPage");
  assert.equal(tools.mainEntity.itemListElement.length,8);
  for(const item of tools.mainEntity.itemListElement)assert.ok(main(await page("/tools")).includes(new URL(item.url).pathname),item.url);
  const api=structuredData(await page("/api-docs")).find(item=>item["@type"]==="TechArticle");
  assert.ok((await page("/api-docs")).includes(`<h1>${api.headline}</h1>`));
  assert.equal(api.dateModified,undefined);
});

test("the comparison guide reports one modification date",{skip:!BASE},async()=>{
  const article=structuredData(await page("/compare-texts-by-word-frequency")).find(item=>item.dateModified);
  const sitemap=await (await fetch(new URL("/sitemap.xml",BASE))).text();
  const listed=sitemap.split("<url>").find(entry=>entry.includes("<loc>https://textanalysis.tools/compare-texts-by-word-frequency</loc>")).match(/<lastmod>([^<]+)/)[1];
  assert.equal(listed.slice(0,10),article.dateModified);
});
