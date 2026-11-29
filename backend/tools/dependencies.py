"""Consulta metadatos de versiones exactas publicadas por npm y PyPI."""

from __future__ import annotations

import argparse
import sys
import tomllib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote
from urllib.request import urlopen

from pydantic import BaseModel


class PythonRelease(BaseModel):
    name: str
    version: str
    source: dict[str, object]


class PythonLock(BaseModel):
    package: list[PythonRelease]


class NodeRelease(BaseModel):
    name: str | None = None
    version: str
    resolved: str | None = None


class NodeLock(BaseModel):
    packages: dict[str, NodeRelease]


class NodeMetadata(BaseModel):
    name: str
    version: str
    deprecated: str | None = None


class PythonInfo(BaseModel):
    version: str
    classifiers: list[str]


class PythonArtifact(BaseModel):
    filename: str
    yanked: bool


class PythonMetadata(BaseModel):
    info: PythonInfo
    urls: list[PythonArtifact]


def python_packages(path: Path) -> set[tuple[str, str]]:
    with path.open("rb") as lock:
        packages = PythonLock.model_validate(tomllib.load(lock)).package
    return {
        (item.name, item.version) for item in packages if "registry" in item.source
    } | {("uv", "0.13.10")}


def npm_packages(path: Path) -> set[tuple[str, str]]:
    packages = NodeLock.model_validate_json(path.read_bytes()).packages
    result = set()
    for location, item in packages.items():
        if not location:
            continue
        if not item.resolved or not item.resolved.startswith(
            "https://registry.npmjs.org/"
        ):
            raise ValueError(f"sin verificar: origen inesperado para {location}")
        result.add((item.name or location.rsplit("node_modules/", 1)[-1], item.version))
    return result


def status(release: tuple[str, str, str]) -> str | None:
    registry, name, version = release
    label = f"{registry} {name}=={version}"
    try:
        safe = quote(name, safe="")
        url = (
            f"https://pypi.org/pypi/{safe}/{version}/json"
            if registry == "PyPI"
            else f"https://registry.npmjs.org/{safe}/{version}"
        )
        with urlopen(url, timeout=12) as response:
            payload = response.read()
        if registry == "npm":
            node = NodeMetadata.model_validate_json(payload)
            if node.version != version or node.name != name:
                raise ValueError("identidad inesperada")
            if node.deprecated:
                return f"{label}: deprecado ({node.deprecated})"
        else:
            python = PythonMetadata.model_validate_json(payload)
            if python.info.version != version or not python.urls:
                raise ValueError("versión sin archivos")
            retired = {"Development Status :: 7 - Inactive"}
            if retired.intersection(python.info.classifiers):
                return f"{label}: proyecto marcado como inactivo"
            yanked = [file.filename for file in python.urls if file.yanked]
            if yanked:
                return f"{label}: archivos retirados ({', '.join(yanked)})"
    except (OSError, ValueError, KeyError, TypeError) as exc:
        return f"{label}: sin verificar ({exc})"
    return None


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--requirements", action="store_true")
    args = parser.parse_args()
    python = sorted(python_packages(Path("uv.lock")))
    if args.requirements:
        for name, version in python:
            print(f"{name}=={version}")
        return
    npm = sorted(npm_packages(Path("/metadata/package-lock.json")))
    releases = [("PyPI", *item) for item in python] + [("npm", *item) for item in npm]
    with ThreadPoolExecutor(max_workers=12) as pool:
        failures = [item for item in pool.map(status, releases) if item is not None]
    if failures:
        sys.exit("\n".join(failures))
    print(
        f"Metadatos exactos verificados: {len(python)} versiones de PyPI y {len(npm)} de npm."
    )


if __name__ == "__main__":
    main()
