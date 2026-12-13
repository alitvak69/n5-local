import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { originals, legacyEnglish } from '../static/js/reading-study-content.js';
import { READING_KEY, authoredTokens, dictionaryIndex, legacyTokens, buildPassages, loadStudy, saveStudy, passageProgress } from '../static/js/reading-study-core.js';
import { studyTextHTML } from '../static/js/reading-study.js';

const entries=[
 {id:1,kanji:'食べる',readings:[{kana:'たべる'}],meaning:'eat',type:'Ichidan',source_url:'https://www.llanai.com/jlpt/n5/vocabulary/verbs'},
 {id:2,kanji:'図書館',readings:[{kana:'としょかん'}],meaning:'library',source_url:'https://www.llanai.com/jlpt/n5/vocabulary/nouns'},
 {id:3,kanji:'生',readings:[{kana:'せい'},{kana:'なま'}],meaning:'life; raw'},
 {id:4,kanji:'帰る',readings:[{kana:'かえる'}],meaning:'return',type:'Godan',source_url:'https://www.llanai.com/jlpt/n5/vocabulary/verbs'},
 {id:5,kanji:'交差点',readings:[{kana:'こうさてん'}],meaning:'crossing',source_url:'https://www.llanai.com/jlpt/n5/vocabulary/nouns'},
];
const bank={passages:[{id:'reading:library',text:'としょかん\n日曜日：休み',translation:'Russian'},{id:'text:trip',text:'［Ａ］',translation:'Russian'}],items:[{id:'mock:1',type:'reading-text',passage:'reading:library',prompt:'いつ休みですか。',choices:['日曜日','月曜日','火曜日','水曜日'],correct:0,explanation:'Sunday'},{id:'mock:2',type:'text-grammar',passage:'text:trip'}]};
const mockStorage = (seed={})=>{const data=new Map(Object.entries(seed));return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};};

test('10 originals, unique stable IDs, full translations and 20 valid questions',()=>{
 assert.equal(originals.length,10);assert.equal(new Set(originals.map(p=>p.id)).size,10);
 assert.equal(Object.keys(legacyEnglish).length,38);
 let above=0;
 for (const p of originals) {
  const tokens=authoredTokens(p.text);assert.ok(p.translation && p.grammar);assert.ok(tokens.filter(t=>t.entries).length>=10);assert.equal(p.questions.length,2);
  assert.equal(tokens.map(t=>t.text).join(''),p.text.replace(/\[\[([^|]+)\|[^\]]+\]\]/gu,'$1'));
  for(const t of tokens) for(const e of t.entries||[]) if(/^N[1-4]$/.test(e.level)) above++;
  for(const [prompt,choices,correct,explanation] of p.questions){assert.ok(prompt&&explanation);assert.ok(correct>=0&&correct<choices.length);assert.equal(new Set(choices).size,choices.length);}
 }
 assert.ok(above>0);assert.throws(()=>authoredTokens('[[broken]]'));
});
test('legacy lookup uses local dictionary, inflections and N5+ supplement; unresolved words are unknown',()=>{
 const index=dictionaryIndex(entries);
 const text='図書館で たべました。交差点を 帰ります。未知語';
 const tokens=legacyTokens(text,[],index);
 assert.equal(tokens.map(t=>t.text).join(''),text);
 assert.equal(tokens.find(t=>t.text==='図書館').entries[0].meaning,'library');
 assert.equal(tokens.find(t=>t.text==='たべました').entries[0].written,'食べる');
 assert.equal(tokens.find(t=>t.text==='交差点').entries[0].level,'N4');
 assert.equal(tokens.find(t=>t.text==='帰ります').entries[0].reading,'かえります');
 assert.deepEqual(tokens.find(t=>t.text==='未知語').entries,[]);
 assert.equal(index.get('生').length,2);
});
test('authored references win and original source stays unchanged',()=>{
 const index=dictionaryIndex(entries);
 const tokens=legacyTokens('生です。',[{id:3,text:'生',written:'生',reading:'なま',meaning:'raw'}],index);
 assert.equal(tokens[0].entries[0].reading,'なま');
 const snapshot=JSON.stringify(bank);const passages=buildPassages(bank,entries);
 assert.equal(passages.length,11);assert.ok(passages.at(-1).translation.startsWith('Library'));assert.equal(JSON.stringify(bank),snapshot);assert.ok(!passages.some(p=>p.id==='text:trip'));
});
test('optional ruby, level markers, ambiguity and escaping',()=>{
 const tokens=authoredTokens('[[交差点|こうさてん|intersection|N4]] <script>');
 const on=studyTextHTML(tokens,true),off=studyTextHTML(tokens,false);
 assert.match(on,/<rt>こうさてん<\/rt>/);assert.match(on,/rs-above/);assert.doesNotMatch(off,/<ruby>/);assert.match(on,/&lt;script&gt;/);
 const ambiguous=legacyTokens('生',[],dictionaryIndex(entries));assert.doesNotMatch(studyTextHTML(ambiguous,true),/<ruby>/);
 assert.match(studyTextHTML([{text:'不明',entries:[]}],true),/rs-unknown/);
});
test('progress resumes, preferences survive, exam data is untouched, storage errors handled',()=>{
 const storage=mockStorage({'n5.mock.v1':'existing exam'}),state=loadStudy(storage);
 const p=buildPassages(bank,entries)[0];state.last=p.id;state.size=32;state.furigana=false;
 state.progress[p.id]={visited:true,answers:{[p.questions[0].id]:p.questions[0].correct,[p.questions[1].id]:1}};
 assert.equal(saveStudy(state,storage),true);const restored=loadStudy(storage);
 assert.equal(restored.last,p.id);assert.equal(restored.size,32);assert.equal(restored.furigana,false);assert.equal(passageProgress(p,restored).complete,true);
 assert.equal(storage.getItem('n5.mock.v1'),'existing exam');assert.equal(loadStudy(mockStorage({[READING_KEY]:'bad json'})).size,24);
 assert.equal(saveStudy(state,{setItem(){throw Error('quota');}}),false);
 restored.progress[p.id].answers[p.questions[1].id]=99;assert.equal(passageProgress(p,restored).complete,false);
});
const mockPath=new URL('../data/mock-exam.json',import.meta.url);
const vocabPath=new URL('../data/vocabulary.json',import.meta.url);
test('real bank: all 38 comprehension passages available; grammar blanks excluded', {skip:!existsSync(mockPath)||!existsSync(vocabPath)},()=>{
 const fullBank=JSON.parse(readFileSync(mockPath,'utf8'));
 const vocabulary=JSON.parse(readFileSync(vocabPath,'utf8')).words.map(w=>({id:w.id,kanji:w.kanji,readings:w.readings,meaning:w.meanings.en.join('; '),type:w.verb_type,source_url:w.sources[0]}));
 const available=buildPassages(fullBank,vocabulary);
 const comprehension=new Set(fullBank.items.filter(q=>q.type==='reading-text').map(q=>q.passage));
 assert.equal(available.length,10+comprehension.size);
 for (const id of comprehension) assert.ok(available.some(p=>p.id===id));
 for (const p of available) assert.ok(p.questions.length&&p.translation&&p.tokens.length);
});
