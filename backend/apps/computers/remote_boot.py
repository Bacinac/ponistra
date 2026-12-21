#!/usr/bin/env -S python3 -I
"""Prepare an authenticated one-shot RAM boot on a Linux server with UEFI."""

import argparse
import base64
import hashlib
import http.client
import ipaddress
import json
import os
import secrets
import shutil
import subprocess
import tempfile
import urllib.request
from pathlib import Path
from urllib.parse import urlsplit


def network(line):
    fields = line.split()
    address = ipaddress.IPv4Interface(fields[0])
    gateway = ipaddress.IPv4Address(fields[2])
    dns = "".join(f"DNS={ipaddress.ip_address(ip)}\n" for ip in fields[4:-2])
    return (
        f"[Match]\nMACAddress={fields[-1]}\n[Network]\nAddress={address}\nGateway={gateway}\n{dns}"
    )


def download(stick, target):
    checksum = hashlib.sha256()
    with urllib.request.urlopen(stick["url"], timeout=60) as response, target.open("xb") as out:
        while chunk := response.read(1024 * 1024):
            out.write(chunk)
            if out.tell() > stick["size"]:
                raise SystemExit("Oversized installer")
            checksum.update(chunk)
        if out.tell() != stick["size"] or checksum.hexdigest() != stick["sha256"]:
            raise SystemExit("Installer verification failed")


def prepare(work, bundle, step):
    def run(*args, **kwargs):
        subprocess.run(args, check=True, cwd=work, **kwargs)

    download(bundle["stick"], work / "boot.zst")
    run("zstd", "-dq", "boot.zst", "-o", "boot.img")
    (work / "boot.zst").unlink()
    table = json.loads(subprocess.check_output(["sfdisk", "-J", work / "boot.img"]))
    gpt = table["partitiontable"]
    offset = gpt["partitions"][0]["start"] * gpt["sectorsize"]
    for name in ("remote-v1", "vmlinuz", "initrd.img", "EFI/BOOT/grub.cfg", "LiveOS/squashfs.img"):
        run("mcopy", "-i", f"boot.img@@{offset}", f"::/{name}", Path(name).name)
    if (work / "remote-v1").read_text().strip() != "1":
        raise SystemExit("This installer cannot boot remotely")
    (work / "boot.img").unlink()
    (work / "squashfs.img").rename(work / "ponistra.squashfs")
    conf = bundle["conf"]
    line = next(line for line in conf.splitlines() if line.startswith("network = "))
    (work / "remote.network").write_text(network(line.split(" = ", 1)[1]))
    (work / "remote.json").write_text(json.dumps({"conf": conf, "grant": bundle["grant"]}))
    with (work / "initrd.img").open("ab") as out:
        out.write(bytes(-out.tell() % 4))
        run(
            "cpio",
            "--quiet",
            "-o",
            "-H",
            "newc",
            input=b"ponistra.squashfs\nremote.json\nremote.network\n",
            stdout=out,
        )
    lines = (work / "grub.cfg").read_text().splitlines()
    args = next(line for line in lines if line.startswith("linux /vmlinuz ")).split()[2:]
    if "root=live:LABEL=PONISTRA-OS" not in args or not any(
        a.startswith("ponistra.image=") for a in args
    ):
        raise SystemExit("Unexpected installer command line")
    args[args.index("root=live:LABEL=PONISTRA-OS")] = "root=live:/dev/loop7"
    args.extend(["rd.shell=0", "rd.emergency=reboot", "panic=15", f"ponistra.remote={step}"])
    return args


def preflight(bundle, step, serial):
    conf = bundle["conf"]
    values = dict(line.split(" = ", 1) for line in conf.splitlines() if " = " in line)
    disks = json.loads(
        subprocess.check_output(["lsblk", "-Jbd", "-o", "TYPE,SERIAL,SIZE,RM,TRAN"])
    )["blockdevices"]
    targets = [
        d
        for d in disks
        if d["type"] == "disk"
        and not d["rm"]
        and d["tran"] != "usb"
        and (d["serial"] or "").strip() == serial
        and d["size"] >= 64_000_000_000
    ]
    if len(targets) != 1:
        raise SystemExit("Expected one matching internal disk")
    mac = values["network"].split()[-1]
    if not any(
        path.read_text().strip() == mac for path in Path("/sys/class/net").glob("*/address")
    ):
        raise SystemExit("Management port not found")
    url = urlsplit(values["ponistra_url"])
    nonce = secrets.token_hex(32)
    payload = json.dumps(
        {
            "step": "check-" + step,
            "grant": bundle["grant"],
            "nonce": nonce,
            "checksum": hashlib.sha256(conf.encode()).hexdigest(),
        }
    )
    conn = http.client.HTTPSConnection(url.hostname, url.port, timeout=20)
    try:
        conn.request(
            "POST",
            url.path + "api/computers/install/ready",
            payload,
            {"Content-Type": "application/json"},
        )
        response = conn.getresponse()
        if response.status != 200 or json.loads(response.read(4096)).get("nonce") != nonce:
            raise SystemExit("Ponistra refused this boot. Check the trial and grant expiry.")
    finally:
        conn.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("step", choices=("check", "trial", "install"), default="check", nargs="?")
    parser.add_argument(
        "--independent-access",
        action="store_true",
        help="A separate management path has been tested and will stay up",
    )
    parser.add_argument(
        "--erase", metavar="SERIAL", help="Erase this disk after a successful trial"
    )
    args = parser.parse_args()
    bundle = json.loads(base64.b64decode("__BUNDLE__"))
    serial = next(
        line.removeprefix("disk = serial:")
        for line in bundle["conf"].splitlines()
        if line.startswith("disk = serial:")
    )
    if args.step != "check" and not args.independent_access:
        parser.error("Verify independent access before rebooting")
    if args.step == "install" and args.erase != serial:
        parser.error("Explicitly confirm the target disk serial number")
    if not Path("/sys/firmware/efi").exists() or not Path("/dev/tpmrm0").exists():
        parser.error("UEFI and TPM 2.0 required")
    for tool in ("sfdisk", "lsblk", "zstd", "mcopy", "cpio", "kexec", "systemctl"):
        if not shutil.which(tool):
            parser.error(f"Missing tool: {tool}")
    if os.geteuid() or Path("/sys/kernel/kexec_loaded").read_text().strip() != "0":
        parser.error("Run as root with no kernel staged")
    os.umask(0o077)
    with tempfile.TemporaryDirectory(dir="/dev/shm") as folder:
        cmdline = prepare(Path(folder), bundle, args.step)
        if args.step == "check":
            print("Installer verified. No reboot requested.")
            return
        preflight(bundle, args.step, serial)
        subprocess.run(
            [
                "kexec",
                "-s",
                "-l",
                "vmlinuz",
                "--initrd=initrd.img",
                "--append=" + " ".join(cmdline),
            ],
            cwd=folder,
            check=True,
        )
        try:
            subprocess.run(["systemctl", "kexec"], check=True)
        except subprocess.CalledProcessError:
            subprocess.run(["kexec", "-s", "-u"], check=True)
            raise


if __name__ == "__main__":
    main()
