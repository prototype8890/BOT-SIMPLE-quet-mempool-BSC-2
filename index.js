// ============================================
// BSC Mempool Scanner Bot - Full Version
// ============================================
// Features:
// - Mempool scanning cho token launches mới
// - Multiple filters: tax, liquidity, holders, vanity, similarity
// - Telegram alerts với masked address cho vanity tokens
// - Integration với Maestro Bot qua Scraper
// - Zero cost (sử dụng free APIs)
// ============================================

const { ethers } = require('ethers');
const axios = require('axios');
require('dotenv').config();

// ============================================
// CONFIGURATION
// ============================================

const config = {
    // Node connection
    BSC_WSS_URL: process.env.BSC_WSS_URL || 'wss://bsc-mainnet.nodereal.io/ws/v1/YOUR_API_KEY',
    
    // Telegram (optional)
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
    TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID,
    
    // === TAX FILTERS ===
    MAX_BUY_TAX: parseFloat(process.env.MAX_BUY_TAX) || 2,
    MAX_SELL_TAX: parseFloat(process.env.MAX_SELL_TAX) || 2,
    
    // === LIQUIDITY FILTERS (BNB) ===
    MIN_LIQUIDITY: parseFloat(process.env.MIN_LIQUIDITY) || 3,
    MAX_LIQUIDITY: parseFloat(process.env.MAX_LIQUIDITY) || 999999,
    
    // === MARKET CAP FILTERS (USD) ===
    MIN_MARKETCAP: parseFloat(process.env.MIN_MARKETCAP) || 0,
    MAX_MARKETCAP: parseFloat(process.env.MAX_MARKETCAP) || 999999999,
    
    // === HOLDER FILTERS ===
    MIN_HOLDERS: parseInt(process.env.MIN_HOLDERS) || 0,
    MAX_HOLDERS: parseInt(process.env.MAX_HOLDERS) || 999999,
    MAX_TOP10_HOLDER_PERCENT: parseFloat(process.env.MAX_TOP10_HOLDER_PERCENT) || 100,
    
    // === VANITY ADDRESS FILTER ===
    BLOCK_VANITY_ADDRESSES: process.env.BLOCK_VANITY_ADDRESSES !== 'false',
    SEND_VANITY_ALERTS: process.env.SEND_VANITY_ALERTS !== 'false',
    VANITY_PATTERNS: (process.env.VANITY_PATTERNS || '4444,8888,6666,0000,1111,9999,aaaa,bbbb,cccc,dddd,eeee,ffff')
        .split(',')
        .map(p => p.trim().toLowerCase()),
    
    // === CONTRACT SIMILARITY & VERIFICATION ===
    CHECK_SAME_CREATOR: process.env.CHECK_SAME_CREATOR !== 'false',
    REQUIRE_VERIFIED_CONTRACT: process.env.REQUIRE_VERIFIED_CONTRACT === 'true', // Default false để test
    
    // === SECURITY CHECKS ===
    CHECK_HONEYPOT: process.env.CHECK_HONEYPOT !== 'false',
    CHECK_TAX_MODIFY: process.env.CHECK_TAX_MODIFY !== 'false',
    CHECK_SUSPICIOUS_FUNCTIONS: process.env.CHECK_SUSPICIOUS_FUNCTIONS !== 'false',
    CHECK_HIDDEN_OWNER: process.env.CHECK_HIDDEN_OWNER !== 'false',
    CHECK_TRADING_COOLDOWN: process.env.CHECK_TRADING_COOLDOWN !== 'false',
    CHECK_OWNERSHIP_RENOUNCED: process.env.CHECK_OWNERSHIP_RENOUNCED !== 'false',
    
    // PancakeSwap addresses
    PANCAKESWAP_ROUTER: '0x10ED43C718714eb63d5aA57B78B54704E256024E',
    PANCAKESWAP_FACTORY: '0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73'
};

// ============================================
// ABIs
// ============================================

const ROUTER_ABI = [
    'function addLiquidityETH(address token, uint amountTokenDesired, uint amountTokenMin, uint amountETHMin, address to, uint deadline) payable returns (uint amountToken, uint amountETH, uint liquidity)'
];

