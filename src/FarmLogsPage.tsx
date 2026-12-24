import { useMemo, useState, type FormEvent } from 'react';
import { Activity, AlertTriangle, CalendarDays, ChevronRight, ClipboardCheck, Egg, Plus, UserRound, X } from 'lucide-react';
import type { Batch, LabourLog, MortalityLog } from './data';
import { remainingBirds } from './farmLogic';
import { shortDate, todayISO } from './data';

type LabourDraft = Omit<LabourLog, 'id' | 'createdBy'>;
type MortalityDraft = Omit<MortalityLog, 'id' | 'createdBy'>;
type LogTab = 'Labour' | 'Mortality';

interface Props {
  batches: Batch[];
  labour: LabourLog[];
  mortality: MortalityLog[];
  onAddLabour: (entry: LabourDraft) => Promise<void>;
  onAddMortality: (entry: MortalityDraft) => Promise<void>;
  readOnly?: boolean;
}

const sortedNewest = <T extends { date: string }>(rows: T[]) => [...rows].sort((a, b) => b.date.localeCompare(a.date));

export default function FarmLogsPage({ batches, labour, mortality, onAddLabour, onAddMortality, readOnly = false }: Props) {
  const [tab, setTab] = useState<LogTab>('Labour');
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const activeBatches = useMemo(() => batches.filter((batch) => batch.status === 'Active'), [batches]);
  const totalHours = labour.reduce((sum, row) => sum + (Number(row.hours) || 0), 0);
  const totalLosses = mortality.reduce((sum, row) => sum + (Number(row.quantity) || 0), 0);
  const birdsPlaced = batches.reduce((sum, batch) => sum + (Number(batch.totalChicks) || 0), 0);
  const lossRate = birdsPlaced ? (totalLosses / birdsPlaced) * 100 : 0;
  const currentRemaining = (batchId: string) => {
    const batch = activeBatches.find((item) => item.id === batchId);
    return batch ? remainingBirds(batch) : 0;
  };
  const initialBatchId = (kind: LogTab) => kind === 'Mortality' ? activeBatches[0]?.id ?? '' : batches[0]?.id ?? '';

  const openForm = (kind: LogTab) => {
    setTab(kind);
    setShowForm(true);
    setMessage('');
  };

  const submitLabour = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const entry: LabourDraft = {
      date: String(values.get('date') || ''),
      workerName: String(values.get('workerName') || '').trim(),
      task: String(values.get('task') || '').trim(),
      hours: Number(values.get('hours')),
      batchId: String(values.get('batchId') || ''),
      note: String(values.get('note') || '').trim(),
    };
    if (!entry.workerName || !entry.task || !entry.date || !Number.isFinite(entry.hours) || entry.hours <= 0) {
      setMessage('Enter a worker or crew, task, date, and hours greater than zero.');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      await onAddLabour(entry);
      setShowForm(false);
      setMessage('Labour entry saved.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save the labour entry. Check your connection and Firebase rules.');
    } finally {
      setSaving(false);
    }
  };

  const submitMortality = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const batchId = String(values.get('batchId') || '');
    const quantity = Number(values.get('quantity'));
    const entry: MortalityDraft = {
      date: String(values.get('date') || ''),
      batchId,
      quantity,
      cause: String(values.get('cause') || 'Under investigation'),
      note: String(values.get('note') || '').trim(),
    };
    const available = currentRemaining(batchId);
    if (!entry.date || !batchId || !Number.isInteger(quantity) || quantity <= 0 || quantity > available) {
      setMessage(`Choose an active batch and enter a whole-number loss from 1 to ${available.toLocaleString()} birds.`);
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      await onAddMortality(entry);
      setShowForm(false);
      setMessage('Mortality entry saved. Remaining bird count updated.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save mortality. Check your connection and Firebase rules.');
    } finally {
      setSaving(false);
    }
  };

  const sortedLabour = sortedNewest(labour);
  const sortedMortality = sortedNewest(mortality);
  const batchName = (id: string) => batches.find((batch) => batch.id === id)?.batchName || '—';

  return <>
    <div className="page-heading">
      <div><span className="eyebrow"><span className="heading-dot" />FLOCK RECORDS</span><h1>Farm logs</h1><p>Record daily labour and keep a clear, up-to-date count of flock losses.</p></div>
      {!readOnly && <div className="heading-action"><button className="btn btn-primary" onClick={() => openForm(tab)}><Plus size={17} />{tab === 'Labour' ? 'Add labour entry' : 'Record mortality'}</button></div>}
    </div>

    <div className="farm-log-summary">
      <div><span className="farm-log-summary-icon labour-summary-icon"><UserRound size={18} /></span><div><small>Labour entries</small><strong>{labour.length}</strong><em>{totalHours.toLocaleString(undefined, { maximumFractionDigits: 1 })} hours recorded</em></div></div>
      <div><span className="farm-log-summary-icon mortality-summary-icon"><Activity size={18} /></span><div><small>Bird losses recorded</small><strong>{totalLosses.toLocaleString()}</strong><em>{lossRate.toFixed(1)}% of total birds placed</em></div></div>
      <div><span className="farm-log-summary-icon flock-summary-icon"><Egg size={18} /></span><div><small>Birds remaining</small><strong>{activeBatches.reduce((sum, batch) => sum + remainingBirds(batch), 0).toLocaleString()}</strong><em>across active batches</em></div></div>
    </div>

    <section className="panel farm-logs-panel">
      <div className="farm-logs-toolbar">
        <div className="period-tabs" role="tablist" aria-label="Farm log type">
          {(['Labour', 'Mortality'] as LogTab[]).map((item) => <button key={item} role="tab" aria-selected={tab === item} className={tab === item ? 'selected' : ''} onClick={() => { setTab(item); setShowForm(false); setMessage(''); }}>{item}</button>)}
        </div>
        <span className="farm-log-record-count">{tab === 'Labour' ? labour.length : mortality.length} records</span>
      </div>

      {!readOnly && showForm && tab === 'Labour' && <form className="farm-log-form" onSubmit={submitLabour}>
        <div className="farm-log-form-heading"><div><span className="eyebrow">WORK RECORD</span><h3>New labour entry</h3></div><button type="button" className="icon-btn" aria-label="Close form" onClick={() => setShowForm(false)}><X size={17} /></button></div>
        <div className="form-grid">
          <label>Worker or crew<input name="workerName" required maxLength={100} placeholder="e.g. Morning team" /></label>
          <label>Work completed<input name="task" required maxLength={120} placeholder="e.g. Cleaned poultry house" /></label>
          <label>Hours<input name="hours" type="number" min="0.25" step="0.25" required placeholder="e.g. 4" /></label>
          <label>Date<input name="date" type="date" defaultValue={todayISO()} required /></label>
          <label className="span-two">Batch <span className="optional-label">Optional</span><select name="batchId" defaultValue={initialBatchId('Labour')}><option value="">Farm-wide / no batch</option>{batches.map((batch) => <option key={batch.id} value={batch.id}>{batch.batchName} · {batch.type}</option>)}</select></label>
          <label className="span-two">Notes <span className="optional-label">Optional</span><textarea name="note" rows={2} maxLength={500} placeholder="Details about the shift or work" /></label>
        </div>
        <div className="farm-log-help"><ClipboardCheck size={15} /> To record labour pay, use Expenses and choose the Labour category. This log tracks work and hours.</div>
        <div className="farm-log-form-actions"><button type="button" className="btn btn-quiet" onClick={() => setShowForm(false)}>Cancel</button><button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save labour entry'}<ChevronRight size={16} /></button></div>
      </form>}

      {!readOnly && showForm && tab === 'Mortality' && <form className="farm-log-form" onSubmit={submitMortality}>
        <div className="farm-log-form-heading"><div><span className="eyebrow">FLOCK HEALTH</span><h3>Record chicken mortality</h3></div><button type="button" className="icon-btn" aria-label="Close form" onClick={() => setShowForm(false)}><X size={17} /></button></div>
        <div className="form-grid">
          <label className="span-two">Active batch<select name="batchId" defaultValue={initialBatchId('Mortality')} required disabled={!activeBatches.length}><option value="">{activeBatches.length ? 'Choose a batch' : 'Create an active batch first'}</option>{activeBatches.map((batch) => <option key={batch.id} value={batch.id}>{batch.batchName} · {remainingBirds(batch).toLocaleString()} birds remaining</option>)}</select></label>
          <label>Birds lost<input name="quantity" type="number" min="1" step="1" required disabled={!activeBatches.length} placeholder="Whole number" /></label>
          <label>Date<input name="date" type="date" defaultValue={todayISO()} required /></label>
          <label className="span-two">Cause<select name="cause"><option>Under investigation</option><option>Disease</option><option>Heat stress</option><option>Injury</option><option>Predator</option><option>Other</option></select></label>
          <label className="span-two">Notes <span className="optional-label">Optional</span><textarea name="note" rows={2} maxLength={500} placeholder="Symptoms, observations, or follow-up" /></label>
        </div>
        <div className="farm-log-help mortality-help"><AlertTriangle size={15} /> Saving a loss updates the batch’s remaining bird count. You cannot record more losses than birds remaining.</div>
        {!activeBatches.length && <p className="farm-log-error" role="status">There are no active batches. Create or reopen a batch before recording mortality.</p>}
        <div className="farm-log-form-actions"><button type="button" className="btn btn-quiet" onClick={() => setShowForm(false)}>Cancel</button><button type="submit" className="btn btn-primary" disabled={saving || !activeBatches.length}>{saving ? 'Saving…' : 'Save mortality record'}<ChevronRight size={16} /></button></div>
      </form>}

      {message && <div className={message.startsWith('Could not') || message.includes('enter a ') || message.includes('Choose an active') ? 'farm-log-error' : 'farm-log-success'} role="status">{message}</div>}

      {tab === 'Labour' ? <div className="table-scroll farm-log-table-wrap"><table className="data-table"><thead><tr><th>Date</th><th>Worker / crew</th><th>Work completed</th><th>Hours</th><th>Batch</th><th>Notes</th></tr></thead><tbody>
        {sortedLabour.length ? sortedLabour.map((row) => <tr key={row.id}><td className="muted-cell">{shortDate(row.date)}</td><td><strong>{row.workerName}</strong></td><td>{row.task}</td><td>{Number(row.hours).toLocaleString(undefined, { maximumFractionDigits: 2 })}</td><td><span className="batch-tag">{batchName(row.batchId)}</span></td><td className="muted-cell">{row.note || '—'}</td></tr>) : <tr><td colSpan={6}><div className="table-empty"><UserRound size={20} /><span>No labour entries yet. Add the first work record above.</span></div></td></tr>}
      </tbody></table></div> : <div className="table-scroll farm-log-table-wrap"><table className="data-table"><thead><tr><th>Date</th><th>Batch</th><th>Birds lost</th><th>Cause</th><th>Notes</th></tr></thead><tbody>
        {sortedMortality.length ? sortedMortality.map((row) => <tr key={row.id}><td className="muted-cell">{shortDate(row.date)}</td><td><span className="batch-tag">{batchName(row.batchId)}</span></td><td><strong className="mortality-number">{Number(row.quantity).toLocaleString()}</strong></td><td>{row.cause}</td><td className="muted-cell">{row.note || '—'}</td></tr>) : <tr><td colSpan={5}><div className="table-empty"><Activity size={20} /><span>No mortality records yet.</span></div></td></tr>}
      </tbody></table></div>}
      <div className="farm-log-footer"><CalendarDays size={14} /> Records are saved to the farm’s Firebase database and visible to authorized Admins and approved Workers.</div>
    </section>
  </>;
}
