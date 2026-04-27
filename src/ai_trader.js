import YahooFinance from "yahoo-finance2";
import { SMA, RSI } from "technicalindicators";
import fs from "fs";
import axios from "axios";
import dotenv from "dotenv";
import { ChartJSNodeCanvas } from "chartjs-node-canvas";
import FormData from "form-data";

dotenv.config();

const yahooFinance = new YahooFinance();

// =====================
// CONFIG
// =====================
const CONFIG = {
    balance: 10000000,
    riskPercent: 0.02
};

let balance = CONFIG.balance;
let portfolio = [];

// =====================
// TELEGRAM
// =====================
const TELEGRAM_BASE = `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}`;

async function sendTelegram(text) {
    try {
        await axios.post(`${TELEGRAM_BASE}/sendMessage`, {
            chat_id: process.env.TELEGRAM_CHAT_ID,
            text
        });
    } catch (err) {
        console.log("❌ Telegram text error");
    }
}

async function sendPhoto(buffer, caption = "") {
    try {
        const form = new FormData();
        form.append("chat_id", process.env.TELEGRAM_CHAT_ID);
        form.append("photo", buffer, "chart.png");
        form.append("caption", caption);

        await axios.post(`${TELEGRAM_BASE}/sendPhoto`, form, {
            headers: form.getHeaders()
        });
    } catch (err) {
        console.log("❌ Telegram photo error");
    }
}

// =====================
// CHART
// =====================
const chartCanvas = new ChartJSNodeCanvas({ width: 800, height: 400 });

async function generateChart(symbol, closes) {
    if (!closes || closes.length === 0) return null;

    const config = {
        type: "line",
        data: {
            labels: closes.map((_, i) => i),
            datasets: [
                {
                    label: symbol,
                    data: closes
                }
            ]
        }
    };

    return await chartCanvas.renderToBuffer(config);
}

// =====================
// LOAD STOCKS
// =====================
const STOCKS = JSON.parse(fs.readFileSync("src/stocks.json"));

// =====================
// FETCH DATA
// =====================
async function getData(symbol, interval = "1d", months = 6) {
    try {
        const now = new Date();
        const past = new Date();
        past.setMonth(past.getMonth() - months);

        const result = await yahooFinance.chart(symbol, {
            period1: past,
            period2: now,
            interval
        });

        if (!result.quotes || result.quotes.length === 0) return [];

        return result.quotes.map(q => q.close).filter(Boolean);
    } catch {
        return [];
    }
}

// =====================
// PARAM AI
// =====================
const PARAMS = [
    { rsiMin: 50, rsiMax: 65, rr: 1.5 },
    { rsiMin: 55, rsiMax: 70, rr: 2 },
    { rsiMin: 60, rsiMax: 75, rr: 2.5 }
];

function evaluateParams(closes, p) {
    let win = 0, loss = 0;

    for (let i = 50; i < closes.length; i++) {
        const slice = closes.slice(0, i);
        const ma = SMA.calculate({ period: 20, values: slice });
        const rsi = RSI.calculate({ period: 14, values: slice });

        if (!ma.length) continue;

        const price = slice.at(-1);
        const lastMA = ma.at(-1);
        const lastRSI = rsi.at(-1);

        if (price > lastMA && lastRSI >= p.rsiMin && lastRSI <= p.rsiMax) {
            const entry = closes[i];
            const sl = entry * 0.97;
            const tp = entry + (entry - sl) * p.rr;

            for (let j = i + 1; j < closes.length; j++) {
                if (closes[j] <= sl) { loss++; break; }
                if (closes[j] >= tp) { win++; break; }
            }
        }
    }

    const total = win + loss;
    return total ? win / total : 0;
}

function selectBestParams(closes) {
    let best = null;

    PARAMS.forEach(p => {
        const score = evaluateParams(closes, p);
        if (!best || score > best.score) {
            best = { ...p, score };
        }
    });

    return best;
}

