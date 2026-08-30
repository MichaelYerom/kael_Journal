import React, { useMemo, useState, useRef } from "react";
import {
  Info,
  ChevronLeft,
  ChevronRight,
  ArrowUp,
  ArrowDown,
  Plus,
} from "lucide-react";
import "./Dashboard.css";
import { parseMoney, normalizeOutcome } from "./journalRules.js";

/* ============================================================
   METRIC COMPUTATION
   ============================================================ */
function computeMetrics(trades) {
  const closed = trades.filter((t) => t.status === "closed");
  const winners = closed.filter((t) => t.pnl > 0);
  const losers = closed.filter((t) => t.pnl < 0);

  const totalPnl = closed.reduce((s, t) => s + t.pnl, 0);
  const grossWin = winners.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(losers.reduce((s, t) => s + t.pnl, 0));
  const profitFactor = grossLoss === 0 ? grossWin : grossWin / grossLoss;
  const avgWin = winners.length ? grossWin / winners.length : 0;
  const avgLoss = losers.length ? -grossLoss / losers.length : 0;
  const winRateByTrades = closed.length
    ? Math.round((winners.length / closed.length) * 100)
    : 0;

  // group by day for calendar + cumulative chart
  const byDay = {};
  closed.forEach((t) => {
    byDay[t.date] = byDay[t.date] || { pnl: 0, trades: 0 };
    byDay[t.date].pnl += t.pnl;
    byDay[t.date].trades += 1;
  });
  const days = Object.keys(byDay).sort();
  const winDays = days.filter((d) => byDay[d].pnl > 0).length;
  const loseDays = days.filter((d) => byDay[d].pnl < 0).length;
  const winRateByDays = days.length
    ? Math.round((winDays / (winDays + loseDays || 1)) * 100)
    : 0;

  let running = 0;
  const cumulative = days.map((d) => {
    running += byDay[d].pnl;
    return { date: d, value: running };
  });

  return {
    totalPnl,
    tradesTotal: closed.length,
    profitFactor,
    avgWin,
    avgLoss,
    winRateByTrades,
    winnersTrades: winners.length,
    losersTrades: losers.length,
    winRateByDays,
    winDays,
    loseDays,
    byDay,
    cumulative,
  };
}

