import { test as base } from "@playwright/test";
import { withRecorder } from "../../api/test/recorded-call";

// Automatic fixtures start before the default context opens and finish after
// it closes. Keep the wait for the recorder outside the journey's timeout.
export const callTest = base.extend<{ recorder: void }>({
  recorder: [async ({}, use) => withRecorder(use), { auto: true, timeout: 320_000 }],
});