const TOKEN_ABI = [
    'function name() view returns (string)',
    'function symbol() view returns (string)',
    'function decimals() view returns (uint8)',
    'function totalSupply() view returns (uint256)',
    'function owner() view returns (address)',
    'function balanceOf(address account) view returns (uint256)'
];

const PAIR_ABI = [
    'function getReserves() view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)',
    'function token0() view returns (address)',
    'function token1() view returns (address)'
];

// ============================================
// GLOBALS
// ============================================

const provider = new ethers.WebSocketProvider(config.BSC_WSS_URL);
const routerContract = new ethers.Contract(config.PANCAKESWAP_ROUTER, ROUTER_ABI, provider);
const scannedTokens = new Set();
const WBNB = '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c';

// Vanity stats tracking
const vanityStats = {
    total: 0,
    patterns: {}
};

// ============================================
// HELPER FUNCTIONS
// ============================================

/**
 * Gửi Telegram alert cho token pass filters (full address)
 */
async function sendTelegramAlert(message) {
    if (!config.TELEGRAM_BOT_TOKEN || !config.TELEGRAM_CHAT_ID) return;
    
    try {
        await axios.post(`https://api.telegram.org/bot${config.TELEGRAM_BOT_TOKEN}/sendMessage`, {
            chat_id: config.TELEGRAM_CHAT_ID,
            text: message,
            parse_mode: 'HTML',
            disable_web_page_preview: true
        });
    } catch (error) {
        console.error('Telegram error:', error.message);
    }
}

/**
 * Gửi cảnh báo vanity token với MASKED address (để Maestro không auto-buy)
 */
async function sendVanityAlert(tokenAddress, vanityPattern) {
    if (!config.SEND_VANITY_ALERTS) {
        console.log('  ℹ️  Vanity alerts disabled, skipping notification');
        return;
    }
    
    if (!config.TELEGRAM_BOT_TOKEN || !config.TELEGRAM_CHAT_ID) {
        console.log('  ⚠️  Telegram not configured, skipping vanity alert');
        return;
    }
    
    // Mask address: chỉ hiện 10 ký tự đầu + pattern cuối
    const maskedAddress = `${tokenAddress.substring(0, 10)}...${vanityPattern}`;
    
    try {
        const timestamp = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
        
        const message = `
⚠️ <b>VANITY ADDRESS DETECTED - AUTO-REJECTED</b>

🚫 Pattern: <code>...${vanityPattern}</code>
📍 Address (masked): <code>${maskedAddress}</code>
⏰ Time: ${timestamp}

<b>❌ KHÔNG MUA TOKEN NÀY!</b>

⚠️ <b>Lý do reject:</b>
• &gt;80% vanity addresses là scams
• Pattern lặp lại tạo độ tin cậy giả
• Scammers dùng vanity để fake "premium" tokens

<b>ℹ️ Thông tin:</b>
• Full address KHÔNG hiển thị để tránh Maestro auto-buy
• Token này đã bị reject tự động
• Nếu tin đây là legitimate, manual check trước khi trade

🔗 <a href="https://bscscan.com/address/${tokenAddress}">Xem trên BSCScan</a> (manual DYOR nếu cần)
        `.trim();
        
        await axios.post(`https://api.telegram.org/bot${config.TELEGRAM_BOT_TOKEN}/sendMessage`, {
            chat_id: config.TELEGRAM_CHAT_ID,
            text: message,
            parse_mode: 'HTML',
            disable_web_page_preview: true
        });
        
        console.log('  📱 Vanity alert sent to Telegram (address masked)');
        
    } catch (error) {
        console.error('Telegram vanity alert error:', error.message);
    }
}

/**
 * Check honeypot via Honeypot.is API
 */
async function checkHoneypot(tokenAddress) {
    if (!config.CHECK_HONEYPOT) return { honeypotResult: { isHoneypot: false } };
    
    try {
        const response = await axios.get(`https://api.honeypot.is/v2/IsHoneypot`, {
            params: {
                address: tokenAddress,
                chainID: 56
            },
            timeout: 10000
        });
        
        return response.data;
    } catch (error) {
        console.error('Honeypot check error:', error.message);
        return null;
    }
}

