import {analyzeNgram,analyzeText,countAnalysisTokens,toPublicAnalysisResult} from "./analyze";
import {compareAnalysisResults} from "./comparison";
import {isPrivacyClaim} from "./privacy-claims";

export const EVIDENCE_WORKSPACE_VERSION=2 as const;
export const WORKSPACE_ANALYSIS_VERSION=4 as const;
export const MAX_WORKSPACE_TEXT_CHARS=100_000;
export const MAX_FOCUS_TERMS=20;
export const MAX_FINDINGS=50;
export const MAX_PATCHES=50;
export const MAX_HISTORY_ENTRIES=12;

type PublicAnalysis=ReturnType<typeof toPublicAnalysisResult>;
type AnalysisComparison=ReturnType<typeof compareAnalysisResults>;

export type WorkspaceEvidence={
  id:string;
  kind:"metric"|"focus"|"phrase"|"comparison"|"change"|"claim"|"risk";
  label:string;
  value:string|number;
  detail:string;
};

export type WorkspaceClaimCategory="offer"|"price"|"rating"|"advisor_count"|"availability"|"channel"|"guarantee"|"accuracy"|"privacy"|"refund"|"social_proof";
export type WorkspaceClaimStatus="retained"|"current_only"|"baseline_only";
export type WorkspaceClaim={
  id:string;
  source:"baseline"|"current";
  category:WorkspaceClaimCategory;
  value:string;
  excerpt:string;
  status:WorkspaceClaimStatus;
};
export type WorkspaceClaimSummary={
  category:WorkspaceClaimCategory;
  label:string;
  baseline:number;
  current:number;
  retained:number;
  currentOnly:number;
  baselineOnly:number;
};
export type WorkspaceChangeMap={
  baselineBlocks:number;
  currentBlocks:number;
  retainedBlocks:number;
  addedBlocks:number;
  removedBlocks:number;
  wordDelta:number;
  wordDeltaPercent:number;
  addedSamples:string[];
  removedSamples:string[];
};
export type WorkspaceReviewItem={
  id:string;
  priority:"high"|"medium"|"low";
  category:"duplicate"|"claim_drift"|"verification"|"coverage"|"balance";
  title:string;
  detail:string;
  evidenceRefs:string[];
  baselineExcerpts?:string[];
  currentExcerpts?:string[];
  patchCandidate?:{expectedText:string;replacementText:string;rationale:string};
};

export type WorkspaceAnalysis={
  engineVersion:typeof WORKSPACE_ANALYSIS_VERSION;
  id:string;
  revision:number;
  createdAt:string;
  baseline:PublicAnalysis;
  current:PublicAnalysis;
  comparison:AnalysisComparison;
  wordCounts:{baseline:number;current:number;delta:number};
  repeatedPhrases:Array<{term:string;count:number;n:number}>;
  changeMap:WorkspaceChangeMap;
  claims:WorkspaceClaim[];
  totalClaims:number;
  claimSummary:WorkspaceClaimSummary[];
  reviewQueue:WorkspaceReviewItem[];
  totalReviewItems:number;
  evidence:WorkspaceEvidence[];
};

export type WorkspaceFinding={
  id:string;
  revision:number;
  analysisId:string;
  title:string;
  explanation:string;
  evidenceRefs:string[];
  createdAt:string;
};

export type WorkspacePatchStatus="proposed"|"approved"|"rejected"|"applied"|"stale";
export type WorkspaceRecommendationKind="structure"|"clarity"|"trust"|"verification"|"cleanup";

export type WorkspaceReviewPlanRecommendation={
  kind:WorkspaceRecommendationKind;
  title:string;
  explanation:string;
  evidenceRefs:string[];
  expectedText:string;
  replacementText:string;
  rationale:string;
};

export type WorkspacePatch={
  id:string;
  baseRevision:number;
  findingIds:string[];
  expectedText:string;
  replacementText:string;
  rationale:string;
  start:number;
  end:number;
  status:WorkspacePatchStatus;
  recommendationKind?:WorkspaceRecommendationKind;
  createdAt:string;
  decidedAt?:string;
  appliedAt?:string;
};

export type WorkspaceHistoryEntry={
  revision:number;
  text:string;
  event:"created"|"patch_applied"|"undo";
  patchId?:string;
  createdAt:string;
};

export type EvidenceWorkspaceState={
  version:typeof EVIDENCE_WORKSPACE_VERSION;
  id:string;
  goal:string;
  focusTerms:string[];
  originalText:string;
  currentText:string;
  revision:number;
  createdAt:string;
  updatedAt:string;
  analysis:null|WorkspaceAnalysis;
  findings:WorkspaceFinding[];
  patches:WorkspacePatch[];
  history:WorkspaceHistoryEntry[];
};

export class WorkspaceError extends Error{
  code:string;
  constructor(code:string,message:string){super(message);this.name="WorkspaceError";this.code=code;}
}

type OperationContext={id?:string;now?:string};

