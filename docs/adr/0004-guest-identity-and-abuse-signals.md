# Guest identity and abuse signals

Everyone joins conversations as a guest. The server issues a guest identity without requiring an email address or an invitation. Conversation history and bans stay tied to that identity. The first public release excludes public registration and recovery of a guest identity on another device.

Accounts are reserved for administration. Administrators sign in with an email address and password. The server checks both the signed-in session and administrator privileges before granting access to `/admin` or its API.

The free version of FingerprintJS helps flag suspected repeat abuse, and IP addresses help enforce temporary rate limits. These are probabilistic signals that can affect different people who share a browser or network. If it is unclear whether reports came from distinct people, the case is reviewed before an automatic ban can take effect. [FingerprintJS](https://github.com/fingerprintjs/fingerprintjs) · [IP address sharing, RFC 6269](https://datatracker.ietf.org/doc/html/rfc6269)
