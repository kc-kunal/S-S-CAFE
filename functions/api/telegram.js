const jsonResponse = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store'
    }
  });

export async function onRequestPost(context) {
  try {
    const body = await context.request.json();
    const rawMessage = typeof body?.message === 'string' ? body.message.trim() : '';
    if (!rawMessage || rawMessage.length > 4096) {
      return jsonResponse({ success: false, error: 'Invalid or missing message payload.' }, 400);
    }

    const clientToken = typeof body?.botToken === 'string' ? body.botToken.trim() : '';
    const clientChatId = typeof body?.chatId === 'string' ? body.chatId.trim() : '';

    const resolvedToken = clientToken || String(context.env?.TELEGRAM_BOT_TOKEN || '').trim();
    const resolvedChatId = clientChatId || String(context.env?.TELEGRAM_CHAT_ID || '').trim();

    if (!resolvedToken || !resolvedChatId) {
      return jsonResponse(
        { success: false, error: 'Telegram server secrets (TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID) configured nahi hain.' },
        400
      );
    }

    const parseMode = body?.parseMode === 'Markdown' ? 'Markdown' : 'HTML';

    const tgRes = await fetch(`https://api.telegram.org/bot${resolvedToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: resolvedChatId,
        text: rawMessage,
        parse_mode: parseMode
      })
    });

    const tgData = await tgRes.json();
    if (tgData?.ok) {
      return jsonResponse({ success: true }, 200);
    }

    return jsonResponse(
      { success: false, error: tgData?.description || 'Telegram API error' },
      502
    );
  } catch (err) {
    return jsonResponse(
      { success: false, error: err?.message || 'Telegram proxy request failed' },
      500
    );
  }
}
