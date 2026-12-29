// Independent shortest-length oracle. C++17, no JS code or length formula.
// Quotient by page renaming and Dijkstra over FIFO queue pairs. See docs/bound.md.
#include <algorithm>
#include <array>
#include <cstdint>
#include <iostream>
#include <limits>
#include <stdexcept>
#include <string>
#include <unordered_map>
#include <vector>

namespace {
constexpr int max_b = 10; // State count grows rapidly. A slot fits in four bits.

// Big queue entries are named 1..fill from oldest to newest. Each small
// entry gives its position in the big queue, or 0 if absent from it. Two
// zeros still name DIFFERENT pages because a queue cannot hold duplicates.
struct Shape {
    int fill = 0;
    std::array<int, max_b> slot{};

    std::uint64_t key(int a) const {
        std::uint64_t result = fill;
        for (int i = 0; i < a; ++i) result = 16 * result + slot[i];
        return result;
    }

    void load_big(int b) {
        if (fill < b) {
            ++fill;
        } else {
            for (int& position : slot) {
                if (position > 0) --position;
            }
        }
    }

    void load_small(int size, int a, int position) {
        if (size == a) {
            for (int i = 1; i < a; ++i) slot[i - 1] = slot[i];
            --size;
        }
        slot[size] = position;
    }
};

template <typename Visit>
void neighbors(const Shape& q, int a, int b, const Visit& visit) {
    // Before big is full it holds every distinct page seen so far.
    const int size = std::min(q.fill, a);
    Shape both = q;
    both.load_big(b);
    both.load_small(size, a, both.fill);
    visit(both, 0); // arbitrary page outside both queues

    std::array<bool, max_b + 1> shared{};
    for (int i = 0; i < size; ++i) {
        if (q.slot[i] == 0) {
            Shape larger = q;
            larger.load_big(b);
            larger.slot[i] = larger.fill;
            visit(larger, +1);
        } else {
            shared[q.slot[i]] = true; // double hit is an irrelevant self-loop
        }
    }
    for (int j = 1; j <= q.fill; ++j) {
        if (shared[j]) continue;
        Shape smaller = q;
        smaller.load_small(size, a, j);
        visit(smaller, -1);
    }
}

struct State {
    Shape shape;
    int delta = 0;
};

struct Result {
    int length = 0; // 0 means the queue was exhausted, so no solution exists.
    std::size_t shapes = 0;
    std::uint64_t expanded = 0;
    std::uint64_t edges = 0;
};

Result breadth_first(int a, int b) {
    Result result;
    std::unordered_map<std::uint64_t, int> best{{0, 0}};
    std::vector<State> layer(1);
    for (int depth = 1; !layer.empty(); ++depth) {
        std::vector<State> next;
        for (const State& state : layer) {
            ++result.expanded;
            neighbors(state.shape, a, b, [&](const Shape& shape, int change) {
                ++result.edges;
                const int delta = state.delta + change;
                if (delta > 0) {
                    result.length = depth;
                    return;
                }
                // A no-longer prefix with at least this score can play
                // every future transition and will cross no later.
                auto [it, fresh] = best.emplace(shape.key(a), delta);
                if (!fresh && it->second >= delta) return;
                it->second = delta;
                next.push_back({shape, delta});
            });
            if (result.length != 0) break;
            if (best.size() > 4'000'000) throw std::runtime_error("state limit, inconclusive");
        }
        if (result.length != 0) break;
        layer.swap(next);
    }
    result.shapes = best.size();
    return result;
}

Result by_priority(int a, int b) {
    // At length g, 1-delta more steps are necessary. The priority g+1-delta
    // increases by 0, 1 or 2, and equals the length upon first crossing.
    Result result;
    constexpr int unseen = std::numeric_limits<int>::min();
    std::unordered_map<std::uint64_t, int> best{{0, unseen}};
    std::array<std::vector<State>, 3> buckets;
    buckets[1].emplace_back();
    std::size_t waiting = 1;
    for (int priority = 1; waiting > 0; ++priority) {
        auto& current = buckets[priority % 3];
        while (!current.empty()) {
            const State state = current.back();
            current.pop_back();
            --waiting;
            // Only a previously *expanded* state has a guaranteed no-greater
            // priority. A just-enqueued state may still be two buckets ahead.
            auto& score = best.at(state.shape.key(a));
            if (score >= state.delta) continue;
            score = state.delta;
            ++result.expanded;
            neighbors(state.shape, a, b, [&](const Shape& shape, int change) {
                ++result.edges;
                const int delta = state.delta + change;
                if (delta > 0) {
                    // Only a zero-cost edge can cross.
                    result.length = priority;
                    return;
                }
                auto [it, fresh] = best.try_emplace(shape.key(a), unseen);
                if (!fresh && it->second >= delta) return;
                buckets[(priority + 1 - change) % 3].push_back({shape, delta});
                ++waiting;
            });
            if (result.length != 0) {
                result.shapes = best.size();
                return result;
            }
            if (best.size() > 4'000'000) throw std::runtime_error("state limit, inconclusive");
        }
    }
    result.shapes = best.size();
    return result;
}
} // namespace

int main(int argc, char** argv) {
    try {
        int upper = 9;
        const bool bfs = argc == 3 && std::string(argv[2]) == "--bfs";
        if (argc >= 2) {
            const std::string text(argv[1]);
            std::size_t used = 0;
            upper = std::stoi(text, &used);
            if (used != text.size()) throw std::invalid_argument("not an integer");
        }
        if ((argc > 2 && !bfs) || upper < 2 || upper > max_b) {
            throw std::invalid_argument("use 2..10 and optionally --bfs");
        }
        std::cout << "a,b,shortest,shapes,expanded,edges\n";
        for (int b = 2; b <= upper; ++b) {
            for (int a = 1; a < b; ++a) {
                const Result r = bfs ? breadth_first(a, b) : by_priority(a, b);
                std::cout << a << ',' << b << ',' << r.length << ',' << r.shapes << ','
                          << r.expanded << ',' << r.edges << '\n';
            }
        }
    } catch (const std::exception& e) {
        std::cerr << "bounds [2..10] [--bfs]: " << e.what() << '\n';
        return 1;
    }
}
