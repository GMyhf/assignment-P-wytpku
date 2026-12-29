"""Rebuild the performance tables from raw, paired timings using ordinary Python."""
import csv
import math
import sys
from collections import defaultdict
from pathlib import Path
from statistics import median

RESULTS = Path(__file__).resolve().parents[1] / "results"
DATA = Path(sys.argv[1]) if len(sys.argv) == 2 else RESULTS / "time"
if len(sys.argv) > 2 or not __debug__:
    raise SystemExit("python3 experiments/time/report.py [directory]")
ROUNDS = range(-1, 11)
SIZES = {"restore": (16, 8), "row": (2622, 32), "matrix": (11988, 24),
         "heap": (32006, 64), "tail": (100000, 128)}


def rows(path):
    with path.open(encoding="utf-8", newline="") as stream:
        return list(csv.DictReader(stream))


def read_node(name, methods, sizes):
    """Check coverage, rotation, repetitions and timing units before aggregating."""
    data = defaultdict(dict)
    for r in rows(DATA / (name + ".csv")):
        key = r["id"], int(r["n"]), int(r["k"])
        rep, slot = int(r["round"]), int(r["order"])
        assert rep in ROUNDS and 1 <= slot <= len(methods)
        method = r["method"]
        assert method == methods[(rep + slot) % len(methods)]
        calls, ns = int(r["calls"]), int(r["ns"])
        assert calls > 0 and ns > 0
        assert (method, rep) not in data[key]
        data[key][method, rep] = (calls, ns / calls / 1_000_000)
    assert set(data) == set(sizes)
    result = {}
    for key, group in data.items():
        assert len(group) == len(ROUNDS) * len(methods)
        for method in methods:
            counts = {group[method, r][0] for r in ROUNDS}
            assert len(counts) == 1
            result[key, method] = [group[method, r][1] for r in ROUNDS if r > 0]
    return result


def fmt(values, places=2):
    def f(n):
        if 0 < n < 10**(-places):
            return "&lt;" + format(10**(-places), f".{places}f")
        return format(n, f",.{places}f")

    assert len(values) == 10 and all(v >= 0 and math.isfinite(v) for v in values)
    return f"{f(median(values))}（{f(min(values))}–{f(max(values))}）"


def table(*labels):
    print()
    print("| " + " | ".join(labels) + " |")
    print("|---|" + "---:|" * (len(labels)-1))


def row(*values):
    print("| " + " | ".join(map(str, values)) + " |")


def curves():
    groups = (
        ("LRU", ["arrayLRU", "linkedLRU", "treeLRU"], ["线性数组", "双链表", "树状数组"]),
        ("FIFO", ["arrayFIFO", "ringFIFO"], ["线性数组", "循环队列"]),
    )
    names = {"uniform": "均匀", "hot": "热点", "cycle": "周期"}
    sizes = [(kind, n, k) for kind in names for n, k in
             [(1024, 32), (16384, 32), (100000, 2), (100000, 8), (100000, 32), (100000, 128)]]
    data = read_node("curves", groups[0][1]+groups[1][1], sizes)
    for title, methods, labels in groups:
        print(f"\n## {title} 全部容量的缺页数\n")
        print("毫秒，输入已经离散化。K 表示从 1 到 K 的整条曲线。[按轮计时](curves.csv)")
        table("输入", "访问数", "K", *labels)
        for key in sizes:
            group, n, k = key
            row(names[group], f"{n:,}", k, *(fmt(data[key, m], 3) for m in methods))


def solve():
    print("\n## 从原始文本到报告\n")
    print("毫秒。前两列在已有输入状态上独立调用，只做自由目标的一个步骤。后两列从纯文本起算，"
          "得到 JS 报告对象，不计输出格式化。四列不可相加。[按轮计时](solve.csv)")
    methods = ["reduce", "improve", "analyze", "compare"]
    keys = [(k, *v) for k, v in SIZES.items()]
    data = read_node("solve", methods, keys)
    table("输入", "访问数", "K", "引导删减", "长度搜索入口", "完整自由", "完整双目标")
    for key in keys:
        name, n, k = key
        row(name, f"{n:,}", k, *(fmt(data[key, m], 3) for m in methods))


