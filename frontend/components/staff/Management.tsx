import { useState, type FormEvent } from 'react';
import { Plus, ShieldCheck, X } from 'lucide-react';
import { api, errorMessage, type ApiProduct, type StaffAccount, type StaffCoupon } from '@/services/api';
import { dateTime, inr, shortDate } from '@/components/orders/orderStatus';
import { Pager, PanelState, SearchBox, usePanel } from './Panel';

type Props = { onChange: () => void };

export function Accounts({ onChange }: Props) {
  const [role, setRole] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState('');
  const { data, error, reload } = usePanel(api.admin.customers, '&' + new URLSearchParams({ search, role, page: String(page) }));
  return <section className="space-y-4">
    <div className="ops-actions">
      <SearchBox label="Name, email or phone" value={search} onSearch={q => { setPage(1); setSearch(q); }}/>
      <select aria-label="Filter by role" className="cf-input !w-auto" value={role} onChange={e => { setRole(e.target.value); setPage(1); }}>
        <option value="">All accounts</option><option value="customer">Customers</option>
        <option value="manager">Managers</option><option value="admin">Administrators</option>
      </select>
      {data && <span>{data.total} accounts</span>}
    </div>
    {notice && <p className="cf-success" role="status">{notice}</p>}
    <PanelState data={data} error={error} empty={data?.items.length === 0 ? 'No accounts found.' : ''}/>
    <div className="ops-box">{data?.items.map(person => <AccountRow key={person._id} person={person} saved={message => {
      setNotice(message); reload(); onChange();
    }}/>)}</div>
    <Pager page={page} pages={data?.pages} setPage={setPage}/>
  </section>;
}

function AccountRow({ person: p, saved }: { person: StaffAccount; saved: (message: string) => void }) {
  const [change, setChange] = useState<'role' | 'active' | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const nextRole = p.role === 'manager' || p.invited ? 'customer' : 'manager';
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (change === 'role') {
        const result = await api.admin.changeRole(p._id, nextRole, password);
        saved(result.invited ? 'Invitation sent. ' + p.name + ' has 15 minutes to sign in and verify access.'
          : p.invited ? 'Invitation cancelled.' : p.name + ' is now a ' + nextRole + '. They must sign in again.');
      } else {
        await api.admin.setActive(p._id, !p.isActive);
        saved(p.name + (p.isActive ? ' was suspended.' : ' was reactivated.'));
      }
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); setPassword(''); }
  };
  return <div className="ops-row">
    <div className="ops-actions">
      <div className="ops-grow"><strong>{p.name}</strong><p>{p.email} {p.phone && ' · ' + p.phone}</p></div>
      <span className="cf-status capitalize" data-tone={p.isActive ? 'info' : 'bad'}>{p.role}{!p.isActive && ' · suspended'}</span>
      <span>{p.orderCount} orders · {inr(p.totalSpent)} paid</span>
      {p.role !== 'admin' && !change && <>
        {(p.isActive || p.role === 'manager') && <button className="ops-button" onClick={() => setChange('role')}><ShieldCheck size={15}/>{p.invited ? 'Cancel invitation' : p.role === 'manager' ? 'Remove manager' : 'Make manager'}</button>}
        <button className="ops-button" onClick={() => setChange('active')}>{p.isActive ? 'Suspend' : 'Reactivate'}</button>
      </>}
    </div>
    {change && <form className="ops-confirm space-y-3" onSubmit={submit}>
      {change === 'role' ? <>
        <p>{p.invited ? 'Cancel the invitation for' : nextRole === 'manager' ? 'Set up manager access for' : 'Remove manager access for'} <strong>{p.email}</strong>?</p>
        {nextRole === 'manager' && <p>Verify this person owns the account first. Managers can see delivery details and manage orders, returns and stock.</p>}
        <input required type="password" autoComplete="current-password" className="cf-input !max-w-sm" aria-label="Your admin password" placeholder="Your admin password" value={password} onChange={e => setPassword(e.target.value)}/>
      </> : <p>{p.isActive ? 'Suspend access and end every session for ' : 'Restore access for '}<strong>{p.email}</strong>?</p>}
      {error && <p role="alert" className="cf-error">{error}</p>}
      <div className="ops-actions">
        <button disabled={busy} className="ops-button primary">{busy ? 'Saving…' : 'Confirm change'}</button>
        <button disabled={busy} className="ops-button" type="button" onClick={() => { setPassword(''); setChange(null); setError(''); }}>Cancel</button>
      </div>
    </form>}
  </div>;
}

