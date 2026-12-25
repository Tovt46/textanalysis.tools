"use client";

import Link from "next/link";
import { FormEvent,useEffect,useMemo,useState } from "react";
import type { analyzeKeywordDensity } from "./lib/analyze";
import type { frequencyChanges } from "./lib/comparison";
import {useSourceInput} from "./lib/use-source-input";
import { trackEvent } from "./lib/analytics";
import { AnalysisProgress,hasPartialBrowserResult,isAnalysisAbort,PartialResultNotice,useBrowserAnalysis,validateBrowserInputs } from "./lib/browser-analysis";
import { DEFAULT_STOPWORD_TEXT,parseStopwordText,type TextLanguage } from "./lib/stopwords";
import type { UiLang } from "./i18n";
import { BREADCRUMB_LABELS,formatNumber,localizedPath } from "./localization";
import { DENSITY_UI } from "./tool-ui-copy";
import { CopyResultAction,ExampleAction,type ToolExample } from "./ToolWorkflowActions";
import {EditorialSourceControls,SOURCE_WORKFLOW_COPY} from "./EditorialSourceControls";
import {ContextTermButton,TermContextPanel} from "./TermContextPanel";
import {buildContextIndex,type ContextIndexOptions} from "./lib/term-contexts";
import {sourcePreviewAnalysisText,useSourcePreview} from "./lib/source-preview-client";

type SourceType="text"|"url";
type Analysis=ReturnType<typeof analyzeKeywordDensity>;
type NgramSize=1|2|3;
type DensityComparison=Record<NgramSize,ReturnType<typeof frequencyChanges>["rows"]>;
type SortKey="term"|"count"|"percentage"|"per1000";
type SortDirection="asc"|"desc";
type LockedSettings={language:"auto"|TextLanguage;keepStopwords:boolean;trackedKeywords:string;stopwordLists:Record<TextLanguage,string[]>};
type AnalyzedSource={text:string;options:ContextIndexOptions;settings:LockedSettings};
type Baseline={label:string;source:AnalyzedSource;languageDetected:boolean};

const STOPWORDS_KEY="bow-zipf-stopwords-v1";
const DISPLAY_LIMIT=500;

function rowsFor(result:Analysis,size:NgramSize){
  return size===1?result.unigrams:size===2?result.bigrams:result.trigrams;
}

function downloadFile(filename:string,content:string,type:string){
  const url=URL.createObjectURL(new Blob([content],{type}));
  const anchor=document.createElement("a");
  anchor.href=url;anchor.download=filename;document.body.appendChild(anchor);anchor.click();anchor.remove();URL.revokeObjectURL(url);
}

