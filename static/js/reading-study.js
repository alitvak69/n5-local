import { getJSON } from './api.js';
import { rubyText } from './furigana-core.js';
import { escapeHTML as esc } from './ui.js';

const KEY = 'n5.reading-study.v1';
const path = '/jlpt/n5/reading-study';
const url = passage => path + '?id=' + encodeURIComponent(passage.id);
const sizes = [20, 24, 28, 32, 36];

export function loadStudy(passages, storage) {
  let saved;
  try { saved = JSON.parse((storage || localStorage).getItem(KEY)); }
  catch { /* Study is also available with storage disabled. */ }
  const progress = Object.create(null);
  for (const p of passages) {
    const record = saved?.progress?.[p.id];
    if (!record || saved.version !== 1) continue;
    progress[p.id] = { visited: record.visited === true, answers: {} };
    for (const q of p.questions) {
      const index = record.answers?.[q.id];
      if (Number.isInteger(index) && index >= 0 && index < q.choices.length) progress[p.id].answers[q.id] = index;
    }
  }
  return {
    version: 1, progress, last: saved?.last, furigana: saved?.furigana !== false,
    size: sizes.includes(saved?.size) ? saved.size : 24,
  };
}

export function score(passage, answers) {
  const answered = passage.questions.filter(q => q.id in answers);
  return {
    done: answered.length === passage.questions.length,
    correct: answered.filter(q => answers[q.id] === q.correct).length,
    answered: answered.length,
  };
}

function library(passages, state) {
  const last = passages.find(p => p.id === state.last);
  const done = passages.filter(p => score(p, state.progress[p.id]?.answers || {}).done).length;
  const section = (title, list) => `<h2>${title} · ${list.length}</h2><div class="study-list">
    ${list.map(p => {
      const result = score(p, state.progress[p.id]?.answers || {});
      const status = result.done ? '✓ ' + result.correct + '/' + p.questions.length
        : state.progress[p.id]?.visited ? 'Начато' : '→';
      return `<a href="${url(p)}"><span lang="en">${esc(p.title)}</span><small>${status}</small></a>`;
    }).join('')}</div>`;
  return `<h1>Чтение с вопросами</h1><p>Пройдено ${done} из ${passages.length}</p>
    <progress max="${passages.length}" value="${done}" aria-label="Пройдено текстов"></progress>
    ${last ? `<p><a class="primary" href="${url(last)}">Продолжить · ${esc(last.title)}</a></p>` : ''}
    ${section('Новые истории', passages.filter(p => p.id.startsWith('original:')))}
    ${section('Из пробника', passages.filter(p => !p.id.startsWith('original:')))}`;
}

export function studyRuby(text, reading) {
  // Numeric counters have a single contextual reading, including sound changes.
  if (/^[０-９]+[一-龥]+$/u.test(text)) {
    return `<ruby>${esc(text)}<rt>${esc(reading)}</rt></ruby>`;
  }
  return rubyText(text, reading);
}

function reader(p, previous, next, glossary) {
  const text = p.tokens.map((token, i) => {
    const word = glossary[token];
    return word ? `<button data-level="${esc(word.priority)}" data-token="${i}">${studyRuby(token, word.reading)}</button>` : esc(token);
  }).join('');
  return `<a href="${path}">← Все тексты</a><h1 lang="en">${esc(p.title)}</h1>
    <div class="study-tools">
      <button data-ruby>Фуригана</button>
      <button data-size="-1" aria-label="Уменьшить шрифт">A−</button>
      <output></output>
      <button data-size="1" aria-label="Увеличить шрифт">A+</button>
    </div>
    ${p.grammar ? `<p lang="ja">${esc(p.grammar)}</p>` : ''}
    <p>Нажмите на подчёркнутое слово, чтобы узнать его значение. Сплошная линия — N5 Core, слова из аудиозаписей.</p>
    <article data-furigana="off" lang="ja">${text}</article>
    <details><summary>Перевод на английский</summary><p lang="en">${esc(p.english)}</p></details>
    <h2>Проверьте себя</h2>
    ${p.questions.map((q, i) => `<section data-question="${i}">
      <h3 lang="ja">${i + 1}. ${esc(q.prompt)}</h3>
      ${q.choices.map((choice, j) => `<button data-choice="${j}" lang="ja">${esc(choice)}</button>`).join('')}
      <p role="status"></p></section>`).join('')}
    <p data-score></p><button class="secondary" data-retry>Ответить заново</button>
    <div class="study-tools">
      ${previous ? `<a href="${url(previous)}">← Назад</a>` : `<a href="${path}">Все тексты</a>`}
      ${next ? `<a class="primary" href="${url(next)}">Следующий →</a>` : ''}</div>
    <dialog class="practice-dialog" aria-labelledby="study-term"></dialog>`;
}

