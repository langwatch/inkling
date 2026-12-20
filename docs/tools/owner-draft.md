# Owner draft votes

`calibration/owner-drafts.jsonl` holds the owner's blind votes on whole first drafts from the writing tree app, and `calibration/owner-draft-lines.jsonl` his votes on single lines inside them. Use them to check whether any judge ranks long drafts the way he does. On the first set, none does better than a draft's length.

## Labels

The writing tree shows him drafts with the writer hidden: openings of X articles, tutorials, blog posts and video scripts, written by several models in several directions (a piece and a path, such as `x-article/karpathy-x`). He votes on his scale: -3 never, -1 down, 0 meh, +1 to +3 like. He can vote on the whole draft or on a line he selects, with a note.

A draft row has `id`, `tree`, `piece`, `path`, `writer`, `text`, `vote`, `vote_source`, `notes`, `span_votes` and `split`. `vote` is his last vote on the whole draft (`vote_source: whole`), else the mean of his line votes in it (`span-mean`). A line row has `id`, `node` (the draft), `text`, `vote`, `note` and `split`.

The split is by direction, so a judge tuned on train is scored on directions it never saw. `tools/owner-draft/build.py` ranks the directions by mean vote, ties broken by the SHA-256 of the name, and puts the 2nd and 4th of every 5 in held-out. That keeps likes and downs on both sides.

The first set, tree "Persistent agents" (19 to 20 Dec 2026): 82 drafts in 13 directions and 83 line votes. Train: 50 drafts (9 likes, 30 downs, 11 meh), 46 lines. Held-out: 32 drafts (7 likes, 16 downs, 9 meh) in `laze-blog/linear-method`, `face-script/dev-youtuber`, `x-article/pg-essay`, `tutorial/hamel-tutorial` and `x-article/karpathy-x`, 37 lines.

## Score the judges

```sh
tools/owner-draft/run.sh --out <dir> --tree "<tree name>" --app writing-tree --channel <channel> --profile <laze profile> [--split heldout] [--verdicts "<name>=<dir>"]
```

It reads the app's nodes and votes (read only), builds the labels, runs `inkling check --lint-only --json` and `inkling judge --json` on each draft, and scores every judge on each split. `--split heldout` puts a whole new tree in held-out, and `--labels <file>` skips the app. `--rename "Old Name=New Name"` replaces a name in texts and notes; the first set was built with the author and a former employer renamed.

`--verdicts` adds any other judge as a folder of `<id>.verdict.json` files, each with `vote` (-3 to 3) or `like` (0 to 100). With `LANGWATCH_API_KEY` set, the run goes to the `inkling-owner-drafts` experiment, and `inkling langwatch sync` syncs the drafts as the `inkling-owner-drafts` dataset.

Each judge gets these per split, higher is better:

- Spearman between the judge's score and his vote,
- pairwise accuracy: of the pairs he voted differently, the share the judge orders the same way (0.5 is chance),
- AUC of liked drafts (vote above 0) against downvoted ones (below 0).

The lint and Jev scores are minus their findings per 100 words. The length reference is the log of the character count.

## Where it stands

Run on 2026-12-20, held-out split (32 drafts) and train split (50):

| Judge | Held-out Spearman | Pairwise | AUC | Train Spearman | Pairwise | AUC |
| --- | --- | --- | --- | --- | --- | --- |
| length, reference | 0.16 | 0.58 | 0.61 | 0.35 | 0.67 | 0.69 |
| lint findings | 0.26 | 0.61 | 0.74 | 0.18 | 0.58 | 0.53 |
| Jev flags | 0.19 | 0.59 | 0.70 | 0.23 | 0.60 | 0.56 |
| Jev mean top score per paragraph | 0.25 | 0.61 | 0.68 | 0.15 | 0.57 | 0.70 |
| owner line judge on the first paragraph | -0.16 | 0.47 | 0.47 | -0.05 | 0.49 | 0.40 |
| Claude as a plain editor, no examples | -0.20 | 0.41 | 0.41 | -0.13 | 0.44 | 0.34 |
| Claude with his votes and notes as examples | -0.04 | 0.48 | 0.49 | 0.03 | 0.51 | 0.39 |

On his line votes, the owner line judge (approve or reject) scores Spearman 0.13 on held-out and 0.11 on train.

The lint and Jev scores rise with his votes, but on 32 drafts they are not clearly above length. The Claude judges do not track him. The plain editor ranks against him: it gave +2 to drafts by chat models he voted down, and -2 to base model drafts he liked. That is the bias in [judge bias](../research/judge-bias.md).

The judge with examples saw every train draft outside the draft's own direction, with his vote and notes. On train we tried a prompt built from his complaints, one that treated a draft as material to build on with a like chance for ranking, one that warned against rewarding polish, and one with examples only. None got above Spearman 0.04 on train, so none ships.

The notes name faults on single lines (a competitor named, a wrong claim, the product plugged early), and the judge marks whole drafts down for them. His whole-draft votes forgive those lines when the draft has an idea he can build on.

On the base model's drafts in the first set, about 60% of the variance in his votes sits between drafts of the same direction.

## Next

A whole-draft judge needs more than notes on faults. On the next tree, try pairs of drafts from the same direction, judged in both orders like the [preference judge](preference.md), and his votes from more trees, so the examples cover the direction being judged.
