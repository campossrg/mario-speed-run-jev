// Local stand-in for an AI service: same input every time, no network.
function chooseAction({ grounded, distanceToGap }) {
  return grounded && distanceToGap === 1 ? "jump_right" : "run_right";
}

export function requestMockDecision(observation, { signal, latencyMs = 90, timeoutMs = 350 } = {}) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();

    const reply = setTimeout(() => {
      cleanup();
      resolve({ kind: "answer", action: chooseAction(observation) });
    }, latencyMs);
    const deadline = setTimeout(() => {
      cleanup();
      resolve({ kind: "timeout" });
    }, timeoutMs);

    function cleanup() {
      clearTimeout(reply);
      clearTimeout(deadline);
      signal?.removeEventListener("abort", abort);
    }

    function abort() {
      cleanup();
      reject(signal.reason);
    }

    signal?.addEventListener("abort", abort, { once: true });
  });
}

export async function requestJevDecision(observation, { signal, runId, strategy, course }) {
  const deadline = AbortSignal.timeout(5000);
  let response;
  try {
    response = await fetch("/api/jev/decision", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ runId, observation, strategy, course }),
      signal: AbortSignal.any([signal, deadline]),
    });
  } catch (error) {
    if (deadline.aborted && !signal.aborted) return { kind: "timeout" };
    throw error;
  }

  const result = await response.json();
  if (response.ok && result.kind === "answer") return result;
  if (result.error === "timeout") return { kind: "timeout" };
  if (result.error === "missing_key") {
    return { kind: "error", message: "Set TYPESAFE_API_KEY in the server terminal and restart the server." };
  }
  if (result.error === "request_limit") {
    return { kind: "error", message: "Request limit reached. Restart the run or wait a minute." };
  }
  if (result.error === "invalid_answer") {
    return { kind: "error", message: "Jev returned an invalid action." };
  }
  return { kind: "error", message: "Jev request failed. Check your API access and try again." };
}
