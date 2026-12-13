# Synthetic and demonstration data

Files in this folder are **synthetic**. They exist to exercise schemas, the interface and tests. They are never observed Indian data and must not be cited as results.

| File | What it is | Where it appears |
|---|---|---|
| `powertrain_e2w_synthetic.json` | Representative e-2W electric powertrain (motor, controller, charger, DC-DC converter) with placeholder masses and factors. Every exchange has `data_status: SYNTHETIC` and cites `SRC-HV-SYNTHETIC`. | Seeded study `ST-PT-SYNTHETIC`. Demonstrates the powertrain functional unit, the separate per-kg figure, and the block on battery-pack versus powertrain comparison. |

How synthetic data is labelled:

- the study is flagged `synthetic: true` and its title starts with "SYNTHETIC";
- the workbench shows a synthetic notice on every result view and marks bars with the cross-hatched rani-pink texture (code SYN);
- the validation check `SYNTHETIC` reports the synthetic share of the result;
- every export sets `synthetic: true` and labels the records.

The import template (`data/schemas/inventory_import_template.csv`) also carries one synthetic example row (`IMP01`) marked for deletion before real use.

Source record: `SRC-HV-SYNTHETIC` in `data/reference/sources.json`.
