# Presence

Presence implements Bloom filters in Java 21. A filter answers a membership
question using less information than the original set. A negative result rules
out a value. A positive result still needs an exact lookup if a false match
would matter.

## Checking an Account ID

Suppose a service keeps a filter of all known account IDs. A miss can save a
database query. A match means the service should check the account record.
This works only if every account was added with the same encoding used for
lookups.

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

[Documentation](https://transductive.github.io/presence/docs/) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [MIT License](LICENSE) · [Notices](NOTICE)
