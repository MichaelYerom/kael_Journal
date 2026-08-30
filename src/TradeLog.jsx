import React, { useMemo, useState, useEffect } from "react";
import {
  Filter,
  Calendar as CalendarIcon,
  ChevronDown,
  Info,
  MoreHorizontal,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import "./TradeLog.css";
import { parseMoney, normalizeOutcome, parseRR } from "./journalRules.js";

/* ============================================================
   HELPERS
   ============================================================ */
function isTradeRecord(trade) {
  const outcome = normalizeOutcome(trade);
  const pnl = String(trade.pnl ?? "").trim();
  return outcome !== "" || pnl !== "";
}

const fmtMoney = (n) => {
  if (n === null || n === undefined) return "–";
  const sign = n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n).toLocaleString(undefined, {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
  })}`;
};

const fmtR = (n) => {
  if (n === null || n === undefined || isNaN(n)) return "–";
  return `${n.toFixed(2)}R`;
};

function computeDuration(entry, exit) {
  if (!entry || !exit) return "–";
  const [eh, em] = entry.split(":").map(Number);
  const [xh, xm] = exit.split(":").map(Number);
  if (isNaN(eh) || isNaN(em) || isNaN(xh) || isNaN(xm)) return "–";
  let eMins = eh * 60 + em;
  let xMins = xh * 60 + xm;
  if (xMins < eMins) xMins += 24 * 60;
  const diff = xMins - eMins;
  const h = Math.floor(diff / 60);
  const m = diff % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return "<1m";
}

/* ============================================================
   METRICS
   ============================================================ */
function computeSummary(trades) {
  const total = trades.reduce((s, t) => s + t.netPnl, 0);
  const wins = trades.filter((t) => t.status === "win");
  const losses = trades.filter((t) => t.status === "loss");
  const grossWin = wins.reduce((s, t) => s + t.netPnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.netPnl, 0));
  const profitFactor = grossLoss === 0 ? grossWin : grossWin / grossLoss;
  const winRate = trades.length ? (wins.length / trades.length) * 100 : 0;
  const avgWin = wins.length ? grossWin / wins.length : 0;
  const avgLoss = losses.length ? -grossLoss / losses.length : 0;

  let running = 0;
  const curve = trades
    .slice()
    .reverse()
    .map((t) => {
      running += t.netPnl;
      return running;
    });

  return {
    total,
    count: trades.length,
    profitFactor,
    winRate,
    winCount: wins.length,
    lossCount: losses.length,
    avgWin,
    avgLoss,
    curve,
  };
}

/* ============================================================
   MINI SPARKLINE (Net Cumulative P&L card)
   ============================================================ */
function Sparkline({ points }) {
  const W = 260;
  const H = 70;
  if (!points.length) return null;
  const min = Math.min(...points, 0);
  const max = Math.max(...points, 0);
  const range = max - min || 1;
  const x = (i) => (i / (points.length - 1 || 1)) * W;
  const y = (v) => H - ((v - min) / range) * H;
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"} ${x(i)} ${y(p)}`).join(" ");
  const area = `${line} L ${W} ${H} L 0 ${H} Z`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="tl-spark">
      <defs>
        <linearGradient id="tlSparkFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--dz-positive)" stopOpacity="0.35" />
          <stop offset="100%" stopColor="var(--dz-positive)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#tlSparkFill)" stroke="none" />
      <path d={line} fill="none" className="tl-spark-line" />
    </svg>
  );
}

/* ============================================================
   HALF GAUGE (Profit Factor)
   ============================================================ */