function now(context:OperationContext={}){return context.now||new Date().toISOString();}
function id(prefix:string,context:OperationContext={}){
  if(context.id)return context.id;
  const random=globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}_${random}`;
}
function required(value:unknown,label:string,max:number){
  if(typeof value!=="string"||!value.trim())throw new WorkspaceError("INVALID_INPUT",`${label} is required.`);
  if(value.length>max)throw new WorkspaceError("INPUT_TOO_LARGE",`${label} must be ${max.toLocaleString()} characters or fewer.`);
  return value.trim();
}
function normalizeFocusTerms(value:unknown){
  const raw=Array.isArray(value)?value:typeof value==="string"?value.split(","):[];
  const terms=[...new Set(raw.map(term=>typeof term==="string"?term.trim().toLowerCase():"").filter(Boolean))];
  if(terms.length>MAX_FOCUS_TERMS)throw new WorkspaceError("TOO_MANY_FOCUS_TERMS",`Use no more than ${MAX_FOCUS_TERMS} focus terms.`);
  if(terms.some(term=>term.length>120))throw new WorkspaceError("INVALID_INPUT","Each focus term must be 120 characters or fewer.");
  return terms;
}
function currentAnalysis(state:EvidenceWorkspaceState){
  if(!state.analysis||state.analysis.revision!==state.revision||state.analysis.engineVersion!==WORKSPACE_ANALYSIS_VERSION)throw new WorkspaceError("ANALYSIS_REQUIRED","Analyze the current revision before continuing.");
  return state.analysis;
}
function uniqueExactIndex(text:string,expected:string){
  const start=text.indexOf(expected);
  if(start<0)throw new WorkspaceError("TEXT_NOT_FOUND","The exact expected text is not present in the current revision.");
  if(text.indexOf(expected,start+expected.length)>=0)throw new WorkspaceError("TEXT_NOT_UNIQUE","The expected text occurs more than once. Include more surrounding text so the patch is unambiguous.");
  return start;
}

export function createAnalysisWorkspace(input:{originalText:string;currentText?:string;goal:string;focusTerms?:string[]|string},context:OperationContext={}):EvidenceWorkspaceState{
  const originalText=required(input.originalText,"Original text",MAX_WORKSPACE_TEXT_CHARS);
  const currentText=input.currentText===undefined||input.currentText===""?originalText:required(input.currentText,"Current text",MAX_WORKSPACE_TEXT_CHARS);
  const goal=required(input.goal,"Goal",500);
  const createdAt=now(context);
  return{
    version:EVIDENCE_WORKSPACE_VERSION,id:id("workspace",context),goal,focusTerms:normalizeFocusTerms(input.focusTerms),
    originalText,currentText,revision:1,createdAt,updatedAt:createdAt,analysis:null,findings:[],patches:[],
    history:[{revision:1,text:currentText,event:"created",createdAt}],
  };
}

function analysisInput(text:string,focusTerms:string[]){
  return{text,language:"auto" as const,focus:focusTerms,top:50,tolerance:2,keepStopwords:false,uiLanguage:"en" as const};
}

const CLAIM_LABELS:Record<WorkspaceClaimCategory,string>={
  offer:"Offers",price:"Prices",rating:"Ratings",advisor_count:"Advisor counts",availability:"Availability",
  channel:"Reading channels",guarantee:"Guarantees",accuracy:"Accuracy claims",privacy:"Privacy",refund:"Refunds",social_proof:"Social proof",
};
const CLAIM_CATEGORY_ORDER=Object.keys(CLAIM_LABELS) as WorkspaceClaimCategory[];
const CLAIM_SAMPLE_SIZE_PER_SOURCE=60;
const MAX_REVIEW_ITEMS=12;

function normalizeComparable(value:string){return value.toLowerCase().replace(/[’']/g,"'").replace(/\s+/g," ").trim().replace(/[.!?,;:]+$/g,"");}
function excerpt(value:string,max=190){const clean=value.replace(/\s+/g," ").trim();return clean.length<=max?clean:`${clean.slice(0,max-1).trimEnd()}…`;}
function splitBlocks(text:string){
  const paragraphBlocks=text.split(/\n\s*\n+/).map(item=>item.trim()).filter(Boolean);
  if(paragraphBlocks.length>=3)return paragraphBlocks;
  return text.split(/\r?\n+/).map(item=>item.trim()).filter(Boolean);
}
function multiset(values:string[]){const counts=new Map<string,number>();for(const value of values)counts.set(value,(counts.get(value)||0)+1);return counts;}

function compareBlocks(originalText:string,currentText:string){
  const baseline=splitBlocks(originalText);
  const current=splitBlocks(currentText);
  const baselineNormalized=baseline.map(normalizeComparable);
  const currentNormalized=current.map(normalizeComparable);
  const availableBaseline=multiset(baselineNormalized);
  const added:string[]=[];
  let retainedBlocks=0;
  for(let index=0;index<current.length;index++){
    const key=currentNormalized[index];
    const count=availableBaseline.get(key)||0;
    if(count>0){retainedBlocks++;availableBaseline.set(key,count-1);}
    else added.push(current[index]);
  }
  const availableCurrent=multiset(currentNormalized);
  const removed:string[]=[];
  for(let index=0;index<baseline.length;index++){
    const key=baselineNormalized[index];
    const count=availableCurrent.get(key)||0;
    if(count>0)availableCurrent.set(key,count-1);
    else removed.push(baseline[index]);
  }
  return{baseline,current,retainedBlocks,added,removed};
}

function buildChangeMap(originalText:string,currentText:string,wordDelta:number,baselineWords:number):WorkspaceChangeMap{
  const {baseline,current,retainedBlocks,added,removed}=compareBlocks(originalText,currentText);
  return{
    baselineBlocks:baseline.length,currentBlocks:current.length,retainedBlocks,addedBlocks:added.length,removedBlocks:removed.length,
    wordDelta,wordDeltaPercent:baselineWords?Number(((wordDelta/baselineWords)*100).toFixed(1)):0,
    addedSamples:changedSentences(added,originalText).slice(0,5).map(item=>excerpt(item)),removedSamples:changedSentences(removed,currentText).slice(0,5).map(item=>excerpt(item)),
  };
}

// Inside a changed block, keep only the sentences that the other version does not have.
function changedSentences(blocks:string[],otherText:string){
  const other=new Set(claimSegments(otherText).map(normalizeComparable));
  return blocks.flatMap(claimSegments).filter(sentence=>!other.has(normalizeComparable(sentence)));
}

function claimSegments(text:string){
  return text.split(/\r?\n+/).flatMap(line=>{
    const clean=line.trim();
    if(!clean)return[];
    return clean.split(/(?<=[.!?])\s+/).map(item=>item.trim()).filter(Boolean);
  });
}
function claimCategories(value:string):WorkspaceClaimCategory[]{
  const categories:WorkspaceClaimCategory[]=[];
  if(/(?:special|new user|limited|welcome|first (?:reading|purchase)|\bfree\b|\boff\b|discount|deposit|credits?)/i.test(value)&&/(?:\$|€|£|%|minute|credit|purchase|reading)/i.test(value))categories.push("offer");
  if(/(?:\$|€|£)\s?\d[\d,]*(?:\.\d{1,2})?(?:\s*\/\s*(?:min(?:ute)?|hour|hr))?|\b\d+(?:\.\d+)?\s*(?:usd|eur|gbp)\b/i.test(value))categories.push("price");
  if(/(?:\b\d(?:\.\d+)?\s*\/\s*(?:5|10)\b|^\s*(?:10|[0-9])(?:\.\d+)?\s*(?:exceptional|excellent|very good|good)\s*$|ratings?)/i.test(value))categories.push("rating");
  if(/advisor count|(?:\b\d[\d,]*\+?\b|\b(?:hundreds|thousands|millions)\b).{0,30}\b(?:psychics|advisors|readers)\b/i.test(value))categories.push("advisor_count");
  if(/24\s*\/\s*7|availability\s*:\s*yes|available (?:around the clock|anytime)/i.test(value))categories.push("availability");
  if(/reading methods?|(?:via|by) (?:live )?(?:chat|phone|voice|video)|\bchat\s*,\s*phone|phone\s*,\s*video/i.test(value))categories.push("channel");
  if(/guarantee|guaranteed|satisfaction guaranteed|money[- ]back/i.test(value))categories.push("guarantee");
  if(/accurac|prediction accuracy|accurate reading/i.test(value))categories.push("accuracy");
  if(isPrivacyClaim(value))categories.push("privacy");
  if(/refund|money[- ]back/i.test(value))categories.push("refund");
  if(/\b\d[\d,.]*\+?\s+(?:users?|people|clients?|customers?)\b|people visited|users got/i.test(value))categories.push("social_proof");
  return[...new Set(categories)];
}
function claimValue(category:WorkspaceClaimCategory,value:string){
  const patterns:Partial<Record<WorkspaceClaimCategory,RegExp>>={
    price:/(?:\$|€|£)\s?\d[\d,]*(?:\.\d{1,2})?(?:\s*\/\s*(?:min(?:ute)?|hour|hr))?/gi,
    rating:/(?:\b\d(?:\.\d+)?\s*\/\s*(?:5|10)\b|^\s*(?:10|[0-9])(?:\.\d+)?)/gi,
    advisor_count:/\b\d[\d,]*\+?\b/g,
    availability:/24\s*\/\s*7|availability\s*:\s*yes/gi,
    channel:/\b(?:chat|phone|voice|video|mobile)\b/gi,
    accuracy:/\b\d+(?:\.\d+)?%\b|\b(?:accuracy|accurate|prediction)\b/gi,
    social_proof:/\b\d[\d,.]*\+?\s+(?:users?|people|clients?|customers?)\b/gi,
  };
  const matches=patterns[category]?value.match(patterns[category]!):null;
  return matches&&matches.length?[...new Set(matches.map(item=>item.trim()))].join(" · "):excerpt(value,120);
}

function extractClaims(text:string,source:"baseline"|"current"){
  const drafts:Array<Omit<WorkspaceClaim,"id"|"status">&{normalized:string}>=[];
  const seen=new Set<string>();
  for(const segment of claimSegments(text)){
    for(const category of claimCategories(segment)){
      const normalized=normalizeComparable(segment);
      const key=`${category}|${normalized}`;
      if(seen.has(key))continue;
      seen.add(key);
      drafts.push({source,category,value:claimValue(category,segment),excerpt:excerpt(segment),normalized});
    }
  }
  return drafts;
}

function buildClaims(analysisId:string,originalText:string,currentText:string){
  const baselineDrafts=extractClaims(originalText,"baseline");
  const currentDrafts=extractClaims(currentText,"current");
  const baselineKeys=multiset(baselineDrafts.map(item=>`${item.category}|${item.normalized}`));
  const currentKeys=multiset(currentDrafts.map(item=>`${item.category}|${item.normalized}`));
  const baselineClaims:WorkspaceClaim[]=baselineDrafts.map((item,index)=>{
    const key=`${item.category}|${item.normalized}`;
    return{id:`${analysisId}:claim:baseline:${index}`,source:item.source,category:item.category,value:item.value,excerpt:item.excerpt,status:(currentKeys.get(key)||0)>0?"retained":"baseline_only"};
  });
  const currentClaims:WorkspaceClaim[]=currentDrafts.map((item,index)=>{
    const key=`${item.category}|${item.normalized}`;
    return{id:`${analysisId}:claim:current:${index}`,source:item.source,category:item.category,value:item.value,excerpt:item.excerpt,status:(baselineKeys.get(key)||0)>0?"retained":"current_only"};
  });
  const claims=[...currentClaims,...baselineClaims];
  const claimSummary=CLAIM_CATEGORY_ORDER.map(category=>{
    const baseline=baselineClaims.filter(item=>item.category===category);
    const current=currentClaims.filter(item=>item.category===category);
    return{category,label:CLAIM_LABELS[category],baseline:baseline.length,current:current.length,retained:current.filter(item=>item.status==="retained").length,currentOnly:current.filter(item=>item.status==="current_only").length,baselineOnly:baseline.filter(item=>item.status==="baseline_only").length};
  }).filter(item=>item.baseline||item.current);
  return{claims,claimSummary};
}

function countExact(text:string,needle:string){let count=0;let from=0;while((from=text.indexOf(needle,from))>=0){count++;from+=Math.max(needle.length,1);}return count;}
function duplicateCandidates(text:string){
  const lines=[...text.matchAll(/[^\r\n]+/g)].map(match=>({text:match[0].trim(),start:match.index,end:(match.index||0)+match[0].length})).filter(item=>item.text);
  const candidates:Array<{expectedText:string;replacementText:string;excerpt:string;commercial:boolean}>=[];
  for(let index=1;index<lines.length;index++){
    const previous=lines[index-1];const current=lines[index];
    if(previous.text.length<4||normalizeComparable(previous.text)!==normalizeComparable(current.text))continue;
    const expectedText=text.slice(previous.start,current.end);
    if(countExact(text,expectedText)!==1)continue;
    candidates.push({expectedText,replacementText:previous.text,excerpt:excerpt(previous.text),commercial:/(?:\$|€|£|%|offer|free|price|rating)/i.test(previous.text)});
    if(candidates.length>=5)break;
  }
  return candidates;
}

// English wording checks only: a missing exact qualifier can also have been rephrased.
// Keep the complete source sentence so a reviewer can assess that possibility.
function missingConditions(originalText:string,currentText:string){
  const current=normalizeComparable(currentText);
  return [...new Set(claimSegments(originalText))].filter(segment=>{
    const qualifiers=[
      ...segment.matchAll(/\b(?:for|to)\s+[^.!?;\n]{1,120}?\bonly\b/gi),
      ...segment.matchAll(/^\W*(?:[\w-]+\s+){1,4}only(?=\W*$)/gi),
      ...segment.matchAll(/\b(?:only\s+(?:if|when|for|with|after|before|within|on)|unless|except(?:\s+for)?|subject\s+to|provided\s+that|exclud(?:e|es|ed|ing)|not\s+(?:available|included|eligible|valid)|requires?|billed\s+(?:annually|yearly|quarterly|monthly|upfront|in\s+advance)|within\s+\d+)\b[^.!?\n]*/gi),
    ].map(match=>normalizeComparable(match[0]));
    return qualifiers.some(qualifier=>!current.includes(qualifier));
  }).slice(0,3);
}

// Values a rewrite can change without changing the sentence around them.
// Compare the values alone, so “within 30 days” and “30-day” count as the same number.
const MONTHS="jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const VALUE_PATTERN=new RegExp([
  `\\b(?:${MONTHS})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\b`,
  `\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTHS})\\b`,
  "[$€£]\\s?\\d[\\d,]*(?:\\.\\d+)?",
  "\\b\\d[\\d,]*(?:\\.\\d+)?(?:\\s?%|\\s+percent\\b)?",
  "\\bunlimited\\b",
].join("|"),"gi");

function valueKey(value:string){
  const key=value.toLowerCase().replace(/,/g,"").replace(/\s*percent$/,"%").replace(/([$€£])\s+/,"$1").replace(/\s+%/,"%");
  const date=key.match(new RegExp(`^(?:(${MONTHS})\\.?\\s+(\\d{1,2})|(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTHS}))`));
  return date?`${(date[1]||date[4]).slice(0,3)} ${date[2]||date[3]}`:key;
}

function valuesBySentence(text:string){
  return text.split(/\r?\n+/).flatMap(line=>{
    // “1.” at the start of a line numbers a list item. It is not a fact.
    const body=line.trim().replace(/^\d{1,2}[.)]\s+/,"");
    const sentences=claimSegments(line);
    return [...body.matchAll(VALUE_PATTERN)].map(match=>({key:valueKey(match[0]),shown:match[0].trim(),sentence:sentences.find(item=>item.includes(match[0]))||body}));
  });
}

function changedValues(originalText:string,currentText:string){
  const original=valuesBySentence(originalText);
  const current=valuesBySentence(currentText);
  const inOriginal=new Set(original.map(item=>item.key));
  const inCurrent=new Set(current.map(item=>item.key));
  return{
    lost:original.filter(item=>!inCurrent.has(item.key)),
    added:current.filter(item=>!inOriginal.has(item.key)),
  };
}

function buildReviewQueue(analysisId:string,originalText:string,currentText:string,claims:WorkspaceClaim[],summary:WorkspaceClaimSummary[],changeMap:WorkspaceChangeMap,baselineFocus:Array<{term:string;count:number}>,currentFocus:Array<{term:string;count:number}>){
  const drafts:Array<Omit<WorkspaceReviewItem,"id"|"evidenceRefs">&{claimIds?:string[];extraEvidenceRefs?:string[]}>=[];
  for(const condition of missingConditions(originalText,currentText))drafts.push({
    priority:"high",category:"coverage",title:`Review missing condition: “${excerpt(condition,80)}”`,
    detail:`Baseline wording: “${excerpt(condition,600)}” A condition or caveat is no longer present in the same wording. Check whether it was omitted or rephrased, and whether the rewrite still communicates the restriction.`,
    baselineExcerpts:[condition],currentExcerpts:[],
  });
  currentFocus.forEach((row,index)=>{
    const baseline=baselineFocus.find(item=>item.term===row.term)?.count||0;
    if(baseline>0&&row.count===0)drafts.push({
      priority:"medium",category:"coverage",title:`Review missing tracked term: “${row.term}”`,
      detail:`“${row.term}” appears ${baseline} ${baseline===1?"time":"times"} in the baseline and 0 times in the rewrite. Check whether the wording was intentionally changed or essential coverage was lost. Exact term matching does not establish whether the meaning is preserved.`,
      baselineExcerpts:claimSegments(originalText).filter(segment=>normalizeComparable(segment).includes(normalizeComparable(row.term))).slice(0,3),
      currentExcerpts:[],
      extraEvidenceRefs:[`${analysisId}:focus:${index}`],
    });
  });
  for(const duplicate of duplicateCandidates(currentText))drafts.push({
    priority:"low",category:"duplicate",title:`Remove adjacent duplicate: “${excerpt(duplicate.excerpt,72)}”`,
    detail:"The same visible line appears twice in succession. Removing one copy reduces noise without inventing or changing a commercial fact.",
    patchCandidate:{expectedText:duplicate.expectedText,replacementText:duplicate.replacementText,rationale:"Remove one adjacent duplicate while preserving the original wording and claim."},
  });
  for(const row of summary.filter(item=>item.baseline>0&&item.current===0&&["guarantee","accuracy","privacy","refund","rating"].includes(item.category)))drafts.push({
    priority:row.category==="accuracy"||row.category==="guarantee"?"high":"medium",category:"coverage",title:`Review missing ${row.label.toLowerCase()}`,
    detail:`The baseline includes ${row.baseline} ${row.baseline===1?"item":"items"} in the “${row.label}” category, while the current version contains none. Confirm whether this omission is intentional; do not restore a claim without a source.`,
    claimIds:claims.filter(item=>item.source==="baseline"&&item.category===row.category).slice(0,6).map(item=>item.id),
  });
  for(const row of summary.filter(item=>item.currentOnly>0&&item.baselineOnly>0&&["offer","price","rating","advisor_count"].includes(item.category)))drafts.push({
    priority:["offer","price","rating"].includes(row.category)?"high":"medium",category:"claim_drift",title:`Verify changed ${row.label.toLowerCase()}`,
    detail:`The original and the rewrite quote different ${row.label.toLowerCase()}. Check them against your source before you publish.${row.currentOnly>4||row.baselineOnly>4?" The excerpts show up to four examples from each version.":""}`,
    claimIds:claims.filter(item=>item.category===row.category&&item.status!=="retained").slice(0,8).map(item=>item.id),
    baselineExcerpts:claims.filter(item=>item.source==="baseline"&&item.category===row.category&&item.status!=="retained").slice(0,4).map(item=>item.excerpt),
    currentExcerpts:claims.filter(item=>item.source==="current"&&item.category===row.category&&item.status!=="retained").slice(0,4).map(item=>item.excerpt),
  });
  // Skip sentences that an earlier card already quotes.
  const cited=new Set(drafts.flatMap(item=>[...(item.baselineExcerpts||[]),...(item.currentExcerpts||[])]).map(normalizeComparable));
  const isNew=(item:{sentence:string})=>!cited.has(normalizeComparable(item.sentence))&&!cited.has(normalizeComparable(excerpt(item.sentence)));
  const values=changedValues(originalText,currentText);
  const lost=values.lost.filter(isNew);
  const added=values.added.filter(isNew);
  const list=(items:typeof lost)=>[...new Set(items.map(item=>item.shown))].slice(0,6).join(", ");
  if(lost.length||added.length)drafts.push({
    priority:"high",category:"claim_drift",title:"Check changed numbers and dates",
    detail:`${lost.length?`Only in the original: ${list(lost)}. `:""}${added.length?`Only in the rewrite: ${list(added)}. `:""}Check each value against your source before you publish.`,
    baselineExcerpts:[...new Set(lost.map(item=>excerpt(item.sentence)))].slice(0,4),
    currentExcerpts:[...new Set(added.map(item=>excerpt(item.sentence)))].slice(0,4),
  });
  for(const category of ["accuracy","social_proof"] as WorkspaceClaimCategory[]){
    const current=claims.filter(item=>item.source==="current"&&item.category===category);
    if(current.length)drafts.push({priority:"high",category:"verification",title:`Verify ${current.length} ${CLAIM_LABELS[category].toLowerCase()} claim${current.length===1?"":"s"}`,detail:`These claims can materially affect trust and should be backed by a current source. The workspace flags them for verification rather than judging whether they are true.`,claimIds:current.slice(0,8).map(item=>item.id)});
  }
  const offers=summary.find(item=>item.category==="offer")?.current||0;
  const trust=summary.filter(item=>["guarantee","accuracy","privacy","refund"].includes(item.category)).reduce((total,item)=>total+item.current,0);
  if(offers>=4&&offers>Math.max(1,trust)*2)drafts.push({priority:"medium",category:"balance",title:"Balance offer density with decision support",detail:`The current version contains ${offers} offer claims versus ${trust} guarantee, accuracy, privacy, and refund claims combined. Review whether users can evaluate terms as easily as promotional prices.`,claimIds:claims.filter(item=>item.source==="current"&&["offer","guarantee","accuracy","privacy","refund"].includes(item.category)).slice(0,8).map(item=>item.id)});
  if(changeMap.wordDeltaPercent<=-25)drafts.push({priority:"low",category:"coverage",title:"Confirm the shorter version retained essential guidance",detail:`The rewrite is ${Math.abs(changeMap.wordDeltaPercent).toFixed(1)}% shorter. Check the removed lines below for details the reader needs.`});
  const priorityOrder={high:0,medium:1,low:2};
  const categoryOrder={coverage:0,claim_drift:1,verification:2,balance:3,duplicate:4};
  const reviewQueue=drafts.sort((a,b)=>priorityOrder[a.priority]-priorityOrder[b.priority]||categoryOrder[a.category]-categoryOrder[b.category]).slice(0,MAX_REVIEW_ITEMS).map((item,index)=>{
    const ownId=`${analysisId}:review:${index}`;
    return{id:ownId,priority:item.priority,category:item.category,title:item.title,detail:item.detail,evidenceRefs:[ownId,...(item.claimIds||[]).map(claimId=>claimId.replace(":claim:",":evidence:claim:")),...(item.extraEvidenceRefs||[])],...(item.baselineExcerpts?{baselineExcerpts:item.baselineExcerpts}:{}),...(item.currentExcerpts?{currentExcerpts:item.currentExcerpts}:{}),...(item.patchCandidate?{patchCandidate:item.patchCandidate}:{})};
  });
  return {reviewQueue,totalReviewItems:drafts.length};
}

function sampleClaimReferences(claims:WorkspaceClaim[],reviewQueue:WorkspaceReviewItem[]){
  const cited=new Set(reviewQueue.flatMap(item=>item.evidenceRefs));
  const samples:WorkspaceClaim[]=[];
  for(const source of ["current","baseline"] as const){
    const sourceClaims=claims.filter(claim=>claim.source===source);
    if(sourceClaims.length<=CLAIM_SAMPLE_SIZE_PER_SOURCE){
      samples.push(...sourceClaims);
      continue;
    }
    // Keep every reference a reviewer can act on, then fill remaining space with changed claims first.
    const selected=new Set(sourceClaims.filter(claim=>cited.has(claim.id.replace(":claim:",":evidence:claim:"))));
    for(const claim of sourceClaims){
      if(selected.size>=CLAIM_SAMPLE_SIZE_PER_SOURCE)break;
      if(claim.status!=="retained")selected.add(claim);
    }
    for(const claim of sourceClaims){
      if(selected.size>=CLAIM_SAMPLE_SIZE_PER_SOURCE)break;
      selected.add(claim);
    }
    samples.push(...sourceClaims.filter(claim=>selected.has(claim)));
  }
  return samples;
}

export function analyzeWorkspace(state:EvidenceWorkspaceState,context:OperationContext={}):EvidenceWorkspaceState{
  // Measurements are deterministic for a revision. Reusing them preserves the
  // evidence IDs already cited by findings and human-approved proposals.
  if(state.analysis?.revision===state.revision&&state.analysis.engineVersion===WORKSPACE_ANALYSIS_VERSION)return state;
  let baselineInternal:ReturnType<typeof analyzeText>;
  let currentInternal:ReturnType<typeof analyzeText>;
  try{
    baselineInternal=analyzeText(analysisInput(state.originalText,state.focusTerms));
    currentInternal=state.currentText===state.originalText?baselineInternal:analyzeText(analysisInput(state.currentText,state.focusTerms));
  }catch(error){
    throw new WorkspaceError("ANALYSIS_FAILED",error instanceof Error?error.message:"The text could not be analyzed.");
  }
  const comparison=compareAnalysisResults(
    {result:baselineInternal,unigrams:baselineInternal._allUnigrams,bigrams:baselineInternal._allBigrams},
    {result:currentInternal,unigrams:currentInternal._allUnigrams,bigrams:currentInternal._allBigrams},
    25,0,
  );
  const repeatedPhrases=[
    ...analyzeNgram(analysisInput(state.currentText,state.focusTerms),2).rows.filter(row=>row.count>1).slice(0,6).map(row=>({...row,n:2})),
    ...analyzeNgram(analysisInput(state.currentText,state.focusTerms),3).rows.filter(row=>row.count>1).slice(0,6).map(row=>({...row,n:3})),
  ].map(({term,count,n})=>({term,count,n}));
  const analysisId=id("analysis",context);
  // Volume includes stopwords; lexical frequency statistics retain their own filtered denominator.
  const baselineWords=countAnalysisTokens(state.originalText);
  const currentWords=countAnalysisTokens(state.currentText);
  const wordCounts={baseline:baselineWords,current:currentWords,delta:currentWords-baselineWords};
  const changeMap=buildChangeMap(state.originalText,state.currentText,wordCounts.delta,baselineWords);
  const {claims:allClaims,claimSummary}=buildClaims(analysisId,state.originalText,state.currentText);
  const {reviewQueue,totalReviewItems}=buildReviewQueue(analysisId,state.originalText,state.currentText,allClaims,claimSummary,changeMap,baselineInternal.focusCoverage,currentInternal.focusCoverage);
  const claims=sampleClaimReferences(allClaims,reviewQueue);
  const claimEvidence:WorkspaceEvidence[]=claims.map(claim=>({
    id:claim.id.replace(":claim:",":evidence:claim:"),kind:"claim",label:`${claim.source==="current"?"Current":"Baseline"} ${CLAIM_LABELS[claim.category]}`,
    value:claim.value,detail:`${claim.status.replaceAll("_"," ")}: ${claim.excerpt}`,
  }));
  const reviewEvidence:WorkspaceEvidence[]=reviewQueue.map(item=>({id:item.id,kind:"risk",label:item.title,value:item.priority,detail:item.detail}));
  const evidence:WorkspaceEvidence[]=[
    {id:`${analysisId}:metric:word_count`,kind:"metric",label:"Current word count",value:wordCounts.current,detail:`Baseline ${wordCounts.baseline}; delta ${wordCounts.delta}. Includes stopwords; standalone numbers excluded.`},
    {id:`${analysisId}:metric:vocabulary`,kind:"metric",label:"Current vocabulary",value:currentInternal.vocabularySize,detail:`Baseline ${baselineInternal.vocabularySize}; delta ${comparison.metrics.vocabularySize.delta}.`},
    {id:`${analysisId}:change:overview`,kind:"change",label:"Exact block change map",value:`${changeMap.addedBlocks} added · ${changeMap.removedBlocks} removed`,detail:`${changeMap.retainedBlocks} exact blocks retained; analyzed word-count delta ${changeMap.wordDeltaPercent}%.`},
    ...currentInternal.focusCoverage.map((row,index)=>({id:`${analysisId}:focus:${index}`,kind:"focus" as const,label:`Focus: ${row.term}`,value:row.count,detail:`Baseline ${baselineInternal.focusCoverage.find(item=>item.term===row.term)?.count||0}; current ${row.count}. ${row.per1000.toFixed(2)} occurrences per 1,000 analyzed words in the current revision.`})),
    ...repeatedPhrases.map((row,index)=>({id:`${analysisId}:phrase:${index}`,kind:"phrase" as const,label:`Repeated ${row.n}-gram`,value:row.term,detail:`${row.count} exact occurrences in the current revision.`})),
    {id:`${analysisId}:comparison:word_count`,kind:"comparison",label:"Word-count delta",value:wordCounts.delta,detail:"Current revision compared with the immutable baseline, including stopwords; standalone numbers excluded."},
    ...claimEvidence,...reviewEvidence,
  ];
  const createdAt=now(context);
  const analysis:WorkspaceAnalysis={engineVersion:WORKSPACE_ANALYSIS_VERSION,id:analysisId,revision:state.revision,createdAt,baseline:toPublicAnalysisResult(baselineInternal),current:toPublicAnalysisResult(currentInternal),comparison,wordCounts,repeatedPhrases,changeMap,claims,totalClaims:allClaims.length,claimSummary,reviewQueue,totalReviewItems,evidence};
  return{...state,analysis,updatedAt:createdAt};
}

export function addFinding(state:EvidenceWorkspaceState,input:{title:string;explanation:string;evidenceRefs:string[]},context:OperationContext={}):EvidenceWorkspaceState{
  if(state.findings.length>=MAX_FINDINGS)throw new WorkspaceError("FINDING_LIMIT",`A workspace can contain at most ${MAX_FINDINGS} findings.`);
  const analysis=currentAnalysis(state);
  const title=required(input.title,"Finding title",160);
  const explanation=required(input.explanation,"Finding explanation",1_500);
  const evidenceRefs=[...new Set(Array.isArray(input.evidenceRefs)?input.evidenceRefs:[])];
  if(!evidenceRefs.length)throw new WorkspaceError("EVIDENCE_REQUIRED","Select at least one evidence reference.");
  const valid=new Set(analysis.evidence.map(item=>item.id));
  if(evidenceRefs.some(ref=>!valid.has(ref)))throw new WorkspaceError("INVALID_EVIDENCE","Every finding must cite evidence from the current analysis.");
  const createdAt=now(context);
  const finding:WorkspaceFinding={id:id("finding",context),revision:state.revision,analysisId:analysis.id,title,explanation,evidenceRefs,createdAt};
  return{...state,findings:[...state.findings,finding],updatedAt:createdAt};
}

export function proposeTextPatch(state:EvidenceWorkspaceState,input:{baseRevision:number;findingIds:string[];expectedText:string;replacementText:string;rationale:string;recommendationKind?:WorkspaceRecommendationKind},context:OperationContext={}):EvidenceWorkspaceState{
  if(state.patches.length>=MAX_PATCHES)throw new WorkspaceError("PATCH_LIMIT",`A workspace can contain at most ${MAX_PATCHES} patches.`);
  currentAnalysis(state);
  if(input.baseRevision!==state.revision)throw new WorkspaceError("STALE_REVISION",`Patch targets revision ${input.baseRevision}; the current revision is ${state.revision}.`);
  const findingIds=[...new Set(Array.isArray(input.findingIds)?input.findingIds:[])];
  if(!findingIds.length)throw new WorkspaceError("FINDING_REQUIRED","Link the patch to at least one finding.");
  const valid=new Set(state.findings.filter(item=>item.revision===state.revision&&item.analysisId===state.analysis?.id).map(item=>item.id));
  if(findingIds.some(ref=>!valid.has(ref)))throw new WorkspaceError("INVALID_FINDING","Every patch must cite a finding from the current revision.");
  const expectedText=required(input.expectedText,"Expected text",10_000);
  if(typeof input.replacementText!=="string"||input.replacementText.length>10_000)throw new WorkspaceError("INVALID_INPUT","Replacement text must be 10,000 characters or fewer.");
  if(expectedText===input.replacementText)throw new WorkspaceError("NO_CHANGE","Replacement text must differ from expected text.");
  const rationale=required(input.rationale,"Patch rationale",1_000);
  const start=uniqueExactIndex(state.currentText,expectedText);
  const createdAt=now(context);
  const patch:WorkspacePatch={id:id("patch",context),baseRevision:state.revision,findingIds,expectedText,replacementText:input.replacementText,rationale,start,end:start+expectedText.length,status:"proposed",createdAt,...(input.recommendationKind?{recommendationKind:input.recommendationKind}:{})};
  return{...state,patches:[...state.patches,patch],updatedAt:createdAt};
}

export function submitReviewPlan(state:EvidenceWorkspaceState,input:{baseRevision:number;recommendations:WorkspaceReviewPlanRecommendation[]}):EvidenceWorkspaceState{
  const analysis=currentAnalysis(state);
  if(input.baseRevision!==state.revision)throw new WorkspaceError("STALE_REVISION",`Review plan targets revision ${input.baseRevision}; the current revision is ${state.revision}.`);
  if(!Array.isArray(input.recommendations)||input.recommendations.length<3||input.recommendations.length>5)throw new WorkspaceError("REVIEW_PLAN_SIZE","Submit one complete review plan containing 3 to 5 recommendations.");
  const allowedKinds=new Set<WorkspaceRecommendationKind>(["structure","clarity","trust","verification","cleanup"]);
  if(input.recommendations.some(item=>!item||!allowedKinds.has(item.kind)))throw new WorkspaceError("INVALID_RECOMMENDATION_KIND","Each recommendation needs a supported kind.");
  if(input.recommendations.filter(item=>item.kind==="cleanup").length>1)throw new WorkspaceError("CLEANUP_LIMIT","A review plan may contain at most one cleanup recommendation.");
  if(!input.recommendations.some(item=>item.kind==="structure"||item.kind==="clarity"))throw new WorkspaceError("REVIEW_PLAN_INCOMPLETE","Include at least one structural or clarity improvement.");
  const hasClaimRisk=analysis.reviewQueue.some(item=>["claim_drift","verification","coverage","balance"].includes(item.category));
  if(hasClaimRisk&&!input.recommendations.some(item=>item.kind==="trust"||item.kind==="verification"))throw new WorkspaceError("REVIEW_PLAN_INCOMPLETE","This analysis contains claim risks; include at least one trust or verification recommendation.");
  const titles=new Set<string>();
  const anchors=new Set<string>();
  for(const item of input.recommendations){
    const titleKey=normalizeComparable(item.title);
    if(titles.has(titleKey))throw new WorkspaceError("DUPLICATE_RECOMMENDATION","Recommendation titles must be distinct.");
    titles.add(titleKey);
    if(anchors.has(item.expectedText))throw new WorkspaceError("DUPLICATE_RECOMMENDATION","Each recommendation must target a different exact text span.");
    anchors.add(item.expectedText);
  }
  let next=state;
  for(const item of input.recommendations){
    next=addFinding(next,{title:item.title,explanation:item.explanation,evidenceRefs:item.evidenceRefs});
    const findingId=next.findings.at(-1)!.id;
    next=proposeTextPatch(next,{baseRevision:input.baseRevision,findingIds:[findingId],expectedText:item.expectedText,replacementText:item.replacementText,rationale:item.rationale,recommendationKind:item.kind});
  }
  return next;
}

export function decidePatch(state:EvidenceWorkspaceState,patchId:string,decision:"approved"|"rejected",context:OperationContext={}):EvidenceWorkspaceState{
  const patch=state.patches.find(item=>item.id===patchId);
  if(!patch)throw new WorkspaceError("PATCH_NOT_FOUND","Patch was not found.");
  if(patch.status!=="proposed")throw new WorkspaceError("PATCH_NOT_PENDING","Only a proposed patch can be approved or rejected.");
  if(patch.baseRevision!==state.revision)throw new WorkspaceError("STALE_REVISION","This patch targets an earlier revision.");
  const decidedAt=now(context);
  return{...state,patches:state.patches.map(item=>item.id===patchId?{...item,status:decision,decidedAt}:item),updatedAt:decidedAt};
}

export function applyApprovedPatch(state:EvidenceWorkspaceState,input:{patchId:string;expectedRevision:number},context:OperationContext={}):EvidenceWorkspaceState{
  const patch=state.patches.find(item=>item.id===input.patchId);
  if(!patch)throw new WorkspaceError("PATCH_NOT_FOUND","Patch was not found.");
  if(patch.status!=="approved")throw new WorkspaceError("HUMAN_APPROVAL_REQUIRED","A human must approve this patch in the page before it can be applied.");
  if(input.expectedRevision!==state.revision||patch.baseRevision!==state.revision)throw new WorkspaceError("STALE_REVISION","The document changed after this patch was proposed.");
  if(state.currentText.slice(patch.start,patch.end)!==patch.expectedText)throw new WorkspaceError("PATCH_CONFLICT","The exact source span changed; review and propose a new patch.");
  const currentText=`${state.currentText.slice(0,patch.start)}${patch.replacementText}${state.currentText.slice(patch.end)}`;
  if(currentText.length>MAX_WORKSPACE_TEXT_CHARS)throw new WorkspaceError("INPUT_TOO_LARGE",`The patched text exceeds ${MAX_WORKSPACE_TEXT_CHARS.toLocaleString()} characters.`);
  const revision=state.revision+1;
  const appliedAt=now(context);
  const patches=state.patches.map(item=>{
    if(item.id===patch.id)return{...item,status:"applied" as const,appliedAt};
    if((item.status==="proposed"||item.status==="approved")&&item.baseRevision<revision)return{...item,status:"stale" as const};
    return item;
  });
  return{...state,currentText,revision,analysis:null,patches,updatedAt:appliedAt,history:[...state.history,{revision,text:currentText,event:"patch_applied" as const,patchId:patch.id,createdAt:appliedAt}].slice(-MAX_HISTORY_ENTRIES)};
}

export function undoLastAppliedPatch(state:EvidenceWorkspaceState,context:OperationContext={}):EvidenceWorkspaceState{
  if(state.history.length<2||state.history.at(-1)?.event!=="patch_applied")throw new WorkspaceError("NOTHING_TO_UNDO","There is no applied change to undo.");
  const previous=state.history[state.history.length-2];
  const revision=state.revision+1;
  const createdAt=now(context);
  return{...state,currentText:previous.text,revision,analysis:null,patches:state.patches.map(item=>(item.status==="proposed"||item.status==="approved")?{...item,status:"stale" as const}:item),updatedAt:createdAt,history:[...state.history,{revision,text:previous.text,event:"undo" as const,createdAt}].slice(-MAX_HISTORY_ENTRIES)};
}

export function workspaceSummary(state:EvidenceWorkspaceState){
  return{
    workspaceId:state.id,revision:state.revision,goal:state.goal,focusTerms:state.focusTerms,
    hasCurrentAnalysis:Boolean(state.analysis&&state.analysis.revision===state.revision),
    analysisId:state.analysis?.id||null,
    metrics:state.analysis?{baselineWords:state.analysis.wordCounts.baseline,currentWords:state.analysis.wordCounts.current,wordDelta:state.analysis.wordCounts.delta,vocabularyDelta:state.analysis.comparison.metrics.vocabularySize.delta}:null,
    changeMap:state.analysis?.changeMap||null,
    claimSummary:state.analysis?.claimSummary||[],
    claims:state.analysis?.claims||[],
    totalClaims:state.analysis?.totalClaims||0,
    reviewQueue:state.analysis?.reviewQueue||[],
    totalReviewItems:state.analysis?.totalReviewItems||0,
    evidence:state.analysis?.evidence||[],
    findings:state.findings.map(({id,revision,analysisId,title,explanation,evidenceRefs})=>({id,revision,analysisId,isCurrent:revision===state.revision&&analysisId===state.analysis?.id,title,explanation,evidenceRefs})),
    reviewPlan:{minimumRecommendations:3,maximumRecommendations:5,requirements:["At least one structure or clarity recommendation","At least one trust or verification recommendation when claim risks exist","At most one cleanup recommendation"],currentRecommendations:state.patches.filter(item=>item.baseRevision===state.revision&&item.recommendationKind&&(item.status==="proposed"||item.status==="approved")).length},
    patches:state.patches.map(({id,baseRevision,findingIds,expectedText,replacementText,rationale,status,recommendationKind})=>({id,baseRevision,findingIds,expectedText,replacementText,rationale,status,recommendationKind})),
  };
}

function markdownExcerpt(value:string){
  const longestFence=Math.max(0,...Array.from(value.matchAll(/`+/g),match=>match[0].length));
  const fence="`".repeat(Math.max(3,longestFence+1));
  return `${fence}text\n${value}\n${fence}`;
}

