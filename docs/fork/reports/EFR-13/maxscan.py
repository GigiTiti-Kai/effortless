"""Which typed prompts in the surviving transcripts would meet the proposed max criteria (proxies), and what share of the
main chats' requests their turns carry. Counts only; prints no prompt text unless --show <bucket> is given."""
import collections, json, os, re, sys

ROOT = os.path.expanduser('~/.claude/projects')
SINCE = '2026-11-15'
SHOW = sys.argv[2] if len(sys.argv) > 2 and sys.argv[1] == '--show' else None

EXPLICIT = re.compile(r'ultrathink|限界まで|徹底的に|最大限|全力で|最高の(?:精度|品質)|じっくり|深く考え|think (?:really )?hard|think deeply|as thorough as|maximum effort|max effort|最大(?:の)?effort|effort.{0,6}max', re.I)
HARD_DOMAIN = re.compile(r'セキュリティ|脆弱性|security|vulnerab|証明|prove|proof|数学|定理|並行|競合状態|race condition|deadlock|根本原因|root cause|アーキテクチャ全体|全体設計|移行|migration|暗号|crypto|形式検証', re.I)
AUTONOMOUS = re.compile(r'Work board task|Do not stop until|最後まで|止まらず|任せる|寝て(?:る|いる)間|自律|放置|ultracode|deep-research|deep research|一通り全部|全部やって', re.I)
RETRY = re.compile(r'まだ直(?:ら|って)ない|直ってない|また(?:同じ|落ち|失敗|壊れ)|再発|何度(?:も|やって)|[23３]回目|still (?:broken|failing|fails|not)|again (?:fail|broke)|doesn.t work|not fixed', re.I)
BOARD = re.compile(r'Work board task')


def text_of(d):
    c = (d.get('message') or {}).get('content')
    if isinstance(c, str):
        return c
    return ' '.join(b.get('text', '') for b in c if isinstance(b, dict) and b.get('type') == 'text') if isinstance(c, list) else ''


def scan(root):
    """One entry per typed prompt, with the requests of its own turn only. A turn ends at its turn_duration row: requests
    after it belong to a turn nobody typed (a task notice, a queued command) and are counted apart, never added to the
    prompt before. Returns the prompts and the number of main requests in turns nobody typed."""
    turns, scripted, untyped = [], set(), collections.Counter()
    for folder, _dirs, files in os.walk(root):
        if os.path.basename(folder) == 'subagents':
            continue
        for name in sorted(files):
            if not name.endswith('.jsonl'):
                continue
            prev_effort = None
            cur = None
            with open(os.path.join(folder, name), encoding='utf-8', errors='replace') as f:
                for line in f:
                    try:
                        d = json.loads(line)
                    except ValueError:
                        continue
                    ts = str(d.get('timestamp', ''))
                    if d.get('type') == 'api-request' and d.get('querySource') == 'sdk':
                        scripted.add(name)
                    if ts[:10] < SINCE:
                        continue
                    if d.get('type') == 'user' and (d.get('origin') or {}).get('kind') == 'human' and d.get('promptSource') == 'typed':
                        if cur:
                            prev_effort = cur['first'] or prev_effort
                        t = text_of(d)
                        cur = {'file': name, 'text': t, 'len': len(t), 'reqs': [], 'first': None, 'prev': prev_effort, 'ms': 0}
                        turns.append(cur)
                    elif d.get('type') == 'api-request':
                        p = d.get('params') or {}
                        e = (p.get('output_config') or {}).get('effort') or 'none'
                        if cur is None:
                            untyped[name] += 1
                        else:
                            cur['reqs'].append((p.get('model', '?'), e))
                            cur['first'] = cur['first'] or e
                    elif d.get('type') == 'system' and d.get('subtype') == 'turn_duration' and cur is not None:
                        cur['ms'] += d.get('durationMs') or 0
                        prev_effort = cur['first'] or prev_effort
                        cur = None
    return [t for t in turns if t['file'] not in scripted], sum(n for f, n in untyped.items() if f not in scripted)


