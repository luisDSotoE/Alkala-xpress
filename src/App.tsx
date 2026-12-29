import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  RecaptchaVerifier,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signOut,
  type ConfirmationResult,
} from 'firebase/auth';
import { AppShell, type ModuleTab, type SyncStatus } from './components/AppShell';
import { CatalogModal } from './components/CatalogModal';
import { LoginScreen } from './components/LoginScreen';
import { calculateCutSummary } from './domain/accounting';
import {
  addAdjustmentToDraft,
  applyCatalogChangeToDrafts,
  closeCutAndCarryOver,
} from './domain/cutLifecycle';
import {
  registerPurchaseWithWeightedAverage,
  transferStockBetweenLocations,
} from './domain/operations';
import type {
  AppDatabase,
  CutLineItem,
  DamagedItem,
  ExpenseItem,
  InventoryCut,
  LocationId,
  Product,
  UserProfile,
  UserRole,
} from './domain/types';
import { buildCutFilename, buildCutWorkbookBuffer } from './services/excelReport';
import {
  changeOwnPassword,
  createUserAsAdmin,
  getFirebaseBundle,
  isFirebaseConfigured,
  resolveUserAccess,
} from './services/firebaseClient';
import {
  createFirestoreAdapter,
  FirebaseSyncService,
} from './services/firebaseSync';
import { createInitialDatabase, LocalStore } from './services/localStore';
import { AdminConfigView } from './views/AdminConfigView';
import { DamagedExpensesView } from './views/DamagedExpensesView';
import { HistoryAuditView } from './views/HistoryAuditView';
import { InventoryView } from './views/InventoryView';
import { MovementsView } from './views/MovementsView';
import { SettlementView } from './views/SettlementView';

