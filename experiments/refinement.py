"""Recompute the final-policy outcomes and compare them to the frozen baseline."""
import argparse
from pathlib import Path

from comparison_checks import audited, positions, replay
from workload_tables import SIZES, closed, family, heading, line, load, require
from tools.verify import accepts, details, replay_cuts, selected

CAP = 2_000_000


def references(old):
    return sum(old[f"{t}-{m}Refs"] or 0 for t in ("crossing","anomaly") for m in ("blocks","single"))


def check_chains(f, g, r, update, n):
    key = f["id"]
    uf, uc, floor = r["sharedFree"], r["sharedFixed"], r["fixedFloor"]
    if r["guidedFixed"]:
        uc = min(uc, f["guidedLength"])
    require(update["fixedStart"] == uc, key)
    used = 0
    for goal,old,end,skip in [("crossing",g,g["T"],"skipFixed"), ("anomaly",f,n,"skipFree")]:
        avoid = ""
        for method in ("blocks","single"):
            if (goal == "crossing" and uc == floor) or (goal == "anomaly" and uf == f["floor"]):
                break
            charged = r[f"{goal}-{method}Refs"]
            if method == "single":
                least = sum(range(uc-1,end))
                if least > CAP:
                    avoid = least
                    continue
            if charged == "":
                require(method == "blocks", key)  # identical guided start
                continue
            used += charged
            size = old[method+"Length"]
            uf = min(uf,size)
            if goal == "crossing" or r[method+"Fixed"]:
                uc = min(uc,size)
        require(update[skip] == avoid, key)
    require(used == update["chainRefs"] <= references(r), key)
    require((uf,uc) == (update["midFree"],update["midFixed"]), key)
    expected = 0 if uc == floor else min(CAP//8, 4*CAP-used)
    require(expected == update["allowance"] and 0 <= update["localRefs"] <= expected, key)


def check_update(case, f, g, r, update, raw):
    key = f["id"]
    n = case["length"]
    check_chains(f,g,r,update,n)
    guide = positions(update["guidePositions"],n)
    require(len(guide) == f["guidedLength"], key)
    before = positions(r["fixedPositions"],n)
    if update["midSource"] == "anomaly-guided":
        require(r["guidedFixed"], key)
        before = guide
    else:
        require(update["midSource"] == r["fixedSource"], key)
    after = positions(update["positions"],n)
    require(len(before) == update["midFixed"] and len(after) == update["fixed"], key)
    require(0 < update["small"] < update["large"] <= len(after), key)
    require(after[-1] == g["T"] and set(after).issubset(before), key)
    fixed = min(r["fixedLength"],len(guide)) if r["guidedFixed"] else r["fixedLength"]
    require(fixed == len(before), key)
    require(r["fixedFloor"] <= len(after) <= fixed <= r["fixedLength"], key)
    require(f["floor"] <= update["free"] == min(len(after), r["freeLength"]), key)
    require(r["finalLow"] <= update["low"] == max(0,r["fixedFloor"]-update["free"]), key)
    require(r["finalHigh"] >= update["high"] == len(after)-f["floor"], key)
    require(update["low"] <= update["high"], key)
    require(update["cutoff"] in (0,1) and (not update["cutoff"] or
            update["localRefs"] == update["allowance"]), key)

    changes = update["improvements"]
    groups = str(update["cuts"]).split("|") if update["cuts"] != "" else []
    cuts = [[] if s == "-" else list(map(int,s.split())) for s in groups]
    require(len(cuts) == changes and all(len(cut)<=2 for cut in cuts), key)
    require(changes <= update["passes"] <= 2*changes+2, key)
    require(update["fixedSource"] == ("local" if changes else update["midSource"]), key)
    free_origin = "local" if update["free"] < r["freeLength"] else r["freeSource"]
    require(update["freeSource"] == free_origin, key)
    require(len(after)+changes <= len(before) and (changes or after == before), key)
    if raw:
        pages,target = raw
        a, b = f["a"], f["b"]
        greedy = selected(pages,guide)
        require(accepts(greedy,guide,a,b,target) == bool(r["guidedFixed"]), key)
        restored = replay_cuts(pages,a,b,before,target,cuts,update["localRefs"])
        require(restored == after, key)
        kept = selected(pages,after)
        _, small, large = details(kept,a,b)
        require(accepts(kept,after,a,b,target) and (small,large) == (update["small"],update["large"]),key)


def checked(path, group, regenerate=False):
    cases, items = audited(path,group)
    changes = list(load(path,"refinement"))
    expected = [f["id"] for f,g,_ in items if not (closed(f) and closed(g))]
    require([r["id"] for r in changes] == expected, f"{group} update coverage")
    table = {r["id"]:r for r in changes}
    rows = []
    for f,g,r in items:
        case = cases[f["id"]]
        raw = replay(case,f,g,r) if regenerate else None
        update = table.get(f["id"])
        if update:
            check_update(case,f,g,r,update,raw)
        else:
            require(r["freeLength"] == f["floor"] and r["fixedLength"] == g["floor"], f["id"])
            update = dict(free=f["length"],fixed=g["length"],low=r["finalLow"],high=r["finalHigh"],
                          chainRefs=0, localRefs=0, improvements=0, cutoff=0, midSource=r["fixedSource"],
                          skipFree="",skipFixed="")
        rows.append(dict(id=f["id"],kind=family(case),first=f["id"]==f["representative"],
                         pattern=r["patternSHA256"],free=f,fixed=g,base=r,new=update))
    return cases, rows


def tighter(row):
    base, new = row["base"], row["new"]
    return base["finalHigh"] > new["high"] or base["finalLow"] < new["low"]


def spans(title, rows):
    line(title,len(rows),sum(closed(r["free"]) and closed(r["fixed"]) for r in rows),
         sum(r["base"]["beforeHigh"] == r["base"]["beforeLow"] for r in rows),
         sum(r["base"]["finalHigh"] == r["base"]["finalLow"] for r in rows),
         sum(r["new"]["high"] == r["new"]["low"] for r in rows),
         sum(r["new"]["high"] > r["new"]["low"] for r in rows),
         sum(r["new"]["low"] > 0 for r in rows),sum(map(tighter,rows)))


def comparison(batches):
    heading(["样本","正差","单独都已证","原区间唯一","初版唯一","现版唯一","现未定","至少多 1 项","比初版更窄"])
    for label, rows in batches:
        spans(label,rows)
        spans(label+"去重",[r for r in rows if r["first"]])
    print("\n“原区间”直接由单目标输出和集合包含关系计算，因此即使有一个单目标求解中断，"
          "差值也可能已经唯一。余下列比较第一次双目标实现与现版。再长的已验证上界也不表示最短解同样长。\n")
    heading(["参数批次","原宽度之和","初版宽度之和","现版宽度之和","中间解入选","联合删除缩短","联合删除触顶"])
    for label, rows in batches:
        line(label, sum(r["base"]["beforeHigh"]-r["base"]["beforeLow"] for r in rows),
             sum(r["base"]["finalHigh"]-r["base"]["finalLow"] for r in rows),
             sum(r["new"]["high"]-r["new"]["low"] for r in rows),
             sum(r["new"]["midSource"]=="anomaly-guided" for r in rows),
             sum(r["new"]["improvements"]>0 for r in rows), sum(r["new"]["cutoff"] for r in rows))
    print("\n区间宽度为上端减下端，单位为访问项。“中间解入选”指进入联合删除前固定目标采用自由的中间贪心解。"
          "若这份解随后又被缩短，两列都计入。\n")
    heading(["参数批次","目标","单独总长度","初版总长度","现版总长度","现比初版短","现已证最短","现仍有更短基线"])
    for title,rows in batches:
        for key,label in [("free","自由"),("fixed","固定")]:
            better, solved = 0, 0
            for r in rows:
                f, g, old, version = r["free"],r["fixed"],r["base"],r["new"]
                length = version[key]
                floor = f["floor"] if key == "free" else old["fixedFloor"]
                solved += length == floor
                for method in ("guided","single","blocks"):
                    shorter = g[method+"Length"] < length or (
                        (key=="free" or old[method+"Fixed"]) and f[method+"Length"] < length)
                    if shorter:
                        require(floor < length, f["id"])
                        better += 1
                        break
            line(title,label,sum(r[key]["length"] for r in rows),
                 sum(r["base"][key+"Length"] for r in rows),sum(r["new"][key] for r in rows),
                 sum(r["new"][key] < r["base"][key+"Length"] for r in rows),solved,better)
    print("\n“仍有更短基线”检查两目标的逐项、分块和引导删减结果，其中自由结果转给固定需要验证事件一致且末步反超。"
          "为零只说明这些候选没有给出反例。\n")
    heading(["参数批次","跳过逐项链","初版额外重放","现版额外重放","现版前缀处理","合计计费变化"])
    for title,rows in batches:
        old = sum(references(r["base"]) for r in rows)
        actual = sum(r["new"]["chainRefs"] for r in rows)
        local = sum(r["new"]["localRefs"] for r in rows)
        skipped = sum(r["new"][key]!="" for key in ("skipFree","skipFixed") for r in rows)
        change = f"{(actual+local-old)*100/old:+.1f}%" if old else "—"
        line(title,skipped,old,actual,local,change)
    print("\n这里只算两种比较方法在两份单目标求解之外的试删费用。重放项与联合删除处理的前缀位置都占一个试删额度。"
          "最后一列比较额度占用，不代表耗时比例。逐项链的下限按每一项求和复核，不能用于分块删除。")


def third(cases, rows, known):
    print("\n## 第三批的构成和单目标基线\n")
    unique = {r["pattern"] for r in rows}
    print(f"3,940 个参数共 {sum(r['length'] for r in cases.values()):,} 次数组或控制序列访问，"
          f"扫描 1 至 64 框得到 {sum(c['pairCount'] for c in cases.values()):,} 对异常。"
          f"{len(rows):,} 个参数有正差，只求解排序第一对。"
          f"{len(unique):,} 种正差模式中有 {len(unique & known):,} 种与前两批正差输入的规范序列摘要相同。\n")
    heading(["组别","参数","正差","异常对","单独都已证","现版差值唯一","现版比初版窄","已知须多留"])
    for name in dict.fromkeys(family(c) for c in cases.values()):
        group = [c for c in cases.values() if family(c)==name]
        sub = [r for r in rows if r["kind"]==name]
        line(name,len(group),len(sub),sum(c["pairCount"] for c in group),
             sum(closed(r["free"]) and closed(r["fixed"]) for r in sub),
             sum(r["new"]["high"] == r["new"]["low"] for r in sub),
             sum(map(tighter,sub)),sum(r["new"]["low"]>0 for r in sub))
    print("\n删除链各有 200 万项试验重放上限。与各自目标下的三种基线比较，按证据长度计数。\n")
    heading(["目标","基线","基线单删未查完","单目标短 / 同长 / 长","现版短 / 同长 / 长"])
    for key,title in [("free","自由"),("fixed","固定")]:
        for method,label in [("single","逐项"),("blocks","分块"),("guided","引导删减")]:
            def better(variant):
                delta = [r[key][method+"Length"]-(r["new"][key] if variant else r[key]["length"]) for r in rows]
                return " / ".join(map(str,(sum(d>0 for d in delta),delta.count(0),sum(d<0 for d in delta))))
            line(title,label,sum(r[key][method+"Status"]=="partial" for r in rows),better(False),better(True))
    print("\n三批网格的取值范围、容量上限与规模不同。分开比较，不能把其中的异常比例解释成自然频率或性能收益。")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).parent/"results")
    parser.add_argument("--replay",action="store_true",help="regenerate positive records and check every successful cut")
    args = parser.parse_args()
    batches, known = [], set()
    for title,group in zip(("第一批","第二批","第三批"),SIZES):
        cases, rows = checked(args.root/group,group,args.replay)
        if group != "third":
            known.update(r["pattern"] for r in rows)
        batches.append((title,rows))
    print("# 双目标比较的最终复验\n")
    print("由 [refinement.py](../refinement.py) 从三批原始表格重建。"
          "[第一批](workload/README.md)、[第二批](confirm/README.md)参与过设计。"
          "对现版的未见参数验证只用[第三批](third/README.md)。每批按参数计数，另列正差输入按页名相等模式去重的结果。\n")
    comparison(batches)
    third(cases,rows,known)


if __name__ == "__main__":
    main()
