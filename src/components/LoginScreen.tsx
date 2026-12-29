import { useState, type FormEvent } from 'react';
import {
  Mail,
  Lock,
  Smartphone,
  Eye,
  EyeOff,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';

interface LoginScreenProps {
  onEmailPasswordLogin?: (email: string, password: string) => Promise<void>;
  onResetPasswordByEmail?: (email: string) => Promise<void>;
  onSendPhoneCode?: (phone: string) => Promise<boolean>;
  onConfirmPhoneCode?: (code: string) => Promise<void>;
  errorMessage?: string | null;
  infoMessage?: string | null;
}

export function LoginScreen({
  onEmailPasswordLogin,
  onResetPasswordByEmail,
  onSendPhoneCode,
  onConfirmPhoneCode,
  errorMessage,
  infoMessage,
}: LoginScreenProps) {
  const [mode, setMode] = useState<'password' | 'phone'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [phone, setPhone] = useState('+57');
  const [smsCode, setSmsCode] = useState('');
  const [smsSent, setSmsSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!onEmailPasswordLogin) return;
    setBusy(true);
    try {
      await onEmailPasswordLogin(email.trim(), password);
    } finally {
      setBusy(false);
    }
  };

  const handleResetEmail = async () => {
    if (!onResetPasswordByEmail) return;
    setBusy(true);
    try {
      await onResetPasswordByEmail(email.trim());
    } finally {
      setBusy(false);
    }
  };

  const handlePhoneSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (!smsSent && onSendPhoneCode) {
        const ok = await onSendPhoneCode(phone.trim());
        if (ok) setSmsSent(true);
      } else if (smsSent && onConfirmPhoneCode) {
        await onConfirmPhoneCode(smsCode.trim());
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-zinc-950 flex items-center justify-center p-4">
      <section className="w-full max-w-md bg-black border border-zinc-800 rounded-2xl shadow-2xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-col items-center text-center gap-3">
          <BrandLogo size="lg" />
          <div>
            <h1 className="text-2xl font-bold text-amber-400">Alkalá Xpress</h1>
            <p className="text-sm text-zinc-400">
              Inventario, Mermas y Cuadre de Caja — 3 Sedes
            </p>
          </div>
        </div>

        {errorMessage && (
          <div className="rounded-xl bg-rose-950/70 border border-rose-800 p-3 text-sm text-rose-200">
            {errorMessage}
          </div>
        )}

        {infoMessage && (
          <div className="rounded-xl bg-emerald-950/70 border border-emerald-800 p-3 text-sm text-emerald-200">
            {infoMessage}
          </div>
        )}

        {/* Selector Usuario/Contraseña vs Celular SMS */}
        <div className="grid grid-cols-2 gap-1 bg-zinc-900 p-1 rounded-xl border border-zinc-800 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setMode('password')}
            className={`py-2 rounded-lg transition ${
              mode === 'password'
                ? 'bg-amber-500 text-zinc-950'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Correo y Clave
          </button>
          <button
            type="button"
            onClick={() => setMode('phone')}
            className={`py-2 rounded-lg transition ${
              mode === 'phone'
                ? 'bg-amber-500 text-zinc-950'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Celular (SMS)
          </button>
        </div>

        {mode === 'password' ? (
          <form onSubmit={handlePasswordSubmit} className="space-y-3">
            <div className="relative">
              <Mail className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Correo del dueño"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-zinc-950 border border-zinc-700 text-white placeholder-zinc-500 text-sm"
                required
              />
            </div>

            <div className="relative">
              <Lock className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type={showPass ? 'text' : 'password'}
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Contraseña (mín. 8 caracteres)"
                className="w-full pl-9 pr-10 py-2.5 rounded-xl bg-zinc-950 border border-zinc-700 text-white placeholder-zinc-500 text-sm"
                required
              />
              <button
                type="button"
                onClick={() => setShowPass(!showPass)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-sm transition disabled:opacity-50"
            >
              Iniciar Sesión
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleResetEmail()}
              className="w-full text-xs text-amber-400 hover:underline py-1"
            >
              ¿Olvidaste tu contraseña? Recuperar por correo
            </button>
          </form>
        ) : (
          <form onSubmit={handlePhoneSubmit} className="space-y-3">
            <div className="relative">
              <Smartphone className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+573001234567"
                disabled={smsSent}
                className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-zinc-950 border border-zinc-700 text-white placeholder-zinc-500 text-sm tabular-nums"
                required
              />
            </div>

            {smsSent && (
              <input
                type="text"
                inputMode="numeric"
                value={smsCode}
                onChange={(e) => setSmsCode(e.target.value)}
                placeholder="Código SMS de 6 dígitos"
                className="w-full px-3 py-2.5 rounded-xl bg-zinc-950 border border-amber-500 text-white placeholder-zinc-500 text-sm text-center tracking-widest tabular-nums"
                required
              />
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-sm transition disabled:opacity-50"
            >
              {smsSent ? 'Verificar Código SMS' : 'Enviar Código al Celular'}
            </button>
          </form>
        )}

        <div id="recaptcha-container" />
      </section>
    </main>
  );
}
