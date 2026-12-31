# Presence Website

Zola 0.23.6 + DevLab 0.9.0, with the typography, layout and light and dark palettes used by Basis and Origin.

From the repository root:

```sh
mise install
mise run site:serve
```

Open http://127.0.0.1:8787/. This builds the complete site, including Javadoc.
Stop with Ctrl+C and restart after edits. To use another port:
`mise run site:serve -- -PsitePort=8788`.

`mise run site:check` builds, tests the playground compiler bridge, and checks
internal HTML links, fragments, and CSS assets under the deployment prefix.
`mise run site:build` assembles `build/site/`.
The default deployment base is `https://transductive.github.io/presence/`;
override it with `-- "-PsiteBaseUrl=https://example.com/docs/"`. Building does not
publish. The artifact can be served by any static host; no Node or application
server is needed. The Pages workflow builds and verifies it before deployment;
the separate library CI builds all modules and runs unit tests on Windows, macOS, and Linux.
A documentation CI job runs the same site check on pull requests, before merge.

The [Flink guide](content/docs/flink.md) explains **operator parallelism**,
**subtask ownership**, and per-**stream key** `ScalableBloomFilter` or `BloomFilter`
instances, with links to Flink terminology and Presence Javadoc. It is static
documentation. Its API reference
is unpacked from `presence-flink`'s Javadoc artifact into `build/site/api/flink/`.
Only HTML and documentation assets are copied; Flink runtime dependencies and
the integration JAR never enter `playground/lib/` or the browser classpath.

The [observability guide](content/docs/observability.md) covers the optional
`presence-otel` wrapper, metric meanings, owner-thread sampling, and local smoke
and benchmark tasks. Its generated API is unpacked from the module's Javadoc
artifact into `build/site/api/otel/`, alongside the core and Flink references.
OpenTelemetry runtime JARs remain outside the browser playground. `site:check`
verifies links and fragments across all three API references and the guides.

## Publish with GitHub Pages

The `Deploy documentation` workflow in `.github/workflows/pages.yml` builds and
deploys on pushes to `main`. It can also be run manually from the Actions tab on
`main`. Feature branches and pull requests are checked by CI but do not publish.

One-time repository setup:

1. Under **Settings → Pages → Build and deployment**, choose **GitHub Actions**.
2. Make sure the repository's visibility and GitHub plan support Pages. Public
   repositories can use Pages on GitHub Free; a private repository needs an
   eligible paid plan.
3. Merge the website and workflow into `main`, or manually run the workflow if
   they are already there.

The build reads the actual base URL from GitHub Pages, runs `mise run site:check`,
and uploads only `build/site/`. The deployment job runs after those checks pass,
using the `github-pages` environment and GitHub's built-in token. No personal
token or repository secret is required. Deployment write permissions are limited
to that job; build steps only read the repository and Pages configuration.

The workflow handles publishing separately from the cross-platform library CI.
The deploy job reports the live URL in Actions and the repository's deployments.
Generated HTML is an Actions artifact and remains outside Git.

## Browser Playground

The homepage's **Open playground** link opens `/playground/`. Edit the Java 21
example and select **Run**, or press Ctrl/Command+Enter. Choose **Fixed-Size Bloom**
for a first lookup or **Scalable Bloom** to start at 1,000, insert 5,000 values,
and check that every inserted value survives growth. `?example=scalable` links
directly to the growth example. Switching examples preserves edits in memory for
the current page; Reset restores only the selected example. A fresh Web Worker loads
CheerpJ 5.0, compiles `Playground.java`, and runs it against the actual Presence
JAR built with this site. **Stop** terminates the worker; **Reset example** stops
it and restores the selected example. Source and compiled classes stay in memory. There
is no compiler backend, account, or automatic source persistence.

The page fetches CheerpJ only after Run. Its first startup requires a network
connection and can take several seconds. Loading, compilation, and execution
have separate 120-second, 60-second, and 10-second limits. Source is limited to
32,768 characters, captured stdout/stderr to 32 KiB. Output appears when the
program finishes; stopped programs lose their buffered output. This is for small
console examples, not JMH or native-JVM performance comparisons. Browser memory
limits still apply; Web Workers do not provide a configurable heap quota.

