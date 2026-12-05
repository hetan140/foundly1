const circuit = new Map<string, number>();
export async function post(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  reserve: () => Promise<void>,
  model: string,
) {
  if ((circuit.get(model) || 0) > Date.now())
    throw Error("Provider cooling down");
  for (let attempt = 0; attempt < 2; attempt++) {
    await reserve();
    let r: Response;
    try {
      r = await fetch(url, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
      });
    } catch (e) {
      if (!attempt) {
        await new Promise((resolve) => setTimeout(resolve, 300 * 2 ** attempt));
        continue;
      }
      circuit.set(model, Date.now() + 60000);
      throw Error(
        e instanceof Error && ["TimeoutError", "AbortError"].includes(e.name)
          ? "Provider timeout"
          : "Provider network failure",
      );
    }
    if (r.ok) return await r.json();
    if (r.status >= 500 && !attempt) {
      await new Promise((resolve) => setTimeout(resolve, 300));
      continue;
    }
    circuit.set(
      model,
      Date.now() + ([400, 401, 403, 404].includes(r.status) ? 3600000 : 60000),
    );
    throw Error("Provider HTTP " + r.status);
  }
}
