import { addDays, dateKey, keyToDate, type Currency } from '@/lib/format';
import { CATEGORIES, type CategoryId } from '@/store/expenses';
import type { Priority } from '@/store/tasks';

/**
 * What the phone's model is asked, and what is made of its answer. The model only copies out
 * what it sees or hears. Working out amounts and days is done here, where it can be tested,
 * and anything that makes no sense is left empty for the person to fill in.
 */

export type ReadExpense = { kind: 'expense'; amount: number | null; title: string; category: CategoryId | null; day: string | null };
export type ReadTask = { kind: 'task'; title: string; priority: Priority | null; day: string | null };

const CATEGORY_HELP = `food (restaurants, cafes, groceries), transport (taxi, fuel, tickets, parking), shopping (clothes, electronics, things for the home), bills (rent, electricity, phone, internet, medical), fun (films, games, trips), other`;

export const billPrompt = () => `This is a photo of a bill, receipt or payment screen. Copy from it, do not guess.
Reply with only this JSON:
{"total": "", "shop": "", "date": "", "category": ""}
total: the final amount paid, including tax, exactly as printed. Not the subtotal, not the cash given, not the change.
shop: the name of the shop or the person paid, at most 4 words.
date: the date of the bill exactly as printed.
category: one of ${CATEGORY_HELP}.
Leave a value empty if it cannot be read.`;

export const speechPrompt = (said: string) => `Someone said this to a notebook app: ${JSON.stringify(said)}
It is either an expense (money already spent) or a task (something still to do).
Reply with only this JSON:
{"kind": "", "amount": "", "title": "", "day": "", "category": "", "priority": ""}
kind: expense or task. A reminder to pay something is a task.
amount: for an expense, the money spent, in digits. Otherwise empty.
title: what it was or what to do, in a few of their own words, without the amount, the day or "remind me to".
day: the words they used for the day, such as "yesterday" or "next Friday". Empty if they named none.
category: for an expense, one of ${CATEGORY_HELP}.
priority: for a task, high only if they said it is urgent or important. Otherwise empty.
Example: "450 for lunch yesterday" gives {"kind": "expense", "amount": "450", "title": "Lunch", "day": "yesterday", "category": "food", "priority": ""}`;

// ---- The answer ----

/** The fields of the answer as text. The model may wrap it in a code block or in words, or break off early. */
export function fieldsOf(answer: string): Record<string, string> {
  const text = answer.replace(/[\u201c\u201d]/g, '"');
  const from = text.indexOf('{');
  const to = text.lastIndexOf('}');
  if (from >= 0 && to > from) {
    try {
      const found: unknown = JSON.parse(text.slice(from, to + 1));
      if (found && typeof found === 'object' && !Array.isArray(found)) {
        return Object.fromEntries(
          Object.entries(found).flatMap(([k, v]) => (typeof v === 'string' || typeof v === 'number' ? [[k, String(v).trim()]] : [])),
        );
      }
    } catch {
      // Picked apart below instead.
    }
  }
  const fields: Record<string, string> = {};
  for (const m of text.matchAll(/"(\w+)"\s*:\s*(?:"((?:[^"\\\n]|\\.)*)"|(-?[\d.,]*\d))/g)) fields[m[1]] = (m[2] ?? m[3]).replace(/\\(.)/g, '$1').trim();
  return fields;
}

const EMPTY = /^(n\/?a|none|null|unknown|empty|not (visible|found|readable|available|given)|-+)$/i;
const words = (s: string | undefined) => {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  return EMPTY.test(t) ? '' : t;
};

