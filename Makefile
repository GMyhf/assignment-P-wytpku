CXX ?= c++
CXXFLAGS ?= -O2 -std=c++17 -Wall -Wextra -Wpedantic

.PHONY: test demo bounds

test:
	node --test tests/*.test.mjs

demo:
	node cli.mjs examples/classic.txt --steps

build/bounds: tests/bounds.cpp
	mkdir -p build
	$(CXX) $(CXXFLAGS) $< -o $@

bounds: build/bounds
	./build/bounds 9 --bfs > build/bfs.csv
	./build/bounds 10 > build/priority.csv
	diff -u experiments/results/bfs.csv build/bfs.csv
	diff -u experiments/results/priority.csv build/priority.csv
	node --test tests/bounds.test.mjs

build/event-bounds: tests/event-bounds.cpp
	mkdir -p build
	$(CXX) $(CXXFLAGS) $< -o $@

.PHONY: event-bounds
event-bounds: build/event-bounds
	./build/event-bounds > build/event-bounds.csv
	diff -u experiments/results/event-bounds.csv build/event-bounds.csv
	node --test tests/event-bounds.test.mjs

build/catalog: experiments/catalog.cpp experiments/subset.hpp
	mkdir -p build
	$(CXX) $(CXXFLAGS) experiments/catalog.cpp -o $@

build/gap-catalog: experiments/gap-catalog.cpp experiments/subset.hpp
	mkdir -p build
	$(CXX) $(CXXFLAGS) experiments/gap-catalog.cpp -o $@

.PHONY: gaps
gaps: build/gap-catalog
	CACHESCOPE_ALL_GAPS=1 node --test tests/gap.test.mjs
	node experiments/check-gaps.mjs > build/gaps.csv
	diff -u experiments/results/gaps.csv build/gaps.csv

.PHONY: check-catalog
check-catalog: build/catalog
	node experiments/check-catalog.mjs

.PHONY: challenge
challenge:
	node experiments/challenge.mjs --check
	node --test tests/challenge.test.mjs

.PHONY: matrix
build/matmul: experiments/matmul.cpp
	mkdir -p build
	$(CXX) $(CXXFLAGS) $< -o $@

matrix: build/matmul
	./build/matmul 18 8 ijk > build/matrix.txt
	diff -u examples/matrix.txt build/matrix.txt
	node experiments/matrix.mjs > build/matrix.csv
	diff -u experiments/results/matrix.csv build/matrix.csv

build/workloads: experiments/workloads.cpp
	mkdir -p build
	$(CXX) $(CXXFLAGS) $< -o $@

.PHONY: workloads-sample workloads workload-audit confirm-sample confirm compare-replay third-sample third
workloads-sample: build/workloads
	node experiments/check-workloads.mjs
	node experiments/workloads.mjs --sample

confirm-sample: build/workloads
	node experiments/check-workloads.mjs --confirm
	node experiments/workloads.mjs --confirm --sample

third-sample: build/workloads
	node experiments/check-workloads.mjs --third
	node experiments/workloads.mjs --third --sample

workload-audit:
	mkdir -p build
	python3 experiments/workload-summary.py > build/workload-summary.md
	diff -u experiments/results/workload/summary.md build/workload-summary.md
	python3 experiments/compare-summary.py > build/comparison.md
	diff -u experiments/results/workload/comparison.md build/comparison.md
	python3 experiments/compare-summary.py --confirm > build/confirm-summary.md
	diff -u experiments/results/confirm/summary.md build/confirm-summary.md
	python3 experiments/refinement.py > build/refinements.md
	diff -u experiments/results/refinements.md build/refinements.md

compare-replay: build/workloads
	./build/workloads tile-59-14-20 > build/transpose.txt
	cmp examples/transpose.txt build/transpose.txt
	python3 experiments/refinement.py --replay > build/replayed.md
	diff -u experiments/results/refinements.md build/replayed.md

workloads: build/workloads workload-audit
	node experiments/workloads.mjs
	cmp experiments/results/workload/cases.csv build/workload/cases.csv
	cmp experiments/results/workload/evidence.csv build/workload/evidence.csv
	cmp experiments/results/workload/comparison.csv build/workload/comparison.csv
	cmp experiments/results/workload/refinement.csv build/workload/refinement.csv

confirm: build/workloads workload-audit
	node experiments/workloads.mjs --confirm
	cmp experiments/results/confirm/cases.csv build/confirm/cases.csv
	cmp experiments/results/confirm/evidence.csv build/confirm/evidence.csv
	cmp experiments/results/confirm/comparison.csv build/confirm/comparison.csv
	cmp experiments/results/confirm/refinement.csv build/confirm/refinement.csv

third: build/workloads workload-audit
	node experiments/workloads.mjs --third
	cmp experiments/results/third/cases.csv build/third/cases.csv
	cmp experiments/results/third/evidence.csv build/third/evidence.csv
	cmp experiments/results/third/comparison.csv build/third/comparison.csv
	cmp experiments/results/third/refinement.csv build/third/refinement.csv

.PHONY: verify
verify:
	python3 -m unittest discover -s tests -p 'verify_test.py' -v
	node cli.mjs examples/restore.txt --json | python3 tools/verify.py - --input examples/restore.txt --require-shortest

.PHONY: page check-page
page:
	node tools/pack.mjs

check-page:
	node tools/pack.mjs --check

.PHONY: ui screenshots
ui: check-page
	node tests/browser.mjs

screenshots: check-page
	node tests/browser.mjs --screenshots
