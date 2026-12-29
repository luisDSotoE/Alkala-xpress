import { z } from 'zod';
import { sanitizeText } from './sanitizer';

const cleanString = (maxLen = 140) =>
  z
    .string()
    .transform(sanitizeText)
    .pipe(z.string().min(1, 'Campo requerido').max(maxLen));

const optionalCleanString = (maxLen = 240) =>
  z
    .string()
    .transform(sanitizeText)
    .pipe(z.string().max(maxLen))
    .optional();

export const LocationIdSchema = z.enum([
  'alcala',
  'muelle_turistico',
  'muelle_abajo',
]);

export const ProductCategorySchema = z
  .enum(['cervezas', 'refajos', 'gaseosas_aguas', 'mecatos', 'licores', 'tragos', 'sodas', 'otros'])
  .transform((val) => {
    if (val === 'tragos') return 'licores';
    if (val === 'sodas') return 'gaseosas_aguas';
    if (val === 'otros') return 'mecatos';
    return val;
  });

export const ExpenseTypeSchema = z.enum(['turno', 'administrativo', 'personal']);

export const DamageReasonSchema = z.enum([
  'explotada_frio',
  'pico_partido',
  'sin_gas',
  'vencido',
  'otro',
]);

const nonNegativeNumber = z.number().finite().min(0);
const nonNegativeInt = z.number().int().min(0);

export const ProductSchema = z.object({
  id: cleanString(64),
  nombre: cleanString(120),
  categoria: ProductCategorySchema,
  costoCompra: nonNegativeNumber,
  preciosPorLocal: z.object({
    alcala: nonNegativeNumber,
    muelle_turistico: nonNegativeNumber,
    muelle_abajo: nonNegativeNumber,
  }),
  activo: z.boolean(),
  sedesActivas: z
    .object({
      alcala: z.boolean(),
      muelle_turistico: z.boolean(),
      muelle_abajo: z.boolean(),
    })
    .optional(),
  orden: z.number().int().min(0).optional(),
});

export const UserRoleSchema = z.enum([
  'admin',
  'cajero',
  'mesero',
  'bartender',
  'bodega',
]);

export const UserProfileSchema = z.object({
  id: cleanString(64),
  email: z.string().email().max(120),
  nombre: cleanString(80),
  role: UserRoleSchema,
  locationId: z.union([LocationIdSchema, z.literal('all')]),
  activo: z.boolean(),
});

export const ThirdPartySchema = z.object({
  id: cleanString(64),
  nombre: cleanString(120),
  tipo: z.enum(['proveedor', 'cliente', 'empleado']),
  documento: optionalCleanString(40),
  telefono: optionalCleanString(30),
});

export const StockTransferSchema = z.object({
  id: cleanString(64),
  fromLocation: LocationIdSchema,
  toLocation: LocationIdSchema,
  productId: cleanString(64),
  cantidad: z.number().int().min(1),
  createdAt: cleanString(40),
  createdBy: cleanString(80),
});

export const PurchaseRecordSchema = z.object({
  id: cleanString(64),
  locationId: LocationIdSchema,
  productId: cleanString(64),
  supplierName: cleanString(120),
  cantidad: z.number().int().min(1),
  costoUnitario: nonNegativeNumber,
  cuentaPago: cleanString(80),
  createdAt: cleanString(40),
});

export const CutLineItemSchema = z
  .object({
    productId: cleanString(64),
    inicial: nonNegativeInt,
    entradas: nonNegativeInt,
    entradas2: nonNegativeInt.optional(),
    entradas3: nonNegativeInt.optional(),
    entradas4: nonNegativeInt.optional(),
    entradas5: nonNegativeInt.optional(),
    entradas6: nonNegativeInt.optional(),
    extraEntries: z.record(cleanString(40), nonNegativeInt).optional(),
    entryMeta: z
      .array(
        z.object({
          id: cleanString(40),
          date: cleanString(20),
        })
      )
      .max(31)
      .optional(),
    recibido: nonNegativeInt.optional(),
    enviado: nonNegativeInt.optional(),
    danados: nonNegativeInt,
    final: nonNegativeInt,
    contado: z.boolean().optional(),
  })
  .superRefine((line, ctx) => {
    const extraSum = Object.values(line.extraEntries ?? {}).reduce(
      (s, v) => s + v,
      0
    );
    const available =
      line.inicial +
      line.entradas +
      (line.entradas2 ?? 0) +
      (line.entradas3 ?? 0) +
      (line.entradas4 ?? 0) +
      (line.entradas5 ?? 0) +
      (line.entradas6 ?? 0) +
      extraSum +
      (line.recibido ?? 0) -
      (line.enviado ?? 0);
    if (line.danados > available) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Las unidades dañadas no pueden superar el stock disponible.',
        path: ['danados'],
      });
    }
    if (line.final > available - line.danados) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'El inventario final no puede superar las unidades disponibles menos las dañadas.',
        path: ['final'],
      });
    }
  });

