# Telegram reminders setup

The scheduled workflow checks the app's private data repository every 5 minutes and sends one reminder 24 hours before an appointment.

## Required one-time setup

1. Create a Telegram bot with [@BotFather](https://t.me/BotFather) and copy its API token.
2. Create a GitHub fine-grained personal access token limited to the private repository that stores the app's `data.json`. Grant **Contents: Read and write** only for that repository. The write permission is used only for the separate `telegram-state.json` file, which stores Telegram chat links and sent-reminder IDs; the app's `data.json` is never modified by the bot.
3. In the source repository, open **Settings → Secrets and variables → Actions → New repository secret** and add:
   - `TELEGRAM_BOT_TOKEN` — the token from BotFather.
   - `CARSTYLING_DATA_REPOSITORY` — the private data repository in `owner/repository` format.
   - `CARSTYLING_DATA_TOKEN` — the fine-grained token from step 2.
4. In the app, open **Настройки → Telegram-напоминания**, enter the bot username without `@`, and enable reminders.
5. Open a client's card and create a Telegram connection link. Send that link to the client. The client must open it and press **Start** in Telegram.
6. In GitHub, open **Actions → Telegram appointment reminders → Run workflow** once to verify the connection. Scheduled runs then happen every 5 minutes.

## Message template

Supported placeholders: `{name}`, `{date}`, `{time}`, `{services}`, `{total}`. Service prices and the total are read from the saved work record. Internal expense/cost values are never sent.

## Important behavior

- Only appointments with status `Запланирована` or `Подтверждена` are considered.
- A reminder is sent once per appointment, within the 24-hour-before-appointment window. If GitHub's scheduled run is delayed, delivery may also be delayed; GitHub does not guarantee exact cron start times.
- In the client list, a green dot means all appointments in the next 24 hours have been sent; a red dot means at least one reminder is still unsent or failed. No dot is shown when the client has no appointment in the next 24 hours.\n- The small send button queues a manual reminder for the next bot run. The queue is checked every 5 minutes; GitHub Actions does not guarantee exact start times.\n- A client can send `/stop` to unlink that Telegram chat from all client notifications.
- Telegram's bot API is free for this basic use. GitHub Actions usage and API limits remain subject to GitHub's plan.
- The source repository can remain public: bot token, private data-repository token, chat IDs, and delivery state are kept in GitHub Secrets or in the separate private data repository, not in source code or public Actions cache.
