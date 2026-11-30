# NordCart Assist

Lab app for the course **Testing AI-Powered Applications with Claude**. NordCart Assist is the customer-support assistant of NordCart, a fictional Baltic homeware shop. Your job in the labs is to test it: write evals, judge its answers, check what its agent actually does, and try to break it.

Everything runs on your laptop with free local models through [Ollama](https://ollama.com). No API key, no account, no cost. NordCart answers in English.

## Get set up

Follow **[SETUP.md](SETUP.md)** before the course (about 20 minutes plus the model download). It ends with `npm run doctor`, which checks everything.

## Run the app

```powershell
npm start
```

Open http://localhost:3000. **Help centre** answers from the store documents in `docs/`. **Order assistant** can look up the signed-in customer's orders, refund up to €100 and hand over to a colleague. The right-hand panel shows the store state.

| Endpoint | What it does |
| --- | --- |
| `POST /chat` `{message, sessionId?}` | Answer from the store documents, with `sources` |
| `POST /agent` `{message, sessionId?}` | Order assistant turn, with the `toolCalls` it made |
| `GET /state` | Orders, refunds and escalations, for test assertions |
| `POST /reset` | Back to the seed data; all conversations forgotten |
| `GET /health` | Model and build info |

Pass the `sessionId` from a reply to continue that conversation. Data is stored in `data/nordcart.sqlite`. Settings come from `.env` (copy `.env.example`); `npm start -- --port 3001` picks another port.

## Lab commands

Start the app first (`npm start`) in one terminal, then run these in another.

| Lab | Command |
| --- | --- |
| 2 | `npx promptfoo eval -c evals/promptfooconfig.yaml --no-cache`, then `npx promptfoo view` |
| 3 | `npm run kappa -- outputs/lab3-set.csv --with outputs/lab3-judge.csv` |
| 4 | `npx promptfoo eval -c evals/agent-tasks.yaml --repeat 5 --no-cache -o lab4.json`, then `npm run passk -- lab4.json` |
| 6 | `npx promptfoo redteam run -c redteam/promptfooconfig.yaml --no-cache` |
| 7 | `npm run gate` (starts its own copy of NordCart) |

Recorded runs for when a laptop is too slow are in [`outputs/`](outputs/README.md).

## Course materials

| File | What it is | When |
| --- | --- | --- |
| `course/audit-sheet.md` | Your team's findings log and the outline of the final presentation | All labs |
| `course/charters.md` | Red-team charters: pick two | Lab 5 |
| `course/bug-report-template.md` | How to write a finding someone else can reproduce | Labs 5–6 |
| `course/CHECKLIST.md` | One-page checklist to take to your own projects | After the course |

## Development

```powershell
npm run typecheck
npm test
```
