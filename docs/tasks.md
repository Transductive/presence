# Developer Tasks

[Set up the toolchain](../CONTRIBUTING.md#set-up-your-tools) and run the
following tasks from the repository root.

## Developer Commands

Start with `mise tasks ls` (or `mise run`) to list the available commands.

| Command | What it does |
| --- | --- |
| `mise run build` | Compile, test, and package the library. |
| `mise run test` | Run the unit tests. |
| `mise run check` | Run Gradle's verification tasks. |
| `mise run clean` | Remove generated build outputs. |
| `mise run docs` | Generate API documentation. |
| `mise run publish:local` | Build, test, and publish to local Maven. |
| `mise run ci` | Clean, package the library, and run unit tests. |
| `mise run ci:lint` | Validate GitHub Actions workflows with actionlint. |
| `mise run ci:local` | Run the Ubuntu CI job locally with act and Docker. |
| `mise run benchmark` | Compare Bloom, HashSet, and HashMap with JMH. |
| `mise run benchmark:check` | Manually compile the benchmark harness and verify its fixtures. |
| `mise run benchmark:smoke` | Quickly verify the benchmark harness at N=1,000. |
| `mise run benchmark:scalable` | Compare fixed-size vs. growing Bloom, with timing, layer counts, and accuracy. |
| `mise run benchmark:otel` | Compare raw Bloom and OTel wrapper costs, including synchronous statistics refresh. |
| `mise run benchmark:otel:smoke` | Validate the optional OTel benchmark harness at N=1,000. |
| `mise run benchmark:flamegraph` | Record JFR profiles and generate HTML flamegraphs. |
| `mise run benchmark:allocation` | Audit lookup allocation, then compare five string input kinds at N=1,000. |
| `mise run benchmark:misses` | Compare absent lookups with hot and broad query pools across all five sizes. |
| `mise run benchmark:prefilter` | Measure Bloom plus exact verification, including false positives. |
| `mise run benchmark:heap` | Compare reachable heap and memory added beyond shared input keys. |
| `mise run benchmark:large` | Compare standard and experimental blocked Bloom with JDK collections at 1,000, 10 million, and 50 million keys. |
| `mise run benchmark:large:accuracy` | Calibrate blocked sizing or check held-out false-positive rates. |
| `mise run benchmark:large:heap` | Measure the large benchmark's retained query-pool memory. |
| `mise run benchmark:review` | Turn your saved large runs into a combined browser review. |

These commands work without shell activation. Arguments after `--` go to the
task's underlying command (Gradle for build and test tasks).

```sh
mise run test -- --tests 'io.transductive.presence.bloom.BloomFilterTest'
mise run gradle -- dependencies --configuration runtimeClasspath
```

The HTML report is written to `presence/build/reports/tests/test/index.html`. A full
`mise run build` also produces the library, sources, and Javadoc JARs in `presence/build/libs/`.
API documentation is generated at `presence/build/docs/javadoc/index.html`. See the [Build workflow](../.github/workflows/ci.yml) for platform-specific checks. Mise delegates builds to the Gradle wrapper,
so Gradle controls build and test behavior in both the terminal and IntelliJ.
Regular `build`, `check`, and `ci` do not compile or run benchmark sources or
fixtures. Use `mise run benchmark:check` explicitly when working on the harness.

## Test Workflow Changes Locally

Mise installs pinned [actionlint](https://github.com/rhysd/actionlint) and
[act](https://nektosact.com/) versions when their tasks run. They are optional.
The usual Java build does not require Docker.

```sh
mise run ci:lint
mise run ci:local -- --list
mise run ci:local
```

`ci:lint` checks workflow syntax and expressions without Docker. `--list`
lists the selected workflow job without running it. For execution (including
act's `--dryrun`, which still connects to Docker),
install and start [Docker](https://nektosact.com/installation/index.html#docker),
using Linux containers on Windows, and confirm `docker info` succeeds.
The first run downloads the Ubuntu runner image, actions, and build tools.

`ci:local` lints first, then runs the **Ubuntu build job** from
`.github/workflows/ci.yml`, compiling and packaging the library and running its unit tests against
your local working tree. It uses an Ubuntu 26.04 amd64 container. Apple Silicon
runs it through emulation. Windows and macOS jobs still run on GitHub. The
container approximates the hosted runner, so hosted CI remains the final check.
The Build workflow checks the site on Linux and publishes from `main` on GitHub. Local runs cannot reproduce the Pages permissions or deployment environment. See act's
[runner guide](https://nektosact.com/usage/runners.html) and
[unsupported features](https://nektosact.com/not_supported.html).

No repository secrets are required for this build. If you need a GitHub token
for API rate limits, use `mise run ci:local -- --secret GITHUB_TOKEN` to enter it
interactively. Optional root `.secrets`, `.env`, and `.vars` files are ignored by Git.

## Documentation Website

```sh
mise run site:serve
```

Open **http://127.0.0.1:8787/**. Stop with Ctrl+C. Restart after editing to rebuild.
Use `mise run site:build` for the static artifact in `build/site/` and
`mise run site:check` to verify internal links, anchors, and assets. See the
[website authoring guide](../site/README.md) for content and hosting configuration.
Generated pages remain ignored. Editable site and theme templates are tracked.

See [publishing setup](../site/README.md#publish-with-github-pages)
for GitHub Pages and [the playground](https://transductive.github.io/presence/playground/)
for browser examples.

## Benchmark and Profile

```sh
mise run benchmark
mise run benchmark:misses
mise run benchmark:prefilter
mise run benchmark:heap
mise run benchmark:flamegraph
```

Each command prints an **Open this file in your browser** link when it finishes.
The monochrome, offline HTML report shows lookup scaling across N, compares
implementations, and links to the raw JMH JSON.
Profile reports also link to interactive flamegraphs and the original JFR files.
Runs are saved separately under `build/reports/benchmarks/`. `clean` removes them.

The timing suite tests **N=1,000 / 10,000 / 100,000 / 500,000 / 1,000,000** values.
It measures hit, miss, and mixed lookups, plus construction of a populated
structure. Lookup compares all five Bloom hashing strategies with the JDK
collections. Allow at least 32 minutes for the full suite. The default flamegraph run
focuses on mixed lookups across those same five sizes, using Java Flight Recorder on Windows,
macOS, and Linux.

For a fast harness check, run `mise run benchmark:smoke`. Smoke scores are
explicitly labeled as unsuitable for performance conclusions. Benchmark compilation,
fixture tests, and timed runs are all opt-in. Use `mise run benchmark:check` for
fixture verification. JMH and profiling dependencies are isolated from the library artifact.

See [Benchmarking](benchmarking.md) for parameters, methodology, and how to
interpret the graphs. The miss suite separates a small reused query pool from
a broader working set. Fresh query construction can also be selected to charge
string creation and hashing to every implementation. The prefilter suite checks
Bloom positives against an exact map and includes controlled downstream work.
The heap report distinguishes the reachable object graph from memory added
beyond already-shared keys. These answer different questions from allocation
per lookup.

[Overview](../README.md) · [Contributing](../CONTRIBUTING.md)