def self_test():
    """The case a review found: a typed prompt's turn of 1 request, closed, then a turn a notice started with 59."""
    import tempfile
    with tempfile.TemporaryDirectory() as root:
        os.makedirs(os.path.join(root, 'p'))
        rows = [{'type': 'user', 'timestamp': '2026-12-01T00:00:00Z', 'origin': {'kind': 'human'}, 'promptSource': 'typed', 'message': {'content': 'fix it'}},
                {'type': 'api-request', 'timestamp': '2026-12-01T00:00:01Z', 'params': {'model': 'm', 'output_config': {'effort': 'high'}}},
                {'type': 'system', 'subtype': 'turn_duration', 'durationMs': 1000, 'timestamp': '2026-12-01T00:00:02Z'},
                {'type': 'user', 'timestamp': '2026-12-01T00:00:03Z', 'origin': {'kind': 'task-notification'}, 'message': {'content': 'done'}}]
        rows += [{'type': 'api-request', 'timestamp': '2026-12-01T00:00:04Z', 'params': {'model': 'm', 'output_config': {'effort': 'high'}}}] * 59
        with open(os.path.join(root, 'p', 's.jsonl'), 'w') as f:
            f.write('\n'.join(json.dumps(r) for r in rows) + '\n')
        turns, untyped = scan(root)
        assert [len(t['reqs']) for t in turns] == [1] and untyped == 59, (turns, untyped)
    print('self-test ok')


if len(sys.argv) > 1 and sys.argv[1] == '--self-test':
    self_test()
    sys.exit(0)
turns, untyped_req = scan(ROOT)
total_req = sum(len(t['reqs']) for t in turns)
buckets = collections.OrderedDict()
for t in turns:
    s = t['text']
    t['explicit'] = bool(EXPLICIT.search(s))
    t['board'] = bool(BOARD.search(s))
    t['auto_hard'] = bool(AUTONOMOUS.search(s)) and bool(HARD_DOMAIN.search(s))
    t['retry_after_xhigh'] = bool(RETRY.search(s)) and t['prev'] in ('xhigh', 'max')
    t['retry_any'] = bool(RETRY.search(s))
    t['long'] = len(t['reqs']) >= 60
    t['any'] = t['explicit'] or t['auto_hard'] or t['retry_after_xhigh']
    t['xhigh_first'] = t['first'] == 'xhigh'
    t['big_high'] = t['first'] == 'high' and len(t['reqs']) >= 30
    t['review_set'] = t['xhigh_first'] or t['long'] or t['big_high']

print(f'typed prompts {len(turns)}, their turns carry {total_req} main requests; turns nobody typed carry {untyped_req} more (since {SINCE}; transcripts kept 7 days)')
fe = collections.Counter(t['first'] for t in turns)
print('first request effort of the turn:', dict(fe))
for k in ('explicit', 'board', 'auto_hard', 'retry_any', 'retry_after_xhigh', 'long', 'any', 'xhigh_first', 'big_high', 'review_set'):
    sel = [t for t in turns if t[k]]
    req = sum(len(t['reqs']) for t in sel)
    eff = collections.Counter(t['first'] for t in sel)
    hours = sum(t['ms'] for t in sel) / 3.6e6
    print(f'{k:18} prompts {len(sel):4} ({len(sel) / len(turns):6.1%})  requests {req:5} ({req / total_req:6.1%})  turn hours {hours:6.1f}  first effort {dict(eff)}')
sel = [t for t in turns if t['board']]
print('board prompts that are also auto_hard:', sum(t['auto_hard'] for t in sel), 'of', len(sel))
lens = sorted(len(t['reqs']) for t in turns)
print('requests per turn: median', lens[len(lens) // 2], 'p90', lens[int(len(lens) * 0.9)], 'max', lens[-1])
if SHOW:
    for t in turns:
        if t[SHOW]:
            print('---', t['first'], len(t['reqs']), 'reqs |', re.sub(r'\s+', ' ', t['text'])[:160])

if len(sys.argv) > 1 and sys.argv[1] == '--follow':
    keys = sys.argv[2:]
    for k in keys:
        idx = [i for i, t in enumerate(turns) if k in t['text'][:300]]
        for i in idx[:1]:
            f = turns[i]['file']
            rest = [t for t in turns[i:] if t['file'] == f]
            print(k[:20], 'turn reqs', len(turns[i]['reqs']), '| this and later turns in the chat:', len(rest), 'turns', sum(len(t['reqs']) for t in rest), 'reqs')
