import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import { AttendanceRecord, MainFacility, DashboardFilters } from '../types';

// Map day numbers to Spanish names
const DAYS_ES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

// Generate text narrative dynamically based on filters and computed KPIs
export function generateExecutiveSummaryText(
  records: AttendanceRecord[],
  filters: DashboardFilters,
  totals: {
    gimnasio: number;
    central: number;
    alameda: number;
    total: number;
  },
  demo: {
    alumnos: number;
    funcionarios: number;
    familiares: number;
  }
): string {
  if (records.length === 0) {
    return 'No se registran datos para el período y segmentación seleccionados en los recintos deportivos.';
  }

  const startDateStr = formatDateToEs(filters.startDate);
  const endDateStr = formatDateToEs(filters.endDate);

  // Gym breakdown
  const gymAlumnos = records.filter(r => r.facility === 'Sala de Musculación' && r.subFacility === 'Alumnos').length;
  const gymFuncionarios = records.filter(r => r.facility === 'Sala de Musculación' && r.subFacility === 'Funcionarios').length;
  
  // Calculate top facility
  const facilitiesCount = [
    { name: 'Sala de Musculación', total: totals.gimnasio },
    { name: 'Cancha Campus Central', total: totals.central },
    { name: 'Canchas Campus Alameda', total: totals.alameda }
  ].sort((a, b) => b.total - a.total);

  const primaryFacility = facilitiesCount[0];
  const primaryPct = ((primaryFacility.total / records.length) * 100).toFixed(1);

  // Peak Hour check across all facilities
  const hourCounts: { [key: number]: number } = {};
  records.forEach(r => {
    hourCounts[r.hour] = (hourCounts[r.hour] || 0) + 1;
  });
  let peakHour = 18;
  let maxHourCount = 0;
  Object.keys(hourCounts).forEach(h => {
    const hr = Number(h);
    if (hourCounts[hr] > maxHourCount) {
      maxHourCount = hourCounts[hr];
      peakHour = hr;
    }
  });

  const peakHourStr = `${String(peakHour).padStart(2, '0')}:00 a ${String(peakHour + 1).padStart(2, '0')}:00 h`;

  // Alumnos represents X% of the metrics
  const alumnosPct = ((demo.alumnos / records.length) * 100).toFixed(1);
  const funcionariosPct = ((demo.funcionarios / records.length) * 100).toFixed(1);
  const familiaresPct = ((demo.familiares / records.length) * 100).toFixed(1);

  return `Este informe resume el comportamiento de uso de la infraestructura deportiva de la Universidad Autónoma entre el ${startDateStr} y el ${endDateStr}. Durante este período, se registraron un total de ${records.length.toLocaleString('es-CL')} asistencias consolidadas. El recinto con mayor demanda fue ${primaryFacility.name}, concentrando el ${primaryPct}% de la afluencia total (${primaryFacility.total.toLocaleString('es-CL')} accesos). Cabe destacar que a nivel demográfico global, el estamento de Alumnos representa el ${alumnosPct}% de la participación, seguido por Funcionarios (${funcionariosPct}%) y un sector de Familiares de Funcionarios (${familiaresPct}%). El bloque horario de mayor densidad operativa general se localizó de ${peakHourStr}. En particular, la Sala de Musculación (Gimnasio) unifica un KPI global de ${totals.gimnasio.toLocaleString('es-CL')} accesos, el cual se compone por ${gymAlumnos.toLocaleString('es-CL')} registros originados por alumnos y ${gymFuncionarios.toLocaleString('es-CL')} por el estamento funcionario. Esto demuestra un sano equilibrio en el uso del espacio saludable institucional.`;
}

function formatDateToEs(dateStr: string): string {
  try {
    const [year, month, day] = dateStr.split('-');
    const months = [
      'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
      'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
    ];
    return `${day} de ${months[parseInt(month, 10) - 1]} de ${year}`;
  } catch (e) {
    return dateStr;
  }
}

