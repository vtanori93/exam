"""Valida límites de capas y ciclos para ambos grafos de código fuente."""

from __future__ import annotations

import ast
import importlib.util
import sys
import unittest
from collections import defaultdict
from collections.abc import Iterable
from pathlib import Path
from typing import TypedDict

from pydantic import TypeAdapter

Entry = tuple[str, str | None, str]


class GraphInput(TypedDict):
    files: list[str]
    entries: list[Entry]


ALLOWED = {
    "domain": {"domain"},
    "application": {"application", "domain"},
    "infrastructure": {"infrastructure", "application", "domain"},
    "presentation": {"presentation", "application", "domain"},
}


def section(file: str) -> tuple[str | None, str]:
    parts = file.split("/")
    if parts[0] == "modules" and len(parts) >= 4:
        return parts[1], parts[2]
    return None, parts[0]


def forbidden(source: str, target: str | None, specifier: str, language: str) -> bool:
    module, layer = section(source)
    if target is None:
        if layer not in {"domain", "application"}:
            return False
        if language == "python":
            return specifier.split(".")[0] not in sys.stdlib_module_names
        return True
    target_module, target_layer = section(target)
    if layer == "shared":
        return target_module is not None or target_layer != "shared"
    if module is None:
        return False
    if target_module is not None:
        return module != target_module or target_layer not in ALLOWED[layer]
    if target_layer == "shared":
        return layer in {"domain", "application"} and target not in {"shared/errors.py"}
    if layer == "presentation":
        return target_layer not in {"composition.py"}
    return target_layer not in {"server"} or layer != "infrastructure"


def examine(files: Iterable[str], entries: Iterable[Entry], language: str) -> list[str]:
    graph: defaultdict[str, set[str]] = defaultdict(
        set, {file: set() for file in files}
    )
    findings = set()
    for source, target, specifier in entries:
        if forbidden(source, target, specifier, language):
            findings.add(f"Dependencia prohibida: {source} → {specifier}")
        if target:
            graph[source].add(target)
    completed: set[str] = set()
    visiting: list[str] = []

    def walk(node: str) -> None:
        if node in visiting:
            loop = visiting[visiting.index(node) :] + [node]
            findings.add("Ciclo: " + " → ".join(loop))
        elif node not in completed:
            visiting.append(node)
            for neighbor in sorted(graph[node]):
                walk(neighbor)
            visiting.pop()
            completed.add(node)

    for file in sorted(graph):
        walk(file)
    return sorted(findings)


def python_graph(root: Path) -> tuple[list[str], list[Entry]]:
    names = {}
    for path in root.rglob("*.py"):
        relative_path = path.relative_to(root)
        parts = relative_path.with_suffix("").parts
        if parts[-1] == "__init__":
            parts = parts[:-1]
        names[".".join(("backend", *parts))] = relative_path.as_posix()

    entries = []
    for module, relative in names.items():
        tree = ast.parse((root / relative).read_text(), filename=relative)
        package = (
            module if relative.endswith("__init__.py") else module.rpartition(".")[0]
        )
        for statement in ast.walk(tree):
            if isinstance(statement, ast.Import):
                items = [alias.name for alias in statement.names]
            elif isinstance(statement, ast.ImportFrom):
                base = statement.module or ""
                if statement.level:
                    base = importlib.util.resolve_name(
                        "." * statement.level + base, package
                    )
                items = [
                    f"{base}.{alias.name}" if f"{base}.{alias.name}" in names else base
                    for alias in statement.names
                ]
            else:
                continue
            for imported in set(items):
                if imported.startswith("backend.") and imported not in names:
                    raise ValueError(
                        f"Import local sin resolver en {relative}: {imported}"
                    )
                entries.append((relative, names.get(imported), imported))
    return list(names.values()), entries


class ArchitectureTests(unittest.TestCase):
    def test_cycle(self) -> None:
        first, second = "composition.py", "main.py"
        findings = examine(
            [first, second], [(first, second, second), (second, first, first)], "python"
        )
        self.assertTrue(any(item.startswith("Ciclo:") for item in findings))

    def test_framework_in_domain(self) -> None:
        for language, package in [("python", "fastapi"), ("typescript", "svelte")]:
            file = "modules/customers/domain/customer"
            self.assertEqual(len(examine([file], [(file, None, package)], language)), 1)

    def test_reversed_dependency(self) -> None:
        source, target = (
            "modules/customers/application/commands",
            "modules/customers/infrastructure/http",
        )
        self.assertEqual(
            len(examine([source, target], [(source, target, target)], "typescript")), 1
        )

    def test_cross_module_and_shared(self) -> None:
        target = "modules/auth/infrastructure/http"
        for source in ["modules/customers/presentation/page", "shared/problem"]:
            self.assertEqual(
                len(
                    examine([source, target], [(source, target, target)], "typescript")
                ),
                1,
            )


def main() -> None:
    if sys.argv[1] == "python":
        files, entries = python_graph(Path("src/backend"))
    else:
        graph = TypeAdapter(GraphInput).validate_json(sys.stdin.read())
        files, entries = graph["files"], graph["entries"]
    findings = examine(files, entries, sys.argv[1])
    if findings:
        sys.exit("\n".join(findings))
    print(
        f"Arquitectura {sys.argv[1]}: {len(files)} archivos y {len(entries)} imports revisados."
    )


if __name__ == "__main__":
    if sys.argv[1:] == ["test"]:
        unittest.main(argv=[sys.argv[0]])
    else:
        main()
