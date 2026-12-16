"""Load the RAMA desktop app (Python) as a module, so its calculation code can be called directly.

The desktop app is the reference the web engine must match. Pass the path to the .py file in the
RAMA_PY environment variable, e.g.
  RAMA_PY="E:/Senses Akustik/RAMA_v1_33 (1)/RAMA_v1_33 (1)/RAMA_v1_33/RAMA_v1.34_dummy_login.py"
"""
import importlib.util
import os
import sys


def load_rama():
    path = os.environ.get("RAMA_PY")
    if not path or not os.path.exists(path):
        sys.exit("Set RAMA_PY to the path of the RAMA desktop app's .py file.")
    spec = importlib.util.spec_from_file_location("rama_desktop", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module
