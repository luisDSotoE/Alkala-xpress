export type LocationId = 'alcala' | 'muelle_turistico' | 'muelle_abajo';

export type ProductCategory =
  | 'cervezas'
  | 'refajos'
  | 'gaseosas_aguas'
  | 'mecatos'
  | 'licores';

export type ExpenseType = 'turno' | 'administrativo' | 'personal';

export type DamageReason =
  | 'explotada_frio'
  | 'pico_partido'
  | 'sin_gas'
  | 'vencido'
  | 'otro';

export interface Product {
  id: string;
  nombre: string;
  categoria: ProductCategory;
  costoCompra: number;
  preciosPorLocal: Record<LocationId, number>;
  activo: boolean;
  sedesActivas?: Record<LocationId, boolean>;
  orden?: number;
}

export type UserRole = 'admin' | 'cajero' | 'mesero' | 'bartender' | 'bodega';

export interface UserProfile {
  id: string;
  email: string;
  nombre: string;
  role: UserRole;
  locationId: LocationId | 'all';
  activo: boolean;
}

export interface ThirdParty {
  id: string;
  nombre: string;
  tipo: 'proveedor' | 'cliente' | 'empleado';
  documento?: string;
  telefono?: string;
}

export interface StockTransfer {
  id: string;
  fromLocation: LocationId;
  toLocation: LocationId;
  productId: string;
  cantidad: number;
  createdAt: string;
  createdBy: string;
}

export interface PurchaseRecord {
  id: string;
  locationId: LocationId;
  productId: string;
  supplierName: string;
  cantidad: number;
  costoUnitario: number;
  cuentaPago: string;
  createdAt: string;
}

export interface CutLineItem {
  productId: string;
  inicial: number;
  entradas: number;
  entradas2?: number;
  entradas3?: number;
  entradas4?: number;
  entradas5?: number;
  entradas6?: number;
  extraEntries?: Record<string, number>;
  entryMeta?: Array<{ id: string; date: string }>;
  recibido?: number;
  enviado?: number;
  danados: number;
  final: number;
  contado?: boolean;
}

export interface CashDelivery {
  id: string;
  monto: number;
  nota?: string;
  fechaIso?: string;
}

export interface TransferItem {
  id: string;
  monto: number;
  nota?: string;
  fechaIso?: string;
}

export interface PaymentAccount {
  id: string;
  nombre: string;
  tipo: 'caja' | 'banco';
  activo: boolean;
  saldoInicial?: number;
}

export interface ExpenseItem {
  id: string;
  concepto: string;
  monto: number;
  tipo: ExpenseType;
  cuentaNombre?: string;
  pagadoA?: string;
  observaciones?: string;
}

export interface DamagedItem {
  id: string;
  productId: string;
  cantidad: number;
  motivo: DamageReason;
  nota?: string;
}

export interface AdjustmentRecord {
  id: string;
  closedCutId: string;
  descripcion: string;
  montoDelta: number;
  createdAt: string;
  deviceLabel: string;
}

export interface ProductPriceSnapshot {
  costoCompra: number;
  precioVenta: number;
}

export interface InventoryCut {
  id: string;
  locationId: LocationId;
  status: 'draft' | 'closed';
  openedAt: string;
  closedAt?: string;
  deviceLabel?: string;
  encargado?: string;
  cuentaCierre?: string;
  pagosCierre?: { cuentaNombre: string; monto: number }[];
  integrityHash?: string;
  baseCaja: number;
  aguaLicor?: number;
  fiao?: number;
  danosMonto?: number;
  entryColumns?: Array<{ id: string; date: string }>;
  lines: CutLineItem[];
  entregasEfectivo: CashDelivery[];
  transferencias: TransferItem[];
  gastos: ExpenseItem[];
  mermas: DamagedItem[];
  ajustes: AdjustmentRecord[];
  priceSnapshot?: Record<string, ProductPriceSnapshot>;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  locationId?: LocationId;
  action:
    | 'CUT_CLOSED'
    | 'CATALOG_CREATED'
    | 'CATALOG_UPDATED'
    | 'ADJUSTMENT_ADDED'
    | 'BACKUP_RESTORED';
  entityId: string;
  summary: string;
  deviceLabel: string;
}

export interface AppDatabase {
  version: number;
  revision: number;
  updatedAt: string;
  products: Product[];
  drafts: Record<LocationId, InventoryCut | null>;
  closedCuts: InventoryCut[];
  auditLog: AuditLogEntry[];
  users?: UserProfile[];
  accounts?: PaymentAccount[];
  thirdParties?: ThirdParty[];
  transfers?: StockTransfer[];
  purchases?: PurchaseRecord[];
}
