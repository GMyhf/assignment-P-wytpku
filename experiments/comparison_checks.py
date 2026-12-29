"""Audit both stages of the comparison against the two single-goal tables."""
from hashlib import sha256
from pathlib import Path
import re
import subprocess
import sys

from workload_tables import event, inspect, load, original, require

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from tools.verify import details, gap_check, original_event, selected


def positions(text, end):
    indices = list(map(int, text.split()))
    require(sorted(set(indices)) == indices and 1 <= indices[0] <= indices[-1] <= end, text)
    return indices


def replay(case, f, g, row):
    """Optional slower path. Regenerate raw pages, then use literal Python lists."""
    key = case["id"]
    # No file paths from the data. The generator accepts a registered ID.
    require(re.fullmatch(r"[a-z]+(-[0-9]+)+", key), key)
    raw = subprocess.check_output([str(ROOT/"build"/"workloads"), key])
    pages = list(map(int, raw.split()))
    codes = {}
    pattern = " ".join(str(codes.setdefault(x, len(codes))) for x in pages)
    require(sha256(pattern.encode()).hexdigest() == row["patternSHA256"], key)
    require(len(pages) == case["length"] and len(codes) == case["unique"], key)
    a, b = f["a"], f["b"]
    source, small, large = details(pages, a, b)
    require(small == case[f"fifo{a}"] and large == case[f"fifo{b}"], key)
    target = original_event(source["explanation"]["crossing"], range(1,len(pages)+1))
    require(tuple(target.values()) == original(f), key)
    m = b-a+1
    bound = max(a+1,2*m) + m + b + 2
    gap = gap_check(pages, target, a, b, bound)
    for name in ["distinct","width","earliest","room","bridges","lower"]:
        expected = gap[name] if gap else None
        require(row[name] == ("" if expected is None else expected), key)

    def run(text, fixed):
        indices = positions(text,len(pages))
        data, left, right = details(selected(pages,indices),a,b)
        e = original_event(data["explanation"]["crossing"],indices)
        require(right > left and e, key)
        if fixed:
            require(data["firstCross"] == len(indices) and target == e, key)
        return left, right, tuple(e.values())

    if row["gapPositions"]:
        run(row["gapPositions"], True)
    for label, old in (("free",f), ("fixed",g)):
        pinned = label == "fixed"
        require(run(old["positions"],pinned) == (old["small"],old["large"],event(old)), key)
        actual = run(row[label+"Positions"],pinned)
        expected = tuple(row[label+k] for k in ("Page","S","B","E","T"))
        require(actual == (row[label+"Small"],row[label+"Large"],expected), key)
    return pages, target


def check_costs(f, g, r, key):
    # All comparison chains use the independently rerun baseline budgets.
    for name,old in [("anomaly",f),("crossing",g)]:
        for method in ("blocks","single"):
            refs = r[name+"-"+method+"Refs"]
            if refs != "":
                require(refs == old[method+"Refs"], key)
    start = min(g["length"],f["length"] if r["answerFixed"] else g["length"])
    possible = (start > r["fixedFloor"] and f["b"] == f["a"]+1 and f["b"] >= 6
                and f["B"] < f["S"])
    require(0 <= r["gapOps"] <= 250000 and bool(r["gapOps"]) == possible, key)
    if r["gapPositions"]:
        pos = positions(r["gapPositions"], f["T"])
        require(pos[-1] == f["T"] and r["fixedFloor"] <= len(pos) < start, key)
        require(possible and all(i in pos for i in original(f)[1:]), key)


def verify_sources(case, f, g, r):
    key = case["id"]
    lf, lc = f["floor"], r["fixedFloor"]
    uf, uc = f["length"], g["length"]
    rebuilt = len(r["gapPositions"].split()) if r["gapPositions"] else None
    require(lc == max(lf,g["floor"],r["lower"] or 0), key)
    require(all(r[v+"Fixed"] in (0,1) for v in ["single","blocks","guided","answer"]), key)
    matches = (event(f) == original(f) and int(f["positions"].split()[-1]) == f["T"])
    require(r["answerFixed"] == matches, key)
    shared_c = min(uc, uf if matches else uc, rebuilt or uc)
    require(r["sharedFixed"] == shared_c and r["sharedFree"] == min(uf,shared_c), key)
    for label, old, lower in [("free",f,lf),("fixed",g,lc)]:
        size = r[label+"Length"]
        pos = positions(r[label+"Positions"],case["length"])
        require(lower <= size <= min(old["length"],old["blocksLength"],old["singleLength"]), key)
        require(len(pos) == size and 0 < r[label+"Small"] < r[label+"Large"] <= size, key)
        final_event = tuple(r[label+k] for k in ["Page","S","B","E","T"])
        require(all(i in pos for i in final_event[1:]), key)
        if label == "fixed":
            require(final_event == original(g) and pos[-1] == g["T"], key)
        source = r[label+"Source"]
        if source == "gap":
            require(r["gapPositions"] == r[label+"Positions"], key)
        elif source in ("anomaly","crossing"):
            baseline = f if source == "anomaly" else g
            require(baseline["positions"] == r[label+"Positions"] and event(baseline) == final_event, key)
            require((baseline["small"],baseline["large"]) == (r[label+"Small"],r[label+"Large"]), key)
        else:
            goal, method = source.split("-")
            baseline = f if goal == "anomaly" else g
            require(r[source+"Refs"] != "" and baseline[method+"Length"] == size, key)
            if label == "fixed" and goal == "anomaly":
                require(r[method+"Fixed"], key)
    for s in ("single","blocks","guided"):
        if r[s+"Fixed"]:
            require(lc <= f[s+"Length"], key)
    require(r["freeLength"] <= r["fixedLength"], key)

    lo, hi = 0, case["length"]
    for stage,u,v,k in [("before",uf,uc,g["floor"]),
                        ("shared",r["sharedFree"],r["sharedFixed"],lc),
                        ("final",r["freeLength"],r["fixedLength"],lc)]:
        low, high = (r[stage+x] for x in ("Low","High"))
        require((low,high) == (max(0,k-u), v-lf), key)
        require(lo <= low <= high <= hi, key)
        lo, hi = low, high
    require(r["freeLength"] <= r["sharedFree"] and r["fixedLength"] <= shared_c, key)
    check_costs(f, g, r, key)


def audited(root, group, check_pages=False):
    cases, both = inspect(root,group)
    rows = list(load(root,"comparison"))
    require(len(rows) == len(both), "missing comparisons")
    representatives = {}
    output = []
    for (f,g),r in zip(both,rows):
        key = r["id"]
        require(key == f["id"] and re.fullmatch("[0-9a-f]{64}",r["patternSHA256"]), key)
        rep = representatives.setdefault(r["patternSHA256"],key)
        require(f["representative"] == rep, key)
        verify_sources(cases[key],f,g,r)
        if check_pages:
            replay(cases[key],f,g,r)
        output.append((f,g,r))
    return cases, output
