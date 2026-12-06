# modelx-dependency-viewer

An [anywidget](https://anywidget.dev) for exploring the formulas, dependencies and
values of [modelx](https://modelx.io) / [lifelib](https://lifelib.io) models. It works in
marimo, JupyterLab, VS Code and any other anywidget-compatible notebook.

> [!CAUTION]
> This project is in a very early stage of development. Expect
> breaking changes between releases.

It is intended mainly as a learning aid: a way to understand how a modelx model
fits together and to debug it. It is not designed or validated for production
use.

## Install

With pip:

```bash
pip install git+https://github.com/sen-kaustav/modelx_dependency_viewer
```

With [uv](https://docs.astral.sh/uv/), add it to your project's dependencies
(this updates `pyproject.toml` and the lockfile):

```bash
uv add git+https://github.com/sen-kaustav/modelx_dependency_viewer
```

## Usage

```python
from modelx_dependency_viewer import DependencyViewer

model_path = "path/to/model"
viewer = mo.ui.anywidget(DependencyViewer(str(model_path), formula="liability_cf"))
viewer
```
You can also see it in action here directly in your browser: [![Open in molab](https://molab.marimo.io/molab-shield.svg)](https://molab.marimo.io/notebooks/nb_rFbqiVHvwjNFGcJoEvCqcg)

> [!NOTE]
> This project is an independent work and is not affiliated with, endorsed by, or maintained by the [modelx](https://modelx.io) or [lifelib](https://lifelib.io) projects.
