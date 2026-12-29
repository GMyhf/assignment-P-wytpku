// Independent oracle for B < S at the first positive prefix. Enumerate
// actual equality patterns, caching only states with NO matching suffix.
// No lower-bound formula or JS solver is used to skip words or lengths.
#include "subset.hpp"
#include <algorithm>
#include <array>
#include <cstdint>
#include <iostream>
#include <stdexcept>
#include <string>
#include <unordered_set>

namespace {
using Line = std::array<char,7>;
int rank_of(const Line& q,int size,char p) {
    const auto at = std::find(q.begin(),q.begin()+size,p);
    return static_cast<int>(at-q.begin());  // size means absent
}
void insert(Line& q,int size,char p) {
    for (int k=size-1;k>0;--k) q[k]=q[k-1];
    q[0]=p;
}

struct State {
    Line small{},large{};   // newest first
    unsigned marked=0;      // small slots most recently loaded by a small-only miss
    int delta=0;

    // Only the return value on a crossing step is read. On a large miss
    // with a small hit, a mark from the earlier S means B was before S.
    bool step(char p,int a,int b) {
        const int i=rank_of(small,a,p);
        const bool left=i==a, right=rank_of(large,b,p)==b;
        delta+=int(right)-int(left);
        const bool old=(marked & (1u<<i))!=0;
        if (right) insert(large,b,p);
        if (left) {
            insert(small,a,p);
            marked=((marked<<1)|unsigned(!right)) & ((1u<<a)-1);
        } else if (right) {
            marked&=~(1u<<i);
        }
        return old;
    }

    // For existence of a continuation, only relative queue positions
    // matter. A name absent from both sides acts like the next fresh name.
    // For actual enumeration, keep all such names distinct in the loop.
    std::uint64_t key(int a,int b,int remaining) const {
        std::uint64_t code=remaining;
        code=code*21-delta;
        code=code*64+marked;
        code=code*8+rank_of(large,b,0);
        for (int i=0;i<a;++i) code=code*8+rank_of(large,b,small[i]);
        return code;
    }
};

class Filter {
    int a,b,first=0;
    std::unordered_set<std::uint64_t> dead;
    std::string word;

    void emit() {
        // A solution keeping B < S would itself have been emitted at
        // its own length. Only this fixed goal may use 'first' here.
        const int n=static_cast<int>(word.size());
        if (!first) first=n;
        const auto result=Subsets(a,b,word).solve(first);
        const auto& v=result.event;
        if (v[0]<=v[1] || v[3]-'a'+1!=n) throw std::logic_error("wrong event type");
        std::cout<<a<<','<<b<<','<<word<<','<<result.locked_length<<','<<v<<'\n';
    }

    bool visit(const State& s,int remaining,int used) {
        if (s.delta+remaining<=0) return false;
        const auto id=s.key(a,b,remaining);
        if (dead.count(id)) return false;
        bool success=false;
        for (int j=0;j<=used;++j) {
            State next=s;
            const char page=static_cast<char>('a'+j);
            const bool big_first=next.step(page,a,b);
            if (next.delta>0 && !(remaining==1 && big_first)) continue;
            word.push_back(page);
            if (next.delta>0) {
                emit();
                success=true;
            } else if (visit(next,remaining-1,std::max(used,j+1))) {
                success=true;
            }
            word.pop_back();
        }
        if (!success) dead.insert(id);
        return success;
    }
public:
    Filter(int a,int b): a(a),b(b) {}
    void run() {
        for (int n=1;n<=20;++n) visit({},n,0);
    }
};
} // namespace

int main() {
    std::ios::sync_with_stdio(false);
    for (int b=2;b<=7;++b) for (int a=1;a<b;++a) Filter(a,b).run();
    if (!std::cout) throw std::runtime_error("write error");
}
