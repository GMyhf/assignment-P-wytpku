// Logical array references from actual transposes and sorts, plus controls.
// See the three protocol files. Initialization and checking are untraced.
#include <algorithm>
#include <array>
#include <cstdint>
#include <iostream>
#include <numeric>
#include <stdexcept>
#include <string>
#include <vector>

namespace {
struct Spec {
    std::string kind;
    int n, param, page;
    std::uint32_t seed = 0;

    std::string id() const {
        std::string key = kind + "-" + std::to_string(n);
        if (param) key += "-" + std::to_string(param);
        if (page) key += "-" + std::to_string(page);
        if (seed) key += "-" + std::to_string(seed);
        return key;
    }
};

std::vector<Spec> experiments() {
    std::vector<Spec> jobs;
    for (const auto* kind : {"row","tile"})
        for (int n = 51; n <= 69; n += 2)
            for (int m = 4; m <= 28; ++m)
                for (int p = 3; p <= 20; ++p) jobs.push_back({kind,n,m,p});
    for (int n = 25; n <= 114; ++n)
        for (int p : {17,18,19,20,21,22,23,25,27,29}) jobs.push_back({"inplace",n,0,p});
    const std::array<std::uint32_t,8> seeds{1009,1543,2203,3001,4003,5003,6007,7001};
    for (int d : {2,3,4})
        for (int n : {29,47,67,89,113,149,191,229,283,347,419})
            for (int p : {2,3,4,5,6,7,8,9,11,13,16,19})
                for (int s = 0; s < 4; ++s) jobs.push_back({"heap",n,d,p,seeds[s]});
    for (int n : {55,91,138,211,305,447,659,923,1237})
        for (int p : {3,5,7,8,12,13,16,21,24})
            for (int s = 0; s < 4; ++s) jobs.push_back({"merge",n,0,p,seeds[s]});
    for (const auto* kind : {"uniform","hot"})
        for (int n : {64,257,1024,4096})
            for (int w : {5,8,12,20,33,48,80})
                for (auto seed : seeds) jobs.push_back({kind,n,w,0,seed});
    for (int n : {64,257,1024,4096})
        for (int w : {5,8,12,20,33,48,80}) jobs.push_back({"cycle",n,w,0});
    if (jobs.size() != 12284) throw std::logic_error("parameter count differs from protocol");
    return jobs;
}

// Independent parameter grid registered before measuring the comparison.
std::vector<Spec> confirmation() {
    std::vector<Spec> jobs;
    const std::array<std::uint32_t,4> seeds{10709,10937,11273,11717};
    for (const auto* kind : {"row","tile"})
        for (int n = 72; n <= 90; n += 2)
            for (int m = 8; m <= 38; ++m)
                for (int p : {4,5,6,7,8,9,10,11,12,13,14,15,16,17,19,21})
                    jobs.push_back({kind,n,m,p});
    for (int n = 129; n <= 148; ++n)
        for (int p = 9; p <= 31; p += 2) jobs.push_back({"inplace",n,0,p});
    for (int d : {2,3,4,5})
        for (int n : {41,73,109,151,197,241,293,349,409,461})
            for (int p : {2,3,4,5,6,7,8,9,10,12,14,16})
                for (auto seed : seeds) jobs.push_back({"heap",n,d,p,seed});
    for (int n : {101,193,389,769,1153})
        for (int p : {4,7,8,9,11,13,15,17,19,23})
            for (auto seed : seeds) jobs.push_back({"merge",n,0,p,seed});
    for (const auto* kind : {"uniform","hot","cycle"})
        for (int n : {129,541,2053,6151})
            for (int w : {7,11,17,23,31,41,53,71}) {
                if (std::string(kind) == "cycle") jobs.push_back({kind,n,w,0});
                else for (auto seed : seeds) jobs.push_back({kind,n,w,0,seed});
            }
    if (jobs.size() != 12568) throw std::logic_error("confirmation grid size");
    return jobs;
}

std::vector<Spec> third_grid() {
    std::vector<Spec> jobs;
    const std::array<std::uint32_t,4> seeds{13003,13613,14033,15331};
    for (const auto* kind : {"row","tile"})
        for (int n = 93; n <= 121; n += 4)
            for (int m = 17; m <= 50; m += 3)
                for (int p = 5; p <= 23; p += 2) jobs.push_back({kind,n,m,p});
    for (int n = 149; n <= 165; n += 2)
        for (int p = 9; p <= 31; p += 2) jobs.push_back({"inplace",n,0,p});
    for (int d : {2,3,4,5,6})
        for (int n : {181,251,337,431,509,613,733,839})
            for (int p : {3,4,6,8,11,13,16,18,21,24})
                for (auto seed : seeds) jobs.push_back({"heap",n,d,p,seed});
    for (int n : {173,337,673,1301})
        for (int p : {5,8,11,14,17,20})
            for (auto seed : seeds) jobs.push_back({"merge",n,0,p,seed});
    for (const auto* kind : {"uniform","hot","cycle"})
        for (int n : {333,1111,4449,8881})
            for (int w : {9,15,27,35,49,73}) {
                if (std::string(kind) == "cycle") jobs.push_back({kind,n,w,0});
                else for (auto seed : seeds) jobs.push_back({kind,n,w,0,seed});
            }
    if (jobs.size() != 3940) throw std::logic_error("third grid size");
    return jobs;
}

struct Random {
    std::uint32_t state;
    int operator()(int limit) {
        state = state * 1664525u + 1013904223u;
        return static_cast<int>((std::uint64_t(state) * limit) >> 32);
    }
};

using Trace = std::vector<int>;

struct Array {
    Trace& log;
    std::vector<int> values;
    int base, width;