export function Catalogue({ onChange }: Props) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState('');
  const { data, error, reload } = usePanel(api.admin.products, '&' + new URLSearchParams({ search, status, page: String(page) }));
  return <section className="space-y-4">
    <div className="ops-actions">
      <SearchBox label="Search products" value={search} onSearch={q => { setPage(1); setSearch(q); }}/>
      <select aria-label="Product status" className="cf-input !w-auto" value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}>
        <option value="">All products</option><option value="draft">Draft</option><option value="active">Live</option><option value="archived">Archived</option>
      </select>
      <button className="ops-button primary" onClick={() => setAdding(!adding)}>{adding ? <><X size={15}/>Close</> : <><Plus size={15}/>Add product</>}</button>
    </div>
    {adding && <NewProduct onChange={() => {
      setAdding(false); setPage(1); setStatus('draft'); setSearch(''); setNotice('Product saved as a draft. Review its stock before publishing.'); reload(); onChange();
    }}/>}
    {notice && <p role="status" className="cf-success">{notice}</p>}
    <PanelState data={data} error={error} empty={data?.items.length === 0 ? 'No products found.' : ''}/>
    <div className="ops-box">{data?.items.map(p => <Listing key={p._id} product={p} onChange={() => {
      setNotice(p.name + ' updated.'); reload(); onChange();
    }}/>)}</div>
    <Pager page={page} pages={data?.pages} setPage={setPage}/>
  </section>;
}

function Listing({ product: p, onChange }: Props & { product: ApiProduct }) {
  const [price, setPrice] = useState(String(p.price));
  const [status, setStatus] = useState(p.status);
  const [featured, setFeatured] = useState(!!p.featured);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const dirty = Number(price) !== p.price || status !== p.status || featured !== !!p.featured;
  return <form className="ops-row" onSubmit={async e => {
    e.preventDefault();
    if (status !== p.status && !window.confirm('Change ' + p.name + ' to ' + status + '?')) return;
    setBusy(true);
    try { await api.admin.editListing(p._id, { status, price: Number(price), featured }); onChange(); }
    catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }}>
    <div className="ops-actions">
      <img src={p.images[0]} alt="" loading="lazy" className="w-12 h-16 object-cover bg-gray-100"/>
      <div className="ops-grow"><strong>{p.name}</strong><p>{p.studioType ? 'Studio base' : p.totalStock + ' in stock'} {p.compareAtPrice > 0 && ' · Compare at ' + inr(p.compareAtPrice)}</p></div>
      <label>Price (₹)<input className="cf-input !w-28 block" required type="number" min={1} max={999999} value={price} onChange={e => setPrice(e.target.value)}/></label>
      <label>Listing<select className="cf-input block" value={status} onChange={e => setStatus(e.target.value as ApiProduct['status'])}>
        <option value="draft">Draft</option><option value="active">Live</option><option value="archived">Archived</option>
      </select></label>
      <label><input type="checkbox" disabled={status !== 'active'} checked={status === 'active' && featured} onChange={e => setFeatured(e.target.checked)}/> Featured</label>
      <button disabled={busy || !dirty} className="ops-button primary">Save</button>
    </div>
    {error && <p role="alert" className="cf-error">{error}</p>}
  </form>;
}

