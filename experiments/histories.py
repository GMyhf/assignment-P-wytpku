"""Find every positive stretch in original replays with independent FIFO queues."""
from collections import deque
import csv
from pathlib import Path
import re
import subprocess
import sys

from workload_tables import load, require

ROOT = Path(__file__).resolve().parents[1]


def timeline(pages, a, b):
    left, right = deque(), deque()
    small, large = set(), set()
    low = high = delta = positives = 0
    high_at = low_at = 1  # first step is always a double miss
    intervals = []
    for t, page in enumerate(pages, 1):
        previous = delta
        if page not in small:
            if len(left) == a:
                small.remove(left.popleft())
            left.append(page)
            small.add(page)
            delta -= 1
        if page not in large:
            if len(right) == b:
                large.remove(right.popleft())
            right.append(page)
            large.add(page)
            delta += 1
        if delta < low:
            low, low_at = delta, t
        if delta > high:
            high, high_at = delta, t
        if previous <= 0 < delta:
            intervals.append([t, len(pages)])
        if previous > 0 >= delta:
            intervals[-1][1] = t-1
        positives += delta > 0
    require(delta > 0, "expected a net positive trace")
    first, end = intervals[0]
    last = intervals[-1][0]
    return [delta, len(intervals), positives, first, end, last, low_at, low, high_at, high]


def main():
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow("set id a b n delta spells positive first end last lowAt low highAt high".split())
    for grid in ("workload","confirm","third"):
        total = multiple = 0
        for record in load(ROOT/"experiments"/"results"/grid, "evidence"):
            if record["goal"] != "anomaly":
                continue
            key = record["id"]
            require(re.fullmatch(r"[a-z]+(-[0-9]+)+", key), key)
            data = subprocess.check_output([str(ROOT/"build"/"workloads"), key])
            pages = list(map(int, data.split()))
            a, b = record["a"], record["b"]
            stats = timeline(pages, a, b)
            require(stats[0] == record["originalDelta"] and stats[3] == record["T"], key)
            writer.writerow([grid, key, a, b, len(pages), *stats])
            multiple += stats[1] > 1
            total += 1
        print(grid, multiple, "of", total, "have multiple positive stretches", file=sys.stderr)


if __name__ == "__main__":
    main()
