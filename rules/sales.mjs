// Emails to a customer or a lead who already knows you (--mode message --page sales, docs/process/sales-email.md).
// Fixed phrases only; the meaning-level checks are Jev's sales questions (docs/tools/judge.md#sales-email-questions).
const at = { modes: ["message"], pages: ["sales"] };
// The call, the chat, or something the reader said; not "the meeting room" or "the call center".
const TALK = String.raw`(?:(?:our|the|your|last|yesterday['’]s|today['’]s) (?:\w+ )?(?:call|chat|conversation|meeting|demo|talk)\b(?! (?:rooms?|cent(?:er|re)s?|lists?|agenda|invites?))|(?:what |something )?you (?:said|told|mentioned|explained|described|shared)\b|your (?:point|story|remark|comment|words)\b)`;
const mail = (text) => `---\npage: sales\n---\n\n${text}`;

export default [
  {
    id: "kept-thinking",
    ...at,
    pattern: new RegExp(
      String.raw`\bI(?:['’]ve| have)? (?:keep|kept|been) (?:thinking|coming back)(?: a lot| back| again)? (?:about|of|on|over|to) ${TALK}|${TALK}(?:[^.!?\n]|\n(?!\n)){0,80}\b(?:(?:got|had) me thinking|(?:stuck|stayed) with me)\b`,
      "i",
    ),
    message: "\"I keep thinking about our chat\": stock warmth in front of a pitch. The reader said it, so they know it.",
    fix: "Cut the sentence. Start with what is done or with what you need.",
    source: "founder review, 2026-12-28",
    examples: {
      fail: [mail("I keep thinking about our chat on Tuesday."), mail("Your point about returns got me thinking."), mail("Your story about the night shift stayed with me.")],
      pass: [mail("I have been thinking about the rack, we need a second one."), mail("I've been thinking about the meeting room, it needs a second screen."), mail("The noise in the server room got me thinking, is the fan broken?"), mail("I think Tuesday works, let me ask Dana."), mail("I thought the file had two tabs, can you check?")],
    },
  },
  {
    id: "pitch-denial",
    ...at,
    pattern: /\bnot (?:pitching|selling (?:you )?anything|a (?:sales )?pitch)\b|\bno (?:sales )?pitch\b|\bno strings\b|\bnot (?:going|trying) to sell\b|\bI(?:['’]ll| will) be brief\b/i,
    message: "Saying it is not a pitch. Only a pitch needs to say so.",
    fix: "Cut it and say what you need.",
    source: "founder review, 2026-12-28",
    examples: {
      fail: [mail("Not pitching anything, only curious how you do it."), mail("I'll be brief."), mail("One free audit, no strings attached.")],
      pass: [mail("The price is not in the file yet, I'll add it today."), mail("No rush on the invoice, next week is fine.")],
    },
  },
  {
    id: "no-news-follow-up",
    severity: "warning",
    ...at,
    pattern: /\b(?:just|wanted to|quickly) (?:bump|circle back|check in|touch base|follow up)\b|(?<!\bfor )\b(?:bumping|circling back|checking in|touching base|just following up|following up on my (?:last|previous|earlier))\b(?! (?:from|with) the)|\b(?:got|gets?|been) buried\b|\b(?:last|final) nudge\b|\bdid you (?:get|have) a chance\b/i,
    message: "A follow-up about the follow-up. It gives the reader no reason to answer today.",
    fix: "Write the open question itself, to one named person: \"Dana, can you send the signed form?\".",
    source: "founder review, 2026-12-28",
    examples: {
      fail: [mail("Just following up on my last message."), mail("Bumping this, it may have got buried."), mail("Did you get a chance to look at it?"), mail("I wanted to check in on the trial.")],
      pass: [mail("Thanks for following up!"), mail("Dana, can you send the signed form? We need it before Friday."), mail("Following up on the call, here is the install guide.")],
    },
  },
  {
    id: "empty-call-ask",
    severity: "warning",
    ...at,
    pattern: /\bworth (?:a |an )?(?:quick |short |brief )*(?:chat|call|talk|look|try|exploring|conversation)\b|\bopen to (?:a |an )?(?:quick |short |brief )*(?:chat|call|conversation|intro|learn(?:ing)? more|connect(?:ing)?|exploring)\b/i,
    message: "A call ask with nothing in it: no subject and no link, so the reader has to work out why.",
    fix: "Say what the call decides and give the link or the time: \"Shall we do 20 minutes to plan the install? Pick a slot here: ...\".",
    source: "founder review, 2026-12-28",
    examples: {
      fail: [mail("Worth a quick chat?"), mail("Are you open to a short call?"), mail("Are you open to learning more?")],
      pass: [mail("Shall we do 20 minutes on the install plan? Pick a slot here: https://cal.example.com/sam"), mail("The door on the north side is open to visitors.")],
    },
  },
];
