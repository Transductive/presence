# Presence

Presence explores the use of probabilistic data structures in distributed
data engineering. We study how approximate membership can reduce the
compute and storage costs of maintaining and querying state.

The Java 21 library implements fixed-size and scalable Bloom filters.
Both let a pipeline rule out absent keys before querying a backing store.

## Checking an Account ID

Suppose a service adds every account ID in a database snapshot to a filter.
Using the same encoding, it can now check IDs against that snapshot.
If the filter returns `false`, the ID is absent. A `true` result means the
ID may exist, so the service checks the account record.

```java
import io.transductive.presence.bloom.BloomFilter;

var accounts = BloomFilter.forStrings(10_000, 0.01);
accounts.put("acct-42");
boolean needsLookup = accounts.mightContain("acct-42"); // true
```

## How Much Can We Prune?

Suppose 900 of 1,000 incoming IDs are absent. If the filter returns a false
positive for 1% of those 900, the service can skip 891 lookups. It checks
the 100 existing IDs and the 9 false positives.

An upsert still needs to insert new accounts. The savings come from
skipping the search for an existing record. Our
[benchmarks](docs/benchmarking.md#exact-answers-with-a-bloom-prefilter)
measure when those savings outweigh the cost of checking every ID.

## Choosing a Filter

| Filter | Capacity | What changes as the set grows |
| --- | --- | --- |
| [Fixed-size](docs/bloom-filter.md) | One bit array | The false-positive rate rises as more bits are set. |
| [Scalable](docs/scalable-bloom-filter.md) | Adds layers | Memory grows and a miss must check every layer. |

The core library has no runtime dependencies. The [Flink adapter](presence-flink/README.md)
maintains filters per stream key. The [OpenTelemetry adapter](presence-otel/README.md)
records operations and memory use.

## Guide

1. [Use the library](docs/project-guide.md) from a local Maven build and encode custom values.
2. [Read the API reference](https://transductive.github.io/presence/api/) or
   [run a Java example](https://transductive.github.io/presence/playground/).
3. [Interpret the benchmarks](docs/benchmarking.md), including the cost of verifying matches.

[Transductive OSS](https://transductive.github.io/) · [Documentation](https://transductive.github.io/presence/docs/) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [MIT license](LICENSE) · [Notices](NOTICE)