function csvCell(value:string|number){
  const text=String(value);
  return /[",\n]/.test(text)?`"${text.replaceAll('"','""')}"`:text;
}

export default function KeywordDensityTool({uiLang="en"}:{uiLang?:UiLang}){
  const copy=DENSITY_UI[uiLang];
  const {sourceType,setSourceType,source,setSource,loadText}=useSourceInput();
  const [language,setLanguage]=useState<"auto"|TextLanguage>("auto");
  const [keepStopwords,setKeepStopwords]=useState(false);
  const [trackedKeywords,setTrackedKeywords]=useState("");
  const [editorLanguage,setEditorLanguage]=useState<TextLanguage>("en");
  const [stopwordLists,setStopwordLists]=useState<Record<TextLanguage,string>>({...DEFAULT_STOPWORD_TEXT});
  const [result,setResult]=useState<Analysis|null>(null);
  const [baseline,setBaseline]=useState<Baseline|null>(null);
  const [comparison,setComparison]=useState<DensityComparison|null>(null);
  const [ngramSize,setNgramSize]=useState<NgramSize>(1);
  const [query,setQuery]=useState("");
  const [minimumCount,setMinimumCount]=useState(1);
  const [sortKey,setSortKey]=useState<SortKey>("count");
  const [sortDirection,setSortDirection]=useState<SortDirection>("desc");
  const [error,setError]=useState("");
  const [previewing,setPreviewing]=useState(false);
  const [selectedTerm,setSelectedTerm]=useState<string|null>(null);
  const [analyzedSource,setAnalyzedSource]=useState<AnalyzedSource|null>(null);
  const {busy:loading,progress,runWorker,runRemote,cancel}=useBrowserAnalysis();
  const pageSource=useSourcePreview(source,sourceType,uiLang);
  const sourceCopy=SOURCE_WORKFLOW_COPY[uiLang];
  const contextsOpen=selectedTerm!==null;
  const contextSources=useMemo(()=>analyzedSource&&contextsOpen?[
    ...(baseline?[{label:"A",index:buildContextIndex(baseline.source.text,baseline.source.options)}]:[]),
    {label:baseline?"B":copy.source,index:buildContextIndex(analyzedSource.text,analyzedSource.options)},
  ]:[],[analyzedSource,baseline,copy.source,contextsOpen]);

  function invalidateResult(){cancel();setResult(null);setComparison(null);setSelectedTerm(null);setAnalyzedSource(null);setError("");setPreviewing(false);}
  function openContexts(term:string){setSelectedTerm(term);trackEvent("context_opened",{tool:"keyword_density_checker",source_type:sourceType,ngram_size:term.split(" ").length});}

  useEffect(()=>{
    const timer=window.setTimeout(()=>{try{
      const raw=localStorage.getItem(STOPWORDS_KEY);
      if(!raw)return;
      const saved=JSON.parse(raw) as Partial<Record<TextLanguage,unknown>>;
      setStopwordLists(current=>({
        en:typeof saved.en==="string"?saved.en:current.en,
        uk:typeof saved.uk==="string"?saved.uk:current.uk,
        ru:typeof saved.ru==="string"?saved.ru:current.ru,
        es:typeof saved.es==="string"?saved.es:current.es,
      }));
    }catch{}},0);
    return()=>window.clearTimeout(timer);
  },[]);

  const parsedStopwords=useMemo(()=>({
    en:parseStopwordText(stopwordLists.en),
    uk:parseStopwordText(stopwordLists.uk),
    ru:parseStopwordText(stopwordLists.ru),
    es:parseStopwordText(stopwordLists.es),
  }),[stopwordLists]);

  const activeRows=useMemo(()=>result?rowsFor(result,ngramSize):[],[ngramSize,result]);
  const filteredRows=useMemo(()=>{
    const normalized=query.trim().toLocaleLowerCase();
    return activeRows.filter(row=>row.count>=minimumCount&&(!normalized||row.term.includes(normalized))).sort((a,b)=>{
      const comparison=sortKey==="term"?a.term.localeCompare(b.term):a[sortKey]-b[sortKey];
      return sortDirection==="asc"?comparison:-comparison;
    });
  },[activeRows,minimumCount,query,sortDirection,sortKey]);

  async function runAnalysis(event:FormEvent){
    event.preventDefault();
    if(!source.trim())return;
    setError("");setResult(null);setSelectedTerm(null);setAnalyzedSource(null);
    const settings=baseline?.source.settings||{language,keepStopwords,trackedKeywords,stopwordLists:parsedStopwords};
    try{
      if(sourceType==="url"&&!pageSource.preview){
        setPreviewing(true);
        const preview=await runRemote(pageSource.prepare);
        trackEvent("source_preview_completed",{tool:"keyword_density_checker",content_scope:preview.usedScope,fallback:preview.fallback});
        return;
      }
      const visibleText=sourceType==="url"?pageSource.preview!.text:source;
      validateBrowserInputs([visibleText],uiLang);
      const text=sourceType==="url"?sourcePreviewAnalysisText(visibleText):visibleText;
      trackEvent("analysis_started",{tool:"keyword_density_checker",source_type:sourceType,text_language:settings.language});
      if(sourceType==="url")trackEvent("url_analysis_started",{tool:"keyword_density_checker",text_language:settings.language});
      const output=await runWorker<{result:Analysis;comparison?:DensityComparison}>("keyword-density",{
        input:{text,language:settings.language,keepStopwords:settings.keepStopwords,stopwordLists:settings.stopwordLists,uiLanguage:uiLang},
        trackedKeywords:settings.trackedKeywords,baselineText:baseline?.source.text,
      });
      const next=output.result;
      setComparison(output.comparison??null);
      setAnalyzedSource({text,options:{language:next.language,keepStopwords:true},settings});
      setResult(next);setQuery("");
      if(settings.language==="auto")setEditorLanguage(next.language);
      trackEvent("analysis_completed",{tool:"keyword_density_checker",source_type:sourceType,text_language:next.language,word_count:next.wordCount,tracked_keywords:next.trackedKeywords.length});
      if(baseline)trackEvent("comparison_completed",{tool:"keyword_density_checker",source_type:sourceType});
      window.setTimeout(()=>document.getElementById("density-results")?.scrollIntoView({behavior:"smooth",block:"start"}),50);
    }catch(caught){
      if(isAnalysisAbort(caught))return;
      const message=caught instanceof Error?caught.message:copy.failed;
      setError(message);
      trackEvent("analysis_error",{tool:"keyword_density_checker",source_type:sourceType,error_message:message.slice(0,100)});
    }finally{setPreviewing(false);}
  }

  function selectSourceType(value:SourceType){if(value===sourceType)return;invalidateResult();setSourceType(value);}
  function loadExample(example:ToolExample){
    invalidateResult();loadText(example.sources[0]);
    if(!baseline){setTrackedKeywords(example.tracked);setLanguage(uiLang);setEditorLanguage(uiLang);}
  }
  function changeLanguage(value:"auto"|TextLanguage){invalidateResult();setLanguage(value);if(value!=="auto")setEditorLanguage(value);trackEvent("language_changed",{tool:"keyword_density_checker",text_language:value});}
  function changeEditorLanguage(value:TextLanguage){invalidateResult();setEditorLanguage(value);setLanguage(value);trackEvent("language_changed",{tool:"keyword_density_checker",text_language:value,control:"stopword_editor"});}
  function updateStopwords(value:string){
    invalidateResult();
    const next={...stopwordLists,[editorLanguage]:value};
    setStopwordLists(next);
    try{localStorage.setItem(STOPWORDS_KEY,JSON.stringify(next));}catch{}
  }
  function resetStopwords(){updateStopwords(DEFAULT_STOPWORD_TEXT[editorLanguage]);}
  function saveAsA(){
    if(!result||!analyzedSource)return;
    // Result B must use the stop-word list that A was counted with, even when the language was detected.
    const languageDetected=analyzedSource.settings.language==="auto";
    setBaseline({label:`${copy.labelA} · ${formatNumber(result.wordCount,uiLang)} ${copy.labelWords}`,languageDetected,source:{...analyzedSource,settings:{...analyzedSource.settings,language:result.language}}});
    setLanguage(result.language);
    invalidateResult();pageSource.clear();setSource("");
    trackEvent("comparison_result_saved",{tool:"keyword_density_checker",word_count:result.wordCount});
    window.scrollTo({top:0,behavior:"smooth"});
  }
  function clearBaseline(){invalidateResult();if(baseline?.languageDetected)setLanguage("auto");setBaseline(null);}
  function changeSort(value:SortKey){
    if(value===sortKey)setSortDirection(current=>current==="asc"?"desc":"asc");
    else{setSortKey(value);setSortDirection(value==="term"?"asc":"desc");}
  }
  function exportCsv(){
    if(!result)return;
    const rows=[[` ${ngramSize}-gram`.trim(),"count","percentage","per_1000"],...activeRows.map(row=>[row.term,row.count,row.percentage.toFixed(6),row.per1000.toFixed(6)])];
    downloadFile(`keyword-density-${ngramSize}-gram.csv`,`\uFEFF${rows.map(row=>row.map(csvCell).join(",")).join("\n")}`,"text/csv;charset=utf-8");
    trackEvent("result_exported",{tool:"keyword_density_checker",format:"csv",row_count:activeRows.length,ngram_size:ngramSize});
  }
  function exportJson(){
    if(!result)return;
    downloadFile("keyword-density.json",JSON.stringify({generatedAt:new Date().toISOString(),...result},null,2),"application/json;charset=utf-8");
    trackEvent("result_exported",{tool:"keyword_density_checker",format:"json",row_count:result.unigrams.length+result.bigrams.length+result.trigrams.length});
  }

  const shownRows=filteredRows.slice(0,DISPLAY_LIMIT);
  const sortArrow=(key:SortKey)=>sortKey===key?(sortDirection==="asc"?" ↑":" ↓"):"";
  const locked=Boolean(baseline);
  const activeTracked=result?.trackedKeywords||[];

  return <>
    <section className="tool-hero density-hero">
      <nav className="breadcrumbs" aria-label={BREADCRUMB_LABELS[uiLang]}><Link href={localizedPath(uiLang,"/")}>{copy.home}</Link><span>/</span><Link href={localizedPath(uiLang,"/tools")}>{copy.tools}</Link><span>/</span><span>{copy.breadcrumb}</span></nav>
      <p className="eyebrow">{copy.eyebrow}</p>
      <h1>{copy.title}</h1>
      <p>{copy.deck}</p>
      <div className="hero-note-row"><span className="privacy-note"><b/>{copy.privacy}</span><span className="ranking-note">{copy.ranking}</span></div>
    </section>

    <form className="frequency-workspace density-workspace" onSubmit={runAnalysis} aria-busy={loading}>
      <section className="frequency-input-card">
        <div className="section-head"><div><span>01</span><h2>{baseline?copy.sourceB:copy.source}</h2></div><div className="tabs"><button type="button" aria-pressed={sourceType==="text"} className={sourceType==="text"?"active":""} onClick={()=>selectSourceType("text")}>{copy.text}</button><button type="button" aria-pressed={sourceType==="url"} className={sourceType==="url"?"active":""} onClick={()=>selectSourceType("url")}>{copy.url}</button></div></div>
        {sourceType==="text"
          ?<div className="textarea-wrap"><textarea value={source} onChange={event=>{invalidateResult();pageSource.clear();setSource(event.target.value);}} placeholder={copy.paste} aria-label={copy.textAria}/><span>{formatNumber(source.length,uiLang)} {copy.characters}</span></div>
          :<><input className="url-input" type="url" value={source} onChange={event=>{invalidateResult();pageSource.clear();setSource(event.target.value);}} placeholder="https://example.com/page" aria-label={copy.urlAria} required/><p className="url-help">{copy.urlHelp}</p><EditorialSourceControls scope={pageSource.scope} preview={pageSource.preview} locale={uiLang} onScopeChange={value=>{invalidateResult();pageSource.clear();pageSource.setScope(value);}}/></>}
        <label className="field wide tracked-keywords"><span>{copy.tracked}</span><textarea value={trackedKeywords} disabled={locked} onChange={event=>{invalidateResult();setTrackedKeywords(event.target.value);}} placeholder={copy.trackedPlaceholder}/><small>{locked?copy.trackedLocked:copy.trackedHelp}</small></label>
        <ExampleAction tool="keyword-density" locale={uiLang} onLoad={loadExample}/>
      </section>

      <aside className="frequency-settings-card">
        <div className="section-head simple"><div><span>02</span><h2>{copy.settings}</h2></div></div>
        {baseline&&<div className="density-baseline-pill"><span>A</span><p><b>{baseline.label}</b><small>{copy.baselineHelp}</small></p><button type="button" onClick={clearBaseline} aria-label={copy.removeA}>×</button></div>}
        <label className="field"><span>{copy.language}</span><select value={language} disabled={locked} onChange={event=>changeLanguage(event.target.value as "auto"|TextLanguage)}><option value="auto">{copy.detect}</option><option value="en">English</option><option value="uk">Українська</option><option value="ru">Русский</option><option value="es">Español</option></select><small>{copy.languageHelp}</small></label>
        <label className="check"><input type="checkbox" checked={keepStopwords} disabled={locked} onChange={event=>{invalidateResult();setKeepStopwords(event.target.checked);}}/><span><b>{copy.includeStops}</b><small>{keepStopwords?copy.stopsOn:copy.stopsOff}</small></span></label>
        <details className="stopword-editor"><summary>{copy.editStops} <span>{parsedStopwords[editorLanguage].length}</span></summary><div className="stopword-body"><div className="stopword-tabs">{(["en","uk","ru","es"] as TextLanguage[]).map(item=><button type="button" key={item} disabled={locked} className={editorLanguage===item?"active":""} onClick={()=>changeEditorLanguage(item)}>{item.toUpperCase()}</button>)}</div><p>{copy.editorHelp}</p><textarea value={stopwordLists[editorLanguage]} disabled={locked} onChange={event=>updateStopwords(event.target.value)} aria-label={`${copy.editAria}: ${editorLanguage.toUpperCase()}`}/><div className="stopword-actions"><small>{parsedStopwords[editorLanguage].length} {copy.saved}</small><button type="button" disabled={locked} onClick={resetStopwords}>{copy.restore}</button></div></div></details>
        <button className="analyze-button" disabled={loading||!source.trim()}><span>{loading?(previewing?sourceCopy.loading:copy.loading):sourceType==="url"&&!pageSource.preview?sourceCopy.preview:baseline?copy.submitB:copy.submit}</span><b aria-hidden="true">→</b></button>
        <AnalysisProgress active={loading} progress={progress} label={previewing?sourceCopy.loading:copy.loading}/>
        {error&&<p className="error" role="alert">{error}</p>}
      </aside>
    </form>

    {result&&<section className="frequency-results density-results" id="density-results">
      <div className="results-title"><div><span>03</span><h2>{baseline?copy.resultsCompare:copy.results}</h2></div><div className="results-actions"><p>{copy.detected}: <b>{result.language.toUpperCase()}</b></p><CopyResultAction tool="keyword-density" locale={uiLang} value={result}/>{!baseline&&<button type="button" className="save-button" onClick={saveAsA}>{copy.saveA}</button>}</div></div>
      <PartialResultNotice partial={hasPartialBrowserResult(result)} locale={uiLang}/>
      <div className="density-warning"><b>{copy.warning}</b><p>{copy.warningText}</p></div>
      <div className="frequency-metrics"><div><span>{copy.totalWords}</span><strong>{formatNumber(result.wordCount,uiLang)}</strong><small>{copy.totalWordsNote}</small></div><div><span>{copy.visible}</span><strong>{formatNumber(result.vocabularySize,uiLang)}</strong><small>{copy.visibleNote}</small></div><div><span>{copy.trackedCount}</span><strong>{formatNumber(result.trackedKeywords.length,uiLang)}</strong><small>{copy.trackedNote}</small></div></div>

      {activeTracked.length>0&&<div className="tracked-density-card"><div><p className="section-number">{copy.trackedEye}</p><h3>{copy.trackedTitle}</h3></div><div className="table-scroll"><table><thead><tr><th>{copy.keyword}</th><th>{copy.count}</th><th>{copy.percentage}</th><th>{copy.per1000}</th><th>{copy.wordCount}</th></tr></thead><tbody>{activeTracked.map(row=><tr key={row.term}><td><ContextTermButton term={row.term} selected={selectedTerm===row.term} panelId="density-contexts" locale={uiLang} onSelect={()=>openContexts(row.term)}/></td><td>{row.count}</td><td>{row.percentage.toFixed(row.percentage<.1?3:2)}%</td><td>{row.per1000.toFixed(row.per1000<1?2:1)}</td><td>{row.n}</td></tr>)}</tbody></table></div></div>}

      {baseline&&<div className="density-comparison"><div className="density-comparison-head"><div><p className="section-number">{copy.compareEye}</p><h3>{copy.compareTitle}</h3></div><p>{copy.compareHelp}</p></div><div className="table-scroll"><table><thead><tr><th>{copy.term}</th><th>A</th><th>B</th><th>{copy.difference}</th></tr></thead><tbody>{(comparison?.[ngramSize]??[]).slice(0,30).map(row=><tr key={row.term}><td><ContextTermButton term={row.term} selected={selectedTerm===row.term} panelId="density-contexts" locale={uiLang} onSelect={()=>openContexts(row.term)}/></td><td>{row.countA} · {(100*row.shareA).toFixed(2)}%</td><td>{row.countB} · {(100*row.shareB).toFixed(2)}%</td><td><span className={row.shareDelta>0?"delta-up":row.shareDelta<0?"delta-down":"delta-flat"}>{row.shareDelta>0?"+":""}{(100*row.shareDelta).toFixed(2)} p.p.</span></td></tr>)}</tbody></table></div></div>}

      <div className="frequency-table-card density-table-card">
        <div className="ngram-tabs" role="group" aria-label={copy.phraseLength}>{([1,2,3] as NgramSize[]).map(size=><button type="button" key={size} className={ngramSize===size?"active":""} onClick={()=>{setNgramSize(size);setSelectedTerm(null);}}>{size===1?copy.one:size===2?copy.two:copy.three}<span>{formatNumber(rowsFor(result,size).length,uiLang)}</span></button>)}</div>
        <div className="frequency-toolbar density-toolbar"><label><span>{copy.search}</span><input type="search" value={query} onChange={event=>setQuery(event.target.value.toLocaleLowerCase())} placeholder={copy.filter}/></label><label className="minimum-count"><span>{copy.minimum}</span><input type="number" min="1" max="9999" value={minimumCount} onChange={event=>setMinimumCount(Math.max(1,Number(event.target.value)||1))}/></label><div className="export-actions"><button type="button" onClick={exportCsv} disabled={!activeRows.length}>{copy.exportCsv}</button><button type="button" onClick={exportJson}>{copy.exportJson}</button></div></div>
        <div className="frequency-table-meta"><span>{formatNumber(filteredRows.length,uiLang)} {copy.matching}</span>{filteredRows.length>DISPLAY_LIMIT&&<span>{copy.showing}</span>}</div>
        <div className="table-scroll"><table className="frequency-table"><thead><tr><th>#</th><th><button type="button" onClick={()=>changeSort("term")}>{copy.term}{sortArrow("term")}</button></th><th><button type="button" onClick={()=>changeSort("count")}>{copy.count}{sortArrow("count")}</button></th><th><button type="button" onClick={()=>changeSort("percentage")}>{copy.percentage}{sortArrow("percentage")}</button></th><th><button type="button" onClick={()=>changeSort("per1000")}>{copy.per1000}{sortArrow("per1000")}</button></th></tr></thead><tbody>{shownRows.map((row,index)=><tr key={row.term}><td>{index+1}</td><td><ContextTermButton term={row.term} selected={selectedTerm===row.term} panelId="density-contexts" locale={uiLang} onSelect={()=>openContexts(row.term)}/></td><td>{formatNumber(row.count,uiLang)}</td><td>{row.percentage.toFixed(row.percentage<.1?3:2)}%</td><td>{row.per1000.toFixed(row.per1000<1?2:1)}</td></tr>)}</tbody></table></div>
        {!filteredRows.length&&<p className="empty-filter">{copy.noMatch}</p>}
      </div>
      {selectedTerm&&contextSources.length?<TermContextPanel key={selectedTerm} id="density-contexts" term={selectedTerm} sources={contextSources} locale={uiLang} onClose={()=>setSelectedTerm(null)}/>:null}
    </section>}
  </>;
}
