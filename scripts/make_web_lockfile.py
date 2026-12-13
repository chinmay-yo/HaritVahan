"""Derive apps/web/package-lock.json from a known-good npm lockfile (offline build environments).

The web app pins exact versions in package.json. This script copies the matching lock entries (version + integrity hash) from a
reference lockfile and rewrites `resolved` to the public npm registry, so `npm ci` installs byte-identical tarballs anywhere.
Usage: python3 scripts/make_web_lockfile.py /opt/npm-tools/package-lock.json
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "apps" / "web"


def registry_url(name: str, version: str) -> str:
    base = name.split("/")[-1]
    return f"https://registry.npmjs.org/{name}/-/{base}-{version}.tgz"


def main(ref_path: str) -> None:
    ref = json.loads(Path(ref_path).read_text())["packages"]
    pkg = json.loads((WEB / "package.json").read_text())
    wanted = {**pkg.get("dependencies", {}), **pkg.get("devDependencies", {})}
    dev_names = set(pkg.get("devDependencies", {}))
    out: dict[str, dict] = {"": {"name": pkg["name"], "version": pkg["version"], "dependencies": pkg.get("dependencies", {}),
                                 "devDependencies": pkg.get("devDependencies", {})}}
    queue = [(n, n in dev_names) for n in wanted]
    seen: set[str] = set()
    while queue:
        name, dev = queue.pop()
        key = f"node_modules/{name}"
        if key in seen:
            continue
        entry = ref.get(key)
        if entry is None:
            raise SystemExit(f"{name} is missing from the reference lockfile")
        if name in wanted and entry["version"] != wanted[name]:
            raise SystemExit(f"{name}: reference has {entry['version']}, package.json pins {wanted[name]}")
        seen.add(key)
        e = {k: v for k, v in entry.items() if k in ("version", "integrity", "dependencies", "optionalDependencies", "peerDependencies",
                                                    "bin", "engines", "os", "cpu", "license", "hasInstallScript", "optional")}
        e["resolved"] = registry_url(name, entry["version"])
        if dev:
            e["dev"] = True
        out[key] = dict(sorted(e.items()))
        for dep in entry.get("dependencies", {}):
            queue.append((dep, dev))
        for dep in entry.get("optionalDependencies", {}):
            nested = f"{key}/node_modules/{dep}"
            if nested in ref:  # a nested copy satisfies the range better than the hoisted one
                ne = {k: v for k, v in ref[nested].items() if k in ("version", "integrity", "os", "cpu", "license", "engines", "optional")}
                ne["resolved"] = registry_url(dep, ref[nested]["version"])
                ne["optional"] = True
                if dev:
                    ne["dev"] = True
                out[nested] = dict(sorted(ne.items()))
            elif f"node_modules/{dep}" in ref:
                oe = {k: v for k, v in ref[f"node_modules/{dep}"].items() if k in ("version", "integrity", "os", "cpu", "license", "engines")}
                oe["resolved"] = registry_url(dep, oe["version"])
                oe["optional"] = True
                if dev:
                    oe["dev"] = True
                out.setdefault(f"node_modules/{dep}", dict(sorted(oe.items())))
    lock = {"name": pkg["name"], "version": pkg["version"], "lockfileVersion": 3, "requires": True,
            "packages": dict(sorted(out.items(), key=lambda kv: (kv[0] != "", kv[0])))}
    (WEB / "package-lock.json").write_text(json.dumps(lock, indent=2) + "\n")
    print(f"wrote {len(lock['packages']) - 1} package entries to apps/web/package-lock.json")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "/opt/npm-tools/package-lock.json")