export function exportWorkspaceReport(state:EvidenceWorkspaceState,format:"markdown"|"json"){
  const analysis=currentAnalysis(state);
  if(format==="json")return{format,filename:`text-analysis-evidence-${state.id}.json`,content:JSON.stringify(state,null,2)};
  const focus=analysis.current.focusCoverage.length?analysis.current.focusCoverage.map(row=>`- ${row.term}: baseline ${analysis.baseline.focusCoverage.find(item=>item.term===row.term)?.count||0}; current ${row.count} (${row.per1000.toFixed(2)} per 1,000 current words)`).join("\n"):"- No focus terms supplied.";
  const findings=state.findings.length?state.findings.map(item=>`### ${item.title}\n\n${item.explanation}\n\nRevision: ${item.revision}${item.revision===state.revision&&item.analysisId===analysis.id?" (current)":" (historical; not evidence for the current revision)"}\nAnalysis: ${item.analysisId}\nEvidence: ${item.evidenceRefs.join(", ")}`).join("\n\n"):"No findings recorded.";
  const patches=state.patches.length?state.patches.map(item=>`- **${item.recommendationKind?`${item.recommendationKind} · `:""}${item.status}** — \`${item.expectedText}\` → \`${item.replacementText}\` (${item.rationale})`).join("\n"):"- No patches recorded.";
  const claimRows=analysis.claimSummary.length?analysis.claimSummary.map(item=>`| ${item.label} | ${item.baseline} | ${item.current} | ${item.retained} | ${item.currentOnly} | ${item.baselineOnly} |`).join("\n"):"| No commercial claims detected | 0 | 0 | 0 | 0 | 0 |";
  const queueNote=analysis.reviewQueue.length<analysis.totalReviewItems?`Showing the ${analysis.reviewQueue.length} highest-priority checks of ${analysis.totalReviewItems}.\n\n`:"";
  const reviewRows=analysis.reviewQueue.length?queueNote+analysis.reviewQueue.map(item=>`### ${item.priority.toUpperCase()} · ${item.title}\n\n${item.detail}${item.baselineExcerpts?.length?`\n\nBaseline:\n\n${item.baselineExcerpts.map(markdownExcerpt).join("\n\n")}`:""}${item.currentExcerpts?.length?`\n\nCurrent:\n\n${item.currentExcerpts.map(markdownExcerpt).join("\n\n")}`:""}\n\nEvidence: ${item.evidenceRefs.join(", ")}`).join("\n\n"):"- No deterministic review items detected.";
  const blocks=compareBlocks(state.originalText,state.currentText);
  const removed=blocks.removed.length?blocks.removed.map(markdownExcerpt).join("\n\n"):"No unmatched baseline blocks.";
  const added=blocks.added.length?blocks.added.map(markdownExcerpt).join("\n\n"):"No unmatched current blocks.";
  const changeMap=analysis.changeMap;
  const content=`# Claim-Aware Version Review\n\nWorkspace: ${state.id}\nRevision: ${state.revision}\nGoal: ${state.goal}\n\nThis report flags changes and possible omissions for human review. It does not verify facts or establish that meaning is preserved. Claim and condition detection uses supported English wording patterns; exact term matching can miss paraphrases. No text is changed without an approved patch.\n\n## Decision brief\n\n- Word change: ${changeMap.wordDelta} (${changeMap.wordDeltaPercent}%).\n- Exact blocks: ${changeMap.retainedBlocks} retained, ${changeMap.addedBlocks} added, ${changeMap.removedBlocks} removed.\n- Review queue: ${analysis.reviewQueue.filter(item=>item.priority==="high").length} high, ${analysis.reviewQueue.filter(item=>item.priority==="medium").length} medium, ${analysis.reviewQueue.filter(item=>item.priority==="low").length} low priority.\n\n## Before / after metrics\n\n| Metric | Baseline | Current | Delta |\n| --- | ---: | ---: | ---: |\n| Words (including stopwords) | ${analysis.wordCounts.baseline} | ${analysis.wordCounts.current} | ${analysis.wordCounts.delta} |\n| Words excluding stopwords | ${analysis.baseline.tokenCount} | ${analysis.current.tokenCount} | ${analysis.comparison.metrics.tokenCount.delta} |\n| Vocabulary | ${analysis.baseline.vocabularySize} | ${analysis.current.vocabularySize} | ${analysis.comparison.metrics.vocabularySize.delta} |\n\nWords includes stopwords and excludes standalone numbers. Vocabulary and word-frequency statistics exclude stopwords; tracked-term rates use all counted words.\n\n## Commercial claim ledger\n\n| Claim type | Baseline | Current | Exact retained | Current only | Baseline only |\n| --- | ---: | ---: | ---: | ---: | ---: |\n${claimRows}\n\n## Prioritized review queue\n\n${reviewRows}\n\n## Removed or rewritten text\n\n${removed}\n\n## Added or rewritten text\n\n${added}\n\n## Focus coverage\n\n${focus}\n\n## Findings\n\n${findings}\n\n## Patch decisions\n\n${patches}\n`;
  return{format,filename:`text-analysis-evidence-${state.id}.md`,content};
}

