# Using Presence

Both filters are insert-only. Use the same encoder to insert and look up
a value. If a false positive could drop a valid record, verify the match
against the original set.

## Get Started

The source tree builds `0.1.0-SNAPSHOT`. Follow the
[tool setup](../CONTRIBUTING.md#set-up-your-tools), then publish the snapshot
to your local Maven repository from the checkout.

```sh
mise run publish:local
```

Then add Presence to your application's Gradle Kotlin build.

```kotlin
repositories {
    mavenLocal()
    mavenCentral()
}

dependencies {
    implementation("io.transductive:presence:0.1.0-SNAPSHOT")
}
```

Gradle resolves the snapshot from `mavenLocal()`.

## A First Look

```java
import io.transductive.presence.bloom.BloomFilter;

// Plan for 10,000 distinct values with a target false-positive rate of 1%.
var members = BloomFilter.forStrings(10_000, 0.01);

members.put("alice");

members.mightContain("alice"); // true: inserted values remain discoverable
members.mightContain("bob");   // Verify a positive result against the original set.
```

Start with UTF-8 strings, or bring your own byte encoder for IDs and domain
objects. Size a filter from your expected workload, or specify its bit count
and number of hashes directly.

If the set will grow beyond an initial estimate, use a scalable filter.

```java
import io.transductive.presence.bloom.ScalableBloomFilter;

// Start around 1,000 distinct values; target 1% across all growth layers.
var growing = ScalableBloomFilter.forStrings(1_000, 0.01);
growing.put("alice");
growing.mightContain("alice"); // true, including after later growth
```

It adds larger layers as bits fill, preserving earlier membership. Memory grows
with the set, and a definite miss checks every layer. Repeated inserts do not
consume new capacity. See [Scalable Bloom](scalable-bloom-filter.md) for
growth settings, probability budgeting, and operational limits.

## Bring Your Own Types

Provide a deterministic byte encoder to define what makes a value unique.

```java
import java.nio.ByteBuffer;
import io.transductive.presence.bloom.BloomFilter;

var memberIds = BloomFilter.<Long>create(
        10_000,
        0.01,
        id -> ByteBuffer.allocate(Long.BYTES).putLong(id).array());

memberIds.put(42L);
memberIds.mightContain(42L); // true
```

The same logical value must produce the same bytes on every insert and lookup.
Null values and null encodings are rejected. Empty strings and byte arrays are
supported. Presence does not retain your values or their encoded arrays.

`forStrings` processes UTF-8 using a fixed reusable workspace, including Unicode
and malformed surrogate replacement. It avoids a fresh encoded array on each
lookup. Custom encoders control their own allocation. Use `Function.identity()`
when your inputs are already `byte[]`.

## Fixed-Size Bloom Filter Behavior

- **A negative answer is definite.** A positive answer may be a false positive.
- **Capacity is planned up front.** Adding more values increases the
  false-positive rate. The sizing target is approximate, not an exact bound.
- **Inserts are additive.** Repeated inserts are safe. Individual values cannot
  be removed.
- **Instances need external synchronization when shared.** Instances are not
  thread-safe, including concurrent lookups, because each
  filter reuses its hashing workspace.

See the [Bloom filter design notes](bloom-filter.md) for the algorithm,
hashing, sizing, and encoding contract.

MurmurHash3 with double hashing is the default. Try rapidhash v3, rapidhash Nano
v3, or Komihash 5.34 by selecting a strategy when you create the filter. All are
implemented in pure Java. The original `MessageDigest` fallback remains available.

```java
import io.transductive.presence.bloom.BloomFilter;
import io.transductive.presence.bloom.HashingStrategy;

var rapid = BloomFilter.forStrings(10_000, 0.01, HashingStrategy.RAPIDHASH_V3);
var nano = BloomFilter.forStrings(10_000, 0.01, HashingStrategy.RAPIDHASH_NANO_V3);
var komi = BloomFilter.forStrings(10_000, 0.01, HashingStrategy.KOMIHASH_5);
var sha = BloomFilter.forStrings(10_000, 0.01, HashingStrategy.SHA_256);
```

## Optional Modules

The core library lives in `presence/`. The optional
[Presence Flink integration](../presence-flink/README.md) lives in `presence-flink/`
and adds duplicate handling for Flink 2.x **[`KeyedStream`](https://nightlies.apache.org/flink/flink-docs-release-2.0/api/java/org/apache/flink/streaming/api/datastream/KeyedStream.html)**
inputs. The operator's **parallelism** determines its **subtask** count. Each
subtask owns a separate **[`ScalableBloomFilter`](https://transductive.github.io/presence/api/io/transductive/presence/bloom/ScalableBloomFilter.html)**
or fixed-size **[`BloomFilter`](https://transductive.github.io/presence/api/io/transductive/presence/bloom/BloomFilter.html)**
per **stream key** assigned to it. Filters owned by subtasks on the same
**TaskManager** share that worker JVM's heap. Size memory for resident key count
as well as per-key capacity. Core consumers do not acquire Flink dependencies.
See the [Flink field guide](https://transductive.github.io/presence/docs/flink/)
for configuration, membership results, reset hooks, and managed-state recovery.

For standalone filter metrics, the optional
[Presence OpenTelemetry adapter](../presence-otel/README.md) wraps either filter
with operation counters and bit-array footprint metrics. Your application owns
the telemetry SDK. Core consumers do not acquire OpenTelemetry dependencies.
Try the [local telemetry smoke](../infra/telemetry/README.md) with
`mise run telemetry:smoke`: a one-minute workload and live Grafana operations
overview backed by k3d, OpenTelemetry Collector, and VictoriaMetrics.
Use `mise run telemetry:flink` for a MiniCluster workload and a dedicated
Flink dashboard covering keyed membership, state writes, checkpoints, and JVM usage.

## Scope

Counting filters and general-purpose filter serialization are proposals.
The Flink adapter documents its own managed-state recovery behavior.
For measurements of lookup time, heap use and false positives, see
[Benchmarking](benchmarking.md).

## Reading behind the Code

The Bloom filter follows the insertion and lookup algorithms in Justin
Wyss-Gallifent's *CMSC 420: Bloom Filters* (University of Maryland, 2023).

[Read the bundled PDF](../resources/bloomfilters.pdf) ·
[Original source](https://www.math.umd.edu/~immortal/CMSC420/notes/bloomfilters.pdf) ·
[Reference metadata](../resources/README.md)

The scalable filter follows Almeida, Baquero, Preguiça, and Hutchison's
*Scalable Bloom Filters* (2007): [bundled paper](../resources/scalable-bloom-filters.pdf)
and [implementation notes](scalable-bloom-filter.md).

## License

[MIT](../LICENSE) © 2026 Transductive contributors.
Hash algorithm attributions and upstream licenses are in [NOTICE](../NOTICE) and
[licenses/](../licenses/), and are included in the published JARs.
The bundled reference PDFs retain their authors' rights and are excluded from the
project's MIT license.

[Overview](../README.md) · [Development](../CONTRIBUTING.md) · [Commands](tasks.md)
