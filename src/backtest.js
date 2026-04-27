import YahooFinance from "yahoo-finance2";
import { SMA, RSI } from "technicalindicators";
import fs from "fs";

// =====================
const yahooFinance = new YahooFinance();

const CONFIG = {
    initialBalance: 10000000,
    riskPercent: 0.02,
    rrRatio: 2
};

// =====================
// LOAD STOCKS
// =====================
const STOCKS = JSON.parse(fs.readFileSync("src/stocks.json"));

// =====================
// FETCH DATA (1 TAHUN)
// =====================
async function getData(symbol) {
    const now = new Date();
    const past = new Date();
    past.setFullYear(past.getFullYear() - 1);

    const result = await yahooFinance.chart(symbol, {
        period1: past,
        period2: now,
        interval: "1d"
    });

    return result.quotes.map(q => q.close).filter(Boolean);
}

// =====================
// SCORING
// =====================
function scoring(closes, i) {
    const slice = closes.slice(0, i);

    const ma20 = SMA.calculate({ period: 20, values: slice });
    const ma50 = SMA.calculate({ period: 50, values: slice });
    const rsi = RSI.calculate({ period: 14, values: slice });

    if (ma50.length < 1) return 0;

    const lastClose = slice.at(-1);
    const lastMA20 = ma20.at(-1);
    const lastMA50 = ma50.at(-1);
    const lastRSI = rsi.at(-1);

    let score = 0;

    if (lastClose > lastMA20 && lastMA20 > lastMA50) score += 30;
    if (lastRSI >= 55 && lastRSI <= 70) score += 20;

    return score;
}

// =====================
// BACKTEST
// =====================
async function backtest(symbol) {
    const closes = await getData(symbol);

    let balance = CONFIG.initialBalance;
    let wins = 0;
    let losses = 0;

    for (let i = 50; i < closes.length; i++) {
        const score = scoring(closes, i);

        if (score < 50) continue;

        const entry = closes[i];
        const sl = entry * 0.97;
        const risk = entry - sl;
        const tp = entry + risk * CONFIG.rrRatio;

        let result = null;

        for (let j = i + 1; j < closes.length; j++) {
            if (closes[j] <= sl) {
                result = "LOSS";
                losses++;
                balance -= balance * CONFIG.riskPercent;
                break;
            }

            if (closes[j] >= tp) {
                result = "WIN";
                wins++;
                balance += balance * CONFIG.riskPercent * CONFIG.rrRatio;
                break;
            }
        }
    }

    return {
        symbol,
        balance,
        wins,
        losses,
        total: wins + losses,
        winrate: (wins / (wins + losses) * 100 || 0).toFixed(2)
    };
}

// =====================
// RUN
// =====================
(async () => {
    console.log("🚀 Running Backtest...\n");

    for (let stock of STOCKS) {
        try {
            const res = await backtest(stock);

            console.log(`
📊 ${res.symbol}
Trades: ${res.total}
Win: ${res.wins}
Loss: ${res.losses}
Winrate: ${res.winrate}%
Balance: ${res.balance.toFixed(0)}
      `);

        } catch (err) {
            console.log(`❌ ${stock} error`);
        }
    }

    console.log("\n✅ Backtest selesai");
})();