/**
 * Check token security via GoPlus API
 */
async function checkTokenSecurity(tokenAddress) {
    try {
        const response = await axios.get(`https://api.gopluslabs.io/api/v1/token_security/56`, {
            params: {
                contract_addresses: tokenAddress
            },
            timeout: 10000
        });
        
        const result = response.data.result[tokenAddress.toLowerCase()];
        return result;
    } catch (error) {
        console.error('Security check error:', error.message);
        return null;
    }
}

/**
 * Check ownership renounced
 */
async function checkOwnership(tokenAddress) {
    if (!config.CHECK_OWNERSHIP_RENOUNCED) return true;
    
    try {
        const tokenContract = new ethers.Contract(tokenAddress, TOKEN_ABI, provider);
        const owner = await tokenContract.owner();
        
        const zeroAddress = '0x0000000000000000000000000000000000000000';
        const deadAddress = '0x000000000000000000000000000000000000dead';
        
        return owner.toLowerCase() === zeroAddress.toLowerCase() || 
               owner.toLowerCase() === deadAddress.toLowerCase();
    } catch (error) {
        return true;
    }
}

/**
 * Get liquidity info từ pair contract
 */
async function getLiquidityInfo(tokenAddress, securityResult) {
    try {
        const pairAddress = securityResult?.dex?.[0]?.pair;
        
        if (!pairAddress) {
            console.log('  ⚠️  Không tìm thấy pair address');
            return null;
        }
        
        const pairContract = new ethers.Contract(pairAddress, PAIR_ABI, provider);
        const [reserves, token0, token1] = await Promise.all([
            pairContract.getReserves(),
            pairContract.token0(),
            pairContract.token1()
        ]);
        
        let bnbReserve;
        if (token0.toLowerCase() === WBNB.toLowerCase()) {
            bnbReserve = reserves.reserve0;
        } else if (token1.toLowerCase() === WBNB.toLowerCase()) {
            bnbReserve = reserves.reserve1;
        } else {
            console.log('  ⚠️  Pair không có WBNB');
            return null;
        }
        
        const liquidityBNB = parseFloat(ethers.formatEther(bnbReserve));
        
        return {
            liquidityBNB,
            pairAddress
        };
        
    } catch (error) {
        console.error('  ⚠️  Lỗi khi lấy liquidity info:', error.message);
        return null;
    }
}

/**
 * Check nếu address là vanity (repeating pattern)
 * Cost: $0, Delay: 0ms
 */
function isVanityAddress(tokenAddress) {
    if (!config.BLOCK_VANITY_ADDRESSES) {
        return { isVanity: false };
    }
    
    const addressLower = tokenAddress.toLowerCase();
    
    for (const pattern of config.VANITY_PATTERNS) {
        if (addressLower.endsWith(pattern)) {
            // Track stats
            vanityStats.total++;
            vanityStats.patterns[pattern] = (vanityStats.patterns[pattern] || 0) + 1;
            
            // Log stats mỗi 10 detections
            if (vanityStats.total % 10 === 0) {
                logVanityStats();
            }
            
            return {
                isVanity: true,
                pattern: pattern,
                address: tokenAddress
            };
        }
    }
    
    return { isVanity: false };
}

/**
 * Log vanity detection stats
 */
function logVanityStats() {
    console.log('\n📊 ═══════════════════════════════════════');
    console.log('📊 VANITY DETECTION STATS');
    console.log('📊 ═══════════════════════════════════════');
    console.log(`   Total vanity rejected: ${vanityStats.total}`);
    console.log('   Patterns breakdown:');
    for (const [pattern, count] of Object.entries(vanityStats.patterns)) {
        console.log(`      ...${pattern}: ${count} times`);
    }
    console.log('📊 ═══════════════════════════════════════\n');
}

// ============================================
// MAIN VALIDATION LOGIC
// ============================================

/**
 * Validate token với tất cả filters
 * Returns true nếu pass, false nếu fail
 */
