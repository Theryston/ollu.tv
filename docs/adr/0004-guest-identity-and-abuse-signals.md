# Guest identity and abuse signals

Everyone joins conversations as a guest. The server issues a guest identity without requiring an email address or an invitation. Conversation history and bans stay tied to that identity. The first public release excludes public registration and recovery of a guest identity on another device.

Accounts are reserved for administration. Administrators sign in with an email address and password. The server checks both the signed-in session and administrator privileges before granting access to `/admin` or its API.

The free version of FingerprintJS helps flag suspected repeat abuse, and IP addresses help enforce temporary rate limits. These are probabilistic signals that can affect different people who share a browser or network. If it is unclear whether reports came from distinct people, the case is reviewed before an automatic ban can take effect. [FingerprintJS](https://github.com/fingerprintjs/fingerprintjs) · [IP address sharing, RFC 6269](https://datatracker.ietf.org/doc/html/rfc6269)

## Administrator access

The installation operator uses a local server command to create individual Administrator Accounts, reset passwords and disable Accounts. This includes the first Administrator. Keep the administrative session independent of the browser's Guest Identity.

Use separate HttpOnly cookies for a five-minute access JWT and a random refresh token. Check the current Account privileges and session in PostgreSQL on each request. Each successful refresh replaces the stored token digest atomically and invalidates the previous token pair. Refresh preserves the original sign-in time.

Sign-out ends the current session. Sessions expire after 30 minutes of inactivity or 12 hours from sign-in, whichever comes first. A password reset or Account deactivation immediately revokes all sessions for that Account. Verify denial on both the dashboard and direct API requests for Guests, expired or revoked sessions and Accounts without Administrator privileges.

## Fingerprint signals

Use FingerprintJS at Guest session opening as well as Search start. With a valid cookie, preserve the Guest Identity across fingerprint changes. A missing cookie allows same-browser recovery only with both a server-issued browser key from local storage and a matching fingerprint. Keep the derived binding in Redis for 30 days from its last observation. Replace the cookie on recovery and recheck access, including active Bans and Appeal eligibility. An invalid cookie still denies access.

Clearing all site data removes the browser key. Never merge historical Guest Identities, restore access with a fingerprint alone or use IP addresses as proof of identity.

At Search start, use the free FingerprintJS library. If collection fails or is blocked, record the signal as unavailable and allow the Guest to proceed. Store only an identifier derived per installation from the fingerprint and expire it after 30 days.

Flag possible repeat abuse across Guest Identities and possible overlap among reporters in the [Report queue](../product-overview.md#administrator-access-and-queue). A shared signal cannot establish identity, transfer a Ban or trigger one on its own. Keep each Report tied to the actual participants. Route uncertain reporter independence to review before any automatic Ban.

## Temporary IP limits

Use separate configurable limits per IP address. Start local testing with these values.

| Operation | Limit | Window |
| --- | ---: | --- |
| New Guest Identities | 20 | 10 minutes |
| Search starts | 60 | 1 minute |
| Failed Administrator sign-ins | 10 | 15 minutes |

When a limit is reached, indicate when the affected operation can resume. Preserve reconnections and ongoing Conversations. Verify that reaching one limit leaves the other operations available. For abuse prevention, use IP addresses only for these temporary limits. Origin estimation remains separate.
