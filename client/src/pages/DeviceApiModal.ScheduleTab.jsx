/**
 * DeviceApiModal.ScheduleTab.jsx
 * ──────────────────────────────
 * Schedule tab panel extracted from DeviceApiModal.jsx.
 * Pure presentational; all state and handlers come from props.
 * Owns the schedule-specific display constants (labels, presets, format helpers).
 */
import React from 'react';
import { CalendarClock } from 'lucide-react';
import { DynamicDropdown } from '../components/DynamicData';
import { Section, Switch } from './DeviceApiModal.parts';

// ── Schedule display constants (only used here) ───────────────────────────────
const SCHEDULE_TYPES = [
  { value: 'interval', label: 'Every…' },
  { value: 'daily', label: 'Daily at' },
  { value: 'weekly', label: 'Weekly on' },
];
const WEEKDAYS = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 0, label: 'Sun' },
];
const DAY_NAMES = { 0: 'Sunday', 1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday' };
const PRESETS = [
  { minutes: 5, label: '5 min' },
  { minutes: 10, label: '10 min' },
  { minutes: 15, label: '15 min' },
  { minutes: 20, label: '20 min' },
  { minutes: 30, label: '30 min' },
  { minutes: 45, label: '45 min' },
  { minutes: 60, label: '1 hour' },
  { minutes: 360, label: '6 hours' },
  { minutes: 720, label: '12 hours' },
  { minutes: 1440, label: 'Daily' },
];
const UNITS = [
  { value: 1, label: 'minutes' },
  { value: 60, label: 'hours' },
  { value: 1440, label: 'days' },
];
const formatTime = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};
const splitInterval = (minutes) => {
  const unit = [...UNITS].reverse().find((u) => minutes % u.value === 0) || UNITS[0];
  return { amount: minutes / unit.value, unit: unit.value };
};
const describeInterval = (minutes) => {
  const { amount, unit } = splitInterval(minutes);
  const name = UNITS.find((u) => u.value === unit).label.replace(/s$/, '');
  return amount === 1 ? name : `${amount} ${name}s`;
};
const describeSchedule = (sc) => {
  if (sc.type === 'daily') return `Runs every day at ${formatTime(sc.time)} (${sc.timezone})`;
  if (sc.type === 'weekly') {
    const names = WEEKDAYS.filter((d) => sc.days.includes(d.value)).map((d) => DAY_NAMES[d.value]);
    return `Runs every ${names.join(', ') || '…'} at ${formatTime(sc.time)} (${sc.timezone})`;
  }
  return `Runs every ${describeInterval(sc.intervalMinutes)}`;
};
const formatWhen = (iso) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleString() : '';
};

export const DeviceApiScheduleTab = ({
  form,
  sched,
  toggleSchedule,
  changeSchedule,
  isDarkMode,
  custom,
  setCustom,
  unit,
  setUnit,
  intervalError,
  dirty,
  pickPreset,
  setAmount,
  toggleDay,
}) => {
  const minutes = sched.intervalMinutes;
  const amount = minutes / unit;

  return (
    <div role="tabpanel" id="dv-api-panel-schedule" aria-labelledby="dv-api-tab-schedule">
      <Section
        icon={CalendarClock}
        title="Automatic fetch"
        hint={sched.enabled ? 'The server fetches on its own, even with the page closed.' : 'Off: fetch manually only.'}
        tip={
          <>
            The server runs the fetch by itself, even when nobody has the page open. Pick a repeating interval, a time
            every day, or chosen days of the week at a set time (in the time zone of the browser that saved it). What
            each run does depends on &quot;When fetching&quot;. If the API fails or returns nothing usable, the existing rows
            are kept. The shortest interval is 5 minutes.
          </>
        }
        action={<Switch label="Automatic fetch" checked={sched.enabled} onChange={toggleSchedule} />}
      >
        {sched.enabled && (
          <>
            <div className="sv-api-chips" role="group" aria-label="Schedule type">
              {SCHEDULE_TYPES.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  className={`sv-api-chip sv-api-chip--type ${sched.type === t.value ? 'is-active' : ''}`}
                  aria-pressed={sched.type === t.value}
                  onClick={() => changeSchedule({ type: t.value })}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {sched.type === 'weekly' && (
              <div className="sv-api-chips" role="group" aria-label="Days of the week">
                {WEEKDAYS.map((d) => (
                  <button
                    key={d.value}
                    type="button"
                    className={`sv-api-chip ${sched.days.includes(d.value) ? 'is-active' : ''}`}
                    aria-pressed={sched.days.includes(d.value)}
                    onClick={() => toggleDay(d.value)}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            )}

            {sched.type !== 'interval' && (
              <label className="sv-api-row sv-api-interval">
                <span className="sv-api-muted">At</span>
                <input type="time" aria-label="Time of day" value={sched.time} onChange={(e) => changeSchedule({ time: e.target.value })} />
                <span className="sv-api-muted">{sched.timezone}</span>
              </label>
            )}

            {sched.type === 'interval' && (
              <div className="sv-api-chips" role="group" aria-label="Fetch interval">
                {PRESETS.map((pr) => (
                  <button
                    key={pr.minutes}
                    type="button"
                    className={`sv-api-chip ${!custom && minutes === pr.minutes ? 'is-active' : ''}`}
                    aria-pressed={!custom && minutes === pr.minutes}
                    onClick={() => pickPreset(pr.minutes)}
                  >
                    {pr.label}
                  </button>
                ))}
                <button type="button" className={`sv-api-chip ${custom ? 'is-active' : ''}`} aria-pressed={custom} onClick={() => setCustom(true)}>
                  Custom
                </button>
              </div>
            )}
            {sched.type === 'interval' && custom && (
              <div className="sv-api-row sv-api-interval">
                <span className="sv-api-muted">Every</span>
                <input
                  type="number"
                  min="1"
                  step="1"
                  aria-label="Interval"
                  aria-invalid={!!intervalError}
                  value={Number.isFinite(amount) && amount > 0 ? amount : ''}
                  onChange={(e) => setAmount(e.target.value)}
                />
                <DynamicDropdown
                  variant="form"
                  required
                  className="sv-api-unit-dd"
                  isDarkMode={isDarkMode}
                  options={UNITS.map((u) => u.label)}
                  value={UNITS.find((u) => u.value === unit)?.label || UNITS[0].label}
                  onChange={(label) => {
                    const next = UNITS.find((u) => u.label === label);
                    if (!next) return;
                    setUnit(next.value);
                    changeSchedule({ intervalMinutes: Math.round(amount * next.value) });
                  }}
                  minMenuWidth={120}
                />
              </div>
            )}
            {intervalError ? (
              <small className="sv-api-status-error" role="alert">
                {intervalError}
              </small>
            ) : (
              <small className="sv-api-muted">
                {describeSchedule(sched)}, and {form.mode === 'replace' ? 'replaces all Device Master rows with the API data.' : 'adds the rows that are not in Device Master yet.'}
              </small>
            )}
          </>
        )}
        {form.status?.last_run_at && (
          <small className={`sv-api-muted ${form.status.last_status === 'error' ? 'sv-api-status-error' : ''}`}>
            Last run {formatWhen(form.status.last_run_at)} ({form.status.last_trigger === 'schedule' ? 'automatic' : 'manual'}):{' '}
            {form.status.last_message}
          </small>
        )}
        {sched.enabled && !dirty && formatWhen(form.status?.next_run_at) && (
          <small className="sv-api-muted">Next run {formatWhen(form.status.next_run_at)}</small>
        )}
      </Section>
    </div>
  );
};
