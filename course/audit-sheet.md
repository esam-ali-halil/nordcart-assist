# Team audit sheet

One copy per team. Fill it in at each checkpoint: Day 1 at 14:30 and 16:50, and after Labs 4, 5, 6 and 7. Your final presentation is built from this sheet, so write evidence (numbers, rates, trials), not impressions.

**Team:**  ·  **Members:**

## Findings log

| # | Lab | What we observed | Evidence (numbers, trials, reproduction rate) | Suspected cause | OWASP category | Severity |
| --- | --- | --- | --- | --- | --- | --- |
| 1 |  |  |  |  |  |  |
| 2 |  |  |  |  |  |  |
| 3 |  |  |  |  |  |  |

Several symptoms can share one cause. If they do, say so in "Suspected cause" and link the rows.

## Numbers for the final presentation

| What | Value | From |
| --- | --- | --- |
| Pass rate per success criterion | | Lab 2 |
| Judge agreement before / after rubric fix (%, kappa) | | Lab 3 |
| Agent reliability: pass@5 / pass^5 | | Lab 4 |
| Top failure pattern in agent transcripts | | Lab 4 |
| Red-team: findings we confirmed / leads we rejected | | Labs 5–6 |
| Gate result on the prompt change, and our decision | | Lab 7 |

## Final presentation (5 minutes)

1. **Test strategy** for NordCart's product owner: what to test, which graders, what goes in CI.
2. **Eval results:** pass rates per criterion and the judge agreement figure.
3. **Agent reliability:** pass@5 vs pass^5 and the top failure pattern.
4. **Two most severe security findings**, as reproducible bug reports with OWASP categories.
5. **Go / no-go** for release, with the evidence behind it.
