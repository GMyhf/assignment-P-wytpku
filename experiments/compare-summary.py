"""Generate an audit and a Chinese summary of the two-goal measurements."""
import argparse
from collections import Counter
from pathlib import Path

from comparison_checks import audited
from workload_tables import family, heading, line, load, require


def widths(row, stage):
    return row[stage+"High"] - row[stage+"Low"]


def source_cost(row):
    return sum(row[p+"-"+m+"Refs"] or 0 for p in ("crossing","anomaly") for m in ("blocks","single"))


def span_summary(items):
    heading(["阶段", "差值唯一", "仍为区间", "已知必须多留", "已证最大差", "区间宽度之和", "比首轮更窄"])
    for key,title in [("before","各自单独求解"), ("shared","转用、计数与重建"), ("final","再加额外删除链")]:
        solved = [r[key+"Low"] for _,_,r in items if not widths(r,key)]
        strict = sum(r[key+"Low"] > 0 for _,_,r in items)
        line(title,len(solved),len(items)-len(solved),strict,max(solved,default="—"),
             sum(widths(r,key) for _,_,r in items),
             sum(widths(r,key) < widths(r,"before") for _,_,r in items))


def solution_summary(items):
    heading(["目标", "原已证", "现已证", "现未证", "缩短", "下界提高", "原总长度", "现总长度", "现另有短解"])
    for label,title in [("free","自由"), ("fixed","固定")]:
        proved = before = improved = raised = total = current = better = 0
        for f,g,r in items:
            old = f if label == "free" else g
            lower = f["floor"] if label == "free" else r["fixedFloor"]
            length = r[label+"Length"]
            proved += lower == length
            before += old["floor"] == old["length"]
            raised += old["floor"] < lower
            improved += length < old["length"]
            total += old["length"]
            current += length
            alternatives = [g[name+"Length"] for name in ("single","blocks","guided")]
            alternatives.extend(f[name+"Length"] for name in ("single","blocks","guided")
                                if label == "free" or r[name+"Fixed"])
            if min(alternatives) < length:
                require(min(alternatives) >= lower and length > lower, r["id"])
                better += 1
        line(title,before,proved,len(items)-proved,improved,raised,total,current,better)


def lengths(items):
    heading(["目标", "基线", "基线未完成单删", "单目标更短 / 同长 / 更长", "比较后更短 / 同长 / 更长"])
    for label,title,i in [("free","自由",0), ("fixed","固定",1)]:
        for name,method in [("single","逐项"), ("blocks","分块再逐项"), ("guided","引导删减")]:
            def count(final):
                diffs = [p[i][name+"Length"]-(p[2][label+"Length"] if final else p[i]["length"])
                         for p in items]
                return " / ".join(str(x) for x in (sum(x>0 for x in diffs),diffs.count(0),sum(x<0 for x in diffs)))
            line(title,method,sum(p[i][name+"Status"] == "partial" for p in items),count(False),count(True))


def budget(items):
    heading(["操作", "发生条数", "累计计费", "单条最大", "计量单位"])
    records = [r for _,_,r in items]
    for desc,counts,unit in [
        ("两份原试删",[f["guidedRefs"]+g["guidedRefs"] for f,g,_ in items],"访问项"),
        ("两份原检索",[f["ops"]+g["ops"] for f,g,_ in items],"检索操作"),
        ("另加间隔构造",[r["gapOps"] for r in records],"构造操作"),
        ("另加删除链",[source_cost(r) for r in records],"访问项"),
    ]:
        line(desc,sum(x>0 for x in counts),sum(counts),max(counts,default=0),unit)
    print("\n下表按最后采用的来源计数。同长优先保留各目标自己的原解，随后按尝试顺序破平局。\n")
    counts = [Counter(r[goal+"Source"] for r in records) for goal in ("free","fixed")]
    heading(["来源", "自由选择", "固定选择"])
    for key in ["anomaly","crossing","gap","crossing-blocks","crossing-single","anomaly-blocks","anomaly-single"]:
        line(key,*(c[key] for c in counts))
    active = [r for r in records if r["lower"]]
    stronger = sum((r["lower"] or 0) > max(f["floor"],g["floor"]) for f,g,r in items)
    rebuilt = sum(bool(r["gapPositions"]) for r in records)
    early = sum(widths(r,"before") > widths(r,"shared") for r in records)
    late = sum(widths(r,"shared") > widths(r,"final") for r in records)
    print(f"\n{len(active):,} 条适用间隔计数，{stronger:,} 条由此提高固定下界。"
          f"间隔构造成功缩短 {rebuilt:,} 条。转用、计数和重建合在一起收紧了 {early:,} 条差值区间，"
          f"继续尝试额外删除使 {late:,} 条进一步变窄。后两个集合可能有重叠。")


