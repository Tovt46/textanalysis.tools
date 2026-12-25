import { expect,test } from "@playwright/test";

const LOCALES=["en","ru","uk","es"];
const route=(locale,path)=>locale==="en"?path:`/${locale}${path}`;
const pageWidth=page=>page.evaluate(()=>document.documentElement.scrollWidth);

test("links inside running text look different from the text",async({page})=>{
  for(const path of ["/contact","/about","/cosine-similarity-for-text","/tools/word-frequency-counter"]){
    await page.goto(path);
    const links=await page.locator(".article-body :is(p,li) a:not([class]),.tool-explainer :is(p,li) a:not([class])").evaluateAll(nodes=>nodes.map(node=>({
      text:node.textContent,underlined:getComputedStyle(node).textDecorationLine.includes("underline"),
      sameColor:getComputedStyle(node).color===getComputedStyle(node.closest("p,li")).color,
    })));
    expect(links.length,path).toBeGreaterThan(0);
    for(const link of links)expect(link,`${path}: ${link.text}`).toMatchObject({underlined:true,sameColor:false});
  }
});

test("neighbouring paragraphs are separated and comparison cells keep their rows",async({page})=>{
  for(const path of ["/tools/word-frequency-counter","/how-to-calculate-word-frequency","/privacy","/about"]){
    await page.goto(path);
    const gaps=await page.locator(".article-body section>p+p,.tool-explainer section>p+p").evaluateAll(nodes=>nodes.map(node=>Math.round(node.getBoundingClientRect().top-node.previousElementSibling.getBoundingClientRect().bottom)));
    expect(gaps.length,path).toBeGreaterThan(0);
    for(const gap of gaps)expect(gap,path).toBeGreaterThanOrEqual(12);
  }
  await page.goto("/bag-of-words-vs-word2vec");
  const rows=await page.locator(".comparison-grid>div").evaluateAll(nodes=>nodes.map(row=>new Set([...row.children].map(cell=>Math.round(cell.getBoundingClientRect().top))).size));
  expect(rows.length).toBeGreaterThan(1);
  for(const tops of rows)expect(tops).toBe(1);
});

test("About and Contact use the article layout without a highlighted menu item",async({page})=>{
  await page.setViewportSize({width:375,height:812});
  for(const [path,heading] of [["/about","About Text Analysis Tools"],["/contact","Contact Text Analysis Tools"]]){
    await page.goto(path);
    const title=page.getByRole("heading",{level:1,name:heading,exact:true});
    expect(parseFloat(await title.evaluate(node=>getComputedStyle(node).fontSize)),path).toBeGreaterThan(30);
    expect((await title.boundingBox()).x,path).toBeGreaterThanOrEqual(16);
    await expect(page.locator('.site-nav [aria-current="page"]')).toHaveCount(0);
    expect(await pageWidth(page),path).toBe(375);
  }
});

test("a missing page keeps the site design, the saved theme and links onward",async({page})=>{
  await page.goto("/");
  await page.evaluate(()=>localStorage.setItem("textanalysis-theme-v1","light"));
  for(const [locale,path,heading] of [["en","/no-such-page","This page does not exist"],["ru","/ru/no-such-page","Такой страницы нет"],["uk","/uk/tools/no-such-tool","Такої сторінки немає"],["es","/es/no-such-page","Esta página no existe"]]){
    const response=await page.goto(path);
    expect(response.status(),path).toBe(404);
    await expect(page.getByRole("heading",{level:1,name:heading,exact:true})).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme","light");
    await expect(page.locator(".article-actions a").first()).toHaveAttribute("href",route(locale,"/tools"));
  }
});

test("text comparison fits a phone screen in every language",async({page})=>{
  test.setTimeout(90_000);
  for(const width of [375,360])for(const locale of LOCALES){
    await page.setViewportSize({width,height:812});
    await page.goto(route(locale,"/tools/text-analysis-comparison"));
    expect(await pageWidth(page),`${locale} ${width} before`).toBe(width);
    await page.getByTestId("load-example-text-comparison").click();
    await page.locator("form .analyze-button").click();
    await expect(page.locator("#comparison-results table").first()).toBeVisible();
    expect(await pageWidth(page),`${locale} ${width} after`).toBe(width);
  }
});