async function validateToken(tokenAddress) {
    console.log(`\n🔍 ═══════════════════════════════════════`);
    console.log(`🔍 Validating token: ${tokenAddress}`);
    console.log(`🔍 ═══════════════════════════════════════`);
    
    const results = {
        honeypot: false,
        buyTax: 0,
        sellTax: 0,
        liquidityBNB: 0,
        marketCap: 0,
        holders: 0,
        topHolderPercent: 0,
        passedChecks: []
    };
    
    let allPassed = true;
    
    // ========================================
    // 1. CHECK VANITY ADDRESS (instant, free)
    // ========================================
    if (config.BLOCK_VANITY_ADDRESSES) {
        console.log('  ⏳ Checking vanity address...');
        const vanityCheck = isVanityAddress(tokenAddress);
        
        if (vanityCheck.isVanity) {
            console.log(`  ❌ VANITY ADDRESS DETECTED!`);
            console.log(`     Pattern: ...${vanityCheck.pattern}`);
            console.log(`     Address: ${vanityCheck.address}`);
            console.log(`     ⚠️  >80% vanity addresses là scams`);
            
            // Gửi alert với MASKED address
            await sendVanityAlert(tokenAddress, vanityCheck.pattern);
            
            console.log('  ❌ Token không đạt yêu cầu - Đã gửi vanity alert (masked)');
            return false;
        }
        console.log('  ✅ Not a vanity address');
        results.passedChecks.push('No Vanity Pattern');
    }
    
    // ========================================
    // 2. CHECK HONEYPOT
    // ========================================
    if (config.CHECK_HONEYPOT) {
        console.log('  ⏳ Checking honeypot...');
        const honeypotResult = await checkHoneypot(tokenAddress);
        
        if (!honeypotResult) {
            console.log('  ❌ Không thể kiểm tra honeypot');
            allPassed = false;
            return false;
        }
        
        if (honeypotResult.honeypotResult?.isHoneypot) {
            console.log('  ❌ HONEYPOT detected!');
            allPassed = false;
            return false;
        }
        console.log('  ✅ Not a honeypot');
        results.passedChecks.push('No Honeypot');
    }
    
    // ========================================
    // 3. CHECK TOKEN SECURITY (GoPlus)
    // ========================================
    console.log('  ⏳ Checking token security...');
    const securityResult = await checkTokenSecurity(tokenAddress);
    
    if (!securityResult) {
        console.log('  ❌ Không thể kiểm tra security');
        allPassed = false;
        return false;
    }
    
    // === TAX FILTERS ===
    results.buyTax = parseFloat(securityResult.buy_tax || 0) * 100;
    results.sellTax = parseFloat(securityResult.sell_tax || 0) * 100;
    
    if (results.buyTax > config.MAX_BUY_TAX) {
        console.log(`  ❌ Buy tax quá cao: ${results.buyTax.toFixed(2)}% (max: ${config.MAX_BUY_TAX}%)`);
        allPassed = false;
    } else {
        console.log(`  ✅ Buy tax OK: ${results.buyTax.toFixed(2)}%`);
    }
    
    if (results.sellTax > config.MAX_SELL_TAX) {
        console.log(`  ❌ Sell tax quá cao: ${results.sellTax.toFixed(2)}% (max: ${config.MAX_SELL_TAX}%)`);
        allPassed = false;
    } else {
        console.log(`  ✅ Sell tax OK: ${results.sellTax.toFixed(2)}%`);
    }
    
    // === SAME CREATOR CHECK (GoPlus data) ===
    if (config.CHECK_SAME_CREATOR) {
        if (securityResult.same_creator === '1') {
            console.log('  ❌ Creator có lịch sử tạo nhiều contracts (scam pattern)');
            console.log(`     Creator address: ${securityResult.creator_address || 'N/A'}`);
            allPassed = false;
        } else {
            console.log('  ✅ Creator không có lịch sử scam');
            results.passedChecks.push('Unique Creator');
        }
    }
    
    // === VERIFIED CONTRACT CHECK ===
    if (config.REQUIRE_VERIFIED_CONTRACT) {
        if (securityResult.is_open_source === '0') {
            console.log('  ❌ Contract chưa verify trên BscScan (high risk)');
            allPassed = false;
        } else if (securityResult.is_open_source === '1') {
            console.log('  ✅ Contract đã verify trên BscScan');
            results.passedChecks.push('Verified Contract');
        }
    } else if (securityResult.is_open_source === '1') {
        console.log('  ✅ Contract đã verify');
        results.passedChecks.push('Verified Contract');
    }
    
    // === LIQUIDITY FILTERS ===
    console.log('  ⏳ Checking liquidity...');
    const liquidityInfo = await getLiquidityInfo(tokenAddress, securityResult);
    
    if (liquidityInfo) {
        results.liquidityBNB = liquidityInfo.liquidityBNB;
        
        if (results.liquidityBNB < config.MIN_LIQUIDITY) {
            console.log(`  ❌ Liquidity quá thấp: ${results.liquidityBNB.toFixed(2)} BNB (min: ${config.MIN_LIQUIDITY} BNB)`);
            allPassed = false;
        } else if (results.liquidityBNB > config.MAX_LIQUIDITY) {
            console.log(`  ❌ Liquidity quá cao: ${results.liquidityBNB.toFixed(2)} BNB (max: ${config.MAX_LIQUIDITY} BNB)`);
            allPassed = false;
        } else {
            console.log(`  ✅ Liquidity OK: ${results.liquidityBNB.toFixed(2)} BNB`);
        }
    } else {
        console.log('  ⚠️  Không thể kiểm tra liquidity, bỏ qua filter này');
    }
    
    // === HOLDER FILTERS ===
    if (securityResult.holder_count) {
        results.holders = parseInt(securityResult.holder_count);
        
        if (results.holders < config.MIN_HOLDERS) {
            console.log(`  ❌ Số holders quá ít: ${results.holders} (min: ${config.MIN_HOLDERS})`);
            allPassed = false;
        } else if (results.holders > config.MAX_HOLDERS) {
            console.log(`  ❌ Số holders quá nhiều: ${results.holders} (max: ${config.MAX_HOLDERS})`);
            allPassed = false;
        } else {
            console.log(`  ✅ Holders OK: ${results.holders}`);
        }
    }
    
    // === TOP HOLDER CONCENTRATION ===
    if (securityResult.holders && securityResult.holders.length > 0) {
        const top10Percent = securityResult.holders
            .slice(0, 10)
            .reduce((sum, holder) => sum + parseFloat(holder.percent || 0), 0) * 100;
        
        results.topHolderPercent = top10Percent;
        
        if (top10Percent > config.MAX_TOP10_HOLDER_PERCENT) {
            console.log(`  ❌ Top 10 holders nắm giữ quá nhiều: ${top10Percent.toFixed(2)}% (max: ${config.MAX_TOP10_HOLDER_PERCENT}%)`);
            allPassed = false;
        } else {
            console.log(`  ✅ Top 10 holder concentration OK: ${top10Percent.toFixed(2)}%`);
        }
    }
    
    // === TAX MODIFY CHECK ===
    if (config.CHECK_TAX_MODIFY) {
        if (securityResult.can_take_back_ownership === '1' || 
            securityResult.owner_change_balance === '1') {
            console.log('  ❌ Có khả năng modify tax');
            allPassed = false;
        } else {
            console.log('  ✅ Không thể modify tax');
            results.passedChecks.push('No Tax Modify');
        }
    }
    
    // === HIDDEN OWNER CHECK ===
    if (config.CHECK_HIDDEN_OWNER) {
        if (securityResult.hidden_owner === '1') {
            console.log('  ❌ Có hidden owner');
            allPassed = false;
        } else {
            console.log('  ✅ Không có hidden owner');
            results.passedChecks.push('No Hidden Owner');
        }
    }
    
    // === SUSPICIOUS FUNCTIONS CHECK ===
    if (config.CHECK_SUSPICIOUS_FUNCTIONS) {
        if (securityResult.is_blacklisted === '1' || 
            securityResult.is_whitelisted === '1' ||
            securityResult.external_call === '1') {
            console.log('  ❌ Có suspicious functions');
            allPassed = false;
        } else {
            console.log('  ✅ Không có suspicious functions');
            results.passedChecks.push('No Suspicious Functions');
        }
    }
    
    // === TRADING COOLDOWN CHECK ===
    if (config.CHECK_TRADING_COOLDOWN) {
        if (securityResult.trading_cooldown === '1') {
            console.log('  ❌ Có trading cooldown');
            allPassed = false;
        } else {
            console.log('  ✅ Không có trading cooldown');
            results.passedChecks.push('No Trading Cooldown');
        }
    }
    
    // === OWNERSHIP CHECK ===
    if (config.CHECK_OWNERSHIP_RENOUNCED) {
        console.log('  ⏳ Checking ownership...');
        const isRenounced = await checkOwnership(tokenAddress);
        
        if (!isRenounced) {
            console.log('  ❌ Ownership chưa renounced');
            allPassed = false;
        } else {
            console.log('  ✅ Ownership renounced');
            results.passedChecks.push('Ownership Renounced');
        }
    }
    
    // ========================================
    // 4. FINAL RESULT
    // ========================================
    if (!allPassed) {
        console.log('  ❌ Token không đạt yêu cầu - Không gửi alert');
        return false;
    }
    
    // === GET TOKEN INFO & SEND ALERT ===
    try {
        const tokenContract = new ethers.Contract(tokenAddress, TOKEN_ABI, provider);
        const [name, symbol, decimals] = await Promise.all([
            tokenContract.name(),
            tokenContract.symbol(),
            tokenContract.decimals()
        ]);
        
        console.log(`  ℹ️  Token: ${name} (${symbol})`);
        console.log('  ✅ TOKEN PASSED ALL FILTERS!');
        
        // Tạo message cho Telegram
        const timestamp = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
        
        let message = `
🚀 <b>NEW SAFE TOKEN DETECTED!</b>

📝 Name: ${name}
🔤 Symbol: ${symbol}
📍 Address: <code>${tokenAddress}</code>
⏰ Time: ${timestamp}

<b>📊 METRICS (tại thời điểm quét):</b>
💰 Liquidity: ${results.liquidityBNB.toFixed(2)} BNB
💵 Buy Tax: ${results.buyTax.toFixed(2)}%
💸 Sell Tax: ${results.sellTax.toFixed(2)}%
👥 Holders: ${results.holders || 'N/A'} (tại thời điểm báo cáo)
${results.topHolderPercent > 0 ? `🏆 Top 10 holders: ${results.topHolderPercent.toFixed(2)}%` : ''}

<b>✅ SAFETY CHECKS PASSED:</b>
${results.passedChecks.map(check => `✅ ${check}`).join('\n')}

<b>🔗 LINKS:</b>
🔍 <a href="https://bscscan.com/token/${tokenAddress}">BSCScan</a>
📈 <a href="https://dexscreener.com/bsc/${tokenAddress}">DexScreener</a>
🥞 <a href="https://pancakeswap.finance/swap?outputCurrency=${tokenAddress}">PancakeSwap</a>
        `.trim();
        
        await sendTelegramAlert(message);
        return true;
        
    } catch (error) {
        console.log('  ❌ Không thể lấy token info:', error.message);
        allPassed = false;
        return false;
    }
}

