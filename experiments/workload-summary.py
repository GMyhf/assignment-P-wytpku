"""Check the paired workload tables and print a deterministic Markdown summary."""
from collections import Counter
import csv
from pathlib import Path
from statistics import median
import sys


def require(condition, detail):
    if not condition:
        raise ValueError(f"workload audit failed: {detail}")


def load(root, name):
    with (root / f"{name}.csv").open(encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            require(None not in row and None not in row.values(), name)
            yield {k: int(v) if v.isdecimal() else v for k, v in row.items()}


def original(row):
    return tuple(row[k] for k in ("originalPage", "S", "B", "E", "T"))


def event(row):
    return tuple(row[k] for k in ("eventPage", "smallLoad", "largeLoad", "eviction", "revisit"))


def closed(row):
    return row["length"] == row["floor"]


def inspect(root):
    cases, pairs = {}, {}
    for r in load(root, "cases"):
        key = r["id"]
        require(key not in cases and 1 <= r["unique"] <= r["length"] <= 100000, key)
        cases[key] = r
        fifo = [r[f"fifo{i}"] for i in range(1,33)]
        lru = [r[f"lru{i}"] for i in range(1,33)]
        require(lru == sorted(lru, reverse=True) and fifo[0] == lru[0], key)
        require(all(r["unique"] <= x <= r["length"] for x in fifo+lru), key)
        choices = [(i+1,j+1,y-x) for i,x in enumerate(fifo) for j,y in enumerate(fifo)
                   if i < j and y > x]
        choices.sort(key=lambda t: (-t[2],t[1]-t[0],t[0]))
        require(len(choices) == r["pairCount"], key)
        require(r["pairs"] == "|".join(f"{a}-{b}+{d}" for a,b,d in choices), key)
        if choices:
            pairs[key] = choices[0]
    expected = dict(row=4500, tile=4500, inplace=900, heap=1584,
                    merge=324, uniform=224, hot=224, cycle=28)
    require(Counter(r["kind"] for r in cases.values()) == expected, "incomplete grid")
    results = {}
    for r in load(root, "evidence"):
        key, goal = r["id"], r["goal"]
        require(goal in ("anomaly", "crossing") and (key,goal) not in results, key)
        results[key,goal] = r
        require(pairs[key] == (r["a"],r["b"],r["originalDelta"]), key)
        pos = [int(x) for x in r["positions"].split()]
        n = cases[key]["length"]
        require(1 <= pos[0] and pos[-1] <= n and sorted(set(pos)) == pos, key)
        require(len(pos) == r["length"] and 0 < r["small"] < r["large"] <= len(pos), key)
        require(r["initial"] <= r["floor"] <= len(pos) <= r["guidedLength"], key)
        require(0 <= r["direct"] + r["anchorOps"] <= r["ops"] <= 250000, key)
        require(r["status"] in ("single","partial","bound","exact"), key)
        require(closed(r) == (r["status"] in ("bound","exact")), key)
        require(closed(r) == (r["stop"] in ("closed","found")), key)
        require(all(i in pos for i in event(r)[1:]), key)
        if goal == "crossing":
            require(event(r) == original(r) and pos[-1] == r["T"], key)
        for name in ("single","blocks","guided"):
            size = r[name+"Length"]
            require(r["floor"] <= size <= n and 0 <= r[name+"Refs"] <= 2000000, key)
            require(0 <= r[name+"Checked"] <= size, key)
            require((r[name+"Checked"] == size) == (r[name+"Status"] == "single"), key)
    require(len(results) == 2*len(pairs), "missing evidence")
    both = []
    for key in pairs:
        f, g = results[key,"anomaly"], results[key,"crossing"]
        require(original(f) == original(g) and f["floor"] <= g["length"], key)
        rep = f["representative"]
        require(g["representative"] == rep and results[rep,"anomaly"]["representative"] == rep, key)
        require(pairs[rep] == pairs[key] and cases[rep]["length"] == cases[key]["length"], key)
        for row in (f,g):
            first = results[rep,row["goal"]]
            require(all(first[k] == row[k] for k in row if k not in
                        ("id","originalPage","eventPage")), key)
        both.append((f,g))
    return cases, both


def heading(cols):
    print("| " + " | ".join(cols) + " |")
    print("|" + "---|" * len(cols))


def line(*xs):
    print("| " + " | ".join(f"{x:,}" if isinstance(x,int) else str(x) for x in xs) + " |")


def title(goal):
    return "自由" if goal == "anomaly" else "固定"


def comparison(both):
    heading(["目标","比较基线","基线未查完单删","变短","同长","变长","基线总长度","输出总长度"])
    for rows in zip(*both):
        for key, label in [("single","逐项"),("blocks","分块＋逐项"),("guided","贪心")]:
            diffs = [r[key+"Length"]-r["length"] for r in rows]
            line(title(rows[0]["goal"]), label, sum(r[key+"Status"]=="partial" for r in rows),
                 sum(d>0 for d in diffs),diffs.count(0),sum(d<0 for d in diffs),
                 sum(r[key+"Length"] for r in rows),sum(r["length"] for r in rows))


def family(r):
    return "heap"+str(r["param"]) if r["kind"] == "heap" else r["kind"]


def summarize(cases, both):
    unique = [(f,g) for f,g in both if f["representative"] == f["id"]]
    print("# 留出工作负载的逐项核对\n")
    print("参数和判据见[事先记录的方案](../../protocol.md)。"
          "原始曲线见 [cases.csv](cases.csv)，两个目标的原下标和基线见 [evidence.csv](evidence.csv)。"
          "本表由 [workload-summary.py](../../workload-summary.py) 从两份文件生成。\n")
    print(f"{len(cases):,} 组参数，共 {sum(r['length'] for r in cases.values()):,} 次逻辑访问。"
          f"{len(both):,} 组有正差，涉及 {sum(r['pairCount'] for r in cases.values()):,} 个异常容量对。"
          f"每组只缩减排序第一的容量对。正差输入按页名相等关系去重后有 {len(unique):,} 种。"
          "无正差者也参加曲线对拍，未被送入缩减器。\n")
    print("## 分组结果\n")
    heading(["组别","参数","正差输入","异常对","自由已证","固定已证","自由胜贪心","固定胜贪心"])
    for name in dict.fromkeys(family(r) for r in cases.values()):
        group = [r for r in cases.values() if family(r)==name]
        subset = [(f,g) for f,g in both if family(cases[f["id"]])==name]
        line(name,len(group),len(subset),sum(r["pairCount"] for r in group),
             *(sum(closed(p[i]) for p in subset) for i in [0,1]),
             *(sum(p[i]["length"] < p[i]["guidedLength"] for p in subset) for i in [0,1]))
    print("\n## 同一输入、容量对和目标的长度对比\n")
    print("每条删除链各有 200 万项试验预算，完整方法另有 25 万次检索预算。"
          "“变短”指完整方法长度严格小于该基线。只计结果长度，未做等时比较。\n")
    comparison(both)
    print("\n仅保留每种页名相等模式首次出现的参数后，结果如下。\n")
    comparison(unique)
    print("\n## 最短性与事件\n")
    heading(["目标","原长中位数","贪心中位数","输出中位数","已证最短","预算中断","深度中断","另有短解"])
    for rows in zip(*both):
        # An earlier baseline may be a better feasible solution. Also
        # allow cross-goal information only where the goal is satisfied.
        alternate = 0
        for f,g in both:
            row = f if rows[0]["goal"]=="anomaly" else g
            candidates = [row["singleLength"],row["blocksLength"]]
            if row is f:
                candidates.append(g["length"])
            elif event(f)==original(f) and int(f["positions"].split()[-1]) == f["T"]:
                candidates.append(f["length"])
            if min(candidates) < row["length"]:
                require(not closed(row), row["id"])
                alternate += 1
        line(title(rows[0]["goal"]),median(cases[r["id"]]["length"] for r in rows),
             median(r["guidedLength"] for r in rows),median(r["length"] for r in rows),
             sum(closed(r) for r in rows),sum(r["stop"]=="budget" for r in rows),
             sum(r["stop"]=="depth" for r in rows),alternate)
    switched = sum(event(f)!=original(f) for f,g in both)
    page = sum(f["eventPage"]!=f["originalPage"] for f,g in both)
    strict = sum(g["floor"]>f["length"] for f,g in both)
    proved = [(f,g) for f,g in both if closed(f) and closed(g)]
    gaps = [g["length"]-f["length"] for f,g in proved]
    require(min(gaps)>=0, "fixed solution shorter than a certified free optimum")
    print("\n“另有短解”表示同一目标的其他删除基线或兼容的另一目标已给出更短证据。"
          "这列只统计已找到反例的条数。对其他中断结果不推断是否最优。\n")
    print(f"自由结果中 {switched:,} 条改变了反超事件，其中 {page:,} 条改变了反超页。"
          f"固定下界已超过自由解长度的有 {strict:,} 条。两种目标都已证最短的 {len(proved):,} 条中，"
          f"{sum(d>0 for d in gaps):,} 条必须付出额外长度，已证的最大差为 {max(gaps)} 项。")
    print("\n这里的分母是固定参数组合，不能解释为真实系统的发生概率或人节省的时间。")


if __name__ == "__main__":
    root = Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).parent/"results"/"workload"
    summarize(*inspect(root))
