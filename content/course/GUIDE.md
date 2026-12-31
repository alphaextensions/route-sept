# Writing lessons for the Route Sept course

The learner is an adult at about B1 who needs NCLC 7 on TCF Canada, often for immigration. They study alone, on a phone, in 20 to 30 minute sittings. English is their study language and may be their second language.

## Files

- `course.json` lists the modules and lessons, with each lesson's title and goal. Don't change it.
- Each lesson is `lessons/<id>.json`; each module ends with a checkpoint, `lessons/<module>-check.json`.
- `schema.ts` defines the format, with a comment on every step type. Check your files with `node scripts/check-course.ts m02` (your module's id).

## A lesson

One lesson teaches the one ability named in its goal. 12 to 16 steps, about 25 minutes, in this order:

1. **Explain** (1 to 3 steps, spread out): what to do and how, in plain English, each followed by practice. Two to four short paragraphs each. Give a method the learner can repeat, not a list of facts.
2. **Practise** (8 to 11 marked steps), easy to hard, mixing at least three step types. Each one must need the lesson's ability.
3. **Do it as in the exam** (the last 1 or 2 steps): a `listen` or `read` in the exam's form, or a `write` or `speak` task.
4. **Phrases** (8 to 12): the most reusable French of the lesson, with natural English. They return in spaced review.

A checkpoint has exactly 12 marked steps and nothing else. It samples all four lessons of the module, three questions each, with new sentences, not copies.

## Rules for the French

- Correct, natural, standard French as used in Canada and France. Check every agreement, accent, elision and preposition. If you are not sure a sentence is right, write a simpler one that you are sure of.
- Level: B1 input in B1 modules, B2 in B2 modules. Wrong options must be wrong for a clear reason, and plausible to someone who half understood.
- French punctuation: a space before `?`, `!`, `:` and `;`, and inside `« »`.
- French inside an English sentence goes between `« »`, so the page can mark it as French: `Use «il faut que» with the subjunctive.`
- Canadian context where it fits: cities, dollars, winter, services, work and housing. Vary names and settings. No stereotypes.

## Rules for the steps

- `options[0]` is always the right answer; the page shuffles. Options are similar in length, and never "all of the above".
- `why` explains in English why the right answer is right, quoting the French it rests on between `« »`. One or two sentences. For grammar, name the rule.
- `gap`: one `___` per sentence. List every correct answer in `answers`, with and without elision if both can occur. If several different words could fit, rewrite the sentence so only one does.
- `order`: 3 to 12 chunks, exactly one correct order. Keep punctuation off the chunks. The first chunk keeps the sentence's capital, and no chunk ends in a hyphen. Give the meaning in `en`.
- `dictation`: one sentence of at most 12 words, with vocabulary from the lesson. No numbers, in digits or in words, and no word with two accepted spellings, such as «clé» and «clef».
- `listen`: the device reads `script` aloud once. Write for the ear: 25 to 60 words in B1 modules, 60 to 110 in B2. Write numbers in words. The question must need the recording, not general knowledge.
- `read`: 50 to 120 words in B1 modules, 120 to 220 in B2. `kind` is the document type, such as "Email" or "Article".
- `write`: follows the exam's tasks. Task 1 is a message of 60 to 120 words; task 2 an article of 120 to 150 words; task 3 compares two opinions and adds the writer's own, in 120 to 180 words. The model answer must respect the limits, cover the whole prompt and be at the module's level.
- `speak`: task 1 is talking about yourself, task 2 asking questions to get information, task 3 giving and defending a view. `ideas` are short English prompts; `modelAnswer` is a French sample of what could be said.
- Step ids are short and unique in the file: `e1`, `c1`, `g1`, and so on.

## Truth and tone

- Never promise a score or a result. Say what a method helps with.
- State facts about the exam only where you are certain: four papers; listening and reading are multiple choice with one right answer of four and a recording played once; writing has three tasks in 60 minutes; speaking has three tasks with an examiner. For anything else, such as fees, dates, booking or score tables, tell the learner to check with their test centre or the official site.
- Kind and plain. No exclamation marks in English, no "simply" or "just", no streaks, no pressure.
- English: short sentences, common words, sentence case in titles.