function NewProduct({ onChange }: Props) {
  const { data, error } = usePanel(api.admin.categories);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const sizes = [...new Set(String(form.get('sizes')).split(',').map(s => s.trim().toUpperCase()).filter(Boolean))];
    const name = String(form.get('name')).trim();
    const color = String(form.get('color')).trim();
    if (!color || name.length < 3 || !sizes.length || sizes.length > 12 || sizes.some(s => s.length > 10)) {
      setProblem('Check product name, colour and sizes. Enter up to 12 sizes.'); return;
    }
    setBusy(true);
    setProblem('');
    try {
      const image = new FormData();
      image.append('file', form.get('image') as File);
      const { url } = await api.admin.upload(image);
      await api.admin.createProduct({
        name, category: form.get('category'), price: Number(form.get('price')), description: form.get('description'),
        gender: form.get('gender'), status: 'draft', images: [url], colors: [{ name: color, hex: form.get('hex') }],
        sizes, variants: sizes.map(size => ({ size, color, stock: Number(form.get('stock')) }))
      });
      onChange();
    } catch (e) { setProblem(errorMessage(e)); } finally { setBusy(false); }
  };
  return <form className="ops-box p-5 space-y-4" onSubmit={submit}>
    <strong>Add a ready-made style</strong>
    <PanelState data={data} error={error}/>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <label>Name<input name="name" className="cf-input" required minLength={3} maxLength={120}/></label>
      <label>Category<select name="category" required className="cf-input">{data?.categories.filter(c => c.isActive).map(c => <option value={c._id} key={c._id}>{c.name}</option>)}</select></label>
      <label>Cut<select name="gender" className="cf-input"><option value="unisex">Unisex</option><option value="men">Men</option><option value="women">Women</option><option value="kids">Kids</option></select></label>
      <label>Price (₹)<input name="price" type="number" min={1} max={999999} required className="cf-input"/></label>
      <label>Colour name<input name="color" className="cf-input" required maxLength={30}/></label>
      <label>Swatch<input type="color" name="hex" className="cf-input !p-1 !h-10"/></label>
      <label>Sizes<input name="sizes" className="cf-input" required placeholder="S, M, L, XL"/></label>
      <label>Stock per size<input type="number" name="stock" min={0} max={100000} required className="cf-input"/></label>
      <label>Photo · up to 10 MB<input name="image" type="file" required accept="image/jpeg,image/png,image/webp" className="cf-input"/></label>
    </div>
    <label>Description<textarea className="cf-input" name="description" maxLength={3000}/></label>
    {problem && <p role="alert" className="cf-error">{problem}</p>}
    <button className="ops-button primary" disabled={!data || busy}>{busy ? 'Saving…' : 'Save draft'}</button>
  </form>;
}

const couponWords = (c: StaffCoupon) => [
  c.type === 'percent' ? c.value + '% off' + (c.maxDiscount ? ', up to ' + inr(c.maxDiscount) : '') : inr(c.value) + ' off',
  c.minSubtotal ? 'on ' + inr(c.minSubtotal) + ' or more' : 'on any order'
].join(' ');

export function Coupons() {
  const { data, error, reload } = usePanel(api.admin.coupons);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState('');
  const flip = async (c: StaffCoupon) => {
    setBusy(c._id);
    setProblem('');
    try {
      await api.admin.updateCoupon(c._id, { ...c, isActive: !c.isActive });
      setNotice(c.code + (c.isActive ? ' is switched off. Customers can’t use it.' : ' works at checkout again.'));
      reload();
    } catch (e) { setProblem(errorMessage(e)); } finally { setBusy(''); }
  };
  return <section className="space-y-4">
    <div className="ops-actions">
      <button className="ops-button primary" onClick={() => setAdding(!adding)}>{adding ? <><X size={15}/>Close</> : <><Plus size={15}/>Add coupon</>}</button>
    </div>
    {adding && <NewCoupon saved={code => { setAdding(false); setNotice(code + ' works at checkout now.'); reload(); }}/>}
    {notice && <p role="status" className="cf-success">{notice}</p>}
    {problem && <p role="alert" className="cf-error">{problem}</p>}
    <PanelState data={data} error={error} empty={data?.coupons.length === 0 ? 'No coupons yet.' : ''}/>
    {!!data?.coupons.length && <div className="ops-box">{data.coupons.map(c => {
      const ended = !!c.expiresAt && new Date(c.expiresAt) < new Date();
      const full = !!c.usageLimit && c.usedCount >= c.usageLimit;
      return <div className="ops-row ops-actions" key={c._id}>
        <div className="ops-grow"><strong>{c.code}</strong><p>{couponWords(c)}</p></div>
        <span>Used {c.usedCount}{c.usageLimit ? ' of ' + c.usageLimit : ''} {c.usedCount === 1 && !c.usageLimit ? 'time' : 'times'}{c.expiresAt && (ended ? ' · ended ' : ' · until ') + shortDate(c.expiresAt)}</span>
        <span className="cf-status" data-tone={!c.isActive ? 'bad' : ended || full ? 'warn' : 'good'}>{!c.isActive ? 'Off' : ended ? 'Ended' : full ? 'Used up' : 'Live'}</span>
        <button className="ops-button" disabled={!!busy} onClick={() => flip(c)}>{c.isActive ? 'Switch off' : 'Switch on'}</button>
      </div>;
    })}</div>}
  </section>;
}

