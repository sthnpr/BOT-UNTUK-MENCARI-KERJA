import { getSetting } from '../db/database.js';

export async function sendNotification(title, message) {
  const results = { telegram: null, discord: null };
  const tgToken = getSetting('telegram_bot_token', '');
  const tgChatId = getSetting('telegram_chat_id', '');
  const discordUrl = getSetting('discord_webhook_url', '');

  if (tgToken && tgChatId) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(tgToken)}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: tgChatId,
          text: `*${title}*\n${message}`,
          parse_mode: 'Markdown',
        }),
      });
      results.telegram = res.ok;
    } catch {
      results.telegram = false;
    }
  }

  if (discordUrl) {
    try {
      const res = await fetch(discordUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: `**${title}**\n${message}`,
        }),
      });
      results.discord = res.ok;
    } catch {
      results.discord = false;
    }
  }

  return results;
}
