import { useState, type FormEvent } from 'react';
import { UserPlus, KeyRound } from 'lucide-react';
import type {
  AppDatabase,
  LocationId,
  UserProfile,
  UserRole,
} from '../domain/types';

interface AdminConfigViewProps {
  db: AppDatabase;
  currentUserRole: UserRole;
  activeLocation: LocationId;
  onCreateUser: (params: {
    email: string;
    password: string;
    nombre: string;
    role: UserRole;
    locationId: LocationId | 'all';
  }) => Promise<void>;
  onToggleUserActive: (userId: string) => void;
  onChangePassword: (newPassword: string) => Promise<void>;
}

export function AdminConfigView({
  db,
  currentUserRole,
  activeLocation,
  onCreateUser,
  onToggleUserActive,
  onChangePassword,
}: AdminConfigViewProps) {
  const [newEmail, setNewEmail] = useState('');
  const [newPass, setNewPass] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('cajero');
  const [newLoc, setNewLoc] = useState<LocationId | 'all'>(activeLocation);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [pwd1, setPwd1] = useState('');
  const [pwd2, setPwd2] = useState('');

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      await onCreateUser({
        email: newEmail.trim(),
        password: newPass,
        nombre: newName.trim(),
        role: newRole,
        locationId: newRole === 'admin' ? 'all' : newLoc,
      });
      setMsg(`Usuario ${newEmail.trim()} creado exitosamente.`);
      setNewEmail('');
      setNewPass('');
      setNewName('');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'No se pudo crear el usuario.');
    }
  };

  const handleChangePwd = async (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    if (pwd1.length < 8 || pwd1 !== pwd2) {
      setErr('Las contraseñas deben coincidir y tener mínimo 8 caracteres.');
      return;
    }
    try {
      await onChangePassword(pwd1);
      setMsg('Tu contraseña se actualizó correctamente.');
      setPwd1('');
      setPwd2('');
    } catch {
      setErr('Para cambiar la clave, cierra sesión, vuelve a entrar e inténtalo de nuevo.');
    }
  };

  return (
    <section className="space-y-5">
      {msg && (
        <div className="rounded-xl bg-emerald-950/70 border border-emerald-700 px-4 py-2.5 text-sm text-emerald-200">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-xl bg-rose-950/70 border border-rose-700 px-4 py-2.5 text-sm text-rose-200">
          {err}
        </div>
      )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-amber-400" />
                Cambiar Mi Contraseña
              </h2>
              <p className="text-xs text-zinc-400">
                Actualiza la clave con la que entras al sistema.
              </p>
            </div>
            <form onSubmit={handleChangePwd} className="space-y-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Nueva contraseña</label>
                <input
                  type="password"
                  minLength={8}
                  value={pwd1}
                  onChange={(e) => setPwd1(e.target.value)}
                  placeholder="Mínimo 8 caracteres"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                  required
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Confirmar contraseña</label>
                <input
                  type="password"
                  minLength={8}
                  value={pwd2}
                  onChange={(e) => setPwd2(e.target.value)}
                  placeholder="Repite la nueva contraseña"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                  required
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-sm font-bold"
              >
                Actualizar Contraseña
              </button>
            </form>
          </div>

          {currentUserRole === 'admin' && (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <UserPlus className="w-5 h-5 text-amber-400" />
                  Crear Nuevo Usuario
                </h2>
                <p className="text-xs text-zinc-400">
                  Dale acceso a un cajero, bartender o administrador para su local.
                </p>
              </div>
              <form onSubmit={handleCreateUser} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Nombre completo</label>
                    <input
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Ej. Juan Sebastián"
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Correo de acceso</label>
                    <input
                      type="email"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="correo@ejemplo.com"
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                      required
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Contraseña</label>
                    <input
                      type="password"
                      minLength={8}
                      value={newPass}
                      onChange={(e) => setNewPass(e.target.value)}
                      placeholder="Mín. 8 caracteres"
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Cargo / Rol</label>
                    <select
                      value={newRole}
                      onChange={(e) => setNewRole(e.target.value as UserRole)}
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white"
                    >
                      <option value="cajero">Cajero</option>
                      <option value="bartender">Bartender</option>
                      <option value="mesero">Mesero</option>
                      <option value="bodega">Bodega</option>
                      <option value="admin">Administrador</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Establecimiento</label>
                    <select
                      value={newRole === 'admin' ? 'all' : newLoc}
                      disabled={newRole === 'admin'}
                      onChange={(e) => setNewLoc(e.target.value as LocationId)}
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white disabled:opacity-50"
                    >
                      <option value="alcala">Alkalá</option>
                      <option value="muelle_turistico">Muelle Turístico</option>
                      <option value="muelle_abajo">Muelle Abajo</option>
                      <option value="all">Todos</option>
                    </select>
                  </div>
                </div>
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-sm font-bold"
                >
                  Crear Usuario
                </button>
              </form>

              {(db.users ?? []).length > 0 && (
                <div className="space-y-1.5 pt-3 border-t border-zinc-800">
                  {(db.users as UserProfile[]).map((u) => (
                    <div
                      key={u.id}
                      className="flex items-center justify-between text-xs bg-zinc-950 border border-zinc-800 px-3 py-2 rounded-lg"
                    >
                      <div>
                        <strong className="text-white">{u.nombre}</strong> ({u.email}) —{' '}
                        <span className="text-amber-300 uppercase">{u.role}</span> ·{' '}
                        {u.locationId}
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleUserActive(u.id)}
                        className={`px-2 py-0.5 rounded font-semibold ${
                          u.activo
                            ? 'bg-emerald-950 text-emerald-300'
                            : 'bg-rose-950 text-rose-300'
                        }`}
                      >
                        {u.activo ? 'Activo' : 'Inactivo'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          </div>
    </section>
  );
}
