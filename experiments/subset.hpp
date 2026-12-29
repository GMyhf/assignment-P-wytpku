#pragma once

#include <array>
#include <cstdint>
#include <stdexcept>
#include <string>

// Independent, literal subset oracle for short words over 'a'..'t'. No
// symbolic plans, queue-pair normalization, greedy steps or input index.
// Each branch owns the two membership masks and fault counts by value.
// Only suffixes of the history arrays change, so backtracking is implicit.
class Subsets {
    struct Side {
        std::uint32_t resident = 0;
        int misses = 0;
    };
    using History = std::array<std::uint32_t, 20>;
    History small_history{}, large_history{};
    int a, b;
    const std::string& word;

    static void touch(Side& side, int capacity, History& history, std::uint32_t bit) {
        if (side.resident & bit) return;
        if (side.misses >= capacity) side.resident ^= history[side.misses - capacity];
        side.resident |= bit;
        history[side.misses++] = bit;
    }

    bool some(int start, int remaining, Side small, Side large) {
        if (remaining == 0) return large.misses > small.misses;
        // Even a gain at every unfilled position would not be enough.
        if (large.misses + remaining <= small.misses) return false;
        const int last = static_cast<int>(word.size()) - remaining;
        for (int i = start; i <= last; ++i) {
            Side next_small = small;
            Side next_large = large;
            const std::uint32_t bit = 1u << (word[i] - 'a');
            touch(next_small, a, small_history, bit);
            touch(next_large, b, large_history, bit);
            if (some(i + 1, remaining - 1, next_small, next_large)) return true;
        }
        return false;
    }

public:
    Subsets(int a, int b, const std::string& word) : a(a), b(b), word(word) {
        if (a < 1 || b <= a || word.size() > 20 || word.find_first_not_of("abcdefghijklmnopqrst") != std::string::npos) {
            throw std::invalid_argument("expected 1<=a<b and up to 20 letters a..t");
        }
    }

    int shortest(int first = 1) {
        for (int k = first; k <= static_cast<int>(word.size()); ++k) {
            if (some(0, k, {}, {})) return k;
        }
        return 0;
    }
};
