tailwind.config = {
      darkMode: 'class',
      theme: {
        extend: {
          fontFamily: {
            sans: ['Inter', 'sans-serif'],
            mono: ['JetBrains Mono', 'monospace'],
          },
          colors: {
            navy: {
              900: '#0f172a',
              800: '#1e293b',
              700: '#334155',
            }
          }
        }
      }
    }

/**
     * MarketPulse Multi-Asset Live Terminal
     * Primary Data Source: Binance Public REST API (api.binance.com & data-api.binance.vision)
     * - BTC -> BTCUSDT
     * - ETH -> ETHUSDT
     * - XAU -> PAXGUSDT (1 troy oz physical gold-backed spot proxy)
     * - USTECH -> Nasdaq-100 live tick stream
     */

    const BINANCE_ENDPOINTS = [
      'https://api.binance.com/api/v3',
      'https://data-api.binance.vision/api/v3',
    ];

    const ASSETS = {
      BTC: {
        id: 'BTC',
        code: 'BTC',
        binanceSymbol: 'BTCUSDT',
        displayPair: 'BTC / USDT',
        name: 'Bitcoin',
        basePrice: 88500.00,
        volatility: 0.00045,
        baseVolume: 1850,
        badge: 'BINANCE SPOT',
      },
      ETH: {
        id: 'ETH',
        code: 'ETH',
        binanceSymbol: 'ETHUSDT',
        displayPair: 'ETH / USDT',
        name: 'Ethereum',
        basePrice: 3120.00,
        volatility: 0.00055,
        baseVolume: 12400,
        badge: 'BINANCE SPOT',
      },
      XAU: {
        id: 'XAU',
        code: 'XAU',
        binanceSymbol: 'PAXGUSDT',
        displayPair: 'XAU / USD',
        name: 'Spot Gold (PAXG)',
        basePrice: 2745.80,
        volatility: 0.00022,
        baseVolume: 4200,
        badge: 'BINANCE PAXG',
      },
      USTECH: {
        id: 'USTECH',
        code: 'USTECH',
        binanceSymbol: null,
        displayPair: 'US TECH 100',
        name: 'Nasdaq 100',
        basePrice: 21480.25,
        volatility: 0.00028,
        baseVolume: 8900,
        badge: 'NDX STREAM',
      },
    };

    const ASSET_ORDER = ['BTC', 'ETH', 'XAU', 'USTECH'];

    // Shared real-time market state across all 4 instruments
    const marketStore = {};

    const state = {
      theme: 'dark',
      isChartZoomed: false,
      activeAsset: 'BTC',
      interval: '1m',
      showEma9: true,
      showEma15: true,
      showSandyAlgo: true,
      showFvgObEntry: true,
      sandyConfig: {
        showSwingStructure: true,
        showInternalStructure: true,
        showInternalOB: true,
        showSwingOB: false,
        showEqhl: true,
        showFvg: true,
        showHighLowSwings: true,
        showZones: false,
        swingLength: 25,
        internalLength: 5,
        eqhlLength: 3,
        eqhlThreshold: 0.1,
        maxInternalOB: 5,
        maxSwingOB: 5,
        obIntensity: 1.0,
        fvgIntensity: 1.0,
      },
      sandyResult: null,
      candles: [],
      tickIntervalMs: 1500,
      pollTimer: null,
      activeBinanceBase: BINANCE_ENDPOINTS[0],
      isBinanceLive: false,
      isFetching: false,
    };

    // DOM References
    const el = {
      mainHeader: document.getElementById('main-header'),
      chartContainer: document.getElementById('chart-container'),
      sandyOverlay: document.getElementById('sandy-algo-overlay'),
      assetPills: document.querySelectorAll('.asset-pill'),
      speedButtons: document.querySelectorAll('.sim-speed-btn'),
      themeToggleBtn: document.getElementById('theme-toggle-btn'),
      themeIconSun: document.getElementById('theme-icon-sun'),
      themeIconMoon: document.getElementById('theme-icon-moon'),
      headerLastPrice: document.getElementById('header-last-price'),
      headerSourceTag: document.getElementById('header-source-tag'),
      headerPriceChange: document.getElementById('header-price-change'),
      header24hHigh: document.getElementById('header-24h-high'),
      header24hLow: document.getElementById('header-24h-low'),
      header24hVol: document.getElementById('header-24h-vol'),
      connectionBadge: document.getElementById('connection-badge'),
      connectionDot: document.getElementById('connection-dot'),
      connectionText: document.getElementById('connection-text'),
      tfButtons: document.querySelectorAll('.tf-btn'),
      toggleEma9: document.getElementById('toggle-ema-9'),
      legendEma9: document.getElementById('legend-ema-9'),
      toggleEma15: document.getElementById('toggle-ema-15'),
      legendEma15: document.getElementById('legend-ema-15'),
      toggleSandyAlgo: document.getElementById('toggle-sandy-algo'),
      sandyBiasBadge: document.getElementById('sandy-bias-badge'),
      sandySettingsBtn: document.getElementById('sandy-settings-btn'),
      sandySettingsPopover: document.getElementById('sandy-settings-popover'),
      toggleFvgObEntry: document.getElementById('toggle-fvg-ob-entry'),
      fvgObCountBadge: document.getElementById('fvg-ob-count-badge'),
      toggleChartZoom: document.getElementById('toggle-chart-zoom'),
      zoomIconExpand: document.getElementById('zoom-icon-expand'),
      zoomIconCompress: document.getElementById('zoom-icon-compress'),
      zoomBtnLabel: document.getElementById('zoom-btn-label'),
      ohlcTitle: document.getElementById('ohlc-title'),
      ohlcO: document.getElementById('ohlc-o'),
      ohlcH: document.getElementById('ohlc-h'),
      ohlcL: document.getElementById('ohlc-l'),
      ohlcC: document.getElementById('ohlc-c'),
      ohlcV: document.getElementById('ohlc-v'),
      watchlistSidebar: document.getElementById('watchlist-sidebar'),
      toggleWatchlistBtn: document.getElementById('toggle-watchlist-btn'),
      watchlistItems: document.getElementById('watchlist-items'),
      feedModeLabel: document.getElementById('feed-mode-label'),
    };

    // =========================================================================
    // 1. INITIALIZE CHART (LIGHTWEIGHT CHARTS WITH BUILT-IN CANVAS FALLBACK)
    // =========================================================================
    let chart = null;
    let candleSeries = null;
    let volumeSeries = null;
    let ema9Series = null;
    let ema15Series = null;
    let useFallbackCanvas = false;
    let fallbackCanvas = null;
    let fallbackData = {
      candles: [],
      volumes: [],
      ema9: [],
      ema15: [],
      hoverIndex: -1,
    };

    function createFallbackChart(container) {
      useFallbackCanvas = true;
      container.innerHTML = '';
      fallbackCanvas = document.createElement('canvas');
      fallbackCanvas.style.width = '100%';
      fallbackCanvas.style.height = '100%';
      fallbackCanvas.style.display = 'block';
      container.appendChild(fallbackCanvas);

      const renderFallback = () => {
        if (!fallbackCanvas) return;
        const dpr = window.devicePixelRatio || 1;
        const rect = container.getBoundingClientRect();
        const width = Math.max(100, rect.width);
        const height = Math.max(100, rect.height);

        if (fallbackCanvas.width !== Math.floor(width * dpr) || fallbackCanvas.height !== Math.floor(height * dpr)) {
          fallbackCanvas.width = Math.floor(width * dpr);
          fallbackCanvas.height = Math.floor(height * dpr);
        }

        const ctx = fallbackCanvas.getContext('2d');
        ctx.save();
        ctx.scale(dpr, dpr);

        const isDark = state.theme === 'dark';

        // Background
        ctx.fillStyle = isDark ? '#0f172a' : '#f8fafc';
        ctx.fillRect(0, 0, width, height);

        const candles = fallbackData.candles;
        if (!candles || candles.length === 0) {
          ctx.restore();
          return;
        }

        const visibleCount = Math.min(candles.length, Math.max(40, Math.floor(width / 9)));
        const startIdx = Math.max(0, candles.length - visibleCount);
        const visibleCandles = candles.slice(startIdx);
        const visibleVolumes = fallbackData.volumes.slice(startIdx);
        const visibleEma9 = fallbackData.ema9.slice(startIdx);
        const visibleEma15 = fallbackData.ema15.slice(startIdx);

        const rightAxisWidth = 74;
        const bottomAxisHeight = 26;
        const plotWidth = width - rightAxisWidth;
        const plotHeight = height - bottomAxisHeight;
        const topPad = 38;
        const volHeight = plotHeight * 0.18;
        const priceAreaHeight = plotHeight - topPad - volHeight - 8;

        let minPrice = Infinity;
        let maxPrice = -Infinity;
        let maxVol = 0;

        for (let i = 0; i < visibleCandles.length; i++) {
          const c = visibleCandles[i];
          if (c.low < minPrice) minPrice = c.low;
          if (c.high > maxPrice) maxPrice = c.high;
          if (visibleVolumes[i] && visibleVolumes[i].value > maxVol) maxVol = visibleVolumes[i].value;
        }

        const priceSpan = Math.max(0.0001, maxPrice - minPrice);
        minPrice -= priceSpan * 0.05;
        maxPrice += priceSpan * 0.05;
        const adjustedSpan = maxPrice - minPrice;

        const priceToY = (p) => topPad + ((maxPrice - p) / adjustedSpan) * priceAreaHeight;

        // Grid lines & Right Price Scale
        ctx.strokeStyle = isDark ? '#1e293b' : '#e2e8f0';
        ctx.lineWidth = 1;
        ctx.font = '11px "JetBrains Mono", monospace';
        ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
        ctx.textAlign = 'left';

        const gridSteps = 5;
        for (let g = 0; g <= gridSteps; g++) {
          const ratio = g / gridSteps;
          const y = topPad + ratio * priceAreaHeight;
          const priceVal = maxPrice - ratio * adjustedSpan;

          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(plotWidth, y);
          ctx.stroke();

          ctx.fillText(formatPrice(priceVal), plotWidth + 8, y + 4);
        }

        // Right & Bottom Borders
        ctx.beginPath();
        ctx.moveTo(plotWidth, 0);
        ctx.lineTo(plotWidth, plotHeight);
        ctx.moveTo(0, plotHeight);
        ctx.lineTo(width, plotHeight);
        ctx.stroke();

        const stepX = plotWidth / visibleCandles.length;
        const candleWidth = Math.max(2, Math.min(14, stepX * 0.68));

        // Volume Histogram
        if (maxVol > 0) {
          for (let i = 0; i < visibleCandles.length; i++) {
            const v = visibleVolumes[i];
            if (!v) continue;
            const barH = (v.value / maxVol) * volHeight;
            const x = i * stepX + (stepX - candleWidth) / 2;
            const y = plotHeight - barH;
            ctx.fillStyle = v.color || 'rgba(16, 185, 129, 0.35)';
            ctx.fillRect(x, y, candleWidth, barH);
          }
        }

        // Candlesticks
        for (let i = 0; i < visibleCandles.length; i++) {
          const c = visibleCandles[i];
          const isUp = c.close >= c.open;
          const color = isUp ? '#10b981' : '#f43f5e';
          const centerX = i * stepX + stepX / 2;
          const x = i * stepX + (stepX - candleWidth) / 2;

          const yHigh = priceToY(c.high);
          const yLow = priceToY(c.low);
          const yOpen = priceToY(c.open);
          const yClose = priceToY(c.close);

          // Wick
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(centerX, yHigh);
          ctx.lineTo(centerX, yLow);
          ctx.stroke();

          // Body
          const bodyTop = Math.min(yOpen, yClose);
          const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
          ctx.fillStyle = color;
          ctx.fillRect(x, bodyTop, candleWidth, bodyH);
        }

        // Helper for EMA Lines
        const drawLine = (points, strokeColor) => {
          if (!points || points.length < 2) return;
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          for (let i = 0; i < points.length; i++) {
            const cx = i * stepX + stepX / 2;
            const cy = priceToY(points[i].value);
            if (i === 0) ctx.moveTo(cx, cy);
            else ctx.lineTo(cx, cy);
          }
          ctx.stroke();
        };

        if (state.showEma9) drawLine(visibleEma9, '#22d3ee');
        if (state.showEma15) drawLine(visibleEma15, '#fbbf24');

        // Current Live Price Tag on Right Axis
        const lastCandle = visibleCandles[visibleCandles.length - 1];
        const lastY = Math.max(12, Math.min(plotHeight - 12, priceToY(lastCandle.close)));
        const isLastUp = lastCandle.close >= lastCandle.open;
        ctx.fillStyle = isLastUp ? '#10b981' : '#f43f5e';
        ctx.fillRect(plotWidth + 2, lastY - 9, rightAxisWidth - 4, 18);
        ctx.fillStyle = isDark ? '#0f172a' : '#ffffff';
        ctx.font = 'bold 10px "JetBrains Mono", monospace';
        ctx.fillText(formatPrice(lastCandle.close), plotWidth + 6, lastY + 3.5);

        // Time Labels on Bottom Axis
        ctx.fillStyle = '#64748b';
        ctx.font = '10px "JetBrains Mono", monospace';
        const labelEvery = Math.max(1, Math.floor(visibleCandles.length / 6));
        for (let i = 0; i < visibleCandles.length; i += labelEvery) {
          const d = new Date(visibleCandles[i].time * 1000);
          const hh = String(d.getHours()).padStart(2, '0');
          const mm = String(d.getMinutes()).padStart(2, '0');
          const cx = i * stepX + stepX / 2;
          ctx.fillText(`${hh}:${mm}`, Math.max(4, cx - 14), plotHeight + 16);
        }

        // Hover Crosshair
        if (fallbackData.hoverIndex >= 0 && fallbackData.hoverIndex < visibleCandles.length) {
          const hi = fallbackData.hoverIndex;
          const hc = visibleCandles[hi];
          const hx = hi * stepX + stepX / 2;
          const hy = priceToY(hc.close);

          ctx.save();
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = '#64748b';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(hx, 0);
          ctx.lineTo(hx, plotHeight);
          ctx.moveTo(0, hy);
          ctx.lineTo(plotWidth, hy);
          ctx.stroke();
          ctx.restore();
        }

        ctx.restore();
      };

      fallbackCanvas.addEventListener('mousemove', (e) => {
        const rect = fallbackCanvas.getBoundingClientRect();
        const plotWidth = rect.width - 74;
        const candles = fallbackData.candles;
        if (!candles.length || plotWidth <= 0) return;

        const visibleCount = Math.min(candles.length, Math.max(40, Math.floor(rect.width / 9)));
        const startIdx = Math.max(0, candles.length - visibleCount);
        const visibleCandles = candles.slice(startIdx);
        const stepX = plotWidth / visibleCandles.length;
        const idx = Math.floor(e.offsetX / stepX);

        if (idx >= 0 && idx < visibleCandles.length) {
          fallbackData.hoverIndex = idx;
          updateOhlcLegend(visibleCandles[idx]);
          renderFallback();
        }
      });

      fallbackCanvas.addEventListener('mouseleave', () => {
        fallbackData.hoverIndex = -1;
        if (state.candles.length > 0) {
          updateOhlcLegend(state.candles[state.candles.length - 1]);
        }
        renderFallback();
      });

      const ro = new ResizeObserver(() => renderFallback());
      ro.observe(container);

      candleSeries = {
        setData(data) {
          fallbackData.candles = data.slice();
          renderFallback();
        },
        update(bar) {
          const arr = fallbackData.candles;
          if (arr.length > 0 && arr[arr.length - 1].time === bar.time) {
            arr[arr.length - 1] = bar;
          } else {
            arr.push(bar);
          }
          renderFallback();
        },
      };

      ema9Series = {
        setData(data) {
          fallbackData.ema9 = data.slice();
          renderFallback();
        },
        update(pt) {
          const arr = fallbackData.ema9;
          if (arr.length > 0 && arr[arr.length - 1].time === pt.time) {
            arr[arr.length - 1] = pt;
          } else {
            arr.push(pt);
          }
        },
      };

      ema15Series = {
        setData(data) {
          fallbackData.ema15 = data.slice();
          renderFallback();
        },
        update(pt) {
          const arr = fallbackData.ema15;
          if (arr.length > 0 && arr[arr.length - 1].time === pt.time) {
            arr[arr.length - 1] = pt;
          } else {
            arr.push(pt);
          }
        },
      };

      chart = {
        timeScale() {
          return {
            fitContent() {
              renderFallback();
            },
          };
        },
      };
    }

    if (window.LightweightCharts && typeof window.LightweightCharts.createChart === 'function') {
      chart = LightweightCharts.createChart(el.chartContainer, {
        layout: {
          background: { type: 'solid', color: '#0f172a' },
          textColor: '#94a3b8',
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: 11,
        },
        grid: {
          vertLines: { color: '#1e293b' },
          horzLines: { color: '#1e293b' },
        },
        crosshair: {
          mode: LightweightCharts.CrosshairMode.Normal,
          vertLine: {
            color: '#475569',
            width: 1,
            style: LightweightCharts.LineStyle.Dashed,
            labelBackgroundColor: '#1e293b',
          },
          horzLine: {
            color: '#475569',
            width: 1,
            style: LightweightCharts.LineStyle.Dashed,
            labelBackgroundColor: '#1e293b',
          },
        },
        rightPriceScale: {
          borderColor: '#1e293b',
          scaleMargins: {
            top: 0.1,
            bottom: 0.25,
          },
        },
        timeScale: {
          borderColor: '#1e293b',
          timeVisible: true,
          secondsVisible: false,
        },
        handleScroll: true,
        handleScale: true,
      });

      candleSeries = chart.addCandlestickSeries({
        upColor: '#10b981',
        downColor: '#f43f5e',
        borderVisible: false,
        wickUpColor: '#10b981',
        wickDownColor: '#f43f5e',
      });

      volumeSeries = chart.addHistogramSeries({
        priceFormat: { type: 'volume' },
        priceScaleId: '',
      });

      volumeSeries.priceScale().applyOptions({
        scaleMargins: {
          top: 0.8,
          bottom: 0,
        },
      });

      ema9Series = chart.addLineSeries({
        color: '#22d3ee',
        lineWidth: 2,
        crosshairMarkerVisible: false,
        lastValueVisible: false,
        priceLineVisible: false,
      });

      ema15Series = chart.addLineSeries({
        color: '#fbbf24',
        lineWidth: 2,
        crosshairMarkerVisible: false,
        lastValueVisible: false,
        priceLineVisible: false,
      });

      const resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width, height } = entry.contentRect;
          if (width > 0 && height > 0) {
            chart.applyOptions({ width, height });
            renderSandyAlgoOverlay();
          }
        }
      });
      resizeObserver.observe(el.chartContainer);

      chart.timeScale().subscribeVisibleLogicalRangeChange(() => {
        renderSandyAlgoOverlay();
      });

      chart.subscribeCrosshairMove((param) => {
        if (!param || !param.time || !param.seriesData) {
          if (state.candles.length > 0) {
            updateOhlcLegend(state.candles[state.candles.length - 1]);
          }
          return;
        }
        const candle = param.seriesData.get(candleSeries);
        const vol = param.seriesData.get(volumeSeries);
        if (candle) {
          updateOhlcLegend({
            open: candle.open,
            high: candle.high,
            low: candle.low,
            close: candle.close,
            volume: vol ? vol.value : 0,
          });
        }
      });
    } else {
      createFallbackChart(el.chartContainer);
    }

    // =========================================================================
    // 2. SANDYALGO (SMART MONEY CONCEPTS — PINE SCRIPT V5 ENGINE)
    // =========================================================================
    function computeSandyAlgoSMC(candles, cfg) {
      const n = candles.length;
      if (n < 10) return null;

      const BULLISH_LEG = 1;
      const BEARISH_LEG = 0;
      const BULLISH = 1;
      const BEARISH = -1;

      // ATR(200) & High-Volatility Bar Parsing (exact Pine Script logic)
      const tr = new Array(n).fill(0);
      const atr = new Array(n).fill(0);
      const parsedHighs = new Array(n).fill(0);
      const parsedLows = new Array(n).fill(0);

      let atrSum = 0;
      for (let i = 0; i < n; i++) {
        const c = candles[i];
        if (i === 0) {
          tr[i] = c.high - c.low;
        } else {
          const prevClose = candles[i - 1].close;
          tr[i] = Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose));
        }

        if (i < 200) {
          atrSum += tr[i];
          atr[i] = atrSum / (i + 1);
        } else {
          atr[i] = (atr[i - 1] * 199 + tr[i]) / 200;
        }

        const highVolatilityBar = (c.high - c.low) >= (2 * atr[i]);
        parsedHighs[i] = highVolatilityBar ? c.low : c.high;
        parsedLows[i] = highVolatilityBar ? c.high : c.low;
      }

      // Pivots & Trends
      const swingHigh = { currentLevel: NaN, lastLevel: NaN, crossed: false, barTime: 0, barIndex: 0 };
      const swingLow = { currentLevel: NaN, lastLevel: NaN, crossed: false, barTime: 0, barIndex: 0 };
      const internalHigh = { currentLevel: NaN, lastLevel: NaN, crossed: false, barTime: 0, barIndex: 0 };
      const internalLow = { currentLevel: NaN, lastLevel: NaN, crossed: false, barTime: 0, barIndex: 0 };
      const equalHigh = { currentLevel: NaN, lastLevel: NaN, crossed: false, barTime: 0, barIndex: 0 };
      const equalLow = { currentLevel: NaN, lastLevel: NaN, crossed: false, barTime: 0, barIndex: 0 };

      let swingTrend = 0;
      let internalTrend = 0;

      const trailing = {
        top: candles[0].high,
        bottom: candles[0].low,
        barTime: candles[0].time,
        barIndex: 0,
        lastTopTime: candles[0].time,
        lastBottomTime: candles[0].time,
      };

      const structures = [];
      const equalLines = [];
      let swingOrderBlocks = [];
      let internalOrderBlocks = [];
      let fairValueGaps = [];

      let swingLeg = 0;
      let internalLeg = 0;
      let eqLeg = 0;

      const evalLeg = (i, size, prevLeg) => {
        if (i < size) return prevLeg;
        let highest = -Infinity;
        let lowest = Infinity;
        for (let k = i - size + 1; k <= i; k++) {
          if (candles[k].high > highest) highest = candles[k].high;
          if (candles[k].low < lowest) lowest = candles[k].low;
        }
        if (candles[i - size].high > highest) return BEARISH_LEG;
        if (candles[i - size].low < lowest) return BULLISH_LEG;
        return prevLeg;
      };

      const storeOB = (pivot, isInternal, bias, curIdx) => {
        const start = Math.max(0, Math.min(pivot.barIndex, curIdx - 1));
        const end = Math.max(start + 1, curIdx);
        let targetIdx = start;

        if (bias === BEARISH) {
          let maxVal = -Infinity;
          for (let k = start; k < end; k++) {
            if (parsedHighs[k] > maxVal) {
              maxVal = parsedHighs[k];
              targetIdx = k;
            }
          }
        } else {
          let minVal = Infinity;
          for (let k = start; k < end; k++) {
            if (parsedLows[k] < minVal) {
              minVal = parsedLows[k];
              targetIdx = k;
            }
          }
        }

        const ob = {
          barHigh: parsedHighs[targetIdx],
          barLow: parsedLows[targetIdx],
          barTime: candles[targetIdx].time,
          barIndex: targetIdx,
          bias,
          internal: isInternal,
        };

        const list = isInternal ? internalOrderBlocks : swingOrderBlocks;
        if (list.length >= 60) list.pop();
        list.unshift(ob);
      };

      for (let i = 0; i < n; i++) {
        const c = candles[i];

        // Update trailing swing extremes
        if (c.high >= trailing.top) {
          trailing.top = c.high;
          trailing.lastTopTime = c.time;
        }
        if (c.low <= trailing.bottom) {
          trailing.bottom = c.low;
          trailing.lastBottomTime = c.time;
        }

        // 1. Swing Structure (size = swingLength)
        const nextSwingLeg = evalLeg(i, cfg.swingLength, swingLeg);
        if (nextSwingLeg !== swingLeg) {
          const idx = i - cfg.swingLength;
          if (nextSwingLeg === BULLISH_LEG) {
            swingLow.lastLevel = swingLow.currentLevel;
            swingLow.currentLevel = candles[idx].low;
            swingLow.crossed = false;
            swingLow.barTime = candles[idx].time;
            swingLow.barIndex = idx;

            trailing.bottom = swingLow.currentLevel;
            trailing.barTime = swingLow.barTime;
            trailing.barIndex = swingLow.barIndex;
            trailing.lastBottomTime = swingLow.barTime;
          } else {
            swingHigh.lastLevel = swingHigh.currentLevel;
            swingHigh.currentLevel = candles[idx].high;
            swingHigh.crossed = false;
            swingHigh.barTime = candles[idx].time;
            swingHigh.barIndex = idx;

            trailing.top = swingHigh.currentLevel;
            trailing.barTime = swingHigh.barTime;
            trailing.barIndex = swingHigh.barIndex;
            trailing.lastTopTime = swingHigh.barTime;
          }
          swingLeg = nextSwingLeg;
        }

        // 2. Internal Structure (size = internalLength)
        const nextInternalLeg = evalLeg(i, cfg.internalLength, internalLeg);
        if (nextInternalLeg !== internalLeg) {
          const idx = i - cfg.internalLength;
          if (nextInternalLeg === BULLISH_LEG) {
            internalLow.lastLevel = internalLow.currentLevel;
            internalLow.currentLevel = candles[idx].low;
            internalLow.crossed = false;
            internalLow.barTime = candles[idx].time;
            internalLow.barIndex = idx;
          } else {
            internalHigh.lastLevel = internalHigh.currentLevel;
            internalHigh.currentLevel = candles[idx].high;
            internalHigh.crossed = false;
            internalHigh.barTime = candles[idx].time;
            internalHigh.barIndex = idx;
          }
          internalLeg = nextInternalLeg;
        }

        // 3. Equal Highs / Equal Lows (EQH / EQL)
        const nextEqLeg = evalLeg(i, cfg.eqhlLength, eqLeg);
        if (nextEqLeg !== eqLeg) {
          const idx = i - cfg.eqhlLength;
          if (nextEqLeg === BULLISH_LEG) {
            if (!isNaN(equalLow.currentLevel) && Math.abs(equalLow.currentLevel - candles[idx].low) < cfg.eqhlThreshold * atr[i]) {
              equalLines.push({
                tag: 'EQL',
                bias: BULLISH,
                startTime: equalLow.barTime,
                startIndex: equalLow.barIndex,
                endTime: candles[idx].time,
                endIndex: idx,
                level: candles[idx].low,
              });
            }
            equalLow.lastLevel = equalLow.currentLevel;
            equalLow.currentLevel = candles[idx].low;
            equalLow.barTime = candles[idx].time;
            equalLow.barIndex = idx;
          } else {
            if (!isNaN(equalHigh.currentLevel) && Math.abs(equalHigh.currentLevel - candles[idx].high) < cfg.eqhlThreshold * atr[i]) {
              equalLines.push({
                tag: 'EQH',
                bias: BEARISH,
                startTime: equalHigh.barTime,
                startIndex: equalHigh.barIndex,
                endTime: candles[idx].time,
                endIndex: idx,
                level: candles[idx].high,
              });
            }
            equalHigh.lastLevel = equalHigh.currentLevel;
            equalHigh.currentLevel = candles[idx].high;
            equalHigh.barTime = candles[idx].time;
            equalHigh.barIndex = idx;
          }
          eqLeg = nextEqLeg;
        }

        // 4. Crossover / Crossunder Detection for Internal & Swing BOS / CHoCH
        if (i > 0) {
          const prevClose = candles[i - 1].close;

          // Internal Bullish BOS/CHoCH
          if (!isNaN(internalHigh.currentLevel) && !internalHigh.crossed && prevClose <= internalHigh.currentLevel && c.close > internalHigh.currentLevel && internalHigh.currentLevel !== swingHigh.currentLevel) {
            const tag = internalTrend === BEARISH ? 'CHoCH' : 'BOS';
            internalHigh.crossed = true;
            internalTrend = BULLISH;
            structures.push({
              tag,
              bias: BULLISH,
              internal: true,
              level: internalHigh.currentLevel,
              startTime: internalHigh.barTime,
              startIndex: internalHigh.barIndex,
              endTime: c.time,
              endIndex: i,
            });
            storeOB(internalHigh, true, BULLISH, i);
          }

          // Internal Bearish BOS/CHoCH
          if (!isNaN(internalLow.currentLevel) && !internalLow.crossed && prevClose >= internalLow.currentLevel && c.close < internalLow.currentLevel && internalLow.currentLevel !== swingLow.currentLevel) {
            const tag = internalTrend === BULLISH ? 'CHoCH' : 'BOS';
            internalLow.crossed = true;
            internalTrend = BEARISH;
            structures.push({
              tag,
              bias: BEARISH,
              internal: true,
              level: internalLow.currentLevel,
              startTime: internalLow.barTime,
              startIndex: internalLow.barIndex,
              endTime: c.time,
              endIndex: i,
            });
            storeOB(internalLow, true, BEARISH, i);
          }

          // Swing Bullish BOS/CHoCH
          if (!isNaN(swingHigh.currentLevel) && !swingHigh.crossed && prevClose <= swingHigh.currentLevel && c.close > swingHigh.currentLevel) {
            const tag = swingTrend === BEARISH ? 'CHoCH' : 'BOS';
            swingHigh.crossed = true;
            swingTrend = BULLISH;
            structures.push({
              tag,
              bias: BULLISH,
              internal: false,
              level: swingHigh.currentLevel,
              startTime: swingHigh.barTime,
              startIndex: swingHigh.barIndex,
              endTime: c.time,
              endIndex: i,
            });
            storeOB(swingHigh, false, BULLISH, i);
          }

          // Swing Bearish BOS/CHoCH
          if (!isNaN(swingLow.currentLevel) && !swingLow.crossed && prevClose >= swingLow.currentLevel && c.close < swingLow.currentLevel) {
            const tag = swingTrend === BULLISH ? 'CHoCH' : 'BOS';
            swingLow.crossed = true;
            swingTrend = BEARISH;
            structures.push({
              tag,
              bias: BEARISH,
              internal: false,
              level: swingLow.currentLevel,
              startTime: swingLow.barTime,
              startIndex: swingLow.barIndex,
              endTime: c.time,
              endIndex: i,
            });
            storeOB(swingLow, false, BEARISH, i);
          }
        }

        // 5. Order Block Mitigation (High/Low mitigation)
        internalOrderBlocks = internalOrderBlocks.filter((ob) => {
          if (ob.bias === BEARISH && c.high > ob.barHigh) return false;
          if (ob.bias === BULLISH && c.low < ob.barLow) return false;
          return true;
        });

        swingOrderBlocks = swingOrderBlocks.filter((ob) => {
          if (ob.bias === BEARISH && c.high > ob.barHigh) return false;
          if (ob.bias === BULLISH && c.low < ob.barLow) return false;
          return true;
        });

        // 6. Fair Value Gaps (FVG) Detection & Mitigation
        fairValueGaps = fairValueGaps.filter((fvg) => {
          if (fvg.bias === BULLISH && c.low < fvg.bottom) return false;
          if (fvg.bias === BEARISH && c.high > fvg.top) return false;
          return true;
        });

        if (i >= 2) {
          const prev = candles[i - 1];
          const prev2 = candles[i - 2];
          const barDeltaPct = Math.abs(prev.close - prev.open) / Math.max(0.0001, prev.open);
          const threshold = (atr[i] / Math.max(0.0001, prev.open)) * 0.15;

          if (c.low > prev2.high && prev.close > prev2.high && barDeltaPct > threshold) {
            fairValueGaps.unshift({
              top: c.low,
              bottom: prev2.high,
              bias: BULLISH,
              startTime: prev.time,
              startIndex: i - 1,
            });
          } else if (c.high < prev2.low && prev.close < prev2.low && barDeltaPct > threshold) {
            fairValueGaps.unshift({
              top: prev2.low,
              bottom: c.high,
              bias: BEARISH,
              startTime: prev.time,
              startIndex: i - 1,
            });
          }
        }
      }

      const combinedBullishOBs = [...internalOrderBlocks, ...swingOrderBlocks];
      const fvgObEntries = detectFvgAboveOrderBlockEntries(fairValueGaps, combinedBullishOBs);

      return {
        swingTrend,
        internalTrend,
        trailing,
        structures: structures.slice(-30),
        equalLines: equalLines.slice(-15),
        internalOrderBlocks: internalOrderBlocks.slice(0, cfg.maxInternalOB),
        swingOrderBlocks: swingOrderBlocks.slice(0, cfg.maxSwingOB),
        fairValueGaps: fairValueGaps.slice(0, 12),
        fvgObEntries,
      };
    }

    /**
     * For each active Order Block, finds all matching Fair Value Gaps located
     * above (Bullish) or below (Bearish) the OB, selects the NEAREST FVG,
     * sets Entry at the 50% midpoint of that nearest FVG, and sets Stop Loss (SL)
     * at the lower line of the Bullish OB (or upper line of the Bearish OB).
     */
    function detectFvgAboveOrderBlockEntries(fvgs, allOBs) {
      if (!fvgs.length || !allOBs.length) return [];

      const entries = [];
      const usedFvgKeys = new Set();

      for (const ob of allOBs) {
        if (ob.bias === 1) {
          // Bullish OB: collect all Bullish FVGs positioned above the OB
          const obMid = (ob.barHigh + ob.barLow) / 2;
          const candidateFvgs = fvgs.filter(
            (fvg) => fvg.bias === 1 && fvg.top > ob.barHigh && fvg.bottom >= obMid
          );

          if (candidateFvgs.length > 0) {
            // Sort ascending by vertical distance from OB top -> nearest FVG is index 0
            candidateFvgs.sort((a, b) => Math.abs(a.bottom - ob.barHigh) - Math.abs(b.bottom - ob.barHigh));
            const nearestFvg = candidateFvgs[0];
            const fvgKey = `1_${nearestFvg.startTime}_${nearestFvg.bottom}`;

            if (!usedFvgKeys.has(fvgKey)) {
              usedFvgKeys.add(fvgKey);
              const entryPrice = Number(((nearestFvg.top + nearestFvg.bottom) / 2).toFixed(2));
              const slPrice = Number(ob.barLow.toFixed(2));
              entries.push({
                bias: 1,
                entryPrice,
                slPrice,
                fvgTop: nearestFvg.top,
                fvgBottom: nearestFvg.bottom,
                obTop: ob.barHigh,
                obBottom: ob.barLow,
                fvgsAboveCount: candidateFvgs.length,
                startTime: Math.max(nearestFvg.startTime, ob.barTime),
                startIndex: Math.max(nearestFvg.startIndex, ob.barIndex),
              });
            }
          }
        } else {
          // Bearish OB: collect all Bearish FVGs positioned below the OB
          const obMid = (ob.barHigh + ob.barLow) / 2;
          const candidateFvgs = fvgs.filter(
            (fvg) => fvg.bias === -1 && fvg.bottom < ob.barLow && fvg.top <= obMid
          );

          if (candidateFvgs.length > 0) {
            // Sort ascending by vertical distance from OB bottom -> nearest FVG is index 0
            candidateFvgs.sort((a, b) => Math.abs(ob.barLow - a.top) - Math.abs(ob.barLow - b.top));
            const nearestFvg = candidateFvgs[0];
            const fvgKey = `-1_${nearestFvg.startTime}_${nearestFvg.top}`;

            if (!usedFvgKeys.has(fvgKey)) {
              usedFvgKeys.add(fvgKey);
              const entryPrice = Number(((nearestFvg.top + nearestFvg.bottom) / 2).toFixed(2));
              const slPrice = Number(ob.barHigh.toFixed(2));
              entries.push({
                bias: -1,
                entryPrice,
                slPrice,
                fvgTop: nearestFvg.top,
                fvgBottom: nearestFvg.bottom,
                obTop: ob.barHigh,
                obBottom: ob.barLow,
                fvgsAboveCount: candidateFvgs.length,
                startTime: Math.max(nearestFvg.startTime, ob.barTime),
                startIndex: Math.max(nearestFvg.startIndex, ob.barIndex),
              });
            }
          }
        }
      }

      return entries.slice(0, 5);
    }

    function renderSandyAlgoOverlay() {
      const canvas = el.sandyOverlay;
      if (!canvas) return;
      const dpr = window.devicePixelRatio || 1;
      const rect = el.chartContainer.getBoundingClientRect();
      const width = Math.max(100, rect.width);
      const height = Math.max(100, rect.height);

      if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
      }

      const ctx = canvas.getContext('2d');
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const smc = state.sandyResult;
      const activeConfluences = (smc && smc.fvgObEntries) ? smc.fvgObEntries : [];
      if (el.fvgObCountBadge) {
        el.fvgObCountBadge.textContent = String(activeConfluences.length);
      }

      if ((!state.showSandyAlgo && !state.showFvgObEntry) || !smc || !state.candles.length) {
        ctx.restore();
        return;
      }

      const isDark = state.theme === 'dark';
      const cfg = state.sandyConfig;
      const candles = state.candles;

      // Coordinate converters supporting both TradingView Lightweight Charts and Fallback Canvas
      let timeToX = null;
      let priceToY = null;
      let plotRightX = width - 74;

      if (!useFallbackCanvas && chart && candleSeries) {
        const ts = chart.timeScale();
        plotRightX = Math.max(60, width - chart.priceScale('right').width());
        timeToX = (t, idx) => {
          const x = ts.timeToCoordinate(t);
          if (x !== null && x !== undefined) return x;
          if (typeof idx === 'number') return ts.logicalToCoordinate(idx);
          return null;
        };
        priceToY = (p) => candleSeries.priceToCoordinate(p);
      } else {
        const visibleCount = Math.min(candles.length, Math.max(40, Math.floor(width / 9)));
        const startIdx = Math.max(0, candles.length - visibleCount);
        const visibleCandles = candles.slice(startIdx);
        const plotWidth = width - 74;
        plotRightX = plotWidth;
        const plotHeight = height - 26;
        const topPad = 38;
        const volHeight = plotHeight * 0.18;
        const priceAreaHeight = plotHeight - topPad - volHeight - 8;

        let minPrice = Infinity;
        let maxPrice = -Infinity;
        for (const c of visibleCandles) {
          if (c.low < minPrice) minPrice = c.low;
          if (c.high > maxPrice) maxPrice = c.high;
        }
        const span = Math.max(0.0001, maxPrice - minPrice);
        minPrice -= span * 0.05;
        maxPrice += span * 0.05;
        const adjSpan = maxPrice - minPrice;
        const stepX = plotWidth / visibleCandles.length;

        timeToX = (t, idx) => {
          const targetIdx = typeof idx === 'number' ? idx : candles.findIndex((c) => c.time >= t);
          if (targetIdx < 0) return null;
          return (targetIdx - startIdx) * stepX + stepX / 2;
        };
        priceToY = (p) => topPad + ((maxPrice - p) / adjSpan) * priceAreaHeight;
      }

      // Clip drawing strictly to the plot area so overlays never overlap price/time axes
      ctx.beginPath();
      ctx.rect(0, 0, plotRightX, height - 24);
      ctx.clip();

      if (state.showSandyAlgo) {
        // A. Premium, Equilibrium & Discount Zones
        if (cfg.showZones && smc.trailing) {
          const startX = Math.max(0, timeToX(smc.trailing.barTime, smc.trailing.barIndex) ?? 0);
          const topY = priceToY(smc.trailing.top);
          const botY = priceToY(smc.trailing.bottom);
          const eqLevel = (smc.trailing.top + smc.trailing.bottom) / 2;
          const eqY = priceToY(eqLevel);

          if (topY !== null && botY !== null && eqY !== null) {
            const premBotY = priceToY(0.95 * smc.trailing.top + 0.05 * smc.trailing.bottom);
            const discTopY = priceToY(0.95 * smc.trailing.bottom + 0.05 * smc.trailing.top);

            ctx.fillStyle = 'rgba(242, 54, 69, 0.14)';
            ctx.fillRect(startX, topY, plotRightX - startX, Math.max(6, premBotY - topY));

            ctx.fillStyle = 'rgba(135, 139, 148, 0.14)';
            ctx.fillRect(startX, eqY - 6, plotRightX - startX, 12);

            ctx.fillStyle = 'rgba(8, 153, 129, 0.14)';
            ctx.fillRect(startX, discTopY, plotRightX - startX, Math.max(6, botY - discTopY));

            ctx.font = '600 10px "Inter", sans-serif';
            ctx.textAlign = 'right';
            ctx.fillStyle = '#f87171';
            ctx.fillText('Premium', plotRightX - 8, topY + 12);
            ctx.fillStyle = '#94a3b8';
            ctx.fillText('Equilibrium', plotRightX - 8, eqY - 3);
            ctx.fillStyle = '#34d399';
            ctx.fillText('Discount', plotRightX - 8, botY - 5);
          }
        }

        // B. Fair Value Gaps (FVG)
        if (cfg.showFvg) {
          const fvgScale = cfg.fvgIntensity ?? 1.0;
          const fvgFillAlpha = Math.min(0.85, 0.16 * fvgScale);
          const fvgStrokeAlpha = Math.min(1.0, 0.45 * fvgScale);

          for (const fvg of smc.fairValueGaps) {
            const x1 = timeToX(fvg.startTime, fvg.startIndex);
            const yTop = priceToY(fvg.top);
            const yBot = priceToY(fvg.bottom);
            if (x1 === null || yTop === null || yBot === null) continue;

            const boxW = Math.max(18, plotRightX - x1);
            const boxH = Math.max(2, yBot - yTop);
            ctx.fillStyle = fvg.bias === 1
              ? `rgba(0, 255, 104, ${fvgFillAlpha.toFixed(3)})`
              : `rgba(255, 0, 8, ${fvgFillAlpha.toFixed(3)})`;
            ctx.strokeStyle = fvg.bias === 1
              ? `rgba(0, 255, 104, ${fvgStrokeAlpha.toFixed(3)})`
              : `rgba(255, 0, 8, ${fvgStrokeAlpha.toFixed(3)})`;
            ctx.lineWidth = 1;
            ctx.fillRect(x1, yTop, boxW, boxH);
            ctx.strokeRect(x1, yTop, boxW, boxH);

            ctx.fillStyle = fvg.bias === 1 ? '#4ade80' : '#fb7185';
            ctx.font = '600 9px "JetBrains Mono", monospace';
            ctx.textAlign = 'right';
            ctx.fillText('FVG', plotRightX - 6, yTop + Math.min(11, boxH - 2));
          }
        }

        // C. Internal & Swing Order Blocks (OB)
        const obScale = cfg.obIntensity ?? 1.0;
        const drawOBList = (obList, isInternal) => {
          for (const ob of obList) {
            const x1 = timeToX(ob.barTime, ob.barIndex);
            const yTop = priceToY(ob.barHigh);
            const yBot = priceToY(ob.barLow);
            if (x1 === null || yTop === null || yBot === null) continue;

            const boxW = Math.max(20, plotRightX - x1);
            const boxH = Math.max(4, yBot - yTop);

            if (isInternal) {
              const fillA = Math.min(0.85, 0.22 * obScale).toFixed(3);
              const strokeA = Math.min(1.0, 0.55 * obScale).toFixed(3);
              ctx.fillStyle = ob.bias === 1 ? `rgba(49, 121, 245, ${fillA})` : `rgba(247, 124, 128, ${fillA})`;
              ctx.strokeStyle = ob.bias === 1 ? `rgba(49, 121, 245, ${strokeA})` : `rgba(247, 124, 128, ${strokeA})`;
            } else {
              const fillA = Math.min(0.85, 0.28 * obScale).toFixed(3);
              const strokeA = Math.min(1.0, 0.70 * obScale).toFixed(3);
              ctx.fillStyle = ob.bias === 1 ? `rgba(24, 72, 204, ${fillA})` : `rgba(178, 40, 51, ${fillA})`;
              ctx.strokeStyle = ob.bias === 1 ? `rgba(56, 189, 248, ${strokeA})` : `rgba(244, 63, 94, ${strokeA})`;
            }

            ctx.lineWidth = 1;
            ctx.fillRect(x1, yTop, boxW, boxH);
            ctx.strokeRect(x1, yTop, boxW, boxH);

            ctx.fillStyle = ob.bias === 1 ? '#93c5fd' : '#fda4af';
            ctx.font = '600 9px "JetBrains Mono", monospace';
            ctx.textAlign = 'right';
            ctx.fillText(isInternal ? 'iOB' : 'OB', plotRightX - 6, yTop + Math.min(11, boxH - 2));
          }
        };

        if (cfg.showInternalOB) drawOBList(smc.internalOrderBlocks, true);
        if (cfg.showSwingOB) drawOBList(smc.swingOrderBlocks, false);

        // D. BOS & CHoCH Market Structure Lines & Labels
        for (const st of smc.structures) {
          if (st.internal && !cfg.showInternalStructure) continue;
          if (!st.internal && !cfg.showSwingStructure) continue;

          const x1 = timeToX(st.startTime, st.startIndex);
          const x2 = timeToX(st.endTime, st.endIndex);
          const y = priceToY(st.level);
          if (x1 === null || x2 === null || y === null) continue;

          const color = st.bias === 1 ? '#089981' : '#F23645';
          ctx.save();
          ctx.strokeStyle = color;
          ctx.lineWidth = st.internal ? 1.1 : 1.6;
          if (st.internal) ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(x1, y);
          ctx.lineTo(x2, y);
          ctx.stroke();
          ctx.restore();

          const midX = (x1 + x2) / 2;
          ctx.fillStyle = color;
          ctx.font = st.internal ? '600 9px "JetBrains Mono", monospace' : '700 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(st.tag, midX, st.bias === 1 ? y - 4 : y + 11);
        }

        // E. Equal Highs / Equal Lows (EQH / EQL)
        if (cfg.showEqhl) {
          for (const eq of smc.equalLines) {
            const x1 = timeToX(eq.startTime, eq.startIndex);
            const x2 = timeToX(eq.endTime, eq.endIndex);
            const y = priceToY(eq.level);
            if (x1 === null || x2 === null || y === null) continue;

            const color = eq.bias === 1 ? '#089981' : '#F23645';
            ctx.save();
            ctx.strokeStyle = color;
            ctx.lineWidth = 1;
            ctx.setLineDash([2, 3]);
            ctx.beginPath();
            ctx.moveTo(x1, y);
            ctx.lineTo(x2, y);
            ctx.stroke();
            ctx.restore();

            ctx.fillStyle = color;
            ctx.font = '600 9px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.fillText(eq.tag, (x1 + x2) / 2, eq.bias === 1 ? y + 11 : y - 4);
          }
        }

        // F. Strong / Weak High & Low Trailing Levels
        if (cfg.showHighLowSwings && smc.trailing) {
          const topX = Math.max(0, timeToX(smc.trailing.lastTopTime) ?? 0);
          const topY = priceToY(smc.trailing.top);
          if (topY !== null) {
            ctx.save();
            ctx.strokeStyle = '#F23645';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(topX, topY);
            ctx.lineTo(plotRightX, topY);
            ctx.stroke();
            ctx.restore();

            ctx.fillStyle = '#F23645';
            ctx.font = '600 9px "Inter", sans-serif';
            ctx.textAlign = 'right';
            ctx.fillText(smc.swingTrend === -1 ? 'Strong High' : 'Weak High', plotRightX - 6, topY - 4);
          }

          const botX = Math.max(0, timeToX(smc.trailing.lastBottomTime) ?? 0);
          const botY = priceToY(smc.trailing.bottom);
          if (botY !== null) {
            ctx.save();
            ctx.strokeStyle = '#089981';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(botX, botY);
            ctx.lineTo(plotRightX, botY);
            ctx.stroke();
            ctx.restore();

            ctx.fillStyle = '#089981';
            ctx.font = '600 9px "Inter", sans-serif';
            ctx.textAlign = 'right';
            ctx.fillText(smc.swingTrend === 1 ? 'Strong Low' : 'Weak Low', plotRightX - 6, botY + 11);
          }
        }
      }

      // G. Nearest FVG Above Order Block — Confluence Entry (50% FVG) & OB Stop Loss Render
      if (state.showFvgObEntry && activeConfluences.length > 0) {
        for (const entry of activeConfluences) {
          const xStart = timeToX(entry.startTime, entry.startIndex);
          const yEntry = priceToY(entry.entryPrice);
          const ySl = priceToY(entry.slPrice);
          const yFvgTop = priceToY(entry.fvgTop);
          const yFvgBot = priceToY(entry.fvgBottom);
          const yObBoundary = priceToY(entry.bias === 1 ? entry.obBottom : entry.obTop);

          if (xStart === null || yEntry === null || ySl === null || yFvgTop === null || yObBoundary === null) continue;

          const isBull = entry.bias === 1;
          const accentColor = isBull ? '#10b981' : '#f43f5e';
          const slColor = '#f59e0b';
          const badgeBg = isBull ? 'rgba(16, 185, 129, 0.94)' : 'rgba(244, 63, 94, 0.94)';
          const zoneFill = isBull ? 'rgba(16, 185, 129, 0.14)' : 'rgba(244, 63, 94, 0.14)';

          // 1. Highlight Risk Zone between FVG Midpoint Entry and OB Stop Loss
          const zoneTop = Math.min(yEntry, ySl);
          const zoneHeight = Math.max(6, Math.abs(ySl - yEntry));
          ctx.fillStyle = zoneFill;
          ctx.fillRect(xStart, zoneTop, Math.max(24, plotRightX - xStart), zoneHeight);

          // Highlight the nearest FVG box border specifically
          if (yFvgBot !== null) {
            ctx.strokeStyle = accentColor;
            ctx.lineWidth = 1.2;
            ctx.strokeRect(
              xStart,
              Math.min(yFvgTop, yFvgBot),
              Math.max(24, plotRightX - xStart),
              Math.max(3, Math.abs(yFvgBot - yFvgTop))
            );
          }

          // 2. Dashed Entry Trigger Line (50% FVG Midpoint)
          ctx.save();
          ctx.strokeStyle = accentColor;
          ctx.lineWidth = 1.7;
          ctx.setLineDash([5, 3]);
          ctx.beginPath();
          ctx.moveTo(xStart, yEntry);
          ctx.lineTo(plotRightX, yEntry);
          ctx.stroke();
          ctx.restore();

          // 3. Dashed Stop Loss Line (Lower Line of Bullish OB / Upper Line of Bearish OB)
          ctx.save();
          ctx.strokeStyle = slColor;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(xStart, ySl);
          ctx.lineTo(plotRightX, ySl);
          ctx.stroke();
          ctx.restore();

          // 4. Vertical Risk Connector & Nodes
          ctx.save();
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(xStart, yEntry);
          ctx.lineTo(xStart, ySl);
          ctx.stroke();
          ctx.restore();

          ctx.beginPath();
          ctx.arc(xStart, yEntry, 7.5, 0, Math.PI * 2);
          ctx.fillStyle = isBull ? 'rgba(16, 185, 129, 0.30)' : 'rgba(244, 63, 94, 0.30)';
          ctx.fill();

          ctx.beginPath();
          ctx.arc(xStart, yEntry, 4, 0, Math.PI * 2);
          ctx.fillStyle = accentColor;
          ctx.fill();
          ctx.strokeStyle = isDark ? '#0f172a' : '#ffffff';
          ctx.lineWidth = 1.3;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(xStart, ySl, 3.5, 0, Math.PI * 2);
          ctx.fillStyle = slColor;
          ctx.fill();

          // 5. Entry Pill Tag (50% FVG Midpoint)
          // 5. Entry Pill Tag (Simplified to BUY / SELL)
          const labelText = isBull ? 'BUY' : 'SELL';
          ctx.font = '700 10px "JetBrains Mono", monospace';
          const textMetrics = ctx.measureText(labelText);
          const pillW = textMetrics.width + 14;
          const pillH = 18;
          const pillX = Math.min(plotRightX - pillW - 6, Math.max(8, xStart + 10));
          const pillY = isBull ? yEntry - pillH - 6 : yEntry + 6;

          ctx.fillStyle = badgeBg;
          ctx.beginPath();
          ctx.roundRect(pillX, pillY, pillW, pillH, 4);
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'left';
          ctx.fillText(labelText, pillX + 7, pillY + 12.5);

          // 6. Stop Loss Pill Tag (Simplified to SL)
          const slLabelText = 'SL';
          const slMetrics = ctx.measureText(slLabelText);
          const slPillW = slMetrics.width + 12;
          const slPillH = 16;
          const slPillX = Math.min(plotRightX - slPillW - 6, Math.max(8, xStart + 10));
          const slPillY = isBull ? ySl + 4 : ySl - slPillH - 4;

          ctx.fillStyle = 'rgba(217, 119, 6, 0.94)';
          ctx.beginPath();
          ctx.roundRect(slPillX, slPillY, slPillW, slPillH, 4);
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          ctx.fillText(slLabelText, slPillX + 6, slPillY + 11.5);
        }
      }

      ctx.restore();
    }

    function formatPrice(val) {
      const num = Number(val);
      if (isNaN(num)) return '--';
      if (num >= 1000) return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      if (num >= 1) return num.toFixed(2);
      return num.toFixed(4);
    }

    function formatCompactVolume(vol) {
      const num = Number(vol);
      if (isNaN(num) || num === 0) return 'N/A';
      if (num >= 1e9) return (num / 1e9).toFixed(2) + 'B';
      if (num >= 1e6) return (num / 1e6).toFixed(2) + 'M';
      if (num >= 1e3) return (num / 1e3).toFixed(2) + 'K';
      return num.toFixed(0);
    }

    function getIntervalSeconds(interval) {
      const map = {
        '1m': 60,
        '5m': 300,
        '15m': 900,
        '1h': 3600,
        '4h': 14400,
        '1d': 86400,
      };
      return map[interval] || 60;
    }

    function updateOhlcLegend(bar) {
      if (!bar) return;
      const isUp = bar.close >= bar.open;
      el.ohlcTitle.textContent = ASSETS[state.activeAsset].displayPair;
      el.ohlcO.textContent = formatPrice(bar.open);
      el.ohlcH.textContent = formatPrice(bar.high);
      el.ohlcL.textContent = formatPrice(bar.low);
      el.ohlcC.textContent = formatPrice(bar.close);
      el.ohlcC.className = isUp ? 'text-emerald-400' : 'text-rose-400';
      el.ohlcV.textContent = formatCompactVolume(bar.volume);
    }

    function calculateEMA(candles, period) {
      if (!candles || candles.length === 0) return [];
      const k = 2 / (period + 1);
      const emaData = [];
      let prevEma = candles[0].close;

      for (let i = 0; i < candles.length; i++) {
        const close = candles[i].close;
        const ema = i === 0 ? close : close * k + prevEma * (1 - k);
        prevEma = ema;
        emaData.push({ time: candles[i].time, value: ema });
      }
      return emaData;
    }

    function refreshIndicators() {
      const ema9Data = calculateEMA(state.candles, 9);
      const ema15Data = calculateEMA(state.candles, 15);

      ema9Series.setData(state.showEma9 ? ema9Data : []);
      ema15Series.setData(state.showEma15 ? ema15Data : []);

      if (el.legendEma9) {
        el.legendEma9.textContent = ema9Data.length > 0 ? formatPrice(ema9Data[ema9Data.length - 1].value) : '--';
      }
      if (el.legendEma15) {
        el.legendEma15.textContent = ema15Data.length > 0 ? formatPrice(ema15Data[ema15Data.length - 1].value) : '--';
      }

      // Compute & render SandyAlgo SMC overlays
      state.sandyResult = computeSandyAlgoSMC(state.candles, state.sandyConfig);
      if (state.sandyResult && el.sandyBiasBadge) {
        const isBull = state.sandyResult.swingTrend >= 0;
        el.sandyBiasBadge.textContent = isBull ? 'BULL' : 'BEAR';
        el.sandyBiasBadge.className = isBull
          ? 'font-mono text-[10px] px-1 rounded bg-emerald-500/20 text-emerald-300'
          : 'font-mono text-[10px] px-1 rounded bg-rose-500/20 text-rose-300';
      }
      renderSandyAlgoOverlay();
    }

    function setConnectionStatus(label, isLive = true) {
      if (isLive) {
        el.connectionBadge.className = 'flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-semibold';
        el.connectionDot.className = 'w-2 h-2 rounded-full bg-emerald-400 animate-pulse';
      } else {
        el.connectionBadge.className = 'flex items-center gap-2 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-semibold';
        el.connectionDot.className = 'w-2 h-2 rounded-full bg-amber-400 animate-pulse';
      }
      el.connectionText.textContent = label;
    }

    function updateHeaderStats(lastPrice, changePct, highPrice, lowPrice, quoteVol) {
      const pct = parseFloat(changePct);
      const isPositive = isNaN(pct) ? true : pct >= 0;

      el.headerLastPrice.textContent = `$${formatPrice(lastPrice)}`;
      el.headerLastPrice.className = `font-mono font-bold text-base sm:text-lg leading-tight ${isPositive ? 'text-emerald-400' : 'text-rose-400'}`;

      if (changePct !== undefined && !isNaN(pct)) {
        el.headerPriceChange.textContent = `${isPositive ? '+' : ''}${pct.toFixed(2)}%`;
        el.headerPriceChange.className = `font-mono text-[11px] font-semibold ${isPositive ? 'text-emerald-400' : 'text-rose-400'}`;
      }
      if (highPrice !== undefined && highPrice !== null) el.header24hHigh.textContent = `$${formatPrice(highPrice)}`;
      if (lowPrice !== undefined && lowPrice !== null) el.header24hLow.textContent = `$${formatPrice(lowPrice)}`;
      if (quoteVol !== undefined && quoteVol !== null) el.header24hVol.textContent = formatCompactVolume(quoteVol);
    }

    // =========================================================================
    // 3. BINANCE PUBLIC REST API + FALLBACK ENGINE
    // =========================================================================
    async function fetchBinanceJson(pathWithQuery) {
      const orderedBases = [
        state.activeBinanceBase,
        ...BINANCE_ENDPOINTS.filter((b) => b !== state.activeBinanceBase),
      ];

      let lastErr = null;
      for (const base of orderedBases) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 4500);
        try {
          const res = await fetch(`${base}${pathWithQuery}`, {
            signal: controller.signal,
            cache: 'no-store',
          });
          clearTimeout(timeoutId);
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }
          const data = await res.json();
          state.activeBinanceBase = base;
          state.isBinanceLive = true;
          return data;
        } catch (err) {
          clearTimeout(timeoutId);
          lastErr = err;
        }
      }

      state.isBinanceLive = false;
      throw lastErr || new Error('Binance API unreachable');
    }

    async function fetchBinanceKlines(symbol, interval, limit = 220) {
      const raw = await fetchBinanceJson(`/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`);
      return raw.map((k) => ({
        time: Math.floor(k[0] / 1000),
        open: parseFloat(k[1]),
        high: parseFloat(k[2]),
        low: parseFloat(k[3]),
        close: parseFloat(k[4]),
        volume: parseFloat(k[5]),
      }));
    }

    async function syncAllBinance24hTickers() {
      const symbolsParam = encodeURIComponent(JSON.stringify(['BTCUSDT', 'ETHUSDT', 'PAXGUSDT']));
      const tickers = await fetchBinanceJson(`/ticker/24hr?symbols=${symbolsParam}`);

      const symbolToAsset = {
        BTCUSDT: 'BTC',
        ETHUSDT: 'ETH',
        PAXGUSDT: 'XAU',
      };

      tickers.forEach((t) => {
        const key = symbolToAsset[t.symbol];
        if (!key || !marketStore[key]) return;

        const lastPrice = parseFloat(t.lastPrice);
        const open24h = parseFloat(t.openPrice);
        const high24h = parseFloat(t.highPrice);
        const low24h = parseFloat(t.lowPrice);
        const volume24h = parseFloat(t.quoteVolume);
        const changePct = parseFloat(t.priceChangePercent);

        marketStore[key] = {
          lastPrice,
          open24h,
          high24h,
          low24h,
          volume24h,
          changePct,
        };

        updateWatchlistRow(key, lastPrice, changePct);
      });
    }

    function randomNormal() {
      let u = 0, v = 0;
      while (u === 0) u = Math.random();
      while (v === 0) v = Math.random();
      return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
    }

    function initMarketStore() {
      ASSET_ORDER.forEach((key) => {
        const asset = ASSETS[key];
        const open24h = asset.basePrice * (1 + (Math.random() - 0.48) * 0.02);
        marketStore[key] = {
          lastPrice: asset.basePrice,
          open24h: open24h,
          high24h: Math.max(asset.basePrice, open24h) * 1.008,
          low24h: Math.min(asset.basePrice, open24h) * 0.992,
          volume24h: asset.baseVolume * asset.basePrice,
          changePct: ((asset.basePrice - open24h) / open24h) * 100,
        };
      });
    }

    function generateSimulatedHistory(assetKey, interval, count = 220) {
      const asset = ASSETS[assetKey];
      const store = marketStore[assetKey];
      const stepSec = getIntervalSeconds(interval);
      const nowSec = Math.floor(Date.now() / 1000);
      const latestBucket = Math.floor(nowSec / stepSec) * stepSec;

      const tfScale = Math.sqrt(stepSec / 60);
      const barVol = asset.volatility * tfScale * 2.2;

      const candles = new Array(count);
      let closePrice = store.lastPrice;

      for (let i = count - 1; i >= 0; i--) {
        const time = latestBucket - (count - 1 - i) * stepSec;
        const pctMove = randomNormal() * barVol;
        const openPrice = closePrice / (1 + pctMove);

        const bodyHigh = Math.max(openPrice, closePrice);
        const bodyLow = Math.min(openPrice, closePrice);
        const wickUp = bodyHigh * Math.abs(randomNormal()) * barVol * 0.65;
        const wickDown = bodyLow * Math.abs(randomNormal()) * barVol * 0.65;

        const high = bodyHigh + wickUp;
        const low = Math.max(0.01, bodyLow - wickDown);
        const volume = asset.baseVolume * (0.4 + Math.random() * 1.4) * Math.sqrt(tfScale);

        candles[i] = {
          time,
          open: Number(openPrice.toFixed(2)),
          high: Number(high.toFixed(2)),
          low: Number(low.toFixed(2)),
          close: Number(closePrice.toFixed(2)),
          volume: Number(volume.toFixed(2)),
        };

        closePrice = openPrice;
      }

      return candles;
    }

    function switchAsset(assetKey) {
      if (!ASSETS[assetKey] || assetKey === state.activeAsset) return;
      state.activeAsset = assetKey;

      el.assetPills.forEach((pill) => {
        const isTarget = pill.getAttribute('data-asset') === assetKey;
        pill.className = isTarget
          ? 'asset-pill flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all bg-sky-500 text-white shadow-sm'
          : 'asset-pill flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-400 hover:text-white transition-all';
      });

      document.querySelectorAll('.wl-item').forEach((row) => {
        const isTarget = row.getAttribute('data-asset') === assetKey;
        row.className = `wl-item w-full px-4 py-3.5 grid grid-cols-3 items-center text-left hover:bg-slate-800/80 transition-colors ${
          isTarget ? 'bg-sky-500/10 border-l-2 border-l-sky-400' : ''
        }`;
      });

      loadActiveAssetChart();
    }

    function applyInitialCandlesToChart(candles) {
      state.candles = candles;
      const volumeBars = candles.map((c) => ({
        time: c.time,
        value: c.volume,
        color: c.close >= c.open ? 'rgba(16, 185, 129, 0.35)' : 'rgba(244, 63, 94, 0.35)',
      }));

      candleSeries.setData(candles);
      volumeSeries.setData(volumeBars);
      refreshIndicators();

      const lastBar = candles[candles.length - 1];
      if (lastBar) {
        updateOhlcLegend(lastBar);
        document.title = `$${formatPrice(lastBar.close)} ${ASSETS[state.activeAsset].code} — MarketPulse`;
      }
      chart.timeScale().fitContent();
    }

    function pushLiveTickToChart(liveBar) {
      const lastIdx = state.candles.length - 1;
      if (lastIdx >= 0 && state.candles[lastIdx].time === liveBar.time) {
        state.candles[lastIdx] = liveBar;
      } else if (lastIdx < 0 || liveBar.time > state.candles[lastIdx].time) {
        state.candles.push(liveBar);
        if (state.candles.length > 500) state.candles.shift();
      }

      candleSeries.update(liveBar);
      if (volumeSeries) {
        volumeSeries.update({
          time: liveBar.time,
          value: liveBar.volume,
          color: liveBar.close >= liveBar.open ? 'rgba(16, 185, 129, 0.35)' : 'rgba(244, 63, 94, 0.35)',
        });
      }

      const ema9Data = calculateEMA(state.candles, 9);
      if (ema9Data.length > 0) {
        const latestEma9 = ema9Data[ema9Data.length - 1];
        if (state.showEma9) ema9Series.update(latestEma9);
        if (el.legendEma9) el.legendEma9.textContent = formatPrice(latestEma9.value);
      }

      const ema15Data = calculateEMA(state.candles, 15);
      if (ema15Data.length > 0) {
        const latestEma15 = ema15Data[ema15Data.length - 1];
        if (state.showEma15) ema15Series.update(latestEma15);
        if (el.legendEma15) el.legendEma15.textContent = formatPrice(latestEma15.value);
      }

      // Update SandyAlgo SMC structures & order blocks in real time
      state.sandyResult = computeSandyAlgoSMC(state.candles, state.sandyConfig);
      if (state.sandyResult && el.sandyBiasBadge) {
        const isBull = state.sandyResult.swingTrend >= 0;
        el.sandyBiasBadge.textContent = isBull ? 'BULL' : 'BEAR';
        el.sandyBiasBadge.className = isBull
          ? 'font-mono text-[10px] px-1 rounded bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
          : 'font-mono text-[10px] px-1 rounded bg-rose-500/20 text-rose-700 dark:text-rose-300';
      }
      renderSandyAlgoOverlay();

      updateOhlcLegend(liveBar);
      document.title = `$${formatPrice(liveBar.close)} ${ASSETS[state.activeAsset].code} — MarketPulse`;
    }

    async function loadActiveAssetChart() {
      const asset = ASSETS[state.activeAsset];
      const requestedAsset = state.activeAsset;
      const requestedInterval = state.interval;

      el.headerSourceTag.textContent = asset.badge;

      if (asset.binanceSymbol) {
        try {
          setConnectionStatus('SYNCING BINANCE...', true);
          const [candles] = await Promise.all([
            fetchBinanceKlines(asset.binanceSymbol, requestedInterval, 220),
            syncAllBinance24hTickers(),
          ]);

          if (state.activeAsset !== requestedAsset || state.interval !== requestedInterval) return;

          applyInitialCandlesToChart(candles);
          const store = marketStore[requestedAsset];
          updateHeaderStats(store.lastPrice, store.changePct, store.high24h, store.low24h, store.volume24h);
          setConnectionStatus(`BINANCE LIVE (${(state.tickIntervalMs / 1000).toFixed(2).replace(/\.00$/, '')}s)`, true);
          if (el.feedModeLabel) el.feedModeLabel.textContent = 'Binance Public REST';
          return;
        } catch (err) {
          // Fallback cleanly to local tick simulation if Binance REST is blocked in sandbox
          if (el.feedModeLabel) el.feedModeLabel.textContent = 'Fallback Sim (API Blocked)';
        }
      }

      if (state.activeAsset !== requestedAsset || state.interval !== requestedInterval) return;

      const store = marketStore[requestedAsset];
      const candles = generateSimulatedHistory(requestedAsset, requestedInterval, 220);
      applyInitialCandlesToChart(candles);
      updateHeaderStats(store.lastPrice, store.changePct, store.high24h, store.low24h, store.volume24h);
      setConnectionStatus(
        asset.binanceSymbol ? 'FALLBACK SIM' : `NDX STREAM (${(state.tickIntervalMs / 1000).toFixed(2).replace(/\.00$/, '')}s)`,
        !asset.binanceSymbol
      );
    }

    function tickSimulatedAsset(key) {
      const asset = ASSETS[key];
      const store = marketStore[key];
      const tickShock = randomNormal() * asset.volatility;
      const nextPrice = Math.max(0.01, Number((store.lastPrice * (1 + tickShock)).toFixed(2)));
      const tickVolume = Number((asset.baseVolume * 0.05 * Math.random()).toFixed(2));

      store.lastPrice = nextPrice;
      store.high24h = Math.max(store.high24h, nextPrice);
      store.low24h = Math.min(store.low24h, nextPrice);
      store.volume24h += tickVolume * nextPrice;
      store.changePct = ((store.lastPrice - store.open24h) / store.open24h) * 100;

      updateWatchlistRow(key, store.lastPrice, store.changePct);

      if (key === state.activeAsset && state.candles.length > 0) {
        const nowSec = Math.floor(Date.now() / 1000);
        const stepSec = getIntervalSeconds(state.interval);
        const currentBucket = Math.floor(nowSec / stepSec) * stepSec;
        const lastBar = state.candles[state.candles.length - 1];

        const liveBar = currentBucket > lastBar.time
          ? {
              time: currentBucket,
              open: nextPrice,
              high: nextPrice,
              low: nextPrice,
              close: nextPrice,
              volume: tickVolume,
            }
          : {
              time: lastBar.time,
              open: lastBar.open,
              high: Math.max(lastBar.high, nextPrice),
              low: Math.min(lastBar.low, nextPrice),
              close: nextPrice,
              volume: Number((lastBar.volume + tickVolume).toFixed(2)),
            };

        pushLiveTickToChart(liveBar);
        updateHeaderStats(store.lastPrice, store.changePct, store.high24h, store.low24h, store.volume24h);
      }
    }

    function startLivePollingLoop() {
      if (state.pollTimer) clearInterval(state.pollTimer);

      state.pollTimer = setInterval(async () => {
        if (state.isFetching) return;
        state.isFetching = true;

        try {
          const activeCfg = ASSETS[state.activeAsset];

          // 1. Update USTECH tick stream
          tickSimulatedAsset('USTECH');

          // 2. Poll Binance REST for live 24h tickers + active candle
          const tasks = [syncAllBinance24hTickers()];
          if (activeCfg.binanceSymbol) {
            tasks.push(fetchBinanceKlines(activeCfg.binanceSymbol, state.interval, 2));
          }

          const results = await Promise.all(tasks);

          if (activeCfg.binanceSymbol && results[1] && results[1].length > 0) {
            const latestCandles = results[1];
            for (const c of latestCandles) {
              pushLiveTickToChart(c);
            }
            const store = marketStore[state.activeAsset];
            updateHeaderStats(store.lastPrice, store.changePct, store.high24h, store.low24h, store.volume24h);
            setConnectionStatus(`BINANCE LIVE (${(state.tickIntervalMs / 1000).toFixed(2).replace(/\.00$/, '')}s)`, true);
            if (el.feedModeLabel) el.feedModeLabel.textContent = 'Binance Public REST';
          }
        } catch (err) {
          // If Binance REST is unreachable, keep BTC, ETH, and XAU moving smoothly via fallback ticks
          ['BTC', 'ETH', 'XAU'].forEach((k) => tickSimulatedAsset(k));
          setConnectionStatus('FALLBACK SIM', false);
          if (el.feedModeLabel) el.feedModeLabel.textContent = 'Fallback Sim (API Blocked)';
        } finally {
          state.isFetching = false;
        }
      }, state.tickIntervalMs);
    }

    // =========================================================================
    // 4. LIVE 4-INSTRUMENT WATCHLIST SIDEBAR
    // =========================================================================
    function initWatchlistDOM() {
      el.watchlistItems.innerHTML = ASSET_ORDER.map((key) => {
        const item = ASSETS[key];
        const store = marketStore[key];
        const pct = ((store.lastPrice - store.open24h) / store.open24h) * 100;
        const isUp = pct >= 0;
        const isSelected = key === state.activeAsset;

        return `
          <button type="button" id="wl-row-${key}" data-asset="${key}" class="wl-item w-full px-4 py-3.5 grid grid-cols-3 items-center text-left hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors ${isSelected ? 'bg-sky-500/10 border-l-2 border-l-sky-500 dark:border-l-sky-400' : ''}">
            <div>
              <div class="font-bold text-xs text-slate-900 dark:text-white">${item.code}</div>
              <div class="text-[10px] text-slate-500 dark:text-slate-400">${item.name}</div>
            </div>
            <div id="wl-price-${key}" class="text-right font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">$${formatPrice(store.lastPrice)}</div>
            <div class="text-right">
              <span id="wl-chg-${key}" class="inline-block font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded ${
                isUp ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
              }">${isUp ? '+' : ''}${pct.toFixed(2)}%</span>
            </div>
          </button>
        `;
      }).join('');

      document.querySelectorAll('.wl-item').forEach((btn) => {
        btn.addEventListener('click', () => {
          const assetKey = btn.getAttribute('data-asset');
          switchAsset(assetKey);
          if (el.watchlistSidebar) {
            el.watchlistSidebar.classList.add('translate-x-full');
          }
        });
      });
    }

    function updateWatchlistRow(assetKey, price, changePct) {
      const priceEl = document.getElementById(`wl-price-${assetKey}`);
      const chgEl = document.getElementById(`wl-chg-${assetKey}`);
      if (!priceEl || !chgEl) return;

      if (price !== undefined && !isNaN(Number(price))) {
        priceEl.textContent = `$${formatPrice(price)}`;
      }
      if (changePct !== undefined && !isNaN(Number(changePct))) {
        const pct = Number(changePct);
        const isUp = pct >= 0;
        chgEl.textContent = `${isUp ? '+' : ''}${pct.toFixed(2)}%`;
        chgEl.className = `inline-block font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded ${
          isUp ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
        }`;
      }
    }

    // =========================================================================
    // 5. THEME SWITCHER (DARK / LIGHT MODE) & UI CONTROLS
    // =========================================================================
    function applyTheme(theme) {
      state.theme = theme;
      const isDark = theme === 'dark';
      document.documentElement.classList.toggle('dark', isDark);

      if (el.themeIconSun && el.themeIconMoon) {
        el.themeIconSun.classList.toggle('hidden', !isDark);
        el.themeIconMoon.classList.toggle('hidden', isDark);
      }

      if (!useFallbackCanvas && chart && typeof chart.applyOptions === 'function') {
        chart.applyOptions({
          layout: {
            background: { type: 'solid', color: isDark ? '#0f172a' : '#f8fafc' },
            textColor: isDark ? '#94a3b8' : '#475569',
          },
          grid: {
            vertLines: { color: isDark ? '#1e293b' : '#e2e8f0' },
            horzLines: { color: isDark ? '#1e293b' : '#e2e8f0' },
          },
          crosshair: {
            vertLine: {
              color: isDark ? '#475569' : '#94a3b8',
              labelBackgroundColor: isDark ? '#1e293b' : '#334155',
            },
            horzLine: {
              color: isDark ? '#475569' : '#94a3b8',
              labelBackgroundColor: isDark ? '#1e293b' : '#334155',
            },
          },
          rightPriceScale: {
            borderColor: isDark ? '#1e293b' : '#e2e8f0',
          },
          timeScale: {
            borderColor: isDark ? '#1e293b' : '#e2e8f0',
          },
        });
      } else if (chart && chart.timeScale) {
        chart.timeScale().fitContent();
      }

      renderSandyAlgoOverlay();
    }

    function toggleChartZoomMode(forceState) {
      state.isChartZoomed = typeof forceState === 'boolean' ? forceState : !state.isChartZoomed;
      const zoomed = state.isChartZoomed;

      if (el.mainHeader) {
        el.mainHeader.classList.toggle('hidden', zoomed);
      }
      if (el.watchlistSidebar) {
        el.watchlistSidebar.classList.toggle('lg:hidden', zoomed);
        if (zoomed) {
          el.watchlistSidebar.classList.add('translate-x-full');
        }
      }

      if (el.zoomIconExpand && el.zoomIconCompress) {
        el.zoomIconExpand.classList.toggle('hidden', zoomed);
        el.zoomIconCompress.classList.toggle('hidden', !zoomed);
      }
      if (el.zoomBtnLabel) {
        el.zoomBtnLabel.textContent = zoomed ? 'Exit Zoom' : 'Zoom Chart';
      }
      if (el.toggleChartZoom) {
        el.toggleChartZoom.className = zoomed
          ? 'flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-sky-500 text-white border border-sky-400 shadow-sm hover:bg-sky-600 transition-all'
          : 'flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-sky-500/50 hover:text-sky-600 dark:hover:text-sky-300 transition-all';
      }

      // Trigger resize recalculation for Lightweight Charts & SandyAlgo Canvas
      requestAnimationFrame(() => {
        const rect = el.chartContainer.getBoundingClientRect();
        if (!useFallbackCanvas && chart && typeof chart.applyOptions === 'function' && rect.width > 0 && rect.height > 0) {
          chart.applyOptions({ width: rect.width, height: rect.height });
        } else if (chart && chart.timeScale) {
          chart.timeScale().fitContent();
        }
        renderSandyAlgoOverlay();
      });
    }

    function bindUIEventListeners() {
      if (el.toggleChartZoom) {
        el.toggleChartZoom.addEventListener('click', () => {
          toggleChartZoomMode();
        });
      }

      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && state.isChartZoomed) {
          toggleChartZoomMode(false);
        }
      });

      if (el.themeToggleBtn) {
        el.themeToggleBtn.addEventListener('click', () => {
          applyTheme(state.theme === 'dark' ? 'light' : 'dark');
        });
      }

      el.assetPills.forEach((pill) => {
        pill.addEventListener('click', () => {
          switchAsset(pill.getAttribute('data-asset'));
        });
      });

      el.speedButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
          const newSpeed = Number(btn.getAttribute('data-speed'));
          if (!newSpeed || newSpeed === state.tickIntervalMs) return;

          state.tickIntervalMs = newSpeed;
          el.speedButtons.forEach((b) => {
            b.className = 'sim-speed-btn px-2 py-0.5 rounded text-[11px] font-mono text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors';
          });
          btn.className = 'sim-speed-btn px-2 py-0.5 rounded text-[11px] font-mono bg-sky-500 text-white font-semibold transition-colors';

          setConnectionStatus(`BINANCE LIVE (${(state.tickIntervalMs / 1000).toFixed(2).replace(/\.00$/, '')}s)`, state.isBinanceLive);
          startLivePollingLoop();
        });
      });

      el.tfButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
          const newInterval = btn.getAttribute('data-interval');
          if (!newInterval || newInterval === state.interval) return;

          state.interval = newInterval;
          el.tfButtons.forEach((b) => {
            b.className = 'tf-btn px-2.5 py-1 rounded-md text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-all';
          });
          btn.className = 'tf-btn px-2.5 py-1 rounded-md text-xs font-semibold transition-all bg-sky-500 text-white shadow-sm';

          loadActiveAssetChart();
        });
      });

      if (el.toggleEma9) {
        el.toggleEma9.addEventListener('click', () => {
          state.showEma9 = !state.showEma9;
          el.toggleEma9.className = state.showEma9
            ? 'flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-cyan-500/15 border border-cyan-500/40 text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/25 transition-all'
            : 'flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition-all';
          refreshIndicators();
        });
      }

      if (el.toggleEma15) {
        el.toggleEma15.addEventListener('click', () => {
          state.showEma15 = !state.showEma15;
          el.toggleEma15.className = state.showEma15
            ? 'flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 transition-all'
            : 'flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition-all';
          refreshIndicators();
        });
      }

      if (el.toggleSandyAlgo) {
        el.toggleSandyAlgo.addEventListener('click', () => {
          state.showSandyAlgo = !state.showSandyAlgo;
          el.toggleSandyAlgo.className = state.showSandyAlgo
            ? 'flex items-center gap-1.5 px-2.5 py-1 rounded-l-md text-xs font-semibold bg-indigo-500/20 border border-indigo-500/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/30 transition-all'
            : 'flex items-center gap-1.5 px-2.5 py-1 rounded-l-md text-xs font-semibold bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition-all';
          renderSandyAlgoOverlay();
        });
      }

      if (el.toggleFvgObEntry) {
        el.toggleFvgObEntry.addEventListener('click', () => {
          state.showFvgObEntry = !state.showFvgObEntry;
          el.toggleFvgObEntry.className = state.showFvgObEntry
            ? 'flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-500/15 border border-emerald-500/45 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 transition-all'
            : 'flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition-all';
          renderSandyAlgoOverlay();
        });
      }

      if (el.sandySettingsBtn && el.sandySettingsPopover) {
        el.sandySettingsBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          el.sandySettingsPopover.classList.toggle('hidden');
        });

        document.addEventListener('click', (e) => {
          const wrapper = document.getElementById('sandy-algo-group');
          if (wrapper && !wrapper.contains(e.target)) {
            el.sandySettingsPopover.classList.add('hidden');
          }
        });

        const smcOptionMap = {
          'smc-opt-swing': 'showSwingStructure',
          'smc-opt-internal': 'showInternalStructure',
          'smc-opt-iob': 'showInternalOB',
          'smc-opt-sob': 'showSwingOB',
          'smc-opt-eqhl': 'showEqhl',
          'smc-opt-fvg': 'showFvg',
          'smc-opt-hl': 'showHighLowSwings',
          'smc-opt-zones': 'showZones',
        };

        Object.entries(smcOptionMap).forEach(([domId, configKey]) => {
          const checkbox = document.getElementById(domId);
          if (checkbox) {
            checkbox.addEventListener('change', () => {
              state.sandyConfig[configKey] = checkbox.checked;
              refreshIndicators();
            });
          }
        });

        // OB & FVG Color Intensity Controls
        const bindIntensityControl = (sliderId, valId, decId, incId, configKey) => {
          const slider = document.getElementById(sliderId);
          const valLabel = document.getElementById(valId);
          const decBtn = document.getElementById(decId);
          const incBtn = document.getElementById(incId);
          if (!slider || !valLabel) return;

          const updateIntensity = (pct) => {
            const clamped = Math.max(15, Math.min(250, Math.round(pct)));
            slider.value = clamped;
            valLabel.textContent = `${clamped}%`;
            state.sandyConfig[configKey] = clamped / 100;
            renderSandyAlgoOverlay();
          };

          slider.addEventListener('input', () => updateIntensity(Number(slider.value)));
          if (decBtn) decBtn.addEventListener('click', () => updateIntensity(Number(slider.value) - 15));
          if (incBtn) incBtn.addEventListener('click', () => updateIntensity(Number(slider.value) + 15));
        };

        bindIntensityControl('smc-opt-ob-intensity', 'ob-intensity-val', 'ob-intensity-dec', 'ob-intensity-inc', 'obIntensity');
        bindIntensityControl('smc-opt-fvg-intensity', 'fvg-intensity-val', 'fvg-intensity-dec', 'fvg-intensity-inc', 'fvgIntensity');
      }

      if (el.toggleWatchlistBtn && el.watchlistSidebar) {
        el.toggleWatchlistBtn.addEventListener('click', () => {
          el.watchlistSidebar.classList.toggle('translate-x-full');
        });
      }
    }

    // =========================================================================
    // 6. BOOTSTRAP APPLICATION
    // =========================================================================
    function bootstrapApp() {
      initMarketStore();
      bindUIEventListeners();
      initWatchlistDOM();
      loadActiveAssetChart();
      startLivePollingLoop();
    }

    if (document.readyState === 'loading') {
      window.addEventListener('DOMContentLoaded', bootstrapApp);
    } else {
      bootstrapApp();
    }