import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const moneyDate = value => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(value));
const timeLabel = value => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(value));
const fullDate = value => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(value));
const uuid = () => crypto.randomUUID();

async function api(path, options = {}) {
  const response = await fetch(`/api${path}`, { headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }, ...options });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(body.error?.message || 'Something went wrong. Please try again.'), { code: body.error?.code, status: response.status, body });
  return body;
}

function Header() {
  return <header className="topbar"><a className="brand" href="/" aria-label="Goodwell Repair home"><span className="brand-mark">g.</span><span>goodwell<span className="brand-light"> repair</span></span></a><div className="top-note"><span className="live-dot"/> Local repair, made simpler</div><a className="help-link" href="mailto:hello@goodwell.example">Need help? <span>Contact us ↗</span></a></header>;
}
function Stepper({ active }) {
  return <div className="stepper" aria-label={`Step ${active} of 3`}><div className="step-track"><span style={{ width: `${(active-1)*50}%` }}/></div>{['Service','Time','Your details'].map((x,i)=><div className={`step ${active===i+1?'current':active>i+1?'done':''}`} key={x}><span className="step-num">{active>i+1?'✓':`0${i+1}`}</span>{x}</div>)}</div>;
}
function ServiceCard({ service, selected, onClick }) {
  const isPhone = service.id === 'phone';
  return <button type="button" className={`service-card ${selected?'selected':''}`} onClick={onClick} aria-pressed={selected}>
    <div className="service-top"><span className="service-icon">{isPhone?'▯':'▱'}</span><span className="select-indicator">{selected?'✓':''}</span></div>
    <div className="service-name">{service.name}</div><p className="service-desc">{isPhone?'Screen, battery, charging or performance concerns.':'Boot issues, slow performance, display or hardware concerns.'}</p>
    <div className="service-bottom"><span className="service-price">{service.price}</span><span className="service-duration">◷ {service.durationMinutes} min</span></div>
  </button>;
}
function BookingApp() {
  const token = window.location.pathname.match(/^\/booking\/([^/]+)$/)?.[1];
  const [services,setServices] = useState([]), [slots,setSlots] = useState([]), [service,setService] = useState(''), [slot,setSlot] = useState('');
  const [name,setName] = useState(''), [email,setEmail] = useState(''), [step,setStep] = useState(1), [loading,setLoading] = useState(true), [submitting,setSubmitting] = useState(false);
  const [error,setError] = useState(''), [fieldErrors,setFieldErrors] = useState({}), [booking,setBooking] = useState(null), [bookingUrl,setBookingUrl] = useState(''), [cancelBusy,setCancelBusy] = useState(false), [copied,setCopied] = useState(false);
  const [reload,setReload] = useState(0), [pendingKey,setPendingKey] = useState(''), [refreshingSlots,setRefreshingSlots] = useState(false);
  useEffect(() => {
    if (token) {
      api(`/bookings/${encodeURIComponent(token)}`).then(x=>setBooking(x.booking)).catch(e=>setError(e.message)).finally(()=>setLoading(false));
      return;
    }
    Promise.all([api('/services'),api('/availability')]).then(([s,a])=>{setServices(s.services);setSlots(a.appointments);}).catch(e=>setError(e.message)).finally(()=>setLoading(false));
  },[token,reload]);
  const groupedSlots = useMemo(()=>slots.reduce((acc,s)=>{const key=moneyDate(s.startsAt);(acc[key] ||= []).push(s);return acc;},{}),[slots]);
  async function refreshSlots(){ setRefreshingSlots(true);try {const a=await api('/availability');setSlots(a.appointments);}catch(e){setError(e.message);}finally{setRefreshingSlots(false);} }
  async function submit(event){
    event.preventDefault(); setError(''); setFieldErrors({});
    const fields={}; if(name.trim().length<2) fields.name='Please enter at least 2 characters.'; if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) fields.email='Enter a valid email address.'; if(!slot) fields.slot='Choose an appointment time.';
    if(Object.keys(fields).length){setFieldErrors(fields);return;}
    setSubmitting(true);
    const key=pendingKey || uuid(); setPendingKey(key);
    try {
      const result=await api('/bookings',{method:'POST',body:JSON.stringify({serviceId:service,name,email,appointmentId:slot,idempotencyKey:key})});
      setPendingKey('');setBooking(result.booking);setBookingUrl(result.bookingUrl);window.history.pushState({},'',new URL(result.bookingUrl).pathname);setStep(3);
    } catch(e){
      setError(e.message);
      if(['SLOT_CONFLICT','SLOT_UNAVAILABLE'].includes(e.code)){setPendingKey('');await refreshSlots();setSlot('');}
    } finally {setSubmitting(false);}
  }
  async function cancel(){setCancelBusy(true);setError('');try{const r=await api(`/bookings/${encodeURIComponent(token)}/cancel`,{method:'POST',body:'{}'});setBooking(r.booking);await refreshSlots();}catch(e){setError(e.message);}finally{setCancelBusy(false);}}
  async function copyLink(){try{await navigator.clipboard.writeText(window.location.href);setCopied(true);setTimeout(()=>setCopied(false),1800);}catch{setError('Copy is unavailable in this browser. You can copy the link from the address bar.');}}

  return <><Header/><main className="page-shell">
    <section className="intro"><div className="eyebrow"><span/> DEVICE CARE, WITHOUT THE RUNAROUND</div><h1>Let’s get your<br/><em>tech back on track.</em></h1><p>A clear diagnosis is the first step to a fix. Choose what needs attention and find a time that works for you.</p><div className="trust-row"><span>✳ Clear, upfront fees</span><span>◷ 30-minute visits</span><span>♡ No payment now</span></div></section>
    <section className="booking-panel">
      {token ? <>
        <div className="panel-heading"><div><div className="eyebrow">YOUR BOOKING</div><h2>Appointment details</h2><p className="muted">Your private link keeps these details accessible.</p></div><span className={`status-pill ${booking?.status==='cancelled'?'cancelled':''}`}>{booking?.status==='cancelled'?'Cancelled':'Confirmed'}</span></div>
        {loading?<div className="loading"><span className="spinner"/> Loading your booking…</div>:booking?<div className="booking-result"><div className="success-symbol">{booking.status==='cancelled'?'↶':'✓'}</div><h3>{booking.status==='cancelled'?'This appointment is cancelled.':'You’re all booked.'}</h3><p className="muted">{booking.status==='cancelled'?'The appointment has been released for someone else.':'We’ve saved your appointment. Keep this private link to view or cancel it.'}</p><div className="detail-card"><div className="detail-row"><span>Service</span><strong>{booking.service}</strong></div><div className="detail-row"><span>Date</span><strong>{fullDate(booking.startsAt)}</strong></div><div className="detail-row"><span>Time</span><strong>{timeLabel(booking.startsAt)} <small>IST</small></strong></div><div className="detail-row"><span>Duration</span><strong>{booking.durationMinutes} minutes</strong></div><div className="detail-row"><span>Diagnostic fee</span><strong>{booking.price}</strong></div><div className="detail-row"><span>Booked for</span><strong>{booking.customerName}</strong></div><div className="detail-row"><span>Reference</span><strong className="mono">{booking.reference}</strong></div></div>
          <div className="next-step"><span className="next-icon">✉</span><div><strong>What happens next?</strong><p>Arrive a few minutes early and bring your device. This fee covers diagnosis only; we’ll explain any repair quote before work begins.</p></div></div>
          {error&&<div className="alert error" role="alert">{error}</div>}
          <div className="result-actions"><button className="button secondary" onClick={copyLink}>{copied?'Link copied ✓':'Copy private link ↗'}</button>{booking.status==='confirmed'&&new Date(booking.startsAt)>new Date()&&<button className="button danger-ghost" onClick={cancel} disabled={cancelBusy}>{cancelBusy?'Cancelling…':'Cancel appointment'}</button>}</div>
          <p className="fine-print">Anyone with this private link can view or cancel this booking. Keep it somewhere safe.</p>
        </div>:<div className="empty-state"><div className="empty-icon">?</div><h3>We couldn’t find that booking</h3><p>{error}</p><a className="button primary" href="/">Start a new booking</a></div>}
      </>:<>
        <Stepper active={step}/>
        {loading?<div className="loading"><span className="spinner"/> Getting things ready…</div>:<>
          {error&&<div className="alert error" role="alert"><span>!</span><div>{error}</div><button aria-label="Dismiss error" onClick={()=>setError('')}>×</button></div>}
          {step===1&&<div className="step-content"><div className="section-kicker">01 — THE RIGHT START</div><h2>What needs a little care?</h2><p className="muted">Choose the device you’d like us to take a look at.</p><div className="service-grid">{services.map(s=><ServiceCard key={s.id} service={s} selected={service===s.id} onClick={()=>{setService(s.id);setError('');}}/>)}</div><div className="fee-note"><span>ⓘ</span><p><strong>A note on pricing</strong> These are fixed diagnostic fees, not repair quotes. We’ll always explain the cost before any repair work begins.</p></div><button className="button primary full" disabled={!service} onClick={()=>{setStep(2);setError('');refreshSlots();}}>Find a time <span>→</span></button></div>}
          {step===2&&<form className="step-content" onSubmit={submit} noValidate><div className="section-kicker">02 — MAKE IT YOURS</div><h2>Pick a time that suits.</h2><p className="muted">Appointments are shown in India Standard Time (IST). No contact details needed until you choose a slot.</p><div className="chosen-service"><span className="chosen-check">✓</span><div><strong>{services.find(s=>s.id===service)?.name}</strong><small>{services.find(s=>s.id===service)?.price} · 30 minutes</small></div><button type="button" className="text-button" onClick={()=>{setStep(1);setSlot('');}}>Change</button></div>
            <div className="slot-heading"><strong>Available appointments</strong><span>{refreshingSlots?'Checking availability…':`${slots.length} available ${slots.length===1?'time':'times'}`}</span></div>
            {refreshingSlots?<div className="loading"><span className="spinner"/> Checking available times…</div>:Object.keys(groupedSlots).length===0?<div className="no-slots"><span>◷</span><strong>No times available just now</strong><p>We’re sorry, all upcoming appointments are taken. Please check again shortly.</p><button type="button" className="text-button" onClick={refreshSlots}>Refresh availability ↻</button></div>:<div className="date-groups">{Object.entries(groupedSlots).map(([day,items])=><div className="date-group" key={day}><div className="date-label">{day}</div><div className="slot-grid">{items.map(s=><button type="button" key={s.id} className={`slot-button ${slot===s.id?'active':''}`} aria-pressed={slot===s.id} onClick={()=>{setSlot(s.id);setPendingKey('');setFieldErrors(x=>({...x,slot:''}));}}>{timeLabel(s.startsAt)}</button>)}</div></div>)}</div>}
            {fieldErrors.slot&&<div className="field-error" role="alert">{fieldErrors.slot}</div>}
            <div className="form-divider"/><div className="contact-heading"><div className="section-kicker">03 — JUST THE ESSENTIALS</div><h3>Where can we reach you?</h3><p className="muted">We’ll use these details to identify your booking.</p></div>
            <div className="form-grid"><label className="field"><span>Your name</span><input value={name} onChange={e=>{setName(e.target.value);setPendingKey('');}} placeholder="e.g. Aditi Sharma" autoComplete="name" aria-invalid={!!fieldErrors.name} aria-describedby={fieldErrors.name?'name-error':undefined}/>{fieldErrors.name&&<small id="name-error" className="field-error">{fieldErrors.name}</small>}</label><label className="field"><span>Email address</span><input type="email" value={email} onChange={e=>{setEmail(e.target.value);setPendingKey('');}} placeholder="you@example.com" autoComplete="email" aria-invalid={!!fieldErrors.email} aria-describedby={fieldErrors.email?'email-error':undefined}/>{fieldErrors.email&&<small id="email-error" className="field-error">{fieldErrors.email}</small>}</label></div>
            <div className="privacy-note">⌑ Your details are only used for this booking and are never shown on public availability.</div><div className="form-actions"><button type="button" className="button secondary" onClick={()=>{setStep(1);setError('');}}>← Back</button><button type="submit" className="button primary" disabled={!slot||submitting}>{submitting?'Saving your appointment…':'Confirm booking'} <span>→</span></button></div>
          </form>}
        </>}
      </>}
    </section>
    <footer className="footer"><span>GOODWELL REPAIR <b>·</b> A BETTER WAY TO GET IT FIXED</span><span>Thoughtful repairs. No surprises.</span></footer>
  </main></>;
}

createRoot(document.getElementById('root')).render(<React.StrictMode><BookingApp/></React.StrictMode>);