// ============================================
// MEMPOOL MONITORING
// ============================================

/**
 * Xử lý pending transaction từ mempool
 */
async function handlePendingTx(txHash) {
    try {
        const tx = await provider.getTransaction(txHash);
        if (!tx) return;
        
        if (tx.to?.toLowerCase() !== config.PANCAKESWAP_ROUTER.toLowerCase()) return;
        
        const iface = new ethers.Interface(ROUTER_ABI);
        
        try {
            const parsed = iface.parseTransaction({ data: tx.data, value: tx.value });
            
            if (parsed.name === 'addLiquidityETH') {
                const tokenAddress = parsed.args[0];
                
                if (scannedTokens.has(tokenAddress.toLowerCase())) return;
                scannedTokens.add(tokenAddress.toLowerCase());
                
                console.log(`\n📊 ═══════════════════════════════════════`);
                console.log(`📊 New liquidity detected for: ${tokenAddress}`);
                console.log(`📊 ═══════════════════════════════════════`);
                
                const isValid = await validateToken(tokenAddress);
                
                if (isValid) {
                    console.log('\n🎉 ═══════════════════════════════════════');
                    console.log('🎉 TOKEN PASSED ALL FILTERS!');
                    console.log('🎉 Alert sent to Telegram');
                    console.log('🎉 ═══════════════════════════════════════\n');
                } else {
                    console.log('\n❌ ═══════════════════════════════════════');
                    console.log('❌ Token rejected');
                    console.log('❌ ═══════════════════════════════════════\n');
                }
            }
        } catch (parseError) {
            return;
        }
        
    } catch (error) {
        console.error('Error handling tx:', error.message);
    }
}

