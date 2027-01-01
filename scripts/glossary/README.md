# The word lists of the glossary

`content/glossary/fr-en.json` is made from the lists in this folder. Change the lists, never the JSON.

    node scripts/glossary-coverage.ts        # which words of our texts have no meaning yet
    node scripts/glossary/build.ts           # makes fr-en.json again
    node scripts/glossary/build.ts --check   # only checks that it is up to date; npm test does this too

Names of people and places stay in the list of missing words: leave them there.

One word a line: `word=meaning`. Keep the meaning under 90 characters, and right for the sense in our texts. Two common senses: give both, with `;` between them.

- `verbs.txt`: the infinitive. `build.ts` conjugates it. A new kind of irregular verb needs a pattern there.
- `nouns.txt`: under `#m`, `#f`, `#mf` (people and others that can be both) or `#pl`. The plural is made by rule. `[yeux]` at the end gives it instead, `[-]` says there is none, and `[+directrice directrices]` adds forms to the plural.
- `adjectives.txt`: the masculine. The other forms are made by rule, or all given: `[douce douces]`.
- `other.txt`: everything else, under `#` and its part of speech, with its other forms in brackets.

A form that would only puzzle a learner (`mais` as the plural of `mai`) goes into `LEFT_OUT` in `build.ts`.
