"""Executable architecture rules. See docs/architecture/DECISIONS.md for the reasoning behind each rule.

Each test protects one decision that removed a parallel implementation; if a test fails, route the new
code through the canonical module named in the assertion message instead of loosening the rule.
"""
import ast
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

PY_MODULES = sorted(p for p in ROOT.glob('*.py'))


def parse(path: Path) -> ast.Module:
    return ast.parse(path.read_text(encoding='utf-8'), filename=str(path))


def dotted(node: ast.AST) -> str:
    parts = []
    while isinstance(node, ast.Attribute):
        parts.append(node.attr)
        node = node.value
    if isinstance(node, ast.Name):
        parts.append(node.id)
    return '.'.join(reversed(parts))


def imported_names(tree: ast.Module) -> set[str]:
    names = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            names.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module:
            names.add(node.module)
            names.update(f'{node.module}.{alias.name}' for alias in node.names)
    return names


def offenders(rule) -> list[str]:
    found = []
    for path in PY_MODULES:
        for lineno, detail in rule(path, parse(path)):
            found.append(f'{path.name}:{lineno} {detail}')
    return found


class FileReadingRules(unittest.TestCase):
    """ADR-001: tabular.py is the only reader of uploaded spreadsheet bytes."""

    def test_only_tabular_opens_workbooks_or_csv(self):
        forbidden_calls = {'load_workbook', 'openpyxl.load_workbook', 'csv.reader', 'csv.Sniffer'}

        def rule(path, tree):
            if path.name == 'tabular.py':
                return
            for node in ast.walk(tree):
                if isinstance(node, ast.Call) and dotted(node.func) in forbidden_calls:
                    yield node.lineno, dotted(node.func)
            for name in imported_names(tree):
                if name.startswith('msoffcrypto') or name == 'openpyxl.load_workbook':
                    yield 0, f'import {name}'

        self.assertEqual(offenders(rule), [], 'Read uploads via tabular.read_rows / tabular.open_xlsx.')


class NumericPrimitiveRules(unittest.TestCase):
    """ADR-002: half-up rounding, mean/std and subject ordering each have one owner."""

    def test_half_up_rounding_only_in_engine(self):
        # history.py keeps one exact-Decimal average for the composite score (documented in ADR-002).
        allowed = {'engine.py': None, 'history.py': 1}

        def rule(path, tree):
            uses = [n.lineno for n in ast.walk(tree) if isinstance(n, ast.Name) and n.id == 'ROUND_HALF_UP']
            limit = allowed.get(path.name, 0)
            if limit is not None and len(uses) > limit:
                yield uses[0], f'ROUND_HALF_UP used {len(uses)}x'

        self.assertEqual(offenders(rule), [], 'Use engine.rounded(value, digits).')

    def test_no_shadow_helpers(self):
        owners = {'rounded': 'engine.py', 'mean_std': 'engine.py', 'subject_sort_key': 'workbook.py'}
        shadows = {name.lstrip('_') for name in owners}

        def rule(path, tree):
            for node in ast.walk(tree):
                if isinstance(node, ast.FunctionDef):
                    base = node.name.lstrip('_')
                    if base in shadows and owners[base] != path.name:
                        yield node.lineno, f'def {node.name} (owner: {owners[base]})'
                    if node.name in ('_r', '_rounded'):
                        yield node.lineno, f'def {node.name} (use engine.rounded)'

        self.assertEqual(offenders(rule), [])

    def test_subject_order_lookup_only_in_workbook(self):
        def rule(path, tree):
            if path.name == 'workbook.py':
                return
            for node in ast.walk(tree):
                if isinstance(node, ast.Attribute) and node.attr == 'index' and dotted(node.value) == 'SUBJECT_ORDER':
                    yield node.lineno, 'SUBJECT_ORDER.index'

        self.assertEqual(offenders(rule), [], 'Sort subjects with workbook.subject_sort_key.')


