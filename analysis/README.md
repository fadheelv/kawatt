# Analysis

Download `Appliances.zip` (521 MB, free IEEE account) from
https://ieee-dataport.org/open-access/industrial-machines-dataset-electrical-load-disaggregation
and extract it into `analysis/raw/`. Then run, from this folder:

```bash
uv run python rebuild.py --raw raw
```

This one command writes the small data files used by `backend/` and `replayer/`, measures the alert rule and the forecast, and updates `reports/`. The web app shows its own copy of the reports, which is updated too. All results in the main README come from these files:

| Script | Report |
|---|---|
| `prepare.py` | `data_quality.json` |
| `evaluate_alerts.py` | `alerts.json` |
| `evaluate_forecast.py` | `forecast.json` |
