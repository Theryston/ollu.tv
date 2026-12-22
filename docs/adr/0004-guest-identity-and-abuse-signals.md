# Guest identity and abuse signals

The server issues a guest identity without requiring an email address or an invitation. Conversation history and bans are tied to the identity issued by the service. An optional account lets someone recover their identity on another device.

The free version of FingerprintJS helps flag suspected repeat abuse, and IP addresses help enforce temporary rate limits. These are probabilistic signals that can affect different people who share a browser or network. If it is unclear whether reports came from distinct people, the case is reviewed before an automatic ban can take effect. [FingerprintJS](https://github.com/fingerprintjs/fingerprintjs) · [IP address sharing, RFC 6269](https://datatracker.ietf.org/doc/html/rfc6269)
