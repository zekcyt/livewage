const wageBtn = document.getElementById('showWageBtn');
const calendarBtn = document.getElementById('showCalendarBtn');

const wageSection = document.getElementById('wageSection');
const calendarSection = document.getElementById('calendarSection');

function formatDate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function getLevel(amount, max) {
    if (!amount || max === 0) return 0;
    const ratio = amount / max;
    if (ratio < 0.25) return 1;
    if (ratio < 0.5) return 2;
    if (ratio < 0.75) return 3;
    return 4;
}

function renderCalendar() {
    const calendarGrid = document.getElementById('calendarGrid');
    if (!calendarGrid) return;
    calendarGrid.innerHTML = '';
    const calendarMonths = document.getElementById('calendarMonths');
    calendarMonths.innerHTML = '';

    const earningsData = totalsByDay();
    const maxAmount = Math.max(...Object.values(earningsData), 0);

    const today = new Date();
    const totalDays = 365;

    // Back up to a Monday so every column is a Mon-Sun week and the rows match the day labels
    const oldest = new Date(today);
    oldest.setDate(today.getDate() - (totalDays - 1));
    const daysShown = totalDays + (oldest.getDay() + 6) % 7;
    const monthStarts = [];

    for (let i = daysShown - 1; i >= 0; i--) {
        const d = new Date(today);
        d.setDate(today.getDate() - i);

        const dateStr = formatDate(d);
        const amount = earningsData[dateStr] || 0;
        const level = getLevel(amount, maxAmount); 
    
        const square = document.createElement('div');
        square.classList.add('square');
        square.dataset.level = level;
        square.title = `${dateStr}: $${amount.toFixed(2)}`;

        calendarGrid.appendChild(square);

        if (i === daysShown - 1 || d.getDate() === 1) {
            const week = Math.floor((daysShown - 1 - i) / 7);
            monthStarts.push({ week, name: d.toLocaleString('en-US', { month: 'short' }) });
        }
    }

    monthStarts.forEach(({ week, name }, index) => {
        // Skip a label that would run into the next one
        const next = monthStarts[index + 1];
        if (next && next.week - week < 3) return;

        const label = document.createElement('span');
        label.textContent = name;
        label.style.gridColumn = week + 1;
        calendarMonths.appendChild(label);
    });

    const calendarScroll = calendarGrid.parentElement;
    calendarScroll.scrollLeft = calendarScroll.scrollWidth;
}

const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let payments = [];

async function loadPayments() {
    const {data, error } = await db
    .from('payments')
    .select('id, paid_on, amount, created_at')
    .order('paid_on', { ascending: false })
    .order('created_at', { ascending: false });

    if (error) {
        console.error('Error loading payments:', error.message);
        return false;
    }

    payments = data.map(row => ({ ...row, amount: Number(row.amount) }));
    return true;
}

async function addPayment(dateStr, amount) {
    const { error } = await db
        .from('payments')
        .insert({ paid_on: dateStr, amount: amount });

    if (error) throw error;
}

async function updatePayment(id, changes) {
    const { data, error } = await db
        .from('payments')
        .update(changes)
        .eq('id', id)
        .select();

    if (error) throw error;
    if (data.length === 0) throw new Error('Nothing updated, payment not found');
}

async function deletePayment(id) {
    const { data, error } = await db
        .from('payments')
        .delete()
        .eq('id', id)
        .select();

    if (error) throw error;
    if (data.length === 0) throw new Error('Nothing deleted, payment not found');

}

const SHORT_LIST = 5;
let showAllEntries = false;
let editingId = null; // id of the row being edited, if any

const ICONS = {
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/></svg>',
    delete: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3"/></svg>',
};

// 'Dec 22', with the year added only for other years
function shortDate(dateStr) {
    const d = new Date(`${dateStr}T00:00`);
    const options = { month: 'short', day: 'numeric' };
    if (d.getFullYear() !== new Date().getFullYear()) options.year = 'numeric';
    return d.toLocaleDateString('en-US', options);
}

function makeElement(tag, props) {
    return Object.assign(document.createElement(tag), props);
}