export function restoreWorkspace(value:unknown):EvidenceWorkspaceState{
  if(!value||typeof value!=="object")throw new WorkspaceError("INVALID_WORKSPACE","Saved workspace is not an object.");
  const candidate=value as Partial<EvidenceWorkspaceState>;
  if(candidate.version!==EVIDENCE_WORKSPACE_VERSION||typeof candidate.id!=="string"||typeof candidate.originalText!=="string"||typeof candidate.currentText!=="string"||!Number.isInteger(candidate.revision)||!Array.isArray(candidate.focusTerms)||!Array.isArray(candidate.findings)||!Array.isArray(candidate.patches)||!Array.isArray(candidate.history))throw new WorkspaceError("INVALID_WORKSPACE","Saved workspace has an unsupported or incomplete structure.");
  if(candidate.originalText.length>MAX_WORKSPACE_TEXT_CHARS||candidate.currentText.length>MAX_WORKSPACE_TEXT_CHARS)throw new WorkspaceError("INVALID_WORKSPACE","Saved workspace text exceeds the current limit.");
  const state=candidate as EvidenceWorkspaceState;
  // Keep the user's work, but require current checks before exporting or applying old proposals.
  if(state.analysis&&state.analysis.engineVersion!==WORKSPACE_ANALYSIS_VERSION)return{
    ...state,analysis:null,
    patches:state.patches.map(item=>item.status==="proposed"||item.status==="approved"?{...item,status:"stale" as const}:item),
  };
  return state;
}
