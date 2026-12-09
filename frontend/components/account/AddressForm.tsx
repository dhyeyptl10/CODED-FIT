'use client';

import React, { useState } from 'react';
import { api, errorMessage, type Address } from '@/services/api';

const STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Delhi', 'Goa', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Madhya Pradesh', 'Maharashtra',
  'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu',
  'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Lakshadweep'
];

type Props = {
  initial?: Partial<Address>;
  submitLabel?: string;
  onSaved: (address: Address, all: Address[]) => void;
  onCancel?: () => void;
};

/** Add or edit a delivery address. The server checks every field again. */
export default function AddressForm({ initial, submitLabel = 'Save address', onSaved, onCancel }: Props) {
  const [f, setF] = useState({
    label: initial?.label || '',
    fullName: initial?.fullName || '',
    phone: initial?.phone || '',
    line1: initial?.line1 || '',
    line2: initial?.line2 || '',
    city: initial?.city || '',
    state: initial?.state || '',
    postalCode: initial?.postalCode || '',
    isDefault: initial?.isDefault ?? false
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const body = { ...f, country: 'India' };
      if (initial?._id) {
        const res = await api.updateAddress(initial._id, body);
        onSaved(res.address, res.addresses);
      } else {
        const res = await api.addAddress(body);
        onSaved(res.address, res.addresses);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid grid-cols-1 sm:grid-cols-2 gap-4" noValidate>
      <label className="cf-field">
        <span className="cf-label">Full name</span>
        <input className="cf-input" required autoComplete="name" value={f.fullName} onChange={set('fullName')} />
      </label>
      <label className="cf-field">
        <span className="cf-label">Mobile number</span>
        <input className="cf-input" required type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} value={f.phone} onChange={set('phone')} />
      </label>
      <label className="cf-field sm:col-span-2">
        <span className="cf-label">House, building and street</span>
        <input className="cf-input" required autoComplete="address-line1" value={f.line1} onChange={set('line1')} />
      </label>
      <label className="cf-field sm:col-span-2">
        <span className="cf-label">Area or landmark (optional)</span>
        <input className="cf-input" autoComplete="address-line2" value={f.line2} onChange={set('line2')} />
      </label>
      <label className="cf-field">
        <span className="cf-label">City</span>
        <input className="cf-input" required autoComplete="address-level2" value={f.city} onChange={set('city')} />
      </label>
      <label className="cf-field">
        <span className="cf-label">PIN code</span>
        <input className="cf-input" required inputMode="numeric" autoComplete="postal-code" maxLength={6} value={f.postalCode} onChange={set('postalCode')} />
      </label>
      <label className="cf-field">
        <span className="cf-label">State</span>
        <select className="cf-input" required value={f.state} onChange={set('state')}>
          <option value="">Choose a state</option>
          {STATES.map(s => <option key={s}>{s}</option>)}
        </select>
      </label>
      <label className="cf-field">
        <span className="cf-label">Label (optional)</span>
        <input className="cf-input" placeholder="Home, Work…" maxLength={30} value={f.label} onChange={set('label')} />
      </label>
      <label className="sm:col-span-2 flex items-center gap-2 text-sm text-gray-700">
        <input type="checkbox" className="accent-[#e5192b] w-4 h-4" checked={f.isDefault} onChange={set('isDefault')} />
        Use as my default address
      </label>
      {error && <p role="alert" className="sm:col-span-2 cf-error">{error}</p>}
      <div className="sm:col-span-2 flex flex-wrap gap-3">
        <button type="submit" className="cf-btn cf-btn-primary" disabled={saving}>{saving ? 'Saving…' : submitLabel}</button>
        {onCancel && <button type="button" className="cf-btn cf-btn-secondary" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
