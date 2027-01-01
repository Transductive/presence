# Presence

With Presence, we study when a probabilistic membership check can save a
database query or a network request. The benefit depends on how often
values are absent, how much memory the filter uses and what it costs to
verify a possible match.

The Java 21 library implements fixed-size and scalable Bloom filters.
Our [benchmarks](docs/benchmarking.md) compare two ways to check a key.
One looks it up directly. The other checks a filter first and verifies
every possible match, including false positives.

## Checking an Account ID

Suppose a service adds every account ID to a filter. If the filter returns
`false`, the service can skip the lookup. A `true` result means the ID may
exist, so the service checks the account record. Inserts and lookups must
use the same encoding.

```java
import io.transductive.presence.bloom.BloomFilter;

var accounts = BloomFilter.forStrings(10_000, 0.01);
accounts.put("acct-42");
boolean needsLookup = accounts.mightContain("acct-42"); // true
```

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
