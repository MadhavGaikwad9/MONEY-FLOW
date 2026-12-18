const DAY_MS = 86400000;

const sum = (transactions) =>
  transactions.reduce((total, transaction) => {
    const amount = Number(transaction.amount);
    return Number.isFinite(amount) ? total + amount : total;
  }, 0);

const isValidDate = (date) => date instanceof Date && !Number.isNaN(date.getTime());

const dateKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export function calculatePercentChange(current, previous) {
  return previous > 0
    ? ((current - previous) / previous) * 100
    : current > 0 ? 100 : 0;
}

export function calculateFinanceAnalytics(transactions, options = {}) {
  const now = options.now || new Date();
  const rangeDays = options.rangeDays === undefined ? 30 : options.rangeDays;
  const customStart = isValidDate(options.startDate) ? options.startDate : null;
  const customEnd = isValidDate(options.endDate) ? options.endDate : null;
  const lowerBound = customStart || (rangeDays ? new Date(now.getTime() - rangeDays * DAY_MS) : null);
  const upperBound = customEnd || (options.endAtNow ? now : null);

  const inRange = transactions.filter((transaction) => {
    const date = new Date(transaction.date);
    if (Number.isNaN(date.getTime())) return false;
    return (!lowerBound || date >= lowerBound) && (!upperBound || date <= upperBound);
  });

  let previousStart = null;
  let previousEnd = null;
  if (customStart || customEnd) {
    const duration = customStart && customEnd
      ? customEnd.getTime() - customStart.getTime() + 1
      : rangeDays * DAY_MS || 30 * DAY_MS;
    if (lowerBound) {
      previousEnd = lowerBound;
      previousStart = new Date(lowerBound.getTime() - duration);
    } else if (upperBound) {
      previousEnd = upperBound;
      previousStart = new Date(upperBound.getTime() - duration);
    }
  } else if (rangeDays) {
    previousEnd = lowerBound;
    previousStart = new Date(now.getTime() - rangeDays * 2 * DAY_MS);
  }

  const inPreviousRange = previousStart && previousEnd
    ? transactions.filter((transaction) => {
      const date = new Date(transaction.date);
      return !Number.isNaN(date.getTime()) && date >= previousStart && date < previousEnd;
    })
    : [];

  const totalForType = (list, type) => sum(list.filter((transaction) => transaction.type === type));
  const income = totalForType(inRange, "income");
  const expense = totalForType(inRange, "expense");
  const previousIncome = totalForType(inPreviousRange, "income");
  const previousExpense = totalForType(inPreviousRange, "expense");
  const net = income - expense;
  const previousNet = previousIncome - previousExpense;
  const savingsRate = income > 0 ? (net / income) * 100 : 0;
  const previousSavingsRate = previousIncome > 0
    ? ((previousIncome - previousExpense) / previousIncome) * 100
    : 0;

  const monthWindow = options.monthWindow || 6;
  const monthEnd = upperBound || now;
  const latestMonth = new Date(monthEnd.getFullYear(), monthEnd.getMonth(), 1);
  const latestWindowStart = new Date(
    latestMonth.getFullYear(),
    latestMonth.getMonth() - monthWindow + 1,
    1
  );
  const requestedMonthStart = lowerBound && !options.monthlyFullWindow
    ? new Date(lowerBound.getFullYear(), lowerBound.getMonth(), 1)
    : latestWindowStart;
  const firstMonth = requestedMonthStart > latestWindowStart
    ? requestedMonthStart
    : latestWindowStart;
  const monthSource = options.monthlyWithinRange ? inRange : transactions;
  const months = [];

  for (
    let month = new Date(firstMonth);
    month <= latestMonth && months.length < monthWindow;
    month.setMonth(month.getMonth() + 1)
  ) {
    const monthTransactions = monthSource.filter((transaction) => {
      const date = new Date(transaction.date);
      return date.getFullYear() === month.getFullYear() &&
        date.getMonth() === month.getMonth();
    });
    const monthIncome = totalForType(monthTransactions, "income");
    const monthExpense = totalForType(monthTransactions, "expense");
    months.push({
      label: month.toLocaleString("en", { month: "short", year: "2-digit" }),
      income: monthIncome,
      expense: monthExpense,
      net: monthIncome - monthExpense,
      rate: monthIncome > 0 ? ((monthIncome - monthExpense) / monthIncome) * 100 : 0,
    });
  }

  const categoryTotals = new Map();
  const weekday = [0, 0, 0, 0, 0, 0, 0];
  const dailyTotals = new Map();
  const today = now.getDate();

  inRange.forEach((transaction) => {
    if (transaction.type !== "expense") return;
    const date = new Date(transaction.date);
    categoryTotals.set(
      transaction.category || "Uncategorized",
      (categoryTotals.get(transaction.category) || 0) + Number(transaction.amount || 0)
    );
    weekday[(date.getDay() + 6) % 7] += Number(transaction.amount || 0);
    const key = dateKey(date);
    dailyTotals.set(key, (dailyTotals.get(key) || 0) + Number(transaction.amount || 0));
  });

  const categories = [...categoryTotals]
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);
  const dailyExpenses = [...dailyTotals]
    .sort(([first], [second]) => first.localeCompare(second))
    .map(([date, total]) => ({ date, total }));

  const startTimestamp = lowerBound?.getTime();
  const endTimestamp = upperBound?.getTime();
  const periodDays = startTimestamp !== undefined && endTimestamp !== undefined
    ? Math.max(1, Math.ceil((endTimestamp - startTimestamp + 1) / DAY_MS))
    : rangeDays || Math.max(
      1,
      Math.ceil((now.getTime() - Math.min(
        ...transactions.map((transaction) => new Date(transaction.date).getTime()).filter(Number.isFinite),
        now.getTime()
      )) / DAY_MS)
    );

  const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const currentMonthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const monthSpent = totalForType(
    transactions.filter((transaction) => {
      const date = new Date(transaction.date);
      return date >= currentMonthStart &&
        date < currentMonthEnd &&
        date.getDate() <= today;
    }),
    "expense"
  );
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();

  return {
    income,
    expense,
    net,
    savingsRate,
    previousIncome,
    previousExpense,
    previousNet,
    previousSavingsRate,
    months,
    categories,
    weekday,
    dailyExpenses,
    topExpenses: inRange
      .filter((transaction) => transaction.type === "expense")
      .sort((first, second) => Number(second.amount) - Number(first.amount))
      .slice(0, 5),
    monthSpent,
    daysInMonth,
    today,
    projected: today > 0 ? (monthSpent / today) * daysInMonth : 0,
    avgDaily: expense / periodDays,
    periodDays,
    count: inRange.length,
  };
}
