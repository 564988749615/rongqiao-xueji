#!/bin/bash
# One command for every automated guard. Usage:
#   tests/check.sh            unit + integration + architecture tests, lint, JS contracts
#   tests/check.sh --replay   also diff API behaviour against HEAD (tests/api_replay.py)
#   tests/check.sh --ui       also run browser acceptance (needs Chrome + Playwright)
set -u -o pipefail
cd "$(dirname "$0")/.."
status=0
step() { printf '\n== %s\n' "$1"; }
fail() { echo "FAILED: $1"; status=1; }

step 'python unit / integration / architecture tests'
python3 -m unittest discover -s tests 2>&1 | grep -v '^\[' | tail -4
[ "${PIPESTATUS[0]}" -eq 0 ] || fail unittest

step 'lint (pyflakes rules via ruff)'
if command -v uvx >/dev/null 2>&1; then
  uvx ruff check --select F --no-cache --output-format concise ./*.py tests/*.py || fail ruff
else
  echo 'skipped: uvx not installed'
fi

step 'javascript formatting (prettier, config in .prettierrc.json)'
if command -v npx >/dev/null 2>&1; then
  npx --yes prettier@3 --check --log-level warn web/*.js tests/*.cjs || fail prettier
else
  echo 'skipped: npx not installed'
fi

step 'javascript complexity ceiling (eslint, config in eslint.config.cjs)'
if command -v npx >/dev/null 2>&1; then
  npx --yes eslint@9 web/*.js || fail eslint
else
  echo 'skipped: npx not installed'
fi

step 'javascript syntax and shared formatter contract'
for f in web/*.js tests/*.cjs; do node --check "$f" || fail "syntax $f"; done
node tests/common-format-check.cjs || fail common-format-check

if [[ " $* " == *" --replay "* ]]; then
  step 'API replay against HEAD'
  python3 tests/api_replay.py || fail api_replay
fi

if [[ " $* " == *" --ui "* ]]; then
  for t in quick-ui-check score-edit-ui-check leader-smoke-check leader-ui-check history-ui-check full-marks-ui-check; do
    step "browser: $t"
    data=$(mktemp -d)
    ZHIXU_DATA_DIR="$data" python3 server.py --port 8880 --no-open >/dev/null 2>&1 &
    pid=$!
    sleep 1.5
    if [ "$t" = quick-ui-check ]; then
      node tests/quick-ui-check.cjs http://127.0.0.1:8880 "$data/evidence" 样例/原始数据.xlsx || fail "$t"
    else
      ZHIXU_TEST_URL=http://127.0.0.1:8880 node "tests/$t.cjs" | tail -3 || fail "$t"
    fi
    kill "$pid"; wait "$pid" 2>/dev/null; rm -rf "$data"
  done
fi

echo
[ "$status" -eq 0 ] && echo 'ALL CHECKS PASSED' || echo 'SOME CHECKS FAILED'
exit "$status"
