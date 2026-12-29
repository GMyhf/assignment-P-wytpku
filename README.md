# CacheScope

给 FIFO 多一个页框，怎么反而多缺一次页？输入非负整数页号，比较冷启动、等长页、全相联 FIFO 在不同容量下的总缺页数。命中不改变队列顺序。队列从旧到新显示，Δ 等于大容量累计缺页减去小容量累计缺页。

下载或解压后双击 [CacheScope.html](CacheScope.html)，在现代浏览器本地打开。示例、分析代码和样式都在该文件里。试着打开“对照删法”，点“核查 65,536 种保留方式”，确认为什么唯一的 12 项解要取回原第 6 项。然后切换到“实验 · 矩阵乘法”。

也可在本目录用 Node.js 20 或更高版本运行，无须安装第三方模块。修改 `src/` 或 `web/` 后，用 `node tools/pack.mjs` 重建 HTML。

```sh
node cli.mjs examples/classic.txt --steps
node cli.mjs examples/restore.txt --steps
node cli.mjs examples/matrix.txt --max 24
node cli.mjs examples/tie.txt --pair 3 4
node --test tests/*.test.mjs
```

经典样例的 3、4 框缺页数为 9、10。第 5 步命中结果第一次不同，第 8 步第一次只有 4 框缺页，第 12 步其累计缺页第一次更多。追加页 2 会打平，说明正差前缀不足以判断整条记录。

经典现象及序列见 [Bélády 等的论文条目](https://research.ibm.com/publications/an-anomaly-in-space-time-characteristics-of-certain-programs-running-in-a-paging-machine) 和 [Fornai 与 Iványi 第 2 节](https://arxiv.org/pdf/1003.1336#page=3)。实现和测试由 OpenAI Codex 按学生给出的任务与课程要求生成及执行，学生复核待完成。

### 为什么已经最短

[长度下界与达到下界的构造](docs/bound.md)解释了 3→4 为什么至少要 12 次访问，也讨论了 4→6 等非相邻容量对。若有 C++17 编译器、Make 和 diff，可以运行 `make bounds`。它用独立的图搜索重新计算小容量答案，并逐行对比已保存的结果。

### 从原记录取出证据

[为什么要回到完整输入](docs/search.md) · [核验 JSON](docs/verify.md) · [C++ 矩阵访问实验](docs/matrix.md)

`node cli.mjs examples/trap.txt --steps` 会在同一容量对上重新从空队列运行删减后的子序列，原下标从 1 开始。缩减器尝试成块保留、成块删除和逐项删除，思路参考 [Zeller 与 Hildebrandt 的 ddmin](https://www.cs.purdue.edu/homes/xyzhang/spring07/Papers/delta-debugging.pdf#page=5)。`--limit 0 --search 0` 可观察停止试删后的验证状态。
