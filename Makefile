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

build/catalog: experiments/catalog.cpp experiments/subset.hpp
	mkdir -p build
	$(CXX) $(CXXFLAGS) experiments/catalog.cpp -o $@

.PHONY: check-catalog
check-catalog: build/catalog
	node experiments/check-catalog.mjs
