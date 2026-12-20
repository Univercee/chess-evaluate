# Opening names

`a.tsv` … `e.tsv` are copied unchanged from [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings)
(CC0-1.0, public domain). Columns: `eco`, `name`, `pgn` (the moves that reach the opening).

To update, download the five files again from the repository's `master` branch.

`names.tsv` is ours: the Russian and Chinese translations of the names' parts (`src/openings/names.ts`).
It has every opening (the part before `:`) and every variation the tables name more than once;
`names.test.ts` lists what is missing after an update. There is no official list of opening names in these
languages: they follow Wikidata's labels (CC0) and common usage, and the surnames are transliterated.
Russian is in lower case, as it stands inside a name; the rare variations stay in English.
