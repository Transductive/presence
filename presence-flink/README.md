# Presence Flink

Approximate duplicate suppression for **keyed Java DataStreams on Flink 2.x**.
Choose a fixed-size **[`BloomFilter`][presence-fixed]** or a growing
**[`ScalableBloomFilter`][presence-scalable]** for membership within each stream key.
Uses the established DataStream API. Java 21 is required by Presence; configure
the Flink runtime to use Java 21 too. The separate experimental DataStream API V2,
Table/SQL, and Python APIs are outside this module.

See [Tested Flink Versions](#tested-flink-versions) for exact runtime coverage.

Read the [Flink field guide](https://transductive.github.io/presence/docs/flink/),
[memory and recovery architecture](https://transductive.github.io/presence/docs/flink/#from-memory-to-recovery),
and [API reference](https://transductive.github.io/presence/api/flink/index.html).
Flink examples run in a JVM; the website's browser playground is for core filters
and does not load Flink dependencies.

## Make a Membership Decision

```java
import io.transductive.presence.flink.BloomBackend;
import io.transductive.presence.flink.BloomDeduplicator;
import io.transductive.presence.flink.Decision;

// Event::eventId returns a non-null String.
var deduplicator = BloomDeduplicator.<Event>by(Event::eventId)
    .scalable(1_000)
    .backend(BloomBackend.HEAP)
    .onPossibleDuplicate(event -> Decision.DROP)
    .build();

var output = deduplicator
    .applyTo(events.keyBy(Event::tenantId))
    .uid("event-membership");

output.sinkTo(yourSink);
```

**[`keyBy(Event::tenantId)`][flink-keyby]** performs **partitioning by stream key**
and returns a **[`KeyedStream<Event, String>`][flink-keyed-stream]**. Attaching
Presence creates a **[keyed operator][flink-keyed-operator]**; its **[operator parallelism][flink-parallelism]**
sets how many **[operator subtasks][flink-subtasks]** execute it. At a given
parallelism, records with the same key reach the same subtask, and each subtask
can handle many different keys.

Within each subtask, Presence lazily creates **one
[`ScalableBloomFilter<String>`][presence-scalable] per distinct stream key** for
`.scalable(...)`, or **one [`BloomFilter<String>`][presence-fixed] per distinct
stream key** for `.fixed(...)`. For example, parallelism 3 and four accessed
tenant keys means four filter instances distributed across three subtasks.
There is no global shared filter, and parallelism does not set the filter count.

**`by(Event::eventId)`** selects the **membership ID** checked inside that per-key
filter. Here, `tenantId` is the stream key and `eventId` is the membership ID.
The same membership ID in different tenants has independent membership.
Capacity is **per stream key**. Choose a key that groups many membership IDs
together; keying by individual event ID allocates a whole filter per ID.

Flink's **[keyed state][flink-keyed-state]** is scoped to the current record's
stream key. Both **[`BloomBackend.HEAP`][presence-backend]** and
**[`BloomBackend.MANAGED_STATE`][presence-backend]** keep their live filter
instances in JVM heap. Only `MANAGED_STATE` also registers Flink-managed keyed
state for recovery. Calling `keyBy` alone does not checkpoint heap objects.

The operator checks membership before insertion. A definitely-absent ID is
remembered and its original record is forwarded. A possible duplicate invokes
the callback, which chooses `DROP`, `FORWARD`, or `FORWARD_WITH_MEMBERSHIP`.
The callback is mandatory; there is no implicit dropping policy. `DROP` accepts
that false positives can discard genuinely new records. Both forwarding decisions
also forward actual repeats. No decision means the event has been delivered to a
sink. This is not an at-most-once or exactly-once delivery guarantee, nor
latest-event-time selection.

The callback runs synchronously on the operator thread. Keep it quick, do not
mutate the record, and do not capture non-serializable objects such as a live
database client. Callback failures fail the task; null decisions and null IDs
are errors. This version accepts string event IDs with the core library's UTF-8
semantics. It does not implicitly use `toString()` to encode arbitrary IDs.

## Forward with Membership

Use `FORWARD_WITH_MEMBERSHIP` and `applyToWithMembership` when downstream code
needs the observation alongside the original event:

```java
var output = BloomDeduplicator.<Event>by(Event::eventId)
    .scalable(1_000)
    .onPossibleDuplicate(event -> Decision.FORWARD_WITH_MEMBERSHIP)
    .build()
    .applyToWithMembership(events.keyBy(Event::tenantId))
    .uid("event-membership-result");
```

The output type is **[`MembershipResult<Event>`][presence-result]**, a Java record in
`io.transductive.presence.flink`:

```java
Event event = result.value();
boolean maybePresent = result.maybePresent();
```

| Observation Before Insertion | Output |
| --- | --- |
| Definitely absent from the current stream key's filter | Original event with `maybePresent() == false`; the membership ID is remembered |
| Possibly present and the callback forwards it | Original event with `maybePresent() == true` |
| Possibly present and the callback returns `DROP` | No output |

The flag describes the configured filter's observation, **not proof of a
duplicate**. A new membership ID can receive `true` because of a false positive.
After a per-key reset, a previously observed ID can receive `false` again. The callback still runs only
for possible duplicates; definitely-absent events do not invoke it.

Flink needs one output type when the job is constructed. `applyToWithMembership`
wraps **every forwarded event**, including definitely-absent events. If a callback
mixes `FORWARD` and `FORWARD_WITH_MEMBERSHIP`, both yield a result with the actual
membership flag. `DROP` still suppresses output. The existing `applyTo` preserves
`T`; if its callback returns `FORWARD_WITH_MEMBERSHIP`, the task fails with an
instruction to use `applyToWithMembership` instead. A callback's decision is
only known when a possible duplicate arrives, so this check happens at runtime.

Presence supplies the wrapper's Flink type information using the input stream's
payload type, so callers do not need an extra `.returns(...)`. The wrapper uses
Flink's record/POJO serializer and preserves the configured serializer for `T`.
It wraps the incoming value without copying or mutating it; ordinary Flink
object-reuse rules apply. Event timestamps and watermarks are preserved.

## Choose Filter Sizing

| Option | Behavior |
| --- | --- |
| `.scalable()` | Default: a **`ScalableBloomFilter`** with initial capacity 1,000 per stream key |
| `.scalable(initialCapacity)` | Choose the first layer's expected capacity in **`ScalableBloomFilter`** |
| `.fixed(expectedInsertions)` | A fixed-size **`BloomFilter`**; overfilling increases false positives |
| `.falsePositiveProbability(0.01)` | Default target: 1%; scalable budgets this across all layers |
| `.hashingStrategy(strategy)` | Choose a core strategy; default is Murmur3 |
| `.backend(BloomBackend.HEAP)` | Default: operator-owned memory, excluded from checkpoints |
| `.backend(BloomBackend.MANAGED_STATE)` | Heap primary with checkpointed layers and counters |
| `.metrics(BloomMetrics.BASIC)` | Default: decision/reset, resident-key, and managed-state I/O metrics |
| `.metrics(BloomMetrics.DETAILED)` | Add sampled aggregate Bloom statistics per operator subtask |
| `.metricsRefreshInterval(Duration.ofSeconds(30))` | Default interval for detailed sampling; has no effect in BASIC |

Building configuration allocates no filter bit arrays. Actual sizing is subject
to the core filter's supported limits when a stream key's filter is first created.
The number of distinct stream keys and the layers in each `ScalableBloomFilter`
can grow without a fixed total memory bound.

### Budget Heap per TaskManager

A **[TaskManager][flink-task-slots]** is a worker JVM. Its **task slots** provide
scheduling capacity; **operator parallelism** determines the number of
**subtasks**. Multiple subtasks can share one TaskManager's JVM heap. A task slot
does not impose a separate memory cap on Presence's operator-owned filters.

For example, **one TaskManager with eight task slots**, running Presence at
**parallelism 8**, can hold **10,000 `ScalableBloomFilter` instances** after
processing 10,000 distinct tenant keys. The subtasks divide ownership of the
keys, but all filter instances consume the **same worker's heap**. Increasing
parallelism alone redistributes those keys and adds subtask overhead; it does
not multiply the filter count for a fixed set of keys.

Budget memory from **resident stream-key count**, **per-key filter size**, and
all `ScalableBloomFilter` layers, plus key, index, and other job overhead across
the worker's subtasks. **Per-key capacity** does not cap the number of keys.
**`MANAGED_STATE`** adds recovery storage while retaining active filter instances
in heap; neither backend automatically evicts idle keys.

## Keep Lookups on Heap and Recover Membership

Select **`BloomBackend.MANAGED_STATE`** to retain heap lookups while including
membership in Flink **checkpoints and savepoints**:

```java
environment.enableCheckpointing(10_000);

var output = BloomDeduplicator.<Event>by(Event::eventId)
    .scalable(1_000)
    .backend(BloomBackend.MANAGED_STATE)
    .onPossibleDuplicate(event -> Decision.DROP)
    .build()
    .applyTo(events.keyBy(Event::tenantId))
    .uid("tenant-event-membership");
```

Each **stream key** has its own **[Flink-managed keyed state][flink-keyed-state]**:

- **[`MapState<Integer, byte[]>`][flink-map-state]** maps a **layer index** to
  that layer's versioned snapshot. Flink supplies the outer stream key through
  its current-key context; the integer map key identifies a layer inside that
  key's filter, not a tenant ID.
- **[`ValueState<byte[]>`][flink-value-state]** holds the **manifest**: filter
  configuration, layer count, and the per-key event counter used by reset hooks.

Each `ScalableBloomFilter` may save multiple layers. A fixed-size `BloomFilter`
uses only layer zero. Flink's **state backend** (managed heap or RocksDB) and
**checkpoint storage** remain application choices, independent of Presence's
`BloomBackend` option.

Inserts and lookups run against the stream key's heap `ScalableBloomFilter` or
`BloomFilter` instance. Mutations mark **layers** dirty;
repeated mutations are coalesced. Before the backend captures a checkpoint,
the operator flushes dirty layers for **every dirty stream key**, then writes
its manifest. Duplicate-only traffic updates the counter without rewriting
layer bytes. No background threads access keyed state, and snapshots never
share writable bit arrays with the live filter.

After restore, each key's saved layers are loaded once on first access, before
its hooks or membership check. Resident keys need no further backend reads.
Untouched restored keys remain in managed state and are included in later
checkpoints without being loaded. New jobs do not read state to create filters.
When operator **parallelism** changes, Flink redistributes **keyed state** across
the new **operator subtasks**. Each receiving subtask reconstructs the filter
instances for its stream keys on first access.

A reset discards the heap layers and schedules deletion of the old saved layers.
That deletion, the replacement filter's layers, and the reset counter enter the
same next checkpoint. Recovery returns to the selected checkpoint's membership lifetime;
it does not resurrect a pre-reset filter from a later checkpoint.

Recovery requires a **completed checkpoint or savepoint**, replayable inputs,
and the normal Flink recovery configuration. A backend write or `close()` is not
a durable recovery boundary. Dirty state may lag on the backend between
checkpoints, but is synchronized when a snapshot is taken. Membership remains
approximate; persistence does not make `DROP` an exact deduplicator.

Keep the operator UID, key semantics, ID encoding, filter type, capacity,
probability, and hashing strategy stable across restores. Configuration changes
are rejected when a saved key is first loaded. Snapshot versions and checksums
reject unsupported or corrupt core payloads; there is no automatic state migration.

All resident `ScalableBloomFilter` or `BloomFilter` instances still need to fit
in JVM heap. Managed state adds a second copy and checkpoint serialization/write
costs; it is not an overflow tier or
an eviction policy. Flushing a large dirty layer can delay the synchronous
checkpoint phase. Only changed **layers** are written, not individual changed words.

## Reset Membership before a Lookup

No reset policy is enabled by default. Add custom or built-in callbacks with
`beforeLookup`; repeated calls append hooks in registration order. Hooks run
for every event after its ID is validated, before membership is checked or the
current event is counted. They work with both filter types and output modes.

### Reset by Event Count

```java
import io.transductive.presence.flink.ResetPolicy;

var output = BloomDeduplicator.<Event>by(Event::eventId)
    .scalable(1_000)
    .beforeLookup(ResetPolicy.BATCH_RESET_SIZE.every(10_000))
    .onPossibleDuplicate(event -> Decision.DROP)
    .build()
    .applyTo(events.keyBy(Event::tenantId));
```

Each **stream key** has its own **event counter**. In this `.scalable(...)`
example, events 1–10,000 use the same **`ScalableBloomFilter`**; event 10,001
replaces it before lookup and becomes event 1 of the next batch.
**Every observed event counts**, including duplicates and dropped events. This
is independent of initial filter capacity and is not a count of distinct
membership IDs.
The threshold must be positive. The reset occurs on the next arriving event,
so an idle stream key keeps its last filter until it receives another event.

### Reset on a Tombstone

Implement `Tombstone` on the stream's declared event type:

```java
import io.transductive.presence.flink.Tombstone;

public record Event(String tenantId, String eventId, boolean tombstone)
        implements Tombstone {
    @Override public boolean isTombstone() { return tombstone; }
}
```

Then add this builder option:

```java
.beforeLookup(ResetPolicy.ON_TOMBSTONE)
```

When `isTombstone()` is true, the policy clears **the current stream key's entire
filter and event counter**. It does not delete a single membership ID.
`applyTo` and `applyToWithMembership` reject a declared stream type that does not
implement `Tombstone`, before attaching an operator. The policy also checks
actual event instances at runtime. Declare the implementing type, rather than
an unrelated superclass or `Object`.

A tombstone is still an ordinary input record for lookup/output: it requires a
non-null event ID, is remembered in the new filter, counts as its first event,
and is forwarded with `maybePresent() == false` in membership-output mode.
It is not consumed as a control-only message. A downstream filter can suppress
markers when your sink should not receive them.

### Supply a Custom Hook

For an application event with a `startsNewBatch()` signal:

```java
.beforeLookup((event, membership) -> {
    if (event.startsNewBatch()) {
        membership.clearCurrentKey();
    }
})
```

`membership.eventsSinceReset()` returns this key's earlier event count, excluding
the current event. `clearCurrentKey()` removes its filter and counter; later
hooks see zero and the current event begins fresh membership. Repeated clears
are harmless. Custom callbacks implement the serializable `BeforeLookup<T>`
interface; captured objects must also be serializable. Exceptions fail the task.

Custom hooks and canned policies can be registered together. They run on the
operator thread, so avoid blocking I/O and event mutation. The control handle
is valid only during that record's before-lookup callbacks; retaining it for
later calls or using it from another thread throws `IllegalStateException`.

### Understand the Reset Boundary

Clearing releases the old `ScalableBloomFilter` (including all its layers) or
`BloomFilter` for garbage collection; it does not merely zero the bit arrays.
The current event creates a new filter at the configured initial size. IDs from a previous batch may pass
again. With `HEAP`, counters and membership start empty after restart or restore.
With `MANAGED_STATE`, both recover from the selected checkpoint.

These are event-driven, per-key resets. They do not evict idle stream keys, bound
the number of per-key filter instances, or guarantee a heap/probability budget.
There is no timer, TTL, or Flink window lifecycle attached to this policy.

## Understand Heap Lifetime

**`BloomBackend.HEAP`** means ordinary memory owned by each **operator subtask**,
**not** Flink-managed heap state. The adapter retains **stream keys** and filter
bits, but no incoming records or membership IDs. It copies retained stream keys
through Flink's configured serializer so upstream object reuse cannot mutate
stored map keys. Membership is released
on a per-key reset or when the task closes, and starts empty after restart,
restore, or rescaling. Without a reset hook, membership lasts for the task attempt.

This first keyed operator has no TTL, window ownership, or window cleanup.
Putting it before or after a window operator does not make its heap expire.
A future window-specific adapter must explicitly implement that lifecycle.
Reference-set loading and broadcasting are not implemented here. Choose
`MANAGED_STATE` above when membership must participate in recovery.

## Checkpoint Awareness

With `HEAP`, configure Flink checkpointing **before** `applyTo` or `applyToWithMembership` for
a startup warning. When checkpointing is enabled, each operator instance warns
that HEAP membership is excluded from checkpoints and savepoints. S3, filesystem, and JobManager
checkpoint storage all have the same limitation. The configured Flink state
backend is independent of both the checkpoint destination and our HEAP choice.

Only a storage description (such as `s3 checkpoint storage`) is logged, never a
bucket, full URI, credentials, or query parameters. The diagnostic does not
contact the checkpoint destination or claim to verify its durability.

If checkpointing is enabled after the operator is attached, the first actual
checkpoint triggers the warning instead. Restore also triggers a warning.
In `HEAP` mode checkpoint callbacks are used only for this diagnostic; no Bloom state is
registered or saved. The job continues, and the warning is emitted at most
once per operator instance per task attempt.

Metrics under the `presence` group expose `possibleDuplicates`, `forwarded`,
`dropped`, `bloomGroups`, and `membershipResets`. The reset counter counts existing
per-key filters reset by hooks; clearing an absent filter is a no-op. A possible duplicate
is not an exact duplicate count or a measured false-positive count.

`MANAGED_STATE` also exposes `stateLayerReads`, `stateLayerWrites`, and
`stateLayerBytesWritten`. Reads count restored layer loads; writes count successful
backend puts, including retries, rather than completed checkpoints. Bytes exclude
the small manifests and backend overhead. **`bloomGroups`** counts **heap-resident
stream keys**, excluding restored keys not yet accessed; it does not count filter
layers or Flink **[key groups][flink-key-groups]**. Metrics reset on
each task attempt; the per-key batch counter is checkpointed separately.

## Detailed Bloom Metrics

Opt in on either backend, with either output mode:

```java
import io.transductive.presence.flink.BloomMetrics;
import java.time.Duration;

var deduplicator = BloomDeduplicator.<Event>by(Event::eventId)
    .scalable(1_000)
    .backend(BloomBackend.MANAGED_STATE)
    .metrics(BloomMetrics.DETAILED)
    .metricsRefreshInterval(Duration.ofSeconds(30)) // Optional; this is the default.
    .onPossibleDuplicate(event -> Decision.DROP)
    .build();
```

Presence registers these **gauges** under `presence.statistics` in Flink's
**[operator metric group](https://nightlies.apache.org/flink/flink-docs-release-2.0/docs/ops/metrics/)**.
Each **operator subtask** samples all of its **heap-resident stream keys**.
Metric series grow with **operator parallelism**, not tenant/key cardinality:
there are no per-key labels or per-filter SDK wrappers. Exported names include
Flink's normal scope and depend on the selected reporter.

| Gauge | Meaning at the Last Sample |
| --- | --- |
| `bloomGroups` | Number of resident per-key filters sampled; the existing `presence.bloomGroups` remains a live count |
| `layers` | Sum of layers across sampled filters; each fixed Bloom contributes one |
| `bitArrayBytes` | Sum of allocated bit-array payload bytes, including storage-word rounding |
| `estimatedElements` | Sum of occupancy-based membership estimates across keys; the same ID in two keys contributes to both |
| `maximumActiveLayerFillRatio` | Maximum fixed fill or scalable active-layer slice fill across resident filters |
| `maximumEstimatedFalsePositiveProbability` | Maximum estimated per-filter probability, not a measured rate or a sum across keys |
| `refreshCount` | Completed statistics samples in this task attempt, including manual samples |
| `lastRefreshDurationNanos` | Time spent computing the latest aggregate sample; excludes publication, export, and checkpoint work |

`bitArrayBytes` is **not total retained heap**: keys, maps, objects, hash
workspaces, per-slice counters, and telemetry are excluded. Occupancy estimates
are not exact distinct counts. A saturated fixed filter can make
`estimatedElements` positive infinity; its fill and probability still report 1.

All detailed gauges start at zero for the initially empty resident index.
After the first **successful record** following the interval, including a
**dropped possible duplicate**, the operator synchronously computes and publishes
a new immutable sample. Between refreshes, enabled metrics only add an interval
check. **BASIC** adds neither that clock check nor the statistics traversal.
Failed records do not trigger automatic refresh. An explicit manual refresh in
an earlier hook still takes effect if later processing fails. An **idle subtask** retains
its cached values: a reporter scrape does not trigger a refresh.

**Sampling delays the triggering record on the operator thread.** Every refresh
visits all resident filters. Fixed Bloom currently performs three bit-array
cardinality scans per filter; scalable Bloom reads its layer/slice counters.
With many resident keys, that work accumulates into one synchronous pause.
Increasing the interval reduces frequency, not that pause. Bounded/incremental
sampling and alternative calculation strategies remain future work. Review
`lastRefreshDurationNanos` as cardinality grows. A shorter reporter export interval
does not make the underlying sample fresher.

Reporter threads only read safely published values. They never traverse live
Blooms, read RocksDB/keyed state, change the current state key, or mark layers
dirty. In **MANAGED_STATE**, restored keys not yet accessed remain absent from
these resident statistics. Refresh does not load them just to count them.
Metrics configuration and samples are outside the membership checkpoint format;
enable/disable detailed metrics or change its interval when restoring without
changing Bloom recovery semantics.

### Refresh Explicitly from a Hook

`MembershipControl.refreshStatistics()` is available inside a `beforeLookup`
callback when detailed metrics are enabled. It samples the **whole subtask's
resident index**, not just the current key. The current record has not yet been
observed. Call it after a deliberate reset when that change should be sampled
immediately, and gate it with an application policy rather than calling it on
every record. It restarts the automatic interval after completion.

Like the reset control, this handle is valid only within the current callback
on the operator thread. Retaining it or calling it asynchronously is an error.
Calling it with `BASIC` also throws `IllegalStateException`.

### Export through Flink

Use Flink's configured **[metric reporter](https://nightlies.apache.org/flink/flink-docs-release-2.0/docs/deployment/metric_reporters/)**
for OpenTelemetry, Prometheus, or another supported destination. Presence does
not bundle or start an SDK, exporter, collector, or reporter. Ensure the matching
Flink reporter plugin is available when the cluster starts; configure it for
your deployed Flink version.

For a Flink runtime on this host, the local smoke collector's OTLP **gRPC** port
is `4317`. Flink 2.0's OpenTelemetry reporter supports gRPC:

```yaml
metrics.reporter.otel.factory.class: org.apache.flink.metrics.otel.OpenTelemetryMetricReporterFactory
metrics.reporter.otel.exporter.endpoint: http://127.0.0.1:4317
metrics.reporter.otel.interval: 1 SECONDS
```

The collector must be reachable from each Flink process. In a container or
remote cluster, replace loopback with the collector's reachable service address.
The separate `presence-otel` module is unnecessary for this route.

### Watch a Local Flink Smoke

With Docker running Linux containers, run from the repository root:

```sh
mise run telemetry:flink                  # One minute; prints the live Grafana link first
mise run telemetry:flink -- --minutes 5
mise run telemetry:flink:rocksdb           # Native state metrics, in Linux Docker
```

The host-local **MiniCluster** runs one **JobManager**, one **TaskManager**, and
two slots. Four branches compare fixed/scalable filters with **HEAP** and
**MANAGED_STATE**, each at parallelism two. Each branch processes 16 stream keys,
starting at capacity 1,000 per key, with fresh IDs, immediate repeats, and periodic
tombstones. Detailed statistics and Flink's OTel reporter both run at one-second
intervals. Local filesystem checkpoints run every two seconds; the managed backend
is Flink's `HashMapStateBackend`. The job does not restart or test recovery.

For native state visibility, `telemetry:flink:rocksdb` runs the same MiniCluster
in a disposable Linux container with `EmbeddedRocksDBStateBackend`, incremental
checkpoints, and native RocksDB metrics enabled. Presence lookups stay on heap.

The dedicated **Presence Flink** dashboard groups cluster capacity, job health,
task flow, membership footprint, decisions, sampling cost, managed-state writes,
checkpoints, RocksDB memory/storage activity, and whole-JVM context. Shared caches
are displayed per subtask without adding duplicate observations. HashMap runs
show **No data** in RocksDB panels. The
Collector converts Flink's delta counters to cumulative counters for rate charts.
The sink checks membership/output semantics; Grafana remains an eyes-on-glass
exercise. On completion the MiniCluster stops, while Grafana and metric history
remain available with a saved run-specific time-range link.

The smoke's Flink runtime and reporter dependencies stay outside the published
library. The runner pins Flink 2.0 and its matching OTel SDK; `-PflinkVersion`
continues to select library-test runtimes. See the
[local telemetry guide](../infra/telemetry/README.md#flink-smoke) for setup,
metric caveats, and lifecycle commands.

## Add the Module to a Job

The snapshot is built from this repository and is not yet published to Maven
Central. From the repository root:

```sh
mise run publish:local
```

In the consuming Gradle project:

```kotlin
repositories {
    mavenLocal()
    mavenCentral()
}
dependencies {
    implementation("io.transductive:presence-flink:0.1.0-SNAPSHOT")
    compileOnly("org.apache.flink:flink-streaming-java:2.0.0")
}
```

Select the Flink version matching your job's runtime. The integration brings
in `io.transductive:presence` transitively. Flink itself is supplied by the job
or cluster and is not a transitive dependency of the published integration.
Maven consumers likewise declare Flink with `provided` scope. Package both
Presence JARs with your job; never bundle Flink's runtime into the job JAR.

For Maven, run the same `mise run publish:local` command first, then declare:

```xml
<dependencies>
  <dependency>
    <groupId>io.transductive</groupId>
    <artifactId>presence-flink</artifactId>
    <version>0.1.0-SNAPSHOT</version>
  </dependency>
  <dependency>
    <groupId>org.apache.flink</groupId>
    <artifactId>flink-streaming-java</artifactId>
    <version>2.0.0</version>
    <scope>provided</scope>
  </dependency>
</dependencies>
```

`compileOnly`/`provided` dependencies do not supply a standalone local runtime.
When launching your own job from the IDE, include the matching Flink runtime
(including `flink-clients`) in that launch's classpath. The repository's tests
already supply their local runtime through test-only dependencies.
See Flink's [project setup guide](https://nightlies.apache.org/flink/flink-docs-release-2.0/docs/dev/configuration/overview/)
for the runtime and packaging requirements.

## Tested Flink Versions

[Presence d89ddf0](https://github.com/Transductive/presence/commit/d89ddf03c59333edd1c3161c6bc382aa4db714e0)
passed all **95 tests per release** on the 13 [stable Flink 2.x releases](https://flink.apache.org/downloads/#all-stable-releases)
available on January 1, 2027 (UTC). Each run used the same compiled adapter on
Linux x86-64 with Temurin 21.0.13. All 89 unit and MiniCluster tests and all
6 integration tests ran, including native RocksDB checkpoint recovery.
No tests were skipped.

| Flink line | Releases that passed | Routine CI |
| --- | --- | --- |
| 2.0 | 2.0.0, 2.0.1, 2.0.2 | 2.0.0 |
| 2.1 | 2.1.0, 2.1.1, 2.1.2, 2.1.3 | — |
| 2.2 | 2.2.0, 2.2.1, 2.2.2 | — |
| 2.3 | 2.3.0, 2.3.1 | — |
| 2.4 | 2.4.0 | 2.4.0 |

Routine code changes exercise 2.0.0 and 2.4.0. Pushing a release tag runs
both test suites on all 13 versions listed above in the same Linux job.

The adapter compiles against Flink 2.0.0. The `flinkVersion` property selects the
test runtime. To check one release, run both suites from the repository root
on Java 21. Use Linux to include the native RocksDB cases.

```sh
./gradlew -PflinkVersion=2.4.0 :presence-flink:test --rerun :presence-flink:integrationTest --rerun
```

These results cover the keyed Java DataStream adapter. Flink describes
[Java 21 support](https://nightlies.apache.org/flink/flink-docs-release-2.4/docs/deployment/java_compatibility/#java-21)
as experimental. Verify your own connectors and cluster settings.

## Develop and Verify

```sh
mise run flink:build
mise run flink:test
mise run flink:integration
```

Unit tests cover stream-key isolation, both filter types, false positives, policy
decisions, serializable configuration, copied keys, and heap reset after a
checkpoint restore. `BloomDeduplicatorMiniClusterTest` is also in the ordinary
test suite: a JUnit-managed MiniCluster runs two TaskManagers and exercises both
fixed/scalable filters with `DROP` and `FORWARD`. It verifies tenant isolation,
exact output records, preserved payloads, and output from both parallel tasks.
It also exercises all three decisions with `MembershipResult` output, forces
network serialization with generic types disabled, and verifies the original
payload and membership flag. Operator tests cover pre-insertion observations,
false positives, timestamps, watermarks, mixed policies, and HEAP reset behavior.
`ResetPolicyMiniClusterTest` combines batch, tombstone, and custom hooks across
parallel tenants, including configuration serialization and immutable builder
snapshots. Hook tests also cover dropped-event counting, reset boundaries,
declared-type validation, and control-handle lifetime/thread restrictions.
Managed-state tests verify dirty-only writes, failed-write retries, checkpoint
isolation, reset recovery, aborted checkpoints, and scale-out/scale-in. The
integration suite deliberately fails a MiniCluster job after checkpoint completion
and verifies membership after restart. Native RocksDB cases run on Linux (CI or
local `act`); Windows/macOS report those cases as skipped and run managed-heap
recovery tests. RocksDB is a test dependency only, never bundled with Presence.
Run it from IntelliJ's test gutter or from the repository root:

```sh
mise run flink:test -- --tests '*BloomDeduplicatorMiniClusterTest'
```

Integration tests execute a local Flink job with parallel
tasks and object reuse. No external Kafka broker or S3 service is required.

Test reports are generated in this module's `build/reports/tests/`. Benchmarks
remain separate, manually invoked tasks.

[flink-keyby]: https://nightlies.apache.org/flink/flink-docs-release-2.0/docs/dev/datastream/operators/overview/#keyby
[flink-keyed-stream]: https://nightlies.apache.org/flink/flink-docs-release-2.0/api/java/org/apache/flink/streaming/api/datastream/KeyedStream.html
[flink-subtasks]: https://nightlies.apache.org/flink/flink-docs-release-2.0/docs/concepts/flink-architecture/#tasks-and-operator-chains
[flink-parallelism]: https://nightlies.apache.org/flink/flink-docs-release-2.0/docs/dev/datastream/execution/parallel/#operator-level
[flink-task-slots]: https://nightlies.apache.org/flink/flink-docs-release-2.0/docs/concepts/flink-architecture/#task-slots-and-resources
[flink-keyed-operator]: https://nightlies.apache.org/flink/flink-docs-release-2.0/docs/dev/datastream/operators/process_function/
[flink-keyed-state]: https://nightlies.apache.org/flink/flink-docs-release-2.0/docs/dev/datastream/fault-tolerance/state/#using-keyed-state
[flink-key-groups]: https://nightlies.apache.org/flink/flink-docs-release-2.0/docs/concepts/stateful-stream-processing/#keyed-state
[flink-map-state]: https://nightlies.apache.org/flink/flink-docs-release-2.0/api/java/org/apache/flink/api/common/state/MapState.html
[flink-value-state]: https://nightlies.apache.org/flink/flink-docs-release-2.0/api/java/org/apache/flink/api/common/state/ValueState.html
[presence-fixed]: https://transductive.github.io/presence/api/io/transductive/presence/bloom/BloomFilter.html
[presence-scalable]: https://transductive.github.io/presence/api/io/transductive/presence/bloom/ScalableBloomFilter.html
[presence-backend]: https://transductive.github.io/presence/api/flink/io/transductive/presence/flink/BloomBackend.html
[presence-result]: https://transductive.github.io/presence/api/flink/io/transductive/presence/flink/MembershipResult.html
