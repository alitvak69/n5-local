import { getJSON, trainingWords } from './api.js';
import { escapeHTML as esc } from './ui.js';
import { rubyText } from './furigana-core.js';
import { buildPassages, dictionaryIndex, isAboveN5, loadStudy, saveStudy, passageProgress } from './reading-study-core.js';

const label = level => level === 'Unknown' ? 'Level unknown' : level === 'Name' ? 'Proper name' : `${level} (estimated)`;
const normalize = value => value.normalize('NFKC').replace(/[ァ-ヶ]/gu,c=>String.fromCharCode(c.charCodeAt(0)-96));

export function studyTextHTML(tokens, furigana) {
  return tokens.map((token,i)=>{
    if (!token.entries) return esc(token.text);
    const readings=[...new Set(token.entries.map(e=>e.reading).filter(Boolean))];
    const body=furigana && readings.length===1 ? rubyText(token.text,readings[0]) : esc(token.text);
    const above=token.entries.some(e=>isAboveN5(e.level));
    const unknown=!token.entries.length || token.entries.every(e=>e.level==='Unknown');
    return `<button type="button" class="rs-word${above?' rs-above':unknown?' rs-unknown':''}" data-rs-word="${i}" aria-label="${esc(token.text)} — dictionary${above?', includes above N5':''}${unknown?', level unknown':''}">${body}</button>`;
  }).join('');
}

function entryHTML(entry) {
  return `<li><strong lang="ja">${esc(entry.written)}</strong> <span lang="ja">${esc(entry.reading)}</span> <span class="${isAboveN5(entry.level)?'rs-level-above':''}">${esc(label(entry.level))}</span><p lang="en">${esc(entry.meaning)}</p></li>`;
}

