"""Read-only study views. No changes to the exam bank or mutable vocabulary."""
import json
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / 'data'
EVIDENCE = json.loads((DATA / 'vocabulary-evidence.json').read_text(encoding='utf8'))
# Editorial suggestions for further study, not official JLPT assignments.
ADVANCED = frozenset('''
交差点 予約 授業 お土産 お知らせ 工事 東口 西口 南口 入口 家賃 会費 市民センター 参加 用意 場所
入場 学生証 家庭料理 材料 必要 会議 無料 営業時間 花見 夕食 水泳 温めて 集まって おすすめ つもり 軽くて 熱
読み物 ラケット エプロン サイズ 経験 残業 出張 専門 修理 珍しい 慣れる 成功 予定 柔道 参る 滑る 減る
握る 限る 焦る 蹴る 罵る 耽る 毟る 嘲る 弄る 軋る 茂る 誹る 詰る 捻る 練る
'''.split())


def priority(term, sources=()):
    evidence = EVIDENCE.get(term, {})
    if evidence.get('audio'):
        return 'N5 Core'
    if evidence.get('lessons') or any('/jlpt/n5/' in url for url in sources):
        return 'N5 Extended'
    return 'N4+' if term in ADVANCED else 'Unclassified'


def reading_study(exam):
    data = json.loads((DATA / 'reading-study.json').read_text(encoding='utf8'))
    questions = {}
    for item in exam['items']:
        if item['type'] == 'reading-text':
            questions.setdefault(item['passage'], []).append({
                key: item[key] for key in ('id', 'prompt', 'choices', 'correct', 'explanation')
            })
    for passage in data['passages']:
        if 'questions' not in passage:
            passage['questions'] = questions[passage['id']]
        else:
            for index, question in enumerate(passage['questions'], 1):
                question['id'] = f"{passage['id']}:{index}"
    words = json.loads((DATA / 'vocabulary.json').read_text(encoding='utf8'))['words']
    levels = {w['kanji']: priority(w['kanji'], w['sources']) for w in words}
    for term, entry in data['glossary'].items():
        lemma = entry[2] if len(entry) > 2 else term
        data['glossary'][term] = dict(reading=entry[0], meaning=entry[1], lemma=lemma,
                                      priority=levels.get(lemma, priority(lemma)))
    return data
