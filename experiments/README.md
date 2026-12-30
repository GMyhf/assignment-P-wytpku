# 从一条证据复核到整批实验

命令都从仓库根目录运行。只想动手操作，可回到[两分钟演示](../README.md)与[示例表](../examples/README.md)。实验使用 Node.js 20+、Python 3.10+ 标准库、C++17 编译器、Make 和常见 Unix 命令。只有浏览器计时另用 Playwright 和 Chrome。重建的文件写入 `build/`，归档数据在 `experiments/results/`。

## 先看一个能推翻贪心的例子

`restore` 固定容量 3→4。第一条命令应给出 15 项单删不可约，第二条从完整的 16 项重新选下标，得到 12 项，第三条用列表枚举所有子集。从具体页号到贪心和最短解的对应关系可看[手推表](../docs/walkthrough.md)。

```sh
node cli.mjs examples/restore.txt --search 0
node cli.mjs examples/restore.txt
node cli.mjs examples/restore.txt --json | python3 tools/verify.py - --input examples/restore.txt --require-shortest
```

## 按问题选择检查

| 你想检查什么 | 在根目录运行 | 输出和方法 |
|---|---|---|
| 3→4 为什么至少 12 项，换容量还成立吗 | `make bounds event-bounds gaps` | [通用公式](../docs/bound.md)、[事件限制](../docs/loads.md)、[间隔限制](../docs/gap.md)。C++ 状态搜索的 [BFS](results/bfs.csv)、[优先级](results/priority.csv)、[装入次序](results/event-bounds.csv)、[间隔](results/gaps.csv) |
| 如果只在已知最短解的记录上施压，会失败吗 | `make challenge` | [固定种子和 18 对容量](challenge.md)，保留[失败输入](results/challenge-failures.csv)。专门让贪心失败，不能估计自然发生率 |
| 小规模真值是否支持搜索和最短性判断 | `make census-audit census-sample` | [短串普查](results/census/README.md)的统计与三个批段。`make census-cases check-catalog` 检查代表模式、子集求解器和目录。`make census-full` 重建全部 31 格，可用时数小时 |
| 上限紧或页号改变时，有效区间还能包住真值吗 | `make verify-repeats` | [连续重复与改名](repetitions.md)产生 12,104 份报告，Python 从原记录核对区间和证据，[逐例结果](results/repetitions.csv) |
| 会不会只对刻意编排的页号有效 | `make matrix` | [C++ 矩阵乘法](../docs/matrix.md)产生逻辑页号，逐项与另一套下标计算对照。[735 组结果](results/matrix.csv) |
| 大侧第一次超过后会维持多久 | `make histories` | [正差段与区间查询](../docs/history.md)，[逐例段数与极值](results/histories.csv) |
| 同一份输入多保留几项，能解释原来那一页吗 | `make workload-audit compare-replay` | 从三批 CSV 检查统计，并按参数重建所有正差记录，用 Python 重放证据和联合删除。[三批汇总](results/refinements.md) |
| 策略能否从头复现，是否挑过参数 | `make workloads-sample confirm-sample third-sample` | 部分参数和访问次序交叉验证。去掉 `-sample` 重建全部三批数据，逐文件比较。见下表 |
| 省了试删次数也省时间吗，画面更新要多久 | `make time-audit time-sample` | 用归档重建[正式时间表](results/time/summary.md)，另跑小规模正确性检查。重测见[计时说明](time/README.md)和[代价分析](results/time/README.md) |

## 三批输入各自的用途

三批都先登记取值范围，保留没有异常的记录。前两批提供了后续改动依据，因此只拿第三批判断改动在新参数上能否成立。输入由本项目 [C++ 程序](workloads.cpp)记录数组的逻辑读写顺序，另有均匀、热点和周期控制组。各批正差数按**参数**计，可能出现同一条规范序列。每个参数只缩减排序第一的容量对。

| 阶段 | 正差参数 | 判断与反例 |
|---|---:|---|
| [第一批](results/workload/README.md) · [方案](protocol.md) | 1,039 | 分开做两个目标会漏用已经找到的证据。[分块转置](../docs/compare.md)可从固定 179 项降到 55 项 |
| [第二批](results/confirm/README.md) · [方案](protocol-compare.md) | 2,180 | 五叉堆中自由目标的中间解被漏掉。补上此候选，检查剩余额度并尝试[联合删除](../docs/local.md) |
| [第三批](results/third/README.md) · [方案](protocol-third.md) | 757 | 比较同两份解，现版收紧 62 个区间，其中 3 个新得到精确差。收紧均来自联合删除，新增的中间解没有入选。移动热点仍有 [4,938] 的宽区间 |

这些实验回答的是证据能否复现、能否进一步缩短、能证明多少。给比较模式的允许总工作量比单目标大。速度另按[计时协议](protocol-time.md)配对测量。没有从人工参数网格推算真实系统缺页率或使用者节省的时间。