class LayeringRules(unittest.TestCase):
    """ADR-003: one persistence module, and an explicit, acyclic dependency table."""

    # module -> internal modules it may import. Adding a module or an edge is an architecture
    # decision: update ARCHITECTURE.md and this table together.
    ALLOWED_IMPORTS = {
        'tabular': set(),
        'exporter': set(),
        's3_store': set(),
        'workbook': {'tabular'},
        'engine': {'workbook'},
        'history': {'engine'},
        'class_brief': {'engine', 'workbook'},
        'distribution': {'class_brief', 'engine', 'exporter', 'history'},
        'item_analysis': {'engine', 'tabular', 'workbook'},
        'students': {'engine', 'history'},
        'store': {'workbook'},
        'score_edits': {'engine', 'store', 'workbook'},
        'backup': {'engine', 'store', 'workbook'},
        'server': {
            'backup', 'class_brief', 'distribution', 'engine', 'exporter', 'history', 'item_analysis',
            's3_store', 'score_edits', 'store', 'students', 'workbook',
        },
    }

    def test_dependency_table_is_acyclic(self):
        # Real imports are a subset of ALLOWED_IMPORTS (next tests), so an acyclic table means an acyclic codebase.
        remaining = {m: set(deps) for m, deps in self.ALLOWED_IMPORTS.items()}
        while remaining:
            leaves = [m for m, deps in remaining.items() if not deps & set(remaining)]
            self.assertTrue(leaves, f'dependency cycle among {sorted(remaining)}')
            for m in leaves:
                del remaining[m]

    def test_every_module_is_registered(self):
        self.assertEqual(sorted(p.stem for p in PY_MODULES), sorted(self.ALLOWED_IMPORTS))

    def test_imports_follow_dependency_table(self):
        internal = set(self.ALLOWED_IMPORTS)

        def rule(path, tree):
            used = {name.split('.')[0] for name in imported_names(tree)} & internal
            extra = used - self.ALLOWED_IMPORTS.get(path.stem, set())
            if extra:
                yield 0, f'imports {sorted(extra)}'

        self.assertEqual(offenders(rule), [])

    def test_sql_only_in_store(self):
        def rule(path, tree):
            if path.name == 'store.py':
                return
            for node in ast.walk(tree):
                if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr in (
                    'execute', 'executemany', 'executescript'
                ):
                    yield node.lineno, f'.{node.func.attr}()'

        self.assertEqual(offenders(rule), [], 'Add a function to store.py instead of running SQL here.')


class FrontendRules(unittest.TestCase):
    """ADR-004: shared formatters live in web/common.js (window.Z); page modules bind, never redefine."""

    SHARED = ('signed', 'pct', 'pctText', 'fixed', 'fix', 'option', 'btn')

    def test_shared_formatters_not_redefined(self):
        import re
        pattern = re.compile(r'^\s*const\s+(' + '|'.join(self.SHARED) + r')\s*=\s*\(?[\w\s,=\'"]*\)?\s*=>', re.M)
        found = []
        for path in sorted((ROOT / 'web').glob('*.js')):
            if path.name == 'common.js':
                continue
            for match in pattern.finditer(path.read_text(encoding='utf-8')):
                line = path.read_text(encoding='utf-8')[:match.start()].count('\n') + 1
                found.append(f'{path.name}:{line} const {match.group(1)}')
        self.assertEqual(found, [], 'Bind from Z instead, e.g. `const { signed, pct } = Z;`')

    def test_each_namespaced_key_has_one_owner(self):
        # Storage keys and file-format ids ('zhixu-…', 'rongqiao-…') each belong to one module.
        import re
        owners = {}
        for path in sorted((ROOT / 'web').glob('*.js')):
            for key in re.findall(r"['\"]((?:zhixu|rongqiao)[-.][\w.-]+)['\"]", path.read_text(encoding='utf-8')):
                owners.setdefault(key, set()).add(path.name)
        shared = {k: sorted(v) for k, v in owners.items() if len(v) > 1}
        self.assertEqual(shared, {}, 'A storage key / file format id must be owned by a single module.')
        self.assertTrue(owners, 'storage key scan found nothing; update the pattern')

    def _tokens(self):
        import re
        css = (ROOT / 'web' / 'common.css').read_text(encoding='utf-8')
        return dict(re.findall(r'(--[\w-]+)\s*:\s*([^;]+);', ''.join(re.findall(r':root\s*\{([^}]*)\}', css))))

    def test_css_colours_only_in_tokens(self):
        # ADR-016/023: every colour in page CSS is a design token from common.css :root.
        import re
        found = []
        for path in sorted((ROOT / 'web').glob('*.css')):
            body = re.sub(r':root\s*\{[^}]*\}', '', path.read_text(encoding='utf-8'))
            found += [f'{path.name}: {h}' for h in re.findall(r'#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d', body)]
        self.assertEqual(found, [], 'Add or reuse a token in common.css instead of a literal colour.')

    def test_no_colour_literals_in_browser_code(self):
        # ADR-024: print windows and offline files embed common.css tokens (Z.designTokensCSS) like the pages do.
        import re
        found = [f'{p.name}: {h}' for p in sorted((ROOT / 'web').glob('*.js'))
                 for h in re.findall(r'#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![0-9a-fA-F])|rgba?\(\s*\d', p.read_text(encoding='utf-8'))]
        self.assertEqual(found, [], 'Use var(--token); documents get tokens via Z.designTokensCSS().')

    def test_every_print_document_embeds_tokens(self):
        import re
        for path in sorted((ROOT / 'web').glob('*.js')):
            text = path.read_text(encoding='utf-8')
            styles, embeds = text.count('<style>'), len(re.findall(r'<style>\$\{(?:Z\.)?designTokensCSS\(\)\}', text))
            self.assertEqual(styles, embeds, f'{path.name}: every print document <style> must start with the design tokens')

    def test_every_design_token_is_used(self):
        sources = ''.join(p.read_text(encoding='utf-8') for ext in ('*.css', '*.js', '*.html') for p in (ROOT / 'web').glob(ext))
        unused = [name for name in self._tokens() if f'var({name}' not in sources]
        self.assertEqual(unused, [], 'Delete unused tokens instead of keeping aliases.')

    def test_student_card_markup_has_one_renderer(self):
        # ADR-022: the card is rendered only by web/leader-cards.js (print preview and parents' offline files).
        found = [p.name for p in list(ROOT.glob('*.py')) + list((ROOT / 'web').glob('*.js'))
                 if p.name != 'leader-cards.js' and 'class="student-card' in p.read_text(encoding='utf-8')]
        self.assertEqual(found, [])

    def test_print_windows_opened_only_by_common(self):
        found = [p.name for p in (ROOT / 'web').glob('*.js') if p.name != 'common.js' and 'window.open(' in p.read_text(encoding='utf-8')]
        self.assertEqual(found, [], 'Use Z.openPrintDocument(html, features).')

    def test_playwright_resolved_in_one_place(self):
        found = [p.name for p in (ROOT / 'tests').glob('*.cjs')
                 if p.name != 'playwright.cjs' and 'node_modules/playwright' in p.read_text(encoding='utf-8')]
        self.assertEqual(found, [], "Use require('./playwright.cjs').")


