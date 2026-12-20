"""CPU-only, one layer. Python 3.10+. No padding, no shared expert, one source per unique row."""
import argparse
import random
from collections import Counter
from statistics import mean


def simulate(p, tokens, hot, replicas, seed):
    rng = random.Random(seed)
    experts, k, local = 384, 6, 16
    slots = experts + replicas
    if p % local or slots % p or not 0 <= replicas <= p:
        raise ValueError("Use whole nodes and equal physical slots per rank, 0 <= replicas <= EP")
    # Give each of the first R ranks one extra copy of expert 0.
    # Fill remaining slots in increasing expert order. Illustrative, not EPLB.
    owners = [[] for _ in range(experts)]
    e = 0
    for rank in range(p):
        if rank < replicas:
            owners[0].append(rank)
        for _ in range(slots // p - int(rank < replicas)):
            owners[e].append(rank)
            e += 1
    assert e == experts
    logical = Counter()
    loads = [0] * p
    remote = unique_ranks = unique_nodes = 0
    for i in range(tokens):
        src = i % p
        if rng.random() < hot:
            ids = [0] + rng.sample(range(1, experts), k - 1)
        else:
            ids = rng.sample(range(experts), k)
        dest = []
        for eid in ids:
            copies = owners[eid]
            rank = copies[logical[eid] % len(copies)]
            logical[eid] += 1
            loads[rank] += 1
            if rank // local != src // local:
                dest.append(rank)
        remote += len(dest)
        unique_ranks += len(set(dest))
        unique_nodes += len({d // local for d in dest})
    assert sum(loads) == tokens * k == logical.total()
    assert unique_nodes <= unique_ranks <= remote <= tokens * k
    print(f"EP={p} T={tokens} R={replicas} rows/expert={tokens*k/experts:.1f} "
          f"rank_mean={mean(loads):.1f} rank_max={max(loads)} "
          f"balance={mean(loads)/max(loads):.3f} "
          f"remote_per_token={remote/tokens:.2f}/{unique_ranks/tokens:.2f}/{unique_nodes/tokens:.2f}")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--ep", type=int, choices=[16, 32, 64], default=32)
    cli.add_argument("--tokens", type=int, default=4096)
    cli.add_argument("--hot", type=float, default=0, help="probability of forcing expert 0")
    cli.add_argument("--replicas", type=int, default=0, help="extra copies of expert 0")
    cli.add_argument("--seed", type=int, default=42)
    args = cli.parse_args()
    if args.tokens < 1 or not 0 <= args.hot <= 1:
        cli.error("tokens must be positive and hot must be in [0,1]")
    simulate(args.ep, args.tokens, args.hot, args.replicas, args.seed)
