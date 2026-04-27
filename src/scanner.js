import YahooFinance from "yahoo-finance2";
import { SMA, RSI } from "technicalindicators";
import cron from "node-cron";
import axios from "axios";
import dotenv from "dotenv";
import winston from "winston";

dotenv.config();

// =====================
// VALIDATION ENV
// =====================
if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_CHAT_ID) {
    throw new Error("❌ Missing TELEGRAM env");
}

const CONFIG = {
    balance: 10000000,     // modal (contoh 10 juta)
    riskPercent: 0.02,     // risk 2% per trade
    rrRatio: 2             // risk reward 1:2
};
// =====================
// LOGGER
// =====================
const logger = winston.createLogger({
    level: "info",
    transports: [
        new winston.transports.File({ filename: "logs/error.log", level: "error" }),
        new winston.transports.File({ filename: "logs/combined.log" }),
        new winston.transports.Console()
    ]
});

// =====================
// INIT
// =====================
const yahooFinance = new YahooFinance();

const STOCKS = [
    "BBCA.JK",
    "BBNI.JK",
    "ASII.JK",
    "TLKM.JK",
    "AMRT.JK",
    "CMRY.JK"
];

const TELEGRAM_URL = `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`;

let errorCount = 0;
const sentSignals = new Set();

// =====================
// UTIL
// =====================
const sleep = ms => new Promise(r => setTimeout(r, ms));

const safe = val => val ?? "-";

// =====================
// RETRY
// =====================
async function retry(fn, retries = 3, delay = 1000) {
    try {
        return await fn();
    } catch (err) {
        if (retries <= 0) throw err;
        logger.warn(`Retrying... (${retries})`);
        await sleep(delay);
        return retry(fn, retries - 1, delay * 2);
    }
}

// =====================
// FETCH DATA
// =====================
async function getData(symbol) {
    try {
        const now = new Date();
        const past = new Date();
        past.setMonth(past.getMonth() - 6);

        const controller = new AbortController();
        setTimeout(() => controller.abort(), 10000);

        // const result = await retry(() =>
        //     yahooFinance.chart(symbol, {
        //         period1: past,
        //         period2: now,
        //         interval: "1d",
        //         signal: controller.signal
        //     })
        // );
        const result = await retry(() =>
            yahooFinance.chart(symbol, {
                period1: past,
                period2: now,
                interval: "1d"
            })
        );

        if (!result || !result.quotes || result.quotes.length < 50) {
            throw new Error("Invalid data");
        }

        const closes = result.quotes.map(q => q.close).filter(Boolean);
        const volumes = result.quotes.map(q => q.volume).filter(Boolean);

        return { closes, volumes };
    } catch (err) {
        logger.error(`❌ Fetch error ${symbol}: ${err.message}`);
        errorCount++;
        return null;
    }
}

function autoEntry({ closes, volumes }) {
    const ma20 = SMA.calculate({ period: 20, values: closes });
    const lastClose = closes.at(-1);
    const lastMA20 = ma20.at(-1);

    // 🎯 Entry = dekat MA20
    const entry = lastClose;

    // 🛑 Stop Loss = di bawah MA20
    const sl = lastMA20 * 0.97;

    // 🎯 Take Profit (RR 1:2)
    const risk = entry - sl;
    const tp = entry + (risk * CONFIG.rrRatio);

    // 💰 Lot Size
    const maxRisk = CONFIG.balance * CONFIG.riskPercent;
    const lot = Math.floor(maxRisk / risk);

    return {
        entry,
        sl,
        tp,
        lot
    };
}
// =====================
// ANALYSIS
// =====================
function analyze({ closes, volumes }) {
    const ma20 = SMA.calculate({ period: 20, values: closes });
    const ma50 = SMA.calculate({ period: 50, values: closes });
    const rsi = RSI.calculate({ period: 14, values: closes });

    const lastClose = closes.at(-1);
    const prevClose = closes.at(-2);

    const lastMA20 = ma20.at(-1);
    const lastMA50 = ma50.at(-1);
    const lastRSI = rsi.at(-1);

    const avgVol = volumes.slice(-20).reduce((a, b) => a + b, 0) / 20;
    const lastVol = volumes.at(-1);

    const prevHigh = Math.max(...closes.slice(-5, -1));

    const isUptrend = lastClose > lastMA20 && lastMA20 > lastMA50;

    const isMomentum =
        lastRSI > 55 &&
        lastRSI < 75 &&
        lastVol > avgVol &&
        lastClose > prevHigh;

    const isPullback =
        lastClose <= lastMA20 * 1.02 &&
        lastClose >= lastMA20 * 0.98;

    const bullish = lastClose > prevClose;

    if (isUptrend && isMomentum && isPullback && bullish) {
        const sl = lastMA20;
        const tp = lastClose * 1.08;

        return {
            price: lastClose,
            rsi: lastRSI,
            sl,
            tp
        };
    }

    return null;
}

