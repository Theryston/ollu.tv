# Complete conversation history for moderation

Each one-to-one conversation has a complete history. Voice calls record both participants' audio. Video calls record both participants' audio and video. All three modes retain text messages. This lets the administrator review what happened before a report and consult previous conversations involving accounts or guests. Reporting an active conversation ends the match and links its history to the report.

Recordings are stored in S3, configured through environment variables. The final video file must be compressed in HD. The product preference is to retain the history without automatic expiration and disclose recording in the terms of use. Applying this preference to real data depends on validating transparency, lawful basis, retention, deletion, and recording requirements in the jurisdictions served.

The administrator can replay any conversation in the history. Each access is logged automatically with the administrator, conversation, and timestamp. Recipients can open view-once photos and videos once. The administrator can reopen them in the dashboard, where they remain labeled as view-once. The product preference is to disclose this administrative access in the terms of use.
