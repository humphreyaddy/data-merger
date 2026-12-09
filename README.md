# Data Merger

A small, browser-based tool for combining two or more spreadsheets that share a common
identifier column — **right in your browser, with no upload to any server.**

**Live app:** https://humphreyaddy.github.io/data-merger/

## The problem it solves

You often have several spreadsheets describing the same items — for example, a metadata sheet,
an analysis-results sheet, and a typing sheet — all keyed by a `sample_id` (or accession, or
record number). The catch: the rows are frequently in **different orders** across the files.

If you line the files up side by side (copy-paste columns, or `paste`/`cut` on the command line),
the data **silently misaligns** because that approach assumes every file is sorted identically.

The correct approach is a **key-based join**: match each row by the *value* in its ID column, not
by its position. That is exactly what `pandas.merge(on=...)`, R's `merge(by=...)`, and SQL joins
do. This tool gives you that, with a point-and-click interface — no code required.

## Features

- Merge **many files at once** on a shared key column.
- Supported formats: **CSV, TSV, TXT, XLSX, XLS, ODS**.
- **Multi-sheet workbooks:** when a workbook has data on several sheets, choose which sheets to
  merge from a tick list. Each ticked sheet is treated like its own file.
- Automatic key-column detection (e.g. `sample_id`, `Genome ID`), overridable per file.
- Three join modes:
  - Keep all rows from the first (base) file *(left join)*
  - Keep only rows present in every file *(inner join)*
  - Keep all rows from all files *(full outer join)*
- **Match check:** before you merge, see how many rows of each file line up with the first file.
  For IDs that found no partner, the app says why (upper or lower case, lost leading zeros, a
  dash or a space, a letter before or after the number) and offers a one-click fix for each
  cause. A repeated ID or a missing ID is reported, never paired by guessing. Nothing in your
  files is changed.
- Tolerant matching, each one a tick box: ignore surrounding spaces, upper or lower case, leading
  zeros (007 matches 7), dashes, dots and spaces inside IDs, where the letter sits (1A matches
  A1), or compare the numbers only (A1 matches 1).
- Clear reporting: how many rows matched, plus warnings for unmatched keys, duplicate keys, and
  blank keys.
- Search the merged table, or show only the rows that still have gaps.
- Download the result as **CSV, TSV, or Excel**.
- Light and dark theme. The app remembers your choice and stores nothing else.
- **100% client-side** — your data never leaves your machine. The libraries are bundled locally,
  so the page makes no external network requests.

## How to use

1. Open the [live app](https://humphreyaddy.github.io/data-merger/).
2. Drop in two or more spreadsheets, or one Excel workbook with several sheets. To try it
   instantly, click one of the four examples under the drop zone.
   If an Excel workbook has several sheets, tick the ones you want in the list that appears.
3. For each file, confirm the **column to match on** (the shared ID).
4. Look at **How your files line up**. If some IDs found no partner, apply the fix that fits.
5. Choose a join mode and press **Merge files**.
6. Review the merged table, then **download** it.

## Example data

The repo includes three tiny, fully synthetic example files under [`data/`](data/) that share a
`sample_id` column. Their rows are intentionally in different orders to demonstrate the alignment
fix:

| File | Columns |
| --- | --- |
| `sample-metadata.csv`   | `sample_id, region, collection_date, source, host` |
| `sample-typing.csv`     | `sample_id, sequence_type, serotype` |
| `sample-resistance.csv` | `sample_id, ampicillin, ciprofloxacin, tetracycline` |

All values are made up; there is no real, personal, or genomic data.

## Running locally

No build step. Serve the folder with any static server:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

(ES modules require `http://`, so opening `index.html` directly via `file://` will not work.)

To run the checks (Node 22.7 or newer, nothing to install):

```bash
node --test
```

## Project structure

```
index.html        # page layout
css/base.css      # layout mechanics
css/look-d.css    # the "Ink and data" look: colours, type, top bar, opening screen
css/look-d-work.css  # the "Ink and data" look: the workspace and the merged table
js/parse.js       # read CSV/TSV/XLSX/XLS/ODS into normalized tables (one per sheet)
js/keys.js        # guess which column each table is matched on
js/merge.js       # the key-based join (core logic)
js/export.js      # download as CSV/TSV/XLSX
js/app.js         # UI orchestration
js/look-d.js      # theme switch, opening demo, join map, Match check, table filters
js/dom.js         # small HTML helpers
js/samples.js     # embedded example datasets
fonts/            # bundled Schibsted Grotesk (no font service at runtime)
vendor/           # bundled PapaParse + SheetJS (no CDN at runtime)
data/             # example CSVs
tests/            # checks for workbook reading, ID columns and the Match check (node --test)
```

## Built with

- [PapaParse](https://www.papaparse.com/) — CSV/TSV parsing (MIT)
- [SheetJS / xlsx](https://sheetjs.com/) — Excel/ODS reading and writing (Apache-2.0)
- [Schibsted Grotesk](https://github.com/schibsted/schibsted-grotesk), the typeface (SIL Open Font
  License 1.1, see [fonts/OFL.txt](fonts/OFL.txt))

## License

MIT — see [LICENSE](LICENSE).
