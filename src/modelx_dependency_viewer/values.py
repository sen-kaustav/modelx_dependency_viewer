"""Evaluate formulas for one model point and make the results JSON friendly.

Two kinds of model are supported:

* **one point at a time** (e.g. ``CashValue_SE``): the space has a parameter such
  as ``point_id``, so ``space[point]`` is used and the loaded model is not changed.
* **vectorised** (e.g. ``CashValue_ME``): formulas return one value per model point
  and the selected element is picked out.
"""

import math
import numbers
import warnings

import numpy as np
import pandas as pd


def to_json(value):
    """A scalar that survives JSON: numbers stay numbers, the rest become text."""
    if value is None:
        return None
    if isinstance(value, (bool, np.bool_)):
        return bool(value)
    if isinstance(value, numbers.Integral):
        return int(value)
    if isinstance(value, numbers.Real):
        value = float(value)
        if math.isnan(value):
            return "NaN"
        if math.isinf(value):
            return "inf" if value > 0 else "-inf"
        return value
    return str(value)


class Evaluator:
    def __init__(self, spaces, nodes, points_ref="model_point_table",
                 length_cell="proj_len", default_length=120, point_cell="model_point"):
        self.spaces = spaces
        self.nodes = nodes
        self.length_cell = length_cell
        self.default_length = default_length
        self.points_ref = points_ref
        self.point_cell = point_cell
        self.points, self.selector, self.point_space = [], None, None
        self.point_table = None
        self._find_points()

    def _find_points(self):
        """Locate the model point table and the space that projects its points.

        The table is either a reference (``CashValue_SE``) or what a formula without
        arguments returns, possibly in another space (``PA_UK_S.Data``).
        """
        for key, space in self.spaces.items():
            if self.points_ref in space.refs:
                self._use_points(key, space.refs[self.points_ref])
                return

        for key, space in self.spaces.items():
            if self.points_ref not in space.cells:
                continue
            try:
                table = space.cells[self.points_ref]()
            except Exception as exc:  # the formulas can still be explored
                warnings.warn(f"Cannot read {key}.{self.points_ref}: {_message(exc)}")
                continue
            # Prefer the space parameterized by the table's index, e.g. ``point_id``;
            # failing that, the one holding the formula for a single model point
            owner = next(
                (k for k, s in self.spaces.items()
                 if tuple(s.parameters or ()) == (table.index.name,)),
                None,
            ) or next(
                (k for k, s in self.spaces.items() if self.point_cell in s.cells), key
            )
            self._use_points(owner, table)
            return

    def _use_points(self, key, table):
        self.point_space = key
        self.point_table = table
        self.points = list(table.index)
        parameters = self.spaces[key].parameters or ()
        self.selector = parameters[0] if len(parameters) == 1 else None

    @property
    def vectorised(self):
        return bool(self.points) and self.selector is None

    def space_for(self, key, point):
        if self.selector and key == self.point_space:
            return self.spaces[key][point]
        return self.spaces[key]

    def pick(self, value, point):
        """In a vectorised model, reduce a per-model-point result to ``point``."""
        if not self.vectorised:
            return value
        if isinstance(value, (pd.Series, pd.DataFrame)):
            if len(value.index) == len(self.points) and list(value.index) == self.points:
                return value.loc[point]
        if isinstance(value, np.ndarray) and value.ndim == 1 and len(value) == len(self.points):
            return value[self.points.index(point)]
        return value

    def evaluate(self, node_id, point, args):
        node = self.nodes[node_id]
        space = self.space_for(node["space"], point)
        if node["kind"] == "data":
            return space.refs[node["name"]]
        return self.pick(space.cells[node["name"]](*args), point)

    def spec_id(self):
        """Node id of the formula that returns the selected model point, if any."""
        node_id = f"{self.point_space}.{self.point_cell}"
        return node_id if node_id in self.nodes else None

    def spec(self, point):
        """``{name, value}`` for each attribute of a model point."""
        if not self.points:
            return []
        record = None
        if self.spec_id():
            try:
                record = self.evaluate(self.spec_id(), point, [])
            except Exception:
                pass
        if not isinstance(record, pd.Series):  # fall back to the model point table
            record = self.point_table.loc[point]
        if not isinstance(record, pd.Series):
            return []
        return [{"name": str(k), "value": to_json(v)} for k, v in record.items()]

    def length(self, key, point):
        """Number of time steps to show for formulas of space ``key``."""
        node_id = f"{key}.{self.length_cell}"
        if node_id not in self.nodes:
            node_id = f"{self.point_space}.{self.length_cell}"
        if node_id in self.nodes:
            try:
                return max(int(self.evaluate(node_id, point, [])), 1)
            except Exception:
                pass
        return self.default_length

    def columns_for(self, node_id):
        """``(label, args)`` pairs: one per variant of a formula."""
        node = self.nodes[node_id]
        if node["variants"] is None:
            return []
        return [
            (node["name"] + (f" [{', '.join(map(str, v))}]" if v else ""), v)
            for v in node["variants"]
        ]

    def series(self, node_id, point, args, length):
        values, error = [], None
        for t in range(length):
            try:
                values.append(to_json(self.evaluate(node_id, point, [t, *args])))
            except Exception as exc:
                error = error or _message(exc)
                values.append(None)
        return values, error

    def badge(self, node_id, point, t):
        """The short value shown inside a box of the dependency chart."""
        node = self.nodes[node_id]
        columns = self.columns_for(node_id)
        if not columns:
            return {"note": "needs arguments"}
        label, args = columns[0]
        try:
            value = self.evaluate(node_id, point, [t, *args] if node["time"] else args)
        except Exception:
            return {"note": "error"}
        variant = ", ".join(map(str, args))
        if isinstance(value, pd.DataFrame):
            return {"note": f"table {value.shape[0]} × {value.shape[1]}"}
        if isinstance(value, (pd.Series, np.ndarray, list, tuple)):
            if node["kind"] == "cell" and isinstance(value, np.ndarray) and value.ndim == 1:
                if len(value) >= self.length(node["space"], point) and t < len(value):
                    return {"value": to_json(value[t]), "variant": variant}
            return {"note": f"{type(value).__name__} ({len(value)})"}
        return {"value": to_json(value), "variant": variant}

    def frame(self, node_id, point):
        """The whole of a table-like value as a DataFrame, or ``None``."""
        columns = self.columns_for(node_id)
        if self.nodes[node_id]["time"] or not columns:
            return None
        try:
            value = self.evaluate(node_id, point, columns[0][1])
        except Exception:
            return None
        if isinstance(value, pd.Series):
            # A series named after the model point (its record) gets a plain heading
            plain = value.name is None or value.name == point
            value = value.to_frame("value" if plain else value.name)
        elif isinstance(value, (np.ndarray, list, tuple)):
            array = np.asarray(value)
            value = pd.DataFrame(array if array.ndim <= 2 else array.reshape(len(array), -1))
        if not isinstance(value, pd.DataFrame):
            return None
        return value.rename(columns=str)  # never changes the model's own table

    def tables(self, node_ids, point):
        """Split the single values of ``node_ids`` into time series and constants.

        Table-like values are left out: see ``frame`` for those.
        """
        series, constants = [], []
        time_nodes = [i for i in node_ids if self.nodes[i]["time"]]
        length = max(
            (self.length(self.nodes[i]["space"], point) for i in node_ids), default=0
        )

        for node_id in node_ids:
            node = self.nodes[node_id]
            for label, args in self.columns_for(node_id):
                if node["time"]:
                    values, error = self.series(node_id, point, args, length)
                    series.append({"id": node_id, "label": label,
                                   "values": values, "error": error})
                    continue
                try:
                    value = self.evaluate(node_id, point, args)
                except Exception as exc:
                    constants.append({"id": node_id, "label": label, "error": _message(exc)})
                    continue
                # A formula returning one array entry per time step is a time series
                if (node["kind"] == "cell" and isinstance(value, np.ndarray)
                        and value.ndim == 1 and len(value) == length and length > 1):
                    series.append({"id": node_id, "label": label,
                                   "values": [to_json(v) for v in value], "error": None})
                elif not isinstance(value, (pd.DataFrame, pd.Series, np.ndarray, list, tuple)):
                    constants.append({"id": node_id, "label": label, "value": to_json(value)})

        return {
            "length": length if (time_nodes or series) else 0,
            "series": series,
            "constants": constants,
        }


def _message(exc):
    text = str(exc).strip().splitlines()
    return f"{type(exc).__name__}: {text[0][:200] if text else ''}"
