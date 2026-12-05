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