export async function mountReadingStudy(root, signal) {
  root.innerHTML='<p class="loading">Opening reading study…</p>';
  const [bank, words] = await Promise.all([getJSON('/api/mock-exam',signal),trainingWords()]);
  if (signal.aborted) return;
  const index=dictionaryIndex(words.entries || []);
  const passages=buildPassages(bank,words.entries || [],index);
  const state=loadStudy({getItem:key=>window.localStorage.getItem(key)});
  const storage={setItem:(key,value)=>window.localStorage.setItem(key,value)};
  let current=Math.max(0,passages.findIndex(p=>p.id===state.last));
  let translation=false, saveFailed=false;
  const persist=()=>{saveFailed=!saveStudy(state,storage);const status=root.querySelector('[data-rs-storage]');if(status) status.textContent=saveFailed?'Progress could not be saved on this device.':'';};
  function visit() {
    const passage=passages[current];
    state.last=passage.id;
    state.progress[passage.id] ||= {visited:true,answers:Object.create(null)};
    state.progress[passage.id].visited=true;
    persist();
  }
  function render(focus=false) {
    const passage=passages[current], record=state.progress[passage.id];
    const done=passages.filter(p=>passageProgress(p,state).complete).length;
    const progress=passageProgress(passage,state);
    root.innerHTML=`<section class="reading-study" data-furigana="off" lang="en" aria-labelledby="rs-heading">
      <h1 id="rs-heading" tabindex="-1">Reading study · N5</h1>
      <p>Offline practice — no timer or effect on exam scores. ${done} of ${passages.length} completed.</p>
      <div class="rs-controls"><label for="rs-passage">Passage</label><select id="rs-passage">${passages.map((p,i)=>`<option value="${i}" ${i===current?'selected':''}>${passageProgress(p,state).complete?'✓ ':''}${esc(p.title)} · ${esc(p.source)}</option>`).join('')}</select>
      <div class="rs-actions"><button type="button" class="secondary" data-rs-action="prev" ${current===0?'disabled':''}>← Previous</button><button type="button" class="secondary" data-rs-action="next" ${current===passages.length-1?'disabled':''}>Next →</button></div>
      <div class="rs-actions"><label class="rs-toggle"><input type="checkbox" id="rs-furigana" ${state.furigana?'checked':''}> Furigana</label><label for="rs-size">Text size</label><select id="rs-size">${[20,24,28,32,36].map(n=>`<option value="${n}" ${state.size===n?'selected':''}>${n} px</option>`).join('')}</select><button type="button" class="secondary" data-rs-action="dictionary">Dictionary</button></div></div>
      <h2>${esc(passage.title)}</h2><p class="rs-meta">${esc(passage.grammar)} · ${esc(passage.source)}</p>
      <p class="rs-legend">Tap a word for its meaning. <span class="rs-level-above">Dotted orange: above N5</span> · Grey dotted: level/word unknown. Levels are estimates.</p>
      <div class="rs-passage rs-size-${state.size}" lang="ja">${studyTextHTML(passage.tokens,state.furigana)}</div>
      <button type="button" class="secondary" data-rs-action="translation" aria-expanded="${translation}" aria-controls="rs-translation">${translation?'Hide':'Show'} English translation</button>
      <p id="rs-translation" ${translation?'':'hidden'}>${translation?esc(passage.translation):''}</p>
      <section class="rs-questions"><h2>Comprehension</h2><p>${progress.answered}/${progress.total} answered · ${progress.correct} correct${progress.complete?' · Completed':''}</p>
      ${passage.questions.map((q,i)=>{const answer=record.answers[q.id], answered=Number.isInteger(answer)&&answer>=0&&answer<q.choices.length;
        return `<fieldset><legend lang="ja">${i+1}. ${esc(q.prompt)}</legend><div class="rs-choices">${q.choices.map((choice,j)=>`<button type="button" class="secondary rs-choice" data-rs-question="${i}" data-rs-answer="${j}" aria-pressed="${answered&&answer===j}" lang="ja">${esc(choice)}</button>`).join('')}</div><p class="rs-feedback" role="status">${answered?`${answer===q.correct?'Correct.':'Not quite.'} ${esc(q.choices[q.correct])} — ${esc(q.explanation)}`:''}</p></fieldset>`;}).join('')}
      <button type="button" class="secondary" data-rs-action="retry" ${progress.answered?'':'disabled'}>Retry this passage</button></section>
      <p role="status" data-rs-storage>${saveFailed?'Progress could not be saved on this device.':''}</p>
    </section>`;
    if(focus) root.querySelector('#rs-heading')?.focus();
  }
  function move(i) {
    if(!Number.isInteger(i)||i<0||i>=passages.length) return;
    current=i;translation=false;visit();render(true);
  }
  function dictionary(token, trigger) {
    if(root.querySelector('dialog[open]')) return;
    const dialog=document.createElement('dialog');
    dialog.className='practice-dialog rs-dictionary';
    dialog.setAttribute('data-furigana','off');dialog.setAttribute('aria-labelledby','rs-dictionary-title');
    dialog.innerHTML=`<div class="practice-header"><h2 id="rs-dictionary-title">${token?`<span lang="ja">${esc(token.text)}</span> · Dictionary`:'Dictionary'}</h2><button type="button" class="practice-close" aria-label="Close">×</button></div>
      <p>Local N5 vocabulary and a curated N5+ supplement. Unlisted words are not automatically above N5.</p>
      <form><label for="rs-search">Japanese word or reading</label><div class="rs-actions"><input id="rs-search" type="search" lang="ja" autocomplete="off" value="${esc(token?.text || '')}"><button class="secondary" type="submit">Find</button></div></form><div data-rs-results role="status"></div>`;
    const results=dialog.querySelector('[data-rs-results]');
    const show=entries=>{results.innerHTML=entries.length?`<ul class="rs-entries">${entries.map(entryHTML).join('')}</ul>`:'<p>No matching offline entry. Try the dictionary form or kana reading.</p>';};
    const search=()=>{
      const query=normalize(dialog.querySelector('#rs-search').value.trim());
      if(!query) {show([]);return;}
      const exact=index.get(query);
      if(exact?.length) {show(exact);return;}
      const matches=[], seen=new Set();
      for(const [key,entries] of index) {
        if(!key.startsWith(query)) continue;
        for(const entry of entries) {const id=`${entry.written}:${entry.reading}:${entry.meaning}`;if(!seen.has(id)){seen.add(id);matches.push(entry);}}
        if(matches.length>=25) break;
      }
      show(matches.slice(0,25));
    };
    dialog.querySelector('form').addEventListener('submit',e=>{e.preventDefault();search();});
    dialog.querySelector('.practice-close').addEventListener('click',()=>dialog.close());
    const abort=()=>dialog.close();
    signal.addEventListener('abort',abort,{once:true});
    dialog.addEventListener('close',()=>{signal.removeEventListener('abort',abort);dialog.remove();if(trigger.isConnected)trigger.focus({preventScroll:true});},{once:true});
    root.append(dialog);dialog.showModal();
    if(token) show(token.entries || []);else dialog.querySelector('#rs-search').focus();
  }
  root.addEventListener('change',event=>{
    if(event.target.id==='rs-passage') move(Number(event.target.value));
    if(event.target.id==='rs-furigana'||event.target.id==='rs-size') {
      const id=event.target.id;
      if(id==='rs-furigana') state.furigana=event.target.checked;
      else if([20,24,28,32,36].includes(Number(event.target.value)))state.size=Number(event.target.value);
      persist();render();root.querySelector(`#${id}`)?.focus({preventScroll:true});
    }
  },{signal});
  root.addEventListener('click',event=>{
    const b=event.target.closest('button');if(!b)return;
    const p=passages[current];
    if(b.hasAttribute('data-rs-word')) {const token=p.tokens[Number(b.dataset.rsWord)];if(token?.entries)dictionary(token,b);return;}
    if(b.hasAttribute('data-rs-question')) {
      const qi=Number(b.dataset.rsQuestion),a=Number(b.dataset.rsAnswer),q=p.questions[qi];
      if(!q||!Number.isInteger(a)||a<0||a>=q.choices.length)return;
      state.progress[p.id].answers[q.id]=a;persist();render();root.querySelector(`[data-rs-question="${qi}"][data-rs-answer="${a}"]`)?.focus({preventScroll:true});return;
    }
    switch(b.dataset.rsAction){
      case 'prev':move(current-1);break;
      case 'next':move(current+1);break;
      case 'translation':translation=!translation;render();root.querySelector('[data-rs-action="translation"]')?.focus({preventScroll:true});break;
      case 'dictionary':dictionary(null,b);break;
      case 'retry':state.progress[p.id].answers=Object.create(null);persist();render();root.querySelector('.rs-choice')?.focus({preventScroll:true});break;
    }
  },{signal});
  visit();render();
}
