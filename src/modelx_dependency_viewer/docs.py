"""Turn the docstrings of a model (reStructuredText, as Sphinx reads it) into HTML.

docutils does the formatting. The few Sphinx features that model docstrings use
(``:func:`` and similar cross-references, ``.. seealso::``) are added here.
"""

import html
import re
import threading

from docutils import nodes, utils
from docutils.core import publish_parts
from docutils.parsers.rst import Directive, directives, roles

LINK = "#modelx-dependency-viewer:"  # a cross-reference to the node whose id follows

_ROLES = ("func", "attr", "obj", "mod", "class", "meth", "data")
_TITLED = re.compile(r"^(.*?)\s*<([^<>]+)>$", re.DOTALL)  # "title <target>"
_lock = threading.Lock()  # docutils keeps its roles and directives globally


def _find(target, space, graph):
    """Node id that ``target``, written in ``space``, refers to, or ``None``."""
    target = target.lstrip("~.").split("(")[0].strip()
    for node_id in (f"{space}.{target}", target):
        if node_id in graph:
            return node_id
    # A name in another space, with or without the path leading to it
    tail = ".".join(target.split(".")[-2:])
    found = [i for i in graph if i == tail or i.endswith("." + tail)]
    return found[0] if len(found) == 1 else None


def _cross_reference(role, rawtext, text, lineno, inliner, options=None, content=None):
    text = utils.unescape(text)
    titled = _TITLED.match(text)
    if titled:
        title, target = titled.groups()
    else:
        target = text
        title = text.lstrip(".")
        if title.startswith("~"):  # show only the last part
            title = title.split(".")[-1]
        if role in ("func", "meth") and "(" not in title:
            title += "()"
    resolve = getattr(inliner.document.settings, "modelx_dependency_viewer_resolve", None)
    node_id = resolve(target) if resolve else None
    literal = nodes.literal(rawtext, title)
    if not node_id:
        return [literal], []
    return [nodes.reference(rawtext, "", literal, refuri=LINK + node_id)], []


class _SeeAlso(Directive):
    has_content = True

    def run(self):
        box = nodes.admonition(classes=["seealso"])
        box += nodes.title("", "See also")
        self.state.nested_parse(self.content, self.content_offset, box)
        return [box]


def _register():
    for name in _ROLES:
        roles.register_local_role(name, _cross_reference)
    directives.register_directive("seealso", _SeeAlso)


def _without_title(doc):
    """The docstring without a one-line title, which the viewer shows already."""
    first, _, rest = doc.partition("\n")
    second = rest.partition("\n")[0]
    return rest.strip("\n") if not second.strip() else doc


def summary(doc):
    """The first line of a docstring as plain text."""
    line = doc.strip().partition("\n")[0]
    line = re.sub(r":\w+:`~?([^`<]+?)(?:\s*<[^`]*>)?`", r"\1", line)
    return re.sub(r"``|`|\*\*", "", line)


def to_html(doc, space, graph):
    """HTML for the part of ``doc`` that follows its title ("" if there is none)."""
    body = _without_title(doc.strip())
    if not body:
        return ""
    settings = {
        "modelx_dependency_viewer_resolve": lambda target: _find(target, space, graph),
        "math_output": "MathML",  # drawn by the browser itself
        "initial_header_level": 5,
        "doctitle_xform": False,
        "raw_enabled": False,
        "file_insertion_enabled": False,
        "report_level": 5,  # imperfect markup is shown as written, without messages
        "halt_level": 5,
    }
    try:
        with _lock:
            _register()
            return publish_parts(body, writer="html5", settings_overrides=settings)["body"]
    except Exception:  # never lose the documentation over its formatting
        return f"<pre>{html.escape(body)}</pre>"
