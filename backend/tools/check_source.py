"""Verifica convenciones comprobables de código y documentación del proyecto."""

import argparse
import ast
import io
import keyword
import re
import tokenize
from pathlib import Path

IDENTIFIER = re.compile(r"[A-Za-z_][A-Za-z_0-9]*\Z")
SPANISH_WORDS = {
    "agrega",
    "archivo",
    "buscar",
    "cliente",
    "clientes",
    "correo",
    "estado",
    "fecha",
    "nombre",
    "obtener",
    "rendimiento",
    "tabla",
    "usuario",
    "aplica",
    "autoriza",
    "comprueba",
    "conserva",
    "consulta",
    "cuenta",
    "ejecuta",
    "inicia",
    "muestra",
    "recupera",
    "registra",
    "solicitud",
    "utiliza",
    "valida",
    "verifica",
}
SPANISH_PROSE = re.compile(
    r"\b(?:de|del|el|la|los|las|una|para|con|sin|que)\b", re.IGNORECASE
)


def check_readme(path: Path) -> list[str]:
    document = path.read_text(encoding="utf-8")
    prose = re.sub(r"(?ms)^\x60{3}[^\n]*\n.*?^\x60{3}[^\n]*", "", document)
    if (
        "<!-- locale: es-MX -->" not in document
        or len(SPANISH_PROSE.findall(prose)) < 10
    ):
        return [f"{path}: declara es-MX e incluye documentación en español."]
    return []


def check_python(path: Path) -> list[str]:
    errors = []
    with tokenize.open(path) as source:
        content = source.read()
    for token in tokenize.generate_tokens(io.StringIO(content).readline):
        if token.type == tokenize.COMMENT and re.match(
            r"#\s*type:\s*ignore", token.string
        ):
            errors.append(
                f"{path}:{token.start[0]}: conserva la comprobación de tipos."
            )
        if token.type != tokenize.NAME or keyword.iskeyword(token.string):
            continue
        if token.string == "Any":
            errors.append(
                f"{path}:{token.start[0]}: usa un tipo concreto o valida el dato externo."
            )
        camel_words = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", token.string)
        if not IDENTIFIER.fullmatch(token.string) or SPANISH_WORDS.intersection(
            camel_words.lower().split("_")
        ):
            errors.append(f"{path}:{token.start[0]}: usa un identificador en inglés.")
    for node in ast.walk(ast.parse(content)):
        if not isinstance(
            node, (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)
        ):
            continue
        description = ast.get_docstring(node)
        if description and not SPANISH_PROSE.search(description):
            errors.append(
                f"{path}:{getattr(node, 'lineno', 1)}: revisa el docstring en es-MX."
            )
    return errors


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", type=Path)
    parser.add_argument("--python", action="store_true")
    args = parser.parse_args()
    project: Path = args.project
    errors = check_readme(project / "README.md")
    if args.python:
        for directory in ("src", "migrations", "tests", "tools"):
            for path in sorted((project / directory).rglob("*.py")):
                errors.extend(check_python(path))
    if errors:
        raise SystemExit("\n".join(errors))
    print(f"Convenciones de código y documentación verificadas en {project}.")


if __name__ == "__main__":
    main()
