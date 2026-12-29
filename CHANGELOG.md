# Changelog

<!-- inkling-waive-file numbers/number-opener: the section headings are dates, the way a changelog is read -->
What changed in how an agent drives Inkling, newest first, so you can run `inkling whatsnew` and see only the entries you haven't seen yet.

## 2026-12-29

- `--mode message --page sales` no longer fails a normal email on its greeting, sign-off or tone: `weak_opening` and `weak_ending` are not asked, `narrator/so-opener` is off, two exclamation marks pass and `modal_hedge` warns. Other modes and pages work as before. See [sales emails](docs/process/sales-email.md#check).

## 2026-12-28

- New page kind for emails to a customer or a lead who already knows you: `--mode message --page sales`, or `page: sales` in the front matter and the readers file. It adds the `sales` lint rules (`kept-thinking` and `pitch-denial` fail, `no-news-follow-up` and `empty-call-ask` warn) and judge questions that warn: `told_back`, `talks_down`, `benefit_pitch` and `pitch_email`. Message mode without `--page` works as before. See [sales emails](docs/process/sales-email.md).
- `calibrate_narrator.py --set sales` scores the sales email questions on `calibration/jev-sales.jsonl`, and `--split heldout` reads only the rows its thresholds were not picked on. See [sales email questions](docs/tools/judge.md#sales-email-questions).

## 2026-12-20

- New labelled set: the owner's blind votes on 82 whole drafts and 83 lines from the writing tree app (`calibration/owner-drafts.jsonl`, `calibration/owner-draft-lines.jsonl`), split by direction. `tools/owner-draft/run.sh` builds the labels from the app, runs the lint and the Jev judge on each draft and scores every judge (Spearman, pairwise accuracy, AUC), and `inkling langwatch log owner-drafts <run.json>` logs a run. On held-out the lint and Jev track his votes a little (Spearman 0.26 and 0.19), no better than draft length; Claude judges, with or without his notes as examples, do not track them, so no whole-draft judge ships. See [owner draft votes](docs/tools/owner-draft.md).

## 2026-12-01

- `formula_shape` and `crammed_claims` no longer flag one sentence that states a situation and its catch with "but" or "mas" ("Everyone got productive, but collaborating got hard"), the line `contrast_and` asks for. "Not X, but Y", "X does A. Y does B." and mirrored halves still fail. On the formula set, precision went from 0.68 to 0.90 and recall from 27 to 26 of 35. See [plain contrasts in copy](docs/tools/judge.md#plain-contrasts-in-copy).
- Proposal mode: the opening states the outcome the buyer gets, and the problem comes after it, never as the first heading. With `page: proposal`, each reader quotes the first heading and says what it offers them, and the new core expectation `opening_reads_as_offer` fails when they read a problem statement or can't say what is on offer (`offer_opening: false` turns it off, `true` adds it elsewhere). `inkling judge --mode proposal` asks Jev `problem_opening` of the opening, as advisory until it is calibrated. See [proposals](docs/process/proposal-mode.md#the-opening).
- New judge question `contrast_and`: two clauses joined by "and" (or "e") where the second goes against the first, so the line needs "but" ("mas"). It asks about meaning, so it works in any language, and passes an additive "and", steps, cause and effect, lists and contrasts already marked ("but", "yet", "and yet", "mas", "porém", "só que"). It fails at 0.8 in script, ads, x, deck and landing, and advises elsewhere. `jev_slop_v2.py --copy` asks it of each line, and `--json` lists its score under `scores`. See [narrator questions](docs/tools/judge.md#contrast-joined-by-and).
- `calibrate_narrator.py` reads an optional `questions` list on a labelled row, so a calibration file can label one question without counting as negatives for the others.

## 2026-11-29

- In a script, `weak_opening` and `weak_ending` fail again, but only on the first and last paragraph of a script with 3 or more paragraphs; a single line or a pair gets them as advice. `fragment_tagline` fails from 0.75 and advises between 0.65 and 0.75. See [the pass rule](docs/tools/judge.md#the-pass-rule).
- New lint rule `script/same-part-opener`: 3 or more paragraphs of a script opening on the same name or word fail. See [script rules](docs/tools/script-rules.md).
- `inkling check --json` and `inkling judge --json` list every named judge score per line under `scores`, below threshold too. A flag missing from `fails` and `advisory` is no longer read as 0, which is how lone lines looked as if `context_gap` scored 0.
- `jev_slop_v2.py` reads `<!-- inkling-owner: <source> -->`: the line's flags move to `advisory` with the source, and don't count toward its scores. See [owner-written lines](docs/tools/waivers.md#owner-written-lines).
- Some judge flags now print as advisory and don't fail the check, by mode: `unsurprising` in every mode until it is recalibrated, the copy checks outside ads, x and deck, and `weak_opening`, `weak_ending` and `fragment_tagline` in a script. Invented scenes, mirrored pairs, number openers and unnamed sources still fail a script. See [the pass rule](docs/tools/judge.md#the-pass-rule).
- `invented_scene` also catches a staged moment about the viewer ("Your manager forwards you..."), at threshold 0.5. A question about the viewer's own experience or a condition still passes. See [narrator questions](docs/tools/judge.md#narrator-questions).
- New judge question `context_gap`: a name, number or result a cold viewer can't place. It fails in script, ads, x, deck and landing, and warns elsewhere. The text before a sentence can only clear a gap, never create one. `jev_slop_v2.py --copy` now asks `invented_scene` and `context_gap` of each line too.
- Put `<!-- inkling-owner: <where he wrote it, and when> -->` above a line the owner wrote or dictated. Its lint errors become warnings and its judge flags advisory, each naming the source; nothing is dropped. A marker with no source is an error, and an unmarked line gets no waiver. See [owner-written lines](docs/tools/waivers.md#owner-written-lines).
- The owner judge has 161 more training verdicts from launch video scripts, and its prompt says that a launch may name and announce the product, that his own lines are approved unless factually wrong, and that a pain or habit of the reader a practitioner would dispute is a reject. It is still uncalibrated. See [owner judge](docs/tools/owner-judge.md#where-it-stands).
- `inkling check` now runs the Jev judge after the lint, in every mode but legal, and exits 0 only when both pass. When the judge can't run (no Jev key, a judge error, Python missing, or `--lint-only`), check prints `JUDGE NOT RUN: <reason>` at the top and the bottom and exits 3 on a clean lint. Exit 3 means the draft is not checked: don't ship it. Use `--lint-only` only for quick edit loops. See [lint](docs/tools/lint.md).
- The judge finds the key in `TYPESAFE_API_KEY`, `JEV_SLOP_API_KEY`, `JEV_API_KEY` or `~/.config/typesafe.key`, never checks its shape, goes through `HTTPS_PROXY`, and trusts a proxy CA from `SSL_CERT_FILE`, `REQUESTS_CA_BUNDLE` or `NODE_EXTRA_CA_CERTS`. See [judge](docs/tools/judge.md).

## 2026-11-25

- A script's length goes in the brief before `inkling directions start` and stays as `minutes:` in each version's front matter. See [scripts](docs/process/script-mode.md).
- A piece for a product other than LangWatch or Laze writes its audience segments inline in the readers file instead of borrowing a bundled one. See [who reads it](docs/process/1-who-reads.md#the-products-audience).
- A chat reply under about 80 words can take `inkling plan --budget quick --mode message`: one draft, check, judge and one reader run. A longer draft under that plan is refused at `readers panel start`. See [budgets](docs/tools/budget.md).
- `inkling <command> --help` prints that command's usage, and an unknown option exits 2 with a usage hint instead of a stack trace.

## 2026-11-24

- `calibration/owner-lines.jsonl` has 2 more owner verdicts on a blog title (78 in all; the approved one is his plural 'with your AI agents'), both in the training split by the hash rule. Recalibrated: few-shot agrees on 23 of 36 held-out lines (64%), nearest on 25 of 36 (69%) and approves 6 of his 18 rejected lines; both stay uncalibrated.

## 2026-11-23

- `inkling titles --method nearest` is a second owner judge: it shows the model only his closest past verdicts (four approved, four rejected, by words and shape, no embedding service) and asks whether he would judge the line the way he judged them. It agrees on 21 of 36 held-out lines (58%) and approves 8 of his 18 rejected lines, below the bar, so it stays uncalibrated and `fewshot` stays the default. `inkling titles calibrate --split train` scores a judge leave-one-out on the training verdicts, for tuning, without touching its status. See [owner judge](docs/tools/owner-judge.md#where-it-stands).
- `calibration/owner-lines.jsonl` has 38 more verdicts the owner gave (76 in all, 36 held out), with the split assigned by a hash rule (see [owner judge](docs/tools/owner-judge.md#labels)). The owner judge agrees on 23 of 36 held-out lines (64%), still below the 80% bar, so `inkling titles` stays uncalibrated and passes nothing.
- `numbers/number-in-title` no longer fails a named list such as "OWASP Top 10", and `numbers/number-opener` no longer fails "One X for every Y", a single thing in place of many. The owner approved both shapes.
- Every readers file now needs `audience:`: the product whose buyers read the piece (`audiences/laze.yaml`, `audiences/langwatch.yaml`, or a path to your own) and which of its segments this piece is for. Each persona plays one segment (`segment: <id>`) or says why it reads from outside (`outside: "<why>"`), and at least half the full readers must come from the audience. `inkling readers` refuses a file without it, except `page: message` and `page: talk`. See [who reads](docs/process/1-who-reads.md#the-products-audience).
- The reader test adds a first-screen jargon reader per segment: it sees only the title, subtitle and first paragraph, knows nothing about the author, and lists every word it would not know. One such word fails the run as core, and so does any word from the segment's own `unknown:` list, with no model. Run the `jargon-<segment>.prompt.md` files with the others; `grade` waits for them. See [reader panel](docs/tools/panel.md#first-screen-jargon).
- `headline/your-past-negation` fails a title, subtitle or heading that tells the reader in the past tense that something of theirs failed ("Your X didn't Y"). `headline/past-negation` warns on any past-tense negation in a headline, and `headline/mirrored-pair` warns on "X does A. Y does B." in one.
- `inkling titles` is the owner judge: it predicts whether the person who signs off copy approves each title or line, few-shot on his own verdicts in `calibration/owner-lines.jsonl`. Nothing it approves passes until `inkling titles calibrate` shows it agrees with him on the held-out verdicts (15 or more, 80% agreement, at most 20% of his rejected lines approved); until then `titles grade` marks every verdict unverified and exits 5. Add each new verdict he gives to that file, with its reason and source. See [owner judge](docs/tools/owner-judge.md).

## 2026-11-22

- A message still goes through the steps: a readers file with `page: message` before the draft, `check`, `judge` and a reader run, even for a quick reply. See [messages](docs/process/message-mode.md).
- Leave a waiver in the file you ship; it doesn't render, and without it the next check fails the line again. A waiver covers `inkling check` rules only: the judge's `jev/...` questions don't read waivers, so say in your notes why a judge flag is wrong instead. Run `inkling waivers` after the reader test with `--readers <run dir>`, not before. See [waivers](docs/tools/waivers.md).
- Use a house only when the request says the piece is for that company; Inkling shipping the LangWatch house doesn't make your piece about LangWatch. See [houses](docs/houses/README.md).
- With `LANGWATCH_API_KEY` set, the judge calibrators, `inkling eval` and `tools/reverse/run.sh` log each run as a LangWatch experiment with a trace per row, Jev and Claude Code calls included; `inkling langwatch sync` loads the labelled sets as datasets. Unset, nothing is sent, and a LangWatch error never fails a run. See [LangWatch](docs/tools/langwatch.md).
- For a message or a talk, names, jargon and English loanwords stay as the audience says them. `page: message` and `page: talk` in the readers file add `known_terms_left_alone`: a reader who knew a term must not find it explained or translated. See [messages](docs/process/message-mode.md#reader-test).
- Run Inkling with `npx -y @langwatch/inkling@latest`, no clone needed. `inkling docs [page]` prints the bundled docs. Once an hour Inkling checks for a newer version (npm for an install, origin/main for a clone) and prints one line on stderr when you are behind; `INKLING_NO_UPDATE=1` turns it off. See [the README](README.md#tools).
- A talk to people who know you takes `--mode script --page talk` (or `page: talk`): no agenda, previews or part openers, drafted like a message. See [spoken scripts](docs/process/script-mode.md#a-talk-to-people-who-know-you).
- Use `--mode message` and `page: message` for a chat message, a thread reply, an email to a teammate or a talk to people who know you. The reader shares your context, so keep your order and their names, end where the thought ends, and keep the channel's register. See [messages](docs/process/message-mode.md).
- Never open a sentence with "So", in any mode: `narrator/so-opener` fails it ("So far" and "so-called" pass). Start on the subject, or say the link with "And", "That's why" or "Next". The script docs and rule fixes no longer suggest "So". See [script rules](docs/tools/script-rules.md).
- Run `inkling judge` on every draft: `inkling check` no longer covers invented scenes or unnamed sources. The judge asks Jev about each sentence in every mode but legal and prints the sentence it flags: `invented_scene` ("Picture this", "On Tuesday ... by Friday someone asks") and `unnamed_source` ("a customer told us", "a firm that certifies AI systems told us") are errors, `undefined_subject` is a warning. Without a Jev key the judge prints `NOT RUN` and exits 3. See [judge](docs/tools/judge.md#narrator-questions).
- When the same connective opens 3 or more paragraphs and more than a third of them, `structure/repeated-opener` warns. Vary or drop the connective; a paragraph can usually start on the subject itself. See [script rules](docs/tools/script-rules.md).
- The judge now asks Jev about the meaning-level shapes a pattern only approximates, one call per paragraph: mirrored pairs, rule-of-three punchlines, modal hedges, fake epiphanies, closers, present-tense training, stated priors, `The X is the Y` taglines and more. Their regex rules are gone from `inkling check`, so run the judge. Signposts, sign-off bait, concessions and orders in prose warn; the rest fail. See [the rule audit](docs/research/rule-audit.md) and [judge](docs/tools/judge.md#construct-questions).
- The judge asks a second batch of construct questions in its own call per paragraph, with the paragraph before as context and each question only in its modes: "the root cause" followed by other causes, a lecture turn, a walk through the product told as a story, category and crammed headlines, dramatic headings, a new term dropped in as an aside, a docs scene with an anonymous actor, docs narrating a timeline, fragment taglines and a post staged as a contest (skipped for `page: experiment`). These regex rules are gone from `inkling check`: `narrator/overclaim`, `structure/lecture-turn`, `narrator/narrated-flow`, `pitch/category-headline`, `pitch/crammed-headline`, `narrator/dramatic-section-title`, `script/aside-jump`, `docs/indefinite-event-opener`, `docs/timeline-when`, `slogan/fragment-tagline` and `blog/staged-experiment`. See [judge](docs/tools/judge.md#construct-questions) and [the rule audit](docs/research/rule-audit.md).
- `narrator/undefined-subject` no longer treats "a customer" as introduced because "your customers" came earlier.
- A waiver above a block now covers rules that look at the whole piece, such as `script/no-agenda` on the first paragraph; before, only a file waiver did. See [waivers](docs/tools/waivers.md).

## 2026-11-17

- Read this file when Inkling changes. `inkling whatsnew` prints what's new since you last ran it, and `check`, `readers run` and `directions start` print one line when there is something new. See [the README](README.md#start).

## 2026-11-16

- To keep a line that breaks a rule, write `<!-- inkling-waive <rule ids>: <reason> -->` above it. `check` lists every waiver, and a waiver with no reason stays a finding. Run `inkling waivers <file> --readers <run dir>` before you ship: a fresh judge must accept the reason, and a reader must have quoted the line working. See [waivers](docs/tools/waivers.md).
- Readers now answer an open question first: what they felt and where it changed. Derive the feeling the piece should leave from its goal and write it as `feeling:` in the readers file; the grader compares it as a note. See [step 4](docs/process/4-reader-tests.md#the-feeling-it-should-leave).
- Run `inkling predict <draft> --brief <brief.md>` on a headline. If a model with only the brief writes the same claim, go back to directions. See [predict](docs/tools/predict.md).
- A draft you adopt from someone else goes to directions as one option before any polishing. Make big moves early and smaller edits later, and write down why you chose each. See [step 5](docs/process/5-directions.md#someone-elses-draft).

## 2026-11-14

- Use `--mode proposal` for a priced proposal written for one buyer. Readers must be able to name a total they would pay (`can_name_total`). See [proposal mode](docs/process/proposal-mode.md).
- Pass `--lang pt-BR` (or `lang:` in the front matter) for text that isn't English; word lists follow the language, and `language:` in the readers file makes readers answer in it.

## 2026-11-13

- Write who has a stake and what we want from the piece in step 1, and turn it into reader tests. See [step 1](docs/process/1-who-reads.md#who-has-a-stake).
- Write down the audience's own words (`--terms` or `terms:`) and use them instead of synonyms; posts warn when one is missing or swapped for a stand-in.
- No unpacking: write how someone would say it. "Measured" is banned, written-only connectors ("otherwise", "thus", "whereas") warn, headings are spoken sentences with a verb, and "never" for emphasis gets flagged by the judge. See [step 6](docs/process/6-draft.md).
- Drafts over 800 words get `holds_attention`: readers must stay to the end because they want to. Add figures as screenshots in the readers file.
- Company specifics live in a house (`--house <name>`), never in the core rules. See [houses](docs/houses).
- The scenario suite checks Inkling itself: a fresh agent takes a brief and a grader checks the person's conclusions. See [scenarios](docs/tools/scenarios.md).

## 2026-11-12

- Write directions before drafting: fresh writers, one lens each, write first screens; readers pick; the best one or two grow into drafts. Restart when the feedback is about the whole piece. See [step 5](docs/process/5-directions.md).
- Readers know only what their persona would know, and readers and graders run on Opus by default.

## 2026-11-09

- Readers take `--runs N`; a fail counts only in at least half the runs. Use 2 or 3 for a decision.
- Set the reader stance: cold by default, warm for people who already know you.
- Use `--mode landing --page <ad|home|product|guide|job>` for landing pages. See [landing mode](docs/process/landing-mode.md).
- Skimmers get the result from one visual and at most one number.

## 2026-11-08

- Draft by talking it through first, in the reference voice, then shape and trim by deleting. See [step 6](docs/process/6-draft.md).
- Use `--mode script --minutes N` for spoken scripts and `inkling readers listen` to test them heard once. See [script mode](docs/process/script-mode.md).
- Warnings exit 0. Keep a warned line only with a reason; thresholds are defaults you may override with one.

## 2026-11-07

- Inkling is a process: who reads, which mind, the claim, reader tests first, directions, draft, check, reader test, stop. See [the process](docs/process/README.md).