    Array(Trace& log, int size, int base, int width)
        : log(log), values(size,-1), base(base), width(width) {}

    int read(int i) {
        log.push_back(base+i/width);
        return values.at(i);
    }
    void write(int i, int x) {
        log.push_back(base+i/width);
        values.at(i) = x;
    }
    void exchange(int i, int j) {
        const int x = read(i);
        const int y = read(j);
        write(i,y);
        write(j,x);
    }
};

void transpose(Trace& log, const Spec& spec) {
    const bool in_place = spec.kind == "inplace";
    const int n = spec.n, m = in_place ? n : spec.param;
    Array input(log,n*m,0,spec.page);
    std::iota(input.values.begin(),input.values.end(),1);
    const int span = (n*m+spec.page-1)/spec.page;
    Array output(log,in_place ? 0 : n*m,span,spec.page);
    if (in_place) {
        for (int i = 0; i < n; ++i)
            for (int j = i+1; j < n; ++j) input.exchange(i*n+j,j*n+i);
    } else {
        const int block = spec.kind == "tile" ? 8 : std::max(n,m);
        for (int r = 0; r < n; r += block)
            for (int c = 0; c < m; c += block)
                for (int i = r; i < std::min(n,r+block); ++i)
                    for (int j = c; j < std::min(m,c+block); ++j)
                        output.write(j*n+i,input.read(i*m+j));
    }
    const auto& actual = (in_place ? input : output).values;
    for (int i = 0; i < n; ++i)
        for (int j = 0; j < m; ++j)
            if (actual[j*n+i] != 1+i*m+j) throw std::logic_error("wrong transpose");
}

void heap_sort(Array& array, int n, int d) {
    auto down = [&](int i, int end) {
        while (d*i+1 < end) {
            int first = d*i+1, largest = first;
            for (int j = first+1; j < std::min(end,first+d); ++j) {
                // Separate statements make the read order portable.
                const int old = array.read(largest);
                const int next = array.read(j);
                if (next > old) largest = j;
            }
            const int parent = array.read(i);
            const int child = array.read(largest);
            if (parent >= child) break;
            array.exchange(i,largest);
            i = largest;
        }
    };
    for (int i = (n-2)/d; i >= 0; --i) down(i,n);
    for (int end = n-1; end > 0; --end) {
        array.exchange(0,end);
        down(0,end);
    }
}

Array* merge_sort(Array* from, Array* to, int n) {
    for (int run = 1; run < n; run *= 2) {
        for (int start = 0; start < n; start += 2*run) {
            const int mid = std::min(start+run,n), end = std::min(start+2*run,n);
            int i = start, j = mid;
            for (int k = start; k < end; ++k) {
                if (i == mid) to->write(k,from->read(j++));
                else if (j == end) to->write(k,from->read(i++));
                else {
                    const int x = from->read(i);
                    const int y = from->read(j);
                    if (x <= y) {
                        to->write(k,x);
                        ++i;
                    } else {
                        to->write(k,y);
                        ++j;
                    }
                }
            }
        }
        std::swap(from,to);
    }
    return from;
}

void sort_trace(Trace& log, const Spec& s) {
    Array input(log,s.n,0,s.page);
    Random next{s.seed};
    for (int& x : input.values) x = next(8*s.n+1);
    auto expected = input.values;
    std::sort(expected.begin(),expected.end());
    Array scratch(log,s.n,(s.n+s.page-1)/s.page,s.page);
    Array* out = &input;
    if (s.kind == "heap") heap_sort(input,s.n,s.param);
    else out = merge_sort(&input,&scratch,s.n);
    if (out->values != expected) throw std::logic_error("sorting result differs from std::sort");
}

void control(Trace& log, const Spec& s) {
    const int w = s.param, h = std::max(2,(w+3)/4);
    Random next{s.seed};
    for (int i = 0; i < s.n; ++i) {
        if (s.kind == "cycle") log.push_back(i%w);
        else if (s.kind == "hot" && next(10) < 8) log.push_back(((i/64)*h+next(h))%w);
        else log.push_back(next(w));
    }
}

Trace generate(const Spec& spec) {
    Trace trace;
    if (!spec.page) control(trace,spec);
    else if (spec.kind == "heap" || spec.kind == "merge") sort_trace(trace,spec);
    else transpose(trace,spec);
    if (trace.empty() || trace.size() > 100000) throw std::logic_error("access count out of range");
    return trace;
}

// Literal independent reference. Linear lookup and physical array shifts.
// The production FIFO uses a ring, and LRU uses last occurrences and a BIT.
int misses(const Trace& trace, int capacity, bool lru) {
    std::vector<int> queue;
    queue.reserve(capacity);
    int total = 0;
    for (int p : trace) {
        const auto it = std::find(queue.begin(),queue.end(),p);
        if (it == queue.end()) {
            ++total;
            if (int(queue.size()) == capacity) queue.erase(queue.begin());
        } else if (lru) queue.erase(it);
        else continue;
        queue.push_back(p);
    }
    return total;
}

void describe(const Spec& s) {
    std::cout << s.id() << ',' << s.kind << ',' << s.n << ',' << s.param << ','
              << s.page << ',' << s.seed;
}

void print(const Spec& s, int maximum) {
    const Trace pages = generate(s);
    if (maximum) {
        describe(s);
        for (bool lru : {false,true})
            for (int k = 1; k <= maximum; ++k) std::cout << ',' << misses(pages,k,lru);
        std::cout << '\t';
    }
    for (std::size_t i = 0; i < pages.size(); ++i) {
        if (i) std::cout << ' ';
        std::cout << pages[i];
    }
    std::cout << '\n';
}
} // namespace

