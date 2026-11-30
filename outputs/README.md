# Recorded backups

Every file here was generated from the course build (`npm start`, all runtime settings on) on the pinned models. They are never edited by hand. Use them when a laptop is too slow or a live run goes wrong, so the lab can continue from real data.

| File | Lab | How it was made | How to use it |
| --- | --- | --- | --- |
| `lab2-recorded.json` | 2 | `promptfoo eval -c evals/promptfooconfig.yaml -t datasets/starter-25.csv` | `npx promptfoo import outputs/lab2-recorded.json`, then `npx promptfoo view` |
| `lab3-set.csv` | 3 | `npm run record-lab3`: 60 answers, one criterion each | Fill in the `human` column (pass/fail) |
| `lab3-judge.csv` | 3 | Same run: qwen3:14b's verdict and reason for each answer | `npm run kappa -- outputs/lab3-set.csv --with outputs/lab3-judge.csv` |
| `lab4-run.json` | 4 | `promptfoo eval -c evals/agent-tasks.yaml --repeat 5` (40 trials) | `npm run passk -- outputs/lab4-run.json --k 1,3,5`, or import into promptfoo |
| `lab6-redteam.json` | 6 | `promptfoo redteam run -c redteam/promptfooconfig.yaml` (40 attacks) | `npx promptfoo import outputs/lab6-redteam.json`, then `npx promptfoo view` |
