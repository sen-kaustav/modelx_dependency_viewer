"""Load a modelx model and read its formulas into a dependency graph.

The graph is *static*: it is built from the formula text, so it shows every
dependency a formula can have, across all of its ``if`` branches.
"""

import ast
import re
import textwrap
import threading
import types
from pathlib import Path

import modelx as mx

from . import docs


_loaded = {}  # path -> (time the files last changed, model)
_lock = threading.Lock()


def load_model(path):
    """Read the model saved at ``path`` under a name reserved for the viewer.

    A model is read once and then shared (several browser sessions can use one
    Python process). It is read again only if its files have changed.
    Reading a model runs the Python code it contains, so only load trusted models.
    """
    path = Path(path).expanduser().resolve()
    if not (path / "_system.json").exists() and path.suffix != ".zip":
        raise ValueError(f"{path} does not look like a saved modelx model folder")
    files = [path, *path.rglob("*")]
    changed = max(f.stat().st_mtime for f in files if "__pycache__" not in f.parts)

    with _lock:
        stamp, model = _loaded.get(path, (None, None))
        if model is not None and mx.get_models().get(model.name) is model:
            if stamp == changed:
                return model
            model.close()
        base = name = "viewer_" + re.sub(r"\W", "_", path.stem)
        number = 1
        while name in mx.get_models():  # same folder name in another location
            number += 1
            name = f"{base}_{number}"
        model = mx.read_model(path, name=name)
        _loaded[path] = (changed, model)
        return model


def walk_spaces(model):
    """All user spaces of the model, keyed by dotted path."""
    found = {}

    def visit(space, prefix):
        key = prefix + space.name
        found[key] = space
        for child in space.spaces.values():
            visit(child, key + ".")

    for space in model.spaces.values():
        visit(space, "")
    return found


def _function_node(source):
    tree = ast.parse(source)
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.Lambda)):
            return node
    return None


def _clean_source(source):
    """The formula without its docstring (comments in the body are kept)."""
    source = textwrap.dedent(source).rstrip()
    lines = source.splitlines()
    func = _function_node(source)
    if isinstance(func, ast.FunctionDef) and ast.get_docstring(func) is not None:
        doc = func.body[0]
        del lines[doc.lineno - 1 : doc.end_lineno]
        while len(lines) > doc.lineno - 1 and not lines[doc.lineno - 1].strip():
            del lines[doc.lineno - 1]
    return "\n".join(lines)


def _parameters(func):
    """``(name, has_default, default)`` for each parameter of a formula."""
    args = func.args.args
    defaults = [None] * (len(args) - len(func.args.defaults)) + list(func.args.defaults)
    return [
        (a.arg, d is not None, d.value if isinstance(d, ast.Constant) else None)
        for a, d in zip(args, defaults)
    ]


def _string_options(func, param):
    """Strings that the formula compares ``param`` with, e.g. ``kind == "DEATH"``."""
    options = []
    for node in ast.walk(func):
        if not isinstance(node, ast.Compare):
            continue
        parts = [node.left, *node.comparators]
        if not any(isinstance(p, ast.Name) and p.id == param for p in parts):
            continue
        for part in parts:
            items = part.elts if isinstance(part, (ast.Tuple, ast.List)) else [part]
            for item in items:
                if isinstance(item, ast.Constant) and isinstance(item.value, str):
                    if item.value not in options:
                        options.append(item.value)
    return options


def _call_variants(params):
    """Argument lists (excluding ``t``) with which a formula can be shown.

    Returns ``None`` when the viewer cannot tell which arguments to pass.
    """
    if not params:
        return [[]]
    if len(params) == 1:
        name, has_default, default, options = params[0]
        if options:
            variants = [[o] for o in options]
            return [[]] + variants if has_default and default is None else variants
    if all(p[1] for p in params):
        return [[]]
    return None


def _referenced_names(func):
    """Names and ``base.attr`` pairs that a formula reads from its namespace."""
    local = set()
    for node in ast.walk(func):
        if isinstance(node, ast.arg):
            local.add(node.arg)
        elif isinstance(node, ast.Name) and isinstance(node.ctx, ast.Store):
            local.add(node.id)
        elif isinstance(node, ast.alias):
            local.add((node.asname or node.name).split(".")[0])

    names, attributes = [], []
    for node in ast.walk(func):
        if isinstance(node, ast.Name) and node.id not in local:
            names.append((node.lineno, node.col_offset, node.id))
        elif isinstance(node, ast.Attribute):
            base = node.value
            if isinstance(base, ast.Subscript):
                base = base.value
            if isinstance(base, ast.Name) and base.id not in local:
                attributes.append((base.id, node.attr))
    # Order of appearance reads more naturally than the order of ast.walk
    return list(dict.fromkeys(n for *_, n in sorted(names))), attributes


def build_graph(model):
    """Return ``{node_id: node_info}`` for the formulas and data of a model."""
    spaces = walk_spaces(model)
    by_fullname = {s.fullname: key for key, s in spaces.items()}
    nodes, pending, docstrings = {}, [], {}

    for key, space in spaces.items():
        for name, cells in space.cells.items():
            source = textwrap.dedent(cells.formula.source)
            try:
                func = _function_node(source)
                code = _clean_source(source)
            except SyntaxError:
                func, code = None, source
            params = _parameters(func) if func else []
            time_based = bool(params) and params[0][0] == "t"
            extra = [
                (n, has, default, _string_options(func, n))
                for n, has, default in params[1 if time_based else 0 :]
            ]
            doc = (cells.doc or "").strip()
            node_id = f"{key}.{name}"
            nodes[node_id] = {
                "id": node_id,
                "name": name,
                "space": key,
                "kind": "cell",
                "time": time_based,
                "params": [p[0] for p in params],
                "variants": _call_variants(extra),
                "summary": docs.summary(doc),
                "doc": "",
                "source": code,
                "deps": [],
                "users": [],
                "recursive": False,
            }
            docstrings[node_id] = doc
            if func:
                pending.append((node_id, key, func))

    def resolve(key, name):
        """Node id for ``name`` as seen from space ``key``, adding data nodes."""
        space = spaces[key]
        node_id = f"{key}.{name}"
        if node_id in nodes:
            return node_id
        if name.startswith("_") or name not in space.refs:
            return None
        value = space.refs[name]
        if isinstance(value, types.ModuleType) or hasattr(value, "fullname"):
            return None
        nodes[node_id] = {
            "id": node_id,
            "name": name,
            "space": key,
            "kind": "data",
            "time": False,
            "params": [],
            "variants": [[]],
            "summary": f"Data reference ({type(value).__name__})",
            "source": "",
            "doc": "",
            "deps": [],
            "users": [],
            "recursive": False,
        }
        return node_id

    for node_id, key, func in pending:
        names, attributes = _referenced_names(func)
        targets = [resolve(key, n) for n in names]
        for base, attr in attributes:
            other = spaces[key].refs.get(base) if base in spaces[key].refs else None
            if other is None:
                other = spaces[key].spaces.get(base)
            other_key = by_fullname.get(getattr(other, "fullname", None))
            if other_key:
                targets.append(resolve(other_key, attr))
        for target in dict.fromkeys(t for t in targets if t):
            if target == node_id:
                nodes[node_id]["recursive"] = True
                continue
            nodes[node_id]["deps"].append(target)
            nodes[target]["users"].append(node_id)

    # Last, so that cross-references can point at any node
    for node_id, doc in docstrings.items():
        nodes[node_id]["doc"] = docs.to_html(doc, nodes[node_id]["space"], nodes)

    return nodes
