import YahooFinance from "yahoo-finance2";
import { SMA, RSI } from "technicalindicators";
import cron from "node-cron";
import axios from "axios";
import dotenv from "dotenv";
import fs from "fs";

dotenv.config();

// =====================
// CONFIG
// =====================
const CONFIG = {
    balance: 10000000,
    riskPercent: 0.02,
    rrRatio: 2
};

function loadStocks() {
    try {
        const data = fs.readFileSync("src/stocks.json", "utf-8");
        console.log("✅ Loaded stocks.json with", JSON.parse(data).length, "stocks");
        return JSON.parse(data);
    } catch (err) {
        console.error("❌ Gagal load stocks.json:", err.message);
        return [];
    }
}

const STOCKS = loadStocks();
// const STOCKS = [
//     "BBCA.JK",
//     "BBNI.JK",
//     "ASII.JK",
//     "TLKM.JK",
//     "AMRT.JK",
//     "INET.JK",
//     "MINA.JK",
//     "KOTA.JK",
//     "BNBR.JK",
//     "SOFA.JK",
//     "KETR.JK",
//     "BRPT.JK",
//     "ADRO.JK",
//     "ADMR.JK",
//     "ISSP.JK",
//     "WIFI.JK",
//     "BUMI.JK",
//     "DEWA.JK",
//     "BBRI.JK",
//     "PTRO.JK",
//     "PTBA.JK",
//     "MDKA.JK",
//     "COAL.JK",
//     "PADI.JK",
//     "GOTO.JK",
//     "UNTR.JK",
//     "ANTM.JK",
//     "EXCL.JK",
//     "UNVR.JK",
//     "SRTG.JK",
//     "ARCI.JK",
//     "BIPP.JK",
//     "BSSR.JK",
//     "DSSA.JK",
//     "BREN.JK",
//     "IRSX.JK",
// ];

const TELEGRAM_URL = `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`;

// =====================
// INIT
// =====================
const yahooFinance = new YahooFinance();

// =====================
// UTIL
// =====================
const sleep = ms => new Promise(r => setTimeout(r, ms));

function retry(fn, retries = 3, delay = 1000) {
    return fn().catch(err => {
        if (retries <= 0) throw err;
        return sleep(delay).then(() => retry(fn, retries - 1, delay * 2));
    });
}

// =====================
// FETCH DATA
// =====================
async function getData(symbol) {
    try {
        const now = new Date();
        const past = new Date();
        past.setMonth(past.getMonth() - 6);

        const result = await retry(() =>
            yahooFinance.chart(symbol, {
                period1: past,
                period2: now,
                interval: "1d"
            })
        );

        if (!result || !result.quotes || result.quotes.length < 50) {
            return null;
        }

        const closes = result.quotes.map(q => q.close).filter(Boolean);
        const volumes = result.quotes.map(q => q.volume).filter(Boolean);

        return { closes, volumes };
    } catch (err) {
        console.error(`❌ ${symbol}:`, err.message);
        return null;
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

    if (lastClose > lastMA20 && lastMA20 > lastMA50) score += 30;
    if (lastRSI >= 55 && lastRSI <= 70) score += 20;
    if (lastVol > avgVol) score += 20;
    if (lastClose > prevHigh) score += 15;
    if (lastClose <= lastMA20 * 1.03 && lastClose >= lastMA20 * 0.97) score += 15;

    return {
        score,
        price: lastClose,
        rsi: lastRSI
    };
}

// =====================
// AUTO ENTRY
// =====================
function autoEntry({ closes }) {
    const ma20 = SMA.calculate({ period: 20, values: closes });

    const entry = closes.at(-1);
    const ma = ma20.at(-1);

    const sl = ma * 0.97;
    const risk = entry - sl;
    const tp = entry + (risk * CONFIG.rrRatio);

    const maxRisk = CONFIG.balance * CONFIG.riskPercent;
    const lot = risk > 0 ? Math.floor(maxRisk / risk) : 0;

    return { entry, sl, tp, lot };
}

// =====================
// SIGNAL LABEL
// =====================
function getSignal(score) {
    if (score >= 80) return "🔥 STRONG BUY";
    if (score >= 65) return "🟢 BUY";
    if (score >= 50) return "🟡 WATCH";
    return "⚪ SKIP";
}

// =====================
// TELEGRAM
// =====================
async function sendTelegram(text) {
    try {
        await axios.post(TELEGRAM_URL, {
            chat_id: process.env.TELEGRAM_CHAT_ID,
            text: text.trim()
        });
    } catch (err) {
        console.error("Telegram error:", err.response?.data || err.message);
    }
}

// =====================
// MAIN SCAN
// =====================
async function scan() {
    console.log("🚀 Scanning...");

    let results = [];

    console.log(`🔍 Checking ${STOCKS.length} stocks...\n`);

    for (let stock of STOCKS) {
        const data = await getData(stock);
        if (!data) continue;

        const scoreData = scoring(data);
        const trade = autoEntry(data);

        results.push({
            stock,
            ...scoreData,
            trade
        });

        await sleep(1000);
    }

    // SORT
    results.sort((a, b) => b.score - a.score);

    // FILTER MIN SCORE
    const top = results.filter(r => r.score >= 40).slice(0, 3);

    let message = "🏆 TOP SAHAM HARI INI\n\n";

    if (top.length === 0) {
        message += "😴 Market lagi sepi, belum ada setup bagus\n";
    } else {
        top.forEach((item, i) => {
            message += `${i + 1}. ${item.stock}
Score: ${item.score} (${getSignal(item.score)})

💰 Entry: ${item.trade.entry.toFixed(0)}
🛑 SL: ${item.trade.sl.toFixed(0)}
🎯 TP: ${item.trade.tp.toFixed(0)}
📦 Lot: ${item.trade.lot}

`;
        });
    }

    console.log(message);
    await sendTelegram(message);

    console.log("✅ Done\n");
}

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