export const CashDeliverySchema = z.object({
  id: cleanString(64),
  monto: nonNegativeNumber,
  nota: optionalCleanString(180),
  fechaIso: optionalCleanString(40),
});

export const TransferItemSchema = z.object({
  id: cleanString(64),
  monto: nonNegativeNumber,
  nota: optionalCleanString(180),
  fechaIso: optionalCleanString(40),
});

export const PaymentAccountSchema = z.object({
  id: cleanString(64),
  nombre: cleanString(80),
  tipo: z.enum(['caja', 'banco']),
  activo: z.boolean(),
  saldoInicial: nonNegativeNumber.optional(),
});

export const ExpenseItemSchema = z.object({
  id: cleanString(64),
  concepto: cleanString(160),
  monto: nonNegativeNumber,
  tipo: ExpenseTypeSchema,
  cuentaNombre: optionalCleanString(80),
  pagadoA: optionalCleanString(120),
  observaciones: optionalCleanString(240),
});

export const DamagedItemSchema = z.object({
  id: cleanString(64),
  productId: cleanString(64),
  cantidad: z.number().int().min(1),
  motivo: DamageReasonSchema,
  nota: optionalCleanString(180),
});

export const AdjustmentRecordSchema = z.object({
  id: cleanString(64),
  closedCutId: cleanString(64),
  descripcion: cleanString(240),
  montoDelta: z.number().finite(),
  createdAt: cleanString(40),
  deviceLabel: cleanString(80),
});

export const InventoryCutSchema = z.object({
  id: cleanString(64),
  locationId: LocationIdSchema,
  status: z.enum(['draft', 'closed']),
  openedAt: cleanString(40),
  closedAt: optionalCleanString(40),
  deviceLabel: optionalCleanString(80),
  encargado: optionalCleanString(80),
  cuentaCierre: optionalCleanString(80),
  pagosCierre: z
    .array(
      z.object({
        cuentaNombre: cleanString(80),
        monto: nonNegativeNumber,
      })
    )
    .max(20)
    .optional(),
  integrityHash: optionalCleanString(128),
  baseCaja: nonNegativeNumber,
  aguaLicor: nonNegativeNumber.optional(),
  fiao: nonNegativeNumber.optional(),
  danosMonto: nonNegativeNumber.optional(),
  entryColumns: z
    .array(
      z.object({
        id: cleanString(40),
        date: cleanString(20),
      })
    )
    .max(31)
    .optional(),
  lines: z.array(CutLineItemSchema).max(1000),
  entregasEfectivo: z.array(CashDeliverySchema).max(500),
  transferencias: z.array(TransferItemSchema).max(500),
  gastos: z.array(ExpenseItemSchema).max(500),
  mermas: z.array(DamagedItemSchema).max(500),
  ajustes: z.array(AdjustmentRecordSchema).max(200),
  priceSnapshot: z
    .record(
      z.string(),
      z.object({
        costoCompra: nonNegativeNumber,
        precioVenta: nonNegativeNumber,
      })
    )
    .optional(),
});

export const AuditLogEntrySchema = z.object({
  id: cleanString(64),
  timestamp: cleanString(40),
  locationId: LocationIdSchema.optional(),
  action: z.enum([
    'CUT_CLOSED',
    'CATALOG_CREATED',
    'CATALOG_UPDATED',
    'ADJUSTMENT_ADDED',
    'BACKUP_RESTORED',
  ]),
  entityId: cleanString(64),
  summary: cleanString(300),
  deviceLabel: cleanString(80),
});

export const AppDatabaseSchema = z.object({
  version: z.number().int().min(1),
  revision: z.number().int().min(0),
  updatedAt: cleanString(40),
  products: z.array(ProductSchema).max(2000),
  drafts: z.object({
    alcala: InventoryCutSchema.nullable(),
    muelle_turistico: InventoryCutSchema.nullable(),
    muelle_abajo: InventoryCutSchema.nullable(),
  }),
  closedCuts: z.array(InventoryCutSchema).max(5000),
  auditLog: z.array(AuditLogEntrySchema).max(10000),
  users: z.array(UserProfileSchema).max(100).optional(),
  accounts: z.array(PaymentAccountSchema).max(50).optional(),
  thirdParties: z.array(ThirdPartySchema).max(500).optional(),
  transfers: z.array(StockTransferSchema).max(2000).optional(),
  purchases: z.array(PurchaseRecordSchema).max(5000).optional(),
});
