import React, { useState, useEffect } from 'react';
import { Database, Plus, Trash2, Loader2, CheckCircle2, AlertCircle, Building, MapPin, Tag, Navigation, DollarSign, Globe, Pencil, Check, X, Fuel, Settings2, Car, Leaf, ShieldCheck } from 'lucide-react';
import {
  fetchCatalog,
  addCatalogItem,
  updateCatalogItem,
  deleteCatalogItem,
  CatalogItem,
  getCatalogItems
} from '../services/catalogService';
import { invalidarCatalogo } from './SelectCatalogo';

// Catálogos de datos del vehículo: sus opciones se guardan en MAYÚSCULAS, como los coches
const CATALOGOS_MAYUSCULAS = ['combustibles', 'cambios', 'carrocerias', 'etiquetas', 'companias_seguro'];

interface CatalogConfig {
  key: string;
  title: string;
  description: string;
  icon: any;
}

const CATALOGS: CatalogConfig[] = [
  {
    key: 'sociedades',
    title: 'Sociedades Compradoras',
    description: 'Empresas y sociedades jurídicas bajo las que se formaliza la compra del vehículo.',
    icon: Building
  },
  {
    key: 'tipos_venta',
    title: 'Tipos de Venta',
    description: 'Modalidades de venta al cliente final (Contado, Financiación, etc).',
    icon: DollarSign
  },
  {
    key: 'productos_adicionales_venta',
    title: 'Productos Adicionales (Ventas)',
    description: 'Servicios o productos añadidos en la venta (Care, Seguros, etc).',
    icon: Tag
  },
  {
    key: 'entidades_financieras',
    title: 'Entidades Financieras',
    description: 'Entidades con las que se financia la venta cuando la forma de pago es Financiación Externa.',
    icon: Building
  },
  {
    key: 'nombres_poliza_financiacion',
    title: 'Pólizas de Financiación',
    description: 'Nombres de las pólizas bancarias con las que se financia la compra de coches (DEMO TFS, SABADELL...).',
    icon: Building
  },
  {
    key: 'origenes',
    title: 'Orígenes del Vehículo',
    description: 'Canales y orígenes de procedencia de las compras (ej. Sustitución, Renting, Buyback).',
    icon: Tag
  },
  {
    key: 'tipo_entrada',
    title: 'Tipos de Entrada de Vehículo',
    description: 'Tipos de entrada para el ciclo de compras (ej. Demo/Sponsor, Compra Externa).',
    icon: Tag
  },
  {
    key: 'estados_coche',
    title: 'Estados del Coche',
    description: 'Fases físicas y operativas del coche (Reacondicionamiento, Uso, Entrada, Venta).',
    icon: Database
  },
  {
    key: 'ubicaciones',
    title: 'Ubicaciones y Destinos',
    description: 'Concesionarios, campas y demarcaciones físicas para movimiento y stock.',
    icon: MapPin
  },
  {
    key: 'delegaciones',
    title: 'Concesionarios',
    description: 'Concesionarios y delegaciones oficiales: son las únicas opciones del campo Concesionario de los coches y sirven para asignar usuarios.',
    icon: Building
  },
  {
    key: 'estados_venta',
    title: 'Estados de la Venta',
    description: 'Estados del ciclo comercial del vehículo (Pendiente, Visible en Feed, Reservado, Vendido).',
    icon: DollarSign
  },
  {
    key: 'estados_portales',
    title: 'Estados de Portales',
    description: 'Visibilidad y publicación del vehículo en portales externos (Visible, No Visible).',
    icon: Globe
  },
  {
    key: 'reglas_vencimiento',
    title: 'Reglas de Vencimiento',
    description: 'Tabla maestra de días de plazo según el Origen/Destino del vehículo.',
    icon: Database
  },
  {
    key: 'tipos_iva',
    title: 'Tipos de IVA',
    description: 'Régimen y porcentaje de IVA aplicable al vehículo (ej. IVA 21%, REBU 0%).',
    icon: DollarSign
  },
  {
    key: 'tipos_vo',
    title: 'Tipos de VO',
    description: 'Configura las opciones para Tipo VO (ej. Seminuevo, Ocasión, Demo, Km 0).',
    icon: Tag
  },
  {
    key: 'combustibles',
    title: 'Combustibles',
    description: 'Tipos de combustible del vehículo (ej. GASOLINA, DIÉSEL, HÍBRIDO, ELÉCTRICO).',
    icon: Fuel
  },
  {
    key: 'cambios',
    title: 'Cambios',
    description: 'Tipo de cambio del vehículo (ej. AUTOMÁTICO, MANUAL).',
    icon: Settings2
  },
  {
    key: 'carrocerias',
    title: 'Carrocerías',
    description: 'Tipos de carrocería del vehículo (ej. SUV, BERLINA, COMPACTO).',
    icon: Car
  },
  {
    key: 'etiquetas',
    title: 'Etiquetas Ambientales',
    description: 'Distintivo ambiental de la DGT (0, ECO, C, B, SIN ETIQUETA).',
    icon: Leaf
  },
  {
    key: 'companias_seguro',
    title: 'Compañías de Seguros',
    description: 'Aseguradoras con las que se contratan las pólizas (pestaña Seguros).',
    icon: ShieldCheck
  }
];

