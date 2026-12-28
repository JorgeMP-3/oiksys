"""Commit installation files and directory entries before publishing a change."""
import os
from pathlib import Path
import subprocess
import tempfile


def flush_directory(path):
    directory = os.open(path, os.O_DIRECTORY)
    try:
        os.fsync(directory)
    finally:
        os.close(directory)


def flush_filesystem(path):
    # Linux syncfs covers nested copies, renames and startup writes. Do not
    # traverse a running application's writable directory as the host's root.
    subprocess.run(["sync", "-f", path], check=True)


def store(path, content, private=False, user=1000):
    """Replace a file whole. A private one can only be read by the user of the container that needs it."""
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
        stream.write(content)
        os.fchmod(stream.fileno(), 0o400 if private else 0o644)
        if private:
            os.fchown(stream.fileno(), user, user)
        stream.flush()
        os.fsync(stream.fileno())
    Path(stream.name).replace(path)
