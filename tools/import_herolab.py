"""Convert one local Hero Lab file into an editable Type20 module on stdout."""

import json
from pathlib import Path
import sys
from xml.etree import ElementTree as ET


def entry(node):
    result = [node.tag, node.attrib]
    if node.text and node.text.strip():
        result.append(node.text)
    for child in node:
        if child.tail and child.tail.strip():
            raise ValueError(f"Unexpected mixed content after {child.tag}")
        result.append(entry(child))
    return result


def module(path):
    root = ET.parse(path).getroot()
    factory = {"Hero Lab Data": "dataFile", "Hero Lab Structure": "structureFile"}[root.get("signature")]
    if root.tag != "document" or len(root.attrib) != 1:
        raise ValueError("Expected a Hero Lab document")
    entries = json.dumps(entry(root)[2:], indent=2)
    return (f'import {{ {factory} }} from "type20/herolab";\n\n'
            f'export default {factory}({json.dumps(path.stem)}, {entries});\n')


if __name__ == "__main__":
    print(module(Path(sys.argv[1])), end="")
