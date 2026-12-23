# Progressive bans with review

## Manual decisions

An Administrator can act on the first Report or select a Guest directly. A manual Ban ends at a chosen future date and time or lasts indefinitely. The service records the decision and changes access in one transaction. Each entry preserves the Guest Identity, Administrator, reason, timestamp and applicable expiry. A stale decision cannot override a later one.

A Ban applies across all Country Rooms and Modes, including ongoing matchmaking. A timed Ban expires automatically. Administrators can end a Ban immediately in two ways. Both require a reason and preserve the decision history.

| Action | Meaning | Effect on planned escalation |
| --- | --- | --- |
| **Remove ban** (Early Unban) | Restore access early | Keep the Ban in the count |
| **Reverse ban** (Ban Reversal) | Correct a mistake | Exclude the Ban from the count |

## Appeals

On desktop and mobile, check access on **Start chatting** before entering Search. A banned Guest stays on the homepage and sees the local expiry date and time or an indefinite duration. The dialog accepts an Appeal directly, with an optional note of up to 600 characters.

The server verifies the Guest Identity and current Ban on submission. Concurrent submissions and retries produce one request per Ban. Reject a stale request if the Ban ended or changed. Show the existing receipt on subsequent visits. Submitting an Appeal leaves the Ban in effect.

Administrators open **Appeals** to see active Bans with requests, oldest request first. Each row links to the visitor profile, where the Administrator can inspect Reports, review [Conversation History](0002-conversation-history-for-moderation.md) and manage the Ban. Expiry, Early Unban or Ban Reversal removes the request from the queue. A new Ban allows a new Appeal.

## Planned automatic escalation

Three valid reports linked to conversations, submitted by distinct people against the same participant within 30 days, trigger an automatic ban that the administrator can review. The threshold reduces the impact of an isolated report, while administrative intervention allows a prompt response to a serious violation.

Automatic Bans count toward escalation as soon as they are issued. The first automatic Ban lasts 24 hours, the second seven days and the third indefinitely. Each new automatic Ban requires three new eligible Reports. Administrators can review and lift these Bans using the same decision history.