function NewCoupon({ saved }: { saved: (code: string) => void }) {
  const [type, setType] = useState<StaffCoupon['type']>('percent');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const amount = (name: string) => Number(form.get(name)) || undefined;
    const day = form.get('until');
    const code = String(form.get('code')).trim().toUpperCase();
    setBusy(true);
    setProblem('');
    try {
      await api.admin.createCoupon({
        code, type, value: amount('value'), maxDiscount: type === 'percent' ? amount('max') : undefined,
        minSubtotal: amount('min') || 0, usageLimit: amount('limit'),
        // The last day counts in full, by the shop's clock.
        expiresAt: day ? day + 'T23:59:59+05:30' : undefined
      });
      saved(code);
    } catch (err) { setProblem(errorMessage(err)); setBusy(false); }
  };
  return <form className="ops-box p-5 space-y-4" onSubmit={submit}>
    <strong>Add a coupon</strong>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <label>Code<input name="code" className="cf-input uppercase" required pattern="[A-Za-z0-9]{3,24}" title="3 to 24 letters or numbers" maxLength={24} autoComplete="off"/></label>
      <label>Kind<select className="cf-input" value={type} onChange={e => setType(e.target.value as StaffCoupon['type'])}><option value="percent">Percent off</option><option value="flat">Rupees off</option></select></label>
      <label>{type === 'percent' ? 'Percent (1 to 90)' : 'Rupees off (₹)'}<input name="value" type="number" required min={1} max={type === 'percent' ? 90 : 99999} className="cf-input"/></label>
      {type === 'percent' && <label>Most it can take off (₹, optional)<input name="max" type="number" min={1} className="cf-input"/></label>}
      <label>Smallest order (₹, optional)<input name="min" type="number" min={0} className="cf-input"/></label>
      <label>Times it can be used (optional)<input name="limit" type="number" min={1} className="cf-input"/></label>
      <label>Last day (optional)<input name="until" type="date" className="cf-input"/></label>
    </div>
    {problem && <p role="alert" className="cf-error">{problem}</p>}
    <button className="ops-button primary" disabled={busy}>{busy ? 'Saving…' : 'Make it live'}</button>
  </form>;
}

export function ActivityLog() {
  const { data, error } = usePanel(api.admin.activity);
  return <section className="ops-box">
    <h2>Recent changes <span>Last 50 actions</span></h2>
    <PanelState data={data} error={error} empty={data?.items.length === 0 ? 'No staff changes recorded yet.' : ''}/>
    {data?.items.map(i => <div className="ops-row ops-actions" key={i._id}>
      <div className="ops-grow"><strong>{i.actor?.name || 'Former staff'}</strong><p className="capitalize">{i.role}</p></div>
      <div className="ops-grow">{i.action}<p>{i.target}</p></div>
      <time dateTime={i.at}>{dateTime(i.at)}</time>
    </div>)}
  </section>;
}
