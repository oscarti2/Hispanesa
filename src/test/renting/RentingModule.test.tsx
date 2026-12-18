import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import RentingModule from '../../components/RentingModule';
import { exportarExcel } from '../../lib/exportarExcel';
import { rentingApi } from '../../services/rentingApi';
import { OfertaRentingGuardada } from '../../lib/rentingOfertas';

vi.mock('../../services/rentingApi', () => ({
  rentingApi: { listar: vi.fn(), sincronizar: vi.fn(), subirFichero: vi.fn() },
}));
vi.mock('../../lib/exportarExcel', () => ({ exportarExcel: vi.fn() }));

const oferta = (id: string, extra: Partial<OfertaRentingGuardada> = {}): OfertaRentingGuardada => ({
  id, matricula: id, bastidor: `VIN${id}`, marca: 'AUDI', modelo: 'Q2', version: 'Advanced 30 TDI', color: 'BLANCO',
  fecha_matriculacion: '2020-12-23', anio: '2020', km: 77840, combustible: 'Diesel', potencia_cv: 116, potencia_kw: 85, cilindrada_cc: 1598,
  caja_cambios: 'automática', segmento: 'JG TODOTERRENO', codigo_jato: '792322420200801', pvp: 20390, precio_final: 18900, enlace: 'https://online.ald-automotive.es/ficha/x', proveedor: 'Ayvens',
  cuotas: [{ meses: 12, km_anio: 10000, cuota: 423 }, { meses: 24, km_anio: 10000, cuota: 382 }],
  estado: 'activo',
  fotos: [{ label: 'Frontal', url: 'https://online.ayvens.es/frontal.jpg' }, { label: 'Diagonal Delantera Derecha', url: 'https://online.ayvens.es/diag.jpg' }, { label: 'Trasera', url: 'https://online.ayvens.es/trasera.jpg' }],
  ...extra,
});

const A = oferta('1111AAA');
const B = oferta('2222BBB', { marca: 'SEAT', modelo: 'Ibiza', version: 'FR 1.0 TSI', combustible: 'Gasolina', km: 12000, pvp: 15000, precio_final: 13990, fotos: [],
  cuotas: [{ meses: 12, km_anio: 10000, cuota: 250 }, { meses: 12, km_anio: 15000, cuota: 270.5 }] });
const C = oferta('3333CCC', { marca: 'KIA', modelo: 'Ceed', version: 'Drive', combustible: 'Gasolina', km: null, cuotas: [], pvp: null, precio_final: null, fotos: [] });

const respuesta = (ofertas = [A, B, C], estado: any = { actualizado: '2026-11-16T10:00:00Z', fichero: 'Stock 2d.csv', aplicada: true }) => ({ ofertas, retiradas: 2, estado });