declare global {
  interface Window {
    electronAPI?: {
      isDesktop: boolean;
      saveExcelFile: (payload: {
        filename: string;
        contentBase64: string;
      }) => Promise<{ saved: boolean; filePath?: string }>;
    };
  }
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function triggerBrowserDownload(filename: string, bytes: Uint8Array): void {
  if (window.electronAPI?.isDesktop) {
    void window.electronAPI.saveExcelFile({
      filename,
      contentBase64: uint8ToBase64(bytes),
    });
    return;
  }
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function triggerJsonBackupDownload(db: AppDatabase): void {
  const bytes = new TextEncoder().encode(JSON.stringify(db, null, 2));
  const blob = new Blob([bytes], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Respaldo_Alkala_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function App() {
  const [authMode, setAuthMode] = useState<'checking' | 'login' | 'cloud'>('checking');
  const [userEmail, setUserEmail] = useState('');
  const [userRole, setUserRole] = useState<UserRole>('admin');
  const [allowedLocation, setAllowedLocation] = useState<LocationId | 'all'>('all');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);
  const [db, setDb] = useState<AppDatabase>(() => createInitialDatabase());
  const [activeLocation, setActiveLocation] = useState<LocationId>('alcala');
  const [activeTab, setActiveTab] = useState<ModuleTab>('inventario');
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('synced');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [catalogOpen, setCatalogOpen] = useState(false);

  const localStoreRef = useRef(new LocalStore());
  const firebaseSyncRef = useRef<FirebaseSyncService | null>(null);
  const remoteRevRef = useRef(0);
  const smsConfirmRef = useRef<ConfirmationResult | null>(null);
  const dbRef = useRef(db);
  dbRef.current = db;

  const syncPendingToCloud = useCallback(async (targetDb: AppDatabase) => {
    if (!firebaseSyncRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSyncStatus('pending_offline');
      return;
    }

    setSyncStatus('saving');
    setSyncError(null);
    try {
      const res = await firebaseSyncRef.current.pushDatabaseWithBackup(
        targetDb,
        remoteRevRef.current
      );
      if (res.status === 'ok') {
        remoteRevRef.current = targetDb.revision;
        await localStoreRef.current.markSynced(targetDb.revision);
        setSyncStatus('synced');
      } else {
        setSyncError(
          'Se detectó una versión más reciente en la nube. Recarga la página para actualizar.'
        );
        setSyncStatus('pending_offline');
      }
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Error de conexión con Firebase';
      setSyncError(`No se pudo sincronizar con Firebase: ${msg}`);
      setSyncStatus('pending_offline');
    }
  }, []);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    async function boot() {
      const cached = await localStoreRef.current.loadDatabase().catch(() => null);
      if (cached && active) {
        setDb(cached.db);
        if (cached.pendingSync) setSyncStatus('pending_offline');
      }

      if (!isFirebaseConfigured()) {
        if (active) setAuthMode('login');
        return;
      }

      const { auth, db: firestore } = getFirebaseBundle();
      firebaseSyncRef.current = new FirebaseSyncService(
        createFirestoreAdapter(firestore)
      );

      unsubscribe = onAuthStateChanged(auth, async (user) => {
        if (!active) return;
        if (!user) {
          setAuthMode('login');
          return;
        }

        let latestDb = cached?.db ?? dbRef.current;
        try {
          const remoteDb = await firebaseSyncRef.current?.pullDatabase();
          if (remoteDb && active) {
            remoteRevRef.current = remoteDb.revision;
            if (!cached || remoteDb.revision >= cached.db.revision) {
              latestDb = remoteDb;
              setDb(remoteDb);
              await localStoreRef.current.saveLocalDatabase(remoteDb, false);
              setSyncStatus('synced');
            } else if (cached.pendingSync) {
              void syncPendingToCloud(cached.db);
            }
          }
        } catch {
          if (active) setSyncStatus('pending_offline');
        }

        const access = resolveUserAccess(
          user.email,
          user.phoneNumber,
          latestDb.users ?? []
        );

        if (!access.authorized) {
          await signOut(auth).catch(() => null);
          setAuthError('Usuario no autorizado para acceder a Alkalá Xpress.');
          setAuthMode('login');
          return;
        }

        setAuthError(null);
        setAuthInfo(null);
        setUserEmail(user.email ?? user.phoneNumber ?? access.nombre);
        setUserRole(access.role);
        setAllowedLocation(access.locationId);
        if (access.locationId !== 'all') {
          setActiveLocation(access.locationId);
        }
        setAuthMode('cloud');
      });
    }

    void boot();
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [syncPendingToCloud]);

  // Auto-sync queued IndexedDB changes whenever Wi-Fi/internet returns
  useEffect(() => {
    const handleOnline = async () => {
      if (authMode !== 'cloud') return;
      const cached = await localStoreRef.current.loadDatabase().catch(() => null);
      if (cached?.pendingSync) {
        await syncPendingToCloud(cached.db);
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [authMode, syncPendingToCloud]);

  const productsById = useMemo(
    () => Object.fromEntries(db.products.map((p) => [p.id, p])),
    [db.products]
  );

  const persistUpdate = async (nextDb: AppDatabase) => {
    setDb(nextDb);
    await localStoreRef.current.saveLocalDatabase(nextDb, true);
    await syncPendingToCloud(nextDb);
  };

  const activeDraft = db.drafts[activeLocation];

  const updateDraft = (updater: (draft: InventoryCut) => InventoryCut) => {
    if (!activeDraft) return;
    const nextDb: AppDatabase = {
      ...db,
      revision: db.revision + 1,
      updatedAt: new Date().toISOString(),
      drafts: {
        ...db.drafts,
        [activeLocation]: updater(activeDraft),
      },
    };
    void persistUpdate(nextDb);
  };

  const handleUpdateLine = (productId: string, patch: Partial<CutLineItem>) => {
    updateDraft((draft) => ({
      ...draft,
      lines: draft.lines.map((l) =>
        l.productId === productId ? { ...l, ...patch } : l
      ),
    }));
  };

  const handleAddDamaged = (item: DamagedItem) => {
    updateDraft((draft) => {
      const targetLine = draft.lines.find((l) => l.productId === item.productId);
      if (!targetLine) return draft;
      const available =
        targetLine.inicial +
        targetLine.entradas +
        (targetLine.recibido ?? 0) -
        (targetLine.enviado ?? 0);
      if (targetLine.danados + item.cantidad > available) return draft;
      const nextFinal = Math.min(
        targetLine.final,
        available - (targetLine.danados + item.cantidad)
      );
      return {
        ...draft,
        lines: draft.lines.map((l) =>
          l.productId === item.productId
            ? { ...l, danados: l.danados + item.cantidad, final: nextFinal }
            : l
        ),
        mermas: [item, ...draft.mermas],
      };
    });
  };

  const handleRemoveDamaged = (id: string) => {
    updateDraft((draft) => {
      const target = draft.mermas.find((m) => m.id === id);
      if (!target) return draft;
      return {
        ...draft,
        lines: draft.lines.map((l) =>
          l.productId === target.productId
            ? { ...l, danados: Math.max(0, l.danados - target.cantidad) }
            : l
        ),
        mermas: draft.mermas.filter((m) => m.id !== id),
      };
    });
  };

  const handleAddExpense = (item: ExpenseItem) => {
    updateDraft((draft) => ({ ...draft, gastos: [item, ...draft.gastos] }));
  };

  const handleRemoveExpense = (id: string) => {
    updateDraft((draft) => ({
      ...draft,
      gastos: draft.gastos.filter((g) => g.id !== id),
    }));
  };

  const handleCloseCut = async () => {
    const deviceLabel = navigator.userAgent.includes('Android')
      ? 'Celular Android'
      : window.electronAPI?.isDesktop
      ? 'Escritorio Windows'
      : 'Portátil / Web';
    const nextDb = await closeCutAndCarryOver(db, activeLocation, deviceLabel);
    const closedCut = nextDb.closedCuts[0];
    await persistUpdate(nextDb);

    if (closedCut) {
      const summary = calculateCutSummary(closedCut, productsById);
      const buffer = await buildCutWorkbookBuffer(closedCut, summary, productsById);
      const filename = buildCutFilename(
        closedCut.locationId,
        closedCut.closedAt ?? closedCut.openedAt
      );
      triggerBrowserDownload(filename, buffer);
    }
  };

  const handleDownloadCutExcel = async (cut: InventoryCut) => {
    const summary = calculateCutSummary(cut, productsById);
    const buffer = await buildCutWorkbookBuffer(cut, summary, productsById);
    const filename = buildCutFilename(
      cut.locationId,
      cut.closedAt ?? cut.openedAt
    );
    triggerBrowserDownload(filename, buffer);
  };

  const handleSaveProduct = (
    product: Product,
    isNew: boolean,
    initialQty?: number
  ) => {
    const nextDb = applyCatalogChangeToDrafts(
      db,
      product,
      isNew,
      userEmail,
      undefined,
      isNew && initialQty !== undefined
        ? { locationId: activeLocation, qty: initialQty }
        : undefined
    );
    void persistUpdate(nextDb);
  };

  const handleAddAdjustment = (
    closedCutId: string,
    descripcion: string,
    montoDelta: number
  ) => {
    const nextDb = addAdjustmentToDraft(
      db,
      activeLocation,
      closedCutId,
      descripcion,
      montoDelta,
      userEmail
    );
    void persistUpdate(nextDb);
  };

  const handleEmailPasswordLogin = async (email: string, password: string) => {
    setAuthError(null);
    setAuthInfo(null);
    if (!isFirebaseConfigured()) {
      setAuthError('Falta configurar las variables VITE_FIREBASE_* en .env');
      return;
    }
    const { auth } = getFirebaseBundle();
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch {
      setAuthError('Correo o contraseña incorrectos, o demasiados intentos.');
    }
  };

  const handleResetPasswordByEmail = async (email: string) => {
    setAuthError(null);
    setAuthInfo(null);
    if (!email) {
      setAuthError('Escribe primero tu correo en el campo de arriba.');
      return;
    }
    if (!isFirebaseConfigured()) {
      setAuthError('Falta configurar las variables VITE_FIREBASE_* en .env');
      return;
    }
    const { auth } = getFirebaseBundle();
    try {
      await sendPasswordResetEmail(auth, email);
      setAuthInfo('Si el correo existe, recibirás un enlace para restablecer tu clave.');
    } catch {
      setAuthError('No se pudo enviar el correo de recuperación.');
    }
  };

  const handleSendPhoneCode = async (phone: string): Promise<boolean> => {
    setAuthError(null);
    setAuthInfo(null);
    if (!isFirebaseConfigured()) {
      setAuthError('Falta configurar las variables VITE_FIREBASE_* en .env');
      return false;
    }
    const { auth } = getFirebaseBundle();
    try {
      const verifier = new RecaptchaVerifier(auth, 'recaptcha-container', {
        size: 'invisible',
      });
      smsConfirmRef.current = await signInWithPhoneNumber(auth, phone, verifier);
      setAuthInfo('Código SMS enviado a tu celular.');
      return true;
    } catch {
      setAuthError('No se pudo enviar el SMS. Verifica el número (+57...) y el proveedor Teléfono en Firebase.');
      return false;
    }
  };

  const handleConfirmPhoneCode = async (code: string) => {
    setAuthError(null);
    if (!smsConfirmRef.current) {
      setAuthError('Solicita primero un código SMS.');
      return;
    }
    try {
      await smsConfirmRef.current.confirm(code);
    } catch {
      setAuthError('Código SMS incorrecto o expirado.');
    }
  };

  if (authMode === 'checking') {
    return (
      <div className="min-h-screen bg-zinc-950 text-amber-400 flex items-center justify-center text-sm font-semibold">
        Cargando Alkalá Xpress...
      </div>
    );
  }

  if (authMode === 'login') {
    return (
      <LoginScreen
        errorMessage={authError}
        infoMessage={authInfo}
        onEmailPasswordLogin={handleEmailPasswordLogin}
        onResetPasswordByEmail={handleResetPasswordByEmail}
        onSendPhoneCode={handleSendPhoneCode}
        onConfirmPhoneCode={handleConfirmPhoneCode}
      />
    );
  }

  return (
    <AppShell
      activeLocation={activeLocation}
      onLocationChange={setActiveLocation}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      syncStatus={syncStatus}
      userEmail={userEmail}
      userRole={userRole}
      allowedLocation={allowedLocation}
      onOpenCatalog={() => setCatalogOpen(true)}
      onSyncNow={() => void syncPendingToCloud(db)}
      onLogout={async () => {
        if (isFirebaseConfigured()) {
          const { auth } = getFirebaseBundle();
          await signOut(auth).catch(() => null);
        }
        setAuthMode('login');
      }}
    >
      {syncError && (
        <div className="mb-4 rounded-xl bg-rose-950/70 border border-rose-700 px-4 py-2.5 text-xs sm:text-sm text-rose-200">
          {syncError}
        </div>
      )}

      {activeTab === 'inventario' && activeDraft && (
        <InventoryView
          cut={activeDraft}
          products={db.products}
          accounts={db.accounts}
          periodNumber={
            db.closedCuts.filter((c) => c.locationId === activeLocation).length + 1
          }
          closedCuts={db.closedCuts}
          onUpdateLine={handleUpdateLine}
          onUpdateEncargado={(name) =>
            updateDraft((d) => ({ ...d, encargado: name }))
          }
          onDownloadCutExcel={(c) => void handleDownloadCutExcel(c)}
          onAddAdjustment={handleAddAdjustment}
          onCloseInventory={async (closedDate, accountName, pagosCierre) => {
            const draftWithAccount: AppDatabase = {
              ...db,
              drafts: {
                ...db.drafts,
                [activeLocation]: {
                  ...activeDraft,
                  cuentaCierre: accountName,
                  pagosCierre,
                },
              },
            };
            const deviceLabel = navigator.userAgent.includes('Android')
              ? 'Celular Android'
              : window.electronAPI?.isDesktop
              ? 'Escritorio Windows'
              : 'Portátil / Web';
            const nowIso = closedDate
              ? `${closedDate}T23:59:00.000Z`
              : new Date().toISOString();
            const nextDb = await closeCutAndCarryOver(
              draftWithAccount,
              activeLocation,
              deviceLabel,
              nowIso
            );
            const closedCut = nextDb.closedCuts[0];
            await persistUpdate(nextDb);
            if (closedCut) {
              const summary = calculateCutSummary(closedCut, productsById);
              const buffer = await buildCutWorkbookBuffer(
                closedCut,
                summary,
                productsById
              );
              const filename = buildCutFilename(
                closedCut.locationId,
                closedCut.closedAt ?? closedCut.openedAt
              );
              triggerBrowserDownload(filename, buffer);
            }
          }}
        />
      )}

      {activeTab === 'danados_gastos' && activeDraft && (
        <DamagedExpensesView
          cut={activeDraft}
          products={db.products}
          accounts={db.accounts}
          thirdParties={db.thirdParties}
          onAddDamaged={handleAddDamaged}
          onRemoveDamaged={handleRemoveDamaged}
          onAddExpense={handleAddExpense}
          onRemoveExpense={handleRemoveExpense}
        />
      )}

      {activeTab === 'cuadre' && activeDraft && (
        <SettlementView
          cut={activeDraft}
          db={db}
          productsById={productsById}
          onUpdateBaseCaja={(amount) =>
            updateDraft((d) => ({ ...d, baseCaja: amount }))
          }
          onSetTotalCash={(amount) =>
            updateDraft((d) => ({
              ...d,
              entregasEfectivo:
                amount > 0 ? [{ id: 'cash-total', monto: amount }] : [],
            }))
          }
          onSetTotalTransfers={(amount) =>
            updateDraft((d) => ({
              ...d,
              transferencias:
                amount > 0 ? [{ id: 'trf-total', monto: amount }] : [],
            }))
          }
          onCloseCut={() => void handleCloseCut()}
          onDownloadExcel={() => activeDraft && void handleDownloadCutExcel(activeDraft)}
        />
      )}

      {activeTab === 'movimientos' && (
        <MovementsView
          db={db}
          activeLocation={activeLocation}
          onRegisterPurchase={(params) => {
            const nextDb = registerPurchaseWithWeightedAverage(db, {
              ...params,
              deviceLabel: userEmail,
            });
            void persistUpdate(nextDb);
          }}
          onTransferStock={(params) => {
            const nextDb = transferStockBetweenLocations(db, {
              ...params,
              createdBy: userEmail,
            });
            void persistUpdate(nextDb);
          }}
        />
      )}

      {activeTab === 'historial' && (
        <HistoryAuditView
          db={db}
          locationId={activeLocation}
          closedCuts={db.closedCuts}
          productsById={productsById}
          auditLog={db.auditLog}
          onDownloadCutExcel={(c) => void handleDownloadCutExcel(c)}
          onAddAdjustment={handleAddAdjustment}
        />
      )}

      {activeTab === 'admin' && (
        <AdminConfigView
          db={db}
          currentUserRole={userRole}
          activeLocation={activeLocation}
          onCreateUser={async ({ email, password, nombre, role, locationId }) => {
            const uid = await createUserAsAdmin(email, password);
            const newProfile: UserProfile = {
              id: uid,
              email,
              nombre,
              role,
              locationId,
              activo: true,
            };
            const nextDb: AppDatabase = {
              ...db,
              revision: db.revision + 1,
              updatedAt: new Date().toISOString(),
              users: [...(db.users ?? []), newProfile],
            };
            await persistUpdate(nextDb);
          }}
          onToggleUserActive={(userId) => {
            const nextUsers = (db.users ?? []).map((u) =>
              u.id === userId ? { ...u, activo: !u.activo } : u
            );
            void persistUpdate({
              ...db,
              revision: db.revision + 1,
              updatedAt: new Date().toISOString(),
              users: nextUsers,
            });
          }}
          onChangePassword={changeOwnPassword}
          onRegisterPurchase={(params) => {
            const nextDb = registerPurchaseWithWeightedAverage(db, {
              ...params,
              deviceLabel: userEmail,
            });
            void persistUpdate(nextDb);
          }}
          onTransferStock={(params) => {
            const nextDb = transferStockBetweenLocations(db, {
              ...params,
              createdBy: userEmail,
            });
            void persistUpdate(nextDb);
          }}
          onAddThirdParty={(tp) => {
            void persistUpdate({
              ...db,
              revision: db.revision + 1,
              updatedAt: new Date().toISOString(),
              thirdParties: [tp, ...(db.thirdParties ?? [])],
            });
          }}
          onSaveAccount={(acc, isNew) => {
            const current = db.accounts ?? [
              { id: 'acc-caja', nombre: 'Caja', tipo: 'caja' as const, activo: true, saldoInicial: 0 },
              { id: 'acc-nequi', nombre: 'Nequi', tipo: 'banco' as const, activo: true, saldoInicial: 0 },
              { id: 'acc-bancolombia', nombre: 'Bancolombia', tipo: 'banco' as const, activo: true, saldoInicial: 0 },
            ];
            const nextAccounts = isNew
              ? [...current, acc]
              : current.map((a) => (a.id === acc.id ? acc : a));
            void persistUpdate({
              ...db,
              revision: db.revision + 1,
              updatedAt: new Date().toISOString(),
              accounts: nextAccounts,
            });
          }}
          onDeleteAccount={(accountId) => {
            const current = db.accounts ?? [
              { id: 'acc-caja', nombre: 'Caja', tipo: 'caja' as const, activo: true, saldoInicial: 0 },
              { id: 'acc-nequi', nombre: 'Nequi', tipo: 'banco' as const, activo: true, saldoInicial: 0 },
              { id: 'acc-bancolombia', nombre: 'Bancolombia', tipo: 'banco' as const, activo: true, saldoInicial: 0 },
            ];
            void persistUpdate({
              ...db,
              revision: db.revision + 1,
              updatedAt: new Date().toISOString(),
              accounts: current.filter((a) => a.id !== accountId),
            });
          }}
          onDownloadFullBackup={() => triggerJsonBackupDownload(db)}
        />
      )}

      {userRole === 'admin' && (
        <CatalogModal
          isOpen={catalogOpen}
          products={db.products}
          activeLocation={activeLocation}
          onClose={() => setCatalogOpen(false)}
          onSaveProduct={handleSaveProduct}
          onDeleteProduct={(productId) => {
            const usedInClosed = db.closedCuts.some((c) =>
              c.lines.some((l) => l.productId === productId)
            );
            if (usedInClosed) {
              const target = db.products.find((p) => p.id === productId);
              if (target) handleSaveProduct({ ...target, activo: false }, false);
              return;
            }
            const nextDrafts = { ...db.drafts };
            (['alcala', 'muelle_turistico', 'muelle_abajo'] as const).forEach((loc) => {
              const d = nextDrafts[loc];
              if (d) {
                nextDrafts[loc] = {
                  ...d,
                  lines: d.lines.filter((l) => l.productId !== productId),
                };
              }
            });
            void persistUpdate({
              ...db,
              revision: db.revision + 1,
              updatedAt: new Date().toISOString(),
              products: db.products.filter((p) => p.id !== productId),
              drafts: nextDrafts,
            });
          }}
          onReorderProducts={(reordered) => {
            void persistUpdate({
              ...db,
              revision: db.revision + 1,
              updatedAt: new Date().toISOString(),
              products: reordered,
            });
          }}
        />
      )}
    </AppShell>
  );
}
