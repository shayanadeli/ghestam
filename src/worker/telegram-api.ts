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
  reply_to_message_id?: number;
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

export interface TelegramFileInfo {
  file_id: string;
  file_unique_id?: string;
  file_size?: number;
  file_path?: string;
}

const TELEGRAM_API_BASE = 'https://api.telegram.org';

/**
 * Calls Telegram getFile. Returns null on any failure so callers never see
 * (and never log) token-bearing URLs.
 */
export async function getFile(
  botToken: string | undefined,
  fileId: string,
  fetcher: typeof fetch = fetch
): Promise<TelegramFileInfo | null> {
  if (!botToken || !fileId) return null;
  try {
    const res = await fetcher(`${TELEGRAM_API_BASE}/bot${botToken}/getFile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file_id: fileId }),
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as Record<string, any> | null;
    if (!data || data.ok !== true || !data.result || typeof data.result.file_path !== 'string') {
      return null;
    }
    const info: TelegramFileInfo = {
      file_id: typeof data.result.file_id === 'string' ? data.result.file_id : fileId,
      file_path: data.result.file_path,
    };
    if (typeof data.result.file_unique_id === 'string') info.file_unique_id = data.result.file_unique_id;
    if (typeof data.result.file_size === 'number' && Number.isFinite(data.result.file_size)) {
      info.file_size = data.result.file_size;
    }
    return info;
  } catch {
    return null;
  }
}

/**
 * Downloads a Telegram file (voice/audio) bounded by maxBytes.
 * Thrown errors are generic and never contain the bot token or file URL.
 */
export async function downloadFile(
  botToken: string | undefined,
  filePath: string,
  maxBytes: number = 2 * 1024 * 1024,
  fetcher: typeof fetch = fetch
): Promise<Uint8Array> {
  if (!botToken || !filePath) {
    throw new Error('Telegram file download unavailable');
  }
  const limit = Number.isFinite(maxBytes) && maxBytes > 0 ? maxBytes : 2 * 1024 * 1024;
  let res: Response;
  try {
    res = await fetcher(`${TELEGRAM_API_BASE}/file/bot${botToken}/${filePath}`);
  } catch {
    throw new Error('Telegram file download failed');
  }
  if (!res.ok) {
    throw new Error(`Telegram file download failed (status ${res.status})`);
  }
  const headerSize = Number(res.headers?.get?.('content-length'));
  if (Number.isFinite(headerSize) && headerSize > limit) {
    throw new Error('Telegram file too large');
  }
  let buffer: ArrayBuffer;
  try {
    buffer = await res.arrayBuffer();
  } catch {
    throw new Error('Telegram file download failed');
  }
  if (!buffer || buffer.byteLength > limit) {
    throw new Error('Telegram file too large');
  }
  return new Uint8Array(buffer);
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
        ...(options?.reply_to_message_id ? { reply_to_message_id: options.reply_to_message_id } : {}),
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
