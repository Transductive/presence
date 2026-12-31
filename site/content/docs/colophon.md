+++
title = "Colophon"
description = "The tools and visual system behind this field guide."
weight = 9
+++

**Presence** is a library by Transductive, released under the MIT license.

This site uses **Zola 0.23.6**, a Rust static-site generator, and **DevLab 0.9.0**. Markdown holds the guides; Tera templates assemble the pages. Java's standard Javadoc tool generates the API reference from the same source used to build the library.

## Design

Presence shares its typography and colors with Transductive’s Basis and Origin sites. DM Sans carries headings and prose. IBM Plex Mono sets the navigation, labels and code. The palette follows your system’s light or dark appearance.

The fonts are served locally under the SIL Open Font License. DevLab and its included third-party assets retain their upstream license notices. Presence-specific overrides live outside the vendored theme.

- [Zola](https://www.getzola.org/)
- [DevLab theme](https://codeberg.org/RiPetitor/devlab-theme)
- [DevLab MIT license]({{ get_url(path="licenses/devlab-LICENSE.txt") }})
- [DevLab third-party notices]({{ get_url(path="licenses/devlab-THIRD_PARTY_NOTICES.md") }})
- [DM Sans license]({{ get_url(path="fonts/dm-sans-OFL.txt") }})
- [IBM Plex Mono license]({{ get_url(path="fonts/plex-mono-OFL.txt") }})

The site has no analytics, external font requests, or hosted search service. Documentation search runs in your browser. API search is provided by Javadoc.

## Java in the Browser

The [playground](@/playground.md) is built with [CheerpJ 5.0](https://cheerpj.com/).
Selecting **Run** loads its Java 21 runtime from CheerpJ's CDN, then compiles and
executes your example against the same Presence JAR built with the site. Your
source is not sent to a compiler server. Each run uses a disposable Web Worker.

CheerpJ is separately licensed commercial software with a free Community
offering for eligible projects. Its runtime is loaded from the vendor rather
than redistributed with Presence. See [CheerpJ licensing](https://cheerpj.com/licensing/).
