from pathlib import Path

import modelx_dependency_viewer as pkg


def test_exports():
    assert pkg.DependencyViewer.__name__ == "DependencyViewer"


def test_static_assets_present():
    static = Path(pkg.__file__).parent / "static"
    assert (static / "viewer.js").stat().st_size > 0
    assert (static / "viewer.css").stat().st_size > 0
