import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

const RENDER_WIDTH = 800;

/** Renders the #resume-preview element to a multi-page A4 PDF at desktop width (so phones get a full-size PDF). */
export default async function downloadResumePDF(resume) {
  const element = document.getElementById('resume-preview');
  if (!element) throw new Error('Resume preview not found');

  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    allowTaint: true,
    backgroundColor: '#ffffff',
    windowWidth: 1200,
    onclone: (doc) => {
      const clone = doc.getElementById('resume-preview');
      if (clone) {
        clone.style.width = `${RENDER_WIDTH}px`;
        clone.style.maxWidth = `${RENDER_WIDTH}px`;
        clone.style.padding = '40px';
        clone.style.border = 'none';
      }
    },
  });

  const imgData = canvas.toDataURL('image/png');
  const pdf = new jsPDF('p', 'mm', 'a4');
  const imgWidth = 210;
  const pageHeight = 297;
  const imgHeight = (canvas.height * imgWidth) / canvas.width;
  let heightLeft = imgHeight;
  let position = 0;

  pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
  heightLeft -= pageHeight;
  while (heightLeft > 0) {
    position = heightLeft - imgHeight;
    pdf.addPage();
    pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
    heightLeft -= pageHeight;
  }

  pdf.save(`${resume?.personalInfo?.fullName || 'resume'}_${resume?.title || 'cv'}.pdf`);
}
