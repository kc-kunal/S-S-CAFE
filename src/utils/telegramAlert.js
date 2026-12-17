import { getCurrentCafeId } from './storage';

/**
 * S&S Cafe Automated Telegram Alert Engine
 * Sends alerts through trusted backend `/api/telegram` (Cloudflare Pages Function)
 * so Telegram Bot tokens are NEVER bundled into client JavaScript.
 */

const ALERT_CONFIG_KEY = 'ss_cafe_telegram_alert_config_v3';
const ALERT_HISTORY_KEY = 'ss_cafe_telegram_alert_history_v3';

const DEFAULT_CONFIG = {
  isEnabled: true,
  useServerDefaultBot: true,
  telegramBotToken: '',
  telegramChatId: '',
  ownerPhone: '',
  reorderQuantity: 20
};

const escapeTelegramHtml = (value) => {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
};

// Retrieve configuration with multi-tenant isolation per cafe (never reads VITE_TELEGRAM_BOT_TOKEN)
export const getAlertConfig = (cafeId) => {
  const activeId = cafeId || (typeof getCurrentCafeId === 'function' ? getCurrentCafeId() : 'default');
  const scopedKey = `${ALERT_CONFIG_KEY}_${activeId}`;

  try {
    let raw = localStorage.getItem(scopedKey);
    if (!raw && activeId !== 'default') {
      raw = localStorage.getItem(ALERT_CONFIG_KEY);
    }
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_CONFIG,
        ...parsed,
        telegramBotToken: parsed.telegramBotToken || '',
        telegramChatId: parsed.telegramChatId || '',
        isEnabled: parsed.isEnabled !== false
      };
    }
  } catch (e) {
    console.error('Error loading alert config:', e);
  }

  return { ...DEFAULT_CONFIG };
};

// Save configuration with multi-tenant isolation per cafe
export const saveAlertConfig = (config, cafeId) => {
  const activeId = cafeId || (typeof getCurrentCafeId === 'function' ? getCurrentCafeId() : 'default');
  const scopedKey = `${ALERT_CONFIG_KEY}_${activeId}`;
  try {
    localStorage.setItem(scopedKey, JSON.stringify(config));
    if (activeId === 'default') {
      localStorage.setItem(ALERT_CONFIG_KEY, JSON.stringify(config));
    }
  } catch (e) {
    console.error('Error saving alert config:', e);
  }
};

// Anti-Spam Check: Ensure we don't alert the owner multiple times within 4 hours for the same item at the same stock level
const canAlertItem = (itemId, currentStock) => {
  try {
    const raw = localStorage.getItem(ALERT_HISTORY_KEY);
    const history = raw ? JSON.parse(raw) : {};
    const lastAlert = history[itemId];

    const now = Date.now();
    const fourHours = 4 * 60 * 60 * 1000;

    if (lastAlert && (now - lastAlert.timestamp < fourHours) && lastAlert.stock === currentStock) {
      return false;
    }

    return true;
  } catch {
    return true;
  }
};

const recordAlertSent = (itemId, currentStock) => {
  try {
    const raw = localStorage.getItem(ALERT_HISTORY_KEY);
    const history = raw ? JSON.parse(raw) : {};
    history[itemId] = {
      timestamp: Date.now(),
      stock: currentStock
    };
    localStorage.setItem(ALERT_HISTORY_KEY, JSON.stringify(history));
  } catch {}
};

/**
 * Send background alert to Cafe Owner via server-side `/api/telegram` endpoint.
 * Never embeds bot token in client bundle or calls Telegram directly from browser.
 */
export const sendTelegramAlert = async (botToken, chatId, message) => {
  if (!message || !String(message).trim()) {
    return { success: false, error: 'Alert message empty hai' };
  }

  const cleanToken = typeof botToken === 'string' ? botToken.trim() : '';
  const cleanChatId = typeof chatId === 'string' ? chatId.trim() : '';

  try {
    const response = await fetch('/api/telegram', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        chatId: cleanChatId || undefined,
        botToken: cleanToken || undefined,
        message: String(message),
        parseMode: 'HTML'
      })
    });

    if (response.status === 404) {
      return { success: false, error: 'Server endpoint `/api/telegram` live Cloudflare Pages par chalega.' };
    }

    const data = await response.json();
    if (response.ok && data?.success) {
      return { success: true };
    }
    return { success: false, error: data?.error || 'Telegram backend error' };
  } catch (err) {
    console.error('Telegram notification error:', err);
    return { success: false, error: err.message };
  }
};

