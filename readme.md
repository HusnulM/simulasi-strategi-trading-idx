# 🚀 AI Trading System (Node.js)

Sistem trading otomatis berbasis:
- 📊 Multi Timeframe Analysis (Daily + H1)
- 🧠 AI Adaptive Strategy (auto tuning parameter)
- 📈 Market Data dari Yahoo Finance
- 🤖 Telegram Bot (notifikasi + command)
- 💰 Paper Trading (simulasi tanpa uang real)

---

# 🧠 FITUR UTAMA

✅ Scan saham otomatis  
✅ Adaptive strategy (parameter berubah sendiri)  
✅ Multi timeframe confirmation  
✅ Auto entry + SL + TP  
✅ Paper trading (tracking balance)  
✅ Kirim chart ke Telegram  
✅ Command bot:
- `/status`
- `/chart BBCA.JK`

---

# 🧱 TECH STACK

| Component        | Technology |
|----------------|-----------|
| Runtime        | Node.js (ES Module) |
| Market Data    | yahoo-finance2 |
| Indicator      | technicalindicators |
| HTTP Client    | axios |
| Env Config     | dotenv |
| Chart Image    | chartjs-node-canvas |
| Form Upload    | form-data |
| Messaging      | Telegram Bot API |

---

# 📦 DEPENDENCIES

Install semua dependency:

```bash
npm install yahoo-finance2 technicalindicators axios dotenv chartjs-node-canvas form-data

📁 STRUKTUR PROJECT
project/src/
├── ai_trader.js
├── stocks.json
├── journal.json (auto generate)
├── .env
└── README.md
⚙️ SETUP STEP-BY-STEP
1. Install Node.js

Pastikan sudah install Node.js (v18+)

Cek:

node -v
2. Install Dependencies
npm install yahoo-finance2 technicalindicators axios dotenv chartjs-node-canvas form-data
3. Buat File .env
TELEGRAM_BOT_TOKEN=ISI_TOKEN_BOT
TELEGRAM_CHAT_ID=ISI_CHAT_ID
4. Cara Dapetin TELEGRAM BOT TOKEN
Buka Telegram
Cari: @BotFather

Ketik:

/start
/newbot
Ikuti instruksi
Copy token
5. Cara Dapetin CHAT ID

Buka:

https://api.telegram.org/bot<YOUR_TOKEN>/getUpdates
Kirim pesan ke bot dulu (misal: "test")

Lihat hasil JSON:

"chat": {
    "id": 123456789
}
Itu adalah CHAT_ID
6. Buat stocks.json

Contoh:

[
  "BBCA.JK",
  "BBNI.JK",
  "TLKM.JK",
  "ASII.JK"
]
7. Jalankan Program
node ai_trader.js
📊 CARA KERJA SYSTEM
🔄 Loop setiap 1 jam:
Ambil data market (Yahoo Finance)
Detect trend (Daily)
Cari entry (H1)
Apply AI parameter terbaik
Open trade (paper trading)
Monitor TP / SL
Kirim notif Telegram
📲 TELEGRAM COMMAND

Di chat bot lo:

/status

👉 cek balance

/chart BBCA.JK

👉 lihat chart saham

📈 OUTPUT CONTOH
🟢 OPEN BBNI.JK
Entry: 5900
SL: 5700
TP: 6300
🎯 TP BBNI.JK
Balance: 10,400,000
⚠️ DISCLAIMER

⚠️ Ini sistem paper trading (simulasi)
⚠️ Bukan financial advice
⚠️ Jangan langsung pakai uang real tanpa testing