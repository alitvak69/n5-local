import { originals, legacyEnglish, extras } from './reading-study-content.js';
import { verbForms } from './verb-forms.js';

export const READING_KEY = 'n5.reading-study.v1';
const han = /[\p{Script=Han}々]/u;
const japanese = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々ー]+$/u;
const kana = s => String(s).normalize('NFKC').replace(/[ァ-ヶ]/gu, c => String.fromCharCode(c.charCodeAt(0)-96));
const suffixes = new Set(['は','が','を','に','へ','で','と','の','も','から','まで','や','では','には','へは','とは','です','でした','ください','からです','が','ので','ても','こと','な','のが','たり','ね','よ','か','てください','ないでください']);
const levels = new Set(['N5','N4','N3','N2','N1','Name','Unknown']);
export const isAboveN5 = level => /^N[1-4]$/.test(level);
const validReading = value => /^[ぁ-ゖー]+$/u.test(kana(value));

export function authoredTokens(text) {
  const tokens = [];
  let start = 0;
  for (const match of text.matchAll(/\[\[([^\]]+)\]\]/gu)) {
    if (match.index > start) tokens.push({text:text.slice(start,match.index)});
    const [surface,reading,meaning,level='N5',...rest] = match[1].split('|');
    if (!surface || !validReading(reading) || !meaning || !levels.has(level) || rest.length) throw new Error('Invalid authored vocabulary: '+match[0]);
    tokens.push({text:surface,entries:[{written:surface,reading,meaning,level}]});
    start = match.index + match[0].length;
  }
  if (start < text.length) tokens.push({text:text.slice(start)});
  if (tokens.some(t=>t.text.includes('[[') || t.text.includes(']]'))) throw new Error('Malformed authored token');
  return tokens;
}

function wordLevel(entry) {
  // Existing data has no JLPT field; the source collection is only a proxy.
  return /\/jlpt\/n5(?:\/|$)/.test(entry.source_url || '') ? 'N5' : 'Unknown';
}
function put(index, surface, entry) {
  if (!surface || !japanese.test(surface)) return;
  const key = kana(surface), bucket = index.get(key) || [];
  if (!bucket.some(e => e.written === entry.written && e.reading === entry.reading && e.meaning === entry.meaning && e.level === entry.level)) bucket.push(entry);
  index.set(key,bucket);
}
export function dictionaryIndex(entries) {
  const index = new Map(), supplemental = new Map();
  for (const [surfaces,reading,meaning,level] of extras) {
    for (const surface of surfaces.split('/')) {
      // Only show ruby when the supplied reading describes the surface itself.
      const yomi = !han.test(surface) ? kana(surface) : reading;
      put(supplemental,surface,{written:surfaces.split('/')[0],reading:yomi,meaning,level});
      if (surface === surfaces.split('/')[0]) put(supplemental,reading,{written:surface,reading,meaning,level});
    }
  }
  for (const e of entries) {
    if (!e.kanji || !e.meaning) continue;
    for (const {kana:raw} of e.readings || []) {
      const reading = kana(raw || '');
      if (!validReading(reading)) continue;
      const word = {written:e.kanji,reading,meaning:e.meaning,level:wordLevel(e),id:e.id};
      put(index,e.kanji,word); put(index,reading,word);
      // Only create inflections with a verified conjugation group and single reading.
      if (e.readings.length !== 1) continue;
      const forms = verbForms(reading,e.type);
      const variants = [];
      if (forms) {
        for (const answers of Object.values(forms.forms)) variants.push(...answers);
        variants.push(forms.masuStem+'たい',forms.masuStem+'たかった',forms.masuStem+'たいです',forms.masuStem+'たかったです',forms.masuStem+'に');
        for (const te of forms.forms.te) variants.push(te+'います',te+'いました',te+'いる',te+'いません',te+'ください');
      } else if (e.practice_kind === 'i-adjective' && reading.endsWith('い')) {
        const stem = reading === 'いい' ? 'よ' : reading.slice(0,-1);
        variants.push(...['かった','くない','くなかった','くて','く','かったです','くないです','くなかったです'].map(s=>stem+s));
      }
      for (const form of variants) {
        const inflected = {...word,reading:form};
        put(index,form,inflected);
        const ending = e.kanji.match(/[ぁ-ゖー]+$/u)?.[0];
        if (ending && reading.endsWith(ending)) {
          const stem = reading.slice(0,-ending.length);
          if (stem && form.startsWith(stem)) put(index,e.kanji.slice(0,-ending.length)+form.slice(stem.length),inflected);
        }
        if (e.kanji === '来る' && /^[きこく]/u.test(form)) put(index,'来'+form.slice(1),inflected);
      }
    }
  }
  // Curated level and gloss take precedence over broad list labels.
  for (const [key,values] of supplemental) index.set(key,values);
  return index;
}

