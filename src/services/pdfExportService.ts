import jsPDF from 'jspdf';
import { DashboardSummaryResponse } from '../types/disaster.ts';

export function exportDashboardAndTrendsPdf(data: DashboardSummaryResponse) {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;
  const contentWidth = pageWidth - margin * 2;
  let y = 40;

  const checkPageBreak = (neededHeight: number) => {
    if (y + neededHeight > pageHeight - margin) {
      doc.addPage();
      y = margin;
      drawHeaderCompact();
    }
  };

  const drawHeaderCompact = () => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('DISASTERGUARD ASSAM · EMERGENCY COMMAND & ANALYTICS REPORT', margin, y);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.5);
    doc.line(margin, y + 4, pageWidth - margin, y + 4);
    y += 18;
  };

  // Header Banner
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(margin, y, contentWidth, 68, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(255, 255, 255);
  doc.text('DISASTERGUARD COMMAND INTELLIGENCE REPORT', margin + 14, y + 26);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225); // slate-300
  doc.text(
    'Assam State Multi-Hazard Hydrological, Geotechnical & Relief Operations Brief',
    margin + 14,
    y + 42
  );

  const timestampStr = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST';
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184); // slate-400
  doc.text(`Generated: ${timestampStr} · System Status: ACTIVE_MONITORING`, margin + 14, y + 56);

  y += 82;

  // Section: Core Dashboard KPIs
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('1. EXECUTIVE DASHBOARD INSIGHTS & KEY PERFORMANCE INDICATORS', margin, y);
  y += 14;

  const kpis = [
    { label: 'Monitored Districts', val: String(data.kpis.totalMonitoredDistricts) },
    { label: 'Sentinel Villages', val: data.kpis.totalMonitoredVillages.toLocaleString() },
    { label: 'Active Alerts', val: String(data.kpis.activeAlertsCount) },
    { label: 'High-Risk Areas', val: String(data.kpis.highRiskAreasCount) },
    { label: 'Affected Pop. (Est.)', val: data.kpis.estimatedAffectedPopulation.toLocaleString() },
    { label: 'Relief Stock Avail.', val: `${data.kpis.availableReliefResourcesPct}%` },
  ];

  const colWidth = (contentWidth - 10 * 2) / 3;
  const boxHeight = 44;

  for (let i = 0; i < kpis.length; i++) {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const boxX = margin + col * (colWidth + 10);
    const boxY = y + row * (boxHeight + 8);

    doc.setFillColor(248, 250, 252); // slate-50
    doc.setDrawColor(226, 232, 240); // slate-200
    doc.setLineWidth(1);
    doc.roundedRect(boxX, boxY, colWidth, boxHeight, 4, 4, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(kpis[i].label, boxX + 10, boxY + 16);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(kpis[i].val, boxX + 10, boxY + 34);
  }

  y += 2 * (boxHeight + 8) + 16;

  // Section: Disaster Trends & Multi-Basin Monsoon Rainfall
  checkPageBreak(160);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('2. DISASTER HYDROMET TRENDS & MULTI-BASIN RAINFALL SERIES (mm)', margin, y);
  y += 12;

  // Table header
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, contentWidth, 20, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text('Timeline Day', margin + 8, y + 13);
  doc.text('Upper Brahmaputra (mm)', margin + 110, y + 13);
  doc.text('Barak Valley (mm)', margin + 230, y + 13);
  doc.text('Hill Districts (mm)', margin + 340, y + 13);
  doc.text('Historical Baseline (mm)', margin + 440, y + 13);
  y += 20;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  data.rainfallSeries.forEach((pt, idx) => {
    checkPageBreak(20);
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, contentWidth, 18, 'F');
    }
    doc.setTextColor(15, 23, 42);
    doc.text(pt.day, margin + 8, y + 12);
    doc.text(`${pt.brahmaputraUpperMm.toFixed(1)} mm`, margin + 110, y + 12);
    doc.text(`${pt.barakValleyMm.toFixed(1)} mm`, margin + 230, y + 12);
    doc.text(`${pt.hillDistrictsMm.toFixed(1)} mm`, margin + 340, y + 12);
    doc.text(`${pt.historicalAvgMm.toFixed(1)} mm`, margin + 440, y + 12);
    y += 18;
  });

  y += 14;

  // Section: District Telemetry & Basin River Stages
  checkPageBreak(170);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('3. DISTRICT TELEMETRY, BASIN RISK & WATER LEVEL MONITORS', margin, y);
  y += 12;

  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, contentWidth, 20, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text('District / Basin', margin + 8, y + 13);
  doc.text('Risk Category', margin + 130, y + 13);
  doc.text('Rainfall (24h)', margin + 220, y + 13);
  doc.text('River Stage / Danger Mark', margin + 310, y + 13);
  doc.text('Population Exposed', margin + 440, y + 13);
  y += 20;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  data.districts.slice(0, 8).forEach((d, idx) => {
    checkPageBreak(20);
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, contentWidth, 18, 'F');
    }
    doc.setTextColor(15, 23, 42);
    doc.text(`${d.name} (${d.riverBasin})`, margin + 8, y + 12);
    
    // Risk color tag
    if (d.riskLevel === 'CRITICAL') {
      doc.setTextColor(185, 28, 28);
    } else if (d.riskLevel === 'HIGH') {
      doc.setTextColor(180, 83, 9);
    } else {
      doc.setTextColor(21, 128, 61);
    }
    doc.setFont('helvetica', 'bold');
    doc.text(d.riskLevel, margin + 130, y + 12);
    doc.setFont('helvetica', 'normal');

    doc.setTextColor(15, 23, 42);
    doc.text(`${d.currentRainfallMm} mm`, margin + 220, y + 12);
    doc.text(`${d.riverLevelM.toFixed(2)}m / ${d.dangerLevelM.toFixed(2)}m`, margin + 310, y + 12);
    doc.text(d.population.toLocaleString(), margin + 440, y + 12);
    y += 18;
  });

  y += 14;

  // Section: Active High & Critical Early Warning Alerts
  checkPageBreak(160);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('4. ACTIVE EARLY WARNING BULLETINS & OFFICER ACTIONS', margin, y);
  y += 12;

  data.recentAlerts.slice(0, 4).forEach((al) => {
    checkPageBreak(46);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.5);
    doc.roundedRect(margin, y, contentWidth, 40, 3, 3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(al.severity === 'CRITICAL' ? 185 : 180, al.severity === 'CRITICAL' ? 28 : 83, 28);
    doc.text(`[${al.severity} ${al.hazardType}]`, margin + 10, y + 14);

    doc.setTextColor(15, 23, 42);
    doc.text(`${al.title} · ${al.villageName}, ${al.districtName}`, margin + 95, y + 14);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`Reason: ${al.reason}`, margin + 10, y + 26);
    doc.text(`Issued: ${al.issuedAt} · Status: ${al.status} · Approved By: ${al.approvedBy || 'Pending Duty Officer Verification'}`, margin + 10, y + 36);

    y += 46;
  });

  y += 10;

  // Section: Emergency Situation Reports (SITREPs)
  checkPageBreak(140);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('5. REGISTERED EMERGENCY SITUATION REPORTS (SITREPs)', margin, y);
  y += 12;

  data.reports.slice(0, 3).forEach((rep) => {
    checkPageBreak(42);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.5);
    doc.roundedRect(margin, y, contentWidth, 38, 3, 3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(37, 99, 235);
    doc.text(`[${rep.reportType}]`, margin + 10, y + 13);
    doc.setTextColor(15, 23, 42);
    doc.text(`${rep.title} (${rep.districtName})`, margin + 70, y + 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(doc.splitTextToSize(rep.summary, contentWidth - 20), margin + 10, y + 24);

    y += 44;
  });

  // Footer on all pages
  const totalPages = doc.internal.pages.length - 1;
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `DisasterGuard Assam Early Warning & Relief System · Page ${p} of ${totalPages} · Confidential Command Document`,
      margin,
      pageHeight - 20
    );
  }

  // Trigger download
  const dateStamp = new Date().toISOString().slice(0, 10);
  doc.save(`DisasterGuard-Dashboard-Trends-Report-${dateStamp}.pdf`);
}
