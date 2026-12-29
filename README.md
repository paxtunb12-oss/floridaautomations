# Florida State Roleplay Discord Bot

A modular Discord.js bot for Florida State Roleplay using Discord Components V2. It provides information, about, sessions, and support panels plus persistent private support tickets.

## Requirements

- Node.js 20 or newer
- A Discord application and bot
- Server Member Intent not required
- Bot permissions: View Channels, Send Messages, Manage Channels, Attach Files, Read Message History
- Enable the **Server Members Intent** in the Discord Developer Portal for join welcomes

## Setup

1. Install dependencies:

   ```powershell
   npm install
   ```

2. Copy `.env.example` to `.env` and configure it:

   ```powershell
   Copy-Item .env.example .env
   ```

3. Fill in at least `DISCORD_TOKEN`, `CLIENT_ID`, and `GUILD_ID`.

4. Add all remaining Discord IDs and links to `.env` or the centralized sections in `src/config.js`.

5. Invite the bot to the server with the permissions listed above.

6. Register slash commands and start the bot:

   ```powershell
   npm run register
   npm start
   ```

   `npm start` also registers guild commands automatically.

## Central Configuration

Edit `src/config.js` for community copy, links, ticket category IDs, staff role IDs, management role IDs, headers, department information, session values, ticket agreement wording, and leadership.

Leadership is intentionally blank. Do not add names or positions until configured locally.

Local included header assets:

- `assets/ocrp-information.png`
- `assets/ocrp-support.png`
- `assets/ocrp-assistance.png`
- `assets/ocrp-sessions.png`
- `assets/ocrp-server-status.png`

Set `HEADER_ABOUT_URL` or add an About Us asset and update `config.headers.about` when about artwork is available.

The Sessions panel fetches ER:LC player count, maximum capacity, queue length, and online staff count from the ER:LC v2 API on startup and when `/sessions` or `/refresh panel:sessions` is used. It also polls ER:LC join logs every 15 seconds and edits the existing Sessions message when a real in-game join or leave is detected. The join-log API is only used as a change signal; the live server endpoint supplies the displayed counts. Set `ERLC_API_KEY` in `.env`. API 429 responses activate a cooldown.

## Welcome Message

When a member joins, the bot posts a Components V2 welcome message to `WELCOME_CHANNEL_ID` (or the server's system channel if left blank). Set `INFORMATION_CHANNEL_ID` for the Information button and panel destination. The welcome and member-count emoji IDs are in `.env`.

On startup, the bot posts or refreshes each panel whose destination is configured with `INFORMATION_CHANNEL_ID`, `ABOUT_CHANNEL_ID`, `SESSIONS_CHANNEL_ID`, or `SUPPORT_CHANNEL_ID`. It updates the saved panel instead of posting duplicates on each restart.

## Commands

- `/information` - Post the Information panel
- `/about` - Post the About Us panel
- `/sessions` - Post the Sessions panel
- `/support` - Post the Support panel
- `/setup panel:<panel>` - Administrator panel posting
- `/ticket status` - Administrator ticket status
- `/ticket set-log-channel channel:<channel>` - Administrator transcript-log configuration
- `/refresh panel:<panel>` - Administrator panel refresh

## Tickets

Set `SUPPORT_CATEGORY_ID` to the shared ticket category, or use the per-type `TICKET_CATEGORY_*` IDs. General tickets notify the configured ticket staff role, falling back to management roles when none is set; community tickets notify management, and staff reports notify Internal Affairs. The support panel includes General Support, Community Support, and Staff Report.

The agreement flow requires all three buttons to be accepted before an inquiry modal appears. Tickets are private to the creator, configured staff roles, and the bot. Ticket data persists in `data/tickets.json`.

Every ticket includes close, claim, and transcript buttons. Closing a ticket writes a text transcript to `TICKET_LOG_CHANNEL_ID` before deleting the channel.
