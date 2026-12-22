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

function totalsByDay() {
    const totals = {};
    for (const p of payments) {
        const current = totals[p.paid_on] || 0;
        totals[p.paid_on] = Math.round((current + p.amount) * 100) / 100;
    }
    return totals;
}

async function refresh() {
    const ok = await loadPayments();
    if (!ok) {
        entryMessage.textContent = 'Error loading payments. Please try again later.';
    }
    renderCalendar();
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

    const addBtn = entryForm.querySelector('button');
    addBtn.disabled = true;
    entryMessage.textContent = 'Saving...';

    try {
        await addPayment(dateStr, amount);
        entryAmount.value ='';
        const ok = await refresh();
        if (ok) entryMessage.textContent = `Added $${amount.toFixed(2)} for ${dateStr}.`;
    } catch (error) {
        console.error('Error adding payment:', error);
        entryMessage.textContent = `Could not save: ${error.message}`;
    } finally {
        addBtn.disabled = false;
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