function HalfGauge({ splitFraction }) {
  const r = 44;
  const c = Math.PI * r; // half circumference
  const split = Math.max(0, Math.min(1, splitFraction));
  const greenLen = c * split;

  return (
    <svg viewBox="0 0 110 62" className="tl-gauge">
      <path
        d="M 6 56 A 44 44 0 0 1 104 56"
        className="tl-gauge-track"
        fill="none"
      />
      <path
        d="M 6 56 A 44 44 0 0 1 104 56"
        className="tl-gauge-loss"
        fill="none"
        strokeDasharray={`${c - greenLen} ${greenLen}`}
        strokeDashoffset={0}
      />
      <path
        d="M 6 56 A 44 44 0 0 1 104 56"
        className="tl-gauge-win"
        fill="none"
        strokeDasharray={`${greenLen} ${c - greenLen}`}
        strokeDashoffset={0}
      />
    </svg>
  );
}

/* ============================================================
   WIN % DONUT
   ============================================================ */
function WinDonut({ winRate }) {
  const r = 40;
  const c = 2 * Math.PI * r;
  const winLen = (winRate / 100) * c;
  return (
    <svg viewBox="0 0 100 100" className="tl-donut">
      <circle cx="50" cy="50" r={r} className="tl-donut-track" />
      <circle
        cx="50"
        cy="50"
        r={r}
        className="tl-donut-loss"
        strokeDasharray={`${c - winLen} ${winLen}`}
        strokeDashoffset={-winLen}
      />
      <circle
        cx="50"
        cy="50"
        r={r}
        className="tl-donut-win"
        strokeDasharray={`${winLen} ${c - winLen}`}
      />
    </svg>
  );
}

/* ============================================================
   AVG WIN/LOSS BAR
   ============================================================ */
function AvgWinLossBar({ avgWin, avgLoss }) {
  const winAbs = Math.abs(avgWin);
  const lossAbs = Math.abs(avgLoss);
  const total = winAbs + lossAbs || 1;
  const winPct = (winAbs / total) * 100;

  return (
    <div className="tl-wlbar-wrap">
      <div className="tl-wlbar-track">
        <div className="tl-wlbar-win" style={{ width: `${winPct}%` }} />
        <div className="tl-wlbar-loss" style={{ width: `${100 - winPct}%` }} />
      </div>
      <div className="tl-wlbar-labels">
        <span className="dz-positive-text">
          {avgWin >= 1000 ? `$${(avgWin / 1000).toFixed(2)}K` : fmtMoney(avgWin)}
        </span>
        <span className="dz-negative-text">
          {avgLoss <= -1000 ? `-$${(Math.abs(avgLoss) / 1000).toFixed(1)}K` : fmtMoney(avgLoss)}
        </span>
      </div>
    </div>
  );
}

/* ============================================================
   ZELLA SCALE MINI BAR (per row)
   ============================================================ */
function ZellaScale({ value }) {
  if (value === null || value === undefined) return <span>–</span>;
  const positive = value >= 0;
  const pct = Math.min(100, Math.abs(value) * 100);
  return (
    <div className="tl-zscale">
      <div className="tl-zscale-track" />
      <div
        className={`tl-zscale-fill ${positive ? "tl-zscale-pos" : "tl-zscale-neg"}`}
        style={{
          width: `${pct}%`,
          left: positive ? "50%" : `${50 - pct}%`,
        }}
      />
    </div>
  );
}

/* ============================================================
   DROPDOWN BUTTON (Filters / Date range / Accounts)
   ============================================================ */
function ToolbarButton({ icon, label, onClear, onClick, children }) {
  return (
    <div style={{ position: "relative" }}>
      <button className="tl-toolbar-btn" onClick={onClick}>
        {icon}
        <span>{label}</span>
        {onClear ? (
          <span
            className="tl-toolbar-clear"
            onClick={(e) => {
              e.stopPropagation();
              onClear();
            }}
          >
            ×
          </span>
        ) : null}
        <ChevronDown size={14} />
      </button>
      {children}
    </div>
  );
}

/* ============================================================
   MAIN COMPONENT
   ============================================================ */
