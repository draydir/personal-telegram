import {
  getDefaultChatId,
  isUserAllowed,
  sendTelegramMessage,
} from "@/lib/telegram";

type TelegramUser = {
  id: number;
  username?: string;
  first_name?: string;
};

type TelegramChat = {
  id: number;
  type: string;
};

type TelegramMessage = {
  message_id: number;
  chat: TelegramChat;
  from?: TelegramUser;
  text?: string;
};

export type TelegramUpdate = {
  update_id: number;
  message?: TelegramMessage;
};

const helpText = `Personal bot — commands

/start — welcome
/id — show this chat id (for TELEGRAM_DEFAULT_CHAT_ID)
/ping — health check
/help — this message
/mailtriage — in a group: set title "Mail Triage Alerts" + show chat_id for continuum-mail-ops

Apps can POST to /api/notify with Bearer NOTIFY_API_SECRET.`;

const MAIL_TRIAGE_GROUP_TITLE = "Mail Triage Alerts";

const setGroupTitleIfAdmin = async (
  chatId: number,
  title: string,
): Promise<string | null> => {
  const token = process.env.TELEGRAM_BOT_TOKEN ?? "";
  if (!token) return "TELEGRAM_BOT_TOKEN not set";
  const res = await fetch(`https://api.telegram.org/bot${token}/setChatTitle`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, title }),
    signal: AbortSignal.timeout(15_000),
  });
  const payload = (await res.json().catch(() => null)) as {
    ok?: boolean;
    description?: string;
  };
  if (!payload?.ok) {
    return payload?.description ?? `HTTP ${res.status}`;
  }
  return null;
};

export const handleTelegramUpdate = async (update: TelegramUpdate): Promise<void> => {
  const message = update.message;
  if (!message?.text || !message.from) return;

  const userId = message.from.id;
  if (!isUserAllowed(userId, message.from.username)) {
    await sendTelegramMessage(message.chat.id, "Unauthorized.");
    return;
  }

  const text = message.text.trim();
  const command = text.split(/\s+/)[0]?.toLowerCase();

  switch (command) {
    case "/start":
      await sendTelegramMessage(
        message.chat.id,
        "Personal hub online. Use /id to copy your chat id for Vercel env, /help for commands.",
      );
      break;
    case "/ping":
      await sendTelegramMessage(message.chat.id, "pong");
      break;
    case "/id":
      await sendTelegramMessage(
        message.chat.id,
        `chat_id: ${message.chat.id}\nuser_id: ${userId}\ndefault env: ${getDefaultChatId() ?? "(not set)"}`,
      );
      break;
    case "/help":
      await sendTelegramMessage(message.chat.id, helpText);
      break;
    case "/mailtriage":
      if (message.chat.type !== "group" && message.chat.type !== "supergroup") {
        await sendTelegramMessage(
          message.chat.id,
          "Run /mailtriage inside the Mail Triage Alerts group (use ?startgroup=Mail_Triage_Alerts).",
        );
        break;
      }
      const titleErr = await setGroupTitleIfAdmin(message.chat.id, MAIL_TRIAGE_GROUP_TITLE);
      const titleNote = titleErr
        ? `\n(setChatTitle skipped: ${titleErr} — make the bot an admin)`
        : `\nGroup title set to "${MAIL_TRIAGE_GROUP_TITLE}".`;
      await sendTelegramMessage(
        message.chat.id,
        `Mail triage alerts chat_id:\nTELEGRAM_TRIAGE_CHAT_ID=${message.chat.id}${titleNote}\n\nAdd to continuum-mail-ops .env.m4 on M4.`,
      );
      break;
    default:
      if (command.startsWith("/")) {
        await sendTelegramMessage(message.chat.id, "Unknown command. Try /help");
      }
      break;
  }
};