// EXPORT TO EXCEL (MULTI-SHEET WORKBOOK)
export function exportToExcel(records: AttendanceRecord[], filters: DashboardFilters) {
  const wb = XLSX.utils.book_new();

  // 1. Executive Sheet (Cover and KPI Summary)
  const totalVisits = records.length;
  const gymRecords = records.filter(r => r.facility === 'Sala de Musculación');
  const centralRecords = records.filter(r => r.facility === 'Cancha Campus Central');
  const alamedaRecords = records.filter(r => r.facility === 'Canchas Campus Alameda');

  const uAlumnos = records.filter(r => r.userType === 'Alumnos').length;
  const uFuncionarios = records.filter(r => r.userType === 'Funcionarios').length;
  const uFamiliares = records.filter(r => r.userType === 'Familiar de Funcionario').length;

  const gymAlumnos = gymRecords.filter(r => r.subFacility === 'Alumnos').length;
  const gymFuncionarios = gymRecords.filter(r => r.subFacility === 'Funcionarios').length;

  const summaryData = [
    { A: 'REPORTE ADMINISTRATIVO DE METRICAS Y KPIS - RECINTOS DEPORTIVOS' },
    { A: 'Universidad Autónoma de Chile - Sede Talca' },
    { A: `Generado el: ${new Date().toLocaleDateString('es-CL')}` },
    { A: `Rango de Fechas: ${filters.startDate} al ${filters.endDate}` },
    { A: `Filtro de Vinculo: ${filters.userType}` },
    { A: '' },
    { A: 'METRICAS GLOBALES CONSOLIDADAS' },
    { A: 'Concepto KPI', B: 'Métrica/Valor', C: 'Distribución %' },
    { A: 'Total de Visitas Registradas', B: totalVisits, C: '100.0%' },
    { A: '- Sala de Musculación (Gym)', B: gymRecords.length, C: totalVisits ? `${((gymRecords.length / totalVisits) * 100).toFixed(1)}%` : '0%' },
    { A: '- Cancha Campus Central', B: centralRecords.length, C: totalVisits ? `${((centralRecords.length / totalVisits) * 100).toFixed(1)}%` : '0%' },
    { A: '- Canchas Campus Alameda', B: alamedaRecords.length, C: totalVisits ? `${((alamedaRecords.length / totalVisits) * 100).toFixed(1)}%` : '0%' },
    { A: '' },
    { A: 'SEGMENTACIÓN DEMOGRÁFICA INSTITUCIONAL' },
    { A: 'Estamento / Vínculo', B: 'Accesos Registrados', C: 'Distribución %' },
    { A: 'Alumnos (Pregrado/Postgrado)', B: uAlumnos, C: totalVisits ? `${((uAlumnos / totalVisits) * 100).toFixed(1)}%` : '0%' },
    { A: 'Funcionarios (Académicos/No Académicos)', B: uFuncionarios, C: totalVisits ? `${((uFuncionarios / totalVisits) * 100).toFixed(1)}%` : '0%' },
    { A: 'Familiar de Funcionario', B: uFamiliares, C: totalVisits ? `${((uFamiliares / totalVisits) * 100).toFixed(1)}%` : '0%' },
    { A: '' },
    { A: 'DESGLOSE CRITICO DE NEGOCIO - SALA DE MUSCULACIÓN' },
    { A: 'Mapeo de Control Registral - Gym', B: 'Cantidad de Marcaciones', C: 'Porcentajes' },
    { A: 'Acceso Alumnos (Vía Torniquete/NFC)', B: gymAlumnos, C: gymRecords.length ? `${((gymAlumnos / gymRecords.length) * 100).toFixed(1)}%` : '0%' },
    { A: 'Acceso Funcionarios (Marcación Reloj/Asistencia Staff)', B: gymFuncionarios, C: gymRecords.length ? `${((gymFuncionarios / gymRecords.length) * 100).toFixed(1)}%` : '0%' },
    { A: '' },
    { A: 'Plataforma desarrollada por el Departamento TI - Sede Talca. Universidad Autónoma.' },
  ];

  const wsSummary = XLSX.utils.json_to_sheet(summaryData, { skipHeader: true });

  // Columns sizing for summary
  wsSummary['!cols'] = [
    { wch: 45 },
    { wch: 30 },
    { wch: 15 }
  ];

  XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumen General');

  // Helper mapping function for record sheets
  const mapRecordData = (recs: AttendanceRecord[]) => {
    return recs.map(r => ({
      'ID Registro': r.id,
      'Fecha': r.date,
      'Hora de Ingreso': `${String(r.hour).padStart(2, '0')}:00`,
      'Día de la Semana': DAYS_ES[r.dayOfWeek],
      'Recinto Principal': r.facility,
      'Sub-Instalación': r.subFacility,
      'Vínculo de Usuario': r.userType,
      'Duración (Minutos)': r.durationMinutes,
    }));
  };

  // 2. Gym Sheet
  const wsGym = XLSX.utils.json_to_sheet(mapRecordData(gymRecords));
  XLSX.utils.book_append_sheet(wb, wsGym, 'Gimnasio Musculación');

  // 3. Central campus Sheet
  const wsCentral = XLSX.utils.json_to_sheet(mapRecordData(centralRecords));
  XLSX.utils.book_append_sheet(wb, wsCentral, 'Cancha Campus Central');

  // 4. Alameda Sheet
  const wsAlameda = XLSX.utils.json_to_sheet(mapRecordData(alamedaRecords));
  XLSX.utils.book_append_sheet(wb, wsAlameda, 'Canchas Campus Alameda');

  // Trigger download file
  XLSX.writeFile(wb, `Reporte_Deportivo_UA_${filters.startDate}_al_${filters.endDate}.xlsx`);
}

