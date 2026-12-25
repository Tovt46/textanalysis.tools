import assert from "node:assert/strict";
import test from "node:test";

const BASE=process.env.TEST_BASE_URL?.trim();
const load=async path=>{const response=await fetch(new URL(path,BASE),{headers:{accept:"text/html"}});return {status:response.status,html:await response.text()};};

test("an unknown address answers 404 with a styled page and links onward",{skip:!BASE},async()=>{
  for(const path of ["/no-such-page","/tools/no-such-tool","/ru/no/such/page"]){
    const {status,html}=await load(path);
    assert.equal(status,404,path);
    assert.match(html,/<html lang="en"/,path);
    assert.match(html,/<meta name="robots" content="noindex"/,path);
    assert.match(html,/<h1>This page does not exist<\/h1>/,path);
    for(const href of ["/tools","/guides","/","/ru","/uk","/es"])assert.ok(html.includes(`href="${href}"`),`${path} must link to ${href}`);
  }
});

test("an unknown translated address answers 404 in its own language",{skip:!BASE},async()=>{
  for(const [locale,title,heading] of [["ru","Страница не найдена","Такой страницы нет"],["uk","Сторінку не знайдено","Такої сторінки немає"],["es","Página no encontrada","Esta página no existe"]]){
    for(const path of [`/${locale}/no-such-page`,`/${locale}/tools/no-such-tool`]){
      const {status,html}=await load(path);
      assert.equal(status,404,path);
      assert.match(html,/<meta name="robots" content="noindex"/,path);
      assert.ok(html.includes(`<title>${title} | Text Analysis Tools</title>`),path);
      assert.ok(html.includes(heading),path);
    }
  }
});