/** A title as someone would type it: "BIG BAZAAR" is "Big Bazaar", "lunch" is "Lunch". */
function titled(s: string | undefined) {
  let t = words(s).replace(/^["'\s]+|["'.,;:\s]+$/g, '');
  if (t.length > 4 && t === t.toUpperCase()) t = t.toLowerCase().replace(/(^|[\s\-&/(])(\p{L})/gu, (_, before, letter) => before + letter.toUpperCase());
  t = t.charAt(0).toUpperCase() + t.slice(1);
  return t.length > 60 ? `${t.slice(0, 59).trimEnd()}\u2026` : t;
}

/**
 * "₹1,240.00", "Rs. 450/-", "1.240,50 €" or "450 rupees" as a number. The last sign with one
 * or two digits after it is the decimal one; every other sign groups thousands.
 */
export function amountIn(text: string | undefined): number | null {
  const found = words(text).replace(/(\d)\s+(?=\d{3}(?!\d))/g, '$1').match(/-?\d[\d.,]*/g);
  // More than one number is not one amount.
  if (!found || found.length !== 1 || found[0].startsWith('-')) return null;
  const digits = found[0].replace(/[.,]+$/, '');
  const m = /^(.*\d)[.,](\d{1,2})$/.exec(digits);
  const value = parseFloat(`${(m ? m[1] : digits).replace(/[.,]/g, '')}.${m ? m[2] : '0'}`);
  return Number.isFinite(value) && value > 0 && value < 1e9 ? Math.round(value * 100) / 100 : null;
}

// ---- Days ----

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';

function keyOf(year: number, month: number, day: number): string | null {
  const y = year < 100 ? 2000 + year : year;
  const d = new Date(y, month - 1, day, 12);
  return d.getFullYear() === y && d.getMonth() === month - 1 && d.getDate() === day ? dateKey(d) : null;
}

/** A date as printed: "27/12/2026", "2026-12-27", "27 Dec 26", "Dec 27, 2026". Without a year, the nearest one on that side of today. */
function printedDay(t: string, today: string, side: 'past' | 'ahead', monthFirst: boolean): string | null {
  const near = (month: number, day: number) => {
    const year = Number(today.slice(0, 4));
    const now = keyOf(year, month, day);
    if (side === 'past') return now && now <= today ? now : keyOf(year - 1, month, day);
    return now && now >= today ? now : keyOf(year + 1, month, day);
  };
  let m = /\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(t);
  if (m) return keyOf(+m[1], +m[2], +m[3]);
  m = /\b(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{4}|\d{2})(?!\d)/.exec(t);
  if (m) {
    const usual = monthFirst ? keyOf(+m[3], +m[1], +m[2]) : keyOf(+m[3], +m[2], +m[1]);
    return usual ?? (monthFirst ? keyOf(+m[3], +m[2], +m[1]) : keyOf(+m[3], +m[1], +m[2]));
  }
  m = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-/.]*(?:of\\s+)?${MONTH}(?:[\\s\\-/.,']*(\\d{4}|\\d{2})(?![\\d:]))?`).exec(t);
  if (m) return m[3] ? keyOf(+m[3], MONTHS.indexOf(m[2]) + 1, +m[1]) : near(MONTHS.indexOf(m[2]) + 1, +m[1]);
  m = new RegExp(`\\b${MONTH}[\\s\\-/.]*(\\d{1,2})(?:st|nd|rd|th)?(?![\\d:])(?:[\\s,\\-/.']+(\\d{4}|\\d{2})(?![\\d:]))?`).exec(t);
  if (m) return m[3] ? keyOf(+m[3], MONTHS.indexOf(m[1]) + 1, +m[2]) : near(MONTHS.indexOf(m[1]) + 1, +m[2]);
  return null;
}

/** The day some words mean, looking back for money spent and ahead for things to do. Null if they name none. */
export function dayIn(text: string | undefined, today: string, side: 'past' | 'ahead', monthFirst = false): string | null {
  const t = words(text).toLowerCase();
  if (!t) return null;
  if (/\bday before yesterday\b/.test(t)) return addDays(today, -2);
  if (/\bday after tomorrow\b/.test(t)) return addDays(today, 2);
  if (/\b(yesterday|last night)\b/.test(t)) return addDays(today, -1);
  if (/\btomorrow\b/.test(t)) return addDays(today, 1);
  if (/\b(today|tonight|now|this (morning|afternoon|evening))\b/.test(t)) return today;

  const printed = printedDay(t, today, side, monthFirst);
  if (printed) return printed;

  const count = new RegExp(`\\b(\\d{1,3}|an?|${NUMBERS.join('|')})\\s+(day|week)s?\\b`).exec(t);
  if (count && /\b(ago|back|in|after|from now|later)\b/.test(t)) {
    const n = /^\d/.test(count[1]) ? Number(count[1]) : count[1].startsWith('a') ? 1 : NUMBERS.indexOf(count[1]);
    return addDays(today, n * (count[2] === 'week' ? 7 : 1) * (/\b(ago|back)\b/.test(t) ? -1 : 1));
  }
  const weekday = WEEKDAYS.findIndex((d) => new RegExp(`\\b${d}\\b`).test(t));
  if (weekday >= 0) {
    const now = keyToDate(today).getDay();
    // "Friday" on a Friday is the last one or the next one: today would have been called today.
    if (side === 'past') return addDays(today, -((now - weekday + 7) % 7 || 7));
    return addDays(today, (weekday - now + 7) % 7 || 7);
  }
  if (/\bnext week\b/.test(t)) return addDays(today, 7);
  if (/\blast week\b/.test(t)) return addDays(today, -7);
  return null;
}

/** Money is not spent on a day to come. */
const spentDay = (text: string | undefined, today: string, monthFirst: boolean) => {
  const day = dayIn(text, today, 'past', monthFirst);
  return day && day <= today ? day : null;
};

const categoryIn = (s: string | undefined): CategoryId | null => {
  const id = words(s).toLowerCase();
  return Object.hasOwn(CATEGORIES, id) ? (id as CategoryId) : null;
};

// ---- Both ways in ----

export function readBill(answer: string, today: string, currency: Currency): ReadExpense | null {
  const f = fieldsOf(answer);
  const amount = amountIn(f.total);
  const title = titled(f.shop);
  // Without either it was not a bill.
  if (amount === null && !title) return null;
  return { kind: 'expense', amount, title, category: categoryIn(f.category), day: spentDay(f.date, today, currency === 'USD') };
}

export function readSpeech(answer: string, said: string, today: string, currency: Currency): ReadExpense | ReadTask | null {
  const f = fieldsOf(answer);
  const amount = amountIn(f.amount);
  const title = titled(f.title);
  const reminder = /^\W*(please\s+)?(remind me|remember to|don'?t forget)\b/i.test(said);
  if (words(f.kind).toLowerCase() === 'expense' && !reminder && (amount !== null || title)) {
    return { kind: 'expense', amount, title, category: categoryIn(f.category), day: spentDay(f.day, today, currency === 'USD') };
  }
  if (!said.trim()) return null;
  const day = dayIn(f.day, today, 'ahead', currency === 'USD');
  return {
    kind: 'task',
    // What was said is a fine title when the model has none.
    title: title || titled(said),
    priority: words(f.priority).toLowerCase() === 'high' ? 'high' : null,
    day: day && day >= today ? day : null,
  };
}
