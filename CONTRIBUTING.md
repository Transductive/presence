# Contributing to Presence

For a bug report, include the input encoding, filter size and expected result.
Use synthetic values and describe the workload when reporting performance.

## Pull Requests

Open a pull request against `main` for every change. Direct pushes are blocked.
Resolve review conversations and keep your branch current. The `Build checks`
job requires all three platforms, documentation and both Flink versions on code changes.
Documentation-only changes skip Gradle. Site changes still have to render successfully.
[@MarquisC](https://github.com/MarquisC) reviews changes as the code owner.
Only @MarquisC can override review or CI requirements on a pull request.
Merges use squash.

Report vulnerabilities through the [private reporting process](SECURITY.md).

## Set Up Your Tools

Install [mise-en-place](https://mise.jdx.dev/installing-mise.html) for your platform.

| Platform | Install |
| --- | --- |
| Windows PowerShell | `winget install --id jdx.mise --exact` |
| macOS with Homebrew | `brew install mise` |
| Linux | Use your package manager via the [mise installation guide](https://mise.jdx.dev/installing-mise.html). |

Open a fresh terminal, clone the repository, and install the pinned tools. Review `mise.toml` before trusting the checkout.

```sh
git clone https://github.com/Transductive/presence.git
cd presence
mise trust
mise install
mise tasks ls
```

The repository pins Temurin 21 through `mise.toml` and Gradle through its wrapper.
Developer commands also live in `mise.toml`, separate from Gradle's build
definition. [Mise tasks](https://mise.jdx.dev/tasks/) supply the JDK and
`JAVA_HOME` automatically on Windows, macOS, and Linux, without requiring shell
activation.

## Build and Test

Run the clean build from the repository root on Windows, macOS or Linux.

```sh
mise run ci
```

For everyday work, use `mise run build` or `mise run test`; mise supplies the
project's Java environment automatically. Run `mise tasks ls` to discover all
commands. Developer commands live in `mise.toml`, separate from the build
definition in `build.gradle.kts`. Gradle owns compilation, test execution, and
incremental builds; mise provides the shared command interface.

When changing GitHub Actions workflows, run `mise run ci:lint`. If you have
Docker running Linux containers, `mise run ci:local` also runs the Ubuntu CI job
against your working tree. Mise installs the pinned tooling on demand; Docker
is optional for other development. See the
[local CI guide](docs/tasks.md#test-workflow-changes-locally) for setup and limitations.

To run one test method or pass another Gradle option:

```sh
mise run test -- --tests 'io.transductive.presence.bloom.BloomFilterTest.emptyFilterReportsAbsence'
mise run build -- --stacktrace
```

Use `mise run gradle -- <arguments>` for Gradle commands that do not have
a named mise task. Build and publish commands propagate failures, including
test failures, back to your terminal and CI.

Keep core production code in `presence/` dependent only on the Java standard library. Tests may use
JUnit Jupiter; JMH and the JFR converter belong only to the benchmark source set.
Add tests for observable behavior and boundary cases; probability
checks should use deterministic data and generous, explained bounds.

`presence-flink/` owns the Java DataStream integration and its Flink API dependencies.
`presence-otel/` owns the optional OpenTelemetry wrapper and API dependency; the
SDK belongs only to its tests, local smoke, and benchmark source sets. Use `mise run otel:test`
for adapter tests. `mise run telemetry:smoke` starts the optional
[local Grafana/VictoriaMetrics environment](infra/telemetry/README.md).
Use `mise run telemetry:flink` for the equivalent bounded MiniCluster workload.
The timed workload and Kubernetes infrastructure never run as part of CI;
smoke unit tests do (the standalone adapter uses an in-memory SDK reader;
the Flink smoke checks configuration and workload semantics without starting a cluster).
The root coordinates all modules and the website; shared Java packaging rules
live in `gradle/library-conventions.gradle.kts`. Use `mise run build:all` for all
libraries, `mise run flink:test` for Flink adapter tests, and `mise run flink:integration`
for the local parallel Flink job. See
[Tested Flink Versions](presence-flink/README.md#tested-flink-versions)
for the full compatibility results and commands to test another runtime.
Integration tests do not require Docker, Kafka, or S3.
RocksDB JNI recovery cases run on Linux; Windows and macOS skip those native cases
and verify recovery with Flink's managed heap backend. Use local `act` to exercise
Linux RocksDB from another OS. The integration suite includes a deliberate job
failure after a completed checkpoint, followed by restored membership checks.

The root Gradle project is named `presence-build` so it has a distinct component
identity from `:presence`. The published coordinates stay `io.transductive:presence`
and `io.transductive:presence-flink`; the optional telemetry module publishes as
`io.transductive:presence-otel`. Do not give the coordinator the core module's
name: dependency resolution can otherwise select the disabled root JAR.

The Linux job runs `clean build siteCheck :presence-flink:integrationTest` with
Flink 2.0.0, then repeats the adapter tests on 2.4.0 using the same compiled
libraries. Every tag push also tests the 11 intermediate releases. Check the
job summary for individual results. A failed runtime fails the build.

When adding a Flink release, update the runtime list in
[the build workflow](.github/workflows/ci.yml) and the tested versions in
the adapter README and public guide. Keep the compile baseline at 2.0.0.

The site check verifies guides, all three API references and the core-only playground.
Pages publishes that same checked site from `main`.
The site includes a ZIP of its public Javadoc and playground JARs keyed by
their tracked inputs. Site-only changes run Zola and reuse the matching ZIP.
If it is unavailable, run the Build workflow manually on `main` to regenerate
it. A missing bundle blocks publication so API pages cannot silently disappear.

Document public APIs with Javadoc, including null handling, probabilistic
semantics, and thread-safety constraints. Compiler and Javadoc warnings fail the
build. Follow `.editorconfig` and avoid committing generated files or local IDE
configuration.

For a pull request, describe the behavior changed and include the build/test
results. Changes to byte encoding, hashing, or sizing need particular care:
insertion and lookup must always agree, and sizing targets are approximate.

The [developer command reference](docs/tasks.md) covers individual tasks, reports
and local workflow tests. See [the library guide](docs/project-guide.md#get-started)
for publishing a snapshot to Maven Local.

## IntelliJ IDEA

1. Run `mise trust` and `mise install` in the repository root.
2. Run `mise where java` to find the installed JDK directory.
3. Open the repository as a Gradle project (or open `build.gradle.kts`).
4. In **File → Project Structure → SDKs**, add that directory as a JDK and select
   it as the project SDK. Set the language level to Java 21.
5. In **Settings → Build, Execution, Deployment → Build Tools → Gradle**, use the
   Gradle wrapper, choose that JDK as **Gradle JVM**, and choose **Gradle** for
   running tests. Reload the Gradle project.

An IDE launched from the desktop may not inherit the mise environment.
Select that JDK explicitly, or use another JDK 21 installation.

### Debug a Membership Check

1. In [BloomFilter.java](presence/src/main/java/io/transductive/presence/bloom/BloomFilter.java),
   break on `bind(value);` inside `mightContain`. The same call also appears
   in `put`.
2. In [BloomFilterTest.java](presence/src/test/java/io/transductive/presence/bloom/BloomFilterTest.java),
   choose **Debug** in the gutter beside `emptyFilterReportsAbsence`.
3. Inspect `value` at the first stop. It is `"presence"`. Step through the
   bit check to see why an empty filter returns `false`. Resume to hit the
   same breakpoint with the empty string.

The [Gradle test runner](https://www.jetbrains.com/help/idea/work-with-tests-in-gradle.html)
uses the project wrapper. The terminal equivalent from the repository root is
`mise run test -- --tests 'io.transductive.presence.bloom.BloomFilterTest.emptyFilterReportsAbsence'`.

## Toolchain Updates

Update the Java pin in `mise.toml` deliberately, then run `mise install`
and `mise run ci`. Keep Java on the project's target major version, 21.
To update Gradle, run its `wrapper` task with the new version and official
distribution SHA-256 checksum, then run the wrapper task again using the new
wrapper. Commit both scripts, the wrapper JAR, and its properties together.

## Writing Titles

Use title case for page titles, section headings, cards, and example names:
**Make Your First Lookup**, **Grow with the Set**, and **Fixed-Size Bloom**.
Capitalize the first and last words, nouns, pronouns, verbs, adjectives, and
adverbs. Keep articles, coordinating conjunctions, and prepositions lowercase
within a title. Preserve API names, acronyms, units, and intentional all-caps
display styling. Body copy, instructions, and action labels use sentence case.

Apply this convention to the website, repository documentation, and generated
report templates. Edit the authored source; generated HTML stays ignored.

## Benchmarks

Benchmark sources are in `presence/src/benchmark/java`, with fixture checks in
`presence/src/benchmarkTest/java`. Run `mise run benchmark:check` explicitly to compile
the harness and verify its fixtures. Benchmarks run manually, outside the
regular build and Flink integration tests. See [Benchmarking](docs/benchmarking.md)
before changing workloads.

The optional adapter has its own harness in `presence-otel/src/benchmark` and
fixture checks in `presence-otel/src/benchmarkTest`. Use
`mise run benchmark:otel:smoke` to validate it or `mise run benchmark:otel` to
measure instrumentation and automatic refresh costs. Both commands verify their
fixtures first. Keep the registered SDK reader, default-interval steady path,
and explicit forced-clock methodology; see the
[adapter benchmark guide](presence-otel/README.md#measure-instrumentation-cost).

Run `mise run benchmark:smoke` after changing the harness. Use
`mise run benchmark` for comparisons and `mise run benchmark:flamegraph` to
inspect sampled execution stacks. Keep the N=1,000 baseline, deterministic input
data, and the same workload for every implementation. Avoid data generation or
random-number generation in timed lookup methods. Return results so JMH consumes
them, and preserve fork isolation.

Record the commit, machine, and full JMH JSON when sharing measurements. Do not
use smoke runs, profiled timings, or unrelated workloads to claim an improvement.
