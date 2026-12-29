// Emit *logical* page references from actual loop iterations. Initialization,
// any transpose of B, register temporaries and the result check are excluded.
#include <charconv>
#include <iostream>
#include <stdexcept>
#include <string_view>
#include <vector>

namespace {
int number(std::string_view text, int low, int high) {
    int value = 0;
    const char *end = text.data() + text.size();
    auto r = std::from_chars(text.data(), end, value);
    if (r.ec != std::errc{} || r.ptr != end || value < low || value > high) {
        throw std::invalid_argument("parameter outside range");
    }
    return value;
}

void multiply(int n, int page, std::string_view order) {
    if (order != "ijk" && order != "jik" && order != "bt") {
        throw std::invalid_argument("unknown order");
    }
    const bool transposed = order == "bt";
    const int span = (n * n + page - 1) / page;
    std::vector<int> a(n * n), b(n * n), c(n * n, -1);
    for (int i = 0; i < n; ++i) {
        for (int j = 0; j < n; ++j) {
            a[i * n + j] = i + j + 1;
            b[transposed ? j * n + i : i * n + j] = i + 2 * j + 1;
        }
    }

    // All three matrices begin on separate page boundaries. Each output
    // element has a distinct line, with its final write after the 2n reads.
    auto cell = [&](int i, int j) {
        int sum = 0;
        for (int k = 0; k < n; ++k) {
            const int x = i * n + k;
            const int y = transposed ? j * n + k : k * n + j;
            std::cout << x / page << ' ' << span + y / page << ' ';
            sum += a[x] * b[y];
        }
        const int z = i * n + j;
        std::cout << 2 * span + z / page << '\n';
        c[z] = sum;
    };
    if (order == "jik") {
        for (int j = 0; j < n; ++j)
            for (int i = 0; i < n; ++i)
                cell(i, j);
    } else {
        for (int i = 0; i < n; ++i)
            for (int j = 0; j < n; ++j)
                cell(i, j);
    }

    // Closed form for sum_{t=1..n} (i + t)(2j + t).
    for (int i = 0; i < n; ++i) {
        for (int j = 0; j < n; ++j) {
            const int value = n * i * 2 * j + (i + 2 * j) * (n * (n + 1) / 2)
                              + n * (n + 1) * (2 * n + 1) / 6;
            if (c[i * n + j] != value) throw std::logic_error("product mismatch");
        }
    }
}
} // namespace

int main(int argc, char **argv) {
    std::ios::sync_with_stdio(false);
    try {
        if (argc != 4) throw std::invalid_argument("expected three parameters");
        multiply(number(argv[1], 2, 36), number(argv[2], 1, 64), argv[3]);
        return std::cout.flush() ? 0 : 1;
    } catch (const std::exception &error) {
        std::cerr << error.what() << "\nusage: matmul N(2..36) PAGE(1..64) ijk|jik|bt\n";
        return 1;
    }
}
