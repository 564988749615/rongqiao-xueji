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


if __name__ == '__main__':
    unittest.main()