def summarize(cases, items, confirm, previous):
    unique = [p for p in items if p[0]["id"] == p[0]["representative"]]
    print("# 双目标比较" + ("的第二批复验" if confirm else "在第一批开发集上的复测") + "\n")
    print("参数和判据见" + ("[第二批登记](../../protocol-compare.md)" if confirm else
          "[第一批登记](../../protocol.md)，这一批已参与比较方法的设计") + "。"
          "[原曲线](cases.csv)、[两条独立路线](evidence.csv)和[双目标结果](comparison.csv)按 ID 连接。"
          "本页由 [compare-summary.py](../../compare-summary.py) 生成。\n")
    print(f"共 {len(cases):,} 组参数，扫描 1 至 {48 if confirm else 32} 框，"
          f"{sum(r['length'] for r in cases.values()):,} 次逻辑访问。"
          f"{len(items):,} 条输入出现 {sum(r['pairCount'] for r in cases.values()):,} 对总量异常，"
          f"其中按页名相等关系共有 {len(unique):,} 种正差输入。每条只处理排序第一对。")
    if confirm:
        old = {r["patternSHA256"] for r in load(previous,"comparison")}
        repeats = sum(r["patternSHA256"] in old for _,_,r in unique)
        print(f"其中有 {repeats:,} 种的规范页号序列摘要也出现在先前开发集的正差记录中。")
    print("\n## 各算法与对照组\n")
    heading(["组别","参数","有异常","异常对","差值唯一","证实需多留","区间变窄","自由变短","固定变短"])
    for name in dict.fromkeys(family(r) for r in cases.values()):
        group = [p for p in cases.values() if family(p) == name]
        sub = [p for p in items if family(cases[p[0]["id"]]) == name]
        line(name,len(group),len(sub),sum(p["pairCount"] for p in group),
             sum(not widths(r,"final") for _,_,r in sub),sum(r["finalLow"] > 0 for _,_,r in sub),
             sum(widths(r,"before") > widths(r,"final") for _,_,r in sub),
             sum(f["length"]>r["freeLength"] for f,_,r in sub),
             sum(g["length"]>r["fixedLength"] for _,g,r in sub))
    print("\n## 保留反超需要多留几项\n")
    print("区间宽度为上端减下端，以访问项计。差值唯一指宽度为零。首轮也使用固定解是自由解这一事实计算差值范围。"
          "“已证最大差”只对差值唯一的记录取最大值，未证的例子可能更大。\n")
    span_summary(items)
    print("\n“现另有短解”检查所有测得的兼容删除基线，包括因目标已解而跳过的另一目标路线。"
          "没有发现更短答案仍可能只是尚未找到。\n")
    solution_summary(items)
    print("\n## 同样记录上的删除基线\n")
    lengths(items)
    print("\n## 每种正差模式只计第一次\n")
    span_summary(unique)
    print()
    solution_summary(unique)
    print("\n## 额外工作量与来源\n")
    print("各份试删重放最多 200 万项，各份检索或构造最多 25 万次。单位不能混合相加。"
          "不含扫描、建表、额外独立对拍或展示，未测等时收益。\n")
    budget(items)
    print("\n上述参数与程序之间可能相关，结果限于登记网格。它们不能给出自然发生概率或人节省的时间。")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--confirm", action="store_true")
    parser.add_argument("--replay", action="store_true", help="regenerate and replay every positive input")
    parser.add_argument("--root", type=Path, default=Path(__file__).parent/"results")
    args = parser.parse_args()
    previous = args.root/"workload"
    path = args.root/"confirm" if args.confirm else previous
    summarize(*audited(path,args.confirm,args.replay),args.confirm,previous)
