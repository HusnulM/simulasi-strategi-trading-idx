import YahooFinance from "yahoo-finance2";
import { SMA, RSI } from "technicalindicators";
import fs from "fs";

const yahooFinance = new YahooFinance();

// =====================
const CONFIG = {
    balance: 10000000,
    riskPercent: 0.02,
    rrRatio: 2
};

// =====================
let portfolio = [];
let balance = CONFIG.balance;

// =====================
// LOAD STOCKS
// =====================
const STOCKS = JSON.parse(fs.readFileSync("src/stocks.json"));

// =====================
// FETCH DATA
// =====================
async function getData(symbol) {
    const now = new Date();
    const past = new Date();
    past.setMonth(past.getMonth() - 6);

    const result = await yahooFinance.chart(symbol, {
        period1: past,
        period2: now,
        interval: "1d"
    });

    const closes = result.quotes.map(q => q.close).filter(Boolean);
    return closes;
}

// =====================
// SIGNAL
// =====================
function getSignal(closes) {
    const ma20 = SMA.calculate({ period: 20, values: closes });
    const ma50 = SMA.calculate({ period: 50, values: closes });
    const rsi = RSI.calculate({ period: 14, values: closes });

    const lastClose = closes.at(-1);
    const lastMA20 = ma20.at(-1);
    const lastMA50 = ma50.at(-1);
    const lastRSI = rsi.at(-1);

    if (
        lastClose > lastMA20 &&
        lastMA20 > lastMA50 &&
        lastRSI > 55 &&
        lastRSI < 70
    ) {
        return true;
    }

    return false;
}

// =====================
// OPEN TRADE
// =====================
function openTrade(symbol, price) {
    const sl = price * 0.97;
    const risk = price - sl;
    const tp = price + risk * CONFIG.rrRatio;

    const maxRisk = balance * CONFIG.riskPercent;
    const lot = Math.floor(maxRisk / risk);

    const trade = {
        symbol,
        entry: price,
        sl,
        tp,
        lot,
        status: "OPEN"
    };

    portfolio.push(trade);
    console.log(`🟢 OPEN ${symbol} @ ${price}`);
}

// =====================
// CHECK TRADE
// =====================
function checkTrades(symbol, price) {
    portfolio.forEach(trade => {
        if (trade.symbol !== symbol || trade.status !== "OPEN") return;

        if (price <= trade.sl) {
            trade.status = "LOSS";
            balance -= balance * CONFIG.riskPercent;
            console.log(`❌ SL HIT ${symbol}`);
        }

        if (price >= trade.tp) {
            trade.status = "WIN";
            balance += balance * CONFIG.riskPercent * CONFIG.rrRatio;
            console.log(`🎯 TP HIT ${symbol}`);
        }
    });
}

// =====================
// SAVE JOURNAL
// =====================
function saveJournal() {
    fs.writeFileSync("journal.json", JSON.stringify(portfolio, null, 2));
}

// =====================
// MAIN LOOP
// =====================
async function run() {
    console.log("🚀 Paper Trading Start\n");

    for (let stock of STOCKS) {
        const closes = await getData(stock);
        if (!closes.length) continue;

        const lastPrice = closes.at(-1);

        // check existing trades
        checkTrades(stock, lastPrice);

        // open new trade
        const hasOpen = portfolio.find(
            t => t.symbol === stock && t.status === "OPEN"
        );

        if (!hasOpen && getSignal(closes)) {
            openTrade(stock, lastPrice);
        }
    }

    saveJournal();

    console.log(`💰 Balance: ${balance.toFixed(0)}\n`);
}

// =====================
// LOOP EVERY 1 HOUR
// =====================
setInterval(run, 60 * 60 * 1000);

// RUN FIRST
run();