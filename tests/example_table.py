"""Check each documented example against the CLI and the independent verifier."""
import json
from pathlib import Path
import re
import shlex
import subprocess
import sys
import unittest


class ExampleTable(unittest.TestCase):
    def check_row(self, path, options, expected):
        args = ["node", "cli.mjs", str(path), "--json"]
        if options != "无":
            args.extend(shlex.split(options.strip("`")))
        both = subprocess.check_output([*args, "--compare"])
        report = json.loads(both)
        single = json.loads(subprocess.check_output(args))
        self.assertEqual(single, report["free"])
        a, b = single["a"], single["b"]
        faults = single["fifo"]
        actual = [
            str(single["length"]), f"{a}→{b}",
            f"{faults[a-1]}→{faults[b-1]}", str(single["firstCross"]),
        ]
        if single["evidence"] is None:
            self.assertIsNone(report["fixed"])
            self.assertIsNone(report["comparison"])
            actual.extend(["无异常", "无证据"])
            code = 2  # Strict verification requires a positive witness.
        else:
            evidence = single["evidence"]
            final = report["comparison"]["final"]
            for goal in ("free", "fixed"):
                self.assertEqual(final[goal]["floor"], final[goal]["upper"])
            actual.append(f"{len(evidence['greedy']['positions'])}→{len(evidence['positions'])}")
            actual.append(f"{final['free']['upper']}／{final['fixed']['upper']}")
            code = 0
        self.assertEqual(actual, expected)
        check = subprocess.run(
            [sys.executable, "tools/verify.py", "-", "--input", str(path), "--require-shortest"],
            input=both, capture_output=True)
        self.assertEqual(check.returncode, code, (check.stdout + check.stderr).decode("utf8"))

    def test_published_examples(self):
        root = Path("examples")
        files = sorted(root.glob("*.txt"))
        self.assertTrue(files)
        seen = []
        for line in (root / "README.md").read_text(encoding="utf8").splitlines():
            if not line.startswith("| ["):
                continue
            link, flags, *expected = (s.strip() for s in line.split("|")[1:-1])
            match = re.fullmatch(r"\[([\w-]+)\]\(\1\.txt\)", link)
            self.assertIsNotNone(match, link)
            path = root / (match[1] + ".txt")
            seen.append(path)
            with self.subTest(path=path, flags=flags):
                self.check_row(path, flags, expected)
        self.assertEqual(sorted(seen), files, "Every example must have exactly one row.")


if __name__ == "__main__":
    unittest.main(verbosity=2)
