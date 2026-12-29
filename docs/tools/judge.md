# Judge

`inkling judge` asks Jev, the decision model from TypeSafe, one yes or no question per rule and per paragraph or line, and fails the draft when a named flag scores over its threshold. It catches the shapes a regex cannot see: a negation reframe written in new words, a staccato run, a narrator sentence with no fixed phrase.

```sh
export TYPESAFE_API_KEY=...        # or JEV_SLOP_API_KEY
inkling judge draft.md --mode post --audience "engineers on Hacker News" --context "a two-person startup, linked from a comment"
inkling judge titles.md --mode ads --audience "founders who searched for an agent sandbox"
```

`inkling check` runs the judge after the lint, so you don't need to run it on its own. Run `inkling judge` for its extra options: `--first-screen` and `--json` with every Jev score.

Inkling reads the key from `TYPESAFE_API_KEY`, `JEV_SLOP_API_KEY`, `JEV_API_KEY` or `~/.config/typesafe.key`, in that order. Without one, `inkling judge` prints `NOT RUN`, names the checks that did not run and exits 3, and `inkling check` prints `JUDGE NOT RUN` at the top and the bottom and exits 3 on a clean lint. A draft is not checked until the judge passes.

Inkling never checks the key's shape, so a placeholder that an egress proxy swaps for the real key works. The Jev call goes through `HTTPS_PROXY` when it is set. To trust the proxy's certificate authority, set `SSL_CERT_FILE`; without it, the judge adds the file in `REQUESTS_CA_BUNDLE` or else `NODE_EXTRA_CA_CERTS` to the system ones.

Inkling blanks YAML front matter (a leading `---` block such as `minutes: 4.5`) before Jev reads the draft, so the first paragraph Jev judges is the first one a reader sees. Each finding is reported at the source line where its paragraph starts. `--mode script` also turns on the check for narration that describes what the visuals show.

## What it runs

`judges/jev/jev_slop_v2.py` is a copy of the Content agent's `jev-slop` tool (credits in [credits.md](../credits.md)). Inkling calls it with `--checks jev`, so every question goes to Jev and no other model:

- `--mode ads`, `--mode deck` and `--mode x` turn on copy checks, one flag per point of the analysis in [origin.md](../research/origin.md): unsurprising, concedes or hedges, writer side, formula shape, crammed claims, wrong register. Jev also reads a file of short lines as copy in other modes; there the copy flags print as advisory and don't fail the draft. `unsurprising` is advisory in every mode until it is recalibrated: on the launch video lines it scored the owner's approved lines higher than his rejected ones (AUC 0.34).
- `formula_shape` and `crammed_claims` pass one sentence that states a situation and its catch with an ordinary "but" or "mas" ("The team doubled, but shipping got slower"). That is the fix `contrast_and` asks for, so it must not fail a copy check. "Not X, but Y" corrections and halves that mirror each other's words still count as formulas. See [plain contrasts in copy](#plain-contrasts-in-copy).
- `--mode proposal` adds `problem_opening`, asked of the first heading with the lede under it: does it state a problem instead of the outcome the buyer gets? It is advisory until it is calibrated. See [proposals](../process/proposal-mode.md#the-opening).
- `--mode docs` adds the docs questions: indefinite event openers, artifacts with thinking verbs, statement stacks.
- `--audience` and `--context` are joined and passed as the reader Jev judges as. A line can pass for the reader it was written for and fail for a lawyer or an investor, because questions such as wrong register are judged against that reader.

## Narrator questions

In every mode but legal, Jev reads each sentence with the text before it and answers five questions. A flag prints the sentence it found:

| Flag | Yes for | No for | Severity |
| --- | --- | --- | --- |
| `invented_scene` | a made-up moment with an unnamed person or a stock time of the week: "Picture this", "On Tuesday your team ships..., and by Friday someone asks"; a staged moment about the viewer: "Your manager forwards you an angry review" | a real, dated event with the person named; asking the reader to try something; a question about the viewer's own experience; a plain question or condition; a plain step of using the product | error at 0.5 |
| `unnamed_source` | a claim backed by what an unnamed person or organisation said or found: "A customer told his team", "a firm that certifies AI systems told us", "studies show" | a named, public source; the writer's own claim; our own run | error at 0.8 |
| `undefined_subject` | an unnamed person or group doing something: "A founder rejected", "Someone asked", "Companies switch" | a definition, a role in a condition, the reader or product as subject, a person introduced earlier | warning at 0.8 |
| `context_gap` | a name, number or result a cold viewer cannot place: a codename, a setting never introduced, "41% on the hard set" | a name the sentence or the text before explains, a well-known product, the product the piece is about, a pronoun | error at 0.85 in script, ads, x, deck and landing; warning elsewhere |
| `contrast_and` | two clauses joined by "and" (or "e", "y") where the second goes against the first, so the line needs "but": "We cut the price in half, and sales stayed flat"; a sentence opening on "And" that contrasts with the one before | both clauses going the same way, steps in order, cause and effect, a list, a contrast already marked ("but", "yet", "and yet", "though", "mas", "porém", "só que", "mesmo assim") | error at 0.8 in script, ads, x, deck and landing; advisory elsewhere |

`context_gap` is asked twice when a sentence has text before it, once with that text and once alone, and the lower score counts. The text before can clear a name it introduced, and can never make a line a gap. `jev_slop_v2.py --copy` and every copy line also get `invented_scene`, `context_gap` and `contrast_and`, each line judged alone.

`contrast_and` asks about meaning, not a word: the owner rejects lines where a writer joins a contrast with "and" because models avoid "but". The question works on English, Portuguese and Spanish lines with the same wording.

These replaced regex rules, because widening a pattern only covers the phrasings already seen. Calibration on 245 sentences (`calibration/jev-narrator.jsonl`, the approved lines of `calibration/regression.jsonl`, the reference voice, and three launch-video scripts kept out of the repo), 2026-11-22, with `judges/jev/calibrate_narrator.py calibration/jev-narrator.jsonl --approved calibration/regression.jsonl --approved docs/voice/reference.md`:

| Question | Threshold | Precision | Recall | False flags on approved lines | Regex it replaced: precision, recall |
| --- | --- | --- | --- | --- | --- |
| `invented_scene` | 0.4 | 0.90 | 0.95 | 0 (highest approved 0.33) | 1.00, 0.65 |
| `unnamed_source` | 0.8 | 0.95 | 0.95 | 0 (highest approved 0.74) | 1.00, 0.38 |
| `undefined_subject` | 0.8 | 1.00 | 0.60 | 0 (highest approved 0.77) | 0.96, 0.55 |

On the same set with the second-person examples added to `invented_scene`, 2026-11-29: at 0.5 precision 1.00 and recall 0.94, no false flag; at 0.45 one negative scored exactly 0.45, so the threshold moved to 0.5. `context_gap` flags none of the 180 sentences at 0.85 that are approved lines.

### Contrast joined by "and"

Calibration on 2026-12-01 with `judges/jev/calibrate_narrator.py calibration/jev-narrator.jsonl calibration/jev-contrast-and.jsonl <approved launch video lines> --approved calibration/regression.jsonl --approved docs/voice/reference.md`.

`calibration/jev-contrast-and.jsonl` has 25 positives and 35 negatives written for it in English and Portuguese (and one Spanish positive), with tricky negatives: the same shape with an additive "and", steps, cause and effect, lists and marked contrasts. Its rows carry `"questions": ["contrast_and"]`, so they count only for that question. The other 281 sentences (the narrator set, the regression and reference approved lines, and 101 sentences from the 80 approved launch video lines, kept out of the repo) are negatives:

| Threshold | Precision | Recall | False flags | On approved lines |
| --- | --- | --- | --- | --- |
| 0.6 | 0.91 | 0.84 | 2 | 1 |
| 0.7 | 0.95 | 0.80 | 1 | 1 |
| 0.8 | 1.00 | 0.76 | 0 | 0 |

The threshold is 0.8. The one approved line over 0.7 is a spoken line in the reference voice that does join a contrast with "and" (0.73). The highest of the 80 approved launch video lines is 0.57, on "..., and of course, at a much higher price". The highest negative in the contrast file is 0.44. Misses are contrasts with no direction word, such as "each engineer has their own agent, and the team lost track of what runs where" (0.32).

### Plain contrasts in copy

On 2026-12-01 `formula_shape` flagged "Everyone got faster, but working together got harder" at 0.90 in ads mode, so the line `contrast_and` asks for failed another check. Both copy questions now say that one situation and its catch, joined by "but" or "mas", is neither a formula nor two claims.

The set: 35 positives (the `contrast_formula` and `mirrored_pair` rows of `calibration/jev-constructs.jsonl` and the two formula rejects in `calibration/owner-lines.jsonl`) and 106 negatives (the 12 construct negatives, the 80 approved launch video lines and the 14 plain contrasts in `calibration/jev-formula-contrast.jsonl`). Each line was judged alone as copy, at the 0.7 threshold:

| `formula_shape` | Precision | Recall | Plain contrasts flagged | Approved lines flagged |
| --- | --- | --- | --- | --- |
| before | 0.68 | 0.77 (27 of 35) | 9 of 14 | 0 of 80 |
| after | 0.90 | 0.74 (26 of 35) | 0 of 14 | 0 of 80 |

Recall lost one item net: "Write the tests, test the writing." and "It hasn't merely changed our workflow; it has changed..." dropped under 0.7, and "We wrote the tests and then we tested the writing." went over. Both formula rejects from the owner still fail.

`crammed_claims` flagged 5 of the 14 plain contrasts before and none after, and flags 28 of the 80 approved lines instead of 35. The brochure line scored 0.79 on `formula_shape` and 0.75 on `crammed_claims` before, and 0.11 and 0.08 after.

### Launch video lines

On 2026-11-29 the owner's verdicts on 162 lines of four launch video scripts went in as training data (`calibration/owner-lines.jsonl`, moment "LangWatch launch video"). Every wording and threshold below was picked on them; a separate held-out set was not used for any choice. Each line was judged alone, the way a reviewer pastes one:

| Question | Threshold | His rejected lines flagged | His approved lines flagged |
| --- | --- | --- | --- |
| `invented_scene` before the change | 0.4 | 6 of 82 | 0 of 80 |
| `invented_scene` with second-person scenes | 0.5 | 7 of 82 | 0 of 80 (highest 0.37) |
| `context_gap`, line alone | 0.85 | 4 of 82 in `inkling check`, 8 asked on its own | 0 of 80 (highest 0.83) |

`context_gap` sits close to his approved lines that name a product feature (0.80 to 0.83), so it only catches codenames and figures with no measure. With a launch script's earlier approved lines as context, one approved line went over 0.85; that is why the line-alone score always counts too.

`undefined_subject` stays a warning: an approved line sits 0.03 under its threshold, inside the run-to-run drift. Its regex, `narrator/undefined-subject` in `inkling check`, stays too: it caught 5 positives Jev scored under 0.8, with no false flag on an approved line. The other two regexes caught nothing Jev missed and were deleted.

## Sales email questions

With `--mode message --page sales` ([sales emails](../process/sales-email.md)), Jev answers three more questions per sentence and one on the whole email. All four warn and never fail the check.

| Flag | Yes for | No for | Warns at |
| --- | --- | --- | --- |
| `told_back` | telling the reader what they said, want or build, or praising it | answering what they asked, reporting a problem in their account | 0.45 |
| `talks_down` | advice on how to do their own work that they did not ask for: "I'd pick your smallest warehouse" | a direct question, a proposed call, an answer to a bug they brought | 0.7 |
| `benefit_pitch` | what a step or a product will do for them: "so you see how much time it saves" | a practical reason the sender needs, a plain step | 0.7 |
| `pitch_email` | the whole email sounds like a salesperson | a short practical email, even one that asks for a call or a name | 0.6 |

Calibration on 2026-12-29 with `judges/jev/calibrate_narrator.py calibration/jev-sales.jsonl --set sales --split heldout`. The set has 97 invented lines, 50 labelled positive and 47 normal business lines with near misses, and none repeats an example from the questions. Thresholds were picked on the `tune` half before the held-out half was scored once. The last column adds `--approved calibration/regression.jsonl --approved docs/voice/reference.md`, 69 sentences that are not emails:

| Question | Caught, held out | False flags on normal lines, held out | False flags on approved lines (highest score) |
| --- | --- | --- | --- |
| `told_back` | 6 of 8 | 0 of 25 | 1 of 69 (0.62) |
| `talks_down` | 7 of 8 | 0 of 25 | 4 of 69 (0.91) |
| `benefit_pitch` | 8 of 9 | 0 of 25 | 0 of 69 (0.67) |

`told_back` moved from 0.65 to 0.45 on the `tune` half: it caught 4 of 8 lines at 0.65 and 7 of 8 at 0.45, and the highest normal line scored 0.15.

On private emails, whole and through `inkling check`, held-out half: 36 cold pitches, 28 emails a founder typed himself. None of it is in the repo. All counts on private emails, here and in the next table, were taken with `told_back` at 0.65, so it can flag more of them now:

| Question | Cold pitches flagged | Founder's own emails flagged |
| --- | --- | --- |
| `pitch_email` | 36 of 36 | 2 of 28 |
| `benefit_pitch` | 17 of 36 | 1 of 28 |
| `told_back` | 4 of 36 | 0 of 28 |
| `talks_down` | 1 of 36 | 0 of 28 |

`pitch_email` finds cold-pitch writing but missed 3 of 4 rejected follow-ups, so a clean result does not mean the email is fine. These are private follow-ups to people who know the sender, run twice with the same result:

| Question | Rejected follow-ups flagged | Approved and sent follow-up flagged |
| --- | --- | --- |
| `pitch_email` | 1 of 4 | 0 of 1 |
| any of the four sales questions | 2 of 4 | 0 of 1 |

That is a small set of 5 emails, too few to give a rate.

Jev flagged two of the 28 founder emails, and both ask for something new instead of following up. The questions stay warnings because approved lines score too close to the thresholds or over them, and because the calibration lines are invented.

A fifth question, for an email that leaves the whole plan to the reader ("How would you like to proceed?"), was left out: it caught 4 of 8 held-out lines and flagged one of the founder's own emails.

## Construct questions

In every mode but legal, Jev also answers one question per construct for each paragraph, all in the same call: mirrored pairs, rule-of-three punchlines, claims defined by how little something does, modal hedges, signposts, fake epiphanies, closers, sign-off bait, vague groups, personified abstractions, present tense for finished training, concessions, clipped conditions, stated priors, `The X is the Y` taglines and orders in explaining prose. They replaced or back up regex rules that missed the same shape in another tense, word order or synonym; [the rule audit](../research/rule-audit.md) has the probes and says which regex went.

Calibration on `calibration/jev-constructs.jsonl` with 32 approved paragraphs, 2026-11-22, with `judges/jev/calibrate_constructs.py calibration/jev-constructs.jsonl --approved calibration/regression.jsonl --approved docs/voice/reference.md --approved test/fixtures/script/pass.md`:

| Question | Severity | Threshold | Precision | Recall | Positives | Highest approved |
| --- | --- | --- | --- | --- | --- | --- |
| `mirrored_pair` | error | 0.45 | 0.90 | 0.90 | 10 | 0.27 |
| `rule_of_three` | error | 0.7 | 1.00 | 0.80 | 5 | 0.60 |
| `negative_quantity` | error | 0.9 | 1.00 | 1.00 | 5 | 0.77 |
| `modal_hedge` | error | 0.5 | 1.00 | 1.00 | 5 | 0.29 |
| `signpost` | warning | 0.9 | 1.00 | 0.70 | 10 | 0.88 |
| `fake_epiphany` | error | 0.35 | 1.00 | 1.00 | 5 | 0.21 |
| `closer` | error | 0.5 | 0.89 | 1.00 | 8 | 0.39 |
| `engagement_bait` | warning | 0.95 | 1.00 | 0.67 | 6 | 0.90 |
| `vague_group` | error | 0.95 | 1.00 | 0.62 | 8 | 0.83 |
| `personified_abstraction` | error | 0.7 | 1.00 | 0.71 | 7 | 0.52 |
| `training_tense` | error | 0.45 | 1.00 | 1.00 | 6 | 0.34 |
| `concession` | warning | 0.9 | 1.00 | 0.80 | 5 | 0.85 |
| `clipped_condition` | error | 0.75 | 1.00 | 0.60 | 5 | 0.63 |
| `stating_priors` | error | 0.85 | 1.00 | 1.00 | 4 | 0.11 |
| `slogan_equation` | error | 0.65 | 1.00 | 1.00 | 4 | 0.54 |
| `instruction_register` | warning | 0.8 | 1.00 | 0.50 | 4 | 0.77 |

A second call per paragraph sends the paragraph before it as context and asks only the questions that belong to the mode. An experiment write-up (`page: experiment`) skips `staged_experiment`. The questions:

- tense and claims: a tense that does not fit the claim, "the root cause" followed by other causes, a number with no measure;
- headings and headlines: shorthand, dramatic, category and crammed headlines, a line told from our side, a subtitle that is a bare fact about someone else, a fragment tagline;
- turns: a general law about AI right after a paragraph that talks to the reader, a walk through the product told as a story, a post staged as a contest;
- spoken scripts: an opener that points back to what the listener cannot see, one thing rotated through synonyms, a colon list as a flourish, a new term dropped in as an aside;
- docs and landing pages: a guide that announces instead of answering, a scene with an anonymous actor, a timeline the reader does not control, a section explaining why a problem happens to a visitor who already lives it.

Calibration on `calibration/jev-constructs2.jsonl` (267 cases, the same 32 approved paragraphs), 2026-11-22, with `--batch 2`:

| Question | Severity | Threshold | Precision | Recall | Positives | Highest approved |
| --- | --- | --- | --- | --- | --- | --- |
| `tense_mismatch` | warning | 0.4 | 1.00 | 0.50 | 6 | 0.39 |
| `lecture_turn` | error | 0.85 | 1.00 | 0.75 | 4 | 0.40 |
| `overclaim` | error | 0.85 | 1.00 | 1.00 | 4 | 0.21 |
| `shorthand_heading` | error | 0.6 | 0.86 | 0.86 | 7 | 0.46 |
| `dramatic_heading` | error | 0.85 | 1.00 | 0.89 | 9 | 0.31 |
| `narrated_flow` | error | 0.65 | 1.00 | 1.00 | 4 | 0.30 |
| `guide_preamble` | warning | 0.95 | 1.00 | 0.80 | 5 | 0.89 |
| `category_headline` | error | 0.45 | 1.00 | 1.00 | 5 | 0.25 |
| `writer_side_line` | error | 0.75 | 0.88 | 0.88 | 8 | 0.43 |
| `crammed_headline` | error | 0.9 | 1.00 | 1.00 | 4 | 0.78 |
| `lede_shape` | error | 0.75 | 1.00 | 0.67 | 6 | 0.63 |
| `number_no_meaning` | warning | 0.9 | 1.00 | 0.57 | 7 | 0.22 |
| `dangling_reference` | warning | 0.85 | 1.00 | 0.20 | 5 | 0.69 |
| `elegant_variation` | warning | 0.75 | 1.00 | 0.20 | 5 | 0.70 |
| `colon_list` | warning | 0.9 | 1.00 | 0.25 | 4 | 0.89 |
| `aside_jump` | error | 0.4 | 1.00 | 1.00 | 4 | 0.21 |
| `docs_scene_opener` | error | 0.85 | 1.00 | 0.75 | 4 | 0.47 |
| `timeline_when` | error | 0.8 | 1.00 | 0.75 | 4 | 0.39 |
| `fragment_tagline` | error | 0.65 | 0.86 | 1.00 | 6 | 0.38 |
| `staged_experiment` | error | 0.55 | 1.00 | 1.00 | 5 | 0.42 |
| `known_mechanism` | warning | 0.85 | 1.00 | 0.75 | 4 | 0.83 |

The questions dropped for want of a threshold were one for lines that sell doubt (a worry line, an apology) and one for "X is not Y" headlines, because approved lines score as high as the positives. Their regexes stay.

A question is an error only with no false flag on an approved paragraph and a threshold at least 0.1 over the highest approved score; with a smaller margin it warns. A contrast-formula question ("not X, but Y" in any wording) found no such threshold, because approved talk uses the same turn: the `contrast` regexes stay in the lint.

## Cost and accuracy

Jev costs 0.042 USD per million input tokens, about 0.0003 USD per paragraph. It is the only paid call in inkling.

What the Content agent found on its labelled sets:

| Signal | Use |
| --- | --- |
| Tic questions at 0.5 | 25 approved paragraphs: none flagged, mean 0.19. 25 model paragraphs: 16 flagged, mean 0.58 |
| Copy checks | thresholds 0.75 for unsurprising and writer side, 0.8 for wrong register, 0.7 for the rest |
| Overall `ai_sounding` | noise: it scored an approved human draft 0.89, worse than a rejected model draft. Off by default |
| Run to run | scores drift by about 0.03 |

## The pass rule

Drafts pass only when no named flag is over its threshold: 0.7 by default, 0.75 for `unsurprising` and `writer_side`, 0.8 for `wrong_register`. There is no 0 to 10 score gate; one bad line fails the draft however clean the rest is. Tic questions stay advisory.

Some flags print as advisory and never fail, by mode:

| Flags | Advisory in |
| --- | --- |
| `unsurprising` | every mode, until it is recalibrated |
| `problem_opening` | proposal, the only mode that asks it, until it is calibrated |
| `concedes_or_hedges`, `writer_side`, `formula_shape`, `crammed_claims`, `wrong_register` | every mode but ads, x and deck |
| `weak_opening`, `weak_ending` | script under 3 paragraphs: a single line or a pair has no real opening or ending |
| `fragment_tagline` under 0.75 | script |
| `context_gap` | every mode but script, ads, x, deck and landing |
| `contrast_and` | every mode but script, ads, x, deck and landing |
| `told_back`, `talks_down`, `benefit_pitch`, `pitch_email` | message with `--page sales`, the only page that asks them |
| `modal_hedge` | message with `--page sales`: "I can help your team set up the scanners" is a plain offer there |
| every flag on a line under an owner marker | every mode, see [owner-written lines](waivers.md#owner-written-lines) |

With `--page sales`, `weak_opening` and `weak_ending` are not asked: they were written for articles and scripts, and they failed an approved email on its greeting and its sign-off.

In a spoken script, `invented_scene`, `mirrored_pair`, `unnamed_source`, `context_gap`, `contrast_and` and the `numbers/number-opener` lint rule always fail. `weak_opening` and `weak_ending` fail only on the first and last paragraph of a script with 3 or more paragraphs: judged on single lines, they flagged the owner's approved launch video lines about as often as his rejected ones. `fragment_tagline` fails from 0.75 and advises between 0.65 and 0.75: on the 162 training lines, judged one by one, 0.75 flags 6 of 82 rejected lines and 3 of 80 approved ones, and 0.8 flags 2 and 3.

`inkling check --json` and `inkling judge --json` list every named score per line under `scores`, below threshold too, so a flag missing from `fails` and `advisory` can be read at its real score instead of 0.

Scores drift by about 0.03 between runs, so when any score lands within 0.05 of its threshold, Inkling runs Jev a second time. If both runs agree, the verdict stands; if one run is over and the other under, the flag is reported as advisory and does not fail the draft.

A real run on [the sandbox titles](../../examples/sandbox-titles/judge-output.txt) shows both cases: eight flags over threshold on the three rejected titles, one split on "Dashboards come with 77 ready-made questions" (0.74, then 0.77), and no flag on "You don't need an agent sandbox".

## Rewrite instructions

Every flag prints its fix:

| Flag | Rewrite |
| --- | --- |
| unsurprising | Find the one thing this reader does not expect and lead with it. If nothing surprises, the piece has no claim yet. |
| concedes_or_hedges | Take a side. Cut the half that grants the other option its case, and any "can", "may" or "mostly" that softens the claim. |
| writer_side | Start where the reader is: their task, their search, their problem. Move what we built to the second line or out. |
| formula_shape | Say the claim plainly in one sentence. Drop the "X does A. Y does B." or "not X, but Y" frame and the number opener. |
| crammed_claims | Keep one claim. Move the others to the body or cut them. |
| wrong_register | Rewrite in the mind this audience reads with: a buyer's value, an engineer's mechanism, a lawyer's precision. |
| numbers_no_takeaway | Attach the number to its consequence: compared with what, and what the reader can do with it. |
| overprecise_number | Round it unless the decimals are the point. |
| results_list_no_perspective | Say what the results mean before or instead of listing them. Pick the one that changes a decision. |
| tells_what_visuals_show | Cut the narration of what is on screen; say what the viewer cannot see. |
| written_register (scripts) | Say it the way you would when talking: "on its own" for "left alone", "so" for "thus" or "therefore", "to" for "in order to". |
| weak_opening | The opening is a windup: background, a claim about the world or a line about the piece. Start on what the reader came for. |
| problem_opening (proposal) | Open on the outcome the buyer gets: the first heading says what the product does for them. Move the problem under it, told as the situation the outcome fixes. |
| weak_ending | End on the last fact or cut the closer. No moral, summary or product aside. |
| context_gap | Say what the name is the first time the viewer hears it, or use the words the viewer already has. A name, number or result they can't place stops them. |
| contrast_and | The second clause goes against the first, so join them with "but" ("mas" in Portuguese), not "and": "Everyone got faster, but working together got harder." |
| told_back (sales email) | Cut it. They were on the call and they know their own plans. Start with what is done or with what you need. |
| talks_down (sales email) | Ask instead of advising: a short question to one named person about the thing you need ("Dana, which depot goes first?"). |
| benefit_pitch (sales email) | Stop at the step. They already want it, so cut the "so you can..." part and any line on what they will get. |
| pitch_email (sales email) | Say what is done in one line, then one question per person you need something from, then stop. |
| dramatic_never | Say it plainly: "cases it didn't look at", not "cases it never looked at". Keep "never" for a real, lasting rule. Part of [No unpacking](../process/6-draft.md#no-unpacking). |

The table is `REWRITES` in `src/judge.mjs`.

## Dramatic "never"

"Never" is almost a banned word: models use it for drama where plain past tense or "not" says the same thing ("cases it never looked at" for "cases it didn't look at"). It stays for a real, lasting rule ("the key never leaves the vault"). Only sentences that contain the word go to Jev, one question each, in every mode, so a draft without it costs nothing extra. The founder asked for it on 2026-11-13: "Why is never not a banned word on inkling? It should be almost a banned word... Can we do a jev lint against it".

Calibration on 26 real sentences from posts and drafts, 12 dramatic and 14 real rules, labelled by hand:

| Threshold | Caught | False flags | Precision | Recall |
| --- | --- | --- | --- | --- |
| 0.3 | 12 | 3 | 0.80 | 1.00 |
| 0.5 (used) | 9 | 0 | 1.00 | 0.75 |
| 0.7 | 1 | 0 | 1.00 | 0.08 |

Jev scores this question low overall, so the flag uses 0.5, not the default 0.7.

For Portuguese (`--lang pt-BR` or `lang:` in the front matter), sentences with nunca or jamais go to Jev too, with the same question. A first check on four lines, 2026-11-14: "casos que ela nunca viu" (0.77) and "o agente nunca recebeu o trace" (0.82) flag; "a chave nunca sai do cofre" and "o que nunca é cobrado", both real rules, stay under 0.5.

## Writing questions

Jev matches quoted examples literally: putting a concrete fragment of the failing shape in a question moved one rule from 0.59 to 0.9. Write judge questions with real examples in them.
