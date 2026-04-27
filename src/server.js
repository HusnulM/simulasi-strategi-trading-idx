import express from "express";
import fs from "fs";

const app = express();
const PORT = 3000;

// =====================
// GET JOURNAL
// =====================
app.get("/api/journal", (req, res) => {
    try {
        const data = fs.readFileSync("./journal.json");
        res.json(JSON.parse(data));
    } catch {
        res.json([]);
    }
});

// =====================
// GET BALANCE
// =====================
app.get("/api/balance", (req, res) => {
    try {
        const data = fs.readFileSync("./journal.json");
        const trades = JSON.parse(data);

        let balance = 10000000;

        trades.forEach(t => {
            if (t.status === "WIN") balance *= 1.04;
            if (t.status === "LOSS") balance *= 0.98;
        });

        res.json({ balance });
    } catch {
        res.json({ balance: 0 });
    }
});

// =====================
app.use(express.static("public"));

app.listen(PORT, () => {
    console.log(`🚀 Dashboard: http://localhost:${PORT}`);
});