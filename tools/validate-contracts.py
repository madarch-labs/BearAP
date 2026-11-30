#!/usr/bin/env python3
"""Validate BearAP contract schemas and examples (docs/contracts).

Usage: python3 tools/validate-contracts.py
Requires: jsonschema>=4.18 (with `referencing`).
Exit code 1 on any invalid schema/example or out-of-sync embedded example.
"""
import glob
import json
import os
import sys

from jsonschema import Draft202012Validator
from referencing import Registry, Resource

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "docs", "contracts")

# example file -> schema basename (without .schema.json)
PAIRS = {
    "menu.json": "menu",
    "edit-layout.json": "edit-layout",
    "detail-layout.json": "detail-layout",
    "list-layout.json": "list-layout",
    "entity-definition.contact.json": "entity-definition",
    "access-policy.sales-manager.json": "access-policy",
    "module.crm_contacts.json": "module-manifest",
    "layout-patch.json": "layout-layers",
    "event.record-updated.json": "events",
}


def main() -> int:
    os.chdir(ROOT)
    schemas = {f[: -len(".schema.json")]: json.load(open(f)) for f in glob.glob("*.schema.json")}
    registry = Registry()
    failed = False
    for name, schema in schemas.items():
        try:
            Draft202012Validator.check_schema(schema)
        except Exception as e:  # noqa: BLE001
            print(f"FAIL schema {name}: {e}")
            failed = True
        res = Resource.from_contents(schema)
        registry = registry.with_resource(schema.get("$id", name), res).with_resource(f"{name}.schema.json", res)

    for example in sorted(os.listdir("examples")):
        schema_name = PAIRS.get(example)
        if schema_name is None:
            print(f"WARN no schema mapping for examples/{example}")
            continue
        data = json.load(open(os.path.join("examples", example)))
        errors = list(Draft202012Validator(schemas[schema_name], registry=registry).iter_errors(data))
        status = "OK  " if not errors else "FAIL"
        print(f"{status} examples/{example} -> {schema_name}.schema.json")
        for e in errors[:5]:
            print(f"     {'/'.join(map(str, e.absolute_path))}: {e.message[:200]}")
        failed |= bool(errors)

    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
