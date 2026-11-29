"""Aplica la precedencia de configuración a comandos de Compose."""

from __future__ import annotations

import os
import sys

from environment import compose_command, compose_environment


def main() -> None:
    command = compose_command()
    os.execvpe(command[0], [*command, *sys.argv[1:]], compose_environment())


if __name__ == "__main__":
    main()
