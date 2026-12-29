"""Check every report independently. Keep compact inputs and results, not large JSON lines."""
import csv
import json
from pathlib import Path
from subprocess import Popen, PIPE
import sys

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from tools.verify import require, verify


def audit(row):
    r = row["report"]
    a, b = row["a"], row["b"]
    word, copies = row["word"], row["copies"]
    pages, starts = [], []
    for c, count in zip(word, copies):
        starts.append(len(pages) + 1)
        pages.extend([0 if c == "a" else 4294967295 - 37 * (ord(c)-98)] * count)
    require(len(pages) > 20, "too short")
    require([a, b] == [r["free"]["a"], r["free"]["b"]], "capacities")
    source = r["free"]["explanation"]["crossing"]
    require([source[k] for k in ("smallLoad", "largeLoad", "eviction", "revisit")] ==
            [starts[ord(c)-97] for c in row["code"]], "required source steps changed")
    _, confirmed = verify(r, pages)
    pair = r["comparison"]["final"]
    opt_f, opt_c = row["free"], row["fixed"]
    bounds = []
    for name, opt in [("free", opt_f), ("fixed", opt_c)]:
        e = r[name]["evidence"]
        require((row["limit"], row["search"]) == (e["stats"]["limit"], e["search"]["limit"]),
                "budget")
        require(e["floor"] <= opt <= len(e["positions"]), "single-goal interval")
        low, high = pair[name]["floor"], pair[name]["upper"]
        require(low <= opt <= high, "comparison interval")
        bounds.extend((low,high))
    require(pair["extra"][0] <= opt_c-opt_f <= pair["extra"][1], "difference interval")
    optimal = bounds[1] == opt_f and bounds[3] == opt_c
    require(confirmed == optimal, "20 runs or fewer should permit a complete check")
    return [a, b, word, " ".join(map(str, copies)), row["limit"], row["search"],
            opt_f, opt_c, *bounds, int(confirmed)]


def main():
    out = csv.writer(sys.stdout, lineterminator="\n")
    out.writerow(["a","b","word","copies","limit","search","optFree","optFixed",
                  "minFree","maxFree","minFixed","maxFixed","confirmed"])
    total = confirmed = settled = 0
    with Popen(["node","experiments/repetitions.mjs"], cwd=ROOT,
               stdout=PIPE, encoding="utf-8") as task:
        for line in task.stdout:
            row = json.loads(line)
            try:
                record = audit(row)
            except Exception:
                print("Failure at zero-based row", total, row["word"], row["copies"], file=sys.stderr)
                raise
            total += 1
            confirmed += record[-1]
            low, high = row["report"]["comparison"]["final"]["extra"]
            settled += low == high
            out.writerow(record)
        require(task.wait() == 0, "generation failed")
    require(total == 12104, "incomplete repetition audit")
    print(f"{total} reports, {settled} resolved by solver, "
          f"{confirmed} pairs of optimal witnesses verified.", file=sys.stderr)


if __name__ == "__main__":
    main()
