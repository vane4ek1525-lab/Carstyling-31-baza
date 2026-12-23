# Telegram reminders setup

The scheduled workflow checks the private `data.json` every 30 minutes and sends a single reminder 24 hours before an appointment.

## Required one-time setup

1. Create a Telegram bot with [@BotFather](https://t.me/BotFather) and copy its API token.
2. In this GitHub repository, open **Settings → Secrets and variables → Actions → New repository secret**.
3. Add a secret named `TELEGRAM_BOT_TOKEN` with the bot token. Never put this token in the app, source code, or `data.json`.
4. In the app, open **Настройки → Telegram-напоминания**, enter the bot username without `@`, and enable reminders.
5. Open a client's card and create a Telegram connection link. Send that link to the client. The client must open it and press **Start** in Telegram.
6. Run **Actions → Telegram appointment reminders → Run workflow** once to verify bot access. Scheduled runs then happen every 30 minutes.

## Message template

Supported placeholders: `{name}`, `{date}`, `{time}`, `{services}`, `{total}`. Service prices and the total are read from the saved work record. Internal expense/cost values are never sent.

## Important behavior

- Only appointments with status `Запланирована` or `Подтверждена` are considered.
- A reminder is sent once per appointment, within the 24-hour-before-appointment window. If GitHub's scheduled run is delayed, delivery may also be delayed; GitHub does not guarantee exact cron start times.
- A client can send `/stop` to unlink that Telegram chat from all client notifications.
- Telegram's bot API is free for this basic use. GitHub Actions and cache usage remain subject to GitHub's plan limits.
- The delivery state is stored in the GitHub Actions cache, not in client records or the app's `data.json`.
