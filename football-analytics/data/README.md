# data/ (git-ignored)

Created by `footlab build` and `footlab metrica`:

```
raw/statsbomb/      mirrors github.com/statsbomb/open-data/data (events, lineups, three-sixty, matches)
raw/metrica/        Metrica sample games
processed/          tidy Parquet tables per competition: events, minutes, lineups, frames_360, matches
models/             trained artefacts written by scripts/showcase.py (xG model, xT grid)
warehouse.duckdb    DuckDB views over processed/ (query with `footlab sql`)
```

Set `FOOTLAB_DATA=/some/path` to keep the data elsewhere.