class VocabularyRules(unittest.TestCase):
    """ADR-007: header vocabulary (班级 / 姓名 sets) is owned by workbook.py; parsers extend it, never copy it."""

    def test_class_and_name_header_sets_only_in_workbook(self):
        def rule(path, tree):
            if path.name == 'workbook.py':
                return
            for node in ast.walk(tree):
                if isinstance(node, ast.Set):
                    values = {e.value for e in node.elts if isinstance(e, ast.Constant)}
                    if values & {'班级', '姓名'}:
                        yield node.lineno, f'header set {sorted(values)[:4]}'

        self.assertEqual(offenders(rule), [], 'Extend workbook.CLASS_HEADERS / NAME_HEADERS instead.')


class ExcelStyleRules(unittest.TestCase):
    """ADR-006: every workbook takes fonts, fills and the injection guard from exporter.py."""

    def test_fonts_and_fills_only_built_in_exporter(self):
        def rule(path, tree):
            if path.name == 'exporter.py':
                return
            for node in ast.walk(tree):
                if isinstance(node, ast.Call) and dotted(node.func).split('.')[-1] in ('Font', 'PatternFill'):
                    yield node.lineno, dotted(node.func)

        self.assertEqual(offenders(rule), [], 'Use exporter.font(...) / exporter.fill(...).')

    def test_version_label_has_one_python_source(self):
        def rule(path, tree):
            if path.name == 'exporter.py':
                return
            for node in ast.walk(tree):
                if isinstance(node, ast.Constant) and isinstance(node.value, str) and '处更正' in node.value:
                    yield node.lineno, repr(node.value[:30])

        self.assertEqual(offenders(rule), [], 'Use exporter.version_label(meta).')


