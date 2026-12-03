/**
 * Live Semrush API unit budget guard.
 * Enforces monthly cap + reserve floor using live balance + ledger spend.
 */

import fs from "node:fs";
import path from "node:path";
import { fetchApiUnitsBalance } from "./semrush-api.mjs";

export const DEFAULT_MONTHLY_CAP = 500_000;
export const DEFAULT_RESERVE_FLOOR = 200_000;

/**
 * @param {string} [iso]
 * @returns {string} YYYY-MM
 */
export function monthKey(iso) {
  const d = iso ? new Date(iso) : new Date();
  return d.toISOString().slice(0, 7);
}

/**
 * @param {string} root
 * @returns {string}
 */
export function ledgerPath(root) {
  return path.join(root, "semrush", "budget-ledger.jsonl");
}

/**
 * @param {string} filePath
 * @returns {Array<object>}
 */
export function loadLedger(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/).filter(Boolean);
  /** @type {Array<object>} */
  const out = [];
  for (const line of lines) {
    try {
      out.push(JSON.parse(line));
    } catch {
      // skip bad line
    }
  }
  return out;
}

/**
 * Sum unitsSpent for a calendar month from ledger rows.
 * @param {Array<object>} rows
 * @param {string} month YYYY-MM
 */
export function monthSpentFromLedger(rows, month) {
  let sum = 0;
  for (const row of rows) {
    if (String(row.month || "") !== month) continue;
    const n = Number(row.unitsSpent) || 0;
    if (n > 0) sum += n;
  }
  return sum;
}

/**
 * @param {{
 *   apiKey: string,
 *   root: string,
 *   monthlyCap?: number,
 *   reserveFloor?: number,
 *   dryRun?: boolean,
 *   fetchBalance?: (key: string) => Promise<number>,
 * }} opts
 */
export function createBudgetGuard(opts) {
  const monthlyCap = opts.monthlyCap ?? DEFAULT_MONTHLY_CAP;
  const reserveFloor = opts.reserveFloor ?? DEFAULT_RESERVE_FLOOR;
  const dryRun = Boolean(opts.dryRun);
  const fetchBalance = opts.fetchBalance || fetchApiUnitsBalance;
  const ledgerFile = ledgerPath(opts.root);
  const month = monthKey();

  let balance = null;
  let monthSpent = monthSpentFromLedger(loadLedger(ledgerFile), month);
  let runSpent = 0;
  /** @type {string|null} */
  let stopReason = null;

  return {
    monthlyCap,
    reserveFloor,
    month,
    dryRun,

    getBalance() {
      return balance;
    },

    getMonthSpent() {
      return monthSpent;
    },

    getRunSpent() {
      return runSpent;
    },

    getStopReason() {
      return stopReason;
    },

    /**
     * Refresh live balance. Throws if API fails.
     */
    async refreshBalance() {
      if (dryRun) {
        balance = balance ?? monthlyCap + reserveFloor;
        return balance;
      }
      balance = await fetchBalance(opts.apiKey);
      return balance;
    },

    /**
     * Can we afford estimatedUnits for the next call?
     * @param {number} estimatedUnits
     * @returns {{ ok: boolean, reason?: string, balance: number|null, monthSpent: number }}
     */
    canAfford(estimatedUnits) {
      const est = Math.max(0, Math.ceil(Number(estimatedUnits) || 0));
      if (stopReason) {
        return { ok: false, reason: stopReason, balance, monthSpent };
      }
      if (monthSpent + est > monthlyCap) {
        return {
          ok: false,
          reason: `monthly_cap: ${monthSpent}+${est} > ${monthlyCap}`,
          balance,
          monthSpent,
        };
      }
      if (balance !== null && balance - est < reserveFloor) {
        return {
          ok: false,
          reason: `reserve_floor: balance ${balance}-${est} < ${reserveFloor}`,
          balance,
          monthSpent,
        };
      }
      return { ok: true, balance, monthSpent };
    },

    /**
     * Assert affordability or set stopReason and throw.
     * @param {number} estimatedUnits
     */
    assertAfford(estimatedUnits) {
      const check = this.canAfford(estimatedUnits);
      if (!check.ok) {
        stopReason = check.reason || "budget_exhausted";
        throw new Error(`Budget guard stop: ${stopReason}`);
      }
    },

    /**
     * Record actual spend after a successful API call.
     * @param {number} units
     */
    recordSpend(units) {
      const n = Math.max(0, Math.ceil(Number(units) || 0));
      if (n === 0) return;
      runSpent += n;
      monthSpent += n;
      if (balance !== null && !dryRun) {
        balance = Math.max(0, balance - n);
      }
    },

    /**
     * Force stop with a reason (API error, empty key, etc.).
     * @param {string} reason
     */
    stop(reason) {
      stopReason = reason;
    },

    /**
     * Append a ledger row to disk.
     * @param {{
     *   runId: string,
     *   balanceBefore: number|null,
     *   balanceAfter: number|null,
     *   unitsSpent: number,
     *   rowsAdded?: number,
     *   stopReason?: string|null,
     *   waves?: string[],
     * }} entry
     */
    appendLedger(entry) {
      fs.mkdirSync(path.dirname(ledgerFile), { recursive: true });
      const row = {
        runId: entry.runId,
        month,
        at: new Date().toISOString(),
        balanceBefore: entry.balanceBefore,
        balanceAfter: entry.balanceAfter,
        unitsSpent: entry.unitsSpent,
        monthlyCap,
        reserveFloor,
        rowsAdded: entry.rowsAdded ?? 0,
        stopReason: entry.stopReason ?? stopReason,
        waves: entry.waves || [],
        dryRun,
      };
      fs.appendFileSync(ledgerFile, `${JSON.stringify(row)}\n`, "utf8");
      return row;
    },
  };
}
