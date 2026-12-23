# Progressive bans with review

## Manual decisions

An Administrator can act on the first Report or select a Guest directly. A manual Ban ends at a chosen future date and time or lasts indefinitely. The service records the decision and changes access in one transaction. Each entry preserves the Guest Identity, Administrator, reason, timestamp and applicable expiry. A stale decision cannot override a later one.

A Ban applies across all Country Rooms and Modes. A Guest who chooses **Start chatting** sees the local expiry or an indefinite duration. The Guest may submit one Appeal per active Ban from this dialog. The server binds the request to the Guest Identity and the current Ban. Administrators review the visitor profile from the Appeals queue. Only requests for active Bans appear there. A timed Ban expires without administrative intervention. A Ban Reversal corrects an error and removes the Ban from the escalation count. An Early Unban restores access while retaining the Ban in that count.

## Planned automatic escalation

Three valid reports linked to conversations, submitted by distinct people against the same participant within 30 days, trigger an automatic ban that the administrator can review. The threshold reduces the impact of an isolated report, while administrative intervention allows a prompt response to a serious violation.

Automatic Bans count toward escalation as soon as they are issued. The first automatic Ban lasts 24 hours, the second seven days and the third indefinitely. Each new automatic Ban requires three new eligible Reports. Administrators can review and lift these Bans using the same decision history.
