# Progressive bans with review

## Manual decisions

An Administrator can act on the first Report or select a Guest directly. A manual Ban ends at a chosen future date and time or lasts indefinitely. The service records the decision and changes access in one transaction. Each entry preserves the Guest Identity, Administrator, reason, timestamp and applicable expiry. A stale decision cannot override a later one.

A Ban applies across all Country Rooms and Modes, including ongoing matchmaking. A timed Ban expires automatically. Administrators can end a Ban immediately in two ways. Both require a reason and preserve the decision history.

| Action | Meaning | Effect on automatic escalation |
| --- | --- | --- |
| **Remove ban** (Early Unban) | Restore access early | Keep the Ban in the count |
| **Reverse ban** (Ban Reversal) | Correct a mistake | Exclude the Ban from the count |

## Appeals

On desktop and mobile, check access on **Start chatting** before entering Search. A banned Guest stays on the homepage and sees the local expiry date and time or an indefinite duration. The dialog accepts an Appeal directly, with an optional note of up to 600 characters.

The server verifies the Guest Identity and current Ban on submission. Concurrent submissions and retries produce one request per Ban. Reject a stale request if the Ban ended or changed. Show the existing receipt on subsequent visits. Submitting an Appeal leaves the Ban in effect.

Administrators open **Appeals** to see active Bans with requests, oldest request first. Each row links to the visitor profile, where the Administrator can inspect Reports, review [Conversation History](0002-conversation-history-for-moderation.md) and manage the Ban. Expiry, Early Unban or Ban Reversal removes the request from the queue. A new Ban allows a new Appeal.

## Automatic escalation

An accepted Report is eligible without content approval. Count at most one Report per reporting Guest Identity against the same Guest within a rolling 30-day window. Use the time the server accepted the Report. A retry preserves the original timestamp. Archived Reports and Reports at least 720 hours old are ineligible.

Before counting, compare active Search fingerprints among reporters for this visitor. Hold Reports with missing or overlapping signals for Administrator review. A signal lookup failure also puts a Report on hold. Once held, a Report stays pending even if the signal later changes or expires. Existing Reports from before migration 0023 start on hold. Moderation signals alone never transfer a Ban between identities.

Administrators can confirm that a reporter is distinct, exclude the Report from escalation or leave the case pending. Record who decided and when. Confirmation preserves the original deadline and cannot make one Guest Identity count twice. Exclusion leaves the Report, the Conversation and the 24-hour pair separation intact.

The third eligible distinct reporter triggers a global Ban in the same transaction as the Report or review decision. Serialize decisions for the same Guest across workers. Link the three Reports and record the level in Ban history. Close the entire round, including duplicate and pending Reports. Reports submitted during an active Ban remain available for review without stacking penalties. Each subsequent automatic Ban requires three new eligible Reports.

| Prior automatic Bans still counted | Duration |
| --- | --- |
| 0 | 24 hours |
| 1 | 7 days |
| 2 or more | Indefinite |

Only automatic Bans advance this sequence. Expiry and Early Unban retain the step. Ban Reversal removes that step while keeping the round closed. Manual Bans and their removal never change the automatic level. Administrators can review, lift or reverse an automatic Ban through the same visitor profile used for manual decisions.
