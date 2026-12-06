# modelx-dependency-viewer

An [anywidget](https://anywidget.dev) for exploring the formulas, dependencies and
values of [modelx](https://modelx.io) / [lifelib](https://lifelib.io) models. It works in
marimo, JupyterLab, VS Code and any other anywidget-compatible notebook.

> **Disclaimer:** This project is an independent work and is not affiliated with,
> endorsed by, or maintained by the [modelx](https://modelx.io) or
> [lifelib](https://lifelib.io) projects.

> **Early stage:** This project is in a very early stage of development. Expect
> breaking changes between releases.

It is intended mainly as a learning aid: a way to understand how a modelx model
fits together and to debug it. It is not designed or validated for production
use.

## Install

With pip:

```bash
pip install git+https://github.com/sen-kaustav/modelx-dependency-viewer
```

With [uv](https://docs.astral.sh/uv/), add it to your project's dependencies
(this updates `pyproject.toml` and the lockfile):

```bash
uv add git+https://github.com/sen-kaustav/modelx-dependency-viewer
```

## Usage

```python
from modelx_dependency_viewer import DependencyViewer

viewer = DependencyViewer("path/to/saved/model", formula="net_cf")
viewer
```