export default function CatalogManager() {
  const [activeCatalogKey, setActiveCatalogKey] = useState<string>('sociedades');
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [newItemDays, setNewItemDays] = useState<number | ''>('');
  const [newItemPercentage, setNewItemPercentage] = useState<number | ''>('');
  const [addingLoading, setAddingLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [alert, setAlert] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  // Edición de una opción existente
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDays, setEditDays] = useState<number | ''>('');
  const [editPercentage, setEditPercentage] = useState<number | ''>('');
  const [savingEdit, setSavingEdit] = useState(false);

  const activeConfig = CATALOGS.find(c => c.key === activeCatalogKey) || CATALOGS[0];
  const enMayusculas = CATALOGOS_MAYUSCULAS.includes(activeConfig.key);
  const textoOpcion = (t: string) => enMayusculas ? t.trim().toLocaleUpperCase('es-ES') : t.trim();

  const loadCurrentCatalog = async () => {
    setLoading(true);
    try {
      const data = await getCatalogItems(activeConfig.key);
      setItems(data);
    } catch (err: any) {
      console.error(`Error loading catalog ${activeConfig.key}:`, err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCurrentCatalog();
    setNewItemName('');
    setNewItemDays('');
    setNewItemPercentage('');
    setAlert(null);
    setEditingId(null);
  }, [activeCatalogKey]);

  const startEdit = (item: CatalogItem) => {
    setEditingId(item.id);
    setEditName(item.name);
    setEditDays(item.days ?? '');
    setEditPercentage(item.percentage ?? '');
    setAlert(null);
  };

  const handleSaveEdit = async (item: CatalogItem) => {
    const nombre = textoOpcion(editName);
    if (!nombre) return;
    if (items.some(i => i.id !== item.id && i.name.trim().toLowerCase() === nombre.toLowerCase())) {
      setAlert({ type: 'error', text: `Ya existe "${nombre}" en ${activeConfig.title}.` });
      return;
    }
    setSavingEdit(true);
    setAlert(null);
    try {
      const updated = await updateCatalogItem(
        activeConfig.key,
        item.id,
        nombre,
        activeConfig.key === 'reglas_vencimiento' && editDays !== '' ? Number(editDays) : undefined,
        activeConfig.key === 'tipos_iva' && editPercentage !== '' ? Number(editPercentage) : undefined
      );
      setItems(prev => prev.map(i => i.id === item.id ? { ...i, ...updated, days: updated.days ?? i.days, percentage: updated.percentage ?? i.percentage } : i).sort((a, b) => a.name.localeCompare(b.name)));
      invalidarCatalogo(activeConfig.key);
      setEditingId(null);
      setAlert({
        type: 'success',
        text: item.name === nombre
          ? `"${nombre}" actualizado.`
          : `"${item.name}" cambiado a "${nombre}". Los coches que ya tenían "${item.name}" lo conservan hasta que se editen.`
      });
    } catch (err: any) {
      console.error('Error updating catalog item:', err);
      setAlert({ type: 'error', text: err.message || 'Error al modificar el elemento.' });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = textoOpcion(newItemName);
    if (!trimmed) return;
    setAddingLoading(true);
    setAlert(null);
    try {
      const added = await addCatalogItem(
        activeConfig.key,
        trimmed,
        activeConfig.key === 'reglas_vencimiento' && newItemDays !== '' ? Number(newItemDays) : undefined,
        activeConfig.key === 'tipos_iva' && newItemPercentage !== '' ? Number(newItemPercentage) : (activeConfig.key === 'tipos_iva' ? 0 : undefined)
      );
      setItems(prev => [...prev, added].sort((a, b) => a.name.localeCompare(b.name)));
      invalidarCatalogo(activeConfig.key);
      setNewItemName('');
      setNewItemDays('');
      setNewItemPercentage('');
      setAlert({ type: 'success', text: `"${trimmed}" añadido correctamente a ${activeConfig.title}.` });
    } catch (err: any) {
      console.error('Error adding catalog item:', err);
      setAlert({ type: 'error', text: err.message || 'Error al añadir el elemento.' });
    } finally {
      setAddingLoading(false);
    }
  };

  const handleDeleteItem = async (id: string, name: string) => {
    if (items.length <= 1) {
      setAlert({ type: 'error', text: 'El catálogo debe contener al menos un elemento.' });
      return;
    }
    setDeletingId(id);
    setAlert(null);
    try {
      await deleteCatalogItem(activeConfig.key, id);
      setItems(prev => prev.filter(item => item.id !== id));
      invalidarCatalogo(activeConfig.key);
      setAlert({ type: 'success', text: `"${name}" eliminado del catálogo.` });
    } catch (err: any) {
      console.error('Error deleting catalog item:', err);
      setAlert({ type: 'error', text: err.message || 'Error al eliminar el elemento.' });
    } finally {
      setDeletingId(null);
    }
  };

  const IconComponent = activeConfig.icon;

  return (
    <section className="bg-white rounded-2xl border border-gray-100 p-6 shadow-sm mt-8">
      <div className="flex items-center gap-3 text-toyota-red mb-6">
        <div className="w-10 h-10 bg-red-50 rounded-xl flex items-center justify-center">
          <Database size={22} />
        </div>
        <div>
          <h2 className="font-bold text-gray-900 leading-tight">Catálogos y Listas Desplegables</h2>
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
            Personaliza las opciones de Compras, Stock y Logística
          </p>
        </div>
      </div>

      {/* Catalog Selector Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gray-150 pb-4 mb-6">
        {CATALOGS.map(cat => {
          const CatIcon = cat.icon;
          const isActive = activeCatalogKey === cat.key;
          return (
            <button
              key={cat.key}
              type="button"
              onClick={() => setActiveCatalogKey(cat.key)}
              className={`px-3.5 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center gap-2 ${
                isActive
                  ? 'bg-toyota-red text-white shadow-md shadow-red-100'
                  : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
              }`}
            >
              <CatIcon size={14} />
              {cat.title}
            </button>
          );
        })}
      </div>

      {/* Alert banner */}
      {alert && (
        <div className={`p-3 mb-4 rounded-xl text-xs font-bold flex items-center gap-2 ${
          alert.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-red-50 text-red-800 border border-red-200'
        }`}>
          {alert.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{alert.text}</span>
        </div>
      )}

      {/* Active Catalog Description & Add Form */}
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gray-50 p-4 rounded-xl border border-gray-100">
          <div>
            <h4 className="text-xs font-black uppercase tracking-wider text-gray-800 flex items-center gap-1.5">
              <IconComponent size={15} className="text-toyota-red" />
              {activeConfig.title}
            </h4>
            <p className="text-xs text-gray-500 mt-0.5">{activeConfig.description}</p>
          </div>

          <form onSubmit={handleAddItem} className="flex gap-2 w-full sm:w-auto">
            <input
              type="text"
              placeholder={`Nueva opción para ${activeConfig.title.toLowerCase()}...`}
              value={newItemName}
              onChange={e => setNewItemName(e.target.value)}
              className={`input-field py-1.5 text-xs font-bold w-full sm:w-64 bg-white ${enMayusculas ? 'uppercase' : ''}`}
            />
            {activeConfig.key === 'reglas_vencimiento' && (
              <input
                type="number"
                placeholder="Días"
                value={newItemDays}
                onChange={e => setNewItemDays(e.target.value ? Number(e.target.value) : '')}
                className="input-field py-1.5 text-xs font-bold w-24 bg-white"
                required
              />
            )}
            {activeConfig.key === 'tipos_iva' && (
              <input
                type="number"
                step="any"
                placeholder="% IVA (ej. 21)"
                value={newItemPercentage}
                onChange={e => setNewItemPercentage(e.target.value ? Number(e.target.value) : (e.target.value === '0' ? 0 : ''))}
                className="input-field py-1.5 text-xs font-bold w-28 bg-white"
                required
              />
            )}
            <button
              type="submit"
              disabled={addingLoading || !newItemName.trim() || (activeConfig.key === 'reglas_vencimiento' && newItemDays === '') || (activeConfig.key === 'tipos_iva' && newItemPercentage === '')}
              className="btn-primary !py-1.5 !px-4 text-xs font-bold flex items-center gap-1.5 shrink-0"
            >
              {addingLoading ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
              Añadir
            </button>
          </form>
        </div>

        {/* Catalog Items Grid */}
        {loading ? (
          <div className="flex items-center justify-center py-10 text-gray-400 gap-2">
            <Loader2 className="animate-spin text-toyota-red" size={20} />
            <span className="text-xs font-medium">Cargando opciones...</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {items.map(item => editingId === item.id ? (
              <form
                key={item.id}
                onSubmit={e => { e.preventDefault(); handleSaveEdit(item); }}
                className="flex flex-col gap-2 p-3 bg-white rounded-xl border-2 border-toyota-red/40 shadow-2xs"
              >
                <input
                  autoFocus
                  value={editName}
                  onChange={e => setEditName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Escape') setEditingId(null); }}
                  className={`input-field py-1 text-xs font-bold bg-white ${enMayusculas ? 'uppercase' : ''}`}
                />
                {activeConfig.key === 'reglas_vencimiento' && (
                  <input type="number" placeholder="Días" value={editDays}
                    onChange={e => setEditDays(e.target.value ? Number(e.target.value) : '')}
                    className="input-field py-1 text-xs font-bold bg-white" />
                )}
                {activeConfig.key === 'tipos_iva' && (
                  <input type="number" step="any" placeholder="% IVA" value={editPercentage}
                    onChange={e => setEditPercentage(e.target.value ? Number(e.target.value) : (e.target.value === '0' ? 0 : ''))}
                    className="input-field py-1 text-xs font-bold bg-white" />
                )}
                <div className="flex justify-end gap-1">
                  <button type="button" onClick={() => setEditingId(null)} className="p-1 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg" title="Cancelar">
                    <X size={14} />
                  </button>
                  <button type="submit" disabled={savingEdit || !editName.trim()} className="p-1 text-emerald-600 hover:bg-emerald-50 rounded-lg disabled:opacity-40" title="Guardar">
                    {savingEdit ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                  </button>
                </div>
              </form>
            ) : (
              <div
                key={item.id}
                className="flex items-center justify-between p-3 bg-white rounded-xl border border-gray-200 hover:border-gray-300 transition-all shadow-2xs"
              >
                <div className="flex flex-col overflow-hidden">
                  <span className="text-xs font-bold text-gray-800 truncate pr-2">{item.name}</span>
                  {activeConfig.key === 'reglas_vencimiento' && item.days !== undefined && (
                    <span className="text-[10px] text-gray-500 font-medium">Plazo: {item.days} días</span>
                  )}
                  {activeConfig.key === 'tipos_iva' && item.percentage !== undefined && (
                    <span className="text-[10px] text-emerald-600 font-bold">Tipo: {item.percentage}%</span>
                  )}
                </div>
                <div className="flex items-center shrink-0">
                <button
                  type="button"
                  onClick={() => startEdit(item)}
                  disabled={editingId !== null}
                  className="p-1 text-gray-400 hover:text-gray-800 hover:bg-gray-100 rounded-lg transition-colors shrink-0 disabled:opacity-40"
                  title="Modificar opción"
                >
                  <Pencil size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteItem(item.id, item.name)}
                  disabled={deletingId === item.id}
                  className="p-1 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors shrink-0"
                  title="Eliminar opción"
                >
                  {deletingId === item.id ? <Loader2 size={14} className="animate-spin text-red-600" /> : <Trash2 size={14} />}
                </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
