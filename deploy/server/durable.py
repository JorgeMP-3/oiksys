"""Commit installation files and directory entries before publishing a change."""
import os
import subprocess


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
