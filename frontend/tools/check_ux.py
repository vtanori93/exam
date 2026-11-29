"""Centraliza los diálogos de interacción y el cajón modal de navegación."""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "src"
MODAL_HOSTS = {
    "lib/shared/dialog/DialogHost.svelte",
    "lib/shared/presentation/NavigationDrawer.svelte",
}
for path in ROOT.rglob("*"):
    if path.suffix not in {".ts", ".svelte", ".css"}:
        continue
    relative = path.relative_to(ROOT)
    source = path.read_text()
    if re.search(
        r"(?<![.\w])(?:window\.)?(?:alert|confirm|prompt)\s*\(|\b(?:toast|snackbar)s?\b",
        source,
        re.IGNORECASE,
    ):
        raise SystemExit(f"Aviso flotante o diálogo nativo en {relative}.")
    uses_modal = "<dialog" in source or ".showModal(" in source
    if uses_modal and relative.as_posix() not in MODAL_HOSTS:
        raise SystemExit(f"Diálogo fuera del host central en {relative}.")
