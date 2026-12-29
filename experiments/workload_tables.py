"""Shared CSV checks for the development and confirmation workload grids."""
import csv
from itertools import product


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


SIZES = {"workload":(32,12284), "confirm":(48,12568), "third":(64,3940)}


def grid(group):
    """Reconstruct the predeclared grid separately from the C++ generator."""
    if group == "workload":
        seeds = (1009,1543,2203,3001)
        matrices = range(51,70,2), range(4,29), range(3,21)
        inplace = range(25,115), [17,18,19,20,21,22,23,25,27,29]
        heap = range(2,5), [29,47,67,89,113,149,191,229,283,347,419], [*range(2,10),11,13,16,19]
        merge = [55,91,138,211,305,447,659,923,1237], [3,5,7,8,12,13,16,21,24]
        control = [64,257,1024,4096], [5,8,12,20,33,48,80]
    elif group == "confirm":
        seeds = (10709,10937,11273,11717)
        matrices = range(72,91,2), range(8,39), [*range(4,18),19,21]
        inplace = range(129,149), range(9,32,2)
        heap = range(2,6), [41,73,109,151,197,241,293,349,409,461], [*range(2,11),12,14,16]
        merge = [101,193,389,769,1153], [4,7,8,9,11,13,15,17,19,23]
        control = [129,541,2053,6151], [7,11,17,23,31,41,53,71]
    elif group == "third":
        seeds = (13003,13613,14033,15331)
        matrices = range(93,122,4), range(17,51,3), range(5,24,2)
        inplace = range(149,166,2), range(9,32,2)
        heap = range(2,7), [181,251,337,431,509,613,733,839], [3,4,6,8,11,13,16,18,21,24]
        merge = [173,337,673,1301], [5,8,11,14,17,20]
        control = [333,1111,4449,8881], [9,15,27,35,49,73]
    else:
        raise ValueError("unknown grid")
    for kind, n, m, p in product(("row","tile"), *matrices):
        yield kind,n,m,p,0
    for n,p in product(*inplace):
        yield "inplace",n,0,p,0
    for d,n,p,s in product(*heap,seeds):
        yield "heap",n,d,p,s
    for n,p,s in product(*merge,seeds):
        yield "merge",n,0,p,s
    draws = seeds + (4003,5003,6007,7001) if group == "workload" else seeds
    for kind,n,w,s in product(("uniform","hot"), *control, draws):
        yield kind,n,w,0,s
    for n,w in product(*control):
        yield "cycle",n,w,0,0


def inspect(root, group="workload"):
    cases, pairs = {}, {}
    maximum, total = SIZES[group]
    for r in load(root, "cases"):
        key = r["id"]
        require(key not in cases and 1 <= r["unique"] <= r["length"] <= 100000, key)
        cases[key] = r
        fifo = [r[f"fifo{i}"] for i in range(1,maximum+1)]
        lru = [r[f"lru{i}"] for i in range(1,maximum+1)]
        require(len(r) == 10 + 2*maximum, key)
        require(lru == sorted(lru, reverse=True) and fifo[0] == lru[0], key)
        require(all(r["unique"] <= x <= r["length"] for x in fifo+lru), key)
        choices = [(i+1,j+1,y-x) for i,x in enumerate(fifo) for j,y in enumerate(fifo)
                   if i < j and y > x]
        choices.sort(key=lambda t: (-t[2],t[1]-t[0],t[0]))
        require(len(choices) == r["pairCount"], key)
        require(r["pairs"] == "|".join(f"{a}-{b}+{d}" for a,b,d in choices), key)
        if choices:
            pairs[key] = choices[0]
    expected = list(grid(group))
    require(len(cases) == len(expected) == total, "incomplete grid")
    for row, params in zip(cases.values(),expected):
        key = "-".join(str(p) for p in params if p)
        require(row["id"] == key, f"missing or out-of-order ID {key}")
        require(tuple(row[p] for p in ("kind","n","param","page","seed")) == params, key)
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


def family(r):
    return "heap"+str(r["param"]) if r["kind"] == "heap" else r["kind"]