export async function mountReadingStudy(root, signal) {
  const { passages, glossary } = await getJSON('/api/reading-study', signal);
  if (signal.aborted) return;
  const state = loadStudy(passages);
  const id = new URLSearchParams(location.search).get('id');
  const index = passages.findIndex(p => p.id === id);
  const p = passages[index];
  const view = document.createElement('div');
  view.className = 'reading-study';
  root.replaceChildren(view);
  if (!p) {
    view.innerHTML = library(passages, state);
    return;
  }
  state.last = p.id;
  const record = state.progress[p.id] ||= { answers: {} };
  record.visited = true;
  view.innerHTML = reader(p, passages[index - 1], passages[index + 1], glossary) + '<p role="alert"></p>';
  function update() {
    const ruby = view.querySelector('[data-ruby]');
    ruby.setAttribute('aria-pressed', state.furigana);
    view.classList.toggle('hide-readings', !state.furigana);
    view.dataset.font = state.size;
    view.querySelector('output').textContent = state.size + ' px';
    for (const button of view.querySelectorAll('[data-size]')) {
      button.disabled = !sizes[sizes.indexOf(state.size) + Number(button.dataset.size)];
    }
    view.querySelectorAll('[data-question]').forEach((section, i) => {
      const q = p.questions[i], selected = record.answers[q.id];
      const correct = selected === q.correct;
      section.querySelectorAll('button').forEach((button, j) => {
        button.setAttribute('aria-pressed', j === selected);
        button.classList.toggle('wrong', selected === j && !correct);
      });
      section.querySelector('p').textContent = selected == null ? '' :
        correct ? 'Верно! ' + (q.explanation || '') : 'Попробуйте ещё раз.';
    });
    const result = score(p, record.answers);
    view.querySelector('[data-retry]').disabled = !result.answered;
    view.querySelector('[data-score]').textContent = result.done ?
      `Верно ${result.correct} из ${p.questions.length}` : '';
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch { view.querySelector('[role=alert]').textContent = 'Не удалось сохранить прогресс на устройстве.'; }
  }
  const dialog = view.querySelector('dialog');
  signal.addEventListener('abort', () => dialog.close(), { once: true });
  view.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const data = button.dataset;
    if ('token' in data) {
      const text = p.tokens[data.token], word = glossary[text];
      dialog.innerHTML = `<div class="practice-header"><h2 id="study-term" lang="ja">${esc(text)}</h2>
        <button class="practice-close" aria-label="Закрыть">×</button></div>
        <p lang="ja">${esc(word.reading)}${word.lemma === text ? '' : ' · ' + esc(word.lemma)}</p>
        <p lang="en">${esc(word.meaning)}</p><small>${esc(word.priority)}</small>
        <p><a href="/jlpt/n5/vocabulary/complete?q=${encodeURIComponent(word.lemma)}">Поиск в словаре →</a></p>`;
      dialog.showModal();
      return;
    }
    if (button.closest('dialog')) return dialog.close();
    if ('retry' in data) record.answers = {};
    if ('ruby' in data) state.furigana = !state.furigana;
    if (data.size) state.size = sizes[sizes.indexOf(state.size) + Number(data.size)];
    if ('choice' in data) {
      const q = p.questions[button.closest('section').dataset.question];
      record.answers[q.id] = Number(data.choice);
    }
    update();
  });
  update();
}
