import json
import unittest
from copy import deepcopy

from n5.reading_study import DATA, EVIDENCE, priority, reading_study
from n5.repository import VocabularyRepository


class ReadingStudyTests(unittest.TestCase):
    def test_coverage_and_exam_isolation(self):
        bank = json.loads((DATA / 'mock-exam.json').read_text(encoding='utf8'))
        original = deepcopy(bank)
        study = reading_study(bank)
        self.assertEqual(bank, original)
        passages = study['passages']
        self.assertEqual(len(passages), 48)
        self.assertEqual(len({p['id'] for p in passages}), 48)
        expected = {i['id']: i for i in bank['items'] if i['type'] == 'reading-text'}
        self.assertEqual({p['id'] for p in passages if not p['id'].startswith('original:')},
                         {q['passage'] for q in expected.values()})
        seen = set()
        for p in passages:
            self.assertTrue(p['english'] and p['tokens'] and p['title'])
            self.assertTrue(any(t in study['glossary'] for t in p['tokens']))
            self.assertEqual(len(p['questions']), 2)
            for q in p['questions']:
                self.assertNotIn(q['id'], seen)
                seen.add(q['id'])
                self.assertIn(q['correct'], range(len(q['choices'])))
                if not p['id'].startswith('original:'):
                    source = expected.pop(q['id'])
                    self.assertEqual(source['passage'], p['id'])
                    self.assertEqual(source['correct'], q['correct'])
        self.assertFalse(expected)
        self.assertIn('original:morning:1', seen)

    def test_exam_evidence_points_to_bundled_segments(self):
        tracks = json.loads((DATA / 'materials/audio/transcripts.json').read_text(encoding='utf8'))['tracks']
        starts = {key.split(':')[1]: {int(segment['start']) for segment in track['segments']}
                  for key, track in tracks.items() if key.startswith('exam:')}
        for term, evidence in EVIDENCE.items():
            for exam, second in evidence['audio'].items():
                self.assertIn(second, starts[exam], term)

    def test_evidence_and_priority_filters(self):
        collections = json.loads((DATA / 'catalog.json').read_text(encoding='utf8'))['collections']
        repo = VocabularyRepository(DATA / 'vocabulary.json', collections)
        self.assertEqual({n for row in EVIDENCE.values() for n in row['lessons']}, set(range(1, 26)))
        audio = {key for row in EVIDENCE.values() for key in row['audio']}
        self.assertEqual(audio, {f.parents[1].name for f in DATA.glob('materials/jlpt/*/audio/*.opus')})
        self.assertEqual(priority('図書館', ['https://example.org/jlpt/n5/test']), 'N5 Extended')
        self.assertEqual(priority('学校'), 'N5 Core')
        self.assertEqual(priority('未登録の語'), 'Unclassified')
        ids = []
        for level in ['N5 Core', 'N5 Extended', 'N4+', 'Unclassified']:
            rows = repo.words({'priority': [level]}, paginate=False)
            self.assertTrue(rows)
            ids.extend(row['id'] for row in rows)
            if level == 'N5 Core':
                counts = [len(row['evidence']['audio']) for row in rows]
                self.assertEqual(counts, sorted(counts, reverse=True))
        self.assertEqual(sorted(ids), sorted(w['id'] for w in repo.training_words()))
