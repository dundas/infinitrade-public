# Research

The data behind Infinitrade's published research, one folder per study. Each folder has the CSV files, a README that defines every column, says how the data was made and what it can't tell you, and a `datapackage.json` describing the files.

## Datasets

| Folder | Study | Published |
|---|---|---|
| [selling-puts-vs-buying-2026-12](selling-puts-vs-buying-2026-12/) | Selling puts vs buying the stock every month: SPY and ten large US stocks, March 2022 to December 2026 | December 2026 |
| [iron-condor-real-stop-fills-2026-12](iron-condor-real-stop-fills-2026-12/) | Iron condor stops: an SPX iron condor backtest against the same trades on real option quotes, March 2022 to December 2026 (method, code and results) | December 2026 |

## What is and isn't here

- **Derived results only.** Option quotes and share prices come from data vendors and are not redistributed. Each README names the sources.
- **Most research code is not public yet.** Each README gives the code version used, so results can be traced when it is. Where a folder includes code, its README says what was left out.
- **Limits come first.** Each README lists what its data can't support. Read it before you use the numbers.
- Nothing here is a forecast, a recommendation or personal financial advice.

## Licence

Everything in this folder is licensed under [Creative Commons Attribution 4.0](LICENSE) (CC BY 4.0). You can share and adapt it, including commercially, if you credit Infinitrade and link to this repository.

## Citing

See [CITATION.cff](../CITATION.cff), or: Infinitrade (2026). *Selling puts vs buying the stock every month* [data set]. https://github.com/dundas/infinitrade-public

## Corrections

If you find an error, open an issue. Corrections are made in a new commit, and the README of the affected dataset says what changed.