export function legacyTokens(text, refs, index) {
  const authored = new Map();
  for (const w of refs || []) {
    if (!w.text || !w.meaning) continue;
    const matching = index.get(kana(w.text)) || [];
    const known = matching.find(e=>e.written===w.written && e.reading===w.reading);
    const extra = matching.find(e=>isAboveN5(e.level));
    put(authored,w.text,{written:w.written,reading:w.reading,meaning:w.meaning,level:extra?.level || known?.level || 'Unknown',id:w.id});
  }
  const lookup = surface => authored.get(kana(surface)) || index.get(kana(surface));
  const result=[];
  // Existing texts use pedagogical spaces. Do not guess arbitrary substrings.
  for (const m of text.matchAll(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々ー]+|[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々ー]+/gu)) {
    const run=m[0];
    if (!japanese.test(run) || suffixes.has(run)) { result.push({text:run}); continue; }
    const whole=lookup(run);
    if (whole) {result.push({text:run,entries:whole});continue;}
    let found=false;
    // Strip only a known particle or grammatical ending, not arbitrary Japanese substrings.
    for (let i=run.length-1;i>0;i--) {
      const tail=run.slice(i), head=run.slice(0,i);
      if (!suffixes.has(tail)) continue;
      const candidates=lookup(head);
      if (!candidates) continue;
      result.push({text:head,entries:candidates},{text:tail});found=true;break;
    }
    if (!found) result.push({text:run,entries:[]});
  }
  return result;
}

export function buildPassages(bank, entries, index=dictionaryIndex(entries)) {
  const lessons=originals.map(p=>({...p,source:'Original',tokens:authoredTokens(p.text),questions:p.questions.map(([prompt,choices,correct,explanation],i)=>({id:`${p.id}:${i+1}`,prompt,choices,correct,explanation}))}));
  const questions=new Map();
  for (const q of bank.items || []) {
    if (q.type !== 'reading-text' || !q.passage) continue;
    if (!questions.has(q.passage)) questions.set(q.passage,[]);
    questions.get(q.passage).push(q);
  }
  const existing=(bank.passages || []).filter(p=>Object.hasOwn(legacyEnglish,p.id) && questions.has(p.id)).map((p,i)=>({
    id:p.id,title:`Practice text ${i+1}`,source:'Existing comprehension',grammar:'N5 / N5+ comprehension',
    tokens:legacyTokens(p.text,p.words,index),translation:legacyEnglish[p.id],questions:questions.get(p.id)
  }));
  return [...lessons,...existing];
}

export function loadStudy(storage) {
  const fresh={version:1,last:null,size:24,furigana:true,progress:Object.create(null)};
  try {
    const data=JSON.parse(storage.getItem(READING_KEY));
    if (data?.version!==1) return fresh;
    fresh.last=typeof data.last==='string'?data.last:null;
    fresh.size=[20,24,28,32,36].includes(data.size)?data.size:24;
    fresh.furigana=typeof data.furigana==='boolean'?data.furigana:true;
    for (const [id,value] of Object.entries(data.progress || {})) {
      if (!value || typeof value!=='object') continue;
      const answers=Object.create(null);
      for (const [qid,answer] of Object.entries(value.answers || {})) if (Number.isInteger(answer) && answer>=0 && answer<4) answers[qid]=answer;
      fresh.progress[id]={answers,visited:value.visited===true};
    }
  } catch { /* A malformed or unavailable store must not block reading. */ }
  return fresh;
}
export function saveStudy(state,storage) {
  try {storage.setItem(READING_KEY,JSON.stringify(state));return true;} catch {return false;}
}
export function passageProgress(passage,state) {
  const record=state.progress[passage.id];
  const answered=passage.questions.filter(q=>Number.isInteger(record?.answers[q.id]) && record.answers[q.id]>=0 && record.answers[q.id]<q.choices.length);
  return {visited:record?.visited===true,answered:answered.length,total:passage.questions.length,correct:answered.filter(q=>record.answers[q.id]===q.correct).length,complete:passage.questions.length>0 && answered.length===passage.questions.length};
}