function entryRow(p) {
    const item = document.createElement('li');
    item.append(
        makeElement('span', { className: 'entry-date', textContent: shortDate(p.paid_on) }),
        makeElement('span', { className: 'entry-value', textContent: `$${p.amount.toFixed(2)}` })
    );

    for (const [action, label] of [['edit', 'Edit'], ['delete', 'Delete']]) {
        const button = makeElement('button', { type: 'button', className: 'entry-icon', title: label });
        button.setAttribute('aria-label', `${label} ${shortDate(p.paid_on)}`);
        button.dataset.action = action;
        button.dataset.id = p.id;
        button.innerHTML = ICONS[action];
        item.appendChild(button);
    }
    return item;
}

function editRow(p) {
    const item = document.createElement('li');
    const form = makeElement('form', { className: 'entry-edit' });
    form.append(
        makeElement('input', { type: 'date', name: 'date', value: p.paid_on, max: formatDate(new Date()), required: true, ariaLabel: 'Date' }),
        makeElement('input', { type: 'number', name: 'amount', value: p.amount, min: '0.01', step: '0.01', required: true, ariaLabel: 'Amount' }),
        makeElement('button', { type: 'submit', className: 'entry-action', textContent: 'Save' })
    );
    const cancel = makeElement('button', { type: 'button', className: 'entry-action', textContent: 'Cancel' });
    cancel.dataset.action = 'cancel';
    form.appendChild(cancel);
    item.appendChild(form);
    return item;
}

function renderEntries() {
    const list = document.getElementById('entryList');
    list.innerHTML = '';

    const shown = showAllEntries ? payments : payments.slice(0, SHORT_LIST);
    for (const p of shown) {
        list.appendChild(p.id === editingId ? editRow(p) : entryRow(p));
    }

    const toggle = document.getElementById('toggleEntries');
    toggle.hidden = payments.length <= SHORT_LIST;
    toggle.textContent = showAllEntries ? 'Show less' : `Show all (${payments.length})`;
}

function renderAll() {
    renderGoal();
    renderChart();
    renderCalendar();
    renderTotals();
    renderEntries();
}

// Summaries: keyFn turns a 'YYYY-MM-DD' date into the group it belongs to.
// Any view (heatmap, totals, a future graph) can group the same payments its own way.
function totalsBy(keyFn) {
    const totals = {};
    for (const p of payments) {
        const key = keyFn(p.paid_on);
        const current = totals[key] || 0;
        totals[key] = Math.round((current + p.amount) * 100) / 100;
    }
    return totals;
}

const dayKey = dateStr => dateStr;
const monthKey = dateStr => dateStr.slice(0, 7);
const yearKey = dateStr => dateStr.slice(0, 4);

// Weeks run Monday to Sunday and are named after their Monday
function weekKey(dateStr) {
    const d = new Date(`${dateStr}T00:00`);
    d.setDate(d.getDate() - (d.getDay() + 6) % 7);
    return formatDate(d);
}

function totalsByDay() {
    return totalsBy(dayKey);
}

// View: totals for the current week, month and year
function renderTotals() {
    const today = formatDate(new Date());
    const periods = [['weekTotal', weekKey], ['monthTotal', monthKey], ['yearTotal', yearKey]];

    for (const [id, keyFn] of periods) {
        const amount = totalsBy(keyFn)[keyFn(today)] || 0;
        document.getElementById(id).textContent = `$${amount.toFixed(2)}`;
    }
}

// ---- Monthly goals (table: goals, one row per 'YYYY-MM') ----
let goals = {};
let goalsAvailable = true;
let editingGoal = false;

async function loadGoals() {
    const { data, error } = await db.from('goals').select('month, amount');

    goalsAvailable = !error;
    if (error) {
        console.error('Error loading goals:', error.message);
        return;
    }
    goals = Object.fromEntries(data.map(row => [row.month, Number(row.amount)]));
}

async function saveGoal(month, amount) {
    const { data, error } = await db.from('goals').upsert({ month, amount }).select();

    if (error) throw error;
    if (data.length === 0) throw new Error('Goal not saved. Check the goals policies.');
}

// A month without its own goal carries over the latest earlier one
function goalFor(month) {
    const latest = Object.keys(goals).filter(m => m <= month).sort().pop();
    return latest ? goals[latest] : 0;
}

