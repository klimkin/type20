"""Type-check, regenerate and compare local Hero Lab documents in an isolated directory."""

import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET

from import_herolab import module


def compare(original, rebuilt, location):
    # Check independently of the importer, ignoring only XML formatting whitespace.
    def content(text):
        return text if text and text.strip() else ""

    if (original.tag != rebuilt.tag or original.attrib != rebuilt.attrib
            or len(original) != len(rebuilt)
            or content(original.text) != content(rebuilt.text)
            or content(original.tail) != content(rebuilt.tail)):
        raise ValueError(f"Rebuilt document differs at {location}")
    for i, (left, right) in enumerate(zip(original, rebuilt)):
        compare(left, right, f"{location}/{left.tag}[{i}]")


def verify(paths):
    Path("dist").mkdir(exist_ok=True)
    with TemporaryDirectory(dir="dist") as folder:
        work = Path(folder)
        (work / "tsconfig.json").write_text(json.dumps({
            "extends": "../../tsconfig.json", "include": ["*.ts"],
        }))
        for i, path in enumerate(paths):
            (work / f"source{i}.ts").write_text(module(path), encoding="utf-8")
        subprocess.run(["bun", "run", "tsc", "-p", work], check=True)
        for i, path in enumerate(paths):
            output = work / f"Type20-rebuilt{i}{path.suffix}"
            subprocess.run(["bun", "src/cli.ts", work / f"source{i}.ts", output], check=True)
            original = ET.parse(path).getroot()
            compare(original, ET.parse(output).getroot(), path.name)
            print(f"{path.name} matched ({sum(1 for _ in original.iter())} elements)")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit("Supply one or more .user or .aug paths")
    verify([Path(arg) for arg in sys.argv[1:]])
