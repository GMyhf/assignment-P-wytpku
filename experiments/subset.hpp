#pragma once

#include <algorithm>
#include <array>
#include <cstdint>
#include <stdexcept>
#include <string>

// Literal subset oracle for short words over 'a'..'t'. Each branch gets its
// own masks and fault counts. Only suffixes of the history arrays change,
// so sibling branches may safely reuse the storage. No symbolic plans,
// input-occurrence index, greedy step or formula for the minimum length.
class Subsets {
    using Mask = std::uint32_t;
    struct Side {
        Mask resident = 0;
        int misses = 0;
    };
    using History = std::array<Mask, 20>;
    History small_history{}, large_history{};
    int a, b, n;
    History sequence{};

    static Mask touch(Side& side, int capacity, History& history, Mask bit) {
        if (side.resident & bit) return 0;
        Mask out = side.misses >= capacity ? history[side.misses - capacity] : 0;
        side.resident = (side.resident ^ out) | bit;
        history[side.misses++] = bit;
        return out;
    }

    // Original indices, starting at zero. The two insertions may coincide.
    int small_in = -1, large_in = -1, eviction = -1, last = -1;
    std::array<int,20> next_required{};

    void find_event() {
        Side small, large;
        History evicted{};
        std::array<bool,20> left{}, right{};
        for (int i = 0; i < n; ++i) {
            const Mask x = sequence[i];
            left[i] = !(small.resident & x);
            right[i] = !(large.resident & x);
            touch(small, a, small_history, x);
            evicted[i] = touch(large, b, large_history, x);
            if (large.misses <= small.misses) continue;

            last = i;
            int required = last;
            for (int j = last - 1; j >= 0; --j) {
                if (sequence[j] == x && left[j] && small_in < 0) small_in = j;
                if (sequence[j] == x && right[j] && large_in < 0) large_in = j;
                if (evicted[j] == x && eviction < 0) eviction = j;
                if (j == small_in || j == large_in || j == eviction) required = j;
                next_required[j] = required;
            }
            next_required[last] = last;
            if (small_in < 0 || large_in < 0 || eviction <= std::max(small_in, large_in)) {
                throw std::logic_error("missing load or eviction");
            }
            return;
        }
        throw std::invalid_argument("no positive prefix");
    }

    template<bool locked>
    bool some(int start, int remaining, Side small, Side large) {
        if (!remaining) return large.misses > small.misses;
        if (large.misses + remaining <= small.misses) return false;
        int end = n - remaining;
        if constexpr (locked) {
            if (large.misses > small.misses) return false;  // too early
            // With one slot left it must be the original revisit. No
            // insertion/eviction may be skipped and only the large side faults.
            if (remaining == 1) {
                return next_required[start] == last && (small.resident & sequence[last])
                    && !(large.resident & sequence[last]);
            }
            end = std::min(last + 1 - remaining, next_required[start]);
        }
        for (int i = start; i <= end; ++i) {
            const Mask bit = sequence[i];
            if constexpr (locked) {
                if (i == small_in && (small.resident & bit)) continue;
                if (i == large_in && (large.resident & bit)) continue;
                if (i > eviction && bit == sequence[last]) continue;
            }
            Side x = small, y = large;
            const Mask p = touch(x, a, small_history, bit);
            const Mask q = touch(y, b, large_history, bit);
            if constexpr (locked) {
                // The last small load must survive through the revisit. The
                // large load must survive until exactly the fixed eviction.
                if (i > small_in && p == sequence[last]) continue;
                if (i > large_in && (q == sequence[last]) != (i == eviction)) continue;
            }
            if (some<locked>(i + 1, remaining - 1, x, y)) return true;
        }
        return false;
    }

public:
    Subsets(int a, int b, const std::string& word) : a(a), b(b), n(static_cast<int>(word.size())) {
        if (a < 1 || b <= a || word.size() > 20 || word.find_first_not_of("abcdefghijklmnopqrst") != std::string::npos) {
            throw std::invalid_argument("expected 1<=a<b and up to 20 letters a..t");
        }
        for (int i = 0; i < n; ++i) sequence[i] = 1u << (word[i] - 'a');
        find_event();
    }

    struct Result { int free_length, locked_length; std::string event; };

    Result solve(int first) {
        // Any locked answer also solves the free problem. If it already
        // reaches the first nonempty population, skip a redundant search.
        int free = first, locked = first;
        if (!some<true>(0, first, {}, {})) {
            while (free <= n && !some<false>(0, free, {}, {})) ++free;
            locked = std::max(free, first + 1);
            while (locked <= last + 1 && !some<true>(0, locked, {}, {})) ++locked;
            if (free > n || locked > last + 1) throw std::logic_error("positive record has no witness");
        }
        std::string event;
        for (int i : {small_in, large_in, eviction, last}) event.push_back(static_cast<char>('a' + i));
        return {free, locked, event};
    }
};