const money = amount => `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function renderGoal() {
    const now = new Date();
    const month = monthKey(formatDate(now));
    const goal = goalFor(month);
    const earned = totalsBy(monthKey)[month] || 0;

    document.getElementById('goalTitle').textContent = `${now.toLocaleDateString('en-US', { month: 'long' })} goal`;

    const amountText = document.getElementById('goalAmount');
    const note = document.getElementById('goalNote');
    const editButton = document.getElementById('goalEdit');
    const form = document.getElementById('goalForm');
    const bar = document.getElementById('goalBar');

    editButton.hidden = !goalsAvailable || editingGoal;
    editButton.textContent = goal ? 'Change' : 'Set goal';
    form.hidden = !editingGoal;
    bar.style.width = goal ? `${Math.min(earned / goal, 1) * 100}%` : '0';
    amountText.textContent = goal ? `${money(earned)} of ${money(goal)}` : money(earned);

    if (!goalsAvailable) {
        note.textContent = 'Goals are off. Check the goals table in Supabase.';
    } else if (!goal) {
        note.textContent = 'Set a monthly goal to track your progress.';
    } else if (earned >= goal) {
        note.textContent = `Goal reached, ${money(earned - goal)} over.`;
    } else {
        // days left in the month, counting today
        const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1;
        note.textContent = `${money((goal - earned) / daysLeft)} a day to reach it, ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left.`;
    }
}

// ---- Graph: earnings by week, month or year ----
let chartPeriod = 'week';

function chartBuckets(period) {
    const now = new Date();
    const buckets = [];

    if (period === 'week') {
        const monday = new Date(`${weekKey(formatDate(now))}T00:00`);
        for (let i = 7; i >= 0; i--) {
            const d = new Date(monday);
            d.setDate(monday.getDate() - i * 7);
            buckets.push({ key: formatDate(d), label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) });
        }
    } else if (period === 'month') {
        for (let i = 5; i >= 0; i--) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            buckets.push({ key: monthKey(formatDate(d)), label: d.toLocaleDateString('en-US', { month: 'short' }) });
        }
    } else {
        for (let i = 4; i >= 0; i--) {
            const year = String(now.getFullYear() - i);
            buckets.push({ key: year, label: year });
        }
    }
    return buckets;
}

function renderChart() {
    const BAR_AREA = 100; // px
    const keyFns = { week: weekKey, month: monthKey, year: yearKey };
    const totals = totalsBy(keyFns[chartPeriod]);
    const buckets = chartBuckets(chartPeriod);
    const goal = chartPeriod === 'month' ? goalFor(monthKey(formatDate(new Date()))) : 0;
    const max = Math.max(goal, ...buckets.map(b => totals[b.key] || 0), 1);

    const chart = document.getElementById('chart');
    chart.innerHTML = '';

    buckets.forEach((bucket, index) => {
        const value = totals[bucket.key] || 0;
        const column = makeElement('div', { className: 'chart-column', title: `${bucket.label}: ${money(value)}` });
        if (index === buckets.length - 1) column.classList.add('current');

        const bar = makeElement('div', { className: 'chart-bar' });
        bar.style.height = `${Math.round(value / max * BAR_AREA)}px`;

        column.append(
            makeElement('span', { className: 'chart-value', textContent: value ? `$${Math.round(value).toLocaleString('en-US')}` : '' }),
            bar,
            makeElement('span', { className: 'chart-label', textContent: bucket.label })
        );
        chart.appendChild(column);
    });

    if (goal) {
        const line = makeElement('div', { className: 'chart-goal', title: `Goal: ${money(goal)}` });
        line.style.bottom = `${Math.round(goal / max * BAR_AREA) + 18}px`; // 18px label row
        chart.appendChild(line);
    }

    for (const button of document.querySelectorAll('#chartSwitch button')) {
        button.classList.toggle('active', button.dataset.period === chartPeriod);
        button.setAttribute('aria-pressed', button.dataset.period === chartPeriod);
    }
}

async function refresh() {
    const [ok] = await Promise.all([loadPayments(), loadGoals()]);
    if (!ok) {
        entryMessage.textContent = 'Error loading payments. Please try again later.';
    }
    renderAll();
    return ok;
}

async function migrateLocalStorage() {
    let saved;
    try {
        saved = JSON.parse(localStorage.getItem('earnings'));
    } catch {
        return;
    }
    if (!saved || Object.keys(saved).length === 0) return;

    const rows = Object.entries(saved).map(([paid_on, amount]) => ({ paid_on, amount }));
    const { error } = await db.from('payments').insert(rows);

    if (error) {
        console.error('Migration failed, keeping local data:', error.message);
        return;
    }

    localStorage.setItem('earnings_backup', JSON.stringify(saved));
    localStorage.removeItem('earnings');
    console.log(`Moved ${rows.length} days from localStorage to Supabase.`);
}

document.addEventListener('DOMContentLoaded', async () => {
    await migrateLocalStorage();
    await refresh();
});

wageBtn.addEventListener('click', () => {
    wageSection.style.display = 'block';
    calendarSection.style.display = 'none';

    wageBtn.classList.add('active');
    calendarBtn.classList.remove('active');
});

calendarBtn.addEventListener('click', () => {
    wageSection.style.display = 'none';
    calendarSection.style.display = 'block';
    renderCalendar();
    
    calendarBtn.classList.add('active');
    wageBtn.classList.remove('active');
});

const entryForm = document.getElementById('entryForm');
const entryDate = document.getElementById('entryDate');
const entryAmount = document.getElementById('entryAmount');
const entryMessage = document.getElementById('entryMessage');

entryDate.value = formatDate(new Date());
entryDate.max = formatDate(new Date());

entryForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    const dateStr = entryDate.value;
    const amount = parseFloat(entryAmount.value);

    if (!dateStr || !(amount > 0)) {
        entryMessage.textContent = 'Please enter a valid date and amount.';
        return;
    }

    const addBtn = entryForm.querySelector('button[type="submit"]');
    addBtn.disabled = true;
    entryMessage.textContent = 'Saving...';

    try {
        await addPayment(dateStr, amount);
        entryAmount.value = '';
        const ok = await refresh();
        if (ok) entryMessage.textContent = `Added $${amount.toFixed(2)} for ${shortDate(dateStr)}.`;
    } catch (error) {
        console.error('Error adding payment:', error);
        entryMessage.textContent = `Could not save: ${error.message}`;
    } finally {
        addBtn.disabled = false;
    }
});

const entryList = document.getElementById('entryList');

document.getElementById('toggleEntries').addEventListener('click', () => {
    showAllEntries = !showAllEntries;
    renderEntries();
});

function stopEdit() {
    editingId = null;
    renderEntries();
}

entryList.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && editingId !== null) stopEdit();
});

// Saving an edited row
entryList.addEventListener('submit', async (event) => {
    event.preventDefault();

    const form = event.target;
    const dateStr = form.elements.date.value;
    const amount = parseFloat(form.elements.amount.value);
    if (!dateStr || !(amount > 0)) return;

    const saveBtn = form.querySelector('button[type="submit"]');
    saveBtn.disabled = true;

    try {
        await updatePayment(editingId, { paid_on: dateStr, amount });
        editingId = null;
        const ok = await refresh();
        if (ok) entryMessage.textContent = `Saved $${amount.toFixed(2)} for ${shortDate(dateStr)}.`;
    } catch (error) {
        console.error('Error saving payment:', error);
        entryMessage.textContent = `Could not save: ${error.message}`;
        saveBtn.disabled = false;
    }
});

entryList.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;

    if (button.dataset.action === 'cancel') {
        stopEdit();
        return;
    }

    const payment = payments.find(p => String(p.id) === button.dataset.id);
    if (!payment) return;

    if (button.dataset.action === 'edit') {
        editingId = payment.id;
        entryMessage.textContent = '';
        renderEntries();
        entryList.querySelector('input[name="amount"]').focus();
        return;
    }

    if (!confirm(`Delete $${payment.amount.toFixed(2)} for ${shortDate(payment.paid_on)}?`)) return;

    button.disabled = true;
    try {
        await deletePayment(payment.id);
        const ok = await refresh();
        if (ok) entryMessage.textContent = 'Entry deleted.';
    } catch (error) {
        console.error('Error deleting payment:', error);
        entryMessage.textContent = `Could not delete: ${error.message}`;
        button.disabled = false;
    }
});

document.getElementById('chartSwitch').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-period]');
    if (!button) return;
    chartPeriod = button.dataset.period;
    renderChart();
});

const goalForm = document.getElementById('goalForm');
const goalInput = document.getElementById('goalInput');
const goalError = document.getElementById('goalError');

function closeGoalForm() {
    editingGoal = false;
    goalError.textContent = '';
    renderGoal();
}

document.getElementById('goalEdit').addEventListener('click', () => {
    editingGoal = true;
    goalInput.value = goalFor(monthKey(formatDate(new Date()))) || '';
    renderGoal();
    goalInput.focus();
});

document.getElementById('goalCancel').addEventListener('click', closeGoalForm);

goalForm.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeGoalForm();
});

goalForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    const amount = parseFloat(goalInput.value);
    if (!(amount > 0)) return;

    const saveBtn = goalForm.querySelector('button[type="submit"]');
    saveBtn.disabled = true;

    try {
        await saveGoal(monthKey(formatDate(new Date())), amount);
        await loadGoals();
        closeGoalForm();
        renderChart();
    } catch (error) {
        console.error('Error saving goal:', error);
        goalError.textContent = `Could not save: ${error.message}`;
    } finally {
        saveBtn.disabled = false;
    }
});

class Stopwatch {
    constructor() {
        this.startTime = 0;
        this.endTime = 0;
        this.running = false;
        this.interval = null;
        this.elapsedTime = 0;
        this.wage = 0;
        this.earned = 0; // earnings from earlier runs, at the rate used then
    }

    start() {
        if (this.running) {
            console.warn ("stopwatch is already running" );
            return;
        }

        this.hourlyRate();

        this.running = true;
        this.startTime = Date.now();
        this.interval = setInterval(() => {
            this.updateDisplay();
        }, 10);
        console.log("stopwatch started");
    }

    stop() {
        if (!this.running) {
            console.warn("stopwatch is not running");
            return;
        }
        this.endTime = Date.now();
        this.updateDisplay();
        this.elapsedTime += this.endTime - this.startTime;
        this.earned += (this.endTime - this.startTime) / (1000 * 60 * 60) * this.wage;
        this.running = false;
        clearInterval(this.interval);
        const duration = (this.endTime - this.startTime) / 1000; 
        console.log(`stopwatch stopped. duration: ${duration.toFixed(2)} seconds`);
        return duration;
    }

    reset() {
        clearInterval(this.interval);

        this.running = false;
        this.startTime = 0;
        this.endTime = 0;
        this.elapsedTime = 0;
        this.earned = 0;

        document.getElementById('hr').textContent = "00";
        document.getElementById('min').textContent = "00";
        document.getElementById('sec').textContent = "00";
        document.getElementById('count').textContent = "00";
        document.getElementById('earnings').textContent = "0.00";
    }

    hourlyRate() {
    const input = document.getElementById('rate');

    console.log("INPUT ELEMENT:", input);
    console.log("RAW VALUE:", input.value);

    this.wage = parseFloat(input.value) || 0;

    console.log("WAGE:", this.wage);
    }

    updateDisplay() {
        const currentRun = Date.now() - this.startTime;
        const elapsed = this.elapsedTime + currentRun;
        const earnings = this.earned + currentRun / (1000 * 60 * 60) * this.wage;

        document.getElementById('earnings').textContent =
            earnings.toFixed(2);

        let hours = Math.floor(elapsed / (1000 * 60 * 60));
        let minutes = Math.floor((elapsed / (1000 * 60)) % 60);
        let seconds = Math.floor((elapsed / 1000) % 60)
        let milliseconds = Math.floor((elapsed % 1000) / 10);

        hours = String(hours).padStart(2, '0');
        minutes = String(minutes).padStart(2, '0');
        seconds = String(seconds).padStart(2, '0');
        milliseconds = String(milliseconds).padStart(2, '0');

        document.getElementById('hr').textContent = hours;
        document.getElementById('min').textContent = minutes;
        document.getElementById('sec').textContent = seconds;
        document.getElementById('count').textContent = milliseconds;
    }
}

class currencyMenu {
  dropdown() {
    document.getElementById("rateDropdown").classList.toggle("show");
  }
}

const menu = new currencyMenu();
function setCurrency() {
  menu.dropdown();
}

window.onclick = function (event) {
  if (!event.target.matches('.dropbtn')) {
    const dropdowns = document.getElementsByClassName("dropdown-content");
    for (let i = 0; i < dropdowns.length; i++) {
      const openDropdown = dropdowns[i];
      if (openDropdown.classList.contains('show')) {
        openDropdown.classList.remove('show');
      }
    }
  }
};

window.addEventListener('DOMContentLoaded', () => {

        const stopwatch = new Stopwatch();
        const startBtn = document.getElementById('start');
        const stopBtn = document.getElementById('stop');
        const resetBtn = document.getElementById('reset');

        startBtn.addEventListener('click', () => {
            stopwatch.start();
        });

        stopBtn.addEventListener('click', () => {
            stopwatch.stop();
        });

        resetBtn.addEventListener('click', () => {
            stopwatch.reset();
        });

});


