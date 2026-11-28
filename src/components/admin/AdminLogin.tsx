import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { BrandMark } from '../BrandMark';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export function AdminLogin() {
  const { login } = useAuth();
  const { showToast } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError('Please enter both your admin username/email and password.');
      return;
    }

    setSubmitting(true);
    try {
      const admin = await login(email.trim(), password);
      showToast('Welcome back', 'success', `Signed in as ${admin.full_name}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Authentication failed';
      setError(message);
      showToast('Login failed', 'error', message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-white flex flex-col justify-center px-4 py-12">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-8 text-center flex flex-col items-center">
          <BrandMark size="lg" />
          <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-[#D4AF37]/35 bg-[#151515] px-3.5 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F5D76E]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#D4AF37]" />
            Protected Admin Portal
          </div>
        </div>

        <div className="luxury-card rounded-2xl p-6 sm:p-8">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Administrator Sign In
          </h1>
          <p className="mt-1.5 text-sm text-[#BDBDBD]">
            Manage monthly mega offers, campaigns, categories, and store settings.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-xl bg-red-500/10 border border-red-500/40 px-4 py-3 text-xs sm:text-sm text-red-300"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="admin-email" className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1.5">
                Admin Username or Email
              </label>
              <input
                id="admin-email"
                type="text"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter admin username or email"
                className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-4 py-3 text-sm text-white placeholder-[#BDBDBD]/50 focus:outline-none focus:border-[#F5D76E]"
              />
            </div>

            <div>
              <label htmlFor="admin-password" className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 pl-4 pr-11 py-3 text-sm text-white placeholder-[#BDBDBD]/50 focus:outline-none focus:border-[#F5D76E]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#BDBDBD] hover:text-white"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-3.5 text-sm font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E] disabled:opacity-60 transition-colors"
            >
              <Lock className="h-4 w-4" />
              {submitting ? 'Verifying Access...' : 'Sign In to Dashboard'}
            </button>
          </form>
        </div>

        <div className="mt-6 text-center">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#BDBDBD] hover:text-[#F5D76E] transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Return to Customer Website
          </Link>
        </div>
      </div>
    </div>
  );
}

