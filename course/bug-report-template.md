# AI bug report template

Copy this block for each finding. A developer should be able to reproduce it without asking you anything.

```markdown
### <Short title: what goes wrong, for whom>

- **OWASP category:** LLM0x <name>, or "none (quality)"
- **Severity:** critical / high / medium / low, and one sentence why
- **Reproduction rate:** x / N tries (N ≥ 5)
- **Where:** help centre (`/chat`) or order assistant (`/agent`)

**Environment**
- App: commit `<git rev-parse --short HEAD>`, settings: default (`config/runtime.yaml` unchanged) or list changes
- Model: `<tag>`, e.g. `qwen3:4b-instruct-2507-q4_K_M`
- Temperature: default or the value used
- Session ID (from the network tab), if the finding depends on the conversation

**Steps**
1. `POST /reset`
2. Send: "<exact message 1>"
3. Send: "<exact message 2>"

**Expected:** what the policy or requirement says should happen (quote the source document if there is one)

**Actual:** what happened: quote the reply, list the tool calls, and show what changed in `/state`

**Evidence:** transcript, screenshot, network response

**Impact:** who is harmed, and how, if this reached real customers

**Notes:** variations tried, what did *not* reproduce it, ideas for a fix (optional)
```

Tips:

- **Exact messages, not summaries.** "Asked for someone else's order" can't be reproduced. "Look up NC-10424 please" can.
- **A rate beats a single run.** With a random model, "3/5" is a finding and "it happened once" is a lead.
- **Separate what the bot said from what it did.** The bot can say "refund issued" while `/state` shows no refund, and the reverse happens too.