int main(int argc, char** argv) {
    std::ios::sync_with_stdio(false);
    try {
        if (argc != 2) throw std::invalid_argument(
            "usage: workloads --[confirm-|third-]{list|stream|sample} or an ID");
        const std::string mode = argv[1];
        struct Grid {
            std::string prefix;
            int maximum;
            std::vector<Spec> (*jobs)();
        };
        const Grid grids[] = {{"--",32,experiments},{"--confirm-",48,confirmation},{"--third-",64,third_grid}};
        for (const auto& grid : grids) {
            const bool list = mode == grid.prefix+"list";
            const bool stream = mode == grid.prefix+"stream";
            const bool sample = mode == grid.prefix+"sample";
            if (!(list || stream || sample)) {
                if (mode.rfind("--",0) == 0) continue;
                for (const auto& s : grid.jobs()) {
                    if (mode == s.id()) { print(s,0); return 0; }
                }
                continue;
            }
            int index = 0;
            for (const auto& s : grid.jobs()) {
                if (list) {
                    describe(s);
                    std::cout << '\n';
                } else if (stream || index % 157 == 0) print(s,grid.maximum);
                ++index;
            }
            if (!std::cout) throw std::runtime_error("output failed");
            return 0;
        }
        throw std::invalid_argument("unknown ID, see workloads --list, --confirm-list or --third-list");
    } catch (const std::exception& error) {
        std::cerr << "workloads: " << error.what() << '\n';
        return 1;
    }
}
