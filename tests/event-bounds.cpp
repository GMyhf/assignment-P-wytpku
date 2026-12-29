// Independent BFS by type of first positive prefix. State equality keeps
// both the exact fault difference and how the two last loads were ordered.
// Different from the dominance search for unconstrained witnesses.
#include <algorithm>
#include <array>
#include <cstdint>
#include <iostream>
#include <stdexcept>
#include <string>
#include <unordered_set>
#include <vector>

namespace {
constexpr int max_b = 8;
constexpr int together = 0, big_first = 1, small_first = 2;

struct State {
    int delta = 0;
    int fill = 0;  // used frames on the larger side
    // One byte per small slot in order from oldest to newest. Low nibble:
    // one-based rank in the large queue, or 0 when absent. High nibble:
    // order of the last insertions, retained even after large eviction.
    std::array<unsigned char, max_b> small{};

    std::uint64_t key(int a) const {
        std::uint64_t k = -delta*16 + fill;
        for (int i = 0; i < a; ++i) k = 64*k + small[i];
        return k;
    }
    void insert_small(int size, int a, int code) {
        if (size == a) {
            for (int i = 1; i < a; ++i) small[i-1] = small[i];
            --size;
        }
        small[size] = static_cast<unsigned char>(code);
    }
    void insert_large(int b) {
        if (fill < b) ++fill;
        else for (auto& v : small) if (v % 16) --v;
    }
};

struct Node {
    State state;
    std::size_t parent;
    int action; // + large rank, - small rank, 0 new page
};

std::string reconstruct(const std::vector<Node>& nodes, std::size_t at, int last, int a, int b) {
    std::vector<int> actions{last};
    for (; at; at = nodes[at].parent) actions.push_back(nodes[at].action);
    std::reverse(actions.begin(), actions.end());
    std::vector<char> small, large;
    std::string word;
    char fresh = 'a';
    auto accept = [](auto& q, int c, char p) {
        if (std::find(q.begin(), q.end(), p) != q.end()) return;
        if (static_cast<int>(q.size()) == c) q.erase(q.begin());
        q.push_back(p);
    };
    for (int id : actions) {
        const char p = id > 0 ? large.at(id-1) : id < 0 ? small.at(-id-1) : fresh++;
        accept(small,a,p);
        accept(large,b,p);
        word += p;
    }
    return word;
}

void test(int a, int b, int depth_limit) {
    std::vector<Node> nodes(1);
    std::unordered_set<std::uint64_t> seen{0};
    std::size_t head = 0;
    int found = 0;
    std::array<std::string,3> examples;
    for (int depth = 1; depth <= depth_limit && head < nodes.size() && found < 3; ++depth) {
        const auto tail = nodes.size();
        for (; head < tail && found < 3; ++head) {
            const auto state = nodes[head].state;
            auto edge = [&](const State& next, int action, int tag) {
                if (next.delta > 0) {
                    // Never expand a word that has crossed, even if its
                    // crossing was of a type for which we have an example.
                    if (examples[tag].empty()) {
                        examples[tag] = reconstruct(nodes,head,action,a,b);
                        ++found;
                    }
                } else if (depth + 1 - next.delta <= depth_limit && seen.insert(next.key(a)).second) {
                    nodes.push_back({next,head,action});
                }
            };
            // No double hits: deleting one preserves both queues, tags and difference.
            const int size = std::min(a,state.fill);
            State both = state;
            both.insert_large(b);
            both.insert_small(size,a,both.fill);
            edge(both,0,together);
            int shared = 0;
            for (int i = 0; i < size; ++i) {
                const int code = state.small[i], rank = code % 16;
                if (rank) {
                    shared |= 1 << rank;
                } else {
                    State right = state;
                    ++right.delta;
                    right.insert_large(b);
                    right.small[i] = static_cast<unsigned char>(16*small_first + right.fill);
                    edge(right,-i-1,code/16);
                }
            }
            for (int rank = 1; rank <= state.fill; ++rank) {
                if (shared & (1 << rank)) continue;
                State left = state;
                --left.delta;
                left.insert_small(size,a,16*big_first + rank);
                edge(left,rank,big_first);
            }
            if (nodes.size() > 3'000'000) throw std::runtime_error("state limit, inconclusive");
        }
    }
    std::cout << a << ',' << b << ',' << depth_limit << ',' << nodes.size();
    for (const auto& word : examples) std::cout << ',' << word.size();
    for (const auto& word : examples) std::cout << ',' << word;
    std::cout << '\n';
}
} // namespace

int main() {
    std::cout << "a,b,maxDepth,states,together,bigFirst,smallFirst,example0,example1,example2\n";
    for (int b = 2; b <= max_b; ++b)
        for (int a = 1; a < b; ++a) test(a,b,2*b+10);
}