/**
 * Core background evaluator: Automatically triggers when item stock <= reorderLevel
 */
export const triggerAutomaticStockAlerts = async (inventoryItems = [], cafeId = null) => {
  const config = getAlertConfig(cafeId);
  if (!config.isEnabled) {
    return [];
  }

  const lowStockItems = inventoryItems.filter(item => {
    const threshold = Number(item.reorderLevel) || 5;
    return Number(item.currentStock) <= threshold && canAlertItem(item.id, item.currentStock);
  });

  if (lowStockItems.length === 0) return [];

  const sentAlerts = [];

  for (const item of lowStockItems) {
    const alertMessage =
      `🚨 <b>CAFE STOCK ALERT!</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `⚠️ <b>${escapeTelegramHtml(item.materialName)}</b> khatam hone wala hai!\n` +
      `• <b>Current Stock Left:</b> ${Number(item.currentStock) || 0} ${escapeTelegramHtml(item.unit || 'Piece')}\n` +
      `• <b>Reorder Limit:</b> ${Number(item.reorderLevel) || 5} ${escapeTelegramHtml(item.unit || 'Piece')}\n` +
      `• <b>Category:</b> ${escapeTelegramHtml(item.category || 'General')}\n` +
      `• <b>Status:</b> Urgent Purchase Needed!\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `<i>Automated ERP Alert</i>`;

    const res = await sendTelegramAlert(config.telegramBotToken, config.telegramChatId, alertMessage);
    if (res.success) {
      recordAlertSent(item.id, item.currentStock);
      sentAlerts.push(item);
    }
  }

  return sentAlerts;
};

/**
 * Send silent instant Telegram notification when a customer places a QR Table order
 */
export const sendTelegramNewOrderAlert = async (order, cafeId = null) => {
  const config = getAlertConfig(cafeId);
  if (!config.isEnabled) {
    return { success: false, reason: 'Telegram alerts disabled' };
  }

  const itemsList = (order.items || [])
    .map(i => `• <b>${Number(i.quantity || i.qty) || 1}x ${escapeTelegramHtml(i.name || i.itemName)}</b> — ₹${(Number(i.price) || 0) * (Number(i.quantity || i.qty) || 1)}`)
    .join('\n');
  const now = new Date();
  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const message =
    `🔔 <b>NEW DINE-IN ORDER RECEIVED!</b>\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `🪑 <b>Table:</b> ${order.tableNumber ? `Table #${escapeTelegramHtml(order.tableNumber)}` : 'Dine-In'}\n` +
    `🆔 <b>Order ID:</b> #${order.id ? escapeTelegramHtml(String(order.id).slice(-6).toUpperCase()) : 'ORD'}\n` +
    `🕒 <b>Time:</b> ${escapeTelegramHtml(timeStr)}\n` +
    `💰 <b>Total Bill:</b> ₹${Number(order.totalAmount) || 0}\n` +
    (order.customerNotes ? `📝 <b>Special Note:</b> <i>"${escapeTelegramHtml(order.customerNotes)}"</i>\n` : '') +
    (order.customerName ? `👤 <b>Customer:</b> ${escapeTelegramHtml(order.customerName)}\n` : '') +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `<b>Dishes Ordered:</b>\n${itemsList}\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `⚡ <i>Check POS Counter screen to Accept & Prepare!</i>`;

  return sendTelegramAlert(config.telegramBotToken, config.telegramChatId, message);
};

// Safe compatibility stubs
export const formatPhoneNumber = () => '';
export const generateOwnerStockAlertLink = () => '';
export const generateVendorOrderLink = () => '';
export const generateCustomerWhatsAppOrderLink = () => '';
export const generateCustomerEBillLink = () => '';
export const formatCustomerEBillText = () => '';
export const sendBackgroundWhatsAppEBill = async () => ({ success: false, disabled: true });
export const sendTestWhatsAppMessage = async () => ({ success: false, disabled: true });
export const testCustomWebhookEndpoint = async () => ({ success: false, disabled: true });