def ui():
    print("\n## 离线页面\n")
    print("毫秒。等待包括启动 Worker、计算和通信。展示计至主线程同步更新与布局。"
          "右两列为对原记录分别执行两次操作的同步耗时。[按轮计时](browser.csv)")
    stages = ["waitMs", "layoutMs", "jumpMs", "historyMs"]
    data = defaultdict(dict)
    for r in rows(DATA / "browser.csv"):
        key = r["id"]
        assert SIZES[key] == (int(r["n"]), int(r["k"]))
        rep = int(r["round"])
        assert rep in ROUNDS and rep not in data[key]
        data[key][rep] = {s: float(r[s]) for s in stages}
    table("输入", "分析等待", "展示结果", "开头跳至末步", "打开全程图")
    for key in SIZES:
        assert set(data[key]) == set(ROUNDS)
        row(key, *(fmt([data[key][i][s] for i in ROUNDS if i > 0], 1) for s in stages))

def paired():
    print("\n## 复用同两份单目标解，只计比较阶段\n")
    print("按第三批的参数次序，每条计时 12 轮再换输入。同一轮号的单次时间在组内求和，单位毫秒。"
          "括号为最小与最大组和。最后一列先按轮求和比再取中位数。"
          "这些和不含组间切换、输入准备或单目标求解。[按轮计时](paired.csv)")
    raw = RESULTS / "third"
    entries = {r["id"]: (r["id"], int(r["length"]), 64)
               for r in rows(raw / "cases.csv") if int(r["pairCount"]) > 0}
    initial = {r["id"]: int(r["finalHigh"])-int(r["finalLow"])
               for r in rows(raw / "comparison.csv")}
    left = {r["id"]: int(r["high"])-int(r["low"]) for r in rows(raw / "refinement.csv")}
    assert entries.keys() == initial.keys() and left.keys() <= initial.keys()
    better = [i for i in left if left[i] < initial[i]]
    assert (len(entries), len(left), len(better)) == (757, 258, 62)
    data = read_node("paired", ["first", "current"], entries.values())

    def report(label, items):
        totals = [list(map(math.fsum, zip(*(data[entries[i], m] for i in items))))
                  for m in ("first", "current")]
        old, new = totals
        ratio = median((b/a-1)*100 for a, b in zip(old, new))
        row(label, len(items), fmt(old, 3), fmt(new, 3), f"{ratio:+.1f}%")

    table("范围", "条数", "初版", "现版", "同轮变化")
    report("全部", entries)
    report("两份单独已证", [i for i in entries if i not in left])
    report("至少一份待定", left)
    report("其中区间收紧", better)
    report("其中区间不变", [i for i in left if i not in better])
    report("四叉堆示例", ["heap-613-4-11-14033"])
    report("移动热点示例", ["hot-8881-49-15331"])
    differences = {}
    for i in entries:
        times = (data[entries[i], m] for m in ("first", "current"))
        differences[i] = [b-a for a, b in zip(*times)]
    slower = [i for i in entries if median(differences[i]) > 0]
    clearer = [i for i in slower if median(differences[i]) >= 1
               and sum(d > 0 for d in differences[i]) >= 8]
    print(f"\n逐条用现版减初版，同轮差的中位数为正的有 {len(slower)} 条。"
          f"其中 {len(clearer)} 条在至少 8 轮更慢且差的中位数至少为 1 毫秒。"
          "这是对已测数据的描述，极短的调用也会被计入第一项。")
    worst = max(entries, key=lambda i: median(differences[i]))
    if worst in slower:
        print(f"同轮差中位数最大的一条为 `{worst}`，"
              f"差为 {median(differences[worst]):+.3f} 毫秒，"
              f"区间宽度由 {initial[worst]} 变为 {left.get(worst, initial[worst])}。")
        table("输入", "条数", "初版", "现版", "同轮变化")
        report(worst, [worst])


if __name__ == "__main__":
    print("# 从原始计时重建的结果\n")
    print("两轮预热后十轮。各格为中位数（最小值–最大值）。"
          "详见[配置、口径与复现](README.md)。")
    paired()
    solve()
    ui()
    curves()
