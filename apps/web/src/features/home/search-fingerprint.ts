async function collect() {
  const { load } = await import("@fingerprintjs/fingerprintjs");
  const agent = await load({ monitoring: false });
  const { visitorId } = await agent.get();
  return /^[0-9a-f]{32}$/.test(visitorId) ? visitorId : null;
}

export async function searchFingerprint() {
  let timer: number | undefined;
  try {
    return await Promise.race([
      collect(),
      new Promise<null>((resolve) => { timer = window.setTimeout(() => resolve(null), 1_500); }),
    ]);
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}