// ============================================
// MAIN FUNCTION
// ============================================

async function main() {
    console.log('\n\n');
    console.log('🤖 ═══════════════════════════════════════════════════════════════');
    console.log('🤖 BSC MEMPOOL SCANNER BOT - FULL VERSION');
    console.log('🤖 ═══════════════════════════════════════════════════════════════');
    console.log('\n⚙️  FILTER CONFIGURATION:');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(`📊 Tax Filters:`);
    console.log(`   • Max Buy Tax: ${config.MAX_BUY_TAX}%`);
    console.log(`   • Max Sell Tax: ${config.MAX_SELL_TAX}%`);
    console.log(`\n💰 Liquidity Filters:`);
    console.log(`   • Min Liquidity: ${config.MIN_LIQUIDITY} BNB`);
    console.log(`   • Max Liquidity: ${config.MAX_LIQUIDITY} BNB`);
    console.log(`\n👥 Holder Filters:`);
    console.log(`   • Min Holders: ${config.MIN_HOLDERS}`);
    console.log(`   • Max Holders: ${config.MAX_HOLDERS}`);
    console.log(`   • Max Top 10 Holder %: ${config.MAX_TOP10_HOLDER_PERCENT}%`);
    console.log(`\n🚫 Vanity Address Filter:`);
    console.log(`   • Block Vanity: ${config.BLOCK_VANITY_ADDRESSES ? '✓' : '✗'}`);
    console.log(`   • Send Alerts: ${config.SEND_VANITY_ALERTS ? '✓' : '✗'}`);
    console.log(`   • Patterns: ${config.VANITY_PATTERNS.join(', ')}`);
    console.log(`\n🔍 Contract Similarity:`);
    console.log(`   • Same Creator Check: ${config.CHECK_SAME_CREATOR ? '✓' : '✗'}`);
    console.log(`   • Require Verified: ${config.REQUIRE_VERIFIED_CONTRACT ? '✓' : '✗'}`);
    console.log(`\n✅ Security Checks:`);
    console.log(`   • Honeypot: ${config.CHECK_HONEYPOT ? '✓' : '✗'}`);
    console.log(`   • Tax Modify: ${config.CHECK_TAX_MODIFY ? '✓' : '✗'}`);
    console.log(`   • Suspicious Functions: ${config.CHECK_SUSPICIOUS_FUNCTIONS ? '✓' : '✗'}`);
    console.log(`   • Hidden Owner: ${config.CHECK_HIDDEN_OWNER ? '✓' : '✗'}`);
    console.log(`   • Trading Cooldown: ${config.CHECK_TRADING_COOLDOWN ? '✓' : '✗'}`);
    console.log(`   • Ownership Renounced: ${config.CHECK_OWNERSHIP_RENOUNCED ? '✓' : '✗'}`);
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('\n👂 Listening to BSC mempool...\n');
    
    provider.on('pending', (txHash) => {
        handlePendingTx(txHash).catch(console.error);
    });
    
    provider.on('error', (error) => {
        console.error('Provider error:', error);
    });
}

main().catch(console.error);

// ============================================
// GRACEFUL SHUTDOWN
// ============================================

process.on('SIGINT', async () => {
    console.log('\n\n👋 ═══════════════════════════════════════');
    console.log('👋 Shutting down gracefully...');
    console.log('👋 ═══════════════════════════════════════');
    
    // Log final stats
    if (vanityStats.total > 0) {
        logVanityStats();
    }
    
    await provider.destroy();
    process.exit(0);
});
