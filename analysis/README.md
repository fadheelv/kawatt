# Analysis

Download `Appliances.zip` (521 MB, free IEEE account) from
https://ieee-dataport.org/open-access/industrial-machines-dataset-electrical-load-disaggregation
and extract it into `analysis/raw/`. Then run, from this folder:

```bash
uv run python prepare.py --raw raw
```

This writes the small data files used by `backend/` and `replayer/`, and `reports/data_quality.json`.