class SharedStateRules(unittest.TestCase):
    """ADR-017: module-level state is either an immutable constant or one of the registered runtime owners."""

    # The only mutable module-level objects, each with a single owner and documented concurrency rule.
    RUNTIME_STATE = {
        ('server.py', '_ANALYSIS_CACHE'),  # guarded by _CACHE_LOCK; keys include data_version and rules
        ('server.py', '_ROUTES'),  # filled once at import by @route, read-only afterwards
    }

    def test_module_constants_are_immutable(self):
        def rule(path, tree):
            for node in tree.body:
                target, value = (node.targets[0], node.value) if isinstance(node, ast.Assign) else (
                    (node.target, node.value) if isinstance(node, ast.AnnAssign) else (None, None))
                name = getattr(target, 'id', None)
                if not name or value is None or (path.name, name) in self.RUNTIME_STATE:
                    continue
                mutable = isinstance(value, (ast.List, ast.Set, ast.Dict, ast.ListComp, ast.SetComp, ast.DictComp)) or (
                    isinstance(value, ast.Call) and dotted(value.func) in ('list', 'set', 'dict', 'sorted', 'OrderedDict'))
                if mutable:
                    yield node.lineno, f'{name} is mutable (use tuple / frozenset / MappingProxyType)'

        self.assertEqual(offenders(rule), [])

    def test_no_global_rebinding(self):
        def rule(path, tree):
            for node in ast.walk(tree):
                if isinstance(node, ast.Global):
                    yield node.lineno, f'global {node.names}'

        self.assertEqual(offenders(rule), [], 'Module state is rebound only by its owner module (store.DATA by tests).')


class ComplexityRules(unittest.TestCase):
    """ADR-019: no function may grow back into a multi-hundred-branch monster (class brief was 434)."""

    CEILING = 80  # just above today's maximum (engine.analyze 78); lower it as hotspots are split, never raise it

    @staticmethod
    def complexity(fn) -> int:
        n = 1
        for x in ast.walk(fn):
            if isinstance(x, (ast.If, ast.For, ast.While, ast.IfExp, ast.ExceptHandler)):
                n += 1
            elif isinstance(x, ast.BoolOp):
                n += len(x.values) - 1
            elif isinstance(x, ast.comprehension):
                n += 1 + len(x.ifs)
        return n

    def test_function_complexity_ceiling(self):
        def rule(path, tree):
            for node in ast.walk(tree):
                if isinstance(node, ast.FunctionDef) and self.complexity(node) > self.CEILING:
                    yield node.lineno, f'{node.name} complexity {self.complexity(node)} > {self.CEILING}'

        self.assertEqual(offenders(rule), [], 'Split the function into named steps (see class_brief.py sections).')


class LoggingRules(unittest.TestCase):
    """ADR-013: diagnostics go through server.log; domain modules never print (they raise ValueError)."""

    def test_print_only_in_server_log_and_startup(self):
        def rule(path, tree):
            for node in ast.walk(tree):
                if isinstance(node, ast.Call) and dotted(node.func) == 'print':
                    if path.name != 'server.py':
                        yield node.lineno, 'print()'

        self.assertEqual(offenders(rule), [])
        tree = parse(ROOT / 'server.py')
        owners = {f.name for f in ast.walk(tree) if isinstance(f, ast.FunctionDef)
                  and any(isinstance(n, ast.Call) and dotted(n.func) == 'print' for n in ast.walk(f))}
        self.assertEqual(owners, {'log', 'main'}, 'Use server.log(...) for diagnostics.')


class ConfigurationRules(unittest.TestCase):
    """ADR-010: the release version has one source (server.VERSION)."""

    def test_committed_app_bundle_matches_server_version(self):
        import plistlib
        import server
        with open(ROOT / '打包' / '融侨学迹.app' / 'Contents' / 'Info.plist', 'rb') as fh:
            plist = plistlib.load(fh)
        self.assertEqual({plist['CFBundleShortVersionString'], plist['CFBundleVersion']}, {server.VERSION})
        self.assertTrue(server.Handler.server_version.endswith(server.VERSION))


class ApiDocumentationRules(unittest.TestCase):
    """ADR-011: API.md documents exactly the routes server.py serves."""

    def documented(self):
        import re
        samples = set()
        for method, path in re.findall(r'`(GET|POST) (/api/[^`\s?]+)', (ROOT / 'API.md').read_text(encoding='utf-8')):
            samples.add((method, re.sub(r'<kind>', 'scores', re.sub(r'<(?!kind)[^>]+>', 'x1', path))))
        return samples

    def test_routes_and_documentation_match(self):
        import server
        docs = self.documented()
        routes = [(method, pattern) for method, entries in server._ROUTES.items() for pattern, _ in entries]
        undocumented = [f'{m} {p.pattern}' for m, p in routes if not any(dm == m and p.fullmatch(dp) for dm, dp in docs)]
        unserved = [f'{m} {p}' for m, p in docs if not any(rm == m and rp.fullmatch(p) for rm, rp in routes)]
        self.assertEqual((undocumented, unserved), ([], []), 'Update API.md together with @route definitions.')


