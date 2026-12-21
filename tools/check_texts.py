"""Finds texts of the app that are missing in a language, or that nobody uses anymore. Run it from anywhere."""
import glob, json, os, re, sys

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'DeckApp'))
read = lambda file: open(file, encoding='utf-8').read()
sources = {file: read(file) for file in glob.glob('*.cs') + glob.glob('editor/*.js')}
used = set()
for text in sources.values():
    for m in re.finditer(r"\bt\('((?:[^'\\]|\\.)*)'\)|\bT\(\"((?:[^\"\\]|\\.)*)\"|\bt`([^`]*)`", text):
        if m[3] is not None:
            numbers = iter(range(9))
            used.add(re.sub(r'\$\{(?:[^{}]|\{[^}]*\})*\}', lambda _: '{%d}' % next(numbers), m[3]))
        else:
            used.add((m[1] or m[2] or '').replace("\\'", "'").replace('\\n', '\n').replace('\\\\', '\\'))
used -= {'', 'Text with {0}'}  # the second one is an example in a comment
everything = ''.join(sources.values()) + ''.join(map(read, glob.glob('editor/keys/*.js')))
languages = {os.path.basename(file)[:-5]: json.loads(read(file)) for file in sorted(glob.glob('editor/languages/*.json'))}
holes = lambda text: sorted(re.findall(r'\{\d\}', text))
bad = False
for name, texts in languages.items():
    problems = [('missing', t) for t in sorted((used | set(languages['en'])) - set(texts))]
    problems += [('empty', t) for t, v in texts.items() if not v.strip()]
    problems += [('other placeholders', t) for t, v in texts.items() if holes(t) != holes(v)]
    problems += [('unused', t) for t in texts if t not in used and t.split('{')[0].strip()[:25] not in everything]
    for kind, text in problems: print(f'{name}: {kind}: {text}')
    bad |= bool(problems)
print(f'{len(languages)} languages, {len(used)} texts', 'with problems' if bad else 'fine')
sys.exit(bad)
