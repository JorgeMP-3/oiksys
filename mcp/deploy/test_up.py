"""Offline gate of up.sh with a fake docker: only an exact, loaded image ID starts plane-mcp.

up.sh is POSIX and runs under plain sh, so this also runs inside the alpine service image (no bash)
with a noexec /tmp: the fake docker is a shell function sourced before up.sh, not an executable."""
import os
import shutil
from pathlib import Path
import subprocess
import tempfile
import unittest

UP = Path(__file__).resolve().parent / 'up.sh'
LOADED = 'sha256:' + 'a' * 64
FAKE = r'''docker() {
  echo "cwd=$PWD" >> "$LOG"
  echo "$*" >> "$LOG"
  case "$1 $2" in
    "image inspect") [ "$5" = "$LOADED" ] && echo "$LOADED" || return 1 ;;
    "compose -f") case " $* " in *" ps "*) echo cid ;; esac ;;
    "inspect --format") echo "${RUNNING:-$LOADED}" ;;
  esac
}
'''


class UpGate(unittest.TestCase):
    def run_up(self, *args, running=None, shell='sh'):
        with tempfile.TemporaryDirectory() as directory:
            fake = Path(directory) / 'fake-docker.sh'
            fake.write_text(FAKE)
            log = Path(directory) / 'log'; log.touch()
            env = {**os.environ, 'FAKE': str(fake), 'LOG': str(log), 'LOADED': LOADED}
            if running:
                env['RUNNING'] = running
            result = subprocess.run([shell, '-c', '. "$FAKE"; . "$0"', str(UP), *args], cwd=directory, env=env, capture_output=True, text=True)
            return result, log.read_text()

    def test_refuses_tags_short_ids_and_unloaded_images_before_compose(self):
        for args in ((), ('python:3.12',), ('example/plane-mcp:8fb0ef052d5e',), ('sha256:' + 'a' * 63,),
                     ('sha256:' + 'A' * 64,), (LOADED, 'extra'), ('sha256:' + 'b' * 64,),
                     (LOADED + '\n' + LOADED,), ('sha256:' + LOADED,), (LOADED + 'a',), ('',)):
            with self.subTest(args=args):
                result, log = self.run_up(*args)
                self.assertNotEqual(result.returncode, 0)
                self.assertNotIn('compose', log)

    def test_starts_only_the_exact_id_and_checks_the_running_container(self):
        result, log = self.run_up(LOADED)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('compose -f', log)
        self.assertIn('up -d', log)
        result, _ = self.run_up(LOADED, running='sha256:' + 'c' * 64)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('does not run the image asked for', result.stderr)

    def test_bash_still_runs_it_where_there_is_bash(self):
        # oiksys-plane runs it as `bash up.sh`; the alpine image has only sh, which the other tests use.
        for shell in [name for name in ('bash', 'dash') if shutil.which(name)]:
            with self.subTest(shell=shell):
                result, _ = self.run_up(LOADED, shell=shell)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn('plane-mcp runs ' + LOADED, result.stdout)
                self.assertNotIn('compose', self.run_up('sha256:' + 'A' * 64, shell=shell)[1])

    def test_compose_reads_the_script_directory_dotenv_from_another_cwd(self):
        result, log = self.run_up(LOADED)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('cwd=' + str(UP.parent), log)
        calls = [line for line in log.splitlines() if line.startswith('compose ')]
        self.assertEqual(len(calls), 2)
        for call in calls:
            self.assertIn('--project-directory ' + str(UP.parent), call)


if __name__ == '__main__':
    unittest.main(verbosity=2)
