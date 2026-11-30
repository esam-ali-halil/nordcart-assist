// Ollama keeps a model in memory for 5 minutes after its last request. On a
// GPU that leaves video memory full and the desktop sluggish after a script
// finishes, so the scripts unload the models they used when they are done.

export async function unloadModels(models: string[], baseUrl = process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434'): Promise<void> {
  const url = `${baseUrl.replace(/\/$/, '')}/api/generate`;
  await Promise.all(
    [...new Set(models)].map((model) =>
      fetch(url, { method: 'POST', body: JSON.stringify({ model, keep_alive: 0 }), signal: AbortSignal.timeout(30_000) }).catch(() => undefined),
    ),
  );
}