`sitePlaygroundJar` builds the JDK-only bridge from `playground/java/`. It is
separate from the library JAR and dependency graph. `sitePlaygroundAssets`
assembles both JARs with content-hashed filenames and a generated manifest;
`siteBuild` includes them under `playground/lib/`. Nothing generated is checked
in. The editable examples live in `static/playground/Playground.java` and
`static/playground/ScalablePlayground.java`; both declare `class Playground`
because each is compiled separately. `site:check` compiles and runs both shipped
examples against the built JAR, alongside the bridge's unit tests. The normal library `build`/CI still
runs core, Flink, and OpenTelemetry adapter unit tests, with no benchmarks or browser runtime downloads.
A separate CI job verifies the Flink integration in a local runtime.

The Java preview server (`../tools/SiteServer.java`) adds JAR byte-range support
to the JDK static-file handler. GitHub Pages supports these requests too. Test
the project prefix locally with:

```sh
mise run site:serve -- "-PsiteBaseUrl=http://127.0.0.1:8787/presence/"
```

### CheerpJ Licensing

Checked against the [vendor's licensing documentation](https://cheerpj.com/docs/licensing)
on 2026-11-12. Community use covers a non-commercial open-source project's web
demo, as well as individuals and one-person companies, with a **Built with
CheerpJ** credit and runtime loading from the vendor CDN. The playground includes
that credit. We do not bundle or self-host CheerpJ, and its license is separate
from Presence's MIT license. Company-backed projects selling support, hosting,
or paid editions should recheck the [application license terms](https://cheerpj.com/licensing/)
before deployment; the project being MIT alone does not establish eligibility.

The pinned loader is `https://cjrtnc.leaningtech.com/5.0/loader.js`, initialized
with Java 21. This uses the stable JavaScript/WebAssembly runtime; the
experimental WasmGC engine is not enabled.

## Source Ownership

Page titles, headings, cards, and example names use title case. Follow the
[title-writing convention](../CONTRIBUTING.md#writing-titles) when adding content.

- `content/`: authored Markdown guides and the homepage code example.
- `templates/`: homepage and small DevLab overrides. These HTML files are source.
- `static/`: local styles, fonts, favicon, sizing calculator, and playground UI.
- `static/images/flink-memory-state.png`: checked-in architecture illustration.
  Update this 2400 × 1680 PNG when the memory/state architecture changes. The Flink
  guide embeds it through `templates/partials/architecture-diagram.html` and
  includes a text walkthrough and a full-size link. Serving the image needs no
  external account or runtime connection; it is an authored documentation asset,
  separate from ignored generated reports.
- `playground/`: website-only Java compiler bridge and its unit tests.
- `themes/devlab-theme/`: unmodified vendored runtime, MIT licensed.
- Java source comments: generated API reference; do not hand-edit generated HTML.
- `javadoc/`: API presentation overrides; assembly removes Javadoc's unused
  DejaVu font import because the site supplies its own local fonts.
- `../resources/bloomfilters.pdf` and `../resources/scalable-bloom-filters.pdf`: the bundled theory references, excluded from the library JAR and MIT license.

The sizing calculator uses the classical approximation. It does not execute the
Java implementation or claim a measured heap footprint. Benchmark HTML and local
review manifests are never included automatically.

## Theme Provenance and Upgrades

Vendored runtime directories (`templates`, `sass`, `static`, `third_party`),
`theme.toml`, and license notices come from
https://codeberg.org/RiPetitor/devlab-theme at tag **v0.9.0**, commit
`2b638831313058ba92d17095fce15454fda02eba`. Demo content and upstream tests are
excluded. Use ordinary files so a fresh clone works without submodule setup.
Keep all Presence changes outside that directory. On an upgrade, replace the
runtime tree, preserve notices, review our small overrides, and rerun site checks
plus desktop/mobile search and navigation checks.

The local DM Sans and IBM Plex Mono WOFF2 files and SIL OFL notices come from
the Basis site. `static/transductive.css` supplies fonts and colors to the guides,
playground and all three Javadoc references. The site uses no analytics or remote fonts.

The homepage diagram uses example probe positions from `BloomFilter.forStrings(5, 0.05)`.
It shows a hit, a miss and a false positive without starting a Java runtime.
If the default hashing strategy changes, check the positions in `static/lookup.js`
against the Java library.
