# Setting up for the course

Do this before the course. It takes about 20 minutes, plus the model download (about 12 GB), which can run in the background. Everything is free and stays on your laptop.

At the end, `npm run doctor` checks it all. If anything stays red, send the file `doctor-report.txt` to your trainer.

## 1. Check your laptop

- **16 GB of RAM** at least (32 GB is more comfortable).
- **About 15 GB of free disk** (the two models take about 12 GB).
- Any recent 4+ core CPU. A graphics card makes the models faster but is not needed.
- Windows 10/11, macOS or Linux.

## 2. Install Node.js 22 and Git

You need **Node.js 22.22 or newer** (the Node 22 line).

**Windows** (PowerShell):

```powershell
winget install --id OpenJS.NodeJS.22 -e
winget install --id Git.Git -e
```

Already have Node 22? Update it: `winget upgrade --id OpenJS.NodeJS.22 -e`. Close and reopen the terminal afterwards.

**macOS**: `brew install node@22 git`. **Linux**: Node 22 from [nodejs.org](https://nodejs.org) or nvm, and Git from your package manager.

Check: `node --version` shows `v22.22` or higher.

## 3. Install Ollama and pull the two models

Install Ollama from [ollama.com/download](https://ollama.com/download) and start it (on Windows it runs in the system tray). Then pull the models. Start this early, it is the long part:

```powershell
ollama pull qwen3:4b-instruct-2507-q4_K_M
ollama pull qwen3:14b
```

The first (2.5 GB) is NordCart's model. The second (9.3 GB) is the judge and red-team attacker in the labs.

## 4. Make your own copy of the lab repository

You need a free GitHub account. Open the lab repository from the course email, click **Use this template → Create a new repository**, and make it **Public** (public repositories get GitHub Actions for free). Then clone your copy:

```powershell
git clone https://github.com/YOUR-NAME/nordcart-assist.git
cd nordcart-assist
```

## 5. Install the project

```powershell
npm install
Copy-Item .env.example .env
```

On macOS/Linux: `cp .env.example .env`. The `.env` file keeps the eval tool fully local (no telemetry, no sharing, no online attack generation).

## 6. Try the app

```powershell
npm start
```

Open http://localhost:3000 and ask the Help centre something, for example "How much is delivery to a parcel locker?". The first answer can take a while on a laptop without a graphics card while the model loads. Stop the app with Ctrl+C.

## 7. Check that GitHub Actions runs on your copy

Lab 7 uses GitHub Actions. Push one commit to start the `hello` workflow:

```powershell
git commit --allow-empty -m "Hello CI"
git push
```

On GitHub, open your repository's **Actions** tab: the `hello` run should turn green within a few minutes.

## 8. Run the setup check

```powershell
npm run doctor
```

It checks Node, Git, your memory and disk, Ollama and both models (with a test question each), runs one real question through NordCart, and looks for your green `hello` run. It ends with **READY** or a list of things to fix, and saves `doctor-report.txt`.

## If something goes wrong

| Problem | Fix |
| --- | --- |
| `node` is not found, or the version is below 22.22 | Install or update Node 22 (step 2), then close and reopen the terminal |
| `npm install` fails with an engine error | Same: Node is too old |
| Doctor says Ollama is not reachable | Start the Ollama app; on Windows check the system tray |
| Doctor says a model is not installed | Run the `ollama pull` command from step 3 again |
| Answers take more than a minute | Normal for the first answer without a graphics card. Close other heavy apps (browsers with many tabs, video calls) |
| The `hello` run is red | Click it on GitHub, open the failing step and send a screenshot to your trainer |
| Doctor cannot see your repository | Make your copy public (Settings → General → Danger Zone → Change visibility) |
