import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";

async function load(entry){
  const output=await build({entryPoints:[new URL(entry,import.meta.url).pathname],bundle:true,format:"esm",platform:"node",target:"node22",write:false});
  return import(`data:text/javascript;base64,${Buffer.from(output.outputFiles[0].text).toString("base64")}`);
}

const {analyzeText,analyzeWordFrequency,countAnalysisTokens,tokenizeAnalysisTerms}=await load("../app/lib/analyze.ts");
const {buildContextIndex,findTermContexts}=await load("../app/lib/term-contexts.ts");

test("words with diacritics, typographic apostrophes, and soft hyphens stay whole",()=>{
  for(const [text,words] of [
    ["naïve façade crème brûlée Björk São Paulo François Zoë",["naïve","façade","crème","brûlée","björk","são","paulo","françois","zoë"]],
    ["Łódź Straße smørrebrød Đà Nẵng",["łódź","straße","smørrebrød","đà","nẵng"]],
    ["Crème bru\u0302le\u0301e",["crème","brûlée"]],
    ["м\u02bcята м\u2019ята м'ята",["м'ята","м'ята","м'ята"]],
    ["infor\u00admation",["information"]],
    ["这是一个测试 文本分析",[]],
    ["مرحبا بالعالم",[]],
  ]){
    assert.deepEqual(tokenizeAnalysisTerms(text),words,text);
    assert.equal(countAnalysisTokens(text),words.length,text);
  }
});

test("occurrence search finds every spelling that the counter merges",()=>{
  const text="Свіжа м\u02bcята, суха м\u2019ята і просто м'ята. A naïve café: infor\u00admation, information.";
  const index=buildContextIndex(text,{language:"uk",keepStopwords:true});
  assert.equal(index.tokens.length,countAnalysisTokens(text));
  for(const [term,total] of [["м'ята",3],["naïve",1],["café",1],["information",2]]){
    const contexts=findTermContexts(index,term);
    assert.equal(contexts.total,total,term);
    for(const snippet of contexts.snippets)assert.equal(snippet.match,index.text.slice(snippet.start,snippet.end));
  }
});

test("automatic language follows the main script and its distinctive letters",()=>{
  for(const [text,language] of [
    ["Мы доставляем заказы и товары по всей стране, и мы работаем в выходные. Если заказ не подошёл, мы вернём деньги, и это не займёт много времени. Офис: Київ.","ru"],
    ["Ми доставляємо замовлення по всій країні. Офіс: Москва, вулиця Рыбная.","uk"],
    ["SEO аудит сайта: title, description, canonical, hreflang и sitemap проверены на всех страницах.","ru"],
    ["The word «Москва» is the Russian name of the city.","en"],
    ["El último café de la calle","es"],
    ["The latest résumé for the café is here","en"],
  ]){
    assert.equal(analyzeWordFrequency({text,language:"auto"}).language,language,text);
    assert.equal(analyzeText({text,language:"auto"}).language,language,text);
  }
});

test("Russian stop words cover ё without merging it with е",()=>{
  const {rows}=analyzeWordFrequency({text:"Ещё раз её письмо, без неё и всё",language:"ru"});
  assert.deepEqual(rows.map(row=>row.term).sort(),["всё","письмо","раз"]);
});