class BrowserLayeringRules(unittest.TestCase):
    """ADR-018: common.js (Z) <- feature modules (window.LeaderX) <- page controllers; scripts load in that order."""

    PAGES = {'leader.html': 'leader.js', 'quick.html': 'quick.js'}

    def graph(self):
        import re
        defines, uses = {}, {}
        for path in (ROOT / 'web').glob('*.js'):
            text = path.read_text(encoding='utf-8')
            for name in re.findall(r'window\.(Leader\w+|Z)\s*=', text):
                defines[name] = path.name
            uses[path.name] = set(re.findall(r'\b(Leader[A-Z]\w+|Z)\b(?=\.)', text))
        return {f: {defines[u] for u in names if u in defines and defines[u] != f} for f, names in uses.items()}

    def test_feature_modules_do_not_depend_on_page_controllers(self):
        controllers = set(self.PAGES.values())
        graph = self.graph()
        self.assertEqual({f: sorted(d & controllers) for f, d in graph.items() if d & controllers}, {})
        self.assertEqual(sorted(graph['common.js']), [], 'common.js is the bottom layer')

    def test_module_graph_is_acyclic_and_scripts_load_dependencies_first(self):
        import re
        graph = self.graph()
        for page in self.PAGES:
            order = re.findall(r'<script src="/?([\w.-]+\.js)"', (ROOT / 'web' / page).read_text(encoding='utf-8'))
            position = {name: i for i, name in enumerate(order)}
            late = [f'{f} needs {d}' for f in order for d in graph.get(f, ()) if position.get(d, 10**6) > position[f]]
            self.assertEqual(late, [], f'{page}: load dependencies before their users')


class CrossLanguageContracts(unittest.TestCase):
    """ADR-005: rules that must exist in both Python and the browser are pinned to each other."""

    def test_version_label_literals(self):
        # Same literals as tests/common-format-check.cjs for Z.versionLabel.
        import exporter
        self.assertEqual(exporter.version_label({'data_version': 3, 'edit_count': 2}), '数据版本 v3 · 含 2 处更正')
        self.assertEqual(exporter.version_label({'data_version': 1, 'edit_count': 0}), '数据版本 v1 · 原始导入')
        self.assertEqual(exporter.version_label({}), '数据版本 v1 · 原始导入')

    def test_version_label_has_one_browser_source(self):
        import re
        found = [p.name for p in (ROOT / 'web').glob('*.js') if p.name != 'common.js' and re.search(r'处更正`|处更正\'', p.read_text(encoding='utf-8'))]
        self.assertEqual(found, [], 'Use Z.versionLabel(meta).')

    def test_supplement_subject_options_are_canonical(self):
        import re
        import workbook
        js = (ROOT / 'web' / 'leader.js').read_text(encoding='utf-8')
        options = re.findall(r"'([^']+)'", re.search(r'const subOpts\s*=\s*\[([^\]]*)\]', js).group(1))
        self.assertTrue(options)
        self.assertEqual([o for o in options if o not in workbook.SUBJECT_ORDER], [], 'Supplement options must be workbook.SUBJECT_ORDER subjects.')

    def test_term_inference_matches_workbook(self):
        import re
        import workbook
        js = (ROOT / 'web' / 'leader.js').read_text(encoding='utf-8')
        terms = re.search(r"const TERMS\s*=\s*\[([^\]]*)\]", js).group(1)
        self.assertEqual(tuple(re.findall(r"'([^']+)'", terms)), workbook.TERM_OPTIONS)
        body = re.search(r'const inferTerm\s*=.*?\]\s*,?\s*\]\s*\.find', js, re.S).group(0)
        js_table = [(label, pattern.replace('(', '(?:', 1)) for label, pattern in re.findall(r"\['([^']+)',\s*/(.+?)/\s*\]", body)]
        py_table = re.findall(r"\('([^']+)', r'([^']+)'\)", (ROOT / 'workbook.py').read_text(encoding='utf-8'))
        self.assertEqual(js_table, py_table, 'leader.js inferTerm must mirror workbook.infer_term_from_name')


if __name__ == '__main__':
    unittest.main()
