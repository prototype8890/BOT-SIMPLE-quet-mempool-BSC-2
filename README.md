# 🤖 BSC Mempool Scanner Bot - Full Version

Bot quét mempool Binance Smart Chain (BSC) để tìm token mới launch với **multiple advanced filters** bao gồm vanity address detection, contract similarity, tax, liquidity, và security checks. Hoàn toàn **miễn phí** sử dụng free APIs.

## ✨ Highlights

- 🔍 **Real-time mempool scanning**: Phát hiện token mới ngay khi add liquidity
- 🚫 **Vanity address filter**: Block >80% scams với repeating patterns (4444, 8888, v.v.)
- 🛡️ **Contract similarity**: Detect scam farmers tạo nhiều honeypot contracts
- ⚙️ **Highly configurable**: Tất cả filters có thể điều chỉnh qua .env
- 📱 **Smart Telegram alerts**: Full address cho safe tokens, masked address cho vanity
- 🤝 **Maestro integration**: Compatible với Maestro Bot qua Scraper
- 💰 **Zero cost**: Sử dụng 100% free APIs (GoPlus, Honeypot.is)
- ⚡ **Zero delay**: Most filters là local checks hoặc dùng data từ existing API calls

## 🎯 Features

### Anti-Scam Filters (Priority)

✅ **Vanity Address Detection** (Zero cost, instant)
- Block addresses kết thúc với repeating patterns
- Patterns: 4444, 8888, 6666, 0000, 1111, 9999, aaaa, bbbb, cccc, dddd, eeee, ffff
- Gửi masked alert để Maestro không auto-buy
- Effectiveness: 80%+ scams blocked

✅ **Contract Similarity** (Free via GoPlus)
- Same creator check: Detect scammers farming nhiều contracts
- Verified contract check: Flag unverified high-risk contracts
- Effectiveness: 70%+ scams blocked

### Standard Filters

📊 **Tax Filters**
- MAX_BUY_TAX: Giới hạn buy tax (%)
- MAX_SELL_TAX: Giới hạn sell tax (%)

💰 **Liquidity Filters**
- MIN_LIQUIDITY: Liquidity tối thiểu (BNB)
- MAX_LIQUIDITY: Liquidity tối đa (BNB)

👥 **Holder Filters**
- MIN_HOLDERS: Số holders tối thiểu
- MAX_HOLDERS: Số holders tối đa
- MAX_TOP10_HOLDER_PERCENT: % tối đa top 10 holders nắm giữ

🔒 **Security Checks** (Enable/Disable)
- CHECK_HONEYPOT: Detect honeypot tokens
- CHECK_TAX_MODIFY: Detect khả năng modify tax
- CHECK_SUSPICIOUS_FUNCTIONS: Detect blacklist/whitelist/external calls
- CHECK_HIDDEN_OWNER: Detect hidden owner
- CHECK_TRADING_COOLDOWN: Detect trading cooldown
- CHECK_OWNERSHIP_RENOUNCED: Check ownership renounced

## 📦 Installation

### Prerequisites

- Node.js >= 16.0.0
- npm hoặc yarn
- BSC node provider (NodeReal, Ankr, QuickNode)
- (Optional) Telegram Bot Token

### Setup Steps

1. **Clone/Download project**
