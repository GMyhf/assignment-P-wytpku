"""Independent audit acceptance and rejection checks. Run from the project root."""
import copy
import json
from pathlib import Path
import subprocess
import sys
import unittest

from tools.verify import read_input, verify


def report(example, *args):
    cmd = ["node", "cli.mjs", f"examples/{example}.txt", "--json", *map(str, args)]
    return json.loads(subprocess.check_output(cmd, encoding="utf8"))


class CertificateChecks(unittest.TestCase):
    def test_evidence_grades(self):
        for example in ["classic", "restore", "trap", "two-turns"]:
            data = report(example)
            with self.subTest(example=example):
                self.assertTrue(verify(data, read_input(Path(f"examples/{example}.txt")))[1])
        self.assertFalse(verify(report("tie"))[1])
        self.assertFalse(verify(report("restore", "--limit", 0, "--search", 0))[1])
        self.assertTrue(verify(report("matrix", "--max", 24))[1])
        self.assertFalse(verify(report("budget", "--pair", 48, 70))[1])
        self.assertTrue(verify(report("budget", "--pair", 48, 70, "--search", 2_000_000))[1])

    def test_wrong_source_or_tampered_field(self):
        data = report("restore")
        with self.assertRaisesRegex(ValueError, "原文件"):
            verify(data, read_input(Path("examples/classic.txt")))
        attacks = [
            (("pages", 0), True), (("length",), 16.0), (("fifo", 2), 0),
            (("lru", 3), 42), (("pairs",), []), (("a",), -1), (("firstCross",), 1),
            (("explanation", "crossing", "eviction"), 11),
            (("evidence", "positions", 1), 2), (("evidence", "positions", 11), 17),
            (("evidence", "pages", 0), 7), (("evidence", "small"), 4),
            (("evidence", "delta"), True), (("evidence", "floor"), 13),
            (("evidence", "status"), "exact"), (("evidence", "greedy", "status"), "bound"),
            (("evidence", "stats", "checked"), 16), (("evidence", "search", "limit"), 0),
        ]
        for path, value in attacks:
            with self.subTest(path=path):
                d = copy.deepcopy(data)
                target = d
                for field in path[:-1]:
                    target = target[field]
                target[path[-1]] = value
                with self.assertRaises(ValueError):
                    verify(d)

    def test_false_irreducibility(self):
        d = report("trap")
        e = d["evidence"]
        e["greedy"]["positions"] = list(range(1, 18))
        e["stats"].update(seedLength=17, checked=17)
        e["search"]["upper"] = 17
        with self.assertRaisesRegex(ValueError, "实际可以删除"):
            verify(d)

    def test_consistent_but_false_shortest(self):
        d = report("restore", "--search", 0)
        e = d["evidence"]
        # A locally irreducible answer is relabeled as a completed proof.
        e["floor"], e["status"], e["search"]["stop"] = 15, "exact", "closed"
        with self.assertRaisesRegex(ValueError, "穷举真值"):
            verify(d)

    def test_process_exit_status(self):
        cmd = [sys.executable, "tools/verify.py", "-", "--require-shortest"]
        for source, code in [("{}", 1), ("[", 1), (json.dumps(report("tie")), 2),
                             (json.dumps(report("restore")), 0)]:
            with self.subTest(code=code):
                task = subprocess.run(cmd, input=source, capture_output=True, text=True)
                self.assertEqual(task.returncode, code, task.stderr)
                self.assertNotIn("Traceback", task.stderr)

    def test_pinned_events_and_unchanged_total(self):
        d = report("crossing", "--keep-crossing")
        notes, passed = verify(d)
        self.assertTrue(passed)
        self.assertIn("最短 15 项，最短解 2 个", " ".join(notes))
        changed = report("crossing")
        changed["goal"] = "crossing"
        with self.assertRaisesRegex(ValueError, "未保留"):
            verify(changed)
        d["evidence"]["event"]["eviction"] += 1
        with self.assertRaisesRegex(ValueError, "事件原位"):
            verify(d)
        same_size = report("matrix", "--max", 24)
        same_size["goal"] = "crossing"
        with self.assertRaisesRegex(ValueError, "未保留"):
            verify(same_size)
        self.assertTrue(verify(report("matrix", "--max", 24, "--keep-crossing"))[1])


if __name__ == "__main__":
    unittest.main()
