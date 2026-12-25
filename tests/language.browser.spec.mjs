import { expect,test } from "@playwright/test";

const RUSSIAN="Мы доставляем заказы и товары по всей стране, и мы работаем в выходные. Если заказ не подошёл, мы вернём деньги, и это не займёт много времени. Доставка заказов бесплатная.";
const SHORT_LATIN="SEO audit report: title, canonical, sitemap. Доставка заказов и возврат.";
const terms=table=>table.locator("tbody tr td:nth-child(2)").allInnerTexts();

test("Bag of Words Analyzer counts each language with its own stop words without a manual choice",async({page})=>{
  for(const [text,stopword] of [
    [RUSSIAN,"и"],
    ["Ми доставляємо замовлення по всій країні, і ми працюємо у вихідні. Якщо замовлення не підійшло, ми повернемо гроші. Доставка замовлень безкоштовна.","ми"],
    ["Enviamos los pedidos a todo el país y trabajamos los fines de semana. Si el pedido no sirve, devolvemos el dinero de la compra. El envío de los pedidos es gratuito.","los"],
  ]){
    await page.goto("/tools/bag-of-words-analyzer");
    await expect(page.locator(".settings-card select")).toHaveValue("auto");
    await page.locator("form textarea").first().fill(text);
    await page.locator("form .analyze-button").click();
    await expect(page.locator("#result")).toBeVisible();
    await page.locator("#result .details-block > summary").click();
    const words=await terms(page.locator("#result .compact-table table"));
    expect(words.length).toBeGreaterThan(5);
    expect(words).not.toContain(stopword);
  }
});

test("Bag of Words Analyzer keeps the detected language for result B and across a reload",async({page})=>{
  await page.goto("/tools/bag-of-words-analyzer");
  const language=page.locator(".settings-card select");
  const text=page.locator("form textarea").first();
  await text.fill(RUSSIAN);
  await page.locator("form .analyze-button").click();
  await page.locator("#result .save-button").click();
  await expect(language).toHaveValue("ru");
  await page.reload();
  await expect(page.locator(".cached-pill")).toBeVisible();
  await expect(language).toHaveValue("ru");
  await text.fill(SHORT_LATIN);
  await page.locator("form .analyze-button").click();
  await page.locator("#result .details-block > summary").click();
  const words=await terms(page.locator("#result .compact-table table"));
  expect(words).toContain("возврат");
  expect(words).not.toContain("и");
  await page.locator(".cached-pill button").click();
  await expect(language).toHaveValue("auto");
});

test("Keyword Density Checker keeps the detected language for result B",async({page})=>{
  await page.goto("/tools/keyword-density-checker");
  const language=page.locator(".frequency-settings-card select");
  const text=page.getByRole("textbox",{name:"Text to check keyword density",exact:true});
  await text.fill(RUSSIAN);
  await page.locator("form .analyze-button").click();
  await page.locator("#density-results .save-button").click();
  await expect(language).toHaveValue("ru");
  await text.fill(SHORT_LATIN);
  await page.locator("form .analyze-button").click();
  await expect(page.locator("#density-results .results-actions p b")).toHaveText("RU");
  expect(await terms(page.locator("#density-results .density-table-card table"))).not.toContain("и");
  await page.locator(".density-baseline-pill button").click();
  await expect(language).toHaveValue("auto");
});

test("a language chosen by hand survives saving and removing result A",async({page})=>{
  await page.goto("/tools/bag-of-words-analyzer");
  const language=page.locator(".settings-card select");
  await language.selectOption("ru");
  await page.locator("form textarea").first().fill(RUSSIAN);
  await page.locator("form .analyze-button").click();
  await page.locator("#result .save-button").click();
  await page.locator(".cached-pill button").click();
  await expect(language).toHaveValue("ru");
});

for(const [locale,script,stopwords] of [
  ["","This tool counts words written in Latin or Cyrillic letters.","Try keeping stop words or editing the active stop-word list."],
  ["/ru","Инструмент считает слова на латинице и кириллице.","Включите стоп-слова или измените активный список."],
  ["/uk","Інструмент рахує слова латиницею та кирилицею.","Увімкніть стоп-слова або змініть активний список."],
  ["/es","Esta herramienta cuenta palabras escritas en alfabeto latino o cirílico.","Incluye las palabras vacías o edita la lista activa."],
]){
  test(`Word Frequency Counter explains an empty table in ${locale.slice(1)||"en"}`,async({page})=>{
    await page.goto(`${locale}/tools/word-frequency-counter`);
    const text=page.locator("form textarea").first();
    const message=page.locator(".no-frequency-results p");
    for(const [value,expected] of [["这是一个测试 文本分析",script],["<p>مرحبا بالعالم</p>",script],["the and of the",stopwords],["12 345",stopwords]]){
      await text.fill(value);
      await page.locator("form .analyze-button").click();
      await expect(message).toHaveText(expected);
    }
  });
}