export default function TradeLog({ trades: rawTrades }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const [selected, setSelected] = useState(new Set());
  
  // Mapped trades matching internal schema
  const mappedTrades = useMemo(() => {
    return (rawTrades || [])
      .filter(isTradeRecord)
      .map((t) => {
        const netPnl = parseMoney(t.pnl);
        const outcome = normalizeOutcome(t);
        let status = "win";
        if (outcome === "Loss" || netPnl < 0) status = "loss";
        else if (outcome === "BE" || netPnl === 0) status = "be";
        
        let setups = [];
        if (Array.isArray(t.setupTags) && t.setupTags.length > 0) setups = t.setupTags;
        else if (t.strategy) setups = [t.strategy];

        const rawR = parseRR(t.rr);
        const realizedR = Number.isNaN(rawR) ? null : rawR;

        return {
          id: t.id,
          raw: t,
          date: String(t.date || "").split("T")[0] || "1970-01-01",
          symbol: t.asset || t.symbol || "Unknown",
          netPnl,
          status,
          initialRisk: null,
          realizedR,
          duration: computeDuration(t.entryTime, t.exitTime),
          setups,
          zellaScale: null,
          entryPrice: t.entryPrice ? Number(t.entryPrice) : null,
        };
      });
  }, [rawTrades]);

  // Apply filters
  const trades = useMemo(() => {
    return mappedTrades
      .filter((t) => {
        if (filter === "all") return true;
        if (filter === "win") return t.status === "win";
        if (filter === "loss") return t.status === "loss";
        if (filter === "be") return t.status === "be";
        return true;
      })
      .filter((t) => {
        if (!query) return true;
        const searchStr = `${t.symbol} ${t.status} ${t.setups.join(" ")}`.toLowerCase();
        return searchStr.includes(query.toLowerCase());
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [mappedTrades, filter, query]);

  const summary = useMemo(() => computeSummary(trades), [trades]);

  const allSelected = selected.size === trades.length && trades.length > 0;
  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(trades.map((_, i) => i)));
  }
  function toggleRow(i) {
    const next = new Set(selected);
    next.has(i) ? next.delete(i) : next.add(i);
    setSelected(next);
  }

  return (
    <div className="dz-tradelog">
      {/* header */}
      <div className="tl-header">
        <h1>Trade Log</h1>
        <div className="tl-header-actions">
          <ToolbarButton
            icon={<Filter size={14} />}
            label="Filters"
            onClick={() => setFilterOpen(!filterOpen)}
          >
            {filterOpen && (
              <div className="tl-dropdown-menu">
                <label>
                  Search
                  <input 
                    type="text" 
                    placeholder="Search symbol, setup..."
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                <label>
                  Outcome
                  <select value={filter} onChange={(e) => setFilter(e.target.value)}>
                    <option value="all">All trades</option>
                    <option value="win">Wins</option>
                    <option value="loss">Losses</option>
                    <option value="be">Break-even</option>
                  </select>
                </label>
              </div>
            )}
          </ToolbarButton>
          <ToolbarButton
            icon={<CalendarIcon size={14} />}
            label="All Dates"
          />
          <ToolbarButton label="All Accounts" />
          <div className="tl-avatar" />
        </div>
      </div>

      {/* summary cards */}
      <div className="dz-grid dz-grid-4">
        <div className="dz-card tl-summary-card">
          <div className="tl-summary-title">
            Net Cumulative P&L
            <span className="tl-count-badge">{summary.count}</span>
          </div>
          <div className="tl-summary-value dz-positive-text">
            {fmtMoney(summary.total)}
          </div>
          <Sparkline points={summary.curve} />
        </div>

        <div className="dz-card tl-summary-card">
          <div className="tl-summary-title">
            Profit Factor <Info size={13} className="dz-info-icon" />
          </div>
          <div className="tl-gauge-row">
            <div className="tl-summary-value">{summary.profitFactor.toFixed(2)}</div>
            <HalfGauge splitFraction={Math.min(1, summary.profitFactor / 3)} />
          </div>
        </div>

        <div className="dz-card tl-summary-card">
          <div className="tl-summary-title">
            Trade Win %
            <Info size={13} className="dz-info-icon" />
            <span className="tl-count-badge tl-badge-win">{summary.winCount}</span>
            <span className="tl-count-badge tl-badge-loss">{summary.lossCount}</span>
          </div>
          <div className="tl-gauge-row">
            <div className="tl-summary-value">{summary.winRate.toFixed(2)}%</div>
            <WinDonut winRate={summary.winRate} />
          </div>
        </div>

        <div className="dz-card tl-summary-card">
          <div className="tl-summary-title">
            Avg win/loss trade <Info size={13} className="dz-info-icon" />
          </div>
          <div className="tl-summary-value">
            {(summary.avgLoss === 0 ? summary.avgWin : Math.abs(summary.avgWin / summary.avgLoss)).toFixed(2)}
          </div>
          <AvgWinLossBar avgWin={summary.avgWin} avgLoss={summary.avgLoss} />
        </div>
      </div>

      {/* table */}
      <div className="dz-card tl-table-card">
        <div className="tl-table-scroll">
          <table className="dz-table tl-table">
            <thead>
              <tr>
                <th className="tl-checkbox-col">
                  <input type="checkbox" checked={allSelected} onChange={toggleAll} />
                </th>
                <th>Open Date</th>
                <th>Symbol</th>
                <th>Status</th>
                <th>Initial Risk</th>
                <th>Net P&L</th>
                <th>Realized R Multiple</th>
                <th>Duration</th>
                <th>Setups</th>
                <th>Zella Scale</th>
                <th>Entry Price</th>
                <th className="tl-more-col" />
              </tr>
            </thead>
            <tbody>
              {trades.map((t, i) => (
                <tr key={t.id || i}>
                  <td>
                    <input
                      type="checkbox"
                      checked={selected.has(i)}
                      onChange={() => toggleRow(i)}
                    />
                  </td>
                  <td>{t.date}</td>
                  <td className="dz-symbol">{t.symbol}</td>
                  <td>
                    <span className={`tl-status-pill tl-status-${t.status}`}>
                      {t.status === "win" ? "WIN" : t.status === "loss" ? "LOSS" : "BE"}
                    </span>
                  </td>
                  <td>{t.initialRisk === null ? "–" : fmtMoney(t.initialRisk)}</td>
                  <td className={t.netPnl >= 0 ? (t.netPnl === 0 ? "" : "dz-positive-text") : "dz-negative-text"}>
                    {fmtMoney(t.netPnl)}
                  </td>
                  <td>{fmtR(t.realizedR)}</td>
                  <td>{t.duration}</td>
                  <td>
                    {t.setups.map((s, si) => (
                      <span key={si} className="tl-setup-pill">
                        {s}
                      </span>
                    ))}
                  </td>
                  <td>
                    <ZellaScale value={t.zellaScale} />
                  </td>
                  <td>{t.entryPrice === null ? "–" : `$${t.entryPrice}`}</td>
                  <td className="tl-more-col">
                    <MoreHorizontal size={16} className="dz-info-icon" />
                  </td>
                </tr>
              ))}
              {trades.length === 0 && (
                <tr>
                  <td colSpan="12" style={{ textAlign: "center", padding: "40px", color: "var(--dz-text-dim)" }}>
                    No trades match your filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="tl-footer">
          <div className="tl-per-page">
            Trades per page:
            <select defaultValue={50}>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </div>
          <div className="tl-footer-spacer" />
          <div className="tl-page-count">
            1 - {trades.length} of {trades.length} trades
          </div>
          <div className="tl-pagination">
            <span>1</span>
            <ChevronDown size={12} />
            <span className="tl-page-sep">of 1 pages</span>
            <button disabled>
              <ChevronLeft size={14} />
            </button>
            <button disabled>
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
