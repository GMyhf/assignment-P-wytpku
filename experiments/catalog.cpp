// Enumerate or sample all positive equality patterns (restricted-growth
// strings), independently of the JS engine. Counts are exact up to n = 20:
// even Bell(20) < 2^46. Completed words are labeled by a separate subset search.
#include "subset.hpp"
#include <algorithm>
#include <array>
#include <charconv>
#include <cstdint>
#include <iostream>
#include <stdexcept>
#include <string>
#include <unordered_map>

namespace {
using Count = std::uint64_t;
constexpr int max_n = 20;
constexpr int max_b = 7;

struct State {
    using Line = std::array<char, max_b>;
    Line small{}, large{}; // newest first; zero is an empty frame
    int delta = 0;
    int used = 0;

    static int fault(Line& line, int capacity, char p) {
        if (std::find(line.begin(), line.begin() + capacity, p) != line.begin() + capacity) return 0;
        for (int i = capacity - 1; i > 0; --i) line[i] = line[i - 1];
        line[0] = p;
        return 1;
    }

    State append(int a, int b, int page) const {
        State next = *this;
        next.delta -= fault(next.small, a, static_cast<char>(page));
        next.delta += fault(next.large, b, static_cast<char>(page));
        next.used = std::max(used, page);
        return next;
    }

    // Rename residents in order of first encounter. 'used' keeps track of
    // forgotten names as well, so their possible returns are counted separately.
    std::string key(int a, int b, int remaining) const {
        std::string k;
        k.reserve(a + b + 3);
        k.push_back(static_cast<char>(remaining));
        k.push_back(static_cast<char>(used));
        k.push_back(static_cast<char>(delta + max_n));
        std::array<char, max_n + 1> code{};
        char next = 0;
        auto add = [&](int id) {
            if (id && !code[id]) code[id] = ++next;
            k.push_back(code[id]);
        };
        for (int i = 0; i < a; ++i) add(small[i]);
        for (int i = 0; i < b; ++i) add(large[i]);
        return k;
    }
};

class Catalog {
    int a, b;
    std::unordered_map<std::string, Count> memo;
    int first = 1;
    Count target = 0, need = 0, stride = 1;
    std::string word;

    void emit(const State& s, int remaining, Count begin) {
        if (!remaining) {
            if (s.delta <= 0) throw std::logic_error("nonpositive word");
            const auto result = Subsets(a, b, word).solve(first);
            std::cout << word << ',' << result.free_length << ',' << result.locked_length
                      << ',' << result.event << '\n';
            --need;
            target += stride;
            return;
        }
        for (int p = 1; p <= s.used + 1 && need; ++p) {
            const State next = s.append(a, b, p);
            const Count end = begin + ways(next, remaining - 1);
            if (target < end) {
                word.push_back(static_cast<char>('a' + p - 1));
                emit(next, remaining - 1, begin);
                word.pop_back();
            }
            begin = end;
        }
    }

public:
    Catalog(int a, int b) : a(a), b(b) {}

    Count ways(const State& s, int remaining) {
        if (!remaining) return s.delta > 0;
        if (s.delta + remaining <= 0) return 0;
        const auto key = s.key(a, b, remaining);
        if (const auto it = memo.find(key); it != memo.end()) return it->second;
        Count total = 0;
        // A word introduces new page names in order. Every old name remains
        // legal, even when neither cache contains it. Do not stop at a positive prefix.
        for (int p = 1; p <= s.used + 1; ++p) {
            total += ways(s.append(a, b, p), remaining - 1);
        }
        memo.emplace(key, total);
        return total;
    }

    void select(int n, Count offset, Count count, Count step) {
        const Count total = ways({}, n);
        if (!count || !step || offset >= total || (count - 1) > (total - 1 - offset) / step) {
            throw std::out_of_range("sample ranks must be in [0, " + std::to_string(total) + ")");
        }
        // A size can only be excluded globally if the independent population
        // count has found no positive word of that length.
        while (first < n && ways({}, first) == 0) ++first;
        target = offset;
        need = count;
        stride = step;
        emit({}, n, 0);
        if (need) throw std::logic_error("incomplete output");
    }

    // Inverse of select, useful for locating and independently rerunning
    // one example without streaming every lexicographically earlier one.
    Count rank(int n, const std::string& pattern) {
        if (static_cast<int>(pattern.size()) != n) throw std::invalid_argument("check pattern length");
        Count offset = 0;
        State s;
        for (int i = 0; i < n; ++i) {
            const int current = pattern[i] - 'a' + 1;
            if (current < 1 || current > s.used + 1) throw std::invalid_argument("not a restricted-growth string");
            for (int p = 1; p < current; ++p) offset += ways(s.append(a, b, p), n - i - 1);
            s = s.append(a, b, current);
        }
        if (s.delta <= 0) throw std::invalid_argument("not a positive pattern");
        return offset;
    }
};

Count number(const std::string& s) {
    Count result = 0;
    const auto end = s.data() + s.size();
    const auto parsed = std::from_chars(s.data(), end, result);
    if (parsed.ec != std::errc{} || parsed.ptr != end) throw std::invalid_argument("expected integer");
    return result;
}
} // namespace

int main(int argc, char** argv) {
    try {
        if (argc < 4 || argc > 7) {
            throw std::invalid_argument("catalog A B N [PATTERN | --lookup | OFFSET COUNT [STRIDE]]");
        }
        const auto a = number(argv[1]), b = number(argv[2]), n = number(argv[3]);
        if (!a || b <= a || b > max_b || !n || n > max_n) {
            throw std::invalid_argument("use 1<=A<B<=7 and 1<=N<=20");
        }
        std::ios::sync_with_stdio(false);
        Catalog catalog(static_cast<int>(a), static_cast<int>(b));
        if (argc == 4) std::cout << catalog.ways({}, static_cast<int>(n)) << '\n';
        else if (argc == 5 && std::string(argv[4]) == "--lookup") {
            // Pair each reverse rank with a fresh forward selection. All
            // lookups share one population count, including suffix states.
            std::string pattern;
            while (std::cin >> pattern) {
                const Count rank = catalog.rank(static_cast<int>(n), pattern);
                std::cout << rank << ',';
                catalog.select(static_cast<int>(n), rank, 1, 1);
            }
            if (!std::cin.eof()) throw std::runtime_error("input failed");
        }
        else if (argc == 5) std::cout << catalog.rank(static_cast<int>(n), argv[4]) << '\n';
        else catalog.select(static_cast<int>(n), number(argv[4]), number(argv[5]),
                            argc == 7 ? number(argv[6]) : 1);
        if (!std::cout) throw std::runtime_error("output failed");
    } catch (const std::exception& e) {
        std::cerr << "catalog: " << e.what() << '\n';
        return 1;
    }
}
