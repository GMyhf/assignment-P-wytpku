# 12 份输入与预期结果

在仓库根目录执行。最左列是原始文本。把相应选项接在文件名后。单独运行看自由目标的贪心和搜索，再加 `--compare` 看两目标联合求解后的结果。命令行默认扫到 8 框。`--pair` 单独给出时，扫描上限至少覆盖所选的大容量。

```sh
node cli.mjs examples/restore.txt --steps
node cli.mjs examples/crossing.txt --compare
node cli.mjs examples/row.txt --max 32 --compare
node cli.mjs examples/row.txt --max 32 --compare --json | python3 tools/verify.py - --input examples/row.txt --require-shortest
```

| 文件 | 选项 | 访问数 | 容量 | 原缺页数 | 首次反超 | 自由贪心→单独求解 | 比较后自由／固定 |
|---|---|---:|---|---|---:|---|---|
| [classic](classic.txt) | 无 | 12 | 3→4 | 9→10 | 12 | 12→12 | 12／12 |
| [tie](tie.txt) | 无 | 13 | 3→4 | 10→10 | 12 | 无异常 | 无证据 |
| [restore](restore.txt) | 无 | 16 | 3→4 | 11→12 | 16 | 15→12 | 12／12 |
| [trap](trap.txt) | 无 | 17 | 3→4 | 11→12 | 17 | 15→12 | 12／12 |
| [crossing](crossing.txt) | 无 | 18 | 3→4 | 11→12 | 18 | 15→12 | 12／15 |
| [two-turns](two-turns.txt) | 无 | 16 | 3→4 | 12→13 | 16 | 16→16 | 16／16 |
| [joint](joint.txt) | `--search 0` | 15 | 3→4 | 11→12 | 15 | 15→15 | 12／12 |
| [interval](interval.txt) | `--pair 8 9 --limit 0 --search 0` | 25 | 8→9 | 22→23 | 25 | 25→25 | 25／25 |
| [budget](budget.txt) | `--pair 48 70` | 152 | 48→70 | 121→122 | 152 | 145→145 | 144／144 |
| [matrix](matrix.txt) | `--max 24` | 11988 | 22→23 | 2529→2604 | 433 | 51→50 | 50／50 |
| [transpose](transpose.txt) | `--max 32` | 1652 | 19→20 | 177→178 | 1584 | 45→44 | 44／55 |
| [row](row.txt) | `--max 32` | 2622 | 30→31 | 382→394 | 1040 | 67→66 | 66／74 |

最后两列的单位都是保留项数。每次短证据都重新冷启动，原始记录中的累计值不带入证据。最后一列的每对数在上述选项下都已证最短。这不保证任意输入的长度也都能确定。

运行 `make check-examples` 或 `python3 tests/example_table.py` 可[逐行核对本表](../tests/example_table.py)。它先按本表的参数执行自由和双目标命令，再将双目标 JSON 交给 Python 独立核验。`tie` 在末步追平，严格核验预期返回 2，其余 11 份预期返回 0。

## 怎样观察差异

- **前缀和总量**。`tie` 在[经典串](https://arxiv.org/pdf/1003.1336#page=3)后追加页 2，第 13 步回到平手。`two-turns` 中第 14 步已经有一个[无法配对的仅大侧缺页](../docs/bound.md)，累计差第 16 步才变正。
- **只删会遗漏什么**。`restore` 的原第 6 项在原轨迹双命中，删掉后会丢失唯一最短解。`trap` 可在“对照删法”里先单独取消原第 1 项，再同时取消原第 8 项。`joint` 关闭长度搜索，比较阶段的[联合删除](../docs/local.md)仍能找到 12 项。
- **保留原反超需要多少项**。`crossing` 的 12 项自由解换了页。要保留页 6 的原事件需要 15 项。`interval` 用[区间重叠](../docs/interval.md)把下界从 22 提到 25，关闭两类试探仍能证明最短。
- **预算限制**。`budget` 单独自由求解的 145 项只证到单删不可约，区间为 [144,145]。单独追加 `--search 2000000` 后能达到 144。另一条路径是保持默认预算并执行 `--compare`，此时固定目标的 144 项解也适用于自由目标，两条路径耗费的总预算不同。
- **真正换一个文件**。`row.txt` 未嵌入网页。新打开离线页，用“导入文本”选择它，默认扫至 32，点“比较两种目标”。原第 1040 项访问页 138。只复现异常的 66 项证据在原第 424 项访问页 103 时反超。固定页 138 的原反超，单目标先得到 191 项，比较阶段收紧至 74 项。打开“对齐原下标”核对。

## 数据来源

经典例见 [Fornai 与 Iványi 第 2 节](https://arxiv.org/pdf/1003.1336#page=3)。其他短例用于本项目开发和回归，含经典串的改写与搜索得到的反例。`budget` 来自[有已知下界解的压力测试](../experiments/challenge.md)。后三条由本仓库 C++ 程序按矩阵运算的逻辑读写次序记录页号。`matrix` 为 18 阶矩阵乘法，每页 8 个元素。`transpose` 为 59×14 的 8×8 分块转置，每页 20 个元素。`row` 为 57×23 逐行转置，每页 15 个元素。用以下命令重建到 `build`，不会改写样例。

```sh
make build/matmul build/workloads
./build/matmul 18 8 ijk > build/matrix.txt
./build/workloads tile-59-14-20 > build/transpose.txt
./build/workloads row-57-23-15 > build/row.txt
cmp examples/matrix.txt build/matrix.txt
cmp examples/transpose.txt build/transpose.txt
cmp examples/row.txt build/row.txt
```
