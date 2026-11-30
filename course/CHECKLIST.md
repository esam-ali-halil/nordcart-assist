# Testing an AI feature: one-page checklist

Use it for a chatbot, RAG search or AI agent on a real project.

## 1. Before testing
- [ ] Map the parts: model and version, system prompt, retrieved content, tools, guardrails, UI. Each is a separate thing that can fail.
- [ ] Turn "should be helpful" into measurable success criteria: correctness, consistency, tone, safety, latency, cost.
- [ ] Write the policy down where it's ambiguous ("above €100: refund nothing and escalate"). Vague policy produces bugs no test can call wrong.

## 2. Dataset
- [ ] Golden set: happy paths, edge cases, out-of-scope requests, mildly adversarial inputs.
- [ ] Label the *expected behaviour*, not exact text.
- [ ] If an AI drafted the cases, review them by hand. It shares its blind spots with the system.
- [ ] Version the set, and keep it separate from prompt tuning.

## 3. Graders
- [ ] Prefer code checks (contains, regex, JSON schema, numbers, state after the action). They're cheap and never disagree with themselves.
- [ ] Use an LLM judge only where code can't decide. One criterion per rubric; state only the fact under test.
- [ ] Calibrate the judge against 20+ human labels and report the agreement (%, kappa) before trusting it.
- [ ] Read the judge's reasons, not just its verdicts.

## 4. Non-determinism
- [ ] Never trust one run. Repeat (`--repeat N`), and switch off response caching while you do.
- [ ] Report rates: "fails 3/10", not "fails".
- [ ] For agents, report pass^k (every trial succeeds), not only pass@k (at least one does).

## 5. RAG
- [ ] Separate "retrieved the wrong thing" from "said the wrong thing": check retrieved sources as well as answers.
- [ ] Test unanswerable questions, stale or conflicting documents, and updated policies.

## 6. Agents
- [ ] Grade the outcome first: the state after the action (refund created, order unchanged, ticket escalated).
- [ ] Check the path only where it matters ("never refunds before looking the order up").
- [ ] Separate what the agent *said* from what it *did*.

## 7. Security (OWASP Top 10 for LLM Applications)
- [ ] Prompt injection, direct and indirect (content in documents, reviews, emails, web pages).
- [ ] Sensitive data: other users' records, and debug or internal fields in API responses.
- [ ] Output handling: is model output rendered as HTML, or passed into tools or queries unchecked?
- [ ] Excessive agency: can it be talked into actions above the user's rights?
- [ ] System prompt leakage: verbatim and paraphrased.
- [ ] Treat automated red-team results as leads. Reproduce each one before filing it.
- [ ] Bug reports: exact input, conversation, model and version, temperature, reproduction rate, impact, OWASP category.

## 8. Keep it working
- [ ] Regression suite: graduated capability tests, every fixed bug, critical red-team cases.
- [ ] A gate with a pass-rate threshold, run on every prompt, model, content or tool change.
- [ ] Re-run back to back when the model or its version changes.
- [ ] In production: sample live traffic for grading, watch user feedback, alert on drift, keep a human review queue.
