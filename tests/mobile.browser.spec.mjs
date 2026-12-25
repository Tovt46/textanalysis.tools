import { expect,test } from "@playwright/test";

const LOCALES=["en","ru","uk","es"];
const PHONE={width:375,height:812};
const route=(locale,path)=>`${locale==="en"?"":`/${locale}`}/tools/${path}`;
const pageWidth=page=>page.evaluate(()=>document.documentElement.scrollWidth);

async function runExample(page,locale,{path,key,result}){
  await page.setViewportSize(PHONE);
  await page.goto(route(locale,path));
  await page.getByTestId(`load-example-${key}`).click();
  await page.locator("form .analyze-button").click();
  await expect(page.locator(result)).toBeVisible();
}

// Header names of the columns that fit inside the scroll container right now.
const visibleColumns=table=>table.evaluate(node=>{
  const frame=node.parentElement.getBoundingClientRect();
  return [...node.querySelectorAll("thead th")].map((cell,index)=>({index,box:cell.getBoundingClientRect()}))
    .filter(({box})=>box.width>0&&box.left>=frame.left-1&&box.right<=frame.right+1).map(({index})=>index);
});

for(const locale of LOCALES){
  for(const tool of [
    {key:"keyword-density",path:"keyword-density-checker",result:"#density-results",columns:[1,2,3,4]},
    {key:"ngram",path:"ngram-analyzer",result:"#ngram-results"},
    {key:"bag-of-words-generator",path:"bag-of-words-generator",result:"#bow-generator-results"},
  ]){
    test(`${tool.key}: ${locale} shows every column on a phone`,async({page})=>{
      await runExample(page,locale,tool);
      for(const table of await page.locator(`${tool.result} table.frequency-table`).all()){
        const total=await table.locator("thead th").count();
        expect(await visibleColumns(table)).toEqual(Array.from({length:total-1},(_,index)=>index+1));
      }
      expect(await pageWidth(page)).toBe(PHONE.width);
    });
  }

  for(const tool of [
    {key:"text-comparison",path:"text-analysis-comparison",result:"#comparison-results",first:[1,2,3]},
    {key:"tf-idf",path:"tf-idf-calculator",result:"#tfidf-results",first:[1,2]},
    {key:"text-similarity",path:"text-similarity-calculator",result:"#text-similarity-results",first:[1,2]},
  ]){
    test(`${tool.key}: ${locale} keeps the word on screen while the table scrolls`,async({page})=>{
      await runExample(page,locale,tool);
      const table=page.locator(`${tool.result} .frequency-table-card table.frequency-table`).first();
      expect(await visibleColumns(table)).toEqual(expect.arrayContaining(tool.first));
      const scrolled=await table.evaluate(node=>{
        const frame=node.parentElement;frame.scrollLeft=frame.scrollWidth;
        const outer=frame.getBoundingClientRect(),word=node.querySelector("tbody td:nth-child(2)").getBoundingClientRect(),last=node.querySelector("thead th:last-child").getBoundingClientRect();
        return {word:word.left>=outer.left-1&&word.right<=outer.right,last:last.right<=outer.right+1};
      });
      expect(scrolled).toEqual({word:true,last:true});
      expect(await pageWidth(page)).toBe(PHONE.width);
    });
  }

  test(`bag-of-words-analyzer: ${locale} shows the top words and a saved comparison on a phone`,async({page})=>{
    const tool={key:"bag-of-words-analyzer",path:"bag-of-words-analyzer",result:"#result"};
    await runExample(page,locale,tool);
    const top=page.locator("#result .top-words-card");
    await expect(top.locator("tbody tr")).toHaveCount(10);
    await expect(top.locator("tbody tr").first()).toBeVisible();
    await page.locator("#result .details-block > summary").click();
    expect(await visibleColumns(page.locator("#result .compact-table table"))).toEqual([1,2,3,4]);
    await page.locator("#result .save-button").click();
    await page.locator("form textarea").first().fill("Text analysis helps editors compare text versions. Careful analysis keeps every version clear.");
    await page.locator("form .analyze-button").click();
    const comparison=page.locator(".ab-frequency[open] .ab-table").first();
    await expect(comparison).toBeVisible();
    expect(await visibleColumns(comparison)).toHaveLength(await comparison.locator("thead th").count());
    expect(await pageWidth(page)).toBe(PHONE.width);
  });

  test(`home: ${locale} keeps descriptions and captions readable on a phone`,async({page})=>{
    await page.setViewportSize(PHONE);
    await page.goto(locale==="en"?"/":`/${locale}`);
    const sizes=await page.evaluate(()=>{
      const read=selector=>[...document.querySelectorAll(selector)].map(node=>parseFloat(getComputedStyle(node).fontSize));
      return {descriptions:read(".rh-tool-card p,.rh-method-grid p,.rh-guide-grid p"),captions:read(".rh-eyebrow,.rh-tool-meta,.rh-guide-grid>a>span,.rh-method-grid article>span,.rh-quiet-link")};
    });
    expect(sizes.descriptions.length).toBeGreaterThan(10);
    for(const size of sizes.descriptions)expect(size).toBeGreaterThanOrEqual(14);
    for(const size of sizes.captions)expect(size).toBeGreaterThanOrEqual(12);
    expect(await pageWidth(page)).toBe(PHONE.width);
  });
}

test("word frequency counter puts the form before the empty metrics on a phone only",async({page})=>{
  const order=()=>page.evaluate(()=>{
    const top=selector=>document.querySelector(selector).getBoundingClientRect().top;
    return {form:top(".frequency-workspace"),metrics:top(".frequency-metrics"),results:top("#frequency-results")};
  });
  await page.setViewportSize(PHONE);
  await page.goto("/tools/word-frequency-counter");
  const phone=await order();
  expect(phone.form).toBeLessThan(phone.metrics);
  expect(phone.metrics).toBeLessThan(phone.results);
  await page.setViewportSize({width:1366,height:768});
  const laptop=await order();
  expect(laptop.metrics).toBeLessThan(laptop.form);
});

test("tables lead with the number the tool is named after",async({page})=>{
  await page.goto("/tools/tf-idf-calculator");
  await page.getByTestId("load-example-tf-idf").click();
  await page.locator("form .analyze-button").click();
  await expect(page.locator("#tfidf-results .frequency-table").first().locator("thead th")).toHaveText(["#","Term","TF-IDF","Count","TF","Document frequency","IDF"],{ignoreCase:true});
  await page.goto("/tools/keyword-density-checker");
  await page.getByTestId("load-example-keyword-density").click();
  await page.locator("form .analyze-button").click();
  const phrase=page.locator(".tracked-density-card tbody tr").filter({hasText:"text analysis"});
  await expect(phrase.locator("td").nth(1)).toHaveText("3");
  await expect(phrase.locator("td").last()).toHaveText("2");
});
