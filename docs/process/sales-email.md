# Sales emails to people you know

`--mode message --page sales` checks an email to a customer or a lead who already knows you.

That covers the emails after the first calls: the security form is done, the trial can start, the contract waits for a signature, a thread went quiet. The reader was on the calls, knows the product and wants it. For a first email to a stranger, use `--mode ads`.

Models write these like a cold pitch. They tell the customer what the customer said, explain the value again, advise them on their own work and end on an open question about what happens now. Write it the way you'd write a colleague who is busy: what is done, one ask per person, stop. Everything in [messages](message-mode.md) applies too.

## Before you write

- **Read the thread and the call notes first.** List what they already told you. Never ask for it again.
- **List what is open.** For each open thing, write who on their side owns it and the one step that moves it. No name yet? Then the ask is "who on your team does this?".

## Draft

- **Say what is done in one line.** "The supplier form is in." No recap of how you got there.
- **Give each ask one name and one concrete step.** "Tom, who on your team can set up the scanners with us?" An open question is fine when it has a name on it and is about one thing.
- **Suggest the call yourself.** Say what it is for and give the link: "Shall we do 20 minutes this week to plan January? Pick a slot here". Don't ask "how would you like to proceed?".
- **Join questions that have one answer.** "Which depot are you and Priya starting with?" is one question. Don't ask for the depot, the person and the date in three.
- **Don't sell.** They already want it. Cut "that way you see the time it saves" and every line on what they will get.
- **Don't tell them what they said.** No "I keep thinking about our chat", no summary of the call, no praise for their project.
- **Ask, don't advise.** "I'd start with your smallest depot" tells them how to run their work. "Which depot goes first?" gets the same answer.
- **End the sentence at the ask.** Don't hang a reason on every request. When a reason helps, put it after the question as a short line of its own: "Then I can book the van".
- **Leave it uneven.** Commas where you would breathe, short lines next to longer ones, the greeting you always use. If every sentence has the same neat shape, it reads as written by a model.

## Swap the name

Could you send this email to another customer by changing the name and the company? Then it's spam. A good one names who does what, on which system, and what comes next.

## See one email before and after

Both are invented. Before:

> Hi Priya and Tom,
>
> I keep thinking about our chat on Tuesday: your drivers lose an hour a day on paper labels. The supplier form has been completed, and after sign-off I can support you with a smooth scanner rollout.
>
> While finance looks at it, I'd choose your busiest depot and begin with the scanners there, that way you see the time it saves within a week.
>
> How would you like to proceed from here?

After:

> Hey Priya, Tom,
>
> The supplier form is in, Lena filled in the last page this morning! Anything finance wants to know, I'm the one to ask.
>
> Shall we do 20 minutes this week to plan January? Pick a slot here: https://cal.example.com/sam
>
> Tom, who on your team can set up the scanners with us?
>
> And which depot are you and Priya starting with? Then I can book the van
>
> Cheers,
> Sam

## Check

```sh
inkling check email.md --mode message --page sales
```

Or put `page: sales` in the front matter. On top of the message checks, this page kind looks for sales writing:

- When `kept-thinking` or `pitch-denial` fails, cut the sentence. Both are stock sales phrases.
- When `no-news-follow-up`, `empty-call-ask` or a [judge question](../tools/judge.md#sales-email-questions) warns, reread the line as the customer, and cut it if it sells or advises. The questions are `told_back`, `talks_down`, `benefit_pitch` and `pitch_email`.

This page kind also drops checks that fail normal emails. `so-opener`, `weak_opening` and `weak_ending` don't run, two exclamation marks pass, and `modal_hedge` only warns.

A clean check doesn't mean the email is fine. The question on the whole email finds cold-pitch writing, but it [missed 3 of 4 follow-ups a sender rejected](../tools/judge.md#sales-email-questions). No check can see that the customer already answered the question you ask, or that a closing question leaves the whole plan to them.

## Reader test

Put `page: sales` in the readers file. Readers are warm, and each one says what they have to do now and what they would answer, word for word.

```yaml
page: sales
purpose: the form is in, plan the install, find who sets up the scanners, pick the first depot
personas:
  - id: it-lead
    view: full
    background: Tom, runs IT at the customer, was on both calls, wants the scanners and has two minutes.
  - id: operations
    view: full
    background: Priya, runs the depots, brought the supplier in and knows which depot could go first.
```

Readers are not enough here. In the case behind this page, simulated readers preferred a sales version that the sender then rejected. Show the draft to the person whose name is under it, and change it until they would have typed it.
