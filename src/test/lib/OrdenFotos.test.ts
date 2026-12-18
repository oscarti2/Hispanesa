import { describe, it, expect } from 'vitest';
import { ordenarFotos, fotosExposicionDeVehiculo, obtenerFotoPortada, tieneFotosExposicion } from '../../lib/ordenFotos';

const f = (label: string, url = label) => ({ label, url });

describe('Orden de las fotos', () => {
  it('empieza por Diagonal Delantera Izquierda y sigue el orden fijado', () => {
    const fotos = [f('Tapicería'), f('Cuenta Kilómetros'), f('Diagonal Delantera Izquierda'), f('Diagonal Trasera Izquierda'),
      f('Lateral Izquierdo'), f('Trasera'), f('Frontal'), f('Rueda/Llanta Delantera Izquierda'), f('Maletero')];
    expect(ordenarFotos(fotos).map(x => x.label)).toEqual([
      'Diagonal Delantera Izquierda', 'Diagonal Trasera Izquierda', 'Lateral Izquierdo', 'Trasera', 'Frontal',
      'Tapicería', 'Maletero', 'Cuenta Kilómetros', 'Rueda/Llanta Delantera Izquierda',
    ]);
  });

  it('agrupa las de mismo nombre sin cambiar su orden entre ellas', () => {
    const fotos = [f('Tapicería', 't1'), f('Maletero'), f('Tapicería', 't2'), f('Frontal'), f('Tapicería', 't3')];
    expect(ordenarFotos(fotos).map(x => x.url)).toEqual(['Frontal', 't1', 't2', 't3', 'Maletero']);
  });

  it('da igual mayúsculas y tildes; las desconocidas van al final en su orden', () => {
    const fotos = [f('Foto Extra 1'), f('TAPICERIA'), f('Foto Exposición 2'), f('frontal')];
    expect(ordenarFotos(fotos).map(x => x.label)).toEqual(['frontal', 'TAPICERIA', 'Foto Extra 1', 'Foto Exposición 2']);
  });

  it('con los nombres puestos por posición en la importación (BaferOcasion) se mantiene el orden guardado', () => {
    const importadas = ['Frontal', 'Diagonal Delantera Derecha', 'Lateral Derecho', 'Diagonal Trasera Derecha', 'Trasera',
      'Diagonal Trasera Izquierda', 'Lateral Izquierdo', 'Diagonal Delantera Izquierda', 'Rueda/Llanta Delantera Izquierda',
      'Rueda/Llanta Delantera Derecha'].map((label, i) => f(label, `0000058${i}.jpg`));
    expect(ordenarFotos(importadas).map(x => x.url)).toEqual(importadas.map(x => x.url));
    // Con un solo nombre fuera de esa secuencia ya se consideran nombres reales
    const reales = [f('Frontal'), f('Diagonal Delantera Derecha'), f('Diagonal Delantera Izquierda')];
    expect(ordenarFotos(reales).map(x => x.label)).toEqual(['Diagonal Delantera Izquierda', 'Frontal', 'Diagonal Delantera Derecha']);
  });

  it('acepta URLs sueltas y listas vacías sin romper', () => {
    expect(ordenarFotos(['a.jpg', 'b.jpg'])).toEqual(['a.jpg', 'b.jpg']);
    expect(ordenarFotos(undefined)).toEqual([]);
  });

  it('en fotos maquetadas de stock siempre deja primero la marcada como portada / estrella aunque haya Diagonal Delantera Izquierda', () => {
    const maquetadas = [
      { label: 'FRONTAL', url: '/frontal.jpg', isStockPhoto: true },
      { label: 'DIAGONAL DELANTERA IZQUIERDA', url: '/izq.jpg', isStockPhoto: true },
      { label: 'DIAGONAL DELANTERA DERECHA (PORTADA)', url: '/portada_estrella.jpg', isStockPhoto: true, isPortada: true },
      { label: 'TRASERA', url: '/trasera.jpg', isStockPhoto: true },
    ];
    const ordenadas = ordenarFotos(maquetadas);
    expect(ordenadas[0].url).toBe('/portada_estrella.jpg');
    expect(ordenadas.slice(1).map((x) => x.label)).toEqual([
      'DIAGONAL DELANTERA IZQUIERDA',
      'TRASERA',
      'FRONTAL',
    ]);
  });

  it('respeta cualquier ángulo marcado con estrella como (PORTADA) aunque no sea Diagonal Delantera Derecha', () => {
    const maquetadas = [
      { label: 'DIAGONAL DELANTERA IZQUIERDA', url: '/izq.jpg', isStockPhoto: true },
      { label: 'INTERIOR / SALPICADERO (PORTADA)', url: '/interior_estrella.jpg', isStockPhoto: true },
      { label: 'FRONTAL', url: '/frontal.jpg', isStockPhoto: true },
    ];
    expect(ordenarFotos(maquetadas)[0].url).toBe('/interior_estrella.jpg');
  });

  it('en lotes de stock antiguos sin (PORTADA) explícita mantiene primero la foto inicial del lote', () => {
    const legado = [
      { label: 'DIAGONAL DELANTERA DERECHA', url: '/api/gemini/view-image?path=stock-photos%2FGENERICAS%2FTOYOTA%2FAYGO%2F01_DDD.jpg', isStockPhoto: true },
      { label: 'DIAGONAL DELANTERA IZQUIERDA', url: '/api/gemini/view-image?path=stock-photos%2FGENERICAS%2FTOYOTA%2FAYGO%2F02_DDI.jpg', isStockPhoto: true },
    ];
    expect(ordenarFotos(legado)[0].label).toBe('DIAGONAL DELANTERA DERECHA');
  });

  it('obtenerFotoPortada prioriza la foto marcada como portada incluso cuando existe Diagonal Delantera Derecha o Frontal', () => {
    const vehiculo = {
      maquetadas: [
        { id: '1', label: 'DIAGONAL DELANTERA DERECHA', url: '/ddd.jpg', isStockPhoto: true, isPortada: false },
        { id: '2', label: 'FRONTAL', url: '/frontal.jpg', isStockPhoto: true, isPortada: false },
        { id: '3', label: 'LATERAL IZQUIERDO (PORTADA)', url: '/lateral_portada.jpg', isStockPhoto: true, isPortada: true },
      ],
      exposition_photos: [
        { id: 1, label: 'DIAGONAL DELANTERA DERECHA', url: '/ddd.jpg' },
        { id: 2, label: 'FRONTAL', url: '/frontal.jpg' },
        { id: 3, label: 'LATERAL IZQUIERDO', url: '/lateral_portada.jpg' },
      ],
    };

    expect(obtenerFotoPortada(vehiculo)).toBe('/lateral_portada.jpg');
    expect(fotosExposicionDeVehiculo(vehiculo)[0].url).toBe('/lateral_portada.jpg');
  });

  it('fotosExposicionDeVehiculo respeta la portada de maquetadas cuando exposition_photos no tiene isPortada', () => {
    const vehiculo = {
      maquetadas: [
        { id: 'm-cover', label: 'TRASERA (PORTADA)', url: '/api/gemini/view-image?path=stock-photos%2Fmaquetadas%2Fcover.jpg', isPortada: true },
        { id: 'm-2', label: 'DIAGONAL DELANTERA DERECHA', url: '/api/gemini/view-image?path=stock-photos%2Fmaquetadas%2Fddd.jpg' },
      ],
      exposition_photos: [
        { id: 10, label: 'DIAGONAL DELANTERA DERECHA', url: '/api/gemini/view-image?path=stock-photos%2Fmaquetadas%2Fddd.jpg' },
        { id: 11, label: 'TRASERA', url: '/api/gemini/view-image?path=stock-photos%2Fmaquetadas%2Fcover.jpg' },
      ],
    };

    const ordenadas = fotosExposicionDeVehiculo(vehiculo);
    expect(ordenadas[0].url).toBe('/api/gemini/view-image?path=stock-photos%2Fmaquetadas%2Fcover.jpg');
  });
});

describe('Fotos de exposición para publicar', () => {
  it('cuenta solo las fotos de exposición con imagen', () => {
    expect(tieneFotosExposicion({ exposition_photos: [{ url: 'a.jpg' }] })).toBe(true);
    expect(tieneFotosExposicion({ exposition_photos: [{ label: 'Frontal', url: '' }] })).toBe(false);
    expect(tieneFotosExposicion({ photos: [{ url: 'tasacion.jpg' }] })).toBe(false);
    expect(tieneFotosExposicion(null)).toBe(false);
  });
});