const fmtMoney = (n) => {
  const sign = n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n || 0).toLocaleString(undefined, {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
  })}`;
};

/* ============================================================
   DONUT CHART
   ============================================================ */
function DonutChart({ winRate, winners, losers, label }) {
  const r = 54;
  const c = 2 * Math.PI * r;
  const winLen = (winRate / 100) * c;

  return (
    <div className="dz-donut-row">
      <svg viewBox="0 0 140 140" className="dz-donut">
        <circle cx="70" cy="70" r={r} className="dz-donut-track" />
        <circle
          cx="70"
          cy="70"
          r={r}
          className="dz-donut-loss"
          strokeDasharray={`${Math.max(0, c - winLen)} ${winLen}`}
          strokeDashoffset={-winLen}
        />
        <circle
          cx="70"
          cy="70"
          r={r}
          className="dz-donut-win"
          strokeDasharray={`${winLen} ${Math.max(0, c - winLen)}`}
        />
        <text x="70" y="66" textAnchor="middle" className="dz-donut-value">
          {winRate}%
        </text>
        <text x="70" y="84" textAnchor="middle" className="dz-donut-label">
          {label}
        </text>
      </svg>
      <div className="dz-donut-legend">
        <div className="dz-legend-item">
          <span className="dz-dot dz-dot-win" />
          <div>
            <div className="dz-legend-value">{winners}</div>
            <div className="dz-legend-caption">winners</div>
          </div>
        </div>
        <div className="dz-legend-item">
          <span className="dz-dot dz-dot-loss" />
          <div>
            <div className="dz-legend-value">{losers}</div>
            <div className="dz-legend-caption">losers</div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   CUMULATIVE P&L AREA CHART
   ============================================================ */
function CumulativeChart({ data }) {
  const [hover, setHover] = useState(null);
  const svgRef = useRef(null);
  const W = 760;
  const H = 220;
  const padL = 56;
  const padB = 24;
  const padT = 10;

  if (!data || !data.length) {
    return <div className="dz-empty">No closed trades in this range yet.</div>;
  }

  const values = data.map((d) => d.value);
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const range = max - min || 1;

  const x = (i) => padL + (i / (data.length - 1 || 1)) * (W - padL - 10);
  const y = (v) => padT + (1 - (v - min) / range) * (H - padT - padB);

  const linePath = data
    .map((d, i) => `${i === 0 ? "M" : "L"} ${x(i)} ${y(d.value)}`)
    .join(" ");
  const areaPath = `${linePath} L ${x(data.length - 1)} ${y(min)} L ${x(0)} ${y(
    min
  )} Z`;

  const yTicks = 4;
  const tickVals = Array.from({ length: yTicks + 1 }, (_, i) =>
    Math.round(min + (range * i) / yTicks)
  );

  function handleMove(e) {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    let closest = 0;
    let bestDist = Infinity;
    data.forEach((_, i) => {
      const dist = Math.abs(x(i) - px);
      if (dist < bestDist) {
        bestDist = dist;
        closest = i;
      }
    });
    setHover(closest);
  }

  return (
    <div className="dz-chart-wrap">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="dz-chart"
        onMouseMove={handleMove}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id="dzAreaFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--dz-positive)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--dz-positive)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {tickVals.map((v, i) => (
          <g key={i}>
            <line
              x1={padL}
              x2={W - 10}
              y1={y(v)}
              y2={y(v)}
              className="dz-gridline"
            />
            <text x={padL - 10} y={y(v) + 4} textAnchor="end" className="dz-tick">
              {v >= 0 ? `$${v.toLocaleString()}` : `-$${Math.abs(v).toLocaleString()}`}
            </text>
          </g>
        ))}

        <path d={areaPath} fill="url(#dzAreaFill)" stroke="none" />
        <path d={linePath} className="dz-line" fill="none" />

        {hover !== null && (
          <g>
            <line
              x1={x(hover)}
              x2={x(hover)}
              y1={padT}
              y2={H - padB}
              className="dz-crosshair"
            />
            <circle cx={x(hover)} cy={y(data[hover].value)} r="4" className="dz-hover-dot" />
          </g>
        )}
      </svg>

      {hover !== null && (
        <div
          className="dz-tooltip"
          style={{
            left: `${(x(hover) / W) * 100}%`,
            top: `${(y(data[hover].value) / H) * 100}%`,
          }}
        >
          <div className="dz-tooltip-date">{data[hover].date}</div>
          <div
            className={`dz-tooltip-value ${
              data[hover].value >= 0 ? "dz-positive-text" : "dz-negative-text"
            }`}
          >
            {fmtMoney(data[hover].value)}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================
   CALENDAR HEATMAP
   ============================================================ */
function CalendarHeatmap({ byDay }) {
  // Try to default to the current month or the most recent trade month
  const today = new Date();
  const [cursor, setCursor] = useState(new Date(today.getFullYear(), today.getMonth(), 1));

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const monthLabel = cursor.toLocaleString("default", {
    month: "long",
    year: "numeric",
  });

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  function dayKey(d) {
    return `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(
      2,
      "0"
    )}`;
  }

  return (
    <div className="dz-card dz-calendar-card">
      <div className="dz-calendar-header">
        <h3>{monthLabel}</h3>
        <div className="dz-cal-nav">
          <button
            aria-label="Previous month"
            onClick={() => setCursor(new Date(year, month - 1, 1))}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            aria-label="Next month"
            onClick={() => setCursor(new Date(year, month + 1, 1))}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <div className="dz-cal-grid dz-cal-dow">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
          <div key={d} className="dz-cal-dow-cell">
            {d}
          </div>
        ))}
      </div>

      <div className="dz-cal-grid">
        {cells.map((d, i) => {
          if (d === null) return <div key={i} className="dz-cal-cell dz-cal-blank" />;
          const info = byDay[dayKey(d)];
          const cls = !info
            ? ""
            : info.pnl >= 0
            ? "dz-cal-win"
            : "dz-cal-loss";
          return (
            <div key={i} className={`dz-cal-cell ${cls}`}>
              <span className="dz-cal-daynum">{d}</span>
              {info && (
                <>
                  <span
                    className={`dz-cal-amount ${
                      info.pnl >= 0 ? "dz-positive-text" : "dz-negative-text"
                    }`}
                  >
                    {info.pnl >= 0 ? "+" : "-"}${Math.abs(Math.round(info.pnl))}
                  </span>
                  <span className="dz-cal-count">
                    {info.trades} trade{info.trades > 1 ? "s" : ""}
                  </span>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================
   KPI CARD
   ============================================================ */
function KpiCard({ label, value, sub, trend, tone }) {
  return (
    <div className="dz-card dz-kpi">
      <div className="dz-kpi-label">
        {label}
        <Info size={13} className="dz-info-icon" />
      </div>
      <div className={`dz-kpi-value ${tone === "danger" ? "dz-negative-text" : ""}`}>
        {value}
      </div>
      {sub && (
        <div className="dz-kpi-sub">
          {trend && (
            <span className={trend.dir === "up" ? "dz-positive-text" : "dz-negative-text"}>
              {trend.dir === "up" ? <ArrowUp size={11} /> : <ArrowDown size={11} />}
              {trend.value}
            </span>
          )}
          {sub}
        </div>
      )}
    </div>
  );
}

/* ============================================================
   MAIN DASHBOARD
   ============================================================ */
export default function Dashboard({ trades: rawTrades = [] }) {
  // Map real app data schema to Dashboard schema
  const mappedTrades = useMemo(() => {
    return rawTrades.map((t) => {
      const outcome = normalizeOutcome(t);
      const isClosed = ['Win', 'Loss', 'BE'].includes(outcome);
      const pnl = parseMoney(t.pnl);

      return {
        date: String(t.date || "").split("T")[0] || "1970-01-01",
        symbol: t.asset || t.symbol || "Unknown",
        volume: t.volume || 0,
        execs: t.execs || 1,
        pnl: Number.isNaN(pnl) ? 0 : pnl,
        status: isClosed ? "closed" : "open",
      };
    });
  }, [rawTrades]);

  const m = useMemo(() => computeMetrics(mappedTrades), [mappedTrades]);

  const [chartTab, setChartTab] = useState("cumulative");
  const [tableTab, setTableTab] = useState("recent");

  const openPositions = mappedTrades.filter((t) => t.status === "open");
  const recentTrades = mappedTrades.filter((t) => t.status === "closed").slice(-8).reverse();

  const dailyNet = m.cumulative.map((d, i, arr) => ({
    date: d.date,
    value: d.value - (arr[i - 1]?.value ?? 0),
  }));

  return (
    <div className="dz-dashboard">
      {/* toolbar row */}
      <div className="dz-toolbar">
        <button className="dz-btn-primary">
          <Plus size={15} /> Import trades
        </button>
        <div className="dz-toolbar-spacer" />
        {/* TODO: Add a real date-range picker here later */}
        {/* <div className="dz-date-range">Jan 21, 2021 – Feb 23, 2021</div> */}
      </div>

      {/* KPI row */}
      <div className="dz-grid dz-grid-4">
        <KpiCard
          label="Total P&L"
          value={fmtMoney(m.totalPnl)}
          sub={`Trades in total: ${m.tradesTotal}`}
        />
        <KpiCard
          label="Profit factor"
          value={Number.isFinite(m.profitFactor) ? m.profitFactor.toFixed(2) : "∞"}
        />
        <KpiCard
          label="Average winning trade"
          value={fmtMoney(m.avgWin)}
        />
        <KpiCard
          label="Average losing trade"
          value={fmtMoney(m.avgLoss)}
          tone="danger"
        />
      </div>

      {/* donuts + chart row */}
      <div className="dz-grid dz-grid-main">
        <div className="dz-stack">
          <div className="dz-card">
            <div className="dz-card-title">
              Winning % By Trades <Info size={13} className="dz-info-icon" />
            </div>
            <DonutChart
              winRate={m.winRateByTrades}
              winners={m.winnersTrades}
              losers={m.losersTrades}
              label="winrate"
            />
          </div>
          <div className="dz-card">
            <div className="dz-card-title">
              Winning % By Days <Info size={13} className="dz-info-icon" />
            </div>
            <DonutChart
              winRate={m.winRateByDays}
              winners={m.winDays}
              losers={m.loseDays}
              label="winrate"
            />
          </div>
        </div>

        <div className="dz-card dz-chart-card">
          <div className="dz-chart-tabs">
            <button
              className={chartTab === "cumulative" ? "active" : ""}
              onClick={() => setChartTab("cumulative")}
            >
              Daily Net cumulative P&L
            </button>
            <button
              className={chartTab === "daily" ? "active" : ""}
              onClick={() => setChartTab("daily")}
            >
              Net daily P&L
            </button>
          </div>
          <CumulativeChart data={chartTab === "cumulative" ? m.cumulative : dailyNet} />
        </div>
      </div>

      {/* calendar + table row */}
      <div className="dz-grid dz-grid-split">
        <CalendarHeatmap byDay={m.byDay} />

        <div className="dz-card dz-table-card">
          <div className="dz-table-tabs">
            <button
              className={tableTab === "recent" ? "active" : ""}
              onClick={() => setTableTab("recent")}
            >
              Recent trades
            </button>
            <button
              className={tableTab === "open" ? "active" : ""}
              onClick={() => setTableTab("open")}
            >
              Open positions
            </button>
          </div>

          <table className="dz-table">
            <thead>
              <tr>
                <th>Open date</th>
                <th>Symbol</th>
                <th>Volume</th>
                <th>Execs</th>
                <th>P&L</th>
              </tr>
            </thead>
            <tbody>
              {(tableTab === "open" ? openPositions : recentTrades).map((t, i) => (
                <tr key={i}>
                  <td>{t.date}</td>
                  <td className="dz-symbol">{t.symbol}</td>
                  <td>{t.volume === 0 ? "-" : t.volume.toLocaleString()}</td>
                  <td>{t.execs}</td>
                  <td>
                    {t.status === "open" ? (
                      <span className="dz-pill dz-pill-info">open</span>
                    ) : (
                      <span className={t.pnl >= 0 ? "dz-positive-text" : "dz-negative-text"}>
                        {fmtMoney(t.pnl)}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {((tableTab === "open" ? openPositions : recentTrades).length === 0) && (
                <tr>
                  <td colSpan="5" style={{ textAlign: "center", color: "var(--dz-text-faint)", padding: "20px" }}>
                    No trades to show
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