// =====================
// TELEGRAM
// =====================
async function sendTelegram(text) {
    try {
        await axios.post(TELEGRAM_URL, {
            chat_id: process.env.TELEGRAM_CHAT_ID,
            text
        });
    } catch (err) {
        logger.error("Telegram error: " + err.message);
    }
}

// =====================
// SCORING
// =====================
function scoring({ closes, volumes }) {
    const ma20 = SMA.calculate({ period: 20, values: closes });
    const ma50 = SMA.calculate({ period: 50, values: closes });
    const rsi = RSI.calculate({ period: 14, values: closes });

    const lastClose = closes.at(-1);
    const lastMA20 = ma20.at(-1);
    const lastMA50 = ma50.at(-1);
    const lastRSI = rsi.at(-1);

    const avgVol = volumes.slice(-20).reduce((a, b) => a + b, 0) / 20;
    const lastVol = volumes.at(-1);

    const prevHigh = Math.max(...closes.slice(-5, -1));

    let score = 0;

    // 🔥 Trend
    if (lastClose > lastMA20 && lastMA20 > lastMA50) score += 30;

    // 🔥 RSI
    if (lastRSI >= 55 && lastRSI <= 70) score += 20;

    // 🔥 Volume
    if (lastVol > avgVol) score += 20;

    // 🔥 Breakout
    if (lastClose > prevHigh) score += 15;

    // 🔥 Pullback sehat
    if (
        lastClose <= lastMA20 * 1.03 &&
        lastClose >= lastMA20 * 0.97
    ) score += 15;

    return {
        score,
        price: lastClose,
        rsi: lastRSI
    };
}

const trade = autoEntry(data);
// =====================
// SCANNER
// =====================
// async function scan() {
//     logger.info("🚀 Start scanning...");

//     if (errorCount > 5) {
//         logger.error("⛔ Too many errors, stop scanning");
//         return;
//     }

//     for (let stock of STOCKS) {
//         const data = await getData(stock);
//         if (!data) continue;

//         const result = analyze(data);

//         if (result && !sentSignals.has(stock)) {
//             sentSignals.add(stock);

//             const message = `
// 📈 ${stock}
// 🔥 UPTREND PULLBACK

// 💰 Price: ${safe(result.price.toFixed(0))}
// 📊 RSI: ${safe(result.rsi.toFixed(1))}

// 🛑 SL: ${safe(result.sl.toFixed(0))}
// 🎯 TP: ${safe(result.tp.toFixed(0))}
//       `;

//             logger.info(message);
//             await sendTelegram(message);
//         }

//         await sleep(1000); // rate limit
//     }

//     logger.info("✅ Scan selesai\n");
// }
async function scan() {
    logger.info("🚀 Start scanning...");

    let results = [];

    for (let stock of STOCKS) {
        const data = await getData(stock);
        if (!data) continue;

        const result = scoring(data);

        results.push({
            stock,
            ...result
        });

        await sleep(1000);
    }

    // 🔥 SORTING
    results.sort((a, b) => b.score - a.score);

    // 🔥 AMBIL TOP 3
    const top = results.slice(0, 3);

    let message = "🏆 TOP SAHAM HARI INI\n\n";

    top.forEach((item, i) => {
        message += `${i + 1}. ${item.stock}
        Score: ${item.score}
        Signal: ${getSignal(item.score)}

        💰 Entry: ${trade.entry.toFixed(0)}
        🛑 SL: ${trade.sl.toFixed(0)}
        🎯 TP: ${trade.tp.toFixed(0)}
        📦 Lot: ${trade.lot}

        `;
        //         message += `${i + 1}. ${item.stock}
        // Score: ${item.score}
        // Price: ${item.price.toFixed(0)}
        // RSI: ${item.rsi.toFixed(1)}

        // `;
    });

    logger.info(message);
    await sendTelegram(message);

    logger.info("✅ Scan selesai\n");
}

// =====================
// GLOBAL ERROR HANDLER
// =====================
process.on("uncaughtException", err => {
    logger.error("Uncaught: " + err.message);
});

process.on("unhandledRejection", err => {
    logger.error("Unhandled: " + err);
});

// =====================
// CRON
// =====================
cron.schedule("10 16 * * 1-5", () => {
    scan();
});

// =====================
// RUN
// =====================
scan();