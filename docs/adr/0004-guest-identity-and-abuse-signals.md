# Guest identity and abuse signals

Everyone joins conversations as a guest. The server issues a guest identity without requiring an email address or an invitation. Conversation history and bans stay tied to that identity. The first public release excludes public registration and recovery of a guest identity on another device.

Accounts are reserved for administration. Administrators sign in with an email address and password. The server checks both the signed-in session and administrator privileges before granting access to `/admin` or its API.

The free version of FingerprintJS helps flag suspected repeat abuse, and IP addresses help enforce temporary rate limits. These are probabilistic signals that can affect different people who share a browser or network. If it is unclear whether reports came from distinct people, the case is reviewed before an automatic ban can take effect. [FingerprintJS](https://github.com/fingerprintjs/fingerprintjs) · [IP address sharing, RFC 6269](https://datatracker.ietf.org/doc/html/rfc6269)

## Administrator access

The installation operator uses a local server command to create individual Administrator Accounts, reset passwords and disable Accounts. This includes the first Administrator. Keep the administrative session independent of the browser's Guest Identity.

Use separate HttpOnly cookies for a five-minute access JWT and a random refresh token. Check the current Account privileges and session in PostgreSQL on each request. Each successful refresh replaces the stored token digest atomically and invalidates the previous token pair. Refresh preserves the original sign-in time.

Sign-out ends the current session. Sessions expire after 30 minutes of inactivity or 12 hours from sign-in, whichever comes first. A password reset or Account deactivation immediately revokes all sessions for that Account. Verify denial on both the dashboard and direct API requests for Guests, expired or revoked sessions and Accounts without Administrator privileges.

## Same-browser recovery

The visitor directory uses the server-issued Guest UUID. The browser sends the HttpOnly Guest cookie with each session request. When available, it also sends the FingerprintJS result and the browser key saved in local storage. The server decides which identity to use before creating a visitor.

| Session evidence | Server behavior |
| --- | --- |
| Valid cookie | Keep the same Guest, even if the fingerprint changed or collection failed. Associate an available fingerprint with the current browser key. |
| Missing cookie, matching key and fingerprint within the retention window | Replace the cookie on the existing Guest and recheck access. A successful recovery rotates the browser key. |
| Missing cookie and no matching binding | Apply the new Guest IP limit and issue a fresh identity. This includes clearing all site data or returning without a usable fingerprint. |
| Invalid cookie or archived Guest | Deny access. Only a missing cookie starts recognition. |
| Active Ban on the original or recovered Guest | Deny entry and allow an [Appeal](0003-progressive-bans-with-review.md#appeals) for that Ban. |

Recovery preserves the UUID, age confirmation, Conversation History, Reports, pair exclusions, Bans and Appeals. The server replaces the stored cookie digest only if it still matches the previous one. A stale recovery cannot overwrite a newer cookie or create a second Guest. [Cross-instance checks](../../apps/api/test/guest-recognition.test.ts) cover recovery and rejection.

Keep the derived association in Redis for 30 days after its last successful binding. The browser key alone cannot restore a Guest. Clearing local storage removes the key, while clearing Redis removes recognition data for the installation. Neither action deletes the PostgreSQL history. Do not merge existing profiles or use an IP address to establish identity.

## Fingerprint signals

Search and **Next** use the free FingerprintJS library for moderation signals. If collection fails or is blocked, record the signal as unavailable and allow the Guest to proceed. Store only an identifier derived per installation from the fingerprint and expire each observation after 30 days.

Flag possible repeat abuse across Guest Identities and possible overlap among reporters in the [Report queue](../product-overview.md#administrator-access-and-queue). A shared signal cannot establish identity, transfer a Ban or trigger one on its own. Keep each Report tied to the actual participants. Hold Reports with missing or overlapping reporter signals for [review before automatic escalation](0003-progressive-bans-with-review.md#automatic-escalation).

## Temporary IP limits

Use separate configurable limits per IP address. Start local testing with these values.

| Operation | Limit | Window |
| --- | ---: | --- |
| New Guest Identities | 20 | 10 minutes |
| Search starts | 60 | 1 minute |
| Failed Administrator sign-ins | 10 | 15 minutes |

When a limit is reached, indicate when the affected operation can resume. Preserve reconnections and ongoing Conversations. Verify that reaching one limit leaves the other operations available. For abuse prevention, use IP addresses only for these temporary limits. Origin estimation remains separate.
