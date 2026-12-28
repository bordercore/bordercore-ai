"""Tests for the network-facing web server entry point."""

import runpy
from pathlib import Path
from unittest.mock import patch

import pytest

pytest.importorskip("flask_session")


@pytest.mark.parametrize("certs_exist", [True, False])
def test_server_never_enables_interactive_debugger(certs_exist: bool) -> None:
    """The server listens on all interfaces, so /console must stay disabled."""
    from webapp.app import app

    with patch.object(app, "run") as run, patch.object(Path, "exists", return_value=certs_exist):
        runpy.run_module("webapp", run_name="__main__")

    run.assert_called_once()
    assert run.call_args.kwargs["use_debugger"] is False
