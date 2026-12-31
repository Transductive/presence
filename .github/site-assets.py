"""Reuse only the public Java outputs from a verified Pages build of the same inputs."""
import json
import shutil
import sys
from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

site = Path("build/site")
roots = ("api/", "playground/lib/")
archive = site / ("java-" + sys.argv[2] + ".zip")

if sys.argv[1] == "pack":
    with ZipFile(archive, "x", ZIP_DEFLATED) as bundle:
        for root in roots:
            for path in (site / root).rglob("*"):
                if path.is_file():
                    bundle.write(path, path.relative_to(site))
elif sys.argv[1] == "restore":
    # Never execute or extract arbitrary files from the previous deployment.
    with ZipFile(archive) as bundle:
        for entry in bundle.infolist():
            name = entry.filename
            if not name.startswith(roots) or ".." in Path(name).parts or "\\" in name:
                raise ValueError(f"Unexpected Java asset {name}")
            bundle.extract(entry, site)

    # Match siteBuild for the non-generated assets, including current notices.
    theme = Path("site/themes/devlab-theme")
    licenses = site / "licenses"
    shutil.copytree(theme / "third_party", licenses / "third_party")
    shutil.copy("LICENSE", licenses / "presence-LICENSE.txt")
    shutil.copy(theme / "LICENSE", licenses / "devlab-LICENSE.txt")
    shutil.copy(theme / "THIRD_PARTY_NOTICES.md", licenses / "devlab-THIRD_PARTY_NOTICES.md")
    (site / "resources").mkdir()
    for paper in ("bloomfilters.pdf", "scalable-bloom-filters.pdf"):
        shutil.copy(Path("resources") / paper, site / "resources")
else:
    raise ValueError("Expected pack or restore")

for index in ("api/index.html", "api/flink/index.html", "api/otel/index.html"):
    if not (site / index).is_file():
        raise ValueError(f"Missing {index}")
lib = site / "playground/lib"
manifest = json.loads((lib / "manifest.json").read_text())
for key in ("library", "runner"):
    jar = lib / manifest[key]
    if jar.parent != lib or not jar.name.endswith("-" + sha256(jar.read_bytes()).hexdigest()[:16] + ".jar"):
        raise ValueError(f"Invalid playground JAR for {key}")
print(f"Verified API references and playground assets in {archive}")
