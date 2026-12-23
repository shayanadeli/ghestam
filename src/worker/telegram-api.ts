/**
 * Telegram Bot API client (fetch based, with a local mock mode for tests/dev).
 */

export interface TelegramUserLike {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
}

export interface InlineKeyboardButton {
  text: string;
  callback_data?: string;
  web_app?: { url: string };
}

export interface InlineKeyboardMarkup {
  inline_keyboard: InlineKeyboardButton[][];
}

export interface SendMessageOptions {
  link_preview_options?: { is_disabled?: boolean };
  parse_mode?: 'HTML';
}

export interface TelegramClient {
  sendMessage(
    chatId: number,
    text: string,
    replyMarkup?: InlineKeyboardMarkup,
    options?: SendMessageOptions
  ): Promise<boolean>;
  answerCallbackQuery(callbackQueryId: string, text?: string): Promise<boolean>;
  editMessageText(
    chatId: number,
    messageId: number,
    text: string,
    replyMarkup?: InlineKeyboardMarkup,
    options?: SendMessageOptions
  ): Promise<boolean>;
}

export function createTelegramClient(
  botToken: string | undefined,
  fetcher: typeof fetch = fetch,
  mockMode = false
): TelegramClient {
  const callApi = async (method: string, payload: Record<string, unknown>): Promise<boolean> => {
    if (mockMode) {
      console.log(`\n[MOCK TELEGRAM] ${method}:`, JSON.stringify(payload, null, 2));
      return true;
    }
    if (!botToken) return false;
    try {
      const res = await fetcher(`https://api.telegram.org/bot${botToken}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return res.ok;
    } catch {
      return false;
    }
  };
  return {
    sendMessage(chatId, text, replyMarkup, options) {
      return callApi('sendMessage', {
        chat_id: chatId,
        text,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
        ...(options?.parse_mode ? { parse_mode: options.parse_mode } : {}),
        ...(options?.link_preview_options ? { link_preview_options: options.link_preview_options } : {}),
      });
    },
    answerCallbackQuery(callbackQueryId, text) {
      return callApi('answerCallbackQuery', {
        callback_query_id: callbackQueryId,
        ...(text ? { text } : {}),
      });
    },
    editMessageText(chatId, messageId, text, replyMarkup, options) {
      return callApi('editMessageText', {
        chat_id: chatId,
        message_id: messageId,
        text,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
        ...(options?.parse_mode ? { parse_mode: options.parse_mode } : {}),
        ...(options?.link_preview_options ? { link_preview_options: options.link_preview_options } : {}),
      });
    },
  };
}
