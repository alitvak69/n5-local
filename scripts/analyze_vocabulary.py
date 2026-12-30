"""Offline authoring utility. Match bundled exam transcripts and a private textbook index."""
import argparse
from collections import defaultdict
import hashlib
import json
from pathlib import Path
import re
import sys
import unicodedata

import fugashi

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from n5.audio_transcripts import AudioTranscripts

TAG = fugashi.Tagger()


def lesson_index(folder):
    lessons = defaultdict(set)
    for path in sorted(folder.glob('*.txt')):
        for line in path.read_text(encoding='utf8').splitlines():
            line = unicodedata.normalize('NFKC', line)
            match = re.fullmatch(r'([^\s(\[]+).*?\s+(\d{1,2})', line.strip())
            if not match or not 1 <= int(match[2]) <= 25:
                continue
            term = match[1]
            if term.endswith('ます'):
                term = ''.join(w.feature.orthBase or str(w) for w in TAG(term)
                               if w.feature.pos1 != '助動詞')
            lessons[term].add(int(match[2]))
    return lessons


def recordings():
    materials = ROOT / 'data/materials'
    transcripts = AudioTranscripts(materials / 'audio/transcripts.json')
    hits = defaultdict(dict)
    for path in sorted(materials.glob('jlpt/*/audio/listening.opus')):
        key = path.parents[1].name
        with path.open('rb') as audio:
            digest = hashlib.file_digest(audio, 'sha256').hexdigest()
        track = transcripts.get(f'exam:{key}:recording', digest)
        if not track:
            raise ValueError(f'Missing or mismatched transcript for {key}')
        for segment in track['segments']:
            for token in TAG(segment['text']):
                if token.feature.pos1 not in {'名詞', '動詞', '形容詞', '形状詞', '副詞', '代名詞', '連体詞'}:
                    continue
                term = token.feature.orthBase or str(token)
                if len(term) == 1 and term.isascii():
                    continue
                hits[term].setdefault(key, int(segment['start']))
    return hits


def analyze(index):
    hits, lessons = recordings(), lesson_index(index)
    rows = {}
    words = json.loads((ROOT / 'data/vocabulary.json').read_text())['words']
    spellings = defaultdict(set)
    for word in words:
        for reading in word['readings']:
            spellings[reading['kana']].add(word['kanji'])
    for word in words:
        term = word['kanji']
        readings = {r['kana'] for r in word['readings']}
        # Require a unique matching reading for kana-only index evidence.
        forms = {term} | {r for r in readings if len(spellings[r]) == 1}
        found = sorted(set().union(*(lessons[v] for v in forms if len(v) > 1 or v == term)))
        if hits[term] or found:
            rows[term] = {'audio': hits[term], 'lessons': found}
    return rows


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('index', type=Path)
    args = parser.parse_args()
    rows = analyze(args.index)
    print('{\n' + ',\n'.join('  ' + json.dumps(k, ensure_ascii=False) + ': ' + json.dumps(v)
                             for k, v in sorted(rows.items())) + '\n}')
