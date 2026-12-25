import type {UiLang} from "./i18n";
import {localizedPath} from "./localization";
import {SiteFooter,SiteHeader} from "./SiteChrome";

const COPY:Record<UiLang,{title:string;text:string;tools:string;guides:string;home:string}>={
  en:{title:"This page does not exist",text:"Check the address or choose a tool.",tools:"All tools",guides:"Guides",home:"Home"},
  uk:{title:"Такої сторінки немає",text:"Перевірте адресу або виберіть інструмент.",tools:"Усі інструменти",guides:"Гайди",home:"Головна"},
  ru:{title:"Такой страницы нет",text:"Проверьте адрес или выберите инструмент.",tools:"Все инструменты",guides:"Гайды",home:"Главная"},
  es:{title:"Esta página no existe",text:"Revisa la dirección o elige una herramienta.",tools:"Todas las herramientas",guides:"Guías",home:"Inicio"},
};

export default function NotFoundPage({locale}:{locale:UiLang}){
  const copy=COPY[locale];
  return <main className="article-page">
    <SiteHeader locale={locale}/>
    <article>
      <div className="article-hero">
        <p className="eyebrow">404</p>
        <h1>{copy.title}</h1>
        <p className="article-deck">{copy.text}</p>
        <div className="article-actions"><a className="primary-article-cta" href={localizedPath(locale,"/tools")}>{copy.tools}</a><a href={localizedPath(locale,"/guides")}>{copy.guides}</a><a href={localizedPath(locale,"/")}>{copy.home}</a></div>
      </div>
    </article>
    <SiteFooter locale={locale}/>
  </main>;
}
