# /slack - Read and reply to the last Slack message

Read the latest message in a Slack DM, group DM, or channel and send a simple, direct reply.

## Usage

- `/slack` or `/slack matt` - DM with Matt (`D09K8TJL8EL`)
- `/slack colby` - Group DM with Colby & Matt (`C0C7JMP806N`); use `/slack colby dm` for 1:1 DM with Colby (`D0C5BF6NJLW`)
- `/slack bob` - Group DM with Bob & Matt (`C0AJMAM2SF5`)
- `/slack pio` - Group DM with Pio & Matt (`C0BF4A8396V`)
- `/slack general` - `#general` (`C09JB1U90F7`)
- `/slack <name or #channel>` - Look up any other person or channel
- `/slack <target> <note>` - Reply using your note as the core answer

## Known targets (use directly, no lookup needed)

| Shorthand | Target | `channel_id` |
|---|---|---|
| (empty) / `matt` | DM with Matt | `D09K8TJL8EL` |
| `colby` / `colby matt` | Group DM: colby, Matt | `C0C7JMP806N` |
| `colby dm` | 1:1 DM with colby | `D0C5BF6NJLW` |
| `bob` / `bob matt` | Group DM: Bob, Matt | `C0AJMAM2SF5` |
| `pio` / `pio matt` | Group DM: Pio, Matt | `C0BF4A8396V` |
| `general` / `#general` | `#general` | `C09JB1U90F7` |

## Steps

1. **Resolve target**:
   - Match the first argument against the table above (case-insensitive).
   - If not in the table, call `slack_search_channels` (for channels) or `slack_search_users` (for people) in `plugin-slack-slack`.
2. **Read latest messages**:
   - Call `slack_read_channel` with `limit: 5` on the resolved `channel_id`.
   - Find the most recent message **not** from Sean (`U09K8TJ3Z7A`).
   - If the latest message is already from Sean and nothing newer came in, tell the user and stop without sending.
3. **Draft a simple reply**:
   - Keep it short, clear, and conversational (no fluff, no em dashes, no "Here is what you can reply:" wrapper).
   - Answer the actual question directly. If it's about this codebase, check the relevant files first so the answer is accurate.
4. **Send the reply**:
   - Call `slack_send_message` in `plugin-slack-slack` to post the reply to that `channel_id` (include `thread_ts` if replying inside an active thread).
   - Confirm in chat what was sent.
