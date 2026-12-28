"""The private disk of each application: a file of a fixed size with a file system of its own.

What an application writes stays inside, so filling it leaves the portal, its database and the other applications as they
were. The system mounts it, before Docker when the server starts. If it cannot, the application finds in its place a
folder it may not write in."""
import os
from pathlib import Path
import re
import shutil
import subprocess

IMAGE = "data.img"
MOUNTS = Path("/run/oiksys/data")
UNITS = Path("/etc/systemd/system")
DEFAULT = "1G"
SMALLEST = 64 * 1024 ** 2


def size(text):
    """Bytes in a size as 512M or 2G."""
    found = re.fullmatch(r"([1-9][0-9]{0,4})([MG])", text)
    amount = found and int(found[1]) * 1024 ** {"M": 2, "G": 3}[found[2]]
    if not amount or amount < SMALLEST:
        raise ValueError("Give the size of the data as 512M or 2G, from 64M.")
    return amount


def kind():
    """How this server mounts a file. A server has loop devices. A container to rehearse in may only have FUSE."""
    if Path("/dev/loop-control").exists():
        return "ext4", "loop"
    if Path("/dev/fuse").exists() and shutil.which("fuse2fs"):
        return "fuse.fuse2fs", "allow_other,default_permissions"
    raise ValueError("This server cannot give an application a disk of its own: it has no loop devices. "
                     "In a container to rehearse in, install fuse2fs.")


def require():
    for program in ("mkfs.ext4", "e2fsck", "resize2fs", "systemctl", "systemd-escape"):
        if not shutil.which(program):
            raise ValueError("Required program missing: " + program)
    kind()


def quiet(*args, **kwargs):
    return subprocess.run(args, check=True, stdout=subprocess.DEVNULL, **kwargs)


def create(path, amount, uid):
    """All of it is taken now, so that the server cannot run out later under an application that believes it has room."""
    free = shutil.disk_usage(path.parent).free
    if free < amount * 2:
        raise ValueError(f"The data of the application takes {amount // 1024 ** 2} MiB and as much again while it is "
                         f"updated. This server has {free // 1024 ** 2} MiB free.")
    quiet("fallocate", "-l", str(amount), path)
    path.chmod(0o600)
    quiet("mkfs.ext4", "-q", "-m", "0", "-E", f"root_owner={uid}:{uid}", path)
    # What it has left empty is taken again.
    quiet("fallocate", "-l", str(amount), path)


def unit(name):
    return subprocess.check_output(["systemd-escape", "--path", "--suffix=mount", str(MOUNTS / name)], text=True).strip()


def mounted(name):
    return os.path.ismount(MOUNTS / name)


def attach(name, image):
    filesystem, options = kind()
    file = unit(name)
    text = ("[Unit]\n"
            f"Description=Data of the OikSys application {name}\n"
            "Before=docker.service\n\n"
            "[Mount]\n"
            f"What={image}\nWhere={MOUNTS / name}\nType={filesystem}\n"
            f"Options={options},rw,nodev,nosuid,noexec\nDirectoryMode=0755\n\n"
            "[Install]\nWantedBy=multi-user.target docker.service\n")
    if not (UNITS / file).exists() or (UNITS / file).read_text() != text:
        (UNITS / file).write_text(text)
        quiet("systemctl", "daemon-reload")
        quiet("systemctl", "enable", "--quiet", file, stderr=subprocess.DEVNULL)
    quiet("systemctl", "start", file)


def detach(name, forget=False):
    file = unit(name)
    if mounted(name):
        quiet("systemctl", "stop", file)
        if mounted(name):
            raise ValueError(f"The data of {name} is still in use.")
    if forget and (UNITS / file).exists():
        quiet("systemctl", "disable", "--quiet", file, stderr=subprocess.DEVNULL)
        (UNITS / file).unlink()
        quiet("systemctl", "daemon-reload")


def usage(name):
    """What is used and what there is, in MiB, or nothing when it is not mounted. It does not walk through its files."""
    if not mounted(name):
        return None
    disk = os.statvfs(MOUNTS / name)
    return (disk.f_blocks - disk.f_bfree) * disk.f_frsize // 1024 ** 2, disk.f_blocks * disk.f_frsize // 1024 ** 2


def grow(image, amount):
    """Only bigger, and with nobody using it."""
    before = image.stat().st_size
    if amount <= before:
        raise ValueError(f"It already has {before // 1024 ** 2} MiB. Its data can only be given more.")
    if shutil.disk_usage(image.parent).free < amount - before:
        raise ValueError("Not enough free space on the server.")
    quiet("fallocate", "-l", str(amount), image)
    # 1: it had something to put right and it was put right.
    if subprocess.run(["e2fsck", "-fp", image], stdout=subprocess.DEVNULL).returncode > 1:
        raise ValueError("The data of the application needs a repair by hand: e2fsck.")
    quiet("resize2fs", image, stderr=subprocess.DEVNULL)
    quiet("fallocate", "-l", str(amount), image)
