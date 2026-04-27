import YahooFinance from "yahoo-finance2";
import { SMA, RSI } from "technicalindicators";
import fs from "fs";

const yahooFinance = new YahooFinance();
const STOCKS = JSON.parse(fs.readFileSync("src/stocks.json"));

const INITIAL_BALANCE = 10000000;
const RISK = 0.02;

// =====================
// FETCH DATA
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
// BACKTEST CORE
// =====================
function runStrategy(closes, params) {
    let balance = INITIAL_BALANCE;
    let wins = 0;
    let losses = 0;

    for (let i = 50; i < closes.length; i++) {
        const slice = closes.slice(0, i);

        const ma20 = SMA.calculate({ period: 20, values: slice });
        const ma50 = SMA.calculate({ period: 50, values: slice });
        const rsi = RSI.calculate({ period: 14, values: slice });

        if (!ma50.length) continue;

        const lastClose = slice.at(-1);
        const lastMA20 = ma20.at(-1);
        const lastMA50 = ma50.at(-1);
        const lastRSI = rsi.at(-1);

        let score = 0;

        if (lastClose > lastMA20 && lastMA20 > lastMA50) score += 30;
        if (lastRSI >= params.rsiMin && lastRSI <= params.rsiMax) score += 20;

        if (score < params.scoreThreshold) continue;

        const entry = closes[i];
        const sl = entry * 0.97;
        const risk = entry - sl;
        const tp = entry + risk * params.rr;

        for (let j = i + 1; j < closes.length; j++) {
            if (closes[j] <= sl) {
                losses++;
                balance -= balance * RISK;
                break;
            }
            if (closes[j] >= tp) {
                wins++;
                balance += balance * RISK * params.rr;
                break;
            }
        }
    }

    const total = wins + losses;
    const winrate = total ? (wins / total) * 100 : 0;

    return {
        balance,
        winrate,
        trades: total
    };
}

// =====================
// OPTIMIZER
// =====================
async function optimize() {
    console.log("🚀 Optimizing...\n");

    let results = [];

    const dataMap = {};

    // preload data
    for (let stock of STOCKS) {
        dataMap[stock] = await getData(stock);
    }

    for (let rsiMin = 50; rsiMin <= 60; rsiMin += 5) {
        for (let rsiMax = 65; rsiMax <= 75; rsiMax += 5) {
            for (let rr = 1.5; rr <= 3; rr += 0.5) {
                for (let scoreThreshold = 40; scoreThreshold <= 70; scoreThreshold += 10) {

                    let totalBalance = 0;
                    let totalTrades = 0;
                    let totalWinrate = 0;

                    for (let stock of STOCKS) {
                        const closes = dataMap[stock];
                        if (!closes) continue;

                        const res = runStrategy(closes, {
                            rsiMin,
                            rsiMax,
                            rr,
                            scoreThreshold
                        });

                        totalBalance += res.balance;
                        totalTrades += res.trades;
                        totalWinrate += res.winrate;
                    }

                    results.push({
                        rsiMin,
                        rsiMax,
                        rr,
                        scoreThreshold,
                        balance: totalBalance,
                        trades: totalTrades,
                        winrate: totalWinrate / STOCKS.length
                    });
                }
            }
        }
    }

    // SORT BEST
    results.sort((a, b) => b.balance - a.balance);

    console.log("🏆 TOP STRATEGY:\n");

    results.slice(0, 5).forEach((r, i) => {
        console.log(`
#${i + 1}
RSI: ${r.rsiMin}-${r.rsiMax}
RR: ${r.rr}
Score: ${r.scoreThreshold}

Balance: ${r.balance.toFixed(0)}
Trades: ${r.trades}
Winrate: ${r.winrate.toFixed(2)}%
`);
    });
}

optimize();