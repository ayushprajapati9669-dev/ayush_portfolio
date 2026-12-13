import React, { useState, useEffect } from 'react';
import { validatePasswordStrength } from '../../../utils/validation';
import { playTick } from '../../../utils/audio';
import { getAdminSummary } from '../../../services/api';
import { FormErrorMessage } from './common/FormErrorMessage';

export function AdminSecurity({
  resetAdminPassword,
  showToast
}) {
  const [form, setForm] = useState({
    curPass: '',
    newPass: '',
    confirmPass: ''
  });
  const [errors, setErrors] = useState({});
  const [isUpdating, setIsUpdating] = useState(false);
  const [emailCap, setEmailCap] = useState(null);

  useEffect(() => {
    let active = true;
    getAdminSummary()
      .then((res) => {
        if (active && res?.capabilities?.email) {
          setEmailCap(res.capabilities.email);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleUpdate = async (e) => {
    e.preventDefault();
    const errs = {};

    if (!form.curPass) {
      errs.curPass = 'Current password is required.';
    }

    if (!form.newPass) {
      errs.newPass = 'New password is required.';
    } else if (!validatePasswordStrength(form.newPass)) {
      errs.newPass = 'Must be at least 10 characters with 1 uppercase letter, 1 number, and 1 special symbol (e.g. @).';
    }

    if (!form.confirmPass) {
      errs.confirmPass = 'Please confirm your new password.';
    } else if (form.newPass !== form.confirmPass) {
      errs.confirmPass = 'Confirmation password does not match new password.';
    }

    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }

    setIsUpdating(true);
    playTick();
    const result = await resetAdminPassword(form.newPass, form.curPass);
    setIsUpdating(false);

    if (!result?.ok) {
      const msg = result?.error || 'Password could not be updated.';
      setErrors(/current password/i.test(msg) ? { curPass: msg } : { banner: msg });
      return;
    }

    setForm({ curPass: '', newPass: '', confirmPass: '' });
    setErrors({});
    showToast('Admin password updated and saved permanently!', 'fa-lock');
  };

  return (
    <div className="admin-security-page space-y-6">
      {/* 0. TOP ACTION BANNER — consistent with all other admin tabs */}
      <div className="admin-proj-top-banner">
        <div>
          <h2 className="text-xl font-bold text-white">Password &amp; Security</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Update the password used to sign in to your admin dashboard.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs px-3 py-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 flex items-center gap-1.5">
            <i className="fa-solid fa-lock" /> Master Access Protected
          </span>
        </div>
      </div>

      <div className="glass-card-admin p-5 sm:p-6 max-w-2xl border border-white/10">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <i className="fa-solid fa-envelope-shield text-yellow-400" />
              <span>Email OTP Recovery &amp; Inquiry Alerts</span>
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Password recovery uses a 6-digit one-time OTP emailed to your verified administrator address (with zero static recovery keys).
            </p>
          </div>
          <span
            className={`font-mono text-[11px] px-2.5 py-1 rounded-lg border ${
              emailCap?.configured
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                : 'border-amber-500/35 bg-amber-500/10 text-amber-300'
            }`}
          >
            {emailCap === null
              ? 'Checking email status...'
              : emailCap.configured
                ? `Active (${String(emailCap.provider).toUpperCase()})`
                : 'Email Env Pending'}
          </span>
        </div>
        {emailCap && (
          <div className="mt-3 pt-3 border-t border-white/10 text-[11px] font-mono text-slate-400 flex flex-wrap gap-x-5 gap-y-1">
            <span>Owner Inbox: <strong className="text-slate-200">{emailCap.ownerEmailMasked || 'Not set'}</strong></span>
            <span>Sender: <strong className="text-slate-200">{emailCap.senderEmailMasked || 'Not set'}</strong></span>
          </div>
        )}
      </div>

      <div className="glass-card-admin p-6 sm:p-8 space-y-5 max-w-2xl">

        <form onSubmit={handleUpdate} noValidate className="space-y-4">
          {errors.banner && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300 font-medium">
              {errors.banner}
            </div>
          )}
          <div>
            <label className="block font-mono text-xs text-slate-400 mb-1">
              Current Password *
            </label>
            <input
              type="password"
              value={form.curPass}
              onChange={(e) => setForm({ ...form, curPass: e.target.value })}
              placeholder="••••••••"
              className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-yellow-400"
            />
            <FormErrorMessage message={errors.curPass} />
          </div>

          <div>
            <label className="block font-mono text-xs text-slate-400 mb-1">
              New Master Password *
            </label>
            <input
              type="password"
              value={form.newPass}
              onChange={(e) => setForm({ ...form, newPass: e.target.value })}
              placeholder="••••••••"
              className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-yellow-400"
            />
            <FormErrorMessage message={errors.newPass} />
          </div>

          <div>
            <label className="block font-mono text-xs text-slate-400 mb-1">
              Confirm New Password *
            </label>
            <input
              type="password"
              value={form.confirmPass}
              onChange={(e) => setForm({ ...form, confirmPass: e.target.value })}
              placeholder="••••••••"
              className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-yellow-400"
            />
            <FormErrorMessage message={errors.confirmPass} />
          </div>

          <button
            type="submit"
            disabled={isUpdating}
            className="btn-save px-6 py-2.5 text-xs font-bold"
          >
            {isUpdating ? 'Saving Password...' : 'Save New Master Password'}
          </button>
        </form>
      </div>
    </div>
  );
}

export default AdminSecurity;