describe('Ventana de Renting', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    (rentingApi.listar as any).mockResolvedValue(respuesta());
  });
  afterEach(() => cleanup());

  const tarjetas = () => screen.getAllByTestId(/^renting-card-/).map((t) => t.getAttribute('data-testid'));

  it('enseña una tarjeta por coche con su foto, sus datos y la cuota de la combinación más habitual', async () => {
    render(<RentingModule />);
    const a = await screen.findByTestId('renting-card-1111AAA');
    expect(within(a).getByText('AUDI Q2 - Advanced 30 TDI')).toBeInTheDocument();
    expect(within(a).getByText('77.840 km')).toBeInTheDocument();
    expect(within(a).getByText('423 €')).toBeInTheDocument();
    expect(within(a).getByText('12 meses · 10.000 km/año')).toBeInTheDocument();
    // la portada es la diagonal delantera derecha
    expect(within(a).getByRole('img')).toHaveAttribute('src', 'https://online.ayvens.es/diag.jpg');
    expect(within(screen.getByTestId('renting-card-2222BBB')).getByText('250 €')).toBeInTheDocument();
    expect(within(screen.getByTestId('renting-card-2222BBB')).getByText('Sin foto')).toBeInTheDocument();
    expect(within(screen.getByTestId('renting-card-3333CCC')).getByText('Sin cuota para esta combinación')).toBeInTheDocument();
    expect(screen.getByText(/Última carga:/)).toBeInTheDocument();
    expect(screen.getByText(/Stock 2d.csv/)).toBeInTheDocument();
    expect(screen.getByText('Combinaciones de cuota')).not.toHaveClass('truncate');
  });

  it('cambiar la combinación de "Ver cuota de" cambia la cuota que se ve en todas las tarjetas', async () => {
    render(<RentingModule />);
    await screen.findByTestId('renting-card-1111AAA');
    fireEvent.change(screen.getByLabelText('Ver cuota de'), { target: { value: '24-10000' } });
    expect(within(screen.getByTestId('renting-card-1111AAA')).getByText('382 €')).toBeInTheDocument();
    expect(within(screen.getByTestId('renting-card-2222BBB')).getByText('Sin cuota para esta combinación')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Ver cuota de'), { target: { value: '12-15000' } });
    expect(within(screen.getByTestId('renting-card-2222BBB')).getByText('270,5 €')).toBeInTheDocument();
  });

  it('el desplegable ofrece todas las combinaciones que traen los coches', async () => {
    render(<RentingModule />);
    await screen.findByTestId('renting-card-1111AAA');
    const opciones = within(screen.getByLabelText('Ver cuota de')).getAllByRole('option').map((o) => o.textContent);
    expect(opciones).toEqual(['12 meses · 10.000 km/año', '12 meses · 15.000 km/año', '24 meses · 10.000 km/año']);
  });

  it('los contadores de arriba son dinámicos con la selección y no hay contador dentro de los filtros', async () => {
    render(<RentingModule />);
    await screen.findByTestId('renting-card-1111AAA');

    // No existe el contador dentro del panel de filtros
    expect(screen.queryByTestId('renting-contador')).not.toBeInTheDocument();

    const kpiValor = (titulo: string) => {
      const label = screen.getByText(titulo);
      return label.parentElement?.querySelector('p:last-child')?.textContent;
    };

    expect(kpiValor('Ofertas activas')).toBe('3');
    expect(kpiValor('Marcas')).toBe('3');
    expect(kpiValor('Combinaciones de cuota')).toBe('3');
    expect(kpiValor('Retiradas en total')).toBe('2');

    // Al buscar "ibiza" solo queda 1 coche (SEAT Ibiza, con 2 combinaciones de cuota)
    fireEvent.change(screen.getByTestId('renting-filtro-texto'), { target: { value: 'ibiza' } });
    expect(tarjetas()).toEqual(['renting-card-2222BBB']);
    expect(kpiValor('Ofertas activas')).toBe('1');
    expect(kpiValor('Marcas')).toBe('1');
    expect(kpiValor('Combinaciones de cuota')).toBe('2');

    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    expect(tarjetas()).toHaveLength(3);
    expect(kpiValor('Ofertas activas')).toBe('3');
    expect(kpiValor('Marcas')).toBe('3');
    expect(kpiValor('Combinaciones de cuota')).toBe('3');
  });

  it('filtra por marca, combustible, kilómetros y cuota máxima de la combinación elegida', async () => {
    render(<RentingModule />);
    await screen.findByTestId('renting-card-1111AAA');
    fireEvent.change(screen.getByLabelText('Marca'), { target: { value: 'AUDI' } });
    expect(tarjetas()).toEqual(['renting-card-1111AAA']);
    fireEvent.change(screen.getByLabelText('Marca'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Combustible'), { target: { value: 'Gasolina' } });
    expect(tarjetas().sort()).toEqual(['renting-card-2222BBB', 'renting-card-3333CCC']);
    fireEvent.change(screen.getByLabelText('Combustible'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Km máximos'), { target: { value: '20000' } });
    expect(tarjetas()).toEqual(['renting-card-2222BBB']);
    fireEvent.change(screen.getByLabelText('Km máximos'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Cuota máxima'), { target: { value: '300' } });
    expect(tarjetas()).toEqual(['renting-card-2222BBB']);
  });

  it('muestra un aviso si ningún coche cumple los filtros', async () => {
    render(<RentingModule />);
    await screen.findByTestId('renting-card-1111AAA');
    fireEvent.change(screen.getByTestId('renting-filtro-texto'), { target: { value: 'ferrari' } });
    expect(screen.getByTestId('renting-sin-resultados')).toBeInTheDocument();
  });

  it('ordena por cuota con los coches sin cuota al final', async () => {
    render(<RentingModule />);
    await screen.findByTestId('renting-card-1111AAA');
    expect(tarjetas()).toEqual(['renting-card-1111AAA', 'renting-card-3333CCC', 'renting-card-2222BBB']); // marca
    fireEvent.change(screen.getByLabelText('Ordenar por'), { target: { value: 'cuota_asc' } });
    expect(tarjetas()).toEqual(['renting-card-2222BBB', 'renting-card-1111AAA', 'renting-card-3333CCC']);
    fireEvent.change(screen.getByLabelText('Ordenar por'), { target: { value: 'cuota_desc' } });
    expect(tarjetas()).toEqual(['renting-card-1111AAA', 'renting-card-2222BBB', 'renting-card-3333CCC']);
  });

  it('abre la ficha con las fotos clickables, visor interactivo al ampliar, los dos precios y la tabla de cuotas', async () => {
    render(<RentingModule />);
    fireEvent.click(await screen.findByTestId('renting-card-1111AAA'));
    const ficha = await screen.findByTestId('renting-ficha');
    expect(within(ficha).getByText('AUDI Q2')).toBeInTheDocument();
    expect(screen.queryByTestId('renting-lightbox')).not.toBeInTheDocument();

    // Muestra las fotos en cuadrícula y al pulsar una se abre el visor interactivo grande
    expect(within(ficha).getByRole('button', { name: 'Ampliar Frontal' })).toBeInTheDocument();
    fireEvent.click(within(ficha).getByRole('button', { name: 'Ampliar Diagonal Delantera Derecha' }));

    const visor = await screen.findByTestId('renting-lightbox');
    expect(within(visor).getByText('2 / 3')).toBeInTheDocument();
    expect(within(visor).getByText('Diagonal Delantera Derecha')).toBeInTheDocument();
    fireEvent.click(within(visor).getByRole('button', { name: 'Foto siguiente' }));
    expect(within(visor).getByText('3 / 3')).toBeInTheDocument();
    fireEvent.click(within(visor).getByRole('button', { name: 'Foto siguiente' }));
    expect(within(visor).getByText('1 / 3')).toBeInTheDocument();
    fireEvent.click(within(visor).getByRole('button', { name: 'Foto anterior' }));
    expect(within(visor).getByText('3 / 3')).toBeInTheDocument();
    fireEvent.click(within(visor).getByRole('button', { name: 'Ver miniatura 2' }));
    expect(within(visor).getByText('2 / 3')).toBeInTheDocument();

    // El primer Escape cierra solo el visor de fotos manteniendo la ficha abierta
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('renting-lightbox')).not.toBeInTheDocument());
    expect(screen.getByTestId('renting-ficha')).toBeInTheDocument();

    const tabla = within(ficha).getByTestId('renting-tabla-cuotas');
    expect(within(tabla).getByText('10.000 km/año')).toBeInTheDocument();
    expect(within(tabla).getByText('12 meses')).toBeInTheDocument();
    expect(within(tabla).getByText('423 €')).toBeInTheDocument();
    expect(within(tabla).getByText('24 meses')).toBeInTheDocument();
    expect(within(tabla).getByText('382 €')).toBeInTheDocument();

    expect(within(ficha).getByText('20.390 €')).toBeInTheDocument(); // PVP
    expect(within(ficha).getByText('18.900 €')).toBeInTheDocument(); // precio final
    expect(within(ficha).getByText('Ahorro de 1.490 €')).toBeInTheDocument();
    expect(within(ficha).getByText('VIN1111AAA')).toBeInTheDocument(); // bastidor
    expect(within(ficha).getByText('23/12/2020')).toBeInTheDocument();
    expect(within(ficha).getByText('116 CV · 85 kW')).toBeInTheDocument();
    expect(within(ficha).getByText('Renting')).toBeInTheDocument();
    expect(within(ficha).getByText('Datos Principales')).toBeInTheDocument();
    expect(within(ficha).getByText('Precio y Cuotas de Renting')).toBeInTheDocument();
    expect(within(ficha).getByText('Especificaciones Técnicas')).toBeInTheDocument();
    expect(within(ficha).getByText(/Fotografías/)).toBeInTheDocument();
    expect(within(ficha).getByRole('link', { name: /Ver ficha en Ayvens/ })).toHaveAttribute('href', 'https://online.ald-automotive.es/ficha/x');
  });

  it('la ficha de un coche con varias opciones de km muestra una columna por cada una, y se cierra con Escape', async () => {
    render(<RentingModule />);
    fireEvent.click(await screen.findByTestId('renting-card-2222BBB'));
    const tabla = within(await screen.findByTestId('renting-ficha')).getByTestId('renting-tabla-cuotas');
    expect(within(tabla).getByText('10.000 km/año')).toBeInTheDocument();
    expect(within(tabla).getByText('15.000 km/año')).toBeInTheDocument();
    expect(within(tabla).getByText('270,5 €')).toBeInTheDocument();
    expect(within(await screen.findByTestId('renting-ficha')).getByText('Sin foto')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('renting-ficha')).not.toBeInTheDocument());
  });

  it('un coche sin cuotas lo dice en su ficha', async () => {
    render(<RentingModule />);
    fireEvent.click(await screen.findByTestId('renting-card-3333CCC'));
    expect(await screen.findByText('Este coche no trae cuotas en el último fichero.')).toBeInTheDocument();
  });

  it('"Actualizar desde el correo" lanza la carga, avisa del resultado y vuelve a leer las ofertas', async () => {
    (rentingApi.sincronizar as any).mockResolvedValue({ success: true, message: 'Sincronización completada: 876 vehículos.' });
    render(<RentingModule />);
    await screen.findByTestId('renting-card-1111AAA');
    expect(rentingApi.listar).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /Actualizar desde el correo/ }));
    expect(await screen.findByText('Sincronización completada: 876 vehículos.')).toBeInTheDocument();
    expect(rentingApi.sincronizar).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(rentingApi.listar).toHaveBeenCalledTimes(2));
  });

  it('si la carga falla, enseña el error y no pierde las ofertas que había', async () => {
    (rentingApi.sincronizar as any).mockRejectedValue(new Error('No se encontraron adjuntos (XLSX/CSV) recientes en Gmail.'));
    render(<RentingModule />);
    await screen.findByTestId('renting-card-1111AAA');
    fireEvent.click(screen.getByRole('button', { name: /Actualizar desde el correo/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se encontraron adjuntos');
    expect(tarjetas()).toHaveLength(3);
  });

  it('"Cargar fichero" sube el CSV o Excel elegido', async () => {
    (rentingApi.subirFichero as any).mockResolvedValue({ success: true, message: 'Archivo procesado.' });
    render(<RentingModule />);
    await screen.findByTestId('renting-card-1111AAA');
    const fichero = new File(['MATRICULA;MARCA\n1111AAA;AUDI'], 'Stock.csv', { type: 'text/csv' });
    fireEvent.change(screen.getByTestId('renting-fichero'), { target: { files: [fichero] } });
    await waitFor(() => expect(rentingApi.subirFichero).toHaveBeenCalledWith(fichero));
    expect(await screen.findByText('Archivo procesado.')).toBeInTheDocument();
  });

  it('avisa si la última carga no se aplicó y mantiene las ofertas anteriores', async () => {
    (rentingApi.listar as any).mockResolvedValue(respuesta([A], { actualizado: '2026-11-16T10:00:00Z', aplicada: false, motivo: 'El fichero trae 5 coches y hay 40 activos: parece incompleto, no se aplica.' }));
    render(<RentingModule />);
    const aviso = await screen.findByTestId('renting-no-aplicada');
    expect(aviso).toHaveTextContent('La última carga no se aplicó');
    expect(aviso).toHaveTextContent('parece incompleto');
    expect(screen.getByTestId('renting-card-1111AAA')).toBeInTheDocument();
  });

  it('sin ofertas enseña cómo cargarlas', async () => {
    (rentingApi.listar as any).mockResolvedValue(respuesta([], null));
    render(<RentingModule />);
    expect(await screen.findByTestId('renting-vacio')).toHaveTextContent('Todavía no hay ofertas de renting cargadas');
    expect(screen.getByRole('button', { name: /^Exportar$/ })).toBeDisabled();
  });

  it('si no se pueden leer las ofertas, enseña el error', async () => {
    (rentingApi.listar as any).mockRejectedValue(new Error('Permisos insuficientes para Renting'));
    render(<RentingModule />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Permisos insuficientes para Renting');
  });

  it('descarga en Excel el listado que se está viendo desde el botón Exportar junto al título', async () => {
    render(<RentingModule />);
    await screen.findByTestId('renting-card-1111AAA');
    const titulo = screen.getByRole('heading', { name: 'Vehículos de Renting' });
    const btnExportar = within(titulo.parentElement as HTMLElement).getByRole('button', { name: /^Exportar$/ });
    expect(screen.queryByRole('button', { name: /^Excel$/ })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Marca'), { target: { value: 'SEAT' } });
    fireEvent.click(btnExportar);
    expect(exportarExcel).toHaveBeenCalledTimes(1);
    const [nombre, hoja, columnas, filas] = (exportarExcel as any).mock.calls[0];
    expect(nombre).toBe('renting');
    expect(hoja).toBe('Renting');
    expect(filas.map((o: any) => o.id)).toEqual(['2222BBB']);
    expect(columnas.map((c: any) => c.titulo)).toEqual(expect.arrayContaining(['Cuota 12 meses · 10.000 km/año (€)', 'Cuota 12 meses · 15.000 km/año (€)', 'Cuota 24 meses · 10.000 km/año (€)']));
  });

  it('solo enseña lo que importa de una oferta: nada de compra, concesionario, sociedad ni movimientos', async () => {
    render(<RentingModule />);
    fireEvent.click(await screen.findByTestId('renting-card-1111AAA'));
    await screen.findByTestId('renting-ficha');
    expect(document.body.textContent || '').not.toMatch(/concesionario|sociedad|destino|movimiento|precio de compra|estado venta/i);
  });

  it('pagina de 10 en 10 con Anterior / Siguiente como el resto de pestañas y vuelve a la página 1 al filtrar', async () => {
    const veinticinco = Array.from({ length: 25 }, (_, i) => {
      const n = String(i + 1).padStart(2, '0');
      return oferta(`${n}00AAA`, {
        marca: i < 12 ? 'AUDI' : 'SEAT',
        modelo: `Modelo ${n}`,
        matricula: `${n}00AAA`,
      });
    });
    (rentingApi.listar as any).mockResolvedValue(respuesta(veinticinco));

    render(<RentingModule />);
    await screen.findByTestId('renting-card-0100AAA');

    // Solo muestra 10 por página y NO el botón "Ver más"
    expect(tarjetas()).toHaveLength(10);
    expect(screen.queryByRole('button', { name: /Ver más/i })).not.toBeInTheDocument();

    const pag = screen.getByTestId('renting-paginacion');
    expect(pag).toHaveTextContent('Página 1 de 3 (25 registros)');
    const btnAnterior = within(pag).getByRole('button', { name: 'Anterior' });
    const btnSiguiente = within(pag).getByRole('button', { name: 'Siguiente' });
    expect(btnAnterior).toBeDisabled();
    expect(btnSiguiente).toBeEnabled();

    // Ir a página 2 (registros 11-20)
    fireEvent.click(btnSiguiente);
    expect(tarjetas()).toHaveLength(10);
    expect(screen.getByTestId('renting-paginacion')).toHaveTextContent('Página 2 de 3 (25 registros)');
    expect(btnAnterior).toBeEnabled();
    expect(screen.getByTestId('renting-card-1100AAA')).toBeInTheDocument();
    expect(screen.queryByTestId('renting-card-0100AAA')).not.toBeInTheDocument();

    // Ir a página 3 (registros 21-25)
    fireEvent.click(btnSiguiente);
    expect(tarjetas()).toHaveLength(5);
    expect(screen.getByTestId('renting-paginacion')).toHaveTextContent('Página 3 de 3 (25 registros)');
    expect(btnSiguiente).toBeDisabled();

    // Al aplicar un filtro vuelve automáticamente a la página 1
    fireEvent.change(screen.getByLabelText('Marca'), { target: { value: 'AUDI' } });
    expect(tarjetas()).toHaveLength(10);
    expect(screen.getByTestId('renting-paginacion')).toHaveTextContent('Página 1 de 2 (12 registros)');
    expect(within(screen.getByTestId('renting-paginacion')).getByRole('button', { name: 'Anterior' })).toBeDisabled();
  });
});
