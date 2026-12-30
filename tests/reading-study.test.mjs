import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadStudy, score, studyRuby } from '../static/js/reading-study.js';
import { resolveRoute } from '../static/js/router.js';

const { glossary, passages } = JSON.parse(readFileSync(new URL('../data/reading-study.json', import.meta.url)));
const sample = { id: 'original:morning', questions: [
  { id: 'original:morning:1', choices: ['a','b','c'], correct: 0 },
  { id: 'original:morning:2', choices: ['a','b','c'], correct: 1 },
] };

test('reader has a dedicated route and contextual readings for every kanji token', () => {
  assert.equal(resolveRoute('/jlpt/n5/reading-study', {base:'/jlpt/n5'}).type, 'reading');
  for (const p of passages) {
    for (const token of p.tokens.filter(t => /[一-龥]/u.test(t))) {
      assert.ok(glossary[token], token);
      assert.match(studyRuby(token, glossary[token][0]), /<rt>/, token);
    }
  }
  assert.equal(glossary['帰ります'][0], 'かえります');
  assert.match(studyRuby('１本', 'いっぽん'), /<rt>いっぽん/);
  assert.doesNotMatch(studyRuby('１本','<script>'), /<script>/);
});

test('patch progress resumes by stable question ID and validates answer bounds', () => {
  const saved = {version:1, size:32, furigana:false, last:sample.id, progress:{
    [sample.id]: { visited:true, answers:{'original:morning:1':0, 'original:morning:2':3} },
  }};
  const state = loadStudy([sample], {getItem(key) {
    assert.equal(key, 'n5.reading-study.v1');
    return JSON.stringify(saved);
  }});
  assert.equal(state.size,32);
  assert.equal(state.furigana,false);
  const answers = state.progress[sample.id].answers;
  assert.deepEqual(score(sample, answers), {done:false,correct:1,answered:1});
  answers['original:morning:2'] = 0;
  assert.deepEqual(score(sample, answers), {done:true,correct:1,answered:2});
});

test('malformed and unavailable storage leave study usable', () => {
  for (const getItem of [() => '{', () => {throw Error('denied');}]) {
    assert.equal(loadStudy([sample], {getItem}).size, 24);
  }
});
