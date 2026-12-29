# 怎样复核一组算法输入

[实验登记](../../protocol.md) 定义全部参数，时间顺序可在 Git 的 `a7c06d4` 和 `86a47fb` 中核对。`cases.csv` 和 `evidence.csv` 由 `86a47fb` 干净副本的 C++ 与 Node 程序写出，默认搜索与 `5d8b4e6` 相同。这里保留第一次完整运行的结果。后续利用本表发现问题的功能，不能再把本表当作未见测试。

后来用 `18631a4` 的干净副本逐字节复现这两份表，并增加[双目标报告](comparison.md)和[原始比较数据](comparison.csv)。此时表中记录用于开发，另换[第二轮参数](../confirm/README.md)复验。两批比较表的列说明见后者。

修改候选选择和追加删除后，`8a09d67` 又一次按字节复现前三张表，另加 [refinement.csv](refinement.csv)。这张表保存现版与初版可能不同的记录。[三批汇总](../refinements.md)和[新列定义](../third/README.md)适用于当前命令行与网页的双目标模式。

在项目根目录运行，生成的副本全在 `build/`。

```sh
make workload-audit      # 用 Python 重查三批表格，重算汇总并比较
make workloads-sample    # 另用 JS 核对访问顺序，79 条输入重做全流程
make workloads           # 12,284 条，重做全流程后逐字节核对四份 CSV
```

[汇总与限制](summary.md) 统计所有组别中的反例，也列出按页名相等模式去重的结果。`workload-audit` 只查表内一致性。`workloads` 还重新运行数组算法、核对曲线、回放原位证据并检查单删声明。`--sample` 从序号 0 开始，每隔 157 个取一条，模式代表只在抽样中选取。二者都不穷举长记录的子序列。

## 复现一条原记录

```sh
make build/workloads
./build/workloads --list | head
./build/workloads row-53-21-11 > build/row.txt
node cli.mjs build/row.txt --max 32 --keep-crossing
node cli.mjs build/row.txt --max 32 --keep-crossing --json | python3 tools/verify.py - --input build/row.txt --require-shortest
```

更换为 [cases.csv](cases.csv) 第一列中的任一 `id` 即可。只支持登记网格中的标识。`row-53-21-11` 表示转置一个 53 行 21 列的矩阵，每页 11 个元素，共读写 2226 次。固定 30→31 框的原反超，单删、分块再单删、引导贪心所得证据长度分别为 2045、1512、377，搜索后 66 项，恰达下界。此处的单删和分块结果包含触及预算的情况。

## 各列含义

- `cases.csv` 一行一个参数。`kind,n,param,page,seed` 依次表示算法、主规模、第二参数（列数、堆分支数或页种上限）、每页元素数、种子。没有用到的数值填 0。`length,unique` 是访问总数、不同页数。`pairs` 按选对顺序，以 `|` 分隔，每项为 `小容量-大容量+多缺页数`。`fifo1…fifo32,lru1…lru32` 是完整记录的缺页数。
- [evidence.csv](evidence.csv) 每个正差参数两行，`anomaly` 保留总量正差，`crossing` 固定第一次反超。`representative` 为正差输入按首次出现次序重新编号后，第一次遇到这一模式的参数。`originalPage,S,B,E,T` 是原反超页、小侧装入、大侧装入、大侧逐出和重访。所有访问原位从 1 开始。
- `single,blocks,guided` 三组列各记长度、停止状态、最后连续排除的单删个数、试验处理的总项数。`partial` 只做完一部分，`single` 排除了全部单删，`bound` 已达通用下界。`guided` 即完整方法的中间上界。
- `length,small,large` 为完整方法的证据长度和两侧缺页数。`initial,floor` 分别是搜索前与停止时的已知下界。`status` 另可能为 `exact`，表示已证最短但长于通用下界。`stop` 为停止原因，`ops` 是搜索计费操作，`direct,anchorOps` 是其中两个子项。`eventPage,smallLoad,largeLoad,eviction,revisit` 是重放所得事件的原位，`positions` 为完整证据的原下标。
- 这里只保存有确定性含义的结果，未把中途计费操作等同于机器时间。逻辑页访问范围、参数相关性和比较预算见实验登记。
