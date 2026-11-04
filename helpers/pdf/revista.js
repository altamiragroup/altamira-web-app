const PDFDocument = require('pdfkit');
const fs = require('fs');
const db = require('../../database/models');
const Sequelize = require('sequelize');
const Op = Sequelize.Op;
const path = require('path');

module.exports = async (req, res) => {
  try {
    const lineas = req.body.linea_id;
    const rubros = req.body.rubro;
    const proveedor = req.body.proveedor;
    const modelos = req.body.modelos;
    const descripcion = req.body.descripcion;
    const destacados = req.body.destacados;
    const nuevos = req.body.nuevos;    
    let items = [];

    // filtros
    if (nuevos) items.push({ nuevo: 1 });
    if (destacados) items.push({ destacado: 1 });

    if (lineas) {
      if (typeof lineas === 'string') {
        items.push({ [Op.or]: { linea_id: lineas } });
      } else {
        let filtros = [];
        for (const num of lineas) filtros.push({ linea_id: num });
        items.push({ [Op.or]: filtros });
      }
    }

    if (rubros) {
      if (typeof rubros === 'string') {
        const rubro = await db.rubros.findOne({ where: { nombre: rubros } });
        items.push({ [Op.or]: { rubro_id: rubro.id } });
      } else {
        let filtros = [], rubrosWhere = [];
        for (const nombre of rubros) rubrosWhere.push({ nombre });
        const rubros_db = await db.rubros.findAll({
          where: { [Op.or]: rubrosWhere },
          attributes: ['id'],
          logging: false
        });
        for (const r of rubros_db) filtros.push({ rubro_id: r.id });
        items.push({ [Op.or]: filtros });
      }
    }

    if (descripcion) {
      let filtros = [];
      const palabras = descripcion.trim().split(' ');
      for (const palabra of palabras) {
        filtros.push({
          [Op.or]: [
            { descripcion: { [Op.like]: `%${palabra}%` } },
            { caracteristicas: { [Op.like]: `%${palabra}%` } }
          ]
        });
      }
      items.push(filtros);
    }

    if (modelos) {
      let filtros = [];
      const palabras = modelos.trim().split(' ');
      for (const palabra of palabras) {
        filtros.push({ [Op.or]: [{ modelos: { [Op.like]: `%${palabra}%` } }] });
      }
      items.push(filtros);
    }

    if (proveedor) {
      let filtros = [];
      const palabras = proveedor.trim().split(' ');
      for (const palabra of palabras) {
        filtros.push({ [Op.or]: [{ proveedor: { [Op.like]: `%${palabra}%` } }] });
      }
      items.push(filtros);
    }

    // where final
    /*para filtrar por modelos y not in en algunos cod
modelos: { [Op.like]: '%CRUZE%' },codigo: { [Op.notIn]: ['3061/53', '3061/55']},*/
    const where = {
      estado: 1,
      destacado: 3,
      [Op.and]: items
    };

    // query
    const articulos = await db.articulos.findAll({
      where,
      order: [['orden'], ['linea_id'], ['rubro_id'], ['renglon'], ['codigo']]
    });
    if (articulos.length === 0) return res.send('Sin resultados');

    // —————— Configuro headers para descarga —no—————
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="catalogo.pdf"');

    // Creo el PDF
    const doc = new PDFDocument({
      size: [595.17, 850.5],
      dpi: 300,
      margin: 0
    });
    const fontDesigner = path.join(__dirname, '../../public/css/fonts/Designer.otf');
    const fontMontserrat = path.join(__dirname, '../../public/css/fonts/Montserrat.ttf');
    const fontMontserratBold = path.join(__dirname, '../../public/css/fonts/Montserrat-Bold.ttf');
    const fontRobotoCondensed = path.join(__dirname, '../../public/css/fonts/Roboto_Condensed-SemiBold.ttf');
    

    doc.registerFont('Designer', fontDesigner);
    doc.registerFont('Montserrat', fontMontserrat);
    doc.registerFont('Montserrat-Bold', fontMontserratBold);
    doc.registerFont('Roboto-Condensed-SemiBold', fontRobotoCondensed);

        // Pipe al response
    doc.pipe(res);

    // --- TAPA ---
    doc.image(
      path.join(__dirname, '../../public/images/oferta/tapa.png'),
      0, 0,
      { width: 595.17, height: 850.5 }
    );

    // Variables de paginación
    const cuadrosPorPagina = 15;
    const paginasTotal = Math.ceil(articulos.length / cuadrosPorPagina);
    let cuadrosCuenta = 1;
    let indice = 0;

    // Fondos según línea
    const fondosPorLinea = {
      '10': 'FONDO_RENAULT.png',
      '20': 'FONDO_FORD.png',
      '30': 'FONDO_GM.png',
      '40': 'FONDO_FIAT.png',
      '50': 'FONDO_VW.png',
      '60': 'FONDO_PEUGEOT.png',
      '80': 'FONDO_TOYOTA.png'
    };

    // Prioridad para resolver empates
    const ordenLineas = [1000, 2000, 3000, 4000, 5000, 6000, 8000];

    // Recorrer las páginas de contenido
    for (let numero_pagina = 1; numero_pagina <= paginasTotal; numero_pagina++) {

      // Obtener los artículos correspondientes a esta página
      const articulosPagina = articulos.slice(
        (numero_pagina - 1) * cuadrosPorPagina,
        numero_pagina * cuadrosPorPagina
      );

      // Contar artículos por línea
      const conteoLineas = {};

      articulosPagina.forEach(art => {
        const linea = String(art.linea_id);
        conteoLineas[linea] = (conteoLineas[linea] || 0) + 1;
      });

      // Determinar la línea más repetida
      const lineasOrdenadas = Object.keys(conteoLineas).sort((a, b) => {
        const diferencia = conteoLineas[b] - conteoLineas[a];

        if (diferencia !== 0) return diferencia;

        const prioridadA = ordenLineas.indexOf(Number(a));
        const prioridadB = ordenLineas.indexOf(Number(b));

        return (prioridadA === -1 ? Infinity : prioridadA) -
               (prioridadB === -1 ? Infinity : prioridadB);
      });

      const lineaGanadora = lineasOrdenadas[0];

      console.log('========== DIAGNOSTICO FONDOS ==========');
console.log('Artículos de la página:',
  articulosPagina.map(art => art.linea_id)
);
console.log('Conteo por línea:', conteoLineas);
console.log('Línea ganadora:', lineaGanadora);
console.log('Fondos disponibles:', fondosPorLinea);
console.log('Fondo encontrado:', fondosPorLinea[lineaGanadora]);
console.log('========================================');

      // Seleccionar fondo correspondiente
      const nombreFondo = fondosPorLinea[lineaGanadora] || 'fondo3.png';

      const fondoPath = path.join(
        __dirname,
        '../../public/images/oferta/',
        nombreFondo
      );

      // Crear página de contenido
      doc.addPage();

      // Dibujar el fondo antes de los artículos
      doc.image(fondoPath, 0, 0, {
        width: 595.17,
        height: 850.5
      });

      // Variables de posición
      let pos_hor = 31, pos_ver = 110, cuenta_cols = 0;

      for (
        ;
        cuadrosCuenta <= cuadrosPorPagina * numero_pagina;
        cuadrosCuenta++
      ) {
        const art = articulos[indice];  
        // Recuadro
        doc.image(
          path.join(__dirname, `../../public/images/oferta/recuadros/${art.linea_id}.png`),
          pos_hor, pos_ver,
          { width: 172, height: 102, align: 'center', valign: 'center' }
        );
        // RecuadroNuevo
        if (art.pr_nuevo === 1) {
        doc.image(
          path.join(__dirname, `../../public/images/oferta/nuevo.png`),
          pos_hor + 110, pos_ver + 44,
          { width: 50, height: 40, align: 'center', valign: 'center' }
        )};
        // Imagen de artículo
        const imgPath = path.join(
          __dirname,
          `../../public/images/articulos/${art.linea_id}/${art.codigo.replace('/', '-')}.png`
        );
        if (fs.existsSync(imgPath)) {
          doc.image(imgPath, pos_hor + 15, pos_ver + 22, {
            width: 75, height: 75, align: 'center', valign: 'center'
          });
        }

        // Texto
        doc
          .fillColor('white')       // color de relleno
          .strokeColor('white')     // color de trazo
          .lineWidth(0.5)           // opcional: grosor del trazo
          .fontSize(11)
          .font('Designer')
          .text(art.codigo, pos_hor + 4, pos_ver + 5, {
            stroke: true,           // activa el trazo además del relleno
            fill: true              // activa el relleno
          });

        // OEM
        doc.fillColor('black').fontSize(8);
        const oemText = String(art.oem).includes('*')
          ? `OEM: ${art.oem.split('*')[0]}`
          : `OEM: ${art.oem}`;
        doc.font('Montserrat') // Normal font
          .text(oemText, pos_hor + 64, pos_ver + 5);

        // Asegurar que todo sea string
        const modelo = String(art.modelos || '');
        const descripcion = String(art.descripcion || '');
        const caracteristicas = String(art.caracteristicas || '');

        // Modelo
        doc.fontSize(6)
          .font('Montserrat-Bold') // Normal font
          .text(modelo, pos_hor + 7, pos_ver + 18, { width: 160, align: 'left' });

        // Descripción en negrita
        doc.fontSize(6)
          .font('Montserrat') // Negrita
          .text(descripcion, pos_hor + 5, pos_ver + 92, { width: 165, align: 'left' });

        // Características en negrita
        doc.fontSize(6)
          .font('Montserrat') // Negrita
          .text(caracteristicas, pos_hor + 110, pos_ver + 35, { width: 50, align: 'left' });

        // --- comentar hasta //fin p/PRECIO EN BLANCO ---
        /*doc
          .fillColor('white')
          .strokeColor('white')
          .lineWidth(0.4)
          .fontSize(9)
          .font('Designer') 
          .text(`$ ${Math.round((art.precio / 100) * 0.57)}`, pos_hor + 116, pos_ver + 78, {
          stroke: false,
          fill: true,
          characterSpacing: 0.5
        });*/
        //

        // --- NÚMERO DE PÁGINA EN BLANCO (relleno) ---
        // Guardar el estado actual del PDF
        doc.save();

        // Estirar el texto verticalmente un 10%
        doc.scale(1, 1.10, { origin: [285, 770] });

        doc
          .font('Roboto-Condensed-SemiBold')
          .fillColor('white')
          .fontSize(40)
          .text(String(numero_pagina).padStart(2, '0'), 285, 770, {
            stroke: false,
            fill: true
          });
        
        // Restaurar el estado original
        doc.restore();

        // Avanzar posiciones
        pos_hor += 179; // 172 + 7
        cuenta_cols++; indice++;

        // Salto de línea cada 3
        if (cuenta_cols === 3) {
          cuenta_cols = 0;
          pos_hor = 31;
          pos_ver += 117; // 122 + 5 antes era 129
        }
                // Salir si llegamos al final
        if (cuadrosCuenta === articulos.length) break;
      }

    } // Cierra el for de las páginas

    // Finalizar PDF
    doc.end();

  } catch (err) {
    console.error(err);
    res.status(500).send('Error al generar el PDF');
  }
}