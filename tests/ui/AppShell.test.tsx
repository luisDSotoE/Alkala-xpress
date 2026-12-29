import '@testing-library/jest-dom/vitest';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AppShell, type ModuleTab } from '../../src/components/AppShell';
import { CatalogModal } from '../../src/components/CatalogModal';
import { AdminConfigView } from '../../src/views/AdminConfigView';
import { createInitialDatabase } from '../../src/services/localStore';

describe('AppShell & CatalogModal', () => {
  it('switches_theme_classes_when_changing_between_3_locations', () => {
    const onLocationChange = vi.fn();
    const { rerender } = render(
      <AppShell
        activeLocation="alcala"
        onLocationChange={onLocationChange}
        activeTab="inventario"
        onTabChange={vi.fn()}
        syncStatus="synced"
        userEmail="dueno@alkala.com"
        onOpenCatalog={vi.fn()}
        onLogout={vi.fn()}
      >
        <div>Contenido</div>
      </AppShell>
    );

    const header = screen.getByTestId('location-banner');
    expect(header.className).toContain('border-amber-500');

    fireEvent.click(screen.getByRole('button', { name: /Muelle Turístico/i }));
    expect(onLocationChange).toHaveBeenCalledWith('muelle_turistico');

    rerender(
      <AppShell
        activeLocation="muelle_turistico"
        onLocationChange={onLocationChange}
        activeTab={'inventario' as ModuleTab}
        onTabChange={vi.fn()}
        syncStatus="pending_offline"
        userEmail="dueno@alkala.com"
        onOpenCatalog={vi.fn()}
        onLogout={vi.fn()}
      >
        <div>Contenido</div>
      </AppShell>
    );

    expect(screen.getByTestId('location-banner').className).toContain('border-sky-400');
    expect(screen.getByText(/Pendiente por sincronizar/i)).toBeInTheDocument();
  });

  it('displays_sync_status_badge_and_brand_logo', () => {
    render(
      <AppShell
        activeLocation="muelle_abajo"
        onLocationChange={vi.fn()}
        activeTab="admin"
        onTabChange={vi.fn()}
        syncStatus="synced"
        userEmail="dueno@alkala.com"
        onOpenCatalog={vi.fn()}
        onLogout={vi.fn()}
      >
        <div>Contenido</div>
      </AppShell>
    );

    expect(screen.getByTestId('location-banner').className).toContain('border-emerald-400');
    expect(screen.getByAltText(/Alkalá Xpress/i)).toBeInTheDocument();
    expect(screen.getByText(/Sincronizado en la Nube/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /1\. Inventario/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /2\. Productos/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /3\. Administración/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Dañados y Gastos/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Estado de resultados/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Compras y Traslados/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Historial y Auditoría/i })).not.toBeInTheDocument();
  });

  it('admin_view_shows_only_password_and_users_without_accounts_or_third_parties', () => {
    const db = createInitialDatabase();
    render(
      <AdminConfigView
        db={db}
        currentUserRole="admin"
        activeLocation="alcala"
        onCreateUser={vi.fn()}
        onToggleUserActive={vi.fn()}
        onChangePassword={vi.fn()}
      />
    );

    expect(screen.queryByText(/Resumen y Gráficas/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Resumen General de los 3 Locales/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Estadísticas por Fechas/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Proveedores y Personal/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Directorio de Proveedores, Empleados y Clientes/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Cuentas y Bancos/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Cambiar Mi Contraseña/i)).toBeInTheDocument();
    expect(screen.getByText(/Crear Nuevo Usuario/i)).toBeInTheDocument();
  });

  it('catalog_modal_creates_product_by_name_without_image_fields', () => {
    const onSave = vi.fn();
    render(
      <CatalogModal
        isOpen={true}
        products={[]}
        onClose={vi.fn()}
        onSaveProduct={onSave}
      />
    );

    expect(screen.queryByLabelText(/imagen|foto/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/Ej: Águila Light 330ml/i), {
      target: { value: 'Club Colombia Dorada' },
    });
    fireEvent.change(screen.getByLabelText(/Costo unitario/i), {
      target: { value: '2800' },
    });
    fireEvent.change(screen.getByLabelText(/Precio Alkalá/i), {
      target: { value: '5500' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Agregar Producto/i }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0].nombre).toBe('Club Colombia Dorada');
    expect(onSave.mock.calls[0][0].costoCompra).toBe(2800);
    expect(onSave.mock.calls[0][0].preciosPorLocal.alcala).toBe(5500);
  });
});
