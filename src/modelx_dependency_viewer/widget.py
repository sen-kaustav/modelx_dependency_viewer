"""The ``DependencyViewer`` anywidget: Python side."""

from pathlib import Path

import anywidget
import pandas as pd
import traitlets

from .introspect import build_graph, load_model, walk_spaces
from .values import Evaluator, to_json

_STATIC = Path(__file__).parent / "static"


class DependencyViewer(anywidget.AnyWidget):
    """Explore the formulas, dependencies and values of a saved modelx model.

    Args:
        path: Folder (or zip) of the saved model, e.g. ``"savings/CashValue_SE"``.
        formula: Formula to show first, e.g. ``"net_cf"``.
        points_ref: Name of the reference holding the model point table, or of
            the formula returning it.
        length_cell: Name of the formula giving the number of time steps.
    """

    _esm = _STATIC / "viewer.js"
    _css = _STATIC / "viewer.css"

    graph = traitlets.Dict().tag(sync=True)  # Python -> browser, fixed
    request = traitlets.Dict().tag(sync=True)  # browser -> Python
    response = traitlets.Dict().tag(sync=True)  # Python -> browser

    def __init__(self, path, formula="net_cf", points_ref="model_point_table",
                 length_cell="proj_len", **kwargs):
        super().__init__(**kwargs)
        self.model = load_model(path)
        nodes = build_graph(self.model)
        cells = [i for i, n in nodes.items() if n["kind"] == "cell"]
        if not cells:
            raise ValueError("The model has no formulas to explore")
        self._evaluator = Evaluator(walk_spaces(self.model), nodes,
                                    points_ref=points_ref, length_cell=length_cell)

        initial = next((i for i in cells if formula in (i, nodes[i]["name"])), cells[0])
        points = self._evaluator.points
        self.graph = {
            "model": Path(path).stem,
            "nodes": nodes,
            "points": [to_json(p) for p in points],
            "pointName": self._evaluator.selector or "model point",
            "mode": ("vectorised" if self._evaluator.vectorised
                     else "one point at a time" if points else "no model points"),
            "initial": initial,
        }
        self.request = {
            "seq": 0, "selected": initial, "t": 0, "point": 0,
            "visible": [initial, *nodes[initial]["deps"]],
        }
        self.response = self._respond(self.request)

    @traitlets.observe("request")
    def _on_request(self, change):
        if hasattr(self, "_evaluator") and change["new"].get("seq", 0) > 0:
            self.response = self._respond(change["new"])

    def _point(self, request):
        """``request["point"]`` is a position in the list of model points."""
        points = self._evaluator.points
        return points[request.get("point", 0)] if points else None

    def _respond(self, request):
        try:
            nodes = self._evaluator.nodes
            selected = request["selected"]
            point = self._point(request)
            ids = [selected, *nodes[selected]["deps"]]
            tables = self._evaluator.tables(ids, point)
            length = tables["length"] or self._evaluator.length(nodes[selected]["space"], point)
            t = min(max(int(request.get("t", 0)), 0), length - 1)
            return {
                "seq": request.get("seq", 0),
                "selected": selected,
                "point": request.get("point", 0),
                "t": t,
                "maxT": length - 1,
                "badges": {i: self._evaluator.badge(i, point, t)
                           for i in request.get("visible", []) if i in nodes},
                "spec": self._evaluator.spec(point),
                **tables,
            }
        except Exception as exc:  # shown in the widget instead of failing silently
            return {"seq": request.get("seq", 0), "error": f"{type(exc).__name__}: {exc}"}

    def to_frame(self, response=None):
        """The values of what is selected in the viewer, as a DataFrame.

        * a selected table (data, or a formula returning one): that table;
        * otherwise the time series of the selected formula and its direct inputs,
          indexed by ``t``;
        * if there are no time series, their single values.
        """
        response = response or self.response
        if "selected" not in response:  # the viewer reported an error
            return pd.DataFrame()
        points = self._evaluator.points
        point = points[response["point"]] if points else None
        table = self._evaluator.frame(response["selected"], point)
        if table is not None:
            return table
        if response["series"]:
            frame = pd.DataFrame({s["label"]: s["values"] for s in response["series"]})
            frame.index.name = "t"
            return frame
        return self.constants(response)

    def constants(self, response=None):
        """The single (time independent) values among the selection and its inputs."""
        response = response or self.response
        return pd.DataFrame(
            [{"name": c["label"], "value": c.get("value", c.get("error"))}
             for c in response.get("constants", [])],
            columns=["name", "value"],
        )

    def describe(self, response=None):
        """A one line description of ``to_frame``."""
        response = response or self.response
        if "selected" not in response:
            return response.get("error", "")
        name = self._evaluator.nodes[response["selected"]]["name"]
        points = self._evaluator.points
        point = f", {self.graph['pointName']} {points[response['point']]}" if points else ""
        return f"`{name}` and its direct inputs{point}"
