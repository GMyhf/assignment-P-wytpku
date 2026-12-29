# 拿到 JSON 后怎样核验

网页“导出 JSON”与命令行 `--json` 使用同一个转换函数。它们包含输入的全部数值页号（分隔符和前导零已归一化），不含本机路径。只导出自己有权分享的记录。网页不需要联网。

在仓库根目录，用 Python 3 的标准库即可核验现有文件。以下用 CLI 代替下载动作。

```sh
node cli.mjs examples/restore.txt --json > result.json
python3 tools/verify.py result.json --input examples/restore.txt --require-shortest
node cli.mjs examples/two-turns.txt --json | python3 tools/verify.py -
make verify
```

- 不提供 `--input` 时只核对 JSON 内嵌记录。提供时逐个比对外部页号，建议对导入文件这样做。
- 返回 0 表示所做检查通过。返回 1 表示文件格式或核验失败。加 `--require-shortest` 后，如果没有正差证据、没达到最短或无法独立确认最短，核验器返回 2。命令行用法错误也会由参数解析器返回 2。
- `restore.txt` 应得到 FIFO 11→12，证据 9→10。独立穷举 65,536 个下标子集，恰有一个 12 项最短解。只在贪心留下的 15 项里枚举，最短是 15 项。
- `examples/budget.txt --pair 48 70` 的默认报告可通过有效性核验。要求独立确认最短时会返回 2。把搜索预算增至 `--search 2000000`，证据长度将达到通用下界 144。

## 核对的层次

1. [Python 程序](../tools/verify.py) 不依赖产品代码。用 `OrderedDict` 按容量重算 FIFO、LRU 全曲线和异常对。另用普通列表一步一步模拟，直接记录实际逐出时刻，复核首次分岔、仅大侧缺页、首次正差和关键页事件。
2. 核对下标严格递增、映射不越界、页号相符。分别从两个空队列验证贪心与最终证据。对贪心最后一轮宣称已检查的位置全部重做一次单删。检查预算和输出统计之间的必要关系。不会逐条重现生产算法的搜索日志或证明它按特定次序访问了某个节点。
3. 原输入不超过 20 项且选定容量对总差为正时，对所有长度用 `itertools.combinations` 枚举每一种下标组合，完全不依赖长度公式和产品剪枝，核对最优长度是否在声明的区间。即使原分析超预算，小型独立核验仍能报告实际最优值。
4. 超过 20 项时，只有证据达到[通用下界](bound.md)、固定模式中的[装入次序下界](loads.md)或[配对区间下界](interval.md)才按定理确认最短性。配对区间在 Python 中用二分和差分数组独立计算。固定目标的更强下界只证明条件最短。核验器不能仅凭汇总 JSON 证明某些长度在特定输入上已经搜尽。大输入中高于适用定理下界的区间左端也未独立证实。核验通过不代表文件来源真实、数据代表某个设备或全部统计过程可还原。

## 字段

`schema` 为 `cachescope/1`。页号、容量、长度均为十进制整数。界面与 JSON 的位置从 1 开始，`fifo`、`lru` 数组的第一个元素对应 1 框。