// =====================
// SIGNAL
// =====================
function mtfSignal(daily, h1, p) {
    if (daily.length < 50 || h1.length < 50) return null;

    const maD = SMA.calculate({ period: 20, values: daily });
    const ma50D = SMA.calculate({ period: 50, values: daily });

    if (!(maD.at(-1) > ma50D.at(-1))) return null;

    const maH = SMA.calculate({ period: 20, values: h1 });
    const rsiH = RSI.calculate({ period: 14, values: h1 });

    const price = h1.at(-1);
    const ma = maH.at(-1);
    const r = rsiH.at(-1);

    if (price > ma && r >= p.rsiMin && r <= p.rsiMax) {
        const entry = price;
        const sl = entry * 0.97;
        const tp = entry + (entry - sl) * p.rr;
        return { entry, sl, tp };
    }

    return null;
}

// =====================
// TRADE
// =====================
async function openTrade(symbol, trade, closes) {
    const risk = trade.entry - trade.sl;
    const lot = Math.floor((balance * CONFIG.riskPercent) / risk);

    portfolio.push({ symbol, ...trade, lot, status: "OPEN" });

    const msg = `
🟢 OPEN ${symbol}
Entry: ${trade.entry.toFixed(0)}
SL: ${trade.sl.toFixed(0)}
TP: ${trade.tp.toFixed(0)}
`;

    const chart = await generateChart(symbol, closes);

    if (chart) await sendPhoto(chart, msg);
    else await sendTelegram(msg);
}

function checkTrades(symbol, price) {
    portfolio.forEach(t => {
        if (t.symbol !== symbol || t.status !== "OPEN") return;

        if (price <= t.sl) {
            t.status = "LOSS";
            balance *= (1 - CONFIG.riskPercent);
            sendTelegram(`❌ SL ${symbol}\nBalance: ${balance.toFixed(0)}`);
        }

        if (price >= t.tp) {
            t.status = "WIN";
            balance *= (1 + CONFIG.riskPercent * 2);
            sendTelegram(`🎯 TP ${symbol}\nBalance: ${balance.toFixed(0)}`);
        }
    });
}

// =====================
// COMMAND BOT
// =====================
let lastUpdateId = 0;

async function checkCommands() {
    try {
        const res = await axios.get(`${TELEGRAM_BASE}/getUpdates`);
        const updates = res.data.result;

        for (let u of updates) {
            if (u.update_id <= lastUpdateId) continue;
            lastUpdateId = u.update_id;

            const text = u.message?.text;
            if (!text) continue;

            if (text === "/status") {
                await sendTelegram(`Balance: ${balance.toFixed(0)}`);
            }

            if (text.startsWith("/chart")) {
                const symbol = text.split(" ")[1];
                const closes = await getData(symbol);
                const chart = await generateChart(symbol, closes);
                if (chart) await sendPhoto(chart, symbol);
            }
        }
    } catch { }
}

// =====================
// MAIN LOOP
// =====================
async function run() {
    console.log("🚀 RUNNING...");

    for (let stock of STOCKS) {
        const daily = await getData(stock, "1d", 6);
        const h1 = await getData(stock, "1h", 1);

        if (!daily.length || !h1.length) continue;

        const params = selectBestParams(daily);
        const trade = mtfSignal(daily, h1, params);

        if (!trade) continue;

        const price = h1.at(-1);

        checkTrades(stock, price);

        const exist = portfolio.find(t => t.symbol === stock && t.status === "OPEN");

        if (!exist) {
            await openTrade(stock, trade, h1);
        }
    }

    fs.writeFileSync("journal.json", JSON.stringify(portfolio, null, 2));

    console.log("💰 Balance:", balance.toFixed(0));
}

// =====================
// LOOP
// =====================
setInterval(run, 60 * 60 * 1000);
setInterval(checkCommands, 5000);

run();