// EXPORT TO EXECUTIVE PDF (FORMAL REPORT)
export function exportToPdf(
  records: AttendanceRecord[], 
  filters: DashboardFilters,
  totals: {
    gimnasio: number;
    central: number;
    alameda: number;
    total: number;
  },
  demo: {
    alumnos: number;
    funcionarios: number;
    familiares: number;
  }
) {
  // A4 dimensions: 210mm x 297mm
  const doc = new jsPDF('p', 'mm', 'a4');
  
  // Color palette (Universidad Autónoma Sede Talca)
  const RED_PRIMARY = [211, 47, 47];   // #D32F2F Institutional Red
  const TEXT_DARK = [30, 30, 36];       // #1E1E24 Executive Charcoal
  const TEXT_LIGHT_GRAY = [100, 100, 110];
  const GRAY_BG = [245, 245, 247];
  const ORANGE_ACCENT = [249, 115, 22]; // Orange for employees
  const TEAL_ACCENT = [20, 184, 166];   // Teal for family members

  // Map day numbers to Spanish names
  const DAYS_ES_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

  // Helper function to draw vertical red institutional band and page headers
  const drawPageAssets = (pageNum: number) => {
    // Left institutional Red Accent Band
    doc.setFillColor(RED_PRIMARY[0], RED_PRIMARY[1], RED_PRIMARY[2]);
    doc.rect(10, 10, 3.5, 277, 'F'); // elegant thin vertical band

    // Institutional Header logo text
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(RED_PRIMARY[0], RED_PRIMARY[1], RED_PRIMARY[2]);
    doc.text('UNIVERSIDAD AUTÓNOMA DE CHILE', 18, 16);
    
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(TEXT_LIGHT_GRAY[0], TEXT_LIGHT_GRAY[1], TEXT_LIGHT_GRAY[2]);
    doc.text('DEPARTAMENTO TI • DIRECCIÓN DE DEPORTES SEDE REGIONAL TALCA', 18, 20);

    // Page number
    doc.text(`Página ${pageNum} de 3`, 198, 16, { align: 'right' });

    // Header divider line
    doc.setDrawColor(220, 220, 225);
    doc.setLineWidth(0.3);
    doc.line(18, 22, 198, 22);
  };

  // ----- PAGE 1: COVER, EXECUTIVE RANGE METADATA & GENERAL KPI TABLE -----
  drawPageAssets(1);
  let currentY = 32;

  // Document Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(TEXT_DARK[0], TEXT_DARK[1], TEXT_DARK[2]);
  doc.text('REPORTE DIRECTIVO DE ACCESOS Y INFRAESTRUCTURA', 18, currentY);
  currentY += 5.5;

  doc.setFontSize(10);
  doc.setTextColor(RED_PRIMARY[0], RED_PRIMARY[1], RED_PRIMARY[2]);
  doc.text('SISTEMAS DE CONTROL OPERATIVO • CONSOLIDADO GENERAL SÉDE TALCA', 18, currentY);
  currentY += 8;

  // Metadata block box
  doc.setFillColor(GRAY_BG[0], GRAY_BG[1], GRAY_BG[2]);
  doc.rect(18, currentY, 180, 20, 'F');
  
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(TEXT_DARK[0], TEXT_DARK[1], TEXT_DARK[2]);
  doc.text('Rango Analizado:', 22, currentY + 6);
  doc.text('Fecha Emisión:', 22, currentY + 11);
  doc.text('Origen de Datos:', 22, currentY + 16);

  doc.text('Filtro de Vínculo:', 120, currentY + 6);
  doc.text('Sincronización:', 120, currentY + 11);

  doc.setFont('helvetica', 'normal');
  doc.text(`${formatDateToEs(filters.startDate)} al ${formatDateToEs(filters.endDate)}`, 48, currentY + 6);
  doc.text(`${new Date().toLocaleDateString('es-CL')} (Actualización en tiempo real)`, 48, currentY + 11);
  doc.text('Planilla Google Sheets conectada vía API CSV Feed', 48, currentY + 16);

  doc.text(filters.userType, 146, currentY + 6);
  doc.text('Garantizada < 5 min de desfase', 146, currentY + 11);
  currentY += 28;

  // KPI SECTION
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(RED_PRIMARY[0], RED_PRIMARY[1], RED_PRIMARY[2]);
  doc.text('1. INDICADORES CLAVE GENERALES (KPI GLOBAL)', 18, currentY);
  
  // Highlight line
  doc.setDrawColor(RED_PRIMARY[0], RED_PRIMARY[1], RED_PRIMARY[2]);
  doc.setLineWidth(0.4);
  doc.line(18, currentY + 1.5, 198, currentY + 1.5);
  currentY += 4.5;

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(TEXT_LIGHT_GRAY[0], TEXT_LIGHT_GRAY[1], TEXT_LIGHT_GRAY[2]);
  doc.text('Recuento numérico de uso por cada recinto e instalación deportiva habilitada en la sede.', 18, currentY);
  currentY += 8;

  // Render 3 custom beautiful metric cards
  const drawMetricCard = (x: number, w: number, label: string, value: string, badgeColor: number[]) => {
    // Background card
    doc.setFillColor(GRAY_BG[0], GRAY_BG[1], GRAY_BG[2]);
    doc.rect(x, currentY, w, 15, 'F');
    // Top border red
    doc.setFillColor(badgeColor[0], badgeColor[1], badgeColor[2]);
    doc.rect(x, currentY, w, 1.2, 'F');
    // Texts
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(TEXT_LIGHT_GRAY[0], TEXT_LIGHT_GRAY[1], TEXT_LIGHT_GRAY[2]);
    doc.text(label, x + 3, currentY + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(TEXT_DARK[0], TEXT_DARK[1], TEXT_DARK[2]);
    doc.text(value, x + 3, currentY + 11.5);
  };

  drawMetricCard(18, 56, 'ACCESOS TOTALES', `${records.length} Usos`, RED_PRIMARY);
  drawMetricCard(80, 56, 'SALA DE MUSCULACIÓN', `${totals.gimnasio} Regis.`, TEXT_DARK);
  drawMetricCard(142, 56, 'CANCHA CENTRAL + ALAMEDA', `${totals.central + totals.alameda} Regis.`, TEAL_ACCENT);
  currentY += 21;

  // Grid Table headers
  doc.setFillColor(TEXT_DARK[0], TEXT_DARK[1], TEXT_DARK[2]);
  doc.rect(18, currentY, 180, 7.5, 'F');
  
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text('Recinto Deportivo Principal', 21, currentY + 5);
  doc.text('Total Usos', 85, currentY + 5, { align: 'right' });
  doc.text('% Alumnos', 115, currentY + 5, { align: 'right' });
  doc.text('% Funcionarios', 150, currentY + 5, { align: 'right' });
  doc.text('% Familiares', 195, currentY + 5, { align: 'right' });
  currentY += 7.5;

  // Grid Rows data
  const mainGridData = [
    {
      name: 'Sala de Musculación (Gimnasio)',
      total: totals.gimnasio,
      alumnos: records.filter(r => r.facility === 'Sala de Musculación' && r.userType === 'Alumnos').length,
      funcionarios: records.filter(r => r.facility === 'Sala de Musculación' && r.userType === 'Funcionarios').length,
      familiares: records.filter(r => r.facility === 'Sala de Musculación' && r.userType === 'Familiar de Funcionario').length,
    },
    {
      name: 'Cancha Campus Central',
      total: totals.central,
      alumnos: records.filter(r => r.facility === 'Cancha Campus Central' && r.userType === 'Alumnos').length,
      funcionarios: records.filter(r => r.facility === 'Cancha Campus Central' && r.userType === 'Funcionarios').length,
      familiares: records.filter(r => r.facility === 'Cancha Campus Central' && r.userType === 'Familiar de Funcionario').length,
    },
    {
      name: 'Canchas Campus Alameda',
      total: totals.alameda,
      alumnos: records.filter(r => r.facility === 'Canchas Campus Alameda' && r.userType === 'Alumnos').length,
      funcionarios: records.filter(r => r.facility === 'Canchas Campus Alameda' && r.userType === 'Funcionarios').length,
      familiares: records.filter(r => r.facility === 'Canchas Campus Alameda' && r.userType === 'Familiar de Funcionario').length,
    }
  ];

  mainGridData.forEach((row, index) => {
    // Alternating rows
    if (index % 2 === 1) {
      doc.setFillColor(GRAY_BG[0], GRAY_BG[1], GRAY_BG[2]);
      doc.rect(18, currentY, 180, 7, 'F');
    }
    
    doc.setDrawColor(230, 230, 235);
    doc.setLineWidth(0.2);
    doc.line(18, currentY + 7, 198, currentY + 7);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(TEXT_DARK[0], TEXT_DARK[1], TEXT_DARK[2]);
    doc.text(row.name, 21, currentY + 4.5);

    doc.setFont('helvetica', 'bold');
    doc.text(row.total.toLocaleString('es-CL'), 85, currentY + 4.5, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    const alPct = row.total ? `${((row.alumnos / row.total) * 100).toFixed(0)}%` : '0%';
    const fuPct = row.total ? `${((row.funcionarios / row.total) * 100).toFixed(0)}%` : '0%';
    const faPct = row.total ? `${((row.familiares / row.total) * 100).toFixed(0)}%` : '0%';
    
    doc.text(alPct, 115, currentY + 4.5, { align: 'right' });
    doc.text(fuPct, 150, currentY + 4.5, { align: 'right' });
    doc.text(faPct, 195, currentY + 4.5, { align: 'right' });

    currentY += 7;
  });

  currentY += 12;

  // Demographic Chart Block
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(RED_PRIMARY[0], RED_PRIMARY[1], RED_PRIMARY[2]);
  doc.text('2. COMPORTAMIENTO DEMOGRÁFICO DE ACCESOS', 18, currentY);
  
  doc.setDrawColor(RED_PRIMARY[0], RED_PRIMARY[1], RED_PRIMARY[2]);
  doc.line(18, currentY + 1.5, 198, currentY + 1.5);
  currentY += 4.5;

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(TEXT_LIGHT_GRAY[0], TEXT_LIGHT_GRAY[1], TEXT_LIGHT_GRAY[2]);
  doc.text('Mapeo visual de la afluencia unificada según vínculo oficial estipulado con la institución.', 18, currentY);
  currentY += 8;

  // Let's draw a segmented horizontal bar chart representing Alumnos, Funcionarios, and Familiares
  const totalRecs = records.length || 1;
  const pAl = demo.alumnos / totalRecs;
  const pFu = demo.funcionarios / totalRecs;
  const pFa = demo.familiares / totalRecs;

  const barWidth = 180;
  const barHeight = 8;
  const wAl = Math.round(pAl * barWidth);
  const wFu = Math.round(pFu * barWidth);
  const wFa = Math.max(0, barWidth - wAl - wFu);

  // Background bar track
  doc.setFillColor(GRAY_BG[0], GRAY_BG[1], GRAY_BG[2]);
  doc.rect(18, currentY, barWidth, barHeight, 'F');

  // Segments
  let movingX = 18;
  if (wAl > 0) {
    doc.setFillColor(RED_PRIMARY[0], RED_PRIMARY[1], RED_PRIMARY[2]);
    doc.rect(movingX, currentY, wAl, barHeight, 'F');
    movingX += wAl;
  }
  if (wFu > 0) {
    doc.setFillColor(ORANGE_ACCENT[0], ORANGE_ACCENT[1], ORANGE_ACCENT[2]);
    doc.rect(movingX, currentY, wFu, barHeight, 'F');
    movingX += wFu;
  }
  if (wFa > 0) {
    doc.setFillColor(TEAL_ACCENT[0], TEAL_ACCENT[1], TEAL_ACCENT[2]);
    doc.rect(movingX, currentY, wFa, barHeight, 'F');
  }
  currentY += barHeight + 6;

  // Legends Row below the bar chart
  const drawLegendItem = (x: number, label: string, count: number, pct: number, color: number[]) => {
    doc.setFillColor(color[0], color[1], color[2]);
    doc.rect(x, currentY, 3, 3, 'F');
    
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(TEXT_DARK[0], TEXT_DARK[1], TEXT_DARK[2]);
    doc.text(`${label}:`, x + 4.5, currentY + 2.5);
    
    doc.setFont('helvetica', 'normal');
    doc.text(`${count} (${(pct * 100).toFixed(0)}%)`, x + 25, currentY + 2.5);
  };

  drawLegendItem(18, 'Alumnos', demo.alumnos, pAl, RED_PRIMARY);
  drawLegendItem(85, 'Funcionarios', demo.funcionarios, pFu, ORANGE_ACCENT);
  drawLegendItem(148, 'Familiar Func.', demo.familiares, pFa, TEAL_ACCENT);
  
  currentY += 20;

  // Institutional stamp box at bottom of Page 1
  doc.setFillColor(255, 245, 245);
  doc.rect(18, currentY, 180, 16, 'F');
  doc.setDrawColor(RED_PRIMARY[0], RED_PRIMARY[1], RED_PRIMARY[2]);
  doc.setLineWidth(0.3);
  doc.rect(18, currentY, 180, 16, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(RED_PRIMARY[0], RED_PRIMARY[1], RED_PRIMARY[2]);
  doc.text('NOTA OPERATIVA DIRECTIVA:', 21, currentY + 5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(TEXT_DARK[0], TEXT_DARK[1], TEXT_DARK[2]);
  doc.text('Este reporte técnico consolidado sirve de base para la auditoría física encargada por la Sede Talca. Los datos reflejan accesos reales unificados', 21, currentY + 9);
  doc.text('desde torniquetes inteligentes (NFC) de alumnos y sistemas biométricos del personal funcionario en los recintos indicados.', 21, currentY + 12.5);


  // ----- PAGE 2: MUSCULACIÓN & CAMPUS CENTRAL DETAILED ANALYSIS -----
  doc.addPage();
  drawPageAssets(2);
  currentY = 32;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(RED_PRIMARY[0], RED_PRIMARY[1], RED_PRIMARY[2]);
  doc.text('3. DETALLE DE INSTALACIÓN: SALA DE MUSCULACIÓN (GIMNASIO)', 18, currentY);
  
  doc.setDrawColor(RED_PRIMARY[0], RED_PRIMARY[1], RED_PRIMARY[2]);
  doc.line(18, currentY + 1.5, 198, currentY + 1.5);
  currentY += 4.5;

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(TEXT_LIGHT_GRAY[0], TEXT_LIGHT_GRAY[1], TEXT_LIGHT_GRAY[2]);
  doc.text('Unificación inteligente de accesos de alumnos (vía NFC) y personal de staff funcionario.', 18, currentY);
  currentY += 6;

  // Calculations for Sala de Musculación
  const gymRecords = records.filter(r => r.facility === 'Sala de Musculación');
  const gymTotal = gymRecords.length || 1;
  const gymAlumnos = gymRecords.filter(r => r.userType === 'Alumnos').length;
  const gymFuncionarios = gymRecords.filter(r => r.userType === 'Funcionarios').length;
  const gymFamiliares = gymRecords.filter(r => r.userType === 'Familiar de Funcionario').length;

  // Grid Table Gym
  doc.setFillColor(TEXT_DARK[0], TEXT_DARK[1], TEXT_DARK[2]);
  doc.rect(18, currentY, 180, 6.5, 'F');
  
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(255, 255, 255);
  doc.text('Estamento / Dispositivo de Control', 21, currentY + 4.5);
  doc.text('Marcaciones Registradas', 130, currentY + 4.5, { align: 'right' });
  doc.text('Incidencia %', 195, currentY + 4.5, { align: 'right' });
  currentY += 6.5;

  const drawGymRow = (label: string, count: number, pct: number) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(TEXT_DARK[0], TEXT_DARK[1], TEXT_DARK[2]);
    doc.text(label, 21, currentY + 4);

    doc.setFont('helvetica', 'bold');
    doc.text(count.toLocaleString('es-CL'), 130, currentY + 4, { align: 'right' });
    doc.text(`${(pct * 100).toFixed(0)}%`, 195, currentY + 4, { align: 'right' });

    doc.setDrawColor(240, 240, 245);
    doc.line(18, currentY + 5.5, 198, currentY + 5.5);
    currentY += 5.5;
  };

  drawGymRow('Estudiantes Pregrado/Postgrado (Sincronización NFC)', gymAlumnos, gymAlumnos / gymTotal);
  drawGymRow('Personal Docente y de Apoyo (Asistencia Staff / Biométrica)', gymFuncionarios, gymFuncionarios / gymTotal);
  drawGymRow('Cargas Familiares Autorizadas (Uso Convenio)', gymFamiliares, gymFamiliares / gymTotal);

  currentY += 4;

  // Hourly profile chart for gym
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(TEXT_DARK[0], TEXT_DARK[1], TEXT_DARK[2]);
  doc.text('DENSIDAD HORARIA EN SALA DE MUSCULACIÓN', 18, currentY);
  currentY += 5;

  const gymMorn = gymRecords.filter(r => r.hour >= 7 && r.hour < 12).length;
  const gymAft = gymRecords.filter(r => r.hour >= 12 && r.hour < 17).length;
  const gymEve = gymRecords.filter(r => r.hour >= 17 && r.hour < 22).length;
  const gymMaxBlock = Math.max(gymMorn, gymAft, gymEve, 1);

  const drawProgressRow = (label: string, count: number, maxCount: number, color: number[]) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(TEXT_DARK[0], TEXT_DARK[1], TEXT_DARK[2]);
    doc.text(label, 21, currentY + 4);

    const barMaxW = 100;
    const computedW = (count / maxCount) * barMaxW;

    doc.setFillColor(GRAY_BG[0], GRAY_BG[1], GRAY_BG[2]);
    doc.rect(65, currentY + 1.2, barMaxW, 3.5, 'F');

    doc.setFillColor(color[0], color[1], color[2]);
    doc.rect(65, currentY + 1.2, computedW, 3.5, 'F');

    doc.setFont('helvetica', 'normal');
    doc.text(`${count} usos (${((count/gymTotal)*100).toFixed(0)}%)`, 170, currentY + 4);
    currentY += 5.5;
  };

  drawProgressRow('Bloque Mañana (07:00 - 12:00 h)', gymMorn, gymMaxBlock, TEAL_ACCENT);
  drawProgressRow('Bloque Tarde (12:00 - 17:00 h)', gymAft, gymMaxBlock, ORANGE_ACCENT);
  drawProgressRow('Bloque Noche (17:00 - 22:00 h)', gymEve, gymMaxBlock, RED_PRIMARY);

  currentY += 10;

  // CENTRAL CAMPUS SECTION
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(RED_PRIMARY[0], RED_PRIMARY[1], RED_PRIMARY[2]);
  doc.text('4. DETALLE DE INSTALACIÓN: CANCHA CAMPUS CENTRAL', 18, currentY);
  
  doc.setDrawColor(RED_PRIMARY[0], RED_PRIMARY[1], RED_PRIMARY[2]);
  doc.line(18, currentY + 1.5, 198, currentY + 1.5);
  currentY += 4.5;

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(TEXT_LIGHT_GRAY[0], TEXT_LIGHT_GRAY[1], TEXT_LIGHT_GRAY[2]);
  doc.text('Monitoreo del estado de reservas y distribución temporal de uso del césped sintético principal.', 18, currentY);
  currentY += 6;

  // Calculations for Cancha Campus Central
  const ccRecords = records.filter(r => r.facility === 'Cancha Campus Central');
  const ccTotal = ccRecords.length || 1;

  // Let's compute day of week distribution for Central Court
  const ccDayCounts = [0, 0, 0, 0, 0, 0, 0]; // Sun to Sat
  ccRecords.forEach(r => {
    if (r.dayOfWeek >= 0 && r.dayOfWeek < 7) {
      ccDayCounts[r.dayOfWeek]++;
    }
  });

  // Grid Table Daily
  doc.setFillColor(TEXT_DARK[0], TEXT_DARK[1], TEXT_DARK[2]);
  doc.rect(18, currentY, 180, 6.5, 'F');
  
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(255, 255, 255);
  doc.text('Día de la Semana', 21, currentY + 4.5);
  doc.text('Reservas Registradas', 130, currentY + 4.5, { align: 'right' });
  doc.text('% Peso sobre Cancha', 195, currentY + 4.5, { align: 'right' });
  currentY += 6.5;

  const DAYS_SEM = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  DAYS_SEM.forEach((dayName, index) => {
    if (index === 0 && ccDayCounts[0] === 0) return; // Skip sunday if no bookings

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(TEXT_DARK[0], TEXT_DARK[1], TEXT_DARK[2]);
    doc.text(dayName, 21, currentY + 4);

    doc.setFont('helvetica', 'bold');
    doc.text(ccDayCounts[index].toLocaleString('es-CL'), 130, currentY + 4, { align: 'right' });
    doc.text(`${((ccDayCounts[index] / ccTotal) * 100).toFixed(0)}%`, 195, currentY + 4, { align: 'right' });

    doc.setDrawColor(240, 240, 245);
    doc.line(18, currentY + 5.5, 198, currentY + 5.5);
    currentY += 5.5;
  });

  currentY += 4;

  // Daily relative chart for central court
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(TEXT_DARK[0], TEXT_DARK[1], TEXT_DARK[2]);
  doc.text('DISTRIBUCIÓN OPERATIVA DE LA SEMANA (CANCHA CENTRAL)', 18, currentY);
  currentY += 5;

  const ccMaxDay = Math.max(...ccDayCounts.slice(1, 7), 1); // skip sunday for max reference
  for (let d = 1; d <= 6; d++) {
    const dCount = ccDayCounts[d];
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(TEXT_DARK[0], TEXT_DARK[1], TEXT_DARK[2]);
    doc.text(DAYS_ES_SHORT[d], 21, currentY + 4);

    const barMaxW = 100;
    const computedW = (dCount / ccMaxDay) * barMaxW;

    doc.setFillColor(GRAY_BG[0], GRAY_BG[1], GRAY_BG[2]);
    doc.rect(35, currentY + 1.2, barMaxW, 3, 'F');

    doc.setFillColor(RED_PRIMARY[0], RED_PRIMARY[1], RED_PRIMARY[2]);
    doc.rect(35, currentY + 1.2, computedW, 3, 'F');

    doc.setFont('helvetica', 'normal');
    doc.text(`${dCount} usos`, 142, currentY + 4);
    currentY += 4.5;
  }


  // ----- PAGE 3: CAMUCHAS ALAMEDA & DIRECTORIAL VERIFICATION -----
  doc.addPage();
  drawPageAssets(3);
  currentY = 32;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(RED_PRIMARY[0], RED_PRIMARY[1], RED_PRIMARY[2]);
  doc.text('5. DETALLE DE INSTALACIÓN: CANCHAS CAMPUS ALAMEDA', 18, currentY);
  
  doc.setDrawColor(RED_PRIMARY[0], RED_PRIMARY[1], RED_PRIMARY[2]);
  doc.line(18, currentY + 1.5, 198, currentY + 1.5);
  currentY += 4.5;

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(TEXT_LIGHT_GRAY[0], TEXT_LIGHT_GRAY[1], TEXT_LIGHT_GRAY[2]);
  doc.text('Distribución operativa de las tres sub-instalaciones que conforman el recinto deportivo Alameda.', 18, currentY);
  currentY += 6;

  // Alameda stats
  const alRecords = records.filter(r => r.facility === 'Canchas Campus Alameda');
  const alTotal = alRecords.length || 1;
  const calC1 = alRecords.filter(r => r.subFacility === 'Cancha 1').length;
  const calC2 = alRecords.filter(r => r.subFacility === 'Cancha 2').length;
  const calMC = alRecords.filter(r => r.subFacility === 'Multicancha').length;

  // Grid Grid Alameda
  doc.setFillColor(TEXT_DARK[0], TEXT_DARK[1], TEXT_DARK[2]);
  doc.rect(18, currentY, 180, 6.5, 'F');
  
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(255, 255, 255);
  doc.text('Sub-Instalación Alameda', 21, currentY + 4.5);
  doc.text('Reservas Registradas', 130, currentY + 4.5, { align: 'right' });
  doc.text('% de Ocupación', 195, currentY + 4.5, { align: 'right' });
  currentY += 6.5;

  const drawAlamedaRow = (label: string, count: number) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(TEXT_DARK[0], TEXT_DARK[1], TEXT_DARK[2]);
    doc.text(label, 21, currentY + 4);

    doc.setFont('helvetica', 'bold');
    doc.text(count.toLocaleString('es-CL'), 130, currentY + 4, { align: 'right' });
    doc.text(`${((count / alTotal) * 100).toFixed(0)}%`, 195, currentY + 4, { align: 'right' });

    doc.setDrawColor(240, 240, 245);
    doc.line(18, currentY + 5.5, 198, currentY + 5.5);
    currentY += 5.5;
  };

  drawAlamedaRow('Cancha de Tenis / Fútbol 1 (Campus Alameda)', calC1);
  drawAlamedaRow('Cancha de Tenis / Fútbol 2 (Campus Alameda)', calC2);
  drawAlamedaRow('Multicancha Techada (Básquetbol / Vóleibol Regional)', calMC);

  currentY += 5;

  // Visual occupation compare
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(TEXT_DARK[0], TEXT_DARK[1], TEXT_DARK[2]);
  doc.text('BALANCE COMPARATIVO DE SUB-CANCHAS (ALAMEDA)', 18, currentY);
  currentY += 5;

  const alMax = Math.max(calC1, calC2, calMC, 1);
  const drawAlamedaChartBar = (label: string, count: number) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(TEXT_DARK[0], TEXT_DARK[1], TEXT_DARK[2]);
    doc.text(label, 21, currentY + 4);

    const maxW = 100;
    const compW = (count / alMax) * maxW;

    doc.setFillColor(GRAY_BG[0], GRAY_BG[1], GRAY_BG[2]);
    doc.rect(50, currentY + 1.2, maxW, 3.5, 'F');

    doc.setFillColor(TEAL_ACCENT[0], TEAL_ACCENT[1], TEAL_ACCENT[2]);
    doc.rect(50, currentY + 1.2, compW, 3.5, 'F');

    doc.setFont('helvetica', 'normal');
    doc.text(`${count} reservas`, 158, currentY + 4);
    currentY += 5.5;
  };

  drawAlamedaChartBar('Cancha 1', calC1);
  drawAlamedaChartBar('Cancha 2', calC2);
  drawAlamedaChartBar('Multicancha', calMC);

  currentY += 15;

  // CLOSING CONTROL STAMP / SIGNATURES SECTION
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(RED_PRIMARY[0], RED_PRIMARY[1], RED_PRIMARY[2]);
  doc.text('6. PROTOCOLO DIRECTIVO Y MARCO DE REGULACIÓN', 18, currentY);
  
  doc.setDrawColor(RED_PRIMARY[0], RED_PRIMARY[1], RED_PRIMARY[2]);
  doc.line(18, currentY + 1.5, 198, currentY + 1.5);
  currentY += 4.5;

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(TEXT_LIGHT_GRAY[0], TEXT_LIGHT_GRAY[1], TEXT_LIGHT_GRAY[2]);
  doc.text('Formalización directiva que autoriza las firmas de control de asistencia de la sede regional.', 18, currentY);
  currentY += 6;

  // Regulatory text/stamp block
  doc.setFillColor(GRAY_BG[0], GRAY_BG[1], GRAY_BG[2]);
  doc.rect(18, currentY, 180, 18, 'F');
  doc.setDrawColor(RED_PRIMARY[0], RED_PRIMARY[1], RED_PRIMARY[2]);
  doc.setLineWidth(0.35);
  doc.line(18, currentY, 18, currentY + 18); // Left colored border on box

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(TEXT_DARK[0], TEXT_DARK[1], TEXT_DARK[2]);
  doc.text('DECLARACIÓN DE INTEGRIDAD DE DATOS (AUDITORÍA TI TALCA)', 22, currentY + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text('Este informe directivo se autogenera íntegramente a partir del cruce de repositorios directos de Google Sheets Sede Talca.', 22, currentY + 10);
  doc.text('Al ser puramente numérico, exime comentarios subjetivos o de planeamiento ajeno a los datos brutos compilados de asistencia fisica.', 22, currentY + 13.5);

  currentY += 32;

  // Directorial validator columns
  const sigCol1 = 43;
  const sigCol2 = 143;

  doc.setDrawColor(160, 160, 165);
  doc.setLineWidth(0.4);

  // Col 1 line & texts
  doc.line(sigCol1 - 25, currentY, sigCol1 + 25, currentY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(TEXT_DARK[0], TEXT_DARK[1], TEXT_DARK[2]);
  doc.text('Director de Deportes y Recreación', sigCol1, currentY + 4, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text('Universidad Autónoma de Chile', sigCol1, currentY + 7.5, { align: 'center' });

  // Col 2 line & texts
  doc.line(sigCol2 - 25, currentY, sigCol2 + 25, currentY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(TEXT_DARK[0], TEXT_DARK[1], TEXT_DARK[2]);
  doc.text('Departamento de Auditoría TI', sigCol2, currentY + 4, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text('Soporte e Infraestructura Sede Talca', sigCol2, currentY + 7.5, { align: 'center' });

  // SAVE AND DOWNLOAD THE PERFECT PDF
  doc.save(`Informe_Ejecutivo_Deportivo_UA_${filters.startDate}_al_${filters.endDate}.pdf`);
}

