import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest


SCRIPT = Path(__file__).with_name("await_main_ux.sh")
SHA = "a" * 40
WORKFLOW = 395122280
REPO = 1367464772
RUN = dict(id=10, workflow_id=WORKFLOW, head_sha=SHA, head_branch="main", event="push",
           repository={"id": REPO}, head_repository={"id": REPO}, status="completed", conclusion="success")


class MainUxAdmissionTest(unittest.TestCase):
    def run_gate(self, runs, main=SHA, repo="TBD-APS/mrsoftware.dk"):
        with tempfile.TemporaryDirectory() as work:
            folder = Path(work)
            gh = folder / "gh"
            gh.write_text("""#!/bin/bash
case "$2" in
  */workflows/ux-gate.yml) printf '%s\\n' 395122280 ;;
  */git/ref/heads/main) printf '%s\\n' "$MOCK_MAIN" ;;
  */workflows/ux-gate.yml/runs*) printf '%s\\n' "$MOCK_RUNS" ;;
  *) exit 99 ;;
esac
""")
            sleep = folder / "sleep"
            sleep.write_text("#!/bin/sh\nexit 0\n")
            gh.chmod(0o700)
            sleep.chmod(0o700)
            env = dict(os.environ, PATH=f"{work}:{os.environ['PATH']}", GITHUB_REPOSITORY=repo,
                       MOCK_MAIN=main, MOCK_RUNS=json.dumps({"workflow_runs": runs}))
            return subprocess.run(["bash", SCRIPT, SHA], env=env, capture_output=True, text=True, timeout=12)

    def test_accepts_exact_green_main_push(self):
        result = self.run_gate([RUN])
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_rejects_non_green_newer_run_and_stale_main(self):
        failed = dict(RUN, id=11, conclusion="failure")
        self.assertNotEqual(self.run_gate([RUN, failed]).returncode, 0)
        self.assertNotEqual(self.run_gate([RUN], main="b" * 40).returncode, 0)

    def test_does_not_accept_green_pr_stale_workflow_or_fork_run(self):
        wrong_runs = [dict(RUN, event="pull_request"), dict(RUN, workflow_id=0),
                      dict(RUN, head_sha="b" * 40), dict(RUN, head_repository={"id": 0})]
        result = self.run_gate(wrong_runs)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Timed out", result.stderr)

    def test_missing_or_pending_exact_run_never_admits(self):
        result = self.run_gate([dict(RUN, status="in_progress", conclusion=None)])
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Timed out", result.stderr)

    def test_wrong_repository_never_admits(self):
        self.assertNotEqual(self.run_gate([RUN], repo="outside/mrsoftware.dk").returncode, 0)
