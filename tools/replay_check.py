"""Cold replays for the independent Python audit. All source positions start at 1."""
from collections import OrderedDict
from itertools import combinations
from math import comb


def misses(pages, capacity, lru=False):
    # Oldest resident first. OrderedDict has an independent move-to-end operation.
    queue = OrderedDict()
    count = 0
    for p in pages:
        if p in queue:
            if lru:
                queue.move_to_end(p)
        else:
            count += 1
            if len(queue) == capacity:
                queue.popitem(last=False)
            queue[p] = None
    return count


def details(pages, a, b, seed=None):
    """Replay two literal lists, recording the actual time of every eviction."""
    left, right = [], []
    left_load, right_load, gone = {}, {}, {}
    available = set()
    first_split = first_gain = first_cross = None
    unmatched = crossing = None
    small = large = gains = losses = matched = 0
    for t, p in enumerate(pages, 1):
        x, y = p not in left, p not in right
        if seed is not None and first_cross is None and (x or y):
            seed.add(t)
        if x != y and first_split is None:
            first_split = t
        if x and not y:
            losses += 1
            available.add(p)
        if x and y:
            available.discard(p)
        if y and not x:
            gains += 1
            if first_gain is None:
                first_gain = t
            s, i = left_load[p]
            u, j = right_load[p]
            event = dict(page=p, smallLoad=s, largeLoad=u, eviction=gone[p], revisit=t,
                         smallMisses=small - i, largeMisses=large - j)
            if p in available:
                available.remove(p)
                matched += 1
            elif unmatched is None:
                unmatched = event
            if large + 1 > small and first_cross is None:
                first_cross, crossing = t, event
        if x:
            if len(left) == a:
                left.pop(0)
            left.append(p)
            small += 1
            left_load[p] = t, small
        if y:
            if len(right) == b:
                gone[right.pop(0)] = t
            right.append(p)
            large += 1
            right_load[p] = t, large
    why = dict(gains=gains, losses=losses, matched=matched,
               firstUnmatched=unmatched, crossing=crossing)
    return dict(firstSplit=first_split, firstGain=first_gain, firstCross=first_cross,
                explanation=why, delta=large - small), small, large


def original_event(event, positions):
    if not event:
        return None
    fields = ("smallLoad", "largeLoad", "eviction", "revisit")
    return dict(page=event["page"], **{k: positions[event[k] - 1] for k in fields})


def accepts(pages, positions, a, b, target):
    if not target:
        return misses(pages, b) > misses(pages, a)
    if not positions or positions[-1] != target["revisit"]:
        return False
    data, _, _ = details(pages, a, b)
    return (data["firstCross"] == len(pages)
            and original_event(data["explanation"]["crossing"], positions) == target)


def exhaustive(pages, a, b, target=None, positions=None):
    """Enumerate all index subsets including equal-valued alternatives."""
    hist = {}
    for k in range(len(pages) + 1):
        if not target:
            n = sum(count(s, b) > count(s, a) for s in combinations(pages, k))
        else:
            n = 0
            for subset in combinations(range(len(pages)), k):
                seq = [pages[i] for i in subset]
                if count(seq, b) > count(seq, a):
                    n += accepts(seq, [positions[i] for i in subset], a, b, target)
        if n:
            hist[k] = n
    return hist


def count(seq, capacity):
    q, total = [], 0
    for p in seq:
        if p not in q:
            if len(q) == capacity:
                del q[0]
            q.append(p)
            total += 1
    return total


# Use the total subset length of a full 20-item enumeration. This covers
# any trace with at most 20 runs, regardless of how often a page is repeated.
EXHAUSTIVE_LIMIT = 20
LENGTH_CHECK_LIMIT = EXHAUSTIVE_LIMIT * (1 << (EXHAUSTIVE_LIMIT-1))


def check_lengths(pages, a, b, target, lower, upper, limit=LENGTH_CHECK_LIMIT):
    """Return an independent bracket, number of runs and combinations tried.

    Enumerate lengths above a theorem, WITHOUT using the claimed search floor.
    A shortest replay takes at most one item per constant run. Each forced
    step missed in the original, hence must already start its run. Using the
    first visit of every other run keeps the order of all forced positions.
    """
    end = target["revisit"] if target else len(pages)
    runs = [i for i in range(1, end+1) if i == 1 or pages[i-1] != pages[i-2]]
    required = set()
    if target:
        required = {target[key] for key in ("smallLoad", "largeLoad", "eviction", "revisit")}
    if not required.issubset(runs) or upper > len(runs):
        raise ValueError("保留原位与连续相同访问的段首矛盾")
    optional = [i for i in runs if i not in required]
    fixed = tuple(required)
    pool = optional if target else tuple(pages[i-1] for i in optional)
    tried = 0
    for k in range(lower, upper):
        need = k - len(fixed)
        work = k * comb(len(optional), need)
        if work > limit:
            return k, upper, len(runs), tried  # did not start this length
        limit -= work
        for pick in combinations(pool, need):
            tried += 1
            if target:
                at = sorted(pick + fixed)
                seq = [pages[i-1] for i in at]
            else:
                seq = pick
            if count(seq, b) <= count(seq, a):
                continue
            if not target or accepts(seq, at, a, b, target):
                return k, k, len(runs), tried
    return upper, upper, len(runs), tried
