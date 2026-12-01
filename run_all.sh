#!/usr/bin/env bash
# Reproduce every piece of evidence for the CNS project in one command:
#   ./run_all.sh
# Outputs go to evidence/. A full console transcript is saved as evidence/run_console.log.
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -x .venv/bin/python ]; then
  echo "Creating virtual environment and installing requirements..."
  python3 -m venv .venv
  .venv/bin/pip install -q -r requirements.txt
fi
PY=.venv/bin/python

mkdir -p evidence/{tests,scenarios,benchmarks,figures}
exec > >(tee evidence/run_console.log) 2>&1

echo "=================================================================="
echo " SecureChat - CNS project evidence run"
echo " started: $(date '+%Y-%m-%d %H:%M:%S %Z')"
echo "=================================================================="

{
  echo "date        : $(date -Iseconds)"
  echo "host        : $(hostname)"
  echo "user        : $(whoami)"
  echo "kernel      : $(uname -srm)"
  echo "os          : $(. /etc/os-release 2>/dev/null && echo "$PRETTY_NAME")"
  echo "cpu         : $(grep -m1 'model name' /proc/cpuinfo 2>/dev/null | cut -d: -f2- | xargs)"
  echo "python      : $($PY --version 2>&1)"
  echo "packages    :"; $PY -m pip freeze | grep -iE 'cryptography|matplotlib|pytest|cffi' | sed 's/^/  /'
  echo "openssl     : $($PY -c 'from cryptography.hazmat.backends.openssl import backend; print(backend.openssl_version_text())')"
} | tee evidence/system_info.txt

echo; echo "---- [1/4] Unit + integration tests ----"
$PY -m pytest -v --junitxml=evidence/tests/junit.xml | tee evidence/tests/pytest_output.txt

echo; echo "---- [2/4] Attack / defence scenarios ----"
rm -f evidence/scenarios/*
$PY -m securechat.scenarios --out evidence/scenarios

echo; echo "---- [3/4] Benchmarks and analysis ----"
$PY benchmarks/run_benchmarks.py

echo; echo "---- [4/4] Rendering console figures from the real logs ----"
R="$PY tools/render_console.py"
$R evidence/scenarios/scenario1_plain_passive.log   evidence/figures/fig_s1_plain.png     --grep "MALLORY\]|RESULT"
$R evidence/scenarios/scenario2_dh_passive.log      evidence/figures/fig_s2_dh_passive.png --grep "MALLORY\] \[|RESULT"
$R evidence/scenarios/scenario3_dh_keyswap.log      evidence/figures/fig_s3_mitm.png      --grep "MALLORY|RESULT \] (session|Bob)"
$R evidence/scenarios/scenario4_authdh_keyswap.log  evidence/figures/fig_s4_mitm_blocked.png
$R evidence/scenarios/scenario5_authdh_tamper.log   evidence/figures/fig_s5_tamper.png    --grep "TAMPER|ALERT|RESULT \] (Bob|verdict)"
$R evidence/scenarios/scenario6_authdh_replay.log   evidence/figures/fig_s6_replay.png    --grep "REPLAY|ALERT|received|RESULT \] (Bob|verdict)"
$R evidence/scenarios/scenario7_authdh_downgrade.log evidence/figures/fig_s7_downgrade.png --grep "DOWNGRADE|ALERT|HELLO|verdict"
$R evidence/scenarios/scenario8_authdh_passive.log  evidence/figures/fig_s8_normal.png    --grep "ALICE|BOB|RESULT \] (session|verdict)"
tail -n 12 evidence/tests/pytest_output.txt > evidence/tests/pytest_tail.txt
$R evidence/tests/pytest_tail.txt evidence/figures/fig_tests.png --title '$ python -m pytest -v   (last lines)'

$PY tools/make_diagrams.py

echo; echo "---- Integrity manifest ----"
( cd evidence && find . -type f ! -name MANIFEST.sha256 ! -name run_console.log -print0 | sort -z | xargs -0 sha256sum > MANIFEST.sha256 )
wc -l < evidence/MANIFEST.sha256 | xargs echo "files hashed:"
echo "finished: $(date '+%Y-%m-%d %H:%M:%S %Z')"