| 字段 | 含义 |
|---|---|
| `goal` | `anomaly` 自由复现，`crossing` [保留原首次反超事件](crossing.md)。以下证书和穷举均针对当前目标 |
| `pages, length, unique` | 完整数值序列、访问数、不同页数 |
| `maximum, fifo, lru, pairs` | 容量上限、两种策略的原序列缺页曲线、所有 FIFO 正差容量对 |
| `a, b, delta, bound` | 选定的小容量、大容量、原记录最终大减小、该容量对在任何冷启动日志中的通用下界。不可行时下界为 `null` |
| `firstSplit, firstGain, firstCross` | 首次命中结果不同、首次仅大侧缺页、首次累计差为正。未发生为 `null` |
| `explanation` | 正负事件数、配对数、首个未配对的正事件和反超事件的装入、淘汰及重访记录 |
| `evidence` | 仅在选定对总差为正时生成，否则为 `null`。其内 `positions` 是原下标，`pages` 是证据页。`small, large, delta, lru`、事件步号和解释都来自重新冷启动 |
| `evidence.greedy, evidence.stats` | 中间结果状态、原下标和删减预算。`checked` 是对最终贪心序列从头重查的项数，可能大于精确证据长度 |
| `evidence.event` | 将证据首次反超的页、两次装入、逐出与重访映射回原位。固定目标还要逐项与原事件核对，并在最后一步首次反超 |
| `evidence.search` | `eventLower` 是考虑装入先后的下界。若配对区间进一步提高下界，`overlap` 为最大公共长度，否则为 `null`。`lower` 是最终起点，`upper` 为贪心长度。`closed / found / budget / depth` 对应排尽更短层、找到解、用完操作、深度受限 |
| 搜索计数 | `states + bindings` 是计费操作。`direct` 是原位试探次数，已计入 `states`，其余是抽象搜索节点。重建从 `anchors` 次重访起步，`anchorOps` 已计入 `bindings`。`plans` 仅统计生成的完整抽象路径 |
| `evidence.floor, evidence.status` | 当前最优长度的下界及保证。`bound` 达通用下界，`exact` 输入内最短，`single` 逐项不可约，`partial` 已验证有效但单删未查完 |

[反向测试](../tests/verify_test.py) 主动篡改下标、页号、事件、计数和状态，还将一条表面一致的 15 项局部结果改称最短。核验器应拒绝这些文件。

## 双目标 JSON

```sh
node cli.mjs examples/crossing.txt --compare --json | python3 tools/verify.py - --require-shortest
node cli.mjs examples/transpose.txt --max 32 --compare --json | python3 tools/verify.py - --require-shortest
```

[双目标对比](compare.md)使用 `schema = cachescope/compare/2`。仍能核验实验初版 `cachescope/compare/1`。其中 `free`、`fixed` 分别是两份未经改写的单目标报告。若原记录在所选容量对下没有总量异常，`fixed` 和 `comparison` 均为空。

| `comparison` 子字段 | 含义 |
|---|---|
| `gap` | [装入间隔计数](gap.md)的各个量和下界。`distinct` 含逐出请求页可能的提前出现，`width` 将它去掉。`earliest, room, bridges` 分别是 $I_0$、它和 $S$ 间的其他页种数、两段可共用页数 $K$。当 $B$ 必不具备配对条件时 `bridges` 为空 |
| `operations, attempts` | 额外构造操作数、尝试得到的候选原位及各删除链重放量。构造标为 `gap`，只在成功缩短时加入列表，重放量一栏留空 |
| `shared, final` | 相互转用与间隔重建之后、再加额外删除之后的两份结果。第二版 `shared` 也可转用自由贪心解。`free, fixed` 的 `floor, upper, source` 分别是下界、可用证据长度、来源。`extra` 为固定最优长度减自由最优长度的区间 |
| `skipped, preLocal, local` | 第二版新增。跳过的逐项路线及所需最少试删量、联合删除前的结果、联合删除统计。`local.cuts` 每一行是一次成功时主动删掉的至多两个原下标。核验器逐轮重放，独立去掉新出现的双命中，核对固定事件和最终原位 |
| `bestFree, bestFixed` | 最终两份解。各含来源、原位、事件、双侧缺页数和 `fixed` 标记，后者说明这份解能否满足固定条件 |

核验器会核对同一输入和容量、相同预算、事件及每条候选，按题意重算间隔、是否能转用、选择和差值区间。它检查计费的必要条件，不重跑每次试删或每个构造分支。超过 20 项时，也接受由 `docs/gap.md` 和目标包含关系给出的下界，不能独立证明的检索下界不会用于确认最优。`--require-shortest` 要求两份**最终证据**都独立确认最